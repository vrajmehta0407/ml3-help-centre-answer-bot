from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class ParsedArticle:
    article_id: str
    title: str
    source_name: str
    last_updated: str | None
    body: str
    raw_content: str
    source_hash: str


ARTICLE_ID_RE = re.compile(r"^Article:\s*([A-Za-z0-9_-]+)\s*$", re.IGNORECASE | re.MULTILINE)
LAST_UPDATED_RE = re.compile(
    r"^Last\s+updated:\s*(\d{4}-\d{2}-\d{2})\s*$", re.IGNORECASE | re.MULTILINE
)
HEADING_RE = re.compile(r"^#\s+(.+?)\s*$", re.MULTILINE)


class ArticleParseError(ValueError):
    """Raised when an article file fails schema or safety validation."""


def parse_markdown_article(raw_text: str, filename: str) -> ParsedArticle:
    """Parse a Hearth Fibre help-centre Markdown or plain-text article safely."""
    if not raw_text or not raw_text.strip():
        raise ArticleParseError(f"{filename}: file is empty.")

    normalized = raw_text.replace("\r\n", "\n").replace("\r", "\n").strip()
    source_hash = hashlib.sha256(normalized.encode("utf-8")).hexdigest()

    title_match = HEADING_RE.search(normalized)
    title = title_match.group(1).strip() if title_match else Path(filename).stem

    id_match = ARTICLE_ID_RE.search(normalized)
    if id_match:
        article_id = id_match.group(1).strip()
    else:
        stem = Path(filename).stem.strip()
        if not stem or not re.match(r"^[A-Za-z0-9_-]+$", stem):
            raise ArticleParseError(f"{filename}: missing valid Article ID.")
        article_id = stem

    date_match = LAST_UPDATED_RE.search(normalized)
    last_updated = date_match.group(1).strip() if date_match else None

    # Strip header metadata lines from body while preserving meaningful content
    body_lines: list[str] = []
    for line in normalized.split("\n"):
        stripped = line.strip()
        if title_match and stripped == f"# {title}":
            continue
        if ARTICLE_ID_RE.match(stripped) or LAST_UPDATED_RE.match(stripped):
            continue
        body_lines.append(line)

    body = "\n".join(body_lines).strip()
    if not body:
        raise ArticleParseError(f"{filename}: article body is empty after metadata headers.")

    return ParsedArticle(
        article_id=article_id,
        title=title,
        source_name=filename,
        last_updated=last_updated,
        body=body,
        raw_content=normalized,
        source_hash=source_hash,
    )
