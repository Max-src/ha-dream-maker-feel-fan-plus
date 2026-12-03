"""Async client for the Dream Maker cloud API.

Talks to the same Dream Maker cloud account as the mobile app. The Dream Maker
servers require a client certificate (mutual TLS); the certificate, key and CA
bundled with this integration (certs/) are presented automatically.
"""

from __future__ import annotations

from datetime import datetime
import hashlib
import json
import logging
from pathlib import Path
import re
import ssl
from urllib.parse import quote

import aiohttp

_LOGGER = logging.getLogger(__name__)

APP_SECRET = "dm_appRT47OK42DY89LDVU"
APP_NAME = "dm_app"
HEADER_APP_NAME = "DREAM MAKER"
# The app version the cloud is told. If Dream Maker ever refuses old app versions
# (every request failing with a version or "upgrade" message), raise it here.
VERSION = "1.6.8"
REQUEST_TIMEOUT = 20

REGIONS: dict[str, dict[str, str]] = {
    "cn": {
        "api": "https://api.cn.dream-maker.com:8445/APIServerV2/v3/",
        "label": "China (cn)",
    },
    "de": {
        "api": "https://api.de.dream-maker.com:8445/APIServerV2/v3/",
        "label": "Europe (de / rest of world)",
    },
}

CERT_DIR = Path(__file__).parent / "certs"

# Login error codes returned by the server.
_AUTH_CODES = {104, 107, 1110, 1111, 1112}
_AUTH_MESSAGES = {
    104: "Wrong password",
    107: "This account does not exist",
    1110: "Account not activated",
    1111: "Not an installer account",
    1112: "You must change your password before signing in",
}


class DreamMakerError(Exception):
    """Base error for the Dream Maker cloud."""


class DreamMakerAuthError(DreamMakerError):
    """The sign-in refused the credentials (wrong password, unknown account, ...)."""


class DreamMakerSessionError(DreamMakerError):
    """The session (app_key) is no longer accepted: signing in again may fix it.

    Not an auth error: the stored credentials may well be fine.
    """


# How a refused session reads in an error message, whatever its code: the code of
# an expired session isn't documented, so its wording is matched instead.
_SESSION_HINTS = re.compile(r"token|app_?key|log ?in|sign ?in|expired|unauthori", re.IGNORECASE)


def normalize_account(account: str) -> str:
    """The account as signed in with and stored: no whitespace (case is kept: the
    cloud's matching of it is unknown)."""
    return "".join(account.split())


def md5_16(text: str) -> str:
    """MD5_16 helper used by the app: md5 over (char & 0xFF) bytes, hex chars 8..24."""
    raw = bytes((ord(c) & 0xFF) for c in text)
    return hashlib.md5(raw).hexdigest()[8:24]


def password_hash(password: str) -> str:
    """The password as the cloud receives it. Only this hash is ever stored."""
    return md5_16(password)


def auth_key(account: str, password_md5: str) -> str:
    """auth_key = MD5_16(account + password_md5 + APP_SECRET)."""
    return md5_16(f"{account}{password_md5}{APP_SECRET}")


def client_certificate_expiry() -> datetime:
    """When the bundled client certificate expires (UTC). Blocking: run in an executor."""
    from cryptography import x509

    cert = x509.load_pem_x509_certificate((CERT_DIR / "client.crt").read_bytes())
    return cert.not_valid_after_utc


def build_ssl_context() -> ssl.SSLContext:
    """Build the mutual-TLS context. Blocking; call from an executor."""
    ctx = ssl.create_default_context()
    ca = CERT_DIR / "ca.pem"
    if ca.exists():
        # Trust the bundled Dream Maker CA in addition to the system roots.
        ctx.load_verify_locations(cafile=str(ca))
    ctx.load_cert_chain(
        certfile=str(CERT_DIR / "client.crt"),
        keyfile=str(CERT_DIR / "client.key"),
    )
    # The Dream Maker server certificate predates RFC 5280 strictness and omits the
    # Authority Key Identifier extension. Python 3.13 enables VERIFY_X509_STRICT in
    # the default context, which rejects it ("Missing Authority Key Identifier"),
    # whereas the official app's TLS stack (Schannel) accepts it. Drop only that
    # strict flag; the chain is still verified against our pinned CA and the
    # hostname is still checked.
    ctx.verify_flags &= ~ssl.VERIFY_X509_STRICT
    return ctx


class DreamMakerClient:
    """Minimal async client for one Dream Maker account."""

    def __init__(
        self,
        session: aiohttp.ClientSession,
        ssl_context: ssl.SSLContext,
        region: str,
    ) -> None:
        if region not in REGIONS:
            raise DreamMakerError(f"unknown region {region!r}")
        self._session = session
        self._ssl = ssl_context
        self.region = region
        self._api = REGIONS[region]["api"]
        self.app_key = ""

    def _headers(self, app_key: str | None = None) -> dict[str, str]:
        return {
            "platform": "android",
            "app_key": self.app_key if app_key is None else app_key,
            "language": "en",
            "appName": quote(HEADER_APP_NAME, safe=""),
            "version": VERSION,
        }

    async def login(self, account: str, password_md5: str) -> dict:
        """Sign in with the password's hash (password_hash) and keep the app_key.

        Returns the account data.
        """
        account = "".join(account.split())
        pwd_md5 = password_md5
        params = {
            "account": account,
            "password_md5": pwd_md5,
            "type": "0",  # a regular (not installer) account
            "app_name": APP_NAME,
            "auth_key": auth_key(account, pwd_md5),
        }
        data = await self._request(
            "GET", "user/account", params=params, headers=self._headers(app_key=""), login=True
        )
        data = data or {}
        self.app_key = data.get("app_key", "")
        if not self.app_key:
            raise DreamMakerError("login did not return an app_key")
        return data

    async def device_list(self) -> list[dict]:
        """Return the flat list of devices across all groups on the account."""
        data = await self._request("GET", "device/list", params={"type": "0"})
        devices: list[dict] = []
        for group in (data or {}).get("devices", []):
            devices.extend(group.get("device_list", []))
        return devices

    async def control(
        self,
        product_id: str,
        device_id: str,
        resource_id: int,
        comm_version: str,
        props: dict,
    ) -> None:
        """Send one control command (action 4) to a zeico_3.0.0 device."""
        body = {
            "action": 4,
            "resource_id": resource_id,
            "version": comm_version,
            "data": props,
        }
        await self._request(
            "POST",
            f"control/product/{product_id}/device/{device_id}",
            json_body=body,
        )

    async def device_info(self, product_id: str, device_id: str) -> dict | None:
        """Best-effort full-state read (returns the device info incl. fan_status)."""
        return await self._request(
            "POST",
            f"device/deviceinfo/product/{product_id}/device/{device_id}",
            json_body={},
        )

    async def _request(
        self,
        method: str,
        path: str,
        params: dict | None = None,
        json_body: dict | None = None,
        headers: dict | None = None,
        login: bool = False,
    ):
        """One cloud call; its `data`.

        Only the sign-in (`login`) reports refused credentials (DreamMakerAuthError);
        a refusal of any other call is a session error (DreamMakerSessionError).
        """
        url = self._api + path
        try:
            async with self._session.request(
                method,
                url,
                params=params,
                json=json_body,
                headers=headers or self._headers(),
                ssl=self._ssl,
                timeout=aiohttp.ClientTimeout(total=REQUEST_TIMEOUT),
            ) as resp:
                text = await resp.text()
                status = resp.status
        except (aiohttp.ClientError, TimeoutError) as err:
            # never aiohttp's text: it can hold the URL, query (password hash) included
            raise DreamMakerError(f"network error talking to {path}: {type(err).__name__}") from err

        if status in (401, 403):
            if login:
                raise DreamMakerError(f"{path}: HTTP {status}")
            raise DreamMakerSessionError(f"{path}: HTTP {status}")

        try:
            payload = json.loads(text)
        except ValueError as err:
            if "No required SSL certificate" in text:
                raise DreamMakerError("server rejected the client certificate") from err
            snippet = text[:120].strip()
            raise DreamMakerError(
                f"unexpected response from {path} (HTTP {status}): {snippet}"
            ) from err

        if not isinstance(payload, dict):
            raise DreamMakerError(f"unexpected response from {path} (HTTP {status})")
        code = payload.get("code", -1)
        if code != 0:
            msg = payload.get("msg", "")
            if login and code in _AUTH_CODES:
                raise DreamMakerAuthError(_AUTH_MESSAGES.get(code, f"code {code}: {msg}"))
            if not login and (code in _AUTH_CODES or _SESSION_HINTS.search(str(msg))):
                raise DreamMakerSessionError(f"{path}: code {code}: {msg}")
            # logged with its code, so an unknown session-expiry code can be added above
            _LOGGER.debug("%s failed: code %s, %r", path, code, msg)
            raise DreamMakerError(f"{path} failed (code {code}): {msg}")
        return payload.get("data")
