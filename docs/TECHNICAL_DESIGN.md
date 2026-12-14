# Technical Design — PS-TextAlign

Status: **Phase 1 research, unverified.** Nothing in this document has been
executed in Photoshop yet. Every claim about Photoshop behaviour is a
hypothesis with a stated way to confirm or falsify it. Do not treat any section
as settled until the corresponding diagnostic run is recorded in
`tests/TEST_REPORT.md`.

This document is deliberately organized around *what we do not know yet*. The
parts that are decided (coordinate model, API shape, idempotency strategy) are
decided because they do not depend on the unanswered questions.

---

## 1. The problem

Photoshop paragraph text frames have horizontal justification
(`textItem.justification`, `Justification.LEFT | CENTER | RIGHT | JUSTIFY*`) and
nothing for the vertical axis. There is no UI control, no documented DOM
property and — as far as public scripting knowledge goes — no Action Manager
key for vertical justification of a text frame.

What we need is the behaviour of Illustrator's *Area Type Options → Align
Top/Center/Bottom*, InDesign's *Vertical Justification*, or Figma's frame
`vertical alignment`: the text block moves inside a fixed frame, and the frame
does not move or resize.

Any solution must therefore either

1. move the glyphs relative to the frame without moving the layer, or
2. find a hidden text-engine property that does (1) for us.

The spec's forbidden shortcuts — moving the layer, inserting characters,
rasterizing — are excluded by `Prompt.md` §3 and are not revisited here.

## 2. What is known, and how confident we are

| Fact | Confidence | How it gets confirmed |
| --- | --- | --- |
| Paragraph text frames have no vertical justification in the UI | high | UI inspection |
| `textItem.justification` sets horizontal alignment only | medium | diagnostic 01, T11/T12 |
| The `'Txt '` layer descriptor holds `textKey`, `textStyleRange`, `paragraphStyleRange` | medium | diagnostic 01 |
| `textKey` is an opaque version-tagged engine blob whose format is not public | medium | diagnostic 01 (header dump only) |
| Baseline shift exists as a per-character style property | high | UI (Character panel) |
| Baseline shift does not change line boxes or line spacing | **unverified** | diagnostic 03 |
| Setting a text descriptor through `'setd'` preserves unrelated style fields | **unverified** | diagnostic 03 diff |
| The DOM exposes `textItem.textStyleRange` / `paragraphStyleRange` | **unknown** | diagnostic 01 existence probe |
| Frame quad is reachable as four document-space points | medium | diagnostic 02 |

The point of listing confidence is that a low-confidence "medium" is not a plan;
it is a probe.

### 2.1 Run 1 findings (Photoshop 25.5.0, ExtendScript 4.5.12, 2026-12-14)

Logs: `logs/PSTextAlign-01..03-*.txt`. Document 72 ppi, one paragraph text
layer (MicrosoftYaHei 50 pt), frame 770 × 649 px, glyph bounds 740 × 461 px.

- `textStyleRange` is present and readable on the `'Txt '` descriptor; the
  single style run carries `baselineShift` in `pointsUnit`. **Route A has a
  read path.**
- `textItem.textStyleRange` and `textItem.paragraphStyleRange` do not exist in
  the DOM of PS 25.5 (`typeof` → `undefined`). All style work must go through
  Action Manager.
- `textItem.justification` getter throws a General Photoshop error on this
  layer, and `textItem.position` returns nothing usable. DOM text access is not
  trustworthy here; the `'Txt '` descriptor is the only reliable source
  (`textShape`, `bounds`, `boundingBox` all report present).
- Glyph-bounds vs frame slack is real and large here: 649 − 461 = 188 px of
  vertical room. Vertical alignment has something meaningful to do.
- The write probe failed with a General Photoshop error at the `setd` call.
  Diagnosis: PS 25.x requires the text Set action to target the *active layer*
  via `putEnumerated("Lyr ", "Ordn", "Trgt")`, and the property key is
  charID `"T   "` (T plus three spaces) rather than `"Txt "`. The probe has
  been rewritten accordingly; the rerun decides route A's fate.
- The generic descriptor dumper threw `Invalid enumeration value` on
  enumeration reads in PS 25.5, hiding `textShape`/`bounds` contents. Every
  enumeration read is now individually guarded; the rerun should expose the
  frame quad and content bounds.
- `textKey` in this version is plain text content (226 chars, no
  `EngineData`/`photoshop` markup). It is not the classic engine blob — treat
  it as read-only still, but it is not the style carrier; the style carrier is
  `textStyleRange`/`paragraphStyleRange`.

## 3. Descriptor anatomy (to be confirmed by 01)

The `'Txt '` object on a text layer is expected to contain:

```
Txt   (object)
├── textKey            (string, opaque engine data)
├── textStyleRange     (list)
│   └── [n] { from, to, textStyle { font, size, tracking, leading,
│                                    baselineShift, ... } }
├── paragraphStyleRange (list)
│   └── [n] { from, to, paragraphStyle { justification, ... } }
├── orientation        (enum: horizontal / vertical)
├── textShape          (frame geometry, shape unknown until dumped)
└── antiAlias / warp   ...
```

Two keys matter for the design:

- **`baselineShift`** inside each `textStyle` — the per-run vertical offset that
  route A would use.
- **`textShape`** — if it exposes the frame as four document-space corners, it
  is the geometry source that survives rotation and non-uniform scale.

`textKey` is deliberately *not* on the critical path. It is version-tagged,
undocumented, and re-serializing it by hand is how text gets corrupted. The
diagnostics only read its size and header; nothing writes to it.

## 4. The six boundaries

`Prompt.md` §4.1 insists these are not interchangeable. Concretely:

| # | Boundary | Planned source | Use |
| --- | --- | --- | --- |
| 1 | Frame geometry | `textShape` quad, or `textItem.position/width/height` | the box text must be aligned within; must not change |
| 2 | Layout box | text-engine line boxes (hoped-for) | preference for vertical centring |
| 3 | Glyph bounds | `layer.boundsNoEffects` | fallback for (2), with a documented optical bias |
| 4 | Effect-expanded bounds | `layer.bounds` | never used for alignment |
| 5 | Document-space box | `layer.bounds` | only for reporting |
| 6 | Frame-local box | derived from (1) basis vectors | the space alignment math runs in |

The difference between (2) and (3) is not cosmetic: glyph bounds are the hull of
drawn pixels, so a line of `ag` sits lower than a line of `AZ`, and centring on
them is visibly wrong for real copy. The design prefers a layout box and will
document the optical bias if only (3) is available.

## 5. Coordinate model

Alignment runs in the **frame's local space**, derived from the frame quad:

```
u = normalize(TR - TL)            // frame +x, in document units
v = normalize(BL - TL)            // frame +y
frameH = |BL - TL|                // may differ from |BR - TR| under shear
```

Any document-space point `p` maps to local coordinates by projection:

```
localX = dot(p - TL, u)
localY = dot(p - TL, v)
```

This needs no transform matrix, no layer rotation value and no layer scale value,
which is why it is chosen: the quad already carries rotation, scale and shear,
and the same code handles the unrotated case as a degenerate instance.

Distances are computed in local space, then converted for the write:

```
points = pixels * 72 / document.resolution
```

That conversion ignores per-axis scale: under non-uniform scale the correction
applies in the frame's own axes, so a single points value still maps correctly,
but this must be confirmed by diagnostic 03 on a scaled layer (T21).

## 6. Candidate routes

### Route A — uniform baseline shift (primary)

Add `delta` to `baselineShift` on **every** style run, where `delta` is the same
for all runs. Existing per-character offsets are preserved because the operation
is an addition, not an assignment.

Why it is the primary candidate: baseline shift is a style property, not a
geometry property, so the frame, the layer transform and the text content are
untouched by construction. It is stored in the text engine, so it survives save
and reopen without any side-channel metadata.

It fails if any of the following is true — each is directly measured by 03:

- the engine re-flows lines when baseline shift changes (line height, wrap
  points, or overflow status change);
- the glyphs are clipped by the frame instead of overflowing visibly;
- the engine clamps the shift or resolves it in odd units;
- writing the text descriptor drops unrelated fields (fonts, sizes, tracking,
  mixed styles) — the diff in 03 is the test;
- the shift does not survive a round trip through `textKey`.

### Route B — internal descriptor properties

Search the `'Txt '` descriptor and `paragraphStyleRange` for any vertical or box
alignment key, documented or not. If such a key exists, it beats route A because
the engine would position lines itself.

This route is cheap to test (01 is a full dump; a follow-up probe can try setting
any plausible key) and cheap to rule out. It is not assumed to exist.

### Route C — alternatives

Reserved for ideas that respect §3 and can be argued from evidence, for example
a first-baseline offset property if the engine has one. Anything requiring a
custom metadata block, a helper layer, or a hidden document marker is a last
resort and must be justified in `docs/LIMITATIONS.md`.

Moving the layer, resizing the frame, or faking the result with a duplicate
layer are not alternatives; they are the failure mode the spec forbids.

## 7. Alignment math

### Horizontal

Delegated to native justification. No geometry is computed, so the frame cannot
move. For mixed paragraph styles, `justification` must be set through the
paragraph style ranges rather than `textItem.justification`, which can flatten
mixed styles — this is exactly what T11/T12 must check.

### Vertical

Given frame height `H` in local units and content box `[top, bottom]`
(in local coordinates relative to the frame's top edge):

```
contentH = bottom - top
targetTop = { 0            // top
            { (H - contentH) / 2   // center
            { H - contentH         // bottom
delta = targetTop - top        // positive moves the text down
```

`delta` is converted to points for the write.

### Axis independence and ordering

Per `Prompt.md` §3.4: horizontal first; if the alignment mode is `null` for an
axis, that axis is not touched at all. Combined alignment re-reads the content
box after the horizontal pass, because justification changes line wrap and
therefore the vertical result.

## 8. Idempotency

The naive implementation — "shift by delta, remember nothing" — is wrong twice:
it accumulates when the measured content box already includes a previous shift,
and it drifts under float error.

The chosen strategy is **absolute re-derivation**:

1. Read the content box from the current document state.
2. Compute the delta that would place it at the target.
3. If `|delta| < epsilon` (0.01 px), do nothing and report `changed: false`.
4. Otherwise add `delta` to every run's current baseline shift.

Because step 1 measures the *current* state, a second run of the same alignment
computes `delta ≈ 0` and writes nothing. No remembered state is involved, so
copying the layer, reopening the PSD, or editing the text cannot invalidate it.

This is the property 03 checks directly by applying the same absolute target
twice and measuring drift.

## 9. Persistence

No custom metadata, no plugin data key, no hidden layer. The alignment lives in
the text descriptor as ordinary baseline-shift values, which means:

- saving and reopening a PSD preserves it (T23);
- duplicating a layer carries it (the copy gets the same descriptor);
- editing text, font or frame size does not "break" it — it simply is no longer
  centred, and running the alignment again fixes it, because the computation is
  absolute rather than incremental.

`Prompt.md` §11 warns that recorded layout data goes stale. Absolute
re-derivation is the answer to that warning: there is no recorded layout data.

## 10. Risks and open questions

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Baseline shift re-flows lines | route A is unusable as specified | measure in 03; fall back to B/C or document the limitation |
| Text descriptor write drops fields | silent non-destructive violation | full descriptor diff in 03, before/after |
| No layout box exposed | centring is optically biased | glyph bounds fallback + documented bias; per-font compensation is forbidden |
| Clipping at frame edges | visible text loss | `boundsNoEffects` + frame quad comparison; report as warning |
| Overflow text | alignment target undefined | detect overflow, warn, still align by the same rule |
| Rotated/scaled layers | wrong axis | local-space math from the frame quad (T20/T21) |
| Mixed paragraph styles flattened by `textItem.justification` | style loss | set justification through style ranges; verify by diff |
| Float drift over 100 runs | breaks idempotency | epsilon gate + absolute re-derivation (T14) |

## 11. Verification plan

Each probe answers a specific question; each test case in `Prompt.md` §13 maps to
a probe or to a manual step:

| Probe | Answers | Feeds |
| --- | --- | --- |
| `01_descriptor_dump.jsx` | what the API actually exposes | routes A/B, style preservation |
| `02_text_metrics.jsx` | which boundary is which, and how big the gaps are | §4, §7 math, 1px target |
| `03_baseline_shift_probe.jsx` | does route A work, and is it non-destructive | T01–T09, T14, T16–T18 |
| manual steps in 03 + `tests/TEST_REPORT.md` | save/reopen, undo, clipping, rotation | T20–T24 |

`tests/TEST_REPORT.md` is the scoreboard. It is updated only from real runs.

## 12. Decision log

| Date | Decision | Reason |
| --- | --- | --- |
| Phase 1 | Alignment math runs in frame-local space derived from the frame quad | rotation/scale work without reading a transform matrix |
| Phase 1 | Idempotency via absolute re-derivation, no stored state | survives copy, reopen and manual edits by construction |
| Phase 1 | `textKey` is read-only for this project | undocumented, version-tagged, corruption risk |
| Phase 1 | Core ships without UI and without dialogs | required for reuse and headless calls |
| Phase 1 | Diagnostics are separate scripts, not part of dist | keeps the shipped files small and side-effect free |
