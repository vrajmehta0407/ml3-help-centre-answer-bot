from __future__ import annotations

import re
from dataclasses import dataclass

from app.services.ingestion.parser import ParsedArticle


@dataclass(frozen=True)
class ChunkData:
    chunk_id: str
    article_id: str
    chunk_index: int
    text: str
    section: str | None
    page_number: int | None


SUBHEADING_RE = re.compile(r"^#{2,4}\s+(.+?)\s*$")


def chunk_article(
    article: ParsedArticle,
    version_number: int,
    max_chars: int = 750,
    overlap_chars: int = 100,
) -> list[ChunkData]:
    """Deterministically chunk an article while preserving title, section, and provenance."""
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", article.body) if p.strip()]
    if not paragraphs:
        paragraphs = [article.body.strip()]

    sections: list[tuple[str | None, str]] = []
    current_section: str | None = None
    buffer: list[str] = []

    for para in paragraphs:
        sub_match = SUBHEADING_RE.match(para)
        if sub_match:
            if buffer:
                sections.append((current_section, "\n\n".join(buffer)))
                buffer = []
            current_section = sub_match.group(1).strip()
        else:
            buffer.append(para)

    if buffer:
        sections.append((current_section, "\n\n".join(buffer)))

    chunks: list[ChunkData] = []
    chunk_index = 0

    for section_name, section_text in sections:
        full_prefix = f"{article.title}" + (f" — {section_name}" if section_name else "")
        if len(section_text) <= max_chars:
            chunk_id = f"{article.article_id}_v{version_number}_c{chunk_index}"
            chunks.append(
                ChunkData(
                    chunk_id=chunk_id,
                    article_id=article.article_id,
                    chunk_index=chunk_index,
                    text=f"{full_prefix}\n{section_text}",
                    section=section_name,
                    page_number=1,
                )
            )
            chunk_index += 1
            continue

        start = 0
        while start < len(section_text):
            end = min(start + max_chars, len(section_text))
            if end < len(section_text):
                split_pos = section_text.rfind("\n", start, end)
                if split_pos == -1 or split_pos <= start + max_chars // 2:
                    split_pos = section_text.rfind(". ", start, end)
                    if split_pos != -1 and split_pos > start + max_chars // 2:
                        end = split_pos + 1
                else:
                    end = split_pos

            piece = section_text[start:end].strip()
            if piece:
                chunk_id = f"{article.article_id}_v{version_number}_c{chunk_index}"
                chunks.append(
                    ChunkData(
                        chunk_id=chunk_id,
                        article_id=article.article_id,
                        chunk_index=chunk_index,
                        text=f"{full_prefix}\n{piece}",
                        section=section_name,
                        page_number=1,
                    )
                )
                chunk_index += 1

            if end >= len(section_text):
                break
            start = max(end - overlap_chars, start + 1)

    return chunks
