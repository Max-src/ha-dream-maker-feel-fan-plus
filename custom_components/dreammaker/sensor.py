"""Sensor platform for Dream Maker (temperature, humidity).

These come from the full-state read (device/deviceinfo). A sensor is only created
once the fan reports a real (non-zero) reading: the Feel Fan Plus has no such sensor
and reports 0, so on it they never appear.
"""

from __future__ import annotations

from dataclasses import dataclass

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import PERCENTAGE, UnitOfTemperature
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import KEY_HUMIDITY, KEY_TEMPERATURE
from .coordinator import DreamMakerConfigEntry, DreamMakerCoordinator
from .entity import DreamMakerEntity


@dataclass(frozen=True, kw_only=True)
class DreamMakerSensorDescription(SensorEntityDescription):
    """Describes a Dream Maker sensor."""

    key: str


SENSORS: tuple[DreamMakerSensorDescription, ...] = (
    DreamMakerSensorDescription(
        key=KEY_TEMPERATURE,
        translation_key="temperature",
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
    ),
    DreamMakerSensorDescription(
        key=KEY_HUMIDITY,
        translation_key="humidity",
        device_class=SensorDeviceClass.HUMIDITY,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=PERCENTAGE,
    ),
)


def _reports_real_value(status: dict, key: str) -> bool:
    """Whether the device actually provides this reading.

    The fan02-w has no environmental sensor feed and reports temperature/humidity as a
    constant 0.0 (the official app shows 0 too). Other fans in the family do report real
    values. Treat a missing key, or an exact 0, as "no sensor" so we don't create a
    misleading "0.0 °C / 0.0 %" entity, while still exposing it for units that report it.
    """
    value = status.get(key)
    try:
        return float(value) != 0.0
    except (TypeError, ValueError):
        return False


async def async_setup_entry(
    hass: HomeAssistant,
    entry: DreamMakerConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Add a reading's sensor once the fan reports a real value for it.

    Checked on every update, not only at start: a fan that begins reporting a
    reading later gets its sensor then, without a reload.
    """
    coordinator = entry.runtime_data
    added: set[tuple[str, str]] = set()

    @callback
    def _add_new_sensors() -> None:
        new: list[DreamMakerSensor] = []
        for device_id, data in (coordinator.data or {}).items():
            status = (data or {}).get("status", {})
            for desc in SENSORS:
                if (device_id, desc.key) not in added and _reports_real_value(status, desc.key):
                    added.add((device_id, desc.key))
                    new.append(DreamMakerSensor(coordinator, device_id, desc))
        if new:
            async_add_entities(new)

    _add_new_sensors()
    entry.async_on_unload(coordinator.async_add_listener(_add_new_sensors))


class DreamMakerSensor(DreamMakerEntity, SensorEntity):
    """A read-only environmental value."""

    entity_description: DreamMakerSensorDescription

    def __init__(
        self,
        coordinator: DreamMakerCoordinator,
        device_id: str,
        description: DreamMakerSensorDescription,
    ) -> None:
        super().__init__(coordinator, device_id)
        self.entity_description = description
        self._attr_unique_id = f"{device_id}_{description.key}"

    @property
    def native_value(self) -> float | None:
        value = self._status.get(self.entity_description.key)
        try:
            return float(value)
        except (TypeError, ValueError):
            return None

    @property
    def available(self) -> bool:
        return super().available and self.entity_description.key in self._status
