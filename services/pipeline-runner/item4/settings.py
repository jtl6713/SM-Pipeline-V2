from __future__ import annotations

from functools import lru_cache
import re
from typing import Any

from airtable.client import AirtableClient
from airtable.constants import PIPELINE_SETTINGS_TABLE
from config import load_settings


class PipelineSettings:
    def __init__(self, client: AirtableClient) -> None:
        self._client = client
        self._cache: dict[str, str] = {}

    def get(self, name: str) -> str:
        if name in self._cache:
            return self._cache[name]
        formula = f"AND({{Active}}=1,{{Setting_Name}}='{name.replace(chr(39), chr(92)+chr(39))}')"
        rows = self._client.list_records(PIPELINE_SETTINGS_TABLE, formula=formula, max_records=1)
        value = ""
        if rows:
            value = str(rows[0].get("fields", {}).get("Setting_Value") or "").strip()
        self._cache[name] = value
        return value

    def get_pair(self, first: str, second: str) -> tuple[str, str]:
        """Read two immediately-needed ordinary settings in one bounded request.

        This is an invocation-local snapshot, not a shared cache. A three-row
        sentinel detects ambiguous/truncated active duplicates; defer to the
        original exact-name lookups in that exceptional case. Never widen a
        failed query or use this for an optional/conditional setting.
        """
        names = (first, second)
        if first == second or any(name in self._cache for name in names) or any(
            not re.fullmatch(r"[A-Z0-9_]+", name) for name in names
        ):
            return self.get(first), self.get(second)
        formula = f"AND({{Active}}=1,OR({{Setting_Name}}='{first}',{{Setting_Name}}='{second}'))"
        rows = self._client.list_records(PIPELINE_SETTINGS_TABLE, formula=formula, max_records=3)
        values: dict[str, str] = {}
        if len(rows) < 3:
            for row in rows:
                fields = row.get("fields", {})
                name = fields.get("Setting_Name")
                if name not in names or name in values:
                    break
                values[name] = str(fields.get("Setting_Value") or "").strip()
            else:
                # The canonical exact-name query is complete below its cap.
                # An absent active setting keeps the same default as get().
                for name in names:
                    self._cache[name] = values.get(name, "")
                return self._cache[first], self._cache[second]
        return self.get(first), self.get(second)


def field(record: dict[str, Any], name: str) -> Any:
    return record.get("fields", {}).get(name)


@lru_cache
def _settings_client_key() -> str:
    settings = load_settings()
    return settings.get("airtable_pat") or ""


def pipeline_settings(client: AirtableClient | None = None) -> PipelineSettings:
    if client is None:
        client = AirtableClient()
    return PipelineSettings(client)
