"""The cloud client's request handling, against a mocked HTTP session."""

from __future__ import annotations

import aiohttp
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession
import pytest
from pytest_homeassistant_custom_component.test_util.aiohttp import AiohttpClientMocker

from custom_components.dreammaker.api import (
    REGIONS,
    DreamMakerAuthError,
    DreamMakerClient,
    DreamMakerError,
    DreamMakerSessionError,
    normalize_account,
)

API = REGIONS["de"]["api"]


def _client(hass: HomeAssistant) -> DreamMakerClient:
    return DreamMakerClient(async_get_clientsession(hass), None, "de")


@pytest.mark.parametrize("status", [401, 403])
async def test_refused_request_is_a_session_error(
    hass: HomeAssistant, aioclient_mock: AiohttpClientMocker, status: int
) -> None:
    aioclient_mock.get(f"{API}device/list", status=status, text="")
    with pytest.raises(DreamMakerSessionError) as err:
        await _client(hass).device_list()
    # not a refusal of the credentials: signing in again may fix it
    assert not isinstance(err.value, DreamMakerAuthError)


async def test_timeout_is_a_cloud_error(
    hass: HomeAssistant, aioclient_mock: AiohttpClientMocker
) -> None:
    aioclient_mock.post(f"{API}device/deviceinfo/product/p/device/d", exc=TimeoutError())
    with pytest.raises(DreamMakerError) as err:
        await _client(hass).device_info("p", "d")
    assert not isinstance(err.value, DreamMakerSessionError)
    assert "TimeoutError" in str(err.value)


async def test_network_error_text_is_not_echoed(
    hass: HomeAssistant, aioclient_mock: AiohttpClientMocker
) -> None:
    # aiohttp's message can hold the whole URL, the sign-in's password hash included
    aioclient_mock.get(
        f"{API}user/account", exc=aiohttp.ClientError(f"{API}user/account?password_md5=abc")
    )
    with pytest.raises(DreamMakerError) as err:
        await _client(hass).login("me@example.com", "abc")
    assert "password_md5" not in str(err.value)
    assert "ClientError" in str(err.value)


async def test_credential_code_at_sign_in_is_an_auth_error(
    hass: HomeAssistant, aioclient_mock: AiohttpClientMocker
) -> None:
    aioclient_mock.get(f"{API}user/account", json={"code": 104, "msg": "password error"})
    with pytest.raises(DreamMakerAuthError):
        await _client(hass).login("me@example.com", "abc")


async def test_session_wording_at_sign_in_is_not_an_auth_error(
    hass: HomeAssistant, aioclient_mock: AiohttpClientMocker
) -> None:
    aioclient_mock.get(f"{API}user/account", json={"code": 500, "msg": "login busy"})
    with pytest.raises(DreamMakerError) as err:
        await _client(hass).login("me@example.com", "abc")
    assert not isinstance(err.value, (DreamMakerAuthError, DreamMakerSessionError))


async def test_credential_code_on_another_call_is_a_session_error(
    hass: HomeAssistant, aioclient_mock: AiohttpClientMocker
) -> None:
    aioclient_mock.get(f"{API}device/list", json={"code": 107, "msg": "no account"})
    with pytest.raises(DreamMakerSessionError):
        await _client(hass).device_list()


async def test_sign_in_keeps_the_app_key(
    hass: HomeAssistant, aioclient_mock: AiohttpClientMocker
) -> None:
    aioclient_mock.get(f"{API}user/account", json={"code": 0, "data": {"app_key": "k1"}})
    client = _client(hass)
    await client.login(" me@example.com ", "abc")
    assert client.app_key == "k1"
    _method, url, _data, _headers = aioclient_mock.mock_calls[-1]
    assert url.query["account"] == "me@example.com"
    assert url.query["type"] == "0"


def test_account_normalisation() -> None:
    assert normalize_account(" Me@Example.COM\t") == "Me@Example.COM"
    assert normalize_account(" +33 6 12 34 ") == "+3361234"
