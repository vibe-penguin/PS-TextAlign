# PS-TextAlign

A Photoshop ExtendScript (JSX) tool for aligning text *inside* paragraph text
frames — horizontally and vertically — without moving the layer, resizing the
frame, or modifying the text content.

Photoshop's native paragraph justification covers horizontal alignment only.
PS-TextAlign aims to fill that gap and bring the frame-internal alignment
behaviour of Illustrator, InDesign and Figma to paragraph text in Photoshop.

## Status

Early development. The repository currently holds the specification
([`Prompt.md`](Prompt.md)) and working conventions
([`CLAUDE.md`](CLAUDE.md)); the feasibility research and proof-of-concept come
first, and the API and UI are built only on a verified core.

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
