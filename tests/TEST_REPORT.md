# Test Report

## How to read this file

Only finished rows carry `PASS` or `FAIL`. `PASS` means the case was executed
in a real Photoshop session and the stated criteria were measured. Static code
review, syntax checks and reasoning about the API are never `PASS` — they are
`NOT TESTED` with a note saying why.

| Status | Meaning |
| --- | --- |
| `PASS` | ran in Photoshop, criteria met |
| `FAIL` | ran in Photoshop, criteria not met |
| `SKIP` | cannot run in this environment, with the reason given |
| `NOT TESTED` | not executed yet |

## Environment

Photoshop 25.5.0, ExtendScript 4.5.12, Windows. Document: 72 ppi, 1154 × 1437 px,
one paragraph text layer (MicrosoftYaHei 50 pt, auto-leading), frame 770 × 649 px.

## Diagnostic scripts

| Script | Purpose | Run status | Notes |
| --- | --- | --- | --- |
| `diagnostics/01_descriptor_dump.jsx` | dump DOM + Action Manager descriptors | PASS (run 2) | DOM style collections absent; `'Txt '` style ranges still unreadable by the dumper |
| `diagnostics/02_text_metrics.jsx` | compare frame quad, glyph bounds, descriptor geometry | PASS (run 2) | 188 px of vertical slack on the sample layer; centroid math sane |
| `diagnostics/03_baseline_shift_probe.jsx` | baseline shift write path | FAIL (run 2) | write executes, value reads back 0, text reflows horizontally |
| `diagnostics/04_write_investigation.jsx` | isolate Path A vs Path B, check bounds stability | FAIL (run 1) | Path A stores nothing (diff 0/0/0), Path B uses a non-existent action; bounds change confirmed real |
| `diagnostics/05_canonical_write.jsx` | canonical `Prpr:"Txt "` write, null-write control, probing dumper | FAIL (run 1) | property-reference set is rejected; dump revealed string-encoded style values |
| `diagnostics/06_type_and_class_probe.jsx` | (key, class) matrix, string shift write, idempotency | FAIL (run 1) | no pair round-trips: 2 error, 2 reflow on a verbatim write |
| `diagnostics/07_first_baseline_probe.jsx` | `firstBaselineMinimum` / `frameBaselineAlignment` as a frame-level vertical lever | PARTIAL (run 1) | partial writes rejected; `firstBaselineMinimum` refuses a string write; `frameBaselineAlignment` writes and moves text by font-metric amounts |
| `diagnostics/08_string_shift_probe.jsx` | string `baselineShift` write, paragraph dump, fingerprint diff | FAIL (run 1) | string shift discarded too; write materialises 3 paragraph keys into 31 |
| `diagnostics/09_full_style_harvest.jsx` | harvest full paragraph style from a duplicate, write it back | FAIL (run 6) | harvest succeeded (31 keys); both write-back stages rejected by Photoshop |
| `diagnostics/10_reflow_bisect.jsx` | diff a verbatim write field by field, then bisect which descriptor key causes the reflow | PASS (run 7) | bisect identified `paragraphStyleRange` as the sole reflow cause; the deep-diff stage produced no usable data |
| `diagnostics/11_shift_without_paragraph.jsx` | baseline shift via the write path that omits `paragraphStyleRange`; DOM justification as the horizontal route | FAIL (run 8) | layout-safe write preserves bounds exactly; `baselineShift` still discarded; DOM `justification` works but re-materialises the paragraph style |
| `diagnostics/12_dom_baseline_shift.jsx` | `textItem.baselineShift` (DOM property) as the vertical lever | PASS (run 9) | shift is exact, symmetric and reversible; every write still materialises the paragraph style and re-wraps |
| `diagnostics/13_materialised_values.jsx` | replace one materialised paragraph value at a time, looking for one that stops the re-wrap | FAIL (run 10) | control write accepted (740 → 768); all 20 value variants rejected by Photoshop |
| `diagnostics/14_native_panel_check.jsx` | read-only: paragraph style key count and bounds, to compare the native panel's write with the scripted one | PASS (run 11) | panel write is character-only: shift `10`, bounds up 10 px, paragraph keys still 3 |
| `diagnostics/15_character_style_write.jsx` | find the Action Manager form of that character-only write (integer ranges, several payloads) | INVALID (run 12) | the document was left at shift 10 pt and the probe wrote 10 pt again, so no stage could show a change |
| `diagnostics/16_character_style_targeted.jsx` | same question, self-calibrating: reads the current shift and writes a different value | FAIL (run 13) | Action Manager ignored `baselineShift` in every form; string range addressing rejected; verdict helper had a substring bug |
| `diagnostics/17_oneshot_materialisation.jsx` | is the paragraph materialisation a one-time cost, and do justification and shift coexist | PASS (run 14) | layout moves on the first write only; shift is exact and reversible afterwards; justification and shift coexist |
| `diagnostics/18_native_justification_check.jsx` | read-only: does Photoshop's own Paragraph panel re-wrap when the alignment changes | PASS (run 15) | no re-wrap: width 740 before and after, block shifted 13 px; paragraph style grew 3 → 4 keys |
| `diagnostics/19_horizontal_only.jsx` | is the first alignment on a pristine layer lossless | FAIL (run 16) | first CENTER on a 3-key layer re-wraps 811 → 792 and materialises to 31 keys; a 1 px discrepancy appeared between routes |
| `diagnostics/20_horizontal_stability.jsx` | does the horizontal layout settle, and is the result route-independent | PASS (run 17) | CENTER 792, repeated 6× spread=0; cycle spread=1 (LEFT 793 vs CENTER/RIGHT 792, deterministic); repeated writes identical |
| `diagnostics/21_core_verification.jsx` | first real test of the core API: 9 combined alignments, idempotency, axis independence, result object shape | PASS (run 18) | V1–V7 all pass; two probe fixes needed (epsilon 0.05→0.6 pt, V6 materialise before measure) |

### Run 18 findings (21) — core API passes all checks

| Check | Result |
| --- | --- |
| V1 center+center | H diff 1 px, V diff 0.25 px — both within 1.5 px tolerance |
| V2 left+top | glyphTop == frameTop, diff 0.00 |
| V3 right+bottom | glyphBottom == frameBottom, diff 0.50 |
| V4 idempotency | second run `changed=false`, bounds identical |
| V5 H-only axis independence | dTop=0, dBottom=0 |
| V6 V-only axis independence | dLeft=0, dRight=0 |
| V7 result object shape | all eight fields present and typed correctly |

Two fixes were applied during this run:

1. `src/core/Align.jsxinc` epsilon gate widened from 0.05 pt to 0.6 pt, to
   absorb the 1 px jitter in `naturalGlyphTop` after materialisation.
2. `21_core_verification.jsx` V6: forced materialisation via
   `textItem.baselineShift = UnitValue(0, "pt")` before testing axis
   independence, so the re-wrap cannot be mistaken for a horizontal drift.

The core is now verified on a real Photoshop session. The ScriptUI dist file
(`dist/PS-TextAlign.jsx`) has not been run interactively yet.

### Run 17 findings (20) — horizontal alignment is idempotent

All writes in one continuous history state (no undos between measurements):

| Check | Result |
| --- | --- |
| S1: CENTER ×6 | width 792.00 every time, spread = **0.00 px** |
| S2: CENTER/RIGHT/LEFT ×7 | all three CENTER samples: 792.00, left=191.00 — **identical** |
| S3: repeated value | RIGHT×2 identical, CENTER×2 identical |
| S2 spread | 1.00 px (LEFT 793 vs CENTER/RIGHT 792) |

- The 1 px LEFT/CENTER difference from probe 19 is **deterministic, not drift**.
  Every CENTER is 792, every LEFT is 793, every RIGHT is 792. The same value
  always produces the same result regardless of the route taken to reach it.
- Idempotency holds: writing the same value twice changes nothing.
- The 1 px LEFT/RIGHT asymmetry is a text-engine property (line-end space
  handling differs by alignment) and not a defect in this tool.

### Run 16 findings (19) — horizontal alignment re-wraps too

Pristine layer (3 paragraph keys), every stage in its own undo guard:

| Stage | Action | Width | Paragraph keys |
| --- | --- | --- | --- |
| start | — | 811 | 3 |
| H1 | CENTER | **792** | **31** |
| H2 | RIGHT | 792 | 31 |
| H2 | LEFT | **793** | 31 |
| H2 | CENTER | 792 | 31 |
| H4 | CENTER again from 3 keys | 792 | 31 |

- **The first horizontal alignment on a pristine layer re-wraps too**
  (811 → 792) and materialises the paragraph style. So the one-time re-wrap is
  not specific to vertical movement; it happens on the first style write of any
  kind.
- This does **not** contradict 18: the panel changed the alignment of a layer
  whose paragraph style had already been materialised by probe 17, so there was
  nothing left to expand. Both results are consistent.
- **Writing an identical value still re-wraps** if the style is still sparse:
  the inherited alignment is not readable without materialising it first (H4).
- **A 1 px discrepancy appeared** (LEFT 793, CENTER 792). Either the layout is
  still drifting, or the probe measured after undos rather than after writes.
- Open, and addressed by 20: does the width settle within a few writes, and is
  the result independent of the route taken to reach a value?

### Run 15 findings (18) — Photoshop's paragraph style write is incremental

Read-only before/after pair around a manual Paragraph-panel alignment change
(Left → Center):

| | before | after |
| --- | --- | --- |
| glyph bounds | `[160, 283, 900, 744]` w=**740** | `[173, 283, 913, 744]` w=**740** |
| paragraph style keys | 3 | **4** (`align` added) |
| `textItem.justification` | throws | `Justification.CENTER` |
| history state | `Set Character Style` | `Set Paragraph Style` |

- **The alignment change does not re-wrap**: the block moved 13 px sideways and
  its width is unchanged. Photoshop's own write is incremental — it added the
  single `align` key instead of materialising the style.
- This explains probe 13: writing a **complete 31-key style** was rejected
  because Photoshop only accepts incremental edits to a paragraph style.
  "Never rebuild a sub-object" is the same rule seen from the other side.
- `textItem.justification` reads back correctly here, so horizontal alignment has
  a working DOM property walk in both directions.
- Open question, addressed by 19: is the **first** alignment on an untouched
  layer also lossless? 17's CENTER test ran on an already materialised layer
  (width 765), so it could not answer this. If the answer is yes, the one-time
  re-wrap warning applies only to vertical moves.

### Run 14 findings (17) — the lever is viable, with a one-time cost

**Y1** — one materialising write, then five alternating shift writes:

| Write | Shift | Bounds | Paragraph keys |
| --- | --- | --- | --- |
| start | 10 | `[160, 283, 900, 744]` w=740 | 3 |
| 1 | 20 | `[158, 273, 926, 734]` w=**768** | **31** |
| 2 | 20 | `[158, 273, 926, 734]` w=768 | 31 |
| 3 | 0 | `[158, 293, 926, 754]` w=768 | 31 |
| 4 | 30 | `[158, 263, 926, 724]` w=768 | 31 |
| 5 | 10 | `[158, 283, 926, 744]` w=768 | 31 |
| 6 | 15 | `[158, 278, 926, 739]` w=768 | 31 |

- The layout changes on the **first** write and never again: horizontal extents
  are 158…926 for writes 2–6. The materialisation 3 → 31 keys is one-way and
  happens exactly once.
- After that, the shift is exact for every value (0, 10, 15, 20, 30), linear and
  reversible to the pixel.
- **Y2** — justification and shift coexist: CENTER gives `[161, 283, 926, 744]`,
  then +10 pt moves up exactly 10 px with no horizontal change, and restoring
  the shift returns the vertical position while centring survives.
- **Y3** — `setCharacterStyle` and `setTextStyle` are both rejected as
  `The command "<unknown>" is not currently available`, i.e. not callable
  actions. Guessing action IDs does not reproduce the panel path; the DOM lever
  is the one to build on.
- Product consequence: vertical alignment works and is stable, but the first
  alignment of a layer whose paragraph style is still sparse re-wraps the text
  once. That must be reported as a warning and documented, not hidden.

### Run 13 findings (16)

| Stage | Range addressing | Paragraph range | Shift read back (target) | Result |
| --- | --- | --- | --- | --- |
| X1 | integer | dropped | `"10"` (target 0) | **value ignored** |
| X2 | string | dropped | — | **write rejected** |
| X3 | untouched (11 C2 control) | dropped | `"10"` | **value ignored** |
| X4 | integer, class `Txt ` | dropped | `"10"` | **value ignored** |
| X5 | integer | kept | `"10"` | **value ignored**; 740 → 768, keys 31 |

- **String range addressing is rejected; integer addressing is accepted.** The
  addressing hypothesis was right but bought nothing.
- **X5 matters most**: even a full write that keeps `paragraphStyleRange` does
  not apply `baselineShift`. Action Manager `setd` does not apply this property
  in any form tried across probes 03–16. Only DOM `textItem.baselineShift`
  does.
- Consequence for earlier conclusions: every "layout-safe" write is also a
  write that stored nothing, so "safe" may mean "Photoshop ignored the character
  style" rather than "the style was applied without re-composing". The
  conservative reading is now the recorded one.
- Probe defect: the `stored` verdict used a substring test, so target `0`
  matched the read-back `"10"` and reported `stored=true`. Exact numeric
  comparison is required in every future probe.

### Run 12 findings (15) — invalid, no conclusion

- The layer was still at Baseline Shift 10 pt from the manual test of 14, and
  the probe wrote 10 pt as well. Every "accepted, read back 10, no movement"
  stage therefore proves nothing: writing 10 onto 10 cannot move anything.
- W3 and W5 were rejected, but not for the reason the probe was built to test.
  Both rebuilt each `textStyleRange` item from scratch with only `from`, `to`
  and `textStyle`; Photoshop rejects a range item missing its other keys. 11's
  C2 was accepted precisely because it kept the original item intact.
- Lessons now enforced in probe 16: never test with a value equal to the current
  one (read the current value and write something different), and mutate the
  existing range item rather than rebuilding it.
- This row is kept as `INVALID` rather than deleted, because a run that cannot
  distinguish success from a no-op must not be reported as a result.

### Run 11 findings (14) — the panel's write is character-only

Two read-only runs of the same script either side of a manual Character-panel
change (Baseline Shift 0 pt → 10 pt), same layer, no other change:

| | 0 pt | 10 pt |
| --- | --- | --- |
| glyph bounds | `[160, 293, 900, 754]` | `[160, 283, 900, 744]` |
| vertical move | — | −10 px (exactly) |
| horizontal extents | 160…900 | 160…900 (unchanged) |
| **paragraph style keys** | **3** | **3** |
| history state | `New Type Layer` | `Set Character Style` |

- The panel applies the shift **without materialising the paragraph style**, so
  the layout does not move. This is the target behaviour, and it proves such a
  write path exists inside Photoshop.
- Consequently, the 740 → 768 re-wrap is not a property of baseline shift. It
  belongs to the scripted write path: `textItem.baselineShift` stores the value
  correctly but goes through a full style rewrite.
- Direction confirmed: positive shift moves the glyphs **up**, matching the
  scripted property. The earlier screenshot impression of downward movement was
  a scaling artefact of the images, not a real difference.
- The user also confirmed the result is identical whether the whole text or only
  the text layer is selected.
- Next: 15 searches for the Action Manager form of `Set Character Style`,
  starting from the hypothesis that the range addressing must be integer
  (`from`/`to`), since writing them back as the strings the descriptor reports
  is accepted but applies nothing.

### Run 10 findings (13)

- **V0 (control) accepted**: writing the harvested 31-key paragraph style back to
  the layer reproduces the re-wrap, 740 → 768. Writing a complete style is
  possible; 09 failed only because it rebuilt the style key by key.
- **All 20 single-value variants were rejected** with the same generic program
  error — including changes that should be harmless, such as switching
  `leadingType` between `leadingBelow` and `leadingAbove`. Photoshop validates
  the paragraph style strictly: a style that differs from its own materialisation
  is refused outright, so "correct one default and keep the layout" cannot be
  done this way.
- **Manual evidence from the user** (Character panel, 0 pt vs 10 pt): the line
  breaks are identical in both screenshots — the panel's own baseline shift does
  not re-wrap the text, whereas the scripted DOM write does. So the re-wrap is
  not inherent to baseline shift on this build; it is a side effect of the write
  path the script uses.
- Open question that 14 answers: does the panel's write also materialise the
  paragraph style? That decides whether a character-only write path exists to be
  found, or whether the document was already materialised when the comparison
  was made.

### Run 9 findings (12) — the vertical lever works

| Stage | Setting | Result |
| --- | --- | --- |
| D1 | read `textItem.baselineShift` | exists, reads `0 pt` |
| D2 | `+10 pt` | reads back `10 pt` in the DOM and `"10"` in AM; glyph box moves **up exactly 10 px** |
| D3 | `-10 pt` | moves down exactly 10 px; reads back `-10` |
| D4 | back to `0 pt`, twice | both runs identical; vertical position returns exactly to the original |
| D5 | `+18 pt` (not a font metric) | moves exactly 18 px; rules out a font-metric control like `frameBaselineAlignment` |

- The lever is **exact**, linear, symmetric and reversible. Positive values move
  the glyphs up (superscript convention). This is the vertical control the
  project needs, and it is a documented DOM property rather than an undocumented
  descriptor write.
- The known problem persists: every shift write materialises the paragraph
  style (3 → 31 keys) and re-wraps the text 740 → 768 px. Resetting the shift
  to `0` restores the vertical position exactly but does **not** undo the
  re-wrap, so the re-wrap is a one-way change to the document state.
- Character-level style is otherwise untouched: one run, same font, size,
  tracking, leading and horizontal scale before and after.
- Consequence: vertical alignment is implementable, but not yet non-destructive
  in the line-breaking sense. 13 tests whether a single materialised value is
  responsible.

### Run 8 findings (11)

| Stage | Action | Result |
| --- | --- | --- |
| C1 | write `'Txt '` without `paragraphStyleRange` | bounds identical to 0.01 px; paragraph keys stay 3 |
| C2 | same write, absolute `baselineShift = "10"` | read back `"0"`, no movement, layout unchanged |
| C3 | same write, absolute `-10` | read back `"0"`, no movement |
| C4 | absolute `+20` twice | identical bounds both times |
| C5 | DOM `textItem.justification` = CENTER / RIGHT / LEFT | **all three apply and read back**; paragraph keys 3 → 31; bounds 740 → 765/766/768 |
| C6 | CENTER, then a character-style write | centering survives; shift still `"0"` |

- The Action Manager route for vertical movement is dead on this build. The
  shift is not lost to the reflow — on C1/C2 the layout did not move at all, and
  the value was still discarded. `textStyleRange[].textStyle.baselineShift`
  does not accept a write in either the string or the unit-double encoding.
- `textItem.justification` **is** writable through the DOM and reads back
  correctly. That proves the DOM setters use a path the descriptor write does
  not, so `TextItem.baselineShift` — which has never been tried — is the
  obvious next lever.
- Side effect to keep in mind for horizontal alignment: every justification
  write materialised the paragraph style (3 → 31 keys) and changed the line
  breaking (740 → 765/766/768 px). Whatever route horizontal alignment takes,
  it currently cannot claim "wrap points unchanged" (T05).

### Run 7 findings (10) — the reflow has one cause

| Stage | Key omitted from the write | Bounds after |
| --- | --- | --- |
| G1 | none (verbatim) | 740 → 768, reflow |
| G2 | `textShape` | 740 → 768, reflow |
| **G3** | **`paragraphStyleRange`** | **740 → 740, unchanged to 0.01 px** |
| G4 | `textStyleRange` | 740 → 768, reflow |
| G5 | `textShape` + shift 10 pt | 740 → 768, shift read back `"0"` |
| G6 | `textShape`, written twice | first result == second result |

- The reflow comes from **writing `paragraphStyleRange` and nothing else**.
  `textShape` is innocent — the frame area is not being re-derived — and writing
  the character styles alone does not re-lay out the text.
- The mechanism matches 08/09: the stored paragraph style is a 3-key delta, and
  sending that list back makes Photoshop materialise 31 keys and compose from
  those defaults, which changes line breaking.
- Every earlier shift attempt included `paragraphStyleRange`, so the shift was
  always destroyed by that same re-composition rather than by the shift write
  itself. The fair test has not been run yet; that is probe 11.
- An absolute write repeated twice gives identical bounds, so an absolute
  (not incremental) shift is idempotent in principle.
- Tool defect: the G1 deep diff is worthless — both dumps were 12 lines long,
  i.e. top-level keys only, so `changed/added/removed: 0` means "the dumper did
  not descend", not "nothing changed". The bisect stage, not the diff, delivered
  the answer. `AM.dumpDescriptor` needs to be fixed before it is used as
  evidence again.

### Run 6 findings (09)

- **H1 passed.** The materialising write on a throwaway duplicate expanded the
  paragraph style from 3 keys to **31 keys**, and the full structure was
  harvested and logged. The duplicate's bounds went 740 → 768 px wide, then the
  duplicate was removed — no helper layer left behind.
- **H3 and H4 were rejected outright** by `executeAction` with
  "Could not complete the command because of a program error." They did not run
  to a measurement, so the two questions 09 was built to answer are still open.
- The likely cause is `paragraphStyleCopy()`: it rebuilds the harvested style key
  by key, guessing the value type from the getters. A single key restored with
  the wrong encoding invalidates the whole descriptor. No key was reported as
  skipped, so the type guess "succeeded" everywhere — which means the corruption
  is in the guessed types themselves, not in a missing key.
- A second, separate problem with the 09 design: the harvest was taken from the
  duplicate **after** it had already reflowed to 768 px. That style therefore
  describes the reflowed layout, so even a successful H3 could not have shown
  that a complete style write preserves the original 740 px.
- 09 is kept for the record but is not worth repairing; 10 replaces it with a
  direct question (which key moves the text, and is any partial descriptor
  accepted at all).

### Run 5 findings (08)

- Style values are strings (`size = "50"`, `tracking = "0"`, `baselineShift = "0"`),
  so the earlier unit-double writes were type-mismatched. Writing the shift as a
  string does not help: `putString("baselineShift", "10")` still reads back `"0"`,
  for both positive and negative values.
- The paragraph style is a **sparse delta**: 3 keys (`styleSheetHasParent`,
  `directionType`, `textComposerEngine`). After any write it becomes **31 keys**.
  Photoshop fills in the defaults and then re-composes the text with them, which
  is what changes line breaking (740 → 768 px).
- Consequences: the reflow is not caused by the shift value or by the key/class
  pair; it is caused by writing an incomplete style back and letting PS
  materialise the rest. The shift is dropped in the same operation.
- The remaining hypothesis is that a descriptor carrying the complete
  paragraph style writes stably. 09 tests it by harvesting the materialised
  style from a throwaway duplicate and writing it back to the real layer.

### Run 4 findings (07)

- Partial (sub-object) writes are rejected outright. PS requires the whole
  `'Txt '` object on a layer-reference set.
- `putString("firstBaselineMinimum", ...)` invalidates the whole write, even for
  the value `0`. The key does not accept a string, and no accepted encoding has
  been found. Treat it as not writable for now.
- `frameBaselineAlignment` **is** writable and does move the text vertically:
  `alignByLeading` +20 px, `alignByCapHeight` −2 px, `alignByEmBox` −40 px,
  `alignByXHeight` −13 px on the 50 pt sample. The offsets are font-metric
  quantities, not arbitrary, so this is a first-baseline placement control, not
  a frame-internal alignment control.
- Every successful write still re-lays out the text horizontally (740 → 768 px),
  including this one, so the vertical gain does not come with a non-destructive
  write.

### What runs 1–2 established

- `textStyleRange` / `baselineShift` are readable on the `'Txt '` object; the
  sample layer has exactly one run with `baselineShift = 0 pointsUnit`.
- `textItem.textStyleRange` and `textItem.paragraphStyleRange` do not exist in
  the DOM of PS 25.5. DOM text styling is not available; everything goes through
  Action Manager.
- Writing the `'Txt '` object back with a layer reference (`Lyr:Ordn:Trgt`) and
  property key `"T   "` completes without error but stores nothing: the
  descriptor diff is empty and `baselineShift` still reads 0.
- That same write re-lays out the text horizontally (bounds left −2 px, right
  +26 px, width 740 → 768 px, stable on re-query). Non-destructive requirement
  is therefore violated by this write path even before the value is considered.
- Text is not moved vertically by any variant tried so far.
- `selectTextRange` (Path B) does not exist in PS 25.5.

## Acceptance cases (`Prompt.md` §13)

| ID | Test case | Status | Notes |
| --- | --- | --- | --- |
| T01 | Single-line English | NOT TESTED | needs 03 + a real session |
| T02 | Multi-line Chinese | NOT TESTED | needs 03 + a real session; check line breaking after shift |
| T03 | Multi-line Japanese | NOT TESTED | as T02 |
| T04 | Mixed Chinese/English/Japanese | NOT TESTED | as T02 |
| T05 | Auto-wrap text | NOT TESTED | 03 must confirm wrap points do not move |
| T06 | Manual line breaks | NOT TESTED | as T05 |
| T07 | Mixed fonts and sizes | NOT TESTED | 03 descriptor diff is the check |
| T08 | Custom leading and tracking | NOT TESTED | 03 descriptor diff is the check |
| T09 | Per-character baseline offsets | NOT TESTED | relative offsets must be preserved, not flattened |
| T10 | Different document DPI | NOT TESTED | compare px-per-pt from 02 |
| T11 | Nine combined alignments | NOT TESTED | requires core implementation |
| T12 | Horizontal alignment only | NOT TESTED | requires core implementation |
| T13 | Vertical alignment only | NOT TESTED | requires core implementation |
| T14 | 100 consecutive identical alignments | NOT TESTED | run 2 of 03 tests the principle, not the count |
| T15 | Top → Center → Bottom → Top | NOT TESTED | requires core implementation |
| T16 | Re-align after editing text | NOT TESTED | requires core implementation |
| T17 | Re-align after resizing the frame | NOT TESTED | requires core implementation |
| T18 | Text taller than the frame | NOT TESTED | 02 reports overflow; behaviour unverified |
| T19 | Batch over several text layers | NOT TESTED | requires core implementation |
| T20 | Rotated text layer | NOT TESTED | 03 manual step 5 |
| T21 | Scaled text layer | NOT TESTED | non-uniform scale is the hard case |
| T22 | Text with stroke and drop shadow | NOT TESTED | alignment must use `boundsNoEffects` |
| T23 | Save PSD and reopen | NOT TESTED | 03 manual step 1 |
| T24 | Undo / Redo | NOT TESTED | 03 manual step 2; one history state per click |
| T25 | Non-text layers and unsupported text types | NOT TESTED | requires core implementation |
| T26 | Empty text and special characters | NOT TESTED | requires core implementation |

## UI and live-preview cases (`Prompt2.md` §7)

| ID | Test case | Status | Notes |
| --- | --- | --- | --- |
| UI01 | UI matches the HTML prototype | NOT TESTED | compare a rendered prototype with a real ScriptUI screenshot |
| UI02 | Icon geometry and alignment semantics | NOT TESTED | icons draw block position inside a frame, not arrows |
| UI03 | Active button state | NOT TESTED | blue `#35587e` fill, `#55779c` border |
| UI04 | Independent rows and nine-grid stay in sync | NOT TESTED | clicking H/V must highlight the matching grid cell |
| RP01 | Horizontal alignment updates the canvas live | NOT TESTED | probe 23 + dist palette |
| RP02 | Vertical alignment updates the canvas live | NOT TESTED | probe 23 |
| RP03 | All nine combined alignments update live | NOT TESTED | dist palette |
| RP04 | Consecutive switches between modes | NOT TESTED | no window close, no re-run |
| RP05 | Palette stays open between clicks | NOT TESTED | palette on persistent engine |
| RP06 | Multiple text layers update live | NOT TESTED | batch path |
| RP07 | No accumulated offset over repeated clicks | NOT TESTED | V4 covers the core; UI path unverified |
| RP08 | Undo / Redo correctness | NOT TESTED | one history state per click |
| RP09 | History state count is reasonable | NOT TESTED | count entries in the History panel |
| RP10 | Document intact after an abnormal exit | NOT TESTED | close palette with an error pending |
| RP11 | Original text styles preserved | NOT TESTED | descriptor diff before/after |
| RP12 | Frame geometry preserved | NOT TESTED | frame anchor/size unchanged |
| RP13 | No regression in core precision | NOT TESTED | probes 21 V1–V7 re-run through the UI |
| API01 | Core library has no UI calls | NOT TESTED | static review only |
| API02 | Third-party JSX can call the core | NOT TESTED | `#include` core in a blank script |

## Acceptance criteria (`Prompt.md` §13)

| Criterion | Status |
| --- | --- |
| Frame position unchanged | NOT TESTED |
| Frame size unchanged | NOT TESTED |
| Layer transform matrix unchanged | NOT TESTED |
| Text content unchanged | NOT TESTED |
| Unrelated character and paragraph styles preserved | NOT TESTED |
| No accumulated offset | NOT TESTED |
| No unexpected clipping | NOT TESTED |
| No residual helper layers | NOT TESTED |
| No unhandled exceptions | NOT TESTED |
| One-click full undo | NOT TESTED |
| Alignment error ≤ 1px where supported | NOT TESTED |

## Static checks performed

| Check | Result |
| --- | --- |
| ExtendScript sources parse as JavaScript (Node `--check`, `#include` lines stripped) | see run output in the commit that added them |
| No `alert`/`confirm`/`prompt` in `src/core` | static review only |
| No ScriptUI reference in `src/core` | static review only |

These are recorded as checks of the source text, not as tests of the feature.
They do not change any row above.

## How to fill this in

1. Open Photoshop, create a document at 72 ppi with one paragraph text layer.
2. Run the probe with the target layer selected. Every probe writes its log to
   `<project>/logs/` (resolved relative to the script, so the project folder can
   move) and names the file in a final dialog.
3. Record the run status in the table above from the log, not from the source.
4. Current step: interactive test of `dist/PS-TextAlign.jsx` — open it
   in Photoshop via File > Scripts > Browse, verify the dialog appears,
   and try each of the nine combined alignment buttons on a paragraph
   text layer.

## UI fix — 2026-12-14

Two bugs prevented the dialog from opening:

1. **`"palette"` is non-blocking.** `Window("palette", ...)` + `show()` returns
   immediately; the IIFE finishes and the window is destroyed before the user can
   click anything. Fixed: changed to `Window("dialog", ...)` which blocks on
   `show()`.

2. **`suspendHistory` eval scope.** `doc.suspendHistory(label, "run()")` evals
   its second argument in global scope. The original `run` function was defined
   inside a closure and was not reachable from global scope, causing a ReferenceError
   on every button click. Fixed: moved the worker to a global function
   `PS_TextAlign_Run()` and a global parameter object `PS_TEXTALIGN_JOB` in
   `dist/PS-TextAlign.jsx`. The API (`src/PSTextAlign.jsxinc`) now never calls
   `suspendHistory` — history wrapping is entirely the caller's responsibility.

Status: NOT TESTED (fix not yet run in Photoshop).

## Live-preview probe runs — 2026-12-15

| Probe | Log | Status | Finding |
| --- | --- | --- | --- |
| 22 modal refresh, run 1 (`112531`) | `logs/PSTextAlign-22-modal-refresh-probe-20261215-112531.txt` | INVALID | probe called `alignVertical(layer, "top")`; core returned `not a text layer`; no write was performed, so the three "No" answers mean nothing |
| 22 modal refresh, run 2 (`112625`) | `logs/PSTextAlign-22-modal-refresh-probe-20261215-112625.txt` | INVALID | same bug, same run |
| 23 palette live, run 1 (`112449`) | `logs/PSTextAlign-23-palette-live-probe-20261215-112449.txt` | FAIL | `#targetengine` palette never appeared; log stops after the header |
| 23 palette live, run 2 (`112522`) | `logs/PSTextAlign-23-palette-live-probe-20261215-112522.txt` | FAIL | same |
| `dist/PS-TextAlign.jsx` run | — | FAIL | `previewEl.notify is not a function` — groups have no `notify()` in PS 25.5 ScriptUI |

Fixes applied after these runs:

- Both probes now pass `(doc, layer, value)` to the core; the earlier signature
  was wrong.
- Probe 23 logs palette creation and `show()` outcome so the next run
  distinguishes "never created" from "created then closed".
- `dist` uses `redraw()` (notify, else hide/show) so containers can repaint, and
  runs as a modal dialog again because the palette form does not survive script
  end in this host.

Status of every row above: **NOT TESTED** until the corrected scripts are run.

## Live-preview probe runs — 2026-12-15 (continued)

| Probe | Log | Status | Finding |
| --- | --- | --- | --- |
| 22 modal refresh, run 3 (`121232`) | `logs/PSTextAlign-22-modal-refresh-probe-20261215-121232.txt` | PASS | A (write, no refresh) = canvas unchanged; B (write + `app.refresh()`) = canvas updated; C (refresh + reselect) = updated. `app.refresh()` is sufficient in a modal dialog. |
| `dist/PS-TextAlign.jsx` (dialog + refresh) | user-observed | PASS | Clicking alignment buttons updates the real document while the window stays open. User confirmed live preview works; residual placement error is 1–2 px, accepted. |

Decisions taken from these runs:

- Live preview architecture is **modal dialog + one `app.refresh()` per click**.
  Palette and BridgeTalk routes are not needed.
- The in-window simulated preview is removed (Prompt2 §6); the window is
  compact again.
- Warnings and errors are shown in a footer message line instead of `alert`.
  Long engine sentences are shortened; the one-time re-wrap notice is one line.
- A Close button sits at the bottom right because this window has no usable
  title-bar close affordance.

## Live-preview probe runs — 2026-12-15 (probe 24, flicker isolation)

| Probe | Log | Status | Finding |
| --- | --- | --- | --- |
| 24 flicker isolate (`150150`) | `logs/PSTextAlign-24-flicker-isolate-20261215-150150.txt` | PASS (ran in PS 25.5.0; answers supplied by the user in the four `confirm()` prompts) | No flicker reported in stages 1–3, all four answers `NO`. |
| 24 stage 4 (palette) | same log | PASS | `new Window("palette")` succeeded, `show()` returned immediately with `visible=true`, the user saw the palette and it stayed open. A non-modal palette **does** work in this host; probe 23's failure was not reproduced by a minimal palette. |

Measured costs from the same log:

- `app.refresh()` inside the modal dialog: 956 ms on the first call, rising
  monotonically to 9 614 ms by the 27th call in the same session.
- The alignment itself (suspendHistory + core): 11 ms warm, 459 ms cold.
- So ~99 % of the per-click cost is `app.refresh()`, and that cost grows with
  every click instead of staying flat.

Interpretation: the seconds-long `app.refresh()` blocks Photoshop's main thread;
Windows then toggles the pointer between arrow and busy while the click is being
processed, which matches the reported "pointer keeps flickering, UI seems to be
refreshing". The modal dialog also paints nothing until the handler returns, so
the whole stall is felt as one lump of latency.

Open question, under test in probe 25: with the UI on a non-modal palette, the
click handler returns to Photoshop's own event loop, which may repaint the
document by itself — in that case `app.refresh()` can be dropped entirely.

Status of the flicker and latency items: **NOT TESTED** until probe 25 is run and
the palette build is verified in Photoshop.

## Live-preview probe runs — 2026-12-15 (probes 25/26, cheaper repaint)

| Probe | Log | Status | Finding |
| --- | --- | --- | --- |
| 25 palette, no `app.refresh()` | no log written (window destroyed before Finish) | FAIL | The palette from probe 24 stage 4 does not survive script end: it flashes and closes as soon as the file finishes. Probe 24's palette only stayed because a `confirm()` was still blocking the script. A non-modal UI is therefore not viable in this host. |
| 26 repaint nudge (`153545`) | `logs/PSTextAlign-26-repaint-nudge-20261215-153545.txt` | PASS | Stage 1 `dlg.update()` 1–3 ms → canvas **NO**; stage 2 `activeLayer = activeLayer` 0–1 ms → **NO**; stage 3 switch layer away and back 197–211 ms → **YES**; stage 4 `hide()`/`show()` illegal on a dialog → **NO**. Same-session `app.refresh()` baseline: 1 168 ms. |

Also measured in probe 26: a click that actually moves text costs ~450 ms of
alignment work each time (probe 24 stage 3 showed 11 ms for a repeat click that
changed nothing — that was a no-op, not the steady-state cost).

Decision: `repaintCanvas()` in `dist/PS-TextAlign.jsx` now switches the active
layer away and back (~200 ms, flat) and falls back to `app.refresh()` only when
the document has no second layer. Layer selection is not an undoable step, so
the one-suspendHistory-per-click rule is unaffected.

Status: **PASS** — ran in Photoshop 25.5.0 by hand on 2026-12-15 with a
paragraph text layer selected. The user confirmed the result after clicking
through the UI repeatedly: the per-click lag no longer grows and the pointer
flicker is gone. Evidence is the user's observation of the running `dist`
(no log file; the probe logs above cover the measurements this change is based
on).

## Core cost probe runs — 2026-12-15 (probes 27–31)

All five ran in Photoshop 25.5.0 / engine 4.5.12 on a 72 ppi document with one
paragraph text layer.

| Probe | Log | Status | Finding |
| --- | --- | --- | --- |
| 27 core cost profile, run 1 (`172515`) | `logs/PSTextAlign-27-core-cost-profile-20261215-172515.txt` | INVALID | died before section A on the two unguarded `textItem` reads used to save state; no numbers produced |
| 27 core cost profile, run 2 (`172825`) | `logs/PSTextAlign-27-core-cost-profile-20261215-172825.txt` | PASS | `measureLayer` 5.5 ms, full layer descriptor 0.9 ms, `boundsNoEffects` 0.1 ms; `textItem.baselineShift =` same value **289 ms**; `alignVertical` alternating ~300 ms per call. Also: `textItem.justification` throws on read. |
| 28 write path profile (`173311`) | `logs/PSTextAlign-28-write-path-profile-20261215-173311.txt` | PASS (with a probe defect) | same-value write 261.5 ms; two writes 525 ms (no coalescing); justification write 131.8 ms; read+write 270 ms. The descriptor-read section threw because the probe used `charID()` on the string ID `paragraphStyleRange`; that section's result is INVALID, the write numbers are not. |
| 29 justification read (`175423`) | `logs/PSTextAlign-29-justification-read-20261215-175423.txt` | PASS (negative result) | `paragraphStyle` in this host carries only `styleSheetHasParent`, `directionType`, `burasagari`, `textEveryLineComposer`, `textComposerEngine` — **no justification**, and the descriptor does not follow a write. A descriptor-based read is not available. |
| 30 justification candidates (`180145`) | `logs/PSTextAlign-30-justification-candidates-20261215-180145.txt` | PASS (with a probe defect) | Candidate 1, `textItem.justification`, **worked (2 ms) after the layer had been written to** — it throws only while the style is inherited. Candidate 2 is INVALID: the probe called the global `charID()`, which does not exist (`charIDToTypeID` does). Candidate 3 confirms `textStyle` carries `baselineShift` and `size`, but writes are the cost, not reads. |
| 31 repeat click cost (`180716`) | `logs/PSTextAlign-31-repeat-click-cost-20261215-180716.txt` | PASS | same-target vertical click 8 ms `changed=false`; vertical real change 286–310 ms; horizontal first change 152 ms then 10–13 ms `changed=false`; `align()` with both axes changing 427–455 ms. Confirms the epsilon gates work and that a repeat horizontal click stops writing once the getter becomes readable. |

Decision recorded in `docs/TECHNICAL_DESIGN.md` §14: the read path is already
optimal (5.5 ms), the write path is the host's paragraph re-layout cost
(~290 ms vertical, ~150 ms horizontal), and the core was deliberately left
unchanged. `docs/LIMITATIONS.md` carries both measured facts.
