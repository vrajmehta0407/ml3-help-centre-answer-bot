from __future__ import annotations

import json
import re

import httpx
from app.core.config import get_settings
from app.providers.base import GeneratedDraft, LLMProvider, ProviderUnavailableError
from app.services.retrieval.retriever import RetrievedChunk


def _extract_json_payload(raw_text: str) -> dict:
    cleaned = raw_text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    else:
        brace = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if brace:
            cleaned = brace.group(0)
    return json.loads(cleaned)


class OllamaProvider(LLMProvider):
    """Local Ollama model adapter."""

    def __init__(self, base_url: str | None = None, model: str | None = None, timeout: float | None = None) -> None:
        settings = get_settings()
        self.base_url = (base_url or settings.ollama_base_url).rstrip("/")
        self._model = model or settings.ollama_model
        self.timeout = timeout or settings.llm_timeout_seconds

    @property
    def model_id(self) -> str:
        return f"ollama:{self._model}"

    def health_check(self) -> bool:
        try:
            resp = httpx.get(f"{self.base_url}/api/tags", timeout=3.0)
            return resp.status_code == 200
        except httpx.HTTPError:
            return False

    def generate(
        self,
        question: str,
        passages: list[RetrievedChunk],
        system_prompt: str,
        user_prompt: str,
    ) -> GeneratedDraft:
        payload = {
            "model": self._model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "stream": False,
            "format": "json",
            "options": {"temperature": 0.0},
        }
        try:
            resp = httpx.post(
                f"{self.base_url}/api/chat",
                json=payload,
                timeout=self.timeout,
            )
            resp.raise_for_status()
            content = resp.json()["message"]["content"]
            parsed = _extract_json_payload(content)
            return GeneratedDraft(
                answerable=bool(parsed.get("answerable", False)),
                answer=str(parsed.get("answer", "")).strip(),
                cited_chunk_ids=[str(c) for c in parsed.get("cited_chunk_ids", [])],
                abstention_reason=parsed.get("abstention_reason"),
                confidence=float(parsed.get("confidence", 0.5)),
                model_id=self.model_id,
            )
        except (httpx.HTTPError, KeyError, ValueError, json.JSONDecodeError) as exc:
            raise ProviderUnavailableError(f"Ollama generation failed: {exc}") from exc


class OpenAICompatProvider(LLMProvider):
    """OpenAI-compatible chat completions adapter."""

    def __init__(
        self,
        base_url: str | None = None,
        api_key: str | None = None,
        model: str | None = None,
        timeout: float | None = None,
    ) -> None:
        settings = get_settings()
        self.base_url = (base_url or settings.openai_base_url).rstrip("/")
        self.api_key = api_key if api_key is not None else settings.openai_api_key
        self._model = model or settings.openai_model
        self.timeout = timeout or settings.llm_timeout_seconds

    @property
    def model_id(self) -> str:
        return f"openai_compat:{self._model}"

    def health_check(self) -> bool:
        return bool(self.api_key)

    def generate(
        self,
        question: str,
        passages: list[RetrievedChunk],
        system_prompt: str,
        user_prompt: str,
    ) -> GeneratedDraft:
        if not self.api_key:
            raise ProviderUnavailableError("OPENAI_API_KEY is not configured.")
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self._model,
            "temperature": 0.0,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        }
        try:
            resp = httpx.post(
                f"{self.base_url}/chat/completions",
                headers=headers,
                json=payload,
                timeout=self.timeout,
            )
            resp.raise_for_status()
            content = resp.json()["choices"][0]["message"]["content"]
            parsed = _extract_json_payload(content)
            return GeneratedDraft(
                answerable=bool(parsed.get("answerable", False)),
                answer=str(parsed.get("answer", "")).strip(),
                cited_chunk_ids=[str(c) for c in parsed.get("cited_chunk_ids", [])],
                abstention_reason=parsed.get("abstention_reason"),
                confidence=float(parsed.get("confidence", 0.5)),
                model_id=self.model_id,
            )
        except (httpx.HTTPError, KeyError, IndexError, ValueError, json.JSONDecodeError) as exc:
            raise ProviderUnavailableError(f"OpenAI-compatible generation failed: {exc}") from exc
