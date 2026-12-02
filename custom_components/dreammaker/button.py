"""Button platform for Dream Maker (manual head rotation)."""

from __future__ import annotations

from homeassistant.components.button import ButtonEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import KEY_ROLL_CONTROL, ROLL_LEFT, ROLL_RIGHT
from .coordinator import DreamMakerConfigEntry, DreamMakerCoordinator
from .entity import DreamMakerEntity


async def async_setup_entry(
    hass: HomeAssistant,
    entry: DreamMakerConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    coordinator = entry.runtime_data
    entities: list[DreamMakerRotateButton] = []
    for device_id in coordinator.data:
        entities.append(
            DreamMakerRotateButton(coordinator, device_id, "left", ROLL_LEFT, "mdi:rotate-left")
        )
        entities.append(
            DreamMakerRotateButton(coordinator, device_id, "right", ROLL_RIGHT, "mdi:rotate-right")
        )
    async_add_entities(entities)


class DreamMakerRotateButton(DreamMakerEntity, ButtonEntity):
    """Nudges the fan head a step while oscillation is off."""

    def __init__(
        self,
        coordinator: DreamMakerCoordinator,
        device_id: str,
        slug: str,
        value: int,
        icon: str,
    ) -> None:
        super().__init__(coordinator, device_id)
        self._value = value
        self._attr_icon = icon
        self._attr_translation_key = f"rotate_{slug}"
        self._attr_unique_id = f"{device_id}_{KEY_ROLL_CONTROL}_{slug}"

    async def async_press(self) -> None:
        await self._send({KEY_ROLL_CONTROL: self._value})
