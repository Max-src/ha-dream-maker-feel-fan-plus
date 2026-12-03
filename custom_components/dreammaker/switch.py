"""Switch platform for Dream Maker (display light, beep, child lock)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from homeassistant.components.switch import SwitchEntity, SwitchEntityDescription
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import (
    KEY_CHILD_LOCK,
    KEY_LIGHT,
    KEY_ROLL_ENABLE,
    KEY_SOUND,
)
from .coordinator import DreamMakerConfigEntry, DreamMakerCoordinator
from .entity import DreamMakerEntity, async_add_per_fan


@dataclass(frozen=True, kw_only=True)
class DreamMakerSwitchDescription(SwitchEntityDescription):
    """Describes a Dream Maker switch."""

    key: str


SWITCHES: tuple[DreamMakerSwitchDescription, ...] = (
    # A prominent control (no entity_category) so oscillation on/off shows up on the
    # device page next to the fan, not buried inside the fan's pop-up dialog.
    DreamMakerSwitchDescription(
        key=KEY_ROLL_ENABLE,
        translation_key="oscillation",
        icon="mdi:fan-chevron-up",
    ),
    DreamMakerSwitchDescription(
        key=KEY_LIGHT,
        translation_key="light",
        icon="mdi:led-on",
        entity_category=EntityCategory.CONFIG,
    ),
    DreamMakerSwitchDescription(
        key=KEY_SOUND,
        translation_key="sound",
        icon="mdi:volume-high",
        entity_category=EntityCategory.CONFIG,
    ),
    DreamMakerSwitchDescription(
        key=KEY_CHILD_LOCK,
        translation_key="child_lock",
        icon="mdi:lock",
        entity_category=EntityCategory.CONFIG,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: DreamMakerConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    async_add_per_fan(
        entry,
        async_add_entities,
        lambda coordinator, device_id: [
            DreamMakerSwitch(coordinator, device_id, desc) for desc in SWITCHES
        ],
    )


class DreamMakerSwitch(DreamMakerEntity, SwitchEntity):
    """A boolean device option."""

    entity_description: DreamMakerSwitchDescription

    def __init__(
        self,
        coordinator: DreamMakerCoordinator,
        device_id: str,
        description: DreamMakerSwitchDescription,
    ) -> None:
        super().__init__(coordinator, device_id)
        self.entity_description = description
        self._attr_unique_id = f"{device_id}_{description.key}"

    @property
    def is_on(self) -> bool | None:
        return self._get_bool(self.entity_description.key)

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._send({self.entity_description.key: 1})

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._send({self.entity_description.key: 0})
