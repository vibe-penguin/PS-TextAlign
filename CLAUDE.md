# CLAUDE.md

Guidance for Claude Code when working in this repository.

`Prompt.md` is the authoritative product specification (Chinese). Read it before
starting any non-trivial task. This file summarizes the constraints that most
often get violated; it does not replace `Prompt.md`.

## What this project is

PS-TextAlign is a Photoshop ExtendScript (JSX) tool that aligns text *inside*
paragraph text frames — horizontally and vertically — the way Illustrator,
InDesign and Figma do. Horizontal alignment uses native paragraph justification.
Vertical alignment must be solved without moving the text layer.

The alignment happens inside the frame. It is not layer/layer-bounds alignment,
and it is not "nudge the whole text layer until it looks centered".

## Non-negotiable design principles

Violating any of these is a correctness bug, not a trade-off to negotiate:

1. **Geometry preservation** — frame position, width, height, layer transform
   matrix, rotation and scale must be byte-for-byte unchanged after alignment.
2. **Non-destructive** — no rasterizing, no converting to shape, no inserting
   blank lines, spaces or invisible characters, no editing text content, no
   moving the layer, no permanent helper layers. Fonts, sizes, colors, tracking,
   leading, space-before/after, mixed character styles, mixed paragraph styles,
   per-character baseline offsets, layer styles all survive.
3. **Idempotent** — running the same alignment 100 times must not accumulate
   offset. Switching modes must not destroy relative baseline relationships.
4. **Axis independence** — `alignHorizontal` must not touch vertical state and
   vice versa; combined alignment does horizontal first, then re-reads the real
   layout bounds, then does vertical.

Never relax these to make a feature "work". If the Photoshop text engine makes
something impossible, document the limitation in `docs/LIMITATIONS.md` and say
so plainly — do not fake it by moving the layer.

## Architecture

- Core is a self-contained library under the `PSTextAlign` namespace. It must be
  loadable via `#include` / `$.evalFile`, reusable by third-party JSX, and must
  not reference ScriptUI, call `alert`/`confirm`/`prompt`, or touch any document
  on load.
- UI (`src/ui/`) only calls the core. No alignment math in ScriptUI event
  handlers.
- Everything an API needs (document, layer, options) is passed in explicitly;
  do not depend on the current active/selected layer deep inside the core.
- If Action Manager requires switching the active layer, restore the original
  active layer and selection when done.
- Public API returns structured results (`success`, `layerId`, `changed`,
  `horizontal`, `vertical`, `warnings`, `error`). Batch calls process every
  layer, skip unsupported ones with a reason, and never abort on a single
  failure.
- History State: one suspendHistory per UI click. When called as a submodule,
  let the caller control history — no nested suspendHistory.
- Two dist files share one implementation: `dist/PSTextAlign.core.jsxinc`
  (headless, no UI) and `dist/PS-TextAlign.jsx` (core + ScriptUI). Never
  maintain two copies of the alignment algorithm; generate dist from `src/`.

## UI and live preview (Prompt2.md, 2026-12)

- `PS-TextAlign-Prototype.html` is the binding visual specification. Match its
  layout, palette, icon geometry, button proportions, active/hover states and
  interaction logic. Do not redesign it. Compare against a rendered prototype,
  not against the HTML source alone.
- Icons must show where the text block sits inside a frame. Direction arrows
  standing in for icons are not acceptable.
- Native ScriptUI button appearance is not the design target. Custom-draw with
  `onDraw` / `ScriptUIGraphics` when the host allows it. `"custom"` element
  type is not available in Photoshop's embedded ScriptUI — use a `group` with
  `preferredSize` and `onDraw` instead.
- Every alignment click must update the real Photoshop document while the
  window stays open. Simulated in-window previews do not count as live preview.
- Live refresh architecture: palette window (non-modal) on a persistent engine
  (`#targetengine "PS_TextAlign"`), one `suspendHistory` per click, then a
  forced repaint (`app.refresh()` in a try/catch). A modal `"dialog"` defers
  canvas painting; do not go back to it for interactive work.
- The in-window simulated "Live Preview" block stays only until real-document
  live preview passes a machine test; then remove it and compact the window.
- Live-refresh code belongs in the UI/controller layer. Never add repaint,
  history or UI concerns to `src/core/`.
- Do not weaken the core to make the UI work; core V1–V7 and axis/idempotency
  guarantees must not regress.

## Coding constraints

- ExtendScript: ES3-compatible JavaScript only. No `let`/`const`, arrow
  functions, template literals, `Array.prototype.map/filter/forEach`,
  `JSON` (use the bundled polyfill where needed), no Node, no browser APIs.
- English identifiers and comments. Keep debug logging behind a switch that can
  be turned off or routed to a caller-supplied callback.
- Do not assume an API or Action Manager field exists — verify it, and get the
  full text descriptor rather than poking at guessed keys.
- Save the original text descriptor before mutating; restore it on failure.
  Restore document units and other preferences after every operation.
- Minimize Action Manager round-trips and redundant descriptor reads.

## Coordinates

Keep the spaces distinct: document space, layer space, text-frame local space,
font-metric space. Align in the frame's local space so rotated/scaled layers
work; handle DPI, point/pixel conversion, non-uniform scale, sub-pixel
precision and float error. Target error ≤ 1px where supported. No hardcoded
per-font or per-size compensation values.

## Supported / unsupported

Supported: horizontal paragraph text, single- and multi-line, EN/ZH/JA/mixed,
auto-wrap, manual wrap, mixed fonts/sizes, custom tracking and leading, various
DPIs, single and multi layer. Best effort: rotated/scaled layers, per-char
baseline offsets, mixed paragraph styles, layer styles, text near canvas edges.

Not supported: point text, text on path, vertical text, warped text, text inside
smart objects, live re-alignment, CEP/UXP. Detect these and report them — never
silently produce a wrong result.

## Testing rules

- `tests/TEST_REPORT.md` must label every case `PASS`, `FAIL`, `SKIP` or
  `NOT TESTED`. `PASS` means the case actually ran in a real Photoshop session.
  Static review, syntax checks and reasoning about the code are `NOT TESTED`,
  never `PASS`.
- Phase order matters: research → PoC → core → UI → verification → dist. Don't
  build UI on an unverified core.
- Verify non-destructiveness by dumping the full text descriptor before/after via
  Action Manager and diffing fields.
- When Photoshop isn't available, write diagnostic JSX that prints enough detail
  to be run by hand, and mark the results `NOT TESTED`.

## Environment

- Windows, Git Bash. Node.js is available at `C:\Program Files\nodejs\node.exe`
  (run repository checks with `"/c/Program Files/nodejs/node.exe" <script>`).
- `gh` is not installed. Use `git` directly for GitHub operations.
- Scripts run inside Photoshop's ExtendScript engine — a Node run of a `.jsxinc`
  file proves nothing about Photoshop behaviour.

## Git

- Remote: `origin` = `git@github.com:vibe-penguin/PS-TextAlign.git`, main branch
  `main`. Commit as `vibe-penguin <codyrshaw@outlook.com>` via the repo-local
  config; the global `~/.gitconfig` belongs to a different account — never edit
  it.
- SSH uses `~/.ssh/id_ed25519_personal` through the repo's
  `core.sshcommand`. Do not override it with `GIT_SSH_COMMAND`; that falls back
  to the default key and authenticates as an account without push access.
  `git push --dry-run origin main` verifies the channel safely.
- Commit messages: English, imperative, short (e.g. `Retry only invalid
  translation layers`). Commit or push only when explicitly asked.
- LF/CRLF warnings from Git on Windows are expected — do not renormalize line
  endings as a "fix".
