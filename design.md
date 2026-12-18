# Design System & UI/UX Specification — Help Centre Answer Bot

## 1. Creative direction

### Product design concept: Editorial Knowledge Workspace
Design a polished, contemporary SaaS product that feels like a premium customer-support workspace: editorial typography, crisp structure, warm paper-like surfaces, confident color accents and carefully composed information cards.

**This is not glassmorphism.** Do not use translucent cards, frosted glass, backdrop blur, floating glass panels, neon gradients or blurred blobs. The interface should feel tactile and editorial through solid surfaces, typography, spacing, borders and purposeful color.

Visual references in spirit: the clarity of Linear, the calm organization of Notion, and the operational focus of modern customer-support workspaces—without copying any product's exact interface.

### Experience principles
- **Clarity before decoration:** users should understand where to ask, what the answer is based on and what needs review.
- **Evidence is visible:** citations are a first-class part of the answer, not hidden metadata.
- **Calm confidence:** use color to communicate state, not to decorate every surface.
- **Editorial composition:** strong headings, short explanatory copy, varied but disciplined card layouts.
- **Warm and human:** avoid sterile all-white screens; use a subtle warm neutral foundation.
- **Functional motion:** animation confirms state changes and guides attention; it never distracts.

## 2. Six-color palette
Four primary brand colors plus two supporting neutrals.

| Token | Hex | Role |
|---|---|---|
| `brand.indigo` | `#5146D8` | Main actions, active navigation, focus, key links |
| `brand.coral` | `#F07868` | Human attention, review-needed accents, selected highlights |
| `brand.teal` | `#269E8B` | Successful ingestion, grounded/verified states |
| `brand.amber` | `#E6B64C` | Warnings, stale-content notices, pending review |
| `neutral.paper` | `#F7F6F2` | App background and warm canvas |
| `neutral.ink` | `#25263A` | Primary text, dark surfaces, high-contrast headings |

### Usage rules
- Indigo is the dominant interaction color; use it for primary buttons and active navigation.
- Coral is an accent, not a second primary action color. Reserve it for attention and review.
- Teal signals success or verified completion.
- Amber signals caution, pending work or uncertain freshness.
- Paper is the main light background; use white (`#FFFFFF`) as a surface tint, not as an additional brand color.
- Ink is for text and occasional high-contrast panels.
- Use semantic red for destructive/error states only when needed, and muted gray for disabled/secondary UI; these are functional status neutrals, not brand colors.
- Maintain WCAG AA contrast for text and controls. Do not place small white text on amber.

## 3. Typography
- Preferred typeface: **Inter** or **Geist Sans** for interface text.
- Optional editorial display accent: **DM Sans** or **Manrope**; keep the product primarily sans-serif.
- Page title: 30–36 px, 650–750 weight, tight line height.
- Section title: 18–22 px, 600–700 weight.
- Card title: 14–16 px, 600 weight.
- Body: 14–16 px, 400–500 weight, line height 1.5–1.65.
- Supporting labels: 12–13 px, 500 weight.
- Use tabular numerals for analytics and counts.
- Avoid oversized marketing typography inside operational screens.

## 4. Layout and shape language
- Desktop app shell: 248 px left sidebar, flexible content area, optional 320–360 px contextual side panel.
- Main content max width: 1440 px; reading-heavy pages may use 1100–1200 px.
- Page padding: 28–36 px desktop, 20–24 px tablet, 16 px mobile.
- Spacing scale: 4, 8, 12, 16, 20, 24, 32, 40, 48.
- Card radius: 12–16 px; input/button radius: 9–11 px; pills: fully rounded.
- Borders: 1 px solid warm gray such as `#E7E4DD`.
- Shadows: very subtle and rare; prefer border separation over elevation.
- Avoid making every element a card. Use whitespace, dividers and section headings to establish hierarchy.

## 5. App shell and navigation
### Sidebar
- Solid warm-white or white surface with a thin right border.
- Top: compact brand mark and product name.
- Primary navigation:
  - Overview
  - Customer Chat
  - Knowledge Base
  - Review Queue
  - Evaluations
  - Analytics
- Bottom: Help & documentation, settings, signed-in profile.
- Active item: pale indigo-tinted solid background, indigo icon/text and a narrow active indicator.
- Show review count as a small coral/amber badge only when count is nonzero.
- On mobile, collapse into a drawer or bottom navigation with a clear menu trigger.

### Top bar
- Breadcrumb or page context on the left.
- Global search only if implemented and useful.
- System status, notifications and profile on the right.
- Keep the top bar compact; avoid decorative oversized headers.

## 6. Page specifications

### 6.1 Overview dashboard
Purpose: give support administrators a quick operational picture.
- Greeting and concise page description.
- Four KPI cards: indexed articles, questions evaluated, answer coverage, questions needing review. Use real backend values; never hard-code challenge metrics as live operational data.
- Main area: answer/abstention trend chart and recent activity.
- Side panel: knowledge-base health, model connection and pending review summary.
- Use indigo for primary chart series, teal for successful states, amber/coral for review signals.
- Empty state explains how to ingest articles or run the first evaluation.

### 6.2 Customer chat
Purpose: make asking a question effortless and make evidence easy to inspect.
- Focused two-column desktop layout: conversation area (flexible) and evidence/source panel (300–360 px).
- Conversation background uses paper; message surfaces are solid white with subtle borders.
- Customer messages: right aligned, ink text, restrained indigo-tinted surface.
- Bot answers: left aligned, white surface, clear answer typography and a visible “Based on help-centre articles” label.
- Citations appear as compact numbered source chips/cards with article title, optional section and “Open source” action.
- Add feedback controls: Helpful / Not helpful.
- Abstention state uses a warm amber notice with plain language: “I couldn’t find enough information in the help centre to answer this reliably.” Offer “Send for human review” when enabled.
- Conflicting or possibly outdated source state must be explicit; do not display a normal verified-success treatment.
- Composer: multiline input, send action, keyboard shortcut hint and clear disabled/loading states.
- Suggested questions may appear before the first message; use examples only if clearly labeled as suggestions.

### 6.3 Knowledge base
Purpose: inspect and maintain article sources.
- Header with article count, indexing status and “Add articles” primary action.
- Search field and filters: status, freshness, source type, last indexed.
- Table/list columns: article title, source, version, freshness, indexing status, last updated, actions.
- Use compact status labels: Indexed (teal), Processing (indigo), Needs review (amber), Failed (semantic error), Inactive (muted).
- Article detail view shows extracted content preview, metadata, chunk count and version history.
- Ingestion flow: file selection, validation, processing progress, result summary and per-file errors.
- Never show fake article titles or pretend files were indexed when no source data exists.

### 6.4 Review queue
Purpose: help humans resolve uncertainty efficiently.
- Queue tabs/filters: Unanswered, Low evidence, Conflicting sources, Possibly outdated, User feedback.
- Each item preview shows customer question, reason, timestamp and status.
- Detail view shows retrieved passages, source article versions, model output if one exists, and why it was flagged.
- Actions: Mark resolved, Mark not covered, Request article update, Add internal note.
- Do not let an admin silently convert an unsupported answer into a verified answer without recording the resolution.

### 6.5 Evaluation
Purpose: make challenge performance measurable and repeatable.
- Dataset/run selector with model, prompt and index version metadata.
- Summary cards: total questions, supported answers, abstentions, flagged cases and groundedness/citation metrics.
- Results table: question, expected status, predicted status, citation count, evaluation outcome.
- Detail drawer shows answer, expected reference (if supplied), citations and reviewer notes.
- Clearly distinguish automatic metrics from human-reviewed scores.
- Include CSV/JSON export.

### 6.6 Analytics
- Show trends only when sufficient historical data exists.
- Charts: answer vs. abstention rate, review reasons, feedback, latency and retrieval quality.
- Include date range and filters.
- Avoid vanity charts and invented data. For a fresh installation, show a useful empty state.

### 6.7 Authentication
- Clean, centered sign-in layout on paper background.
- Product mark, concise headline and minimal form.
- Solid white form surface with border; no glass effect.
- Provide validation, password visibility and clear error messages.
- Only expose sign-up if the chosen deployment requires it; admin provisioning may be controlled.

### 6.8 Settings
- Sections for model provider, retrieval settings, confidence/abstention thresholds, retention, users/roles and system health.
- Mark settings that affect answer quality as advanced and explain their impact.
- Threshold changes should be auditable and followed by evaluation.

## 7. Component library
Build reusable components:
- `AppShell`, `Sidebar`, `Topbar`, `PageHeader`
- `MetricCard`, `StatusBadge`, `EmptyState`, `ErrorState`
- `ChatThread`, `MessageBubble`, `ChatComposer`
- `CitationCard`, `EvidencePanel`, `AbstentionNotice`
- `ArticleTable`, `ArticleStatus`, `IngestionProgress`
- `ReviewQueueList`, `ReviewDetail`
- `EvaluationSummary`, `EvaluationTable`, `MetricChart`
- `ConfirmDialog`, `Toast`, `Tooltip`, `Skeleton`

Every component must support loading, empty, error and disabled states where applicable.

## 8. Interaction and motion
- Use short transitions (140–220 ms) for hover, focus and state changes.
- Use 180–260 ms for drawer/modal entrance.
- Prefer opacity and small translate transitions; avoid parallax, springy bouncing and large page movement.
- Chat answer: subtle fade/slide-in once; streaming text should remain readable and not jump the layout.
- Ingestion: clear progress stepper with status labels.
- Tables: restrained row hover and selected-row state.
- Respect `prefers-reduced-motion`.
- No auto-playing decorative animation.

## 9. Iconography and illustration
- Use one consistent outline icon family (Lucide-style).
- Icons are functional and paired with labels where meaning is not obvious.
- Avoid emoji as primary interface icons.
- Use small editorial illustrations only for meaningful empty states (empty knowledge base, no review items); use a limited palette and no decorative stock imagery.

## 10. Responsive behavior
- Desktop: persistent sidebar and optional evidence panel.
- Tablet: collapsible sidebar; evidence panel becomes a drawer.
- Mobile: single-column chat, full-width composer, compact top bar and horizontally scrollable data filters where necessary.
- Tables become stacked row cards or controlled horizontal scroll with accessible labels.
- Keep touch targets at least 44 × 44 px.

## 11. Accessibility
- Semantic landmarks and heading order.
- Keyboard navigation for sidebar, chat, tables, dialogs and menus.
- Visible focus ring using indigo with adequate contrast.
- Announce new chat messages and status updates to screen readers.
- Do not use color alone to communicate status; pair color with text/icon.
- Meet WCAG AA contrast for text and controls.
- Label form controls and provide useful validation text.

## 12. Content and microcopy
- Tone: calm, direct, helpful and transparent.
- Prefer “I couldn’t confirm that from the help-centre articles” over “I don't know anything.”
- Use “Sources” or “Articles used” for citations.
- Use “Needs human review” for uncertain cases.
- Avoid claims such as “100% accurate,” “guaranteed answer” or “fully automated support.”
- Explain when the system cannot access current account-specific information.

## 13. Design acceptance checklist
- [ ] No glassmorphism, frosted panels, backdrop blur or neon gradient backgrounds.
- [ ] Four primary colors and two supporting neutrals are applied consistently.
- [ ] Customer chat makes citations prominent and inspectable.
- [ ] Abstention and human-review states are visually distinct.
- [ ] Admin screens are clean, dense enough for work and not dashboard clutter.
- [ ] Every page has loading, empty, error and success states.
- [ ] Responsive behavior is defined for desktop, tablet and mobile.
- [ ] Keyboard and contrast requirements are met.
- [ ] Charts and KPI values come from actual data.
- [ ] Motion is subtle and respects reduced-motion preferences.
