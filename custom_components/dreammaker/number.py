"""Number platform for Dream Maker (auto-off timer)."""

from __future__ import annotations

from homeassistant.components.number import NumberEntity, NumberMode
from homeassistant.const import EntityCategory, UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import (
    KEY_POWER_DELAY,
    TIMER_MAX,
    TIMER_MIN,
    TIMER_STEP,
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
        lambda coordinator, device_id: [DreamMakerTimer(coordinator, device_id)],
    )


class DreamMakerTimer(DreamMakerEntity, NumberEntity):
    """Auto-off timer in minutes (0 = disabled)."""

    _attr_translation_key = "off_timer"
    _attr_icon = "mdi:timer-outline"
    _attr_entity_category = EntityCategory.CONFIG
    _attr_mode = NumberMode.SLIDER
    _attr_native_min_value = TIMER_MIN
    _attr_native_max_value = TIMER_MAX
    _attr_native_step = TIMER_STEP
    _attr_native_unit_of_measurement = UnitOfTime.MINUTES

    def __init__(self, coordinator: DreamMakerCoordinator, device_id: str) -> None:
        super().__init__(coordinator, device_id)
        self._attr_unique_id = f"{device_id}_{KEY_POWER_DELAY}"

    @property
    def native_value(self) -> float | None:
        value = self._get_int(KEY_POWER_DELAY)
        return float(value) if value is not None else None

    async def async_set_native_value(self, value: float) -> None:
        await self._send({KEY_POWER_DELAY: int(value)})
