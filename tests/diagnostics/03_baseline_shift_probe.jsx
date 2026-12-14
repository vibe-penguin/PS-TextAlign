// PS-TextAlign — tests / diagnostics / 03_baseline_shift_probe.jsx
//
// MUTATES the active document, then restores it via the history state.
// Select exactly one paragraph text layer before running.
//
// Question under test (route A in docs/TECHNICAL_DESIGN.md):
// can a uniform baseline shift applied to every style run move the whole text
// block inside the frame, while the frame geometry, the layer transform, the
// text content and every other style property stay untouched?
//
// What it measures:
//   - which write path exists (DOM text styles vs Action Manager descriptor)
//   - whether the frame moves, resizes or rotates
//   - how far the visible text actually moves per point of shift
//   - whether a second identical absolute application changes anything
//     (idempotency at the descriptor level)
//   - which descriptor fields changed, field by field
//
// It does not guess: if a write path is missing it says so and moves on.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("03-baseline-shift-probe");

    var AM = PSTextAlign.AM;
    var PROBE_SHIFT_PT = 10;      // magnitude probe
    var layer = doc.activeLayer;

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer \"" + layer.name + "\" is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }

        var frame = PS_DIAG.textFrame(layer);
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        PS_DIAG.log("textType: " + frame.textType + "  (PARAGRAPHTEXT=" + TextType.PARAGRAPHTEXT + ")");
        PS_DIAG.log("frame: w=" + frame.width + " h=" + frame.height);
        PS_DIAG.log("resolution: " + doc.resolution + " ppi");

        // ---- key discovery ---------------------------------------------
        var RANGE_KEY = AM.stringID("textStyleRange");
        var STYLE_KEY = AM.stringID("textStyle");
        var SHIFT_KEY = AM.stringID("baselineShift") || AM.charID("bsln");
        // PS 25+ requires the target of a text Set to be the active layer,
        // referenced by ordinal, not by layer ID. Activate the target layer
        // first, then reference it as "current" (Ordn.Trgt).
        var ORDN = AM.charID("Ordn");
        var TRGT = AM.charID("Trgt");
        var LYR  = AM.charID("Lyr ");

        // The Set action key for text is charID("T   ") — T followed by
        // three spaces — not "Txt ". Using "Txt " as the value key is
        // correct, but the top-level set target key must be "T   ".
        var T_KEY = AM.charID("T   ");
        if (!T_KEY) { T_KEY = AM.stringID("text"); }

        PS_DIAG.section("Key discovery");
        PS_DIAG.log("textStyleRange id: " + (RANGE_KEY === null ? "<null>" : AM.keyName(RANGE_KEY)));
        PS_DIAG.log("textStyle id: " + (STYLE_KEY === null ? "<null>" : AM.keyName(STYLE_KEY)));
        PS_DIAG.log("baselineShift id: " + (SHIFT_KEY === null ? "<null>" : AM.keyName(SHIFT_KEY)));

        var txt = PS_DIAG.textDesc(layer);
        if (!txt) {
            PS_DIAG.log("no 'Txt ' descriptor; cannot continue.");
            PS_DIAG.close();
            return;
        }
        var hasRanges = RANGE_KEY !== null && txt.hasKey(RANGE_KEY);
        PS_DIAG.log("'Txt ' has textStyleRange: " + hasRanges);
        if (!hasRanges) {
            PS_DIAG.log("Run 01_descriptor_dump.jsx and read the 'Txt ' section to find the real");
            PS_DIAG.log("style range key; update RANGE_KEY above before trusting this probe.");
            PS_DIAG.close();
            return;
        }

        var ranges = txt.getList(RANGE_KEY);
        PS_DIAG.log("range count: " + ranges.count);
        for (var r = 0; r < ranges.count && r < 10; r++) {
            var rangeDesc = ranges.getObjectValue(r);
            var style = rangeDesc.hasKey(STYLE_KEY) ? rangeDesc.getObjectValue(STYLE_KEY) : null;
            var from = -1, to = -1;
            try { from = rangeDesc.getInteger(AM.charID("from")); } catch (e0) { from = -1; }
            try { to = rangeDesc.getInteger(AM.charID("to")); } catch (e1) { to = -1; }
            var shift = "?";
            if (style && SHIFT_KEY !== null && style.hasKey(SHIFT_KEY)) {
                try {
                    shift = style.getUnitDoubleValue(SHIFT_KEY) + " " +
                            AM.keyName(style.getUnitDoubleType(SHIFT_KEY));
                } catch (e2) { shift = "<error " + e2 + ">"; }
            } else {
                shift = "<no baselineShift key>";
            }
            PS_DIAG.log("  range[" + r + "] from=" + from + " to=" + to + " baselineShift=" + shift);
        }

        // ---- measurement -----------------------------------------------
        function measure(label) {
            var f = PS_DIAG.textFrame(layer);
            var b = PS_DIAG.layerBounds(layer, false);
            PS_DIAG.log(label);
            PS_DIAG.log("  frame: w=" + f.width + " h=" + f.height +
                        " anchor=[" + f.positionX + ", " + f.positionY + "]");
            PS_DIAG.log("  boundsNoEffects: " + PS_DIAG.formatBounds(b));
            return { frame: f, bounds: b };
        }

        var base = measure("before:");
        var baseSnapshot = PS_DIAG.snapshot(layer, "before");

        // ---- writer ----------------------------------------------------
        // Adds deltaPt (points) to every style run, preserving relative offsets.
        // Returns the number of runs rewritten.
        // PS 25+ requires: (1) target layer is the active layer, (2) reference
        // uses putEnumerated(Lyr , Ordn, Trgt), (3) the set property key is "T   ".
        function shiftAllRuns(deltaPt) {
            // Ensure target layer is active.
            if (doc.activeLayer.id !== layer.id) { doc.activeLayer = layer; }

            var layerDesc = PS_DIAG.layerDesc(layer);
            var textDesc  = AM.getTextDescriptor(layerDesc);
            var oldList   = textDesc.getList(RANGE_KEY);
            var newList   = new ActionList();
            var written   = 0;

            for (var i = 0; i < oldList.count; i++) {
                var item = oldList.getObjectValue(i);
                if (item.hasKey(STYLE_KEY)) {
                    var styleDesc = item.getObjectValue(STYLE_KEY);
                    var current = 0;
                    var units = AM.stringID("pointsUnit");
                    if (styleDesc.hasKey(SHIFT_KEY)) {
                        try { current = styleDesc.getUnitDoubleValue(SHIFT_KEY); } catch (esc) { current = 0; }
                        try { units = styleDesc.getUnitDoubleType(SHIFT_KEY); } catch (esu) { /* keep default */ }
                    }
                    styleDesc.putUnitDouble(SHIFT_KEY, units, current + deltaPt);
                    item.putObject(STYLE_KEY, item.getObjectType(STYLE_KEY), styleDesc);
                    written++;
                }
                newList.putObject(oldList.getObjectType(i), item);
            }

            textDesc.putList(RANGE_KEY, newList);

            // Reference: active layer by ordinal.
            var ref = new ActionReference();
            ref.putEnumerated(LYR, ORDN, TRGT);

            var setDesc = new ActionDescriptor();
            setDesc.putReference(AM.charID("null"), ref);
            setDesc.putObject(T_KEY, AM.charID("Txt "), textDesc);

            executeAction(AM.charID("setd"), setDesc, DialogModes.NO);
            return written;
        }

        function writeSucceeded() {
            // Silent no-ops are the failure mode to catch: re-read and compare.
            var before = PS_DIAG.snapshot(layer, "check");
            return before;
        }

        // ---- run 1: relative shift ------------------------------------
        PS_DIAG.section("Run 1: +" + PROBE_SHIFT_PT + " pt on every run");
        var written = 0;
        var stage1 = null;
        PS_DIAG.withUndoGuard("run 1", function () {
            written = shiftAllRuns(PROBE_SHIFT_PT);
            PS_DIAG.log("runs rewritten: " + written);
            stage1 = measure("after +" + PROBE_SHIFT_PT + " pt:");
        });

        if (stage1 && base.bounds && stage1.bounds) {
            var moved = stage1.bounds[1] - base.bounds[1];
            var frameMoved = (base.frame.positionX !== null && stage1.frame.positionX !== null) &&
                (Math.abs(base.frame.positionX - stage1.frame.positionX) > 0.001 ||
                 Math.abs(base.frame.positionY - stage1.frame.positionY) > 0.001);
            var frameResized = Math.abs(base.frame.height - stage1.frame.height) > 0.001 ||
                               Math.abs(base.frame.width - stage1.frame.width) > 0.001;
            PS_DIAG.log("SUMMARY run 1:");
            PS_DIAG.log("  visible text moved down by: " + moved.toFixed(3) + " px");
            PS_DIAG.log("  px per pt (expected " + (doc.resolution / 72.0).toFixed(3) + "): " +
                        (moved / PROBE_SHIFT_PT).toFixed(3));
            PS_DIAG.log("  frame moved: " + frameMoved + "  frame resized: " + frameResized);
            if (written === 0) {
                PS_DIAG.log("  WRITE PATH IS A NO-OP: the AM descriptor write did not take effect.");
            }
        }

        // ---- run 2: same absolute target twice ------------------------
        PS_DIAG.section("Run 2: idempotency (apply the same absolute target twice)");
        PS_DIAG.withUndoGuard("run 2", function () {
            // Target: first line centred by a shift of +delta from the
            // original state. Computing "absolute" means computing from the
            // measured state, not from a stored number.
            var startBounds = PS_DIAG.layerBounds(layer, false);
            var target = PROBE_SHIFT_PT;
            var applied = 0;
            var first = null, second = null;

            function applyToTarget() {
                var b = PS_DIAG.layerBounds(layer, false);
                // Current shift in pt, if the engine reports it back.
                var currentShift = 0;
                var d = PS_DIAG.textDesc(layer);
                var list = d.getList(RANGE_KEY);
                if (list.count > 0) {
                    var st = list.getObjectValue(0).getObjectValue(STYLE_KEY);
                    if (st.hasKey(SHIFT_KEY)) { currentShift = st.getUnitDoubleValue(SHIFT_KEY); }
                }
                var delta = target - currentShift;
                PS_DIAG.log("  current shift " + currentShift.toFixed(3) + " pt, delta " + delta.toFixed(3) + " pt");
                if (Math.abs(delta) < 0.001) {
                    PS_DIAG.log("  already at target: no write");
                    return 0;
                }
                return shiftAllRuns(delta);
            }

            applyToTarget();
            first = PS_DIAG.layerBounds(layer, false);
            PS_DIAG.log("  after first: " + PS_DIAG.formatBounds(first));

            var secondWritten = applyToTarget();
            second = PS_DIAG.layerBounds(layer, false);
            PS_DIAG.log("  after second (writes=" + secondWritten + "): " + PS_DIAG.formatBounds(second));

            var drift = first && second ? Math.abs(second[1] - first[1]) : -1;
            PS_DIAG.log("  drift after re-applying the same target: " + drift + " px");
            PS_DIAG.log("  idempotent: " + (drift >= 0 && drift < 0.01));
        });

        // ---- descriptor diff ------------------------------------------
        PS_DIAG.section("Descriptor diff (after all probes, before restore)");
        PS_DIAG.withUndoGuard("diff", function () {
            shiftAllRuns(PROBE_SHIFT_PT);
            var afterSnapshot = PS_DIAG.snapshot(layer, "after");
            PS_DIAG.reportDiff(PS_DIAG.diff(baseSnapshot, afterSnapshot), { limit: 120 });
        });

        PS_DIAG.section("Manual checks this script cannot do");
        PS_DIAG.log("1. Save the PSD, close, reopen: does the shift survive?");
        PS_DIAG.log("2. Undo once: does the whole operation disappear in one step?");
        PS_DIAG.log("3. Zoom to 100%: is any glyph clipped by the frame?");
        PS_DIAG.log("4. Is the text still editable (double-click, type a character)?");
        PS_DIAG.log("5. Rotate the layer 30 degrees and re-run: does it stay inside the frame?");
        PS_DIAG.log("6. Repeat with mixed fonts/sizes and with per-character baseline offsets.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
