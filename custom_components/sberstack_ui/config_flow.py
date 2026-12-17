"""Set up a single SberStack panel without account credentials."""

from typing import Any

import voluptuous as vol
from homeassistant import config_entries
from homeassistant.config_entries import ConfigFlowResult

from . import DOMAIN


class SberStackFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Confirm registration of the local panel."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        self._async_abort_entries_match()
        if user_input is None:
            return self.async_show_form(step_id="user", data_schema=vol.Schema({}))
        return self.async_create_entry(title="SberStack UI", data={})
