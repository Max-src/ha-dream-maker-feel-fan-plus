"""Binary sensor platform for Dream Maker (device fault).

Surfaces the device's ``deviceException`` status word (present in the full-state read)
as a problem sensor, so Home Assistant can alert on a fan fault.
"""

from __future__ import annotations

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import (
    DEVICE_EXCEPTION_NORMAL,
    KEY_DEVICE_EXCEPTION,
)
from .coordinator import DreamMakerConfigEntry, DreamMakerCoordinator
from .entity import DreamMakerEntity, async_add_per_fan


async def async_setup_entry(
    hass: HomeAssistant,
    entry: DreamMakerConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    async_add_per_fan(
        entry,
        async_add_entities,
        lambda coordinator, device_id: [DreamMakerFaultSensor(coordinator, device_id)],
    )


class DreamMakerFaultSensor(DreamMakerEntity, BinarySensorEntity):
    """On when the device reports a fault."""

    _attr_translation_key = "fault"
    _attr_device_class = BinarySensorDeviceClass.PROBLEM
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator: DreamMakerCoordinator, device_id: str) -> None:
        super().__init__(coordinator, device_id)
        self._attr_unique_id = f"{device_id}_{KEY_DEVICE_EXCEPTION}"

    @property
    def available(self) -> bool:
        return super().available and KEY_DEVICE_EXCEPTION in self._status

    @property
    def is_on(self) -> bool | None:
        value = self._get_int(KEY_DEVICE_EXCEPTION)
        if value is None:
            return None
        return value != DEVICE_EXCEPTION_NORMAL

    @property
    def extra_state_attributes(self) -> dict[str, str]:
        value = self._get_int(KEY_DEVICE_EXCEPTION)
        if value is None:
            return {}
        return {"raw": hex(value)}
