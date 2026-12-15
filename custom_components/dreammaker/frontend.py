"""The integration's dashboard card (www/): served and loaded on every dashboard.

- Serves www/ at URL_BASE (its files listed once, at setup, off the event loop).
  Every file is revalidated on each load (no-cache), so a new version of the card
  applies on the next page load, including the modules the card imports (they have
  no version in their URL); stale-if-error keeps the cached copy while Home
  Assistant restarts.
- Loads the card on every dashboard: registered as a Lovelace resource (as the Marketplace
  does), or injected in the page when resources are managed in YAML. Its URL
  carries the integration's version (manifest.json, the one place it is written):
  the card shows it in the browser console, and an update rewrites the resource.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Final

from aiohttp import web
from homeassistant.core import HomeAssistant
from homeassistant.helpers.http import HomeAssistantView
from homeassistant.loader import async_get_integration

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

URL_BASE: Final = f"/{DOMAIN}"
WWW: Final = (Path(__file__).parent / "www").resolve()
# The one module dashboards load; it imports the rest of the card.
CARD_MODULE: Final = f"{URL_BASE}/dream-maker-fan-card.js"
CACHE_CONTROL: Final = "no-cache, stale-if-error=86400"
# Explicit types: a module served with another type is refused by the browser.
CONTENT_TYPES: Final = {".js": "text/javascript"}


def _card_files() -> dict[str, Path]:
    """The card's files by URL name: only files in www/ of the types the card is made of.

    Disk access, so run in the executor, once at setup (the handler only looks up).
    """
    return {
        path.relative_to(WWW).as_posix(): path
        for path in WWW.rglob("*")
        if path.suffix in CONTENT_TYPES and path.is_file()
    }


class CardFilesView(HomeAssistantView):
    """The card's files (public, like any dashboard resource)."""

    url = URL_BASE + "/{filename:.+}"
    name = f"{DOMAIN}:card"
    requires_auth = False

    def __init__(self, files: dict[str, Path]) -> None:
        self._files = files

    async def get(self, request: web.Request, filename: str) -> web.StreamResponse:
        path = self._files.get(filename)
        if path is None:
            raise web.HTTPNotFound
        return web.FileResponse(
            path,
            headers={"Cache-Control": CACHE_CONTROL, "Content-Type": CONTENT_TYPES[path.suffix]},
        )


def _lovelace_resources(hass: HomeAssistant):
    """The Lovelace resource collection, across Home Assistant versions."""
    lovelace = hass.data.get("lovelace")
    resources = getattr(lovelace, "resources", None)
    if resources is None and isinstance(lovelace, dict):
        resources = lovelace.get("resources")
    return resources


async def _async_add_resource(hass: HomeAssistant, url: str) -> bool:
    """Register the card as a dashboard resource (or update its version).

    False if resources are managed in YAML.
    """
    resources = _lovelace_resources(hass)
    if resources is None or not hasattr(resources, "async_create_item"):
        return False
    if hasattr(resources, "async_get_info"):
        await resources.async_get_info()  # loads the stored resources
    ours = [item for item in resources.async_items() if item["url"].split("?")[0] == CARD_MODULE]
    if not ours:
        await resources.async_create_item({"url": url, "res_type": "module"})
        _LOGGER.info("Registered the Dream Maker fan card as a dashboard resource")
    elif ours[0]["url"] != url:
        await resources.async_update_item(ours[0]["id"], {"url": url, "res_type": "module"})
        _LOGGER.info("Dream Maker fan card resource updated to %s", url)
    return True


async def async_setup_frontend(hass: HomeAssistant) -> None:
    """Serve the card and load it on the dashboards (once per start)."""
    files = await hass.async_add_executor_job(_card_files)
    hass.http.register_view(CardFilesView(files))
    version = (await async_get_integration(hass, DOMAIN)).version
    url = f"{CARD_MODULE}?v={version}"
    try:
        if await _async_add_resource(hass, url):
            return
    except Exception:
        _LOGGER.warning("Could not register the card as a dashboard resource", exc_info=True)
    if "frontend" not in hass.config.components:
        _LOGGER.warning(
            "Frontend not loaded: add the card by hand under Settings > Dashboards > "
            "Resources: %s (JavaScript module)",
            url,
        )
        return
    # Resources managed in YAML: load the card with every page instead.
    from homeassistant.components.frontend import add_extra_js_url

    add_extra_js_url(hass, url)
    _LOGGER.debug("Dashboard resources are in YAML; card loaded as extra JS")
