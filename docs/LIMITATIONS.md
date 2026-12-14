# Known Limitations

Status: **preliminary.** Written during Phase 1, before any diagnostic run.
Entries marked *(unverified)* are expected limitations that the probes either
confirm or remove. Nothing here is a final answer, and nothing here excuses a
missing feature: each item states what a user will actually experience.

## Environment

- **Photoshop is not available on the development machine.** All current
  findings are static analysis of the API surface. `tests/TEST_REPORT.md`
  records every case as `NOT TESTED` for that reason. No result has been
  claimed as passing.

## Out of scope by design

These are excluded by `Prompt.md` §9 and are rejected with a clear message
rather than attempted:

- point text (no frame to align inside);
- text on a path;
- vertical (tategaki) text;
- warped text;
- text layers inside Smart Objects;
- live re-alignment as the user edits;
- CEP / UXP plugin packaging.

## Expected limitations of route A (baseline shift) *(unverified)*

- **Optical centring, not typographic centring, if only glyph bounds are
  available.** Centring a line of `AG` and a line of `xg` by their ink extents
  gives different results. Without a layout box from the text engine, results
  will look slightly low for descender-heavy copy. Per-font compensation values
  are forbidden by the spec, so the bias is documented instead of hidden.
- **Frame overflow is not fixed, only exposed.** If the text block is taller
  than the frame, "centre" is still well defined, but Photoshop's overflow
  behaviour (whether the excess is visible or clipped) governs what the user
  sees. The tool will warn rather than pretend.
- **Large shifts may be clamped** by the text engine. The limit, if any, is
  unknown until 03 runs.
- **Interaction with `First Baseline Offset`** (if Photoshop exposes it for the
  document) is unknown and may change the frame's top reference.
- **Non-uniform scale** may distort a baseline shift applied in points; the
  1px accuracy target is not guaranteed until T21 is measured.
- **Kerning/hyphenation recomputation** after a descriptor write is possible;
  any such change would show up in the 03 diff and would be treated as a
  correctness failure, not a cosmetic one.

## Structural limitations

- **No state is stored.** The tool cannot tell the user "this frame is centred
  right now". It only knows what it measures at the moment it runs. By design:
  stored state goes stale on edit, copy, save/reopen.
- **One history state per click.** When used as a submodule, the caller owns
  history; the core will not create nested `suspendHistory`.
- **ExtendScript only**, ES3 syntax, no Node, no modern JS. Any helper needed at
  runtime must be bundled into the dist file.
- **Accuracy target is ≤ 1px only in supported cases.** Rotated layers, extreme
  scaling and optically-degenerate content (a single space, an empty line) are
  best effort.

## Things this project will never do to make a test go green

Listed because they are the tempting shortcuts:

- move the text layer instead of the text inside it;
- resize the frame to fit the text;
- insert blank lines, spaces or zero-width characters;
- rasterize or convert to shape;
- leave a helper layer behind;
- mark a case `PASS` from a static review.

If a case cannot be made to work within these constraints, it is reported as a
limitation.
