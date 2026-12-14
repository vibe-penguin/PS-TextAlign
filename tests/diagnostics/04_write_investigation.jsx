// PS-TextAlign — tests / diagnostics / 04_write_investigation.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// This probe answers three questions left open after 03:
//
//   Q1: Does the full-descriptor setd path actually write baselineShift,
//       or does PS silently reset it during layout recompute?
//       Method: read 'Txt '.textStyleRange.baselineShift before and after
//       the setd using an ISOLATED 'Txt '-only descriptor (not layer desc).
//
//   Q2: What exactly changed in the layer/text descriptor after setd?
//       Method: snapshot both before and after with the SAME root label
//       so the diff actually compares field values.
//
//   Q3: Can baseline shift be applied via the simpler 'Set text style'
//       approach (ScriptListener-style: single property set, not full
//       descriptor replace)?
//       Method: try the alternative writeBaselineShift_B path.
//
// The horizontal bounds change seen in 03 (left 160->158, width +28px)
// is also investigated — it may be a stale-bounds artifact or a reflow.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("04-write-investigation");

    var AM = PSTextAlign.AM;
    var PROBE_SHIFT_PT = 10;
    var layer = doc.activeLayer;

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }

        var RANGE_KEY  = AM.stringID("textStyleRange");
        var STYLE_KEY  = AM.stringID("textStyle");
        var SHIFT_KEY  = AM.stringID("baselineShift");
        var LYR        = AM.charID("Lyr ");
        var ORDN       = AM.charID("Ordn");
        var TRGT       = AM.charID("Trgt");
        var T_KEY      = AM.charID("T   ");
        var TXTC       = AM.charID("Txt ");

        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        PS_DIAG.log("resolution: " + doc.resolution + " ppi");

        // ----------------------------------------------------------------
        // Helper: read baselineShift from live 'Txt ' descriptor (not cache)
        // ----------------------------------------------------------------
        function readShiftsFromDesc() {
            var d = AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id));
            if (!d || !d.hasKey(RANGE_KEY)) { return []; }
            var list = d.getList(RANGE_KEY);
            var shifts = [];
            for (var i = 0; i < list.count; i++) {
                var item = list.getObjectValue(i);
                var shift = "absent";
                if (item.hasKey(STYLE_KEY)) {
                    var st = item.getObjectValue(STYLE_KEY);
                    if (st.hasKey(SHIFT_KEY)) {
                        try {
                            shift = st.getUnitDoubleValue(SHIFT_KEY) + " " +
                                    AM.keyName(st.getUnitDoubleType(SHIFT_KEY));
                        } catch (e) { shift = "<error " + e + ">"; }
                    }
                }
                shifts.push("range[" + i + "] baselineShift=" + shift);
            }
            return shifts;
        }

        // ----------------------------------------------------------------
        // Path A: full descriptor replace (same as 03)
        // ----------------------------------------------------------------
        function writeShift_A(deltaPt) {
            if (doc.activeLayer.id !== layer.id) { doc.activeLayer = layer; }
            var d  = AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id));
            var ol = d.getList(RANGE_KEY);
            var nl = new ActionList();
            var written = 0;
            for (var i = 0; i < ol.count; i++) {
                var item = ol.getObjectValue(i);
                if (item.hasKey(STYLE_KEY)) {
                    var st = item.getObjectValue(STYLE_KEY);
                    var cur = 0, units = AM.stringID("pointsUnit");
                    if (st.hasKey(SHIFT_KEY)) {
                        try { cur   = st.getUnitDoubleValue(SHIFT_KEY); } catch (e) {}
                        try { units = st.getUnitDoubleType(SHIFT_KEY);  } catch (e) {}
                    }
                    st.putUnitDouble(SHIFT_KEY, units, cur + deltaPt);
                    item.putObject(STYLE_KEY, item.getObjectType(STYLE_KEY), st);
                    written++;
                }
                nl.putObject(ol.getObjectType(i), item);
            }
            d.putList(RANGE_KEY, nl);
            var ref = new ActionReference();
            ref.putEnumerated(LYR, ORDN, TRGT);
            var sd = new ActionDescriptor();
            sd.putReference(AM.charID("null"), ref);
            sd.putObject(T_KEY, TXTC, d);
            executeAction(AM.charID("setd"), sd, DialogModes.NO);
            return written;
        }

        // ----------------------------------------------------------------
        // Path B: select-all + set character attribute (Script Listener style)
        // This matches what PS records when you use the Character panel.
        // ----------------------------------------------------------------
        function writeShift_B(absolutePt) {
            if (doc.activeLayer.id !== layer.id) { doc.activeLayer = layer; }

            // Enter text edit mode, select all, set baselineShift, exit.
            // Uses the 'slct' + 'set ' character style approach.
            // Step 1: make the layer the edit target via 'selectTool'.
            // Step 2: select all text characters.
            // Step 3: set the baseline shift attribute.
            // Step 4: commit.
            //
            // Equivalent to: layer.textItem.textStyleRange[i].baselineShift = x
            // which the DOM doesn't expose in PS 25.5.

            // Select all characters via 'selectTextRange'
            var selRef = new ActionReference();
            selRef.putEnumerated(LYR, ORDN, TRGT);
            var selDesc = new ActionDescriptor();
            selDesc.putReference(AM.charID("null"), selRef);
            selDesc.putInteger(AM.charID("Frst"), 0);
            selDesc.putInteger(AM.charID("Last"), -1); // -1 = all
            try {
                executeAction(AM.stringID("selectTextRange"), selDesc, DialogModes.NO);
            } catch (e) {
                PS_DIAG.log("  Path B selectTextRange failed: " + e);
                return false;
            }

            // Set baseline shift on selection
            var attrDesc = new ActionDescriptor();
            attrDesc.putUnitDouble(SHIFT_KEY, AM.stringID("pointsUnit"), absolutePt);
            var setRef = new ActionReference();
            setRef.putEnumerated(LYR, ORDN, TRGT);
            var setDesc = new ActionDescriptor();
            setDesc.putReference(AM.charID("null"), setRef);
            setDesc.putObject(AM.charID("T   "), TXTC, attrDesc);
            try {
                executeAction(AM.charID("setd"), setDesc, DialogModes.NO);
                return true;
            } catch (e2) {
                PS_DIAG.log("  Path B setd failed: " + e2);
                return false;
            }
        }

        // ----------------------------------------------------------------
        // Snapshot helper: use same label prefix so diff works correctly
        // ----------------------------------------------------------------
        function snap() {
            var d = AM.getLayerDescriptorById(layer.id);
            return AM.dumpDescriptor(d, "layer");
        }

        // ================================================================
        // Q1 / Q2: Does Path A actually write baselineShift?
        // ================================================================
        PS_DIAG.section("Q1/Q2: Path A — full descriptor setd");

        PS_DIAG.log("shifts BEFORE write:");
        PS_DIAG.lines(readShiftsFromDesc());
        PS_DIAG.log("bounds BEFORE: " + PS_DIAG.formatBounds(PS_DIAG.layerBounds(layer, false)));

        var snapBefore = snap();

        PS_DIAG.withUndoGuard("path A write", function () {
            var written = writeShift_A(PROBE_SHIFT_PT);
            PS_DIAG.log("runs rewritten: " + written);

            PS_DIAG.log("shifts AFTER write (read from live 'Txt ' descriptor):");
            PS_DIAG.lines(readShiftsFromDesc());
            PS_DIAG.log("bounds AFTER: " + PS_DIAG.formatBounds(PS_DIAG.layerBounds(layer, false)));
            PS_DIAG.log("anchor AFTER: positionX=" + PS_DIAG.textFrame(layer).positionX +
                        " positionY=" + PS_DIAG.textFrame(layer).positionY);

            var snapAfter = snap();
            PS_DIAG.section("Descriptor diff (Path A)");
            PS_DIAG.reportDiff(PS_DIAG.diff(snapBefore, snapAfter), { limit: 60 });
        });

        // ================================================================
        // Q3: Path B — character-attribute set
        // ================================================================
        PS_DIAG.section("Q3: Path B — character attribute setd");

        PS_DIAG.log("shifts BEFORE write:");
        PS_DIAG.lines(readShiftsFromDesc());
        PS_DIAG.log("bounds BEFORE: " + PS_DIAG.formatBounds(PS_DIAG.layerBounds(layer, false)));

        var snapBefore_B = snap();

        PS_DIAG.withUndoGuard("path B write", function () {
            var ok = writeShift_B(PROBE_SHIFT_PT);
            PS_DIAG.log("Path B succeeded: " + ok);

            if (ok) {
                PS_DIAG.log("shifts AFTER write:");
                PS_DIAG.lines(readShiftsFromDesc());
                PS_DIAG.log("bounds AFTER: " + PS_DIAG.formatBounds(PS_DIAG.layerBounds(layer, false)));
                var snapAfter_B = snap();
                PS_DIAG.section("Descriptor diff (Path B)");
                PS_DIAG.reportDiff(PS_DIAG.diff(snapBefore_B, snapAfter_B), { limit: 60 });
            }
        });

        // ================================================================
        // Q4: Does the horizontal bounds change in Path A reflect reflow?
        // Run Path A and check width before/after at same VERTICAL slice.
        // ================================================================
        PS_DIAG.section("Q4: Horizontal bounds investigation");
        PS_DIAG.withUndoGuard("horizontal check", function () {
            var b0 = PS_DIAG.layerBounds(layer, false);
            writeShift_A(PROBE_SHIFT_PT);
            var b1 = PS_DIAG.layerBounds(layer, false);
            PS_DIAG.log("before: left=" + b0[0] + " top=" + b0[1] +
                        " right=" + b0[2] + " bottom=" + b0[3]);
            PS_DIAG.log("after:  left=" + b1[0] + " top=" + b1[1] +
                        " right=" + b1[2] + " bottom=" + b1[3]);
            PS_DIAG.log("delta:  left=" + (b1[0]-b0[0]).toFixed(3) +
                        " top="         + (b1[1]-b0[1]).toFixed(3) +
                        " right="       + (b1[2]-b0[2]).toFixed(3) +
                        " bottom="      + (b1[3]-b0[3]).toFixed(3));
            // Check if bounds settled after a forced redraw.
            app.activeDocument.activeLayer = layer;
            var b2 = PS_DIAG.layerBounds(layer, false);
            PS_DIAG.log("after re-query: left=" + b2[0] + " top=" + b2[1] +
                        " right=" + b2[2] + " bottom=" + b2[3]);
            PS_DIAG.log("bounds stable: " +
                (b1[0] === b2[0] && b1[1] === b2[1] && b1[2] === b2[2] && b1[3] === b2[3]));
        });

        PS_DIAG.section("What to do next");
        PS_DIAG.log("If Path A shifts AFTER = BEFORE: baselineShift is reset by PS layout engine.");
        PS_DIAG.log("  -> Route A (full descriptor) is not viable as-is.");
        PS_DIAG.log("  -> Investigate whether textKey / EngineData carries the real style data.");
        PS_DIAG.log("If Path B shifts AFTER > 0 and bounds.top changes: Path B works.");
        PS_DIAG.log("  -> Use Path B (character attribute) for baseline shift.");
        PS_DIAG.log("If neither path moves text vertically: route A is not viable.");
        PS_DIAG.log("  -> Fall through to Route B (descriptor property search) or C.");

    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
