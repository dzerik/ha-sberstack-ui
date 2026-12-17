import pytest
from homeassistant.components import frontend
from homeassistant.config_entries import SOURCE_USER, ConfigEntryState
from homeassistant.data_entry_flow import FlowResultType
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.sberstack_ui import DOMAIN

pytestmark = pytest.mark.usefixtures("enable_custom_integrations")


async def test_panel(hass):
    one = MockConfigEntry(domain="sboom_ha", state=ConfigEntryState.LOADED)
    two = MockConfigEntry(domain="sboom_ha", state=ConfigEntryState.LOADED)
    for speaker in (one, two):
        speaker.add_to_hass(hass)
    flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    assert flow["type"] is FlowResultType.FORM
    result = await hass.config_entries.flow.async_configure(flow["flow_id"], {})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    entry = result["result"]

    def resources():
        return [
            url
            for url in hass.data[frontend.DATA_EXTRA_MODULE_URL].urls
            if url.startswith("/sberstack_ui_static/cards.js?v=")
        ]

    version = hass.data[frontend.DATA_PANELS]["sberstack"].config["version"]
    expected = [f"/sberstack_ui_static/cards.js?v={version}"]
    assert resources() == expected

    def modules():
        return hass.data[frontend.DATA_PANELS]["sberstack"].config["modules"]

    assert modules() == {
        "sboom_ha": True,
        "zvuk": False,
        "sberhome": False,
        "sber_mqtt_bridge": False,
    }
    for domain in ("sberhome", "sber_mqtt_bridge"):
        provider = MockConfigEntry(domain=domain)
        provider.add_to_hass(hass)
        provider.mock_state(hass, ConfigEntryState.LOADED)
        await hass.async_block_till_done()
        assert modules()[domain] is True
        provider.mock_state(hass, ConfigEntryState.NOT_LOADED)
        await hass.async_block_till_done()
        assert modules()[domain] is False
    for speaker, live in ((one, True), (two, False)):
        speaker.mock_state(hass, ConfigEntryState.NOT_LOADED)
        await hass.async_block_till_done()
        assert modules()["sboom_ha"] is live
    zvuk = MockConfigEntry(domain="zvuk")
    zvuk.add_to_hass(hass)
    zvuk.mock_state(hass, ConfigEntryState.LOADED)
    await hass.async_block_till_done()
    assert modules()["zvuk"] is True and not modules()["sboom_ha"]
    assert await hass.config_entries.async_unload(entry.entry_id)
    zvuk.mock_state(hass, ConfigEntryState.NOT_LOADED)
    await hass.async_block_till_done()
    assert not frontend.async_panel_exists(hass, "sberstack")
    assert not resources()
    assert await hass.config_entries.async_setup(entry.entry_id)
    assert resources() == expected
    assert not any(modules().values())


async def test_foreign_route(hass):
    frontend.async_register_built_in_panel(
        hass, "custom", frontend_url_path="sberstack", sidebar_title="Foreign"
    )
    entry = MockConfigEntry(domain=DOMAIN)
    entry.add_to_hass(hass)
    assert not await hass.config_entries.async_setup(entry.entry_id)
    assert hass.data[frontend.DATA_PANELS]["sberstack"].sidebar_title == "Foreign"
