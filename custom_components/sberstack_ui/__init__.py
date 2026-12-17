"""One local panel for the SberStack integrations visible to the current user."""

from pathlib import Path

from homeassistant.components import frontend
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntry, ConfigEntryChange
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import ConfigEntryError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.typing import ConfigType
from homeassistant.loader import async_get_integration

DOMAIN = "sberstack_ui"
ROUTE = "sberstack"
STATIC = "/sberstack_ui_static"
PROVIDER_DOMAINS = ("sboom_ha", "zvuk", "sberhome", "sber_mqtt_bridge")
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

type PanelEntry = ConfigEntry[frontend.Panel]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """The HTTP server outlives entry reloads. Register its path just once."""
    await hass.http.async_register_static_paths(
        [StaticPathConfig(STATIC, str(Path(__file__).parent / "www"), cache_headers=False)]
    )
    return True


def _modules(hass: HomeAssistant) -> dict[str, bool]:
    """Only public module flags belong in the panel configuration."""
    return {name: bool(hass.config_entries.async_loaded_entries(name)) for name in PROVIDER_DOMAINS}


def _owns_panel(hass: HomeAssistant, entry: PanelEntry) -> bool:
    return hass.data[frontend.DATA_PANELS].get(ROUTE) is entry.runtime_data


async def async_setup_entry(hass: HomeAssistant, entry: PanelEntry) -> bool:
    """Manage our route while leaving independently installed panels alone."""
    version = (await async_get_integration(hass, DOMAIN)).version
    if frontend.async_panel_exists(hass, ROUTE):
        raise ConfigEntryError(f"Panel URL /{ROUTE} is already registered")

    def publish(flags: dict[str, bool], *, update: bool) -> None:
        frontend.async_register_built_in_panel(
            hass,
            component_name="custom",
            sidebar_title="SberStack",
            sidebar_icon="mdi:layers-triple",
            frontend_url_path=ROUTE,
            update=update,
            require_admin=False,
            config={
                "version": version,
                "modules": flags,
                "_panel_custom": {
                    "name": "sberstack-panel",
                    "module_url": f"{STATIC}/panel.js?v={version}",
                    "embed_iframe": False,
                    "trust_external": False,
                },
            },
        )
        entry.runtime_data = hass.data[frontend.DATA_PANELS][ROUTE]

    flags = _modules(hass)
    publish(flags, update=False)
    cards_url = f"{STATIC}/cards.js?v={version}"
    frontend.add_extra_js_url(hass, cards_url)

    @callback
    def remove_cards() -> None:
        frontend.remove_extra_js_url(hass, cards_url)

    entry.async_on_unload(remove_cards)

    @callback
    def changed(_change: ConfigEntryChange, other: ConfigEntry) -> None:
        nonlocal flags
        if other.domain not in PROVIDER_DOMAINS or not _owns_panel(hass, entry):
            return
        fresh = _modules(hass)
        if fresh != flags:
            flags = fresh
            publish(flags, update=True)

    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL_CONFIG_ENTRY_CHANGED, changed))
    return True


async def async_unload_entry(hass: HomeAssistant, entry: PanelEntry) -> bool:
    """Only remove the exact panel instance we registered."""
    if _owns_panel(hass, entry):
        frontend.async_remove_panel(hass, ROUTE)
    return True
