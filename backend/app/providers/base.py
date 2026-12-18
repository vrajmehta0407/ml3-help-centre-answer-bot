from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field

from app.services.retrieval.retriever import RetrievedChunk


class ProviderUnavailableError(RuntimeError):
    """Raised when an external or configured model provider fails or times out."""


@dataclass
class GeneratedDraft:
    answerable: bool
    answer: str
    cited_chunk_ids: list[str] = field(default_factory=list)
    abstention_reason: str | None = None
    confidence: float = 0.0
    model_id: str = "unknown"


class LLMProvider(ABC):
    """Provider interface for grounded answer generation."""

    @property
    @abstractmethod
    def model_id(self) -> str:
        """Identifier of the underlying model/adapter."""

    @abstractmethod
    def health_check(self) -> bool:
        """Return True if the provider is ready to accept requests."""

    @abstractmethod
    def generate(
        self,
        question: str,
        passages: list[RetrievedChunk],
        system_prompt: str,
        user_prompt: str,
    ) -> GeneratedDraft:
        """Generate a structured grounded draft strictly from retrieved passages."""
