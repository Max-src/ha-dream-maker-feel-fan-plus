"""Fixtures: a fake Dream Maker cloud, and a config entry for it.

The fake replaces DreamMakerClient wherever the integration creates one, so the
tests run the real setup, coordinator, entities and flows without a network.
"""

from __future__ import annotations

import copy
from typing import Any
from unittest.mock import patch

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.dreammaker.api import (
    DreamMakerAuthError,
    DreamMakerError,
    DreamMakerSessionError,
    password_hash,
)
from custom_components.dreammaker.const import (
    CONF_ACCOUNT,
    CONF_PASSWORD_MD5,
    CONF_REGION,
    DOMAIN,
)

ACCOUNT = "user@example.com"
PASSWORD = "secret"

FAN = {
    "device_id": "dev1",
    "product_id": "prod1",
    "resource_id": 9031,
    "comm_version": "dmiot_v1.1.0",
    "device_type": "fan",
    "device_protocol": "zeico_3.0.0",
    "device_model": "fan02-w",
    "device_name": "Bedroom fan",
    "sn": "98f4ab330ba4",
    "is_online": True,
    "device_data": {"power": 1, "mode": 1},
}
# Another Dream Maker product on the account: must be skipped.
HEATER = {
    "device_id": "dev2",
    "product_id": "prod2",
    "device_type": "fan_cool_heat",
    "device_protocol": "zeico_4.0.0",
    "device_model": "heater01",
    "device_name": "Heater",
}
FAN_STATUS = {
    "power": 1,
    "mode": 1,
    "speed": 60,
    "roll_enable": 1,
    "roll_angle": 90,
    "light": 1,
    "sound": 0,
    "child_lock": 0,
    "power_delay": 0,
    "temperature": 0.0,
    "humidity": 0.0,
    "deviceException": 0,
}


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Load the integration from custom_components/."""
    return


class FakeCloud:
    """The Dream Maker cloud, as the integration sees it.

    Knobs for the tests: `lagging` (commands are accepted but the state the cloud
    reports doesn't change yet), `session_valid` (False: the next request is
    refused as an expired session), `session_broken` (every request but the
    sign-in is refused as an expired session, signing in again or not),
    `failing_polls` (that many device-list reads fail with a plain error first),
    `failing_info` (the fans whose full-state read fails).
    """

    def __init__(self) -> None:
        self.devices = [copy.deepcopy(FAN), copy.deepcopy(HEATER)]
        self.statuses = {FAN["device_id"]: copy.deepcopy(FAN_STATUS)}
        self.password_md5 = password_hash(PASSWORD)
        self.controls: list[dict] = []  # each command's properties
        self.sent: list[tuple[str, dict]] = []  # (device_id, properties)
        self.fail_login = False
        self.lagging = False
        self.session_valid = True
        self.session_broken = False
        self.failing_polls = 0
        self.failing_info: set[str] = set()
        self.logins = 0
        self.list_reads = 0

    @property
    def status(self) -> dict:
        """The first fan's state."""
        return self.statuses[FAN["device_id"]]

    def add_fan(self, device_id: str, name: str, speed: int) -> None:
        self.devices.append({**copy.deepcopy(FAN), "device_id": device_id, "device_name": name})
        self.statuses[device_id] = {**copy.deepcopy(FAN_STATUS), "speed": speed}

    def client(self, *_args: Any, **_kwargs: Any) -> FakeClient:
        return FakeClient(self)


class FakeClient:
    def __init__(self, cloud: FakeCloud) -> None:
        self.cloud = cloud
        self.app_key = ""

    def _check_session(self) -> None:
        if self.cloud.session_broken or not self.cloud.session_valid:
            raise DreamMakerSessionError("app_key expired")

    async def login(self, account: str, password_md5: str) -> dict:
        if self.cloud.fail_login or password_md5 != self.cloud.password_md5:
            raise DreamMakerAuthError("Wrong password")
        self.cloud.logins += 1
        self.cloud.session_valid = True
        self.app_key = f"key{self.cloud.logins}"
        return {"app_key": self.app_key, "nickname": "Me"}

    async def device_list(self) -> list[dict]:
        self._check_session()
        self.cloud.list_reads += 1
        if self.cloud.failing_polls:
            self.cloud.failing_polls -= 1
            raise DreamMakerError("device/list failed (code 9999): busy")
        return copy.deepcopy(self.cloud.devices)

    async def device_info(self, product_id: str, device_id: str) -> dict:
        self._check_session()
        if device_id in self.cloud.failing_info:
            raise DreamMakerError("network error talking to device/deviceinfo: TimeoutError")
        return {"fan_status": copy.deepcopy(self.cloud.statuses[device_id])}

    async def control(self, product_id, device_id, resource_id, comm_version, props) -> None:
        self._check_session()
        self.cloud.controls.append(props)
        self.cloud.sent.append((device_id, props))
        if not self.cloud.lagging:
            self.cloud.statuses[device_id].update(props)


@pytest.fixture
def cloud() -> FakeCloud:
    fake = FakeCloud()
    with (
        patch("custom_components.dreammaker.DreamMakerClient", fake.client),
        patch("custom_components.dreammaker.config_flow.DreamMakerClient", fake.client),
        patch("custom_components.dreammaker.build_ssl_context", return_value=None),
    ):
        yield fake


@pytest.fixture
def entry() -> MockConfigEntry:
    return MockConfigEntry(
        domain=DOMAIN,
        version=2,
        unique_id=f"de:{ACCOUNT}",
        title="Dream Maker (Me)",
        data={
            CONF_REGION: "de",
            CONF_ACCOUNT: ACCOUNT,
            CONF_PASSWORD_MD5: password_hash(PASSWORD),
        },
    )
