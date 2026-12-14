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
| `diagnostics/01_descriptor_dump.jsx` | dump DOM + Action Manager descriptors | PASS (2026-12-14 v1) | enumeration errors in dumper fixed; rerun needed for full textShape/bounds dump |
| `diagnostics/02_text_metrics.jsx` | compare frame quad, glyph bounds, descriptor geometry | PASS (2026-12-14 v1) | position parse error fixed; rerun needed for frame anchor and textShape quad |
| `diagnostics/03_baseline_shift_probe.jsx` | test baseline shift write path | FAIL (2026-12-14 v1) → fixed | `setd` reference and property key corrected; rerun required |

## Diagnostic scripts

| Script | Purpose | Run status |
| --- | --- | --- |
| `diagnostics/01_descriptor_dump.jsx` | dump DOM + Action Manager descriptors for selected text layers | NOT TESTED |
| `diagnostics/02_text_metrics.jsx` | compare frame quad, glyph bounds and descriptor geometry | NOT TESTED |
| `diagnostics/03_baseline_shift_probe.jsx` | test whether a uniform baseline shift moves text inside the frame non-destructively | NOT TESTED |

Run order is 01 → 02 → 03. Each writes a UTF-8 log to the Desktop (falling back
to the temp folder) and names the file in a final dialog.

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
2. Run `01_descriptor_dump.jsx` with the layer selected; attach or paste the log
   summary into the notes column.
3. Run `02_text_metrics.jsx`; record frame vs glyph gaps.
4. Run `03_baseline_shift_probe.jsx`; record the movement per point, the drift,
   and the descriptor diff.
5. Only after 03 shows a working, non-destructive write path: implement the
   core, then run T01–T26 against it.
