"""Diagnostics: Settings > Devices & services > Dream Maker > Download diagnostics.

What a bug report needs: each device's model, protocol and full reported state,
and whether it is supported. Account details and identifiers are redacted.
"""

from __future__ import annotations

from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.core import HomeAssistant

from .const import CONF_ACCOUNT, CONF_PASSWORD_MD5
from .coordinator import DreamMakerConfigEntry, is_supported

TO_REDACT = {
    CONF_ACCOUNT,
    CONF_PASSWORD_MD5,
    "device_id",
    "sn",
    "mac",
    "ip",
    "wifi_mac",
    "ssid",
    "user_id",
    "owner",
    "ext1",
    "ext2",
    "ext3",
    "ext4",
    "ext5",
    "ext6",
}


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: DreamMakerConfigEntry
) -> dict[str, Any]:
    coordinator = entry.runtime_data
    devices = [
        {
            "supported": is_supported(dev["info"]),
            "info": async_redact_data(dev["info"], TO_REDACT),
            "status": async_redact_data(dev["status"], TO_REDACT),
        }
        for dev in (coordinator.data or {}).values()
    ]
    return {
        "entry": {
            "version": entry.version,
            "data": async_redact_data(dict(entry.data), TO_REDACT),
        },
        "last_update_success": coordinator.last_update_success,
        "devices": devices,
        "skipped_devices": len(coordinator.skipped_devices),
    }
