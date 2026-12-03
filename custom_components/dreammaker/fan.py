"""Fan platform for Dream Maker."""

from __future__ import annotations

import math
from typing import Any

from homeassistant.components.fan import FanEntity, FanEntityFeature
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util.percentage import (
    percentage_to_ranged_value,
    ranged_value_to_percentage,
)

from .const import (
    KEY_MODE,
    KEY_POWER,
    KEY_ROLL_ENABLE,
    KEY_SPEED,
    MODE_NAME_TO_CODE,
    MODES,
    SPEED_MAX,
    SPEED_MIN,
)
from .coordinator import DreamMakerConfigEntry, DreamMakerCoordinator
from .entity import DreamMakerEntity, async_add_per_fan

SPEED_RANGE = (SPEED_MIN, SPEED_MAX)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: DreamMakerConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    async_add_per_fan(
        entry,
        async_add_entities,
        lambda coordinator, device_id: [DreamMakerFan(coordinator, device_id)],
    )


class DreamMakerFan(DreamMakerEntity, FanEntity):
    """The fan itself: power, speed, mode (preset), oscillation."""

    _attr_name = None  # use the device name
    _attr_translation_key = "fan"
    _attr_preset_modes = list(MODES.values())
    # Oscillation is also its own switch (visible on the device page); here it serves
    # voice assistants, the fan tile and fan.oscillate. Both drive the same setting.
    _attr_supported_features = (
        FanEntityFeature.SET_SPEED
        | FanEntityFeature.OSCILLATE
        | FanEntityFeature.PRESET_MODE
        | FanEntityFeature.TURN_ON
        | FanEntityFeature.TURN_OFF
    )

    def __init__(self, coordinator: DreamMakerCoordinator, device_id: str) -> None:
        super().__init__(coordinator, device_id)
        self._attr_unique_id = device_id

    @property
    def is_on(self) -> bool | None:
        return self._get_bool(KEY_POWER)

    @property
    def percentage(self) -> int | None:
        """0 while off (Home Assistant's convention); the stored speed otherwise."""
        if self.is_on is False:
            return 0
        return self._saved_percentage

    @property
    def _saved_percentage(self) -> int | None:
        """The speed the fan keeps, on or off (it runs at it when turned on)."""
        speed = self._get_int(KEY_SPEED)
        if speed is None:
            return None
        return ranged_value_to_percentage(SPEED_RANGE, speed)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        # what the fan will run at once turned on: the dashboard card shows it while off
        return {"saved_percentage": self._saved_percentage}

    @property
    def speed_count(self) -> int:
        return SPEED_MAX

    @property
    def oscillating(self) -> bool | None:
        return self._get_bool(KEY_ROLL_ENABLE)

    @property
    def preset_mode(self) -> str | None:
        mode = self._get_int(KEY_MODE)
        return MODES.get(mode) if mode is not None else None

    async def async_turn_on(
        self,
        percentage: int | None = None,
        preset_mode: str | None = None,
        **kwargs: Any,
    ) -> None:
        props: dict[str, Any] = {KEY_POWER: 1}
        if preset_mode is not None:
            props[KEY_MODE] = MODE_NAME_TO_CODE[preset_mode]
        if percentage is not None:
            props[KEY_SPEED] = self._pct_to_speed(percentage)
        await self._send(props)

    async def async_oscillate(self, oscillating: bool) -> None:
        await self._send({KEY_ROLL_ENABLE: int(oscillating)})

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._send({KEY_POWER: 0})

    async def async_set_percentage(self, percentage: int) -> None:
        if percentage == 0:
            await self.async_turn_off()
            return
        await self._send({KEY_POWER: 1, KEY_SPEED: self._pct_to_speed(percentage)})

    async def async_set_preset_mode(self, preset_mode: str) -> None:
        await self._send({KEY_POWER: 1, KEY_MODE: MODE_NAME_TO_CODE[preset_mode]})

    @staticmethod
    def _pct_to_speed(percentage: int) -> int:
        return max(SPEED_MIN, math.ceil(percentage_to_ranged_value(SPEED_RANGE, percentage)))
