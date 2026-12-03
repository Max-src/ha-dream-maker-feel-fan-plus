"""Dream Maker Feel Fan Plus (Novita GreenFan F-3+) integration."""

from __future__ import annotations

from datetime import timedelta
import logging
import ssl

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed, ConfigEntryNotReady
from homeassistant.helpers import config_validation as cv, issue_registry as ir
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.device_registry import DeviceEntry
from homeassistant.helpers.typing import ConfigType
from homeassistant.util import dt as dt_util

from .api import (
    DreamMakerAuthError,
    DreamMakerClient,
    DreamMakerError,
    build_ssl_context,
    client_certificate_expiry,
    password_hash,
)
from .const import (
    CONF_ACCOUNT,
    CONF_PASSWORD,
    CONF_PASSWORD_MD5,
    CONF_REGION,
    CONF_SCAN_INTERVAL,
    DEFAULT_SCAN_INTERVAL,
    DOMAIN,
    PLATFORMS,
)
from .coordinator import DreamMakerConfigEntry, DreamMakerCoordinator
from .frontend import async_setup_frontend

_LOGGER = logging.getLogger(__name__)

_PLATFORMS = [Platform(p) for p in PLATFORMS]

# Warn this long before the bundled client certificate expires.
CERT_WARNING = timedelta(days=180)

# Set up from the UI only (no YAML options).
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

# The config entry version the config flow creates (see async_migrate_entry).
CONFIG_VERSION = 2

_SSL_CONTEXT = f"{DOMAIN}_ssl_context"  # hass.data key


async def async_get_ssl_context(hass: HomeAssistant) -> ssl.SSLContext:
    """The mutual-TLS context, built once (in the executor) and then shared."""
    if (ctx := hass.data.get(_SSL_CONTEXT)) is None:
        ctx = hass.data[_SSL_CONTEXT] = await hass.async_add_executor_job(build_ssl_context)
    return ctx


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Once per start: serve the dashboard card, check the certificate's date."""
    await async_setup_frontend(hass)
    await _async_check_certificate(hass)
    return True


async def _async_check_certificate(hass: HomeAssistant) -> None:
    """Raise a repair issue when the bundled client certificate nears its end.

    The cloud refuses every request without a valid client certificate, so an
    expired one stops the integration: say so ahead of time, in Settings > Repairs.
    """
    try:
        expires = await hass.async_add_executor_job(client_certificate_expiry)
    except Exception:
        _LOGGER.debug("Could not read the client certificate's expiry date", exc_info=True)
        return
    left = expires - dt_util.utcnow()
    if left > CERT_WARNING:
        ir.async_delete_issue(hass, DOMAIN, "certificate_expiring")
        return
    _LOGGER.warning("The Dream Maker client certificate expires on %s", expires.date())
    ir.async_create_issue(
        hass,
        DOMAIN,
        "certificate_expiring",
        is_fixable=False,
        severity=ir.IssueSeverity.ERROR if left.total_seconds() <= 0 else ir.IssueSeverity.WARNING,
        translation_key="certificate_expiring",
        translation_placeholders={"date": str(expires.date())},
    )


async def async_migrate_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Version 1 stored the password: store its hash instead (what the cloud uses).

    (An old "installer" key, always False, is left as it is and ignored.)
    """
    if entry.version > CONFIG_VERSION:
        # written by a newer version of the integration: can't be read after a downgrade
        return False
    if entry.version == 1:
        data = dict(entry.data)
        password = data.pop(CONF_PASSWORD, None)
        if password is not None:
            data[CONF_PASSWORD_MD5] = password_hash(password)
        hass.config_entries.async_update_entry(entry, data=data, version=CONFIG_VERSION)
        # not the title: it can be the account (an email or phone number)
        _LOGGER.info("Config entry %s: stored password replaced by its hash", entry.entry_id)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: DreamMakerConfigEntry) -> bool:
    """Set up Dream Maker from a config entry."""
    session = async_get_clientsession(hass)
    ssl_context = await async_get_ssl_context(hass)

    client = DreamMakerClient(session, ssl_context, entry.data[CONF_REGION])

    try:
        await client.login(entry.data[CONF_ACCOUNT], entry.data[CONF_PASSWORD_MD5])
    except DreamMakerAuthError as err:
        # wrong or changed password: Home Assistant asks the user to sign in again
        raise ConfigEntryAuthFailed(f"Dream Maker refused the sign-in: {err}") from err
    except DreamMakerError as err:
        raise ConfigEntryNotReady(f"cannot reach the Dream Maker cloud: {err}") from err

    coordinator = DreamMakerCoordinator(hass, entry, client)
    await coordinator.async_config_entry_first_refresh()

    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, _PLATFORMS)
    entry.async_on_unload(entry.add_update_listener(_async_entry_updated))
    return True


async def _async_entry_updated(hass: HomeAssistant, entry: DreamMakerConfigEntry) -> None:
    """Options changed: apply the poll interval at once, without a reload.

    (A new password from "Sign in again" reloads the entry itself.)
    """
    entry.runtime_data.set_scan_interval(
        entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL)
    )


async def async_remove_config_entry_device(
    hass: HomeAssistant, entry: DreamMakerConfigEntry, device: DeviceEntry
) -> bool:
    """Allow deleting a fan's device once it is no longer on the account."""
    current = entry.runtime_data.data or {}
    return not any(
        domain == DOMAIN and device_id in current for domain, device_id in device.identifiers
    )


async def async_unload_entry(hass: HomeAssistant, entry: DreamMakerConfigEntry) -> bool:
    """Unload a config entry."""
    return await hass.config_entries.async_unload_platforms(entry, _PLATFORMS)
