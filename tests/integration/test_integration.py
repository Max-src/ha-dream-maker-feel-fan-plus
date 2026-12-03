"""The integration against a fake cloud: setup, entities, commands, flows, card files."""

from __future__ import annotations

import asyncio

from homeassistant import config_entries
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.aiohttp_client import async_get_clientsession
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.dreammaker.api import (
    REGIONS,
    DreamMakerClient,
    DreamMakerError,
    password_hash,
)
from custom_components.dreammaker.const import (
    CONF_ACCOUNT,
    CONF_PASSWORD,
    CONF_PASSWORD_MD5,
    CONF_REGION,
    CONF_SCAN_INTERVAL,
    DOMAIN,
)
from custom_components.dreammaker.diagnostics import async_get_config_entry_diagnostics

from .conftest import ACCOUNT, PASSWORD

FAN = "fan.bedroom_fan"


async def _setup(hass: HomeAssistant, entry: MockConfigEntry) -> None:
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()


async def _refresh(entry: MockConfigEntry, devices: bool = False) -> None:
    """Poll now; `devices`: read the device list too (it is kept about a minute)."""
    coordinator = entry.runtime_data
    if devices:
        coordinator._devices = None
    await coordinator.async_refresh()
    await coordinator.hass.async_block_till_done()


async def test_setup_creates_the_fan_and_skips_other_products(hass, cloud, entry) -> None:
    await _setup(hass, entry)
    assert entry.state is ConfigEntryState.LOADED

    fan = hass.states.get(FAN)
    assert fan.state == "on"
    assert fan.attributes["percentage"] == 60
    assert fan.attributes["preset_mode"] == "Natural"
    assert fan.attributes["oscillating"] is True
    assert hass.states.get("switch.bedroom_fan_oscillation").state == "on"
    # only the fan: the heater on the account is another protocol
    assert [s.entity_id for s in hass.states.async_all("fan")] == [FAN]
    # this fan reports 0 for temperature/humidity: no sensor for them
    assert hass.states.async_all("sensor") == []


async def test_commands_send_one_property_each_power_first(hass, cloud, entry) -> None:
    await _setup(hass, entry)
    cloud.status["power"] = 0
    await hass.services.async_call(
        "fan", "turn_on", {"entity_id": FAN, "percentage": 100}, blocking=True
    )
    assert cloud.controls[-2:] == [{"power": 1}, {"speed": 100}]

    await hass.services.async_call(
        "fan", "oscillate", {"entity_id": FAN, "oscillating": False}, blocking=True
    )
    assert cloud.controls[-1] == {"roll_enable": 0}


async def test_command_to_an_offline_fan_says_so(hass, cloud, entry) -> None:
    await _setup(hass, entry)
    cloud.devices[0]["is_online"] = False
    await _refresh(entry, devices=True)
    # the entity is unavailable; the coordinator refuses with a clear message
    with pytest.raises(HomeAssistantError) as err:
        await entry.runtime_data.async_send("dev1", {"power": 0})
    assert err.value.translation_key == "device_offline"


async def test_sensor_appears_once_a_real_reading_arrives(hass, cloud, entry) -> None:
    await _setup(hass, entry)
    cloud.status["temperature"] = 24.5
    await _refresh(entry)
    assert hass.states.get("sensor.bedroom_fan_temperature").state == "24.5"


async def test_user_flow_stores_only_the_password_hash(hass, cloud) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"],
        {CONF_REGION: "de", CONF_ACCOUNT: ACCOUNT, CONF_PASSWORD: PASSWORD},
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert CONF_PASSWORD not in result["data"]
    assert result["data"][CONF_PASSWORD_MD5] == password_hash(PASSWORD)


async def test_user_flow_wrong_password(hass, cloud) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"],
        {CONF_REGION: "de", CONF_ACCOUNT: ACCOUNT, CONF_PASSWORD: "wrong"},
    )
    assert result["type"] is FlowResultType.FORM
    assert result["errors"] == {"base": "invalid_auth"}


async def test_old_entries_get_the_hash_instead_of_the_password(hass, cloud) -> None:
    old = MockConfigEntry(
        domain=DOMAIN,
        version=1,
        data={
            CONF_REGION: "de",
            CONF_ACCOUNT: ACCOUNT,
            CONF_PASSWORD: PASSWORD,
            "installer": False,
        },
    )
    await _setup(hass, old)
    assert old.version == 2
    assert CONF_PASSWORD not in old.data
    assert old.data[CONF_PASSWORD_MD5] == password_hash(PASSWORD)
    assert old.state is ConfigEntryState.LOADED


async def test_refused_sign_in_asks_to_sign_in_again(hass, cloud, entry) -> None:
    cloud.password_md5 = password_hash("changed in the app")
    await _setup(hass, entry)
    assert entry.state is ConfigEntryState.SETUP_ERROR
    flows = hass.config_entries.flow.async_progress()
    assert [f["context"]["source"] for f in flows] == [config_entries.SOURCE_REAUTH]

    result = await hass.config_entries.flow.async_configure(
        flows[0]["flow_id"], {CONF_PASSWORD: "changed in the app"}
    )
    await hass.async_block_till_done()
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "reauth_successful"
    assert entry.data[CONF_PASSWORD_MD5] == password_hash("changed in the app")
    assert entry.state is ConfigEntryState.LOADED


async def test_diagnostics_redact_the_account_and_identifiers(hass, cloud, entry) -> None:
    await _setup(hass, entry)
    diag = await async_get_config_entry_diagnostics(hass, entry)
    assert diag["entry"]["data"][CONF_ACCOUNT] == "**REDACTED**"
    assert diag["entry"]["data"][CONF_PASSWORD_MD5] == "**REDACTED**"
    device = diag["devices"][0]
    assert device["supported"] is True
    assert device["info"]["device_model"] == "fan02-w"
    assert device["info"]["sn"] == "**REDACTED**"
    assert device["status"]["speed"] == 60
    assert diag["skipped_devices"] == 1


async def test_card_files_are_served_uncached_and_nothing_else(
    hass, cloud, entry, hass_client_no_auth
) -> None:
    await _setup(hass, entry)
    client = await hass_client_no_auth()
    resp = await client.get("/dreammaker/dream-maker-fan-card.js")
    assert resp.status == 200
    assert resp.headers["Content-Type"].startswith("text/javascript")
    assert resp.headers["Cache-Control"].startswith("no-cache")
    outside = ("/dreammaker/../manifest.json", "/dreammaker/%2e%2e/api.py", "/dreammaker/nope.js")
    for path in outside:
        assert (await client.get(path)).status == 404


async def test_fan_reports_zero_while_off_and_keeps_its_speed(hass, cloud, entry) -> None:
    cloud.status["power"] = 0
    await _setup(hass, entry)
    fan = hass.states.get(FAN)
    assert fan.state == "off"
    assert fan.attributes["percentage"] == 0
    assert fan.attributes["saved_percentage"] == 60


async def test_device_page_shows_the_model_name(hass, cloud, entry) -> None:
    from homeassistant.helpers import device_registry as dr

    await _setup(hass, entry)
    (device,) = dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    assert (device.model, device.model_id) == ("Feel Fan Plus", "fan02-w")


async def test_a_new_value_shows_at_once_while_the_cloud_lags(hass, cloud, entry) -> None:
    await _setup(hass, entry)
    cloud.lagging = True  # the cloud still reports the old speed for a while
    await hass.services.async_call(
        "fan", "set_percentage", {"entity_id": FAN, "percentage": 20}, blocking=True
    )
    await _refresh(entry)
    assert hass.states.get(FAN).attributes["percentage"] == 20


async def test_each_fan_of_the_account_is_its_own_device(hass, cloud, entry) -> None:
    cloud.add_fan("dev3", "Office fan", speed=30)
    await _setup(hass, entry)
    assert hass.states.get(FAN).attributes["percentage"] == 60
    assert hass.states.get("fan.office_fan").attributes["percentage"] == 30
    await hass.services.async_call(
        "fan",
        "set_preset_mode",
        {"entity_id": "fan.office_fan", "preset_mode": "Smart"},
        blocking=True,
    )
    assert cloud.sent[-1] == ("dev3", {"mode": 2})
    assert cloud.statuses["dev1"]["mode"] == 1


async def test_an_expired_session_signs_in_again_silently(hass, cloud, entry) -> None:
    await _setup(hass, entry)
    logins = cloud.logins
    cloud.session_valid = False
    await hass.services.async_call("fan", "turn_off", {"entity_id": FAN}, blocking=True)
    assert cloud.logins == logins + 1
    assert cloud.controls[-1] == {"power": 0}
    assert entry.state is ConfigEntryState.LOADED


async def test_repeated_failures_sign_in_again(hass, cloud, entry) -> None:
    await _setup(hass, entry)
    coordinator = entry.runtime_data
    logins = cloud.logins
    cloud.failing_polls = 3
    for _ in range(3):
        await _refresh(entry, devices=True)
    # two failed polls, then the third signs in again and reads the list anew
    assert cloud.logins == logins + 1
    assert coordinator.last_update_success


async def test_device_list_is_read_about_once_a_minute(hass, cloud, entry) -> None:
    await _setup(hass, entry)
    reads = cloud.list_reads
    for _ in range(3):
        await _refresh(entry)
    assert cloud.list_reads == reads


async def test_update_interval_option_applies_without_reload(hass, cloud, entry) -> None:
    await _setup(hass, entry)
    coordinator = entry.runtime_data
    result = await hass.config_entries.options.async_init(entry.entry_id)
    result = await hass.config_entries.options.async_configure(
        result["flow_id"], {CONF_SCAN_INTERVAL: 60}
    )
    await hass.async_block_till_done()
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert entry.runtime_data is coordinator  # not reloaded
    assert coordinator.update_interval.total_seconds() == 60


async def test_a_failed_state_read_keeps_the_last_state(hass, cloud, entry) -> None:
    cloud.add_fan("dev3", "Office fan", speed=30)
    await _setup(hass, entry)
    cloud.failing_info = {"dev1"}
    cloud.statuses["dev3"]["speed"] = 40
    await _refresh(entry)
    # the failing fan keeps its speed, sweep angle, ...; the other one is up to date
    assert hass.states.get(FAN).attributes["percentage"] == 60
    assert hass.states.get("select.bedroom_fan_sweep_angle").state == "90°"
    assert hass.states.get("fan.office_fan").attributes["percentage"] == 40
    assert entry.runtime_data.last_update_success


async def test_a_timeout_fails_the_poll_cleanly(hass, cloud, entry, aioclient_mock) -> None:
    await _setup(hass, entry)
    coordinator = entry.runtime_data
    coordinator.client = DreamMakerClient(async_get_clientsession(hass), None, "de")
    aioclient_mock.get(f"{REGIONS['de']['api']}device/list", exc=TimeoutError())
    await _refresh(entry, devices=True)
    assert not coordinator.last_update_success
    assert entry.state is ConfigEntryState.LOADED
    assert hass.states.get(FAN).state == "unavailable"


async def test_a_timeout_reading_one_fan_keeps_its_state(
    hass, cloud, entry, aioclient_mock
) -> None:
    await _setup(hass, entry)
    coordinator = entry.runtime_data
    coordinator.client = DreamMakerClient(async_get_clientsession(hass), None, "de")
    api = REGIONS["de"]["api"]
    devices = {"devices": [{"device_list": cloud.devices}]}
    aioclient_mock.get(f"{api}device/list", json={"code": 0, "data": devices})
    aioclient_mock.post(f"{api}device/deviceinfo/product/prod1/device/dev1", exc=TimeoutError())
    await _refresh(entry, devices=True)
    assert coordinator.last_update_success
    assert hass.states.get(FAN).attributes["percentage"] == 60


async def test_a_session_still_refused_after_signing_in_is_no_auth_failure(
    hass, cloud, entry
) -> None:
    await _setup(hass, entry)
    cloud.session_broken = True
    with pytest.raises(HomeAssistantError) as err:
        await hass.services.async_call("fan", "turn_off", {"entity_id": FAN}, blocking=True)
    assert err.value.translation_key == "command_failed"
    await _refresh(entry, devices=True)
    assert not entry.runtime_data.last_update_success
    await hass.async_block_till_done()
    # the password is fine: no "sign in again" request
    assert hass.config_entries.flow.async_progress() == []
    assert entry.state is ConfigEntryState.LOADED


async def test_concurrent_expired_sessions_sign_in_once(hass, cloud, entry) -> None:
    cloud.add_fan("dev3", "Office fan", speed=30)
    await _setup(hass, entry)
    logins = cloud.logins
    cloud.session_valid = False
    await _refresh(entry, devices=True)
    await asyncio.gather(
        entry.runtime_data.async_send("dev1", {"speed": 10}),
        entry.runtime_data.async_send("dev3", {"speed": 20}),
    )
    assert cloud.logins == logins + 1


async def test_partial_multi_key_command_keeps_what_took_effect(hass, cloud, entry) -> None:
    cloud.status["power"] = 0
    await _setup(hass, entry)
    coordinator = entry.runtime_data
    cloud.lagging = True
    real_control = coordinator.client.control

    async def control(product_id, device_id, resource_id, comm_version, props):
        if "speed" in props:
            raise DreamMakerError("speed refused")
        await real_control(product_id, device_id, resource_id, comm_version, props)

    coordinator.client.control = control
    with pytest.raises(HomeAssistantError):
        await hass.services.async_call(
            "fan", "turn_on", {"entity_id": FAN, "percentage": 100}, blocking=True
        )
    # power went through: shown at once; the refused speed is not
    assert hass.states.get(FAN).state == "on"
    assert coordinator.data["dev1"]["status"]["speed"] == 60


async def test_account_is_normalised_once(hass, cloud) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"],
        {CONF_REGION: "de", CONF_ACCOUNT: f" {ACCOUNT} ", CONF_PASSWORD: PASSWORD},
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"][CONF_ACCOUNT] == ACCOUNT
    assert result["result"].unique_id == f"de:{ACCOUNT}"


async def test_a_fan_added_to_the_account_gets_its_entities(hass, cloud, entry) -> None:
    await _setup(hass, entry)
    assert hass.states.get("fan.office_fan") is None
    cloud.add_fan("dev3", "Office fan", speed=30)
    await _refresh(entry, devices=True)
    assert hass.states.get("fan.office_fan").attributes["percentage"] == 30
    assert hass.states.get("switch.office_fan_oscillation").state == "on"
    assert hass.states.get("number.office_fan_auto_off_timer") is not None
    assert hass.states.get("binary_sensor.office_fan_fault") is not None


async def test_only_a_fan_gone_from_the_account_can_be_removed(hass, cloud, entry) -> None:
    from homeassistant.helpers import device_registry as dr

    from custom_components.dreammaker import async_remove_config_entry_device

    cloud.add_fan("dev3", "Office fan", speed=30)
    await _setup(hass, entry)
    devices = {
        next(iter(device.identifiers))[1]: device
        for device in dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    }
    current, gone = devices["dev1"], devices["dev3"]
    cloud.devices = [d for d in cloud.devices if d["device_id"] != "dev3"]
    await _refresh(entry, devices=True)
    assert not await async_remove_config_entry_device(hass, entry, current)
    assert await async_remove_config_entry_device(hass, entry, gone)


async def test_entries_from_a_newer_version_are_not_loaded(hass, cloud) -> None:
    newer = MockConfigEntry(
        domain=DOMAIN,
        version=3,
        data={CONF_REGION: "de", CONF_ACCOUNT: ACCOUNT, CONF_PASSWORD_MD5: "x"},
    )
    await _setup(hass, newer)
    assert newer.state is ConfigEntryState.MIGRATION_ERROR
