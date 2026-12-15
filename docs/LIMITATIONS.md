# Known Limitations

Status: **based on measurements.** Every limitation below that is marked
*(measured)* was produced by a diagnostic run recorded in
`tests/TEST_REPORT.md`. Entries marked *(unverified)* are still expected but not
yet confirmed. Each item states what a user will actually experience.

## Environment

- Diagnostics have run on Photoshop **25.5.0** with ExtendScript **4.5.12** on
  Windows. Nothing has been verified on another version. Findings that depend on
  how that build's text engine handles descriptor writes may differ elsewhere,
  and the version is printed at the top of every log.

## The one-time line-break change *(measured)*

- **The first alignment of a layer can change where its lines break.** Photoshop
  stores a paragraph style as a sparse 3-key delta while the text is untouched.
  The first write that touches the style through the scripting DOM expands that
  to 31 keys, and the text is re-composed: on the reference layer the block went
  from 740 px wide to 768 px. The change is exact and one-way — every later
  write leaves the layout alone (probe 17), and resetting the text does not undo
  it.
- The tool cannot prevent this with the scripting interface: Photoshop rejects
  any paragraph style that differs from its own materialisation (probe 13), and
  Action Manager never applies character properties at all (probe 16). So the
  tool **detects** the change by measuring the horizontal extents before and
  after, and reports it as a warning.
- The Paragraph panel produces a similarly sized re-wrap when the alignment
  changes, according to user observation. Probe 18 measures it; if it holds, the
  re-wrap is ordinary Photoshop behaviour and not a defect the tool introduces.

## Vertical alignment: what it can and cannot do *(measured)*

- **Baseline shift is the only vertical lever.** The shift is exact, linear,
  symmetric and reversible to the pixel at 72 ppi (probes 12 and 17).
- **Mixed per-character baseline offsets** are supported as an offset applied on
  top of each run's existing value, so relative offsets survive. Flattening them
  to a single value is not permitted and will not be done.
- **Point text is out of scope**: without a frame there is nothing to align
  inside.
- **Large shifts are not clamped** on the reference layer up to 30 pt. Beyond
  that the text can leave the frame; that is reported as an overflow warning
  rather than silently applied.

## What Action Manager cannot do on this build *(measured)*

Recorded so that a future session does not repeat the search:

- `Prpr:"Txt "` property-reference writes are rejected (`Set` not available).
- Partial (sub-object) writes of `'Txt '` are rejected.
- String `from`/`to` range addressing is rejected; integers are required.
- `baselineShift` written through `setd` — any encoding, any payload, with or
  without `paragraphStyleRange` — is accepted and then ignored. Probes 03–16.
- A paragraph style that differs from Photoshop's own materialisation is
  rejected outright (probe 13).
- `firstBaselineMinimum` is not writable; `frameBaselineAlignment` is writable
  but only sets first-baseline placement by font metrics, not frame centring.
- `setCharacterStyle` and `setTextStyle` are not callable actions (probe 17).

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

## Optical centring, not typographic centring *(unverified)*

- **Optical centring, not typographic centring, if only glyph bounds are
  available.** Centring a line of `AG` and a line of `xg` by their ink extents
  gives different results. Without a layout box from the text engine, results
  will look slightly low for descender-heavy copy. Per-font compensation values
  are forbidden by the spec, so the bias is documented instead of hidden.
- **Frame overflow is not fixed, only exposed.** If the text block is taller
  than the frame, "centre" is still well defined, but Photoshop's overflow
  behaviour (whether the excess is visible or clipped) governs what the user
  sees. The tool will warn rather than pretend.
- **Non-uniform scale** may distort a baseline shift applied in points; the
  1px accuracy target is not guaranteed until T21 is measured.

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

One more, specific to what these probes found: **do not suppress the one-time
re-wrap warning** by running a silent dummy write on first use. The dummy write
does not cost less than the real one and the user is entitled to know the layout
changed.

## UI limits (ScriptUI on Photoshop 25.x)

- ScriptUI cannot round window or button corners, and cannot draw dashed
  borders. The prototype's 17px panel radius and dashed preview border are
  approximated with straight edges and solid strokes.
- Hover highlighting uses ScriptUI's `mouseover`/`mouseout` events. Where the
  host does not deliver them, buttons simply stay in their resting style;
  active state still works because it is redrawn on click.
- The palette uses the host's window background where `graphics.backgroundColor`
  is ignored, so the panel tint may differ slightly from `#1c1c1c` depending on
  the Photoshop theme.
- Icon fidelity is limited by line drawing: line positions, counts and
  proportions follow the prototype's SVG viewBox coordinates, but anti-aliasing
  and stroke joins are the host's.

- Hover styling is not implemented. Repainting a button from `mouseover` /
  `mouseout` in this host re-fires the same events under the pointer, which
  loops and makes the cursor blink. Buttons show the active state only.

## Text writes cost what Photoshop charges *(measured, probes 27–31)*

- One `textItem.baselineShift` write on a paragraph text layer costs ~260–290 ms
  on PS 25.5.0 (72 ppi, one layer). Writing the value it already holds costs the
  same. Two writes are exactly twice as expensive.
- One `textItem.justification` write costs ~150 ms.
- Reads are not the problem: a whole `measureLayer` costs 5.5 ms and a full
  layer descriptor 0.9 ms.
- A click that changes nothing is free (~8–13 ms), because the epsilon gates
  skip the write.

Nothing in this project can make a *changing* alignment cheaper than that; it is
the paragraph re-layout the host performs. The UI keeps the button highlight
ahead of the write, so the click feels immediate and the text lands ~300 ms
later.

## `textItem.justification` throws while the style is inherited *(measured)*

On a layer that has never been aligned, reading `textItem.justification` raises
`This functionality may not be available in this version of Photoshop`: the
paragraph style inherits from a parent style sheet and carries no local
justification key. The descriptor has no accessible copy either — the local
`paragraphStyle` holds only `styleSheetHasParent`, `directionType`,
`burasagari`, `textEveryLineComposer` and `textComposerEngine`.

After the first write the getter works and returns the value. Consequences:

- `Style.readJustification` returns `null` for a never-aligned layer, so the
  first horizontal click always writes. This is deliberate; the `try/catch` that
  produces it must not be "cleaned up" into an unconditional read.
- Any future code must not treat a `null` justification as an error.
