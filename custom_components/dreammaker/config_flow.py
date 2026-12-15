"""Config flow: sign in to the Dream Maker account, and sign in again when asked.

Only the password's hash is stored (what the cloud receives at sign-in), never the
password itself.
"""

from __future__ import annotations

from collections.abc import Mapping
import logging
from typing import Any

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlow,
)
from homeassistant.core import callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import (
    TextSelector,
    TextSelectorConfig,
    TextSelectorType,
)
import voluptuous as vol

from . import CONFIG_VERSION, async_get_ssl_context
from .api import (
    REGIONS,
    DreamMakerAuthError,
    DreamMakerClient,
    DreamMakerError,
    normalize_account,
    password_hash,
)
from .const import (
    CONF_ACCOUNT,
    CONF_PASSWORD,
    CONF_PASSWORD_MD5,
    CONF_REGION,
    CONF_SCAN_INTERVAL,
    DEFAULT_SCAN_INTERVAL,
    DOMAIN,
    SCAN_INTERVAL_RANGE,
)

_LOGGER = logging.getLogger(__name__)

# a masked field, whatever its name
PASSWORD_SELECTOR = TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD))


class DreamMakerOptionsFlow(OptionsFlow):
    """Options: how often the cloud is polled."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if user_input is not None:
            return self.async_create_entry(data=user_input)
        current = self.config_entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL)
        low, high = SCAN_INTERVAL_RANGE
        return self.async_show_form(
            step_id="init",
            data_schema=vol.Schema(
                {
                    vol.Required(CONF_SCAN_INTERVAL, default=current): vol.All(
                        vol.Coerce(int), vol.Range(min=low, max=high)
                    )
                }
            ),
        )


class DreamMakerConfigFlow(ConfigFlow, domain=DOMAIN):
    """Handle the account sign-in flow."""

    # 2: the password's hash is stored instead of the password (see __init__).
    VERSION = CONFIG_VERSION

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> DreamMakerOptionsFlow:
        return DreamMakerOptionsFlow()

    async def _sign_in(
        self, region: str, account: str, password_md5: str, errors: dict[str, str]
    ) -> dict | None:
        """Try the credentials; the account data, or None with `errors` set."""
        session = async_get_clientsession(self.hass)
        try:
            ssl_context = await async_get_ssl_context(self.hass)
            client = DreamMakerClient(session, ssl_context, region)
            return await client.login(account, password_md5)
        except DreamMakerAuthError as err:
            _LOGGER.debug("Dream Maker sign-in refused: %s", err)
            errors["base"] = "invalid_auth"
        except DreamMakerError as err:
            _LOGGER.debug("Dream Maker cloud unreachable: %s", err)
            errors["base"] = "cannot_connect"
        return None

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}

        if user_input is not None:
            region = user_input[CONF_REGION]
            # one spelling for the unique id, the stored account and the sign-in
            account = normalize_account(user_input[CONF_ACCOUNT])
            password_md5 = password_hash(user_input[CONF_PASSWORD])
            data = await self._sign_in(region, account, password_md5, errors)
            if data is not None:
                await self.async_set_unique_id(f"{region}:{account}")
                self._abort_if_unique_id_configured()
                name = data.get("nickname") or data.get("telephone") or data.get("email") or account
                return self.async_create_entry(
                    title=f"Dream Maker ({name})",
                    data={
                        CONF_REGION: region,
                        CONF_ACCOUNT: account,
                        CONF_PASSWORD_MD5: password_md5,
                    },
                )

        schema = vol.Schema(
            {
                vol.Required(
                    CONF_REGION, default=(user_input or {}).get(CONF_REGION, "de")
                ): vol.In({key: meta["label"] for key, meta in REGIONS.items()}),
                vol.Required(CONF_ACCOUNT, default=(user_input or {}).get(CONF_ACCOUNT, "")): str,
                vol.Required(CONF_PASSWORD): PASSWORD_SELECTOR,
            }
        )
        return self.async_show_form(step_id="user", data_schema=schema, errors=errors)

    async def async_step_reauth(self, entry_data: Mapping[str, Any]) -> ConfigFlowResult:
        """The cloud refused the stored credentials (e.g. the password changed)."""
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        entry = self._get_reauth_entry()
        errors: dict[str, str] = {}
        if user_input is not None:
            password_md5 = password_hash(user_input[CONF_PASSWORD])
            account = normalize_account(entry.data[CONF_ACCOUNT])
            data = await self._sign_in(entry.data[CONF_REGION], account, password_md5, errors)
            if data is not None:
                return self.async_update_reload_and_abort(
                    entry, data_updates={CONF_ACCOUNT: account, CONF_PASSWORD_MD5: password_md5}
                )
        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=vol.Schema({vol.Required(CONF_PASSWORD): PASSWORD_SELECTOR}),
            description_placeholders={"account": entry.data[CONF_ACCOUNT]},
            errors=errors,
        )
