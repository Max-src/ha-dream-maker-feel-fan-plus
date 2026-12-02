"""Select platform for Dream Maker (oscillation sweep angle)."""

from __future__ import annotations

from homeassistant.components.select import SelectEntity
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import (
    ANGLES,
    KEY_POWER,
    KEY_ROLL_ANGLE,
    KEY_SPEED,
    SPEED_GEARS,
)
from .coordinator import DreamMakerConfigEntry, DreamMakerCoordinator
from .entity import DreamMakerEntity


async def async_setup_entry(
    hass: HomeAssistant,
    entry: DreamMakerConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    coordinator = entry.runtime_data
    entities: list[DreamMakerEntity] = []
    for device_id in coordinator.data:
        entities.append(DreamMakerAngleSelect(coordinator, device_id))
        entities.append(DreamMakerSpeedSelect(coordinator, device_id))
    async_add_entities(entities)


class DreamMakerAngleSelect(DreamMakerEntity, SelectEntity):
    """Oscillation sweep angle."""

    _attr_translation_key = "sweep_angle"
    _attr_icon = "mdi:angle-acute"
    _attr_entity_category = EntityCategory.CONFIG
    _attr_options = [f"{a}°" for a in ANGLES]

    def __init__(self, coordinator: DreamMakerCoordinator, device_id: str) -> None:
        super().__init__(coordinator, device_id)
        self._attr_unique_id = f"{device_id}_{KEY_ROLL_ANGLE}"

    @property
    def current_option(self) -> str | None:
        angle = self._get_int(KEY_ROLL_ANGLE)
        if angle is None:
            return None
        return f"{angle}°"

    async def async_select_option(self, option: str) -> None:
        angle = int(option.rstrip("°"))
        await self._send({KEY_ROLL_ANGLE: angle})


class DreamMakerSpeedSelect(DreamMakerEntity, SelectEntity):
    """Friendly speed presets (the remote's four gears), alongside the fan slider."""

    _attr_translation_key = "speed_level"
    _attr_icon = "mdi:fan"
    _attr_options = list(SPEED_GEARS)

    def __init__(self, coordinator: DreamMakerCoordinator, device_id: str) -> None:
        super().__init__(coordinator, device_id)
        self._attr_unique_id = f"{device_id}_{KEY_SPEED}_level"

    @property
    def current_option(self) -> str | None:
        speed = self._get_int(KEY_SPEED)
        if speed is None:
            return None
        # Report the gear whose value is closest to the current speed.
        return min(SPEED_GEARS, key=lambda name: abs(SPEED_GEARS[name] - speed))

    async def async_select_option(self, option: str) -> None:
        await self._send({KEY_POWER: 1, KEY_SPEED: SPEED_GEARS[option]})
