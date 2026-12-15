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

### 2.2 Run 2 findings (after the write-path fixes)

Runs 2 of 03 and 04 changed the picture from "write path broken" to "write path
accepted but lossy":

- The `setd` call no longer errors. One style run is rewritten and the document
  history records the change.
- The value does not stick: reading `baselineShift` back from a fresh
  descriptor read returns `0 pointsUnit`, not the 10 pt that was written.
- The layer descriptor is byte-identical before and after (`changed: 0,
  added: 0, removed: 0` in the diff), yet the DOM bounds moved. The only
  consistent reading is that Photoshop re-composed the text from the supplied
  descriptor and threw away the value it did not accept.
- That re-composition is a real reflow, not a stale cache: bounds left 160 → 158,
  right 900 → 926 (width 740 → 768), stable on immediate re-query. Line
  breaking changed with no change in content, font or size. This alone breaks
  the non-destructive requirement.
- `selectTextRange` does not exist in PS 25.5, so the "select all characters
  and set one attribute" route is unavailable under that action name.
- The generic dumper is blind exactly where it matters: keys whose typed getter
  throws all render as the same error string, so a descriptor diff reports zero
  changes while geometry moves. 05 replaces it with a probing dumper that tries
  each getter and reports which one worked.

Consequence: route A as implemented in 03/04 is **not viable**. It is not yet
proven that no viable form exists — the canonical property-reference form and a
null-write control are untested. Until 05 runs, the honest statement is that
this write path stores nothing and reflows the text.

The null-write control in 05 is the decisive experiment. If a verbatim
descriptor re-lays out the text, then every write through this path is lossy and
route A dies regardless of which property is being set. If a verbatim write is
clean, the reflow comes from the modification itself, and the style-range
structure is the thing to fix.

### 2.3 Run 3 findings (05) — the values are strings

The probe dump finally exposed the real encoding:

```
textStyleRange[0].from                    string "0"
textStyleRange[0].to                      string "227"
textStyleRange[0].textStyle.baselineShift string "0"
```

On PS 25.5 the text style object is **string-encoded**, not typed. Every
attempt so far wrote `baselineShift` with `putUnitDouble(..., "pointsUnit", ...)`,
which is a type mismatch. That is the leading explanation for both symptoms:
the value is rejected, and the text is re-composed from the descriptor defaults,
which changes line breaking.

Two structural facts also came out of the dump:

- `executeActionGet(Prpr:"Txt ")` returns a descriptor with a **single key**
  (`textKey`, which is Photoshop's long name for the `'Txt '` object). The
  style ranges live one level down, so `getList("textStyleRange")` on that
  descriptor fails with "The requested property does not exist". The layer
  descriptor path returns the `'Txt '` object directly and is the one to use.
- The property-reference form cannot be used for writing at all: PS answers
  `The command "Set" is not currently available.` Only the layer-reference form
  executes.

Still open: the correct (property key, object class) pair for a layer-reference
set. 03/04 used `"T   "` with class `"Txt "` and stored nothing. ScriptListener
records text *content* writes as `"T   "` with class `"TxLr"`. Probe 06 writes
the descriptor back unchanged through each candidate pair and measures reflow,
then writes a string baseline shift through the first clean pair.

Search terms for future us: a pair that round-trips unchanged is the only
acceptable foundation; a pair that re-lays out text with zero modifications is
disqualified regardless of what it stores.

### 2.4 Run 6 findings (09) — the harvest worked, the write-back did not

09 duplicated the layer, forced a materialising write on the duplicate, and
harvested the resulting paragraph style:

```
paragraph style keys before materialise : 3
paragraph style keys after  materialise : 31
align = left, autoLeadingPercentage = "1.2", leadingType = leadingBelow,
hyphenate = "false", textEveryLineComposer = "true",
textComposerEngine = textOptycaComposer, all indents/space = "0"
```

So the sparse-delta explanation in 2.3 is confirmed: Photoshop stores a 3-key
delta, fills in defaults on any write, and re-composes from them.

Both write-back stages were **rejected** with a bare
`Could not complete the command because of a program error.` No measurement was
taken, so neither question 09 asked has an answer. The reconstruction in
`paragraphStyleCopy()` is the prime suspect — it rebuilds all 31 keys by
probing getters for the value type, and no key was reported as skipped, so any
corruption is in the guessed types rather than in a missing key.

A design flaw in 09 is worth recording separately: the harvest was taken from a
duplicate that had **already** reflowed to 768 px, so the harvested style
describes the reflowed layout. Even a successful write-back would have produced
768 px and could not have shown that a complete style preserves 740 px.

Probe 10 replaces this with a question that does not depend on reconstructing
anything: diff the `'Txt '` subtree across a verbatim write to see which field
moves the text, then erase one top-level key at a time (`textShape`,
`paragraphStyleRange`, `textStyleRange`) to see whether a nearly complete
descriptor avoids the re-composition. `textShape` is the first suspect: it
carries the text area (`bounds` `0/0/649/770` in frame-local space), and every
write so far has sent it back for Photoshop to re-derive the frame from.

### 2.5 Run 7 findings (10) — the reflow is caused by one key

10 stopped asking whether a write is stable and asked which key makes it
unstable, by erasing one top-level key at a time from an otherwise verbatim
`'Txt '` write:

| Stage | Key omitted | Bounds after | Stable |
| --- | --- | --- | --- |
| G1 | none | 740 → 768 | no |
| G2 | `textShape` | 740 → 768 | no |
| **G3** | **`paragraphStyleRange`** | **740 → 740** | **yes** |
| G4 | `textStyleRange` | 740 → 768 | no |
| G5 | `textShape` + shift 10 pt | 740 → 768 | no |
| G6 | `textShape`, written twice | first == second | — |

- **`paragraphStyleRange` is the sole cause.** Sending that list back is what
  makes Photoshop materialise the 3-key delta into 31 keys and compose from the
  defaults. Omitting it leaves the paragraph style — and the layout — untouched.
- `textShape` is not involved: the frame is not re-derived from the descriptor.
- Writing the character styles (`textStyleRange`) alone does not reflow, so a
  character-level write is layout-safe as long as the paragraph list stays out.
- Absolute writes are repeatable: writing the same value twice gives identical
  bounds, so the idempotency strategy in §8 remains valid.
- Consequence for every earlier result: the shift was always discarded together
  with `paragraphStyleRange`, never because `baselineShift` itself is
  unwritable. Probe 11 tests the shift on the layout-safe path.
- Tool defect worth remembering: the G1 field-by-field diff reported
  `0/0/0` because the dumper emitted only the 12 top-level keys and never
  descended. `AM.dumpDescriptor` must be repaired before it is used as
  evidence again; the bisect, not the diff, answered the question.

### 2.6 Run 8 findings (11) — the Action Manager shift is dead, the DOM is not

11 wrote the shift on the one path 10 proved layout-stable:

| Stage | Action | Result |
| --- | --- | --- |
| C1 | `'Txt '` without `paragraphStyleRange` | bounds identical to 0.01 px, paragraph keys stay 3 |
| C2 | same, absolute `baselineShift = "10"` | read back `"0"`, zero movement |
| C3 | same, absolute `-10` | read back `"0"`, zero movement |
| C4 | absolute `+20` twice | identical bounds both times |
| C5 | DOM `textItem.justification` | CENTER / RIGHT / LEFT all apply and read back |
| C6 | CENTER, then a character-style write | centering survives, shift still `"0"` |

- **Route A as specified is finished.** `baselineShift` is not lost to the
  reflow — C2 left the layout completely untouched and the value was still
  discarded. No encoding works: not the string, not the unit double.
- `textItem.justification` is writable through the DOM and reads back
  correctly, so the DOM setters reach the text engine by a path the descriptor
  write does not. `TextItem.baselineShift` exists as a DOM property and has
  never been tried. Probe 12 tests it.
- Horizontal caveat, recorded now so it is not rediscovered later: every
  justification write materialised the paragraph style (3 → 31 keys) and
  changed line breaking (740 → 765/766/768 px). A horizontal implementation
  that writes justification cannot claim "wrap points unchanged" (T05) until
  the materialisation side effect is understood or avoided.

### 2.7 Run 9 findings (12) — the vertical lever is real

`textItem.baselineShift` works, and works exactly:

| Setting | Measured |
| --- | --- |
| `+10 pt` | glyph box up exactly 10 px; DOM reads `10 pt`, AM reads `"10"` |
| `-10 pt` | down exactly 10 px; reads `-10` |
| `0 pt`, applied twice | identical both times; vertical position back to the original |
| `+18 pt` | exactly 18 px (so it is not a font-metric control) |

- Exact, linear, symmetric, reversible, idempotent. Positive values move glyphs
  up (superscript convention). This replaces route A's dead Action Manager path
  and is a documented DOM property, not an undocumented descriptor write.
- The cost is unchanged: each write materialises the paragraph style (3 → 31
  keys) and re-wraps 740 → 768 px, and resetting the shift does not undo it.
  Vertical offset and horizontal layout are therefore separable in principle —
  the shift part is solved, the paragraph-style part is not.
- Character style survives intact: one run, same font, size, tracking, leading,
  horizontal scale.
- Open question for probe 13: is one materialised value to blame (a default that
  differs from what the layer was inheriting), or does re-composition simply
  land on a different break even with correct values? The probe writes the
  harvested 31-key style back with one value replaced at a time, passing the
  harvested descriptor through as-is so 09's rebuild bug cannot recur.

### 2.8 Run 10 findings (13) — Photoshop refuses any corrected paragraph style

13 wrote the harvested 31-key paragraph style back with one value replaced at a
time (composer engine, hyphenation, hanging punctuation, kinsoku, kashida,
leading type, auto-leading).

- The **control** (style written back unchanged) is accepted and reproduces the
  re-wrap 740 → 768. So a complete style can be written; 09 failed only because
  it rebuilt the style key by key.
- Every single-value variant — **20 of them** — was rejected with the generic
  program error, including a change as innocuous as `leadingType`
  `leadingBelow` ↔ `leadingAbove`. Photoshop validates the paragraph style
  against its own materialisation and refuses anything that differs. Pinning a
  corrected default is therefore not a route.
- **Manual evidence** (Character panel, 0 pt vs 10 pt, screenshots): the line
  breaks are identical before and after. The panel's baseline shift does not
  re-wrap, while the scripted DOM write does. The re-wrap is not inherent to
  baseline shift — it belongs to the write path.
- Two explanations remain, and 14 is a read-only script that separates them:
  1. The panel uses a character-only write that never touches the paragraph
     style. If so, its Action Manager form is still to be found and the
     re-wrap is avoidable.
  2. The document was already materialised when the manual comparison was made
     (the paragraph style is a one-way change), so no re-wrap was possible. If
     the panel's write also ends at 31 keys, this is the answer.
- Method note: comparing two runs of a read-only script either side of a manual
  action is the cheapest way to characterise an operation Photoshop does not
  expose to scripting. It needs no write path of our own to be trusted.

### 2.9 Run 11 findings (14) — the panel writes a character-only style

14 is a read-only script, run twice either side of a manual Character-panel
change on the same layer:

| | 0 pt | 10 pt |
| --- | --- | --- |
| glyph bounds | `[160, 293, 900, 754]` | `[160, 283, 900, 744]` |
| vertical move | — | −10 px exactly |
| horizontal extents | 160…900 | 160…900, unchanged |
| **paragraph style keys** | **3** | **3** |
| history state | `New Type Layer` | `Set Character Style` |

- The panel applies a baseline shift **without materialising the paragraph
  style**, so nothing re-wraps. The path exists; the script has not found it.
- The 740 → 768 re-wrap therefore belongs to the scripted write, not to
  baseline shift. `textItem.baselineShift` is correct in value and wrong in
  mechanism: it rewrites the whole text style.
- Positive shift moves glyphs up, matching the scripted property. The
  screenshot impression of downward movement was a scaling artefact.
- Selection scope is irrelevant: whole-text selection and layer-only selection
  give the same result.
- Working hypothesis for 15: the panel's `Set Character Style` action addresses
  the character range with **integer** `from`/`to`. The descriptor reads them
  back as strings, and 11's C2 wrote those strings straight back — accepted,
  but with nothing to apply to, which matches "accepted and stored nothing".
- Method note: this pair of read-only runs is the cheapest way to characterise
  an operation Photoshop keeps out of the scripting API, and it needs no write
  path of our own to be trusted.

### 2.10 Run 12 findings (15) — invalid run, and the rule it produced

15 produced no verdict and is recorded as invalid rather than as a failure:

- The document was still at Baseline Shift 10 pt from the manual test of 14,
  and the probe wrote 10 pt again. "Read back 10, no movement" is exactly what
  a write that does nothing produces, so no stage could distinguish success
  from a no-op.
- The two rejected stages rebuilt each `textStyleRange` item with only `from`,
  `to` and `textStyle`. Photoshop rejects an item missing its other keys, which
  is unrelated to the string-vs-integer question the probe was built to answer.
  11's C2 was accepted precisely because it kept the item intact.

Two rules now apply to every write probe:

1. **Never test with a value equal to the current one.** Read the current value
   and write a different one, then check the movement matches.
2. **Mutate the existing sub-object; never rebuild it.** Photoshop validates
   sub-object completeness and refuses anything partial — the same rule that
   rejected the corrected paragraph styles in 13.

Probe 16 applies both, and is also self-calibrating with respect to whatever
state the document is left in.

### 2.11 Run 13 findings (16) — Action Manager never applies baselineShift

16 wrote a value different from the current one (the rule from 2.10) and
reported per-stage verdicts:

| Stage | Addressing | `paragraphStyleRange` | Read back (target) |
| --- | --- | --- | --- |
| X1 | integer | dropped | `"10"` (0) |
| X2 | string | dropped | rejected |
| X3 | untouched | dropped | `"10"` (0) |
| X4 | integer, class `Txt ` | dropped | `"10"` (0) |
| X5 | integer | kept | `"10"` (0), 740 → 768, keys 31 |

- **Integer range addressing is required** — string addressing is rejected
  outright. The hypothesis from 2.9 was correct and irrelevant: with integer
  addressing the write is accepted and the value is still ignored.
- **X5 is the decisive stage.** Even a full write that keeps the paragraph style
  does not apply `baselineShift`. Across probes 03–16, Action Manager `setd` has
  never applied this property in any encoding, addressing or payload form. Only
  `textItem.baselineShift` does.
- **Reinterpretation of earlier results.** Every write described as
  "layout-safe" also stored nothing. Stability may therefore mean "Photoshop
  ignored the character style", not "the style was applied without
  re-composing". The conservative reading is the one recorded.
- Probe defect worth remembering: the `stored` verdict used
  `String(readBack).indexOf(target)`, so writing `0` against a current value of
  `10` reported success. Verdicts must compare numbers exactly.
- Remaining question, addressed by 17: is the paragraph materialisation a
  **one-time** cost per layer? If the layout moves once and every later write
  leaves it alone, vertical alignment is viable with a documented warning.
  If the layout keeps moving, the lever is unusable.

### 2.12 Run 14 findings (17) — the DOM lever is viable, at a one-time cost

**The materialisation happens exactly once.** One write, then five more:

| Write | Shift | Bounds | Keys |
| --- | --- | --- | --- |
| 1 | 20 | `[158, 273, 926, 734]` w=**768** | **31** |
| 2 | 20 | `[158, 273, 926, 734]` | 31 |
| 3 | 0 | `[158, 293, 926, 754]` | 31 |
| 4 | 30 | `[158, 263, 926, 724]` | 31 |
| 5 | 10 | `[158, 283, 926, 744]` | 31 |
| 6 | 15 | `[158, 278, 926, 739]` | 31 |

- Horizontal extents settle at 158…926 on the first write and never move again.
  Every later shift is exact, linear and reversible to the pixel.
- Justification and shift coexist: CENTER, then +10 pt moves up 10 px with no
  horizontal change; restoring the shift keeps the centring.
- `setCharacterStyle` / `setTextStyle` are not callable actions
  (`The command "<unknown>" is not currently available`), so the panel's own
  path cannot be reproduced by guessing IDs. The DOM property is the lever.

**Design consequence.** The core is buildable on `textItem.justification` and
`textItem.baselineShift`. The first style write on a layer whose paragraph style
is still sparse re-wraps the text once; this is measurable (compare horizontal
extents before and after) and will be returned as a warning, never silently.

### 2.13 Run 15 findings (18) — Photoshop's paragraph write is incremental

18 is a read-only script run either side of a manual Paragraph-panel change
(Left → Center):

| | before | after |
| --- | --- | --- |
| glyph bounds | `[160, 283, 900, 744]` w=740 | `[173, 283, 913, 744]` w=740 |
| paragraph keys | 3 | 4 (`align` added) |
| paragraph `align` | absent (inherits) | `center` |
| `textItem.justification` | throws | `Justification.CENTER` |

- The alignment change moves the block 13 px sideways and changes **no line
  break**. Photoshop writes paragraph styles **incrementally** — one key added,
  not 31 materialised.
- That is the same rule that rejected probe 13 from the other side: Photoshop
  accepts deltas and refuses rebuilt sub-objects.
- `textItem.justification` reads back correctly after a native write, so the
  horizontal lever works in both directions and needs no Action Manager.
- Open for 19: whether the **first** alignment on a pristine layer is also
  lossless. If it is, horizontal alignment costs nothing and the one-time
  re-wrap warning applies only to vertical moves, which need `baselineShift`.

### 2.14 Run 16 findings (19) — the first horizontal alignment re-wraps too

| Stage | Action | Width | Keys |
| --- | --- | --- | --- |
| start (pristine) | — | 811 | 3 |
| H1 | CENTER | **792** | **31** |
| H2 | RIGHT | 792 | 31 |
| H2 | LEFT | **793** | 31 |
| H2 | CENTER | 792 | 31 |

- The first **horizontal** alignment on a pristine layer re-wraps just as a
  vertical one does. The one-time cost belongs to *the first style write of any
  kind*, not to baseline shift.
- 18 is not contradicted: its layer had already been materialised by probe 17,
  so the panel had nothing to expand. Both findings describe the same mechanism
  at different stages of the layer's life.
- Writing an identical value still re-wraps when the style is sparse, because the
  inherited alignment is not readable until something is written.
- An unexplained 1 px difference appeared between routes to CENTER (792 vs 793).
  Two candidates: real drift on every write, or a probe artefact — 19 wrapped
  each stage in its own undo guard, so each measurement followed an undo rather
  than the previous write. 20 measures a continuous sequence in one history
  state to decide.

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

## 13. Live preview architecture (Prompt2.md, 2026-12)

Target: clicking an alignment button changes the real Photoshop document while
the tool window stays open.

### 13.1 Candidate routes

| Route | Mechanism | Status |
| --- | --- | --- |
| A. Modal dialog + one repaint per click | keep `Window("dialog")`, nudge the canvas after each click | **shipped**; probes 22 and 26 |
| B. Palette on a persistent engine | `#targetengine "PS_TextAlign"` + `Window("palette")` + one `suspendHistory` per click | **rejected**: the window is destroyed as soon as the script file ends (probes 23, 25) |
| C. BridgeTalk loopback | palette engine sends alignment to the Photoshop engine | not needed; B fails for a reason BridgeTalk does not fix |
| D. CEP / UXP | different stack | not started; requires explicit approval |

### 13.2 What the machine runs showed (2026-12-15)

| Run | Setup | Result |
| --- | --- | --- |
| probe 22, run 1 (invalid) | modal dialog, three refresh variants | all "no canvas update", but the probe called `alignVertical(layer, "top")` instead of `alignVertical(doc, layer, "top")`, so nothing was written. Invalid. |
| probe 23 | `#targetengine` + `Window("palette")` | palette never appeared; log stops after the header. The palette form does not survive script end in this host. |
| `dist` with palette | `"palette"` UI | crashed before `show()`: `previewEl.notify is not a function` — containers have no `notify()`, buttons do. |
| probe 22, run 2 (`logs/…121232`) | modal dialog, corrected calls | A (write, no refresh) = canvas did not update; B (write + `app.refresh()`) = updated; C (refresh + reselect + refresh) = updated. |
| probe 24 (`logs/…150150`) | modal dialog, four stages | a bare dialog, `app.refresh()` and the full click path all reported **no** pointer flicker; the palette stage appeared and stayed — but only because a `confirm()` was still blocking the script. `app.refresh()` measured 956 ms rising monotonically to 9 614 ms by its 27th call in one session. |
| probe 25 | palette, no `app.refresh()` | the palette flashed and closed: the window is destroyed when the script file finishes executing. A non-modal UI is not available in this host. |
| probe 26 (`logs/…153545`) | modal dialog, repaint candidates | `dlg.update()` 1–3 ms → no canvas update; `activeLayer = activeLayer` 0–1 ms → none; **switching the active layer away and back 197–211 ms → canvas updates, flat across clicks**; `dialog.hide()/show()` is illegal; `app.refresh()` baseline 1 168 ms. |

**Conclusion: route A works, but the repaint has to be the cheap one.** The
shipped UI uses `"dialog"`, one `suspendHistory` per click, and `repaintCanvas()`
implemented as a layer reselection switch (~200 ms, flat) rather than
`app.refresh()` (1 s and growing, which is the stall Windows turns into a
flickering pointer). `app.refresh()` survives only as the fallback for a
document with a single layer. The palette route is closed; BridgeTalk is not
needed.

### 13.3 Transaction model

One click = one `suspendHistory` = one undoable step. The string argument of
`suspendHistory` is evaluated in the engine's global scope, so the worker
(`PS_TA_Run`) and its input object (`PS_TA_JOB`) are globals, not closure
locals. No preview/commit split is used, so there is no state where the user
believes the document is unchanged when it is not.

### 13.4 Constraints kept

- Core API untouched: no refresh, history or UI code in `src/core/`.
- No polling, sleeps or busy loops; repaint is a single `repaintCanvas()` call
  in a try/catch.
- The in-window simulated preview was removed once real-document live preview
  was verified in Photoshop; the window is compact.

## 14. Core per-click cost (probes 27–31, 2026-12-15)

The core was profiled on PS 25.5.0, scripting engine 4.5.12, a 72 ppi document
with one paragraph text layer. The question was whether the Action Manager
layer inside `src/core/` is leaving time on the table. It is not.

### 14.1 The measurements

| Operation | Cost |
| --- | --- |
| `textItem.position` / `.width` / `.height` | 1.4 / 2.1 / 2.2 ms |
| `textItem.baselineShift` (read) | 1.4 ms |
| `layer.boundsNoEffects` | 0.1 ms |
| full layer descriptor (`executeActionGet`) | 0.9 ms |
| `Geometry.measureLayer` (all of the above) | 5.5 ms |
| `alignVertical`, target already satisfied | 8 ms |
| `alignHorizontal`, target already satisfied | 10–13 ms |
| **`alignVertical`, real change** | **286–310 ms** |
| **`alignHorizontal`, first real change** | **152 ms** |
| `align()` with both axes changing | 427–455 ms |
| `textItem.baselineShift =` same value, on a duplicate | 261 ms |
| two writes back to back | 525 ms (2 × 262, no coalescing) |
| `textItem.justification =` on a duplicate | 132 ms |

### 14.2 Conclusion

Reads cost single-digit milliseconds in total, so collapsing the descriptor
round-trips (one `executeActionGet` instead of five DOM getters) would save
about 5 ms out of 300. Writing is the entire cost, it is paid per property, two
writes are never cheaper than one, and the value does not matter: writing the
current value costs the same as writing a new one.

That makes ~290 ms the floor Photoshop charges for re-laying out a paragraph
text layer, not a property of this codebase. No Action Manager rewrite of the
core is justified, and none was made.

### 14.3 Consequences kept in place

- The epsilon gate in `Align.alignVertical` (0.6 pt ≈ 0.5 px) is what makes a
  repeat click cost 8 ms instead of 290 ms. It must stay.
- The optional corrective second write in `Align.alignVertical` runs only when
  the residual exceeds 1 px *and* the shift is off by more than 0.05 pt. Given
  14.1 it must never become unconditional.
- `Align.alignHorizontal` pays one write the first time a layer is aligned
  horizontally and nothing afterwards, because `textItem.justification` becomes
  readable once the property has been written (14.4).
- One theoretical lever remains: setting justification and baseline shift in a
  single text write would save ~150 ms on a combined click. It requires
  round-tripping the whole `Txt` descriptor, whose `textKey` is an opaque engine
  blob; the risk to text content and to the idempotency guarantees is not worth
  150 ms, so it was not attempted.

### 14.4 Host quirk: the justification getter

`textItem.justification` throws `This functionality may not be available in
this version of Photoshop` while the layer's paragraph style is still inherited
(`paragraphStyle.styleSheetHasParent === true`, and the local `paragraphStyle`
carries no justification key at all). After the first write the getter returns
the value normally.

`Style.readJustification` therefore returns `null` on a never-aligned layer,
which makes the first horizontal click always write. That is correct behaviour,
not a bug, and the `try/catch` that produces it is load-bearing.
