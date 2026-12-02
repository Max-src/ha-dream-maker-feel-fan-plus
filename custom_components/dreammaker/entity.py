"""Shared base entity for Dream Maker devices."""

from __future__ import annotations

from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, MANUFACTURER, MODEL_NAMES
from .coordinator import DreamMakerCoordinator


class DreamMakerEntity(CoordinatorEntity[DreamMakerCoordinator]):
    """Base class binding an entity to one device on the coordinator."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: DreamMakerCoordinator, device_id: str) -> None:
        super().__init__(coordinator)
        self._device_id = device_id

    @property
    def _device(self) -> dict:
        entry = self.coordinator.data.get(self._device_id) if self.coordinator.data else None
        return (entry or {}).get("info", {})

    @property
    def _status(self) -> dict:
        entry = self.coordinator.data.get(self._device_id) if self.coordinator.data else None
        return (entry or {}).get("status", {})

    @property
    def available(self) -> bool:
        return (
            super().available
            and self._device_id in (self.coordinator.data or {})
            and bool(self._device.get("is_online", True))
        )

    @property
    def device_info(self) -> DeviceInfo:
        dev = self._device
        return DeviceInfo(
            identifiers={(DOMAIN, self._device_id)},
            manufacturer=MANUFACTURER,
            name=dev.get("device_name") or "Dream Maker Fan",
            model=MODEL_NAMES.get(dev.get("device_model"), dev.get("device_model")),
            model_id=dev.get("device_model"),
            sw_version=dev.get("mcu_version"),
            serial_number=dev.get("sn"),
        )

    async def _send(self, props: dict) -> None:
        await self.coordinator.async_send(self._device_id, props)

    def _get_int(self, key: str) -> int | None:
        value = self._status.get(key)
        try:
            return int(value)
        except (TypeError, ValueError):
            return None

    def _get_bool(self, key: str) -> bool | None:
        value = self._status.get(key)
        if value is None:
            return None
        if isinstance(value, bool):
            return value
        try:
            return int(value) != 0
        except (TypeError, ValueError):
            return None
