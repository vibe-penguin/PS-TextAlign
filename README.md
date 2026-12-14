# PS-TextAlign

A Photoshop ExtendScript (JSX) tool for aligning text *inside* paragraph text
frames — horizontally and vertically — without moving the layer, resizing the
frame, or modifying the text content.

Photoshop's native paragraph justification covers horizontal alignment only.
PS-TextAlign aims to fill that gap and bring the frame-internal alignment
behaviour of Illustrator, InDesign and Figma to paragraph text in Photoshop.

## Status

**Phase 1 — research.** No feature has been verified in Photoshop yet, and
`tests/TEST_REPORT.md` records every case as `NOT TESTED`.

What exists today:

- [`Prompt.md`](Prompt.md) — the specification
- [`docs/TECHNICAL_DESIGN.md`](docs/TECHNICAL_DESIGN.md) — candidate routes,
  coordinates, alignment math, idempotency strategy
- [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md) — expected limits, and the
  shortcuts this project refuses to take
- `src/core/ActionManager.jsxinc` — Action Manager helper layer (read-only)
- `tests/diagnostics/` — three scripts to run inside Photoshop: descriptor
  dump, geometry metrics, baseline-shift probe

The core API and the UI are built only after the probes show a working,
non-destructive write path.

## Planned layout

```
src/core/       PSTextAlign core (headless, no ScriptUI)
src/ui/         ScriptUI panel
src/PS-TextAlign.jsx
tests/          diagnostics, fixtures, test report
docs/           technical design, API reference, limitations
dist/           PSTextAlign.core.jsxinc, PS-TextAlign.jsx
```

The core library is intended to be reusable by other Photoshop scripts on its
own: `dist/PSTextAlign.core.jsxinc` contains no UI and can be loaded with
`#include` or `$.evalFile`.

## Requirements

Adobe Photoshop with ExtendScript support. No Node.js, CEP or UXP at runtime.

## License

To be decided.
