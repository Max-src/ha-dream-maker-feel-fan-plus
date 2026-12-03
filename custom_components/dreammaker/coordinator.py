"""Data update coordinator for Dream Maker devices."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from datetime import timedelta
import logging
import time
from typing import TypeVar

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed, HomeAssistantError
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import DreamMakerAuthError, DreamMakerClient, DreamMakerError, DreamMakerSessionError
from .const import (
    CONF_ACCOUNT,
    CONF_PASSWORD_MD5,
    CONF_SCAN_INTERVAL,
    DEFAULT_SCAN_INTERVAL,
    DEVICE_LIST_EVERY,
    DOMAIN,
    KEY_POWER,
    OPTIMISTIC_WINDOW,
    RELOGIN_AFTER_FAILURES,
    SUPPORTED_DEVICE_TYPES,
    SUPPORTED_PROTOCOLS,
)

_LOGGER = logging.getLogger(__name__)

T = TypeVar("T")

# A config entry of this integration, its coordinator in runtime_data.
type DreamMakerConfigEntry = ConfigEntry[DreamMakerCoordinator]


def is_supported(device: dict) -> bool:
    """Whether this account device is a fan this integration drives."""
    return (
        device.get("device_type") in SUPPORTED_DEVICE_TYPES
        and device.get("device_protocol") in SUPPORTED_PROTOCOLS
    )


class DreamMakerCoordinator(DataUpdateCoordinator[dict[str, dict]]):
    """Polls the cloud and merges in optimistic local writes."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry: ConfigEntry,
        client: DreamMakerClient,
    ) -> None:
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=timedelta(
                seconds=entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL)
            ),
            always_update=False,
        )
        self.client = client
        # One sign-in at a time: each replaces the client's app_key.
        self._login_lock = asyncio.Lock()
        # device_id -> lock: one command at a time per fan (one property per command)
        self._send_locks: dict[str, asyncio.Lock] = {}
        # device_id -> {key: (value, expiry_monotonic)}
        self._optimistic: dict[str, dict[str, tuple[object, float]]] = {}
        # Unsupported devices already reported in the log (once each).
        self.skipped_devices: set[str] = set()
        # The account's device list, read about once a minute (DEVICE_LIST_EVERY).
        self._devices: list[dict] | None = None
        self._devices_read = 0.0  # time.monotonic() of the last read
        self._failures = 0  # polls failed in a row

    def set_scan_interval(self, seconds: int) -> None:
        """Apply a new poll interval (the integration's options), from the next poll."""
        self.update_interval = timedelta(seconds=seconds)

    async def _async_update_data(self) -> dict[str, dict]:
        try:
            devices = await self._devices_now()
        except DreamMakerAuthError as err:
            # signing in again failed too: ask the user for the password
            raise ConfigEntryAuthFailed(f"Dream Maker refused the sign-in: {err}") from err
        except DreamMakerError as err:
            self._failures += 1
            if self._failures < RELOGIN_AFTER_FAILURES:
                raise UpdateFailed(str(err)) from err
            # the session may have expired with an error not flagged as one
            _LOGGER.warning(
                "Dream Maker cloud failed %s times in a row (%s); signing in again",
                self._failures,
                err,
            )
            self._failures = 0
            try:
                await self._sign_in()
                devices = await self._devices_now(force=True)
            except DreamMakerAuthError as auth_err:
                raise ConfigEntryAuthFailed(
                    f"Dream Maker refused the sign-in: {auth_err}"
                ) from auth_err
            except DreamMakerError as retry_err:
                raise UpdateFailed(str(retry_err)) from retry_err
        self._failures = 0

        supported = [dev for dev in devices if self._keep(dev)]
        # Full state of every fan at once: one slow device doesn't delay the others.
        try:
            full = await asyncio.gather(*(self._read_full_status(dev) for dev in supported))
        except DreamMakerAuthError as err:
            raise ConfigEntryAuthFailed(f"Dream Maker refused the sign-in: {err}") from err

        result: dict[str, dict] = {}
        for dev, full_status in zip(supported, full, strict=True):
            device_id = dev["device_id"]
            status: dict = {}
            # device/list reports a small live subset (power, mode).
            status.update(dev.get("device_data") or {})
            if full_status is None:
                # the read failed: keep the fan's last known state until the next one
                status.update(((self.data or {}).get(device_id) or {}).get("status") or {})
            else:
                # The full state (speed, roll_angle, light, ...).
                status.update(full_status)
            # Keep values the user just set until the cloud catches up.
            result[device_id] = {"info": dev, "status": self._apply_optimistic(device_id, status)}

        return result

    def _keep(self, dev: dict) -> bool:
        """Whether this account device is one we drive; say once why one isn't."""
        device_id = dev.get("device_id")
        if device_id and is_supported(dev):
            return True
        key = device_id or dev.get("device_name") or "unnamed"
        if key not in self.skipped_devices:
            self.skipped_devices.add(key)
            _LOGGER.info(
                "Skipping unsupported device %s (%s, type=%s, protocol=%s): only the "
                "Dream Maker Feel Fan Plus / Novita GreenFan F-3+ family is supported",
                dev.get("device_name") or device_id,
                dev.get("device_model"),
                dev.get("device_type"),
                dev.get("device_protocol"),
            )
        return False

    async def _devices_now(self, force: bool = False) -> list[dict]:
        """The account's devices: read again about once a minute, else the last list."""
        now = time.monotonic()
        if force or self._devices is None or now - self._devices_read >= DEVICE_LIST_EVERY:
            self._devices = await self._with_reauth(self.client.device_list)
            self._devices_read = now
        return self._devices

    async def _sign_in(self, stale_key: str | None = None) -> None:
        """Sign in again; with `stale_key`, only if no other call did meanwhile."""
        async with self._login_lock:
            if stale_key is not None and self.client.app_key != stale_key:
                return
            await self.client.login(
                self.config_entry.data[CONF_ACCOUNT],
                self.config_entry.data[CONF_PASSWORD_MD5],
            )

    async def _with_reauth(self, call: Callable[[], Awaitable[T]]) -> T:
        """Run a cloud call; if the session expired, sign in again once and retry.

        A refusal of the stored credentials at that sign-in propagates
        (DreamMakerAuthError): the caller asks the user to sign in again. A session
        still refused after it is a plain failure (DreamMakerSessionError).
        """
        key = self.client.app_key
        try:
            return await call()
        except DreamMakerSessionError as err:
            _LOGGER.debug("Dream Maker session rejected (%s); signing in again", err)
            await self._sign_in(stale_key=key)
            return await call()

    async def _read_full_status(self, dev: dict) -> dict | None:
        """Try device/deviceinfo for the complete fan_status; None if the read failed.

        Not fatal, except refused credentials (DreamMakerAuthError) at a new sign-in.
        """
        product_id = dev.get("product_id")
        device_id = dev.get("device_id")
        if not product_id or not device_id:
            return {}
        try:
            data = await self._with_reauth(lambda: self.client.device_info(product_id, device_id))
        except DreamMakerAuthError:
            raise
        except DreamMakerError as err:
            _LOGGER.debug("deviceinfo read failed for %s: %s", device_id, err)
            return None
        return self._extract_status(data)

    @staticmethod
    def _extract_status(data) -> dict:
        """Find the status map inside a deviceinfo response, tolerant of its shape."""
        if not isinstance(data, dict):
            return {}
        for key in ("fan_status", "device_data", "status"):
            inner = data.get(key)
            if isinstance(inner, dict):
                return dict(inner)
        # Some responses may already be the flat status map.
        if "power" in data or "speed" in data:
            return {k: v for k, v in data.items() if not isinstance(v, (dict, list))}
        return {}

    def _apply_optimistic(self, device_id: str, status: dict) -> dict:
        pending = self._optimistic.get(device_id)
        if not pending:
            return status
        now = time.monotonic()
        alive = {k: (v, exp) for k, (v, exp) in pending.items() if exp > now}
        self._optimistic[device_id] = alive
        for key, (value, _) in alive.items():
            status[key] = value
        return status

    def set_optimistic(self, device_id: str, props: dict) -> None:
        """Record values we just wrote so polling won't briefly revert them."""
        expiry = time.monotonic() + OPTIMISTIC_WINDOW
        pending = self._optimistic.setdefault(device_id, {})
        for key, value in props.items():
            pending[key] = (value, expiry)
        # Reflect immediately in the cached data for a snappy UI.
        if self.data and device_id in self.data:
            self.data[device_id]["status"].update(props)
            self.async_update_listeners()

    async def async_send(self, device_id: str, props: dict) -> None:
        """Send a control command and optimistically update local state.

        The device applies only ONE property per command, so multi-key requests are
        sent as separate commands, ``power`` first so a turn-on+speed pair takes effect.
        """
        # the device as last listed: gone from the account, or offline, can't be sent to
        device = ((self.data or {}).get(device_id) or {}).get("info") or {}
        name = device.get("device_name") or device_id
        if "product_id" not in device or not device.get("is_online", True):
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="device_offline",
                translation_placeholders={"name": name},
            )
        ordered = sorted(props.items(), key=lambda kv: 0 if kv[0] == KEY_POWER else 1)
        lock = self._send_locks.setdefault(device_id, asyncio.Lock())
        try:
            async with lock:
                for key, value in ordered:
                    await self._with_reauth(
                        lambda key=key, value=value: self.client.control(
                            device["product_id"],
                            device["device_id"],
                            int(device.get("resource_id", 0)),
                            device.get("comm_version", ""),
                            {key: value},
                        )
                    )
                    # this key took effect, even if a later one fails
                    self.set_optimistic(device_id, {key: value})
        except DreamMakerAuthError as err:
            self.config_entry.async_start_reauth(self.hass)
            raise HomeAssistantError(
                translation_domain=DOMAIN, translation_key="auth_failed"
            ) from err
        except DreamMakerError as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="command_failed",
                translation_placeholders={"name": name, "error": str(err)},
            ) from err
        await self.async_request_refresh()
