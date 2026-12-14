// PS-TextAlign — tests / diagnostics / 20_horizontal_stability.jsx
//
// MUTATES the active document, then restores via history state ONCE at the end.
// Select exactly one paragraph text layer, preferably one that is still
// pristine (3 paragraph keys — the script reports which state it is in).
//
// 19 showed that the first alignment on a pristine layer re-wraps the text
// (811 -> 792 px) and materialises the paragraph style. It also showed a 1 px
// discrepancy between two CENTER states reached by different routes
// (CENTER 792, LEFT 793, CENTER again 792). Two explanations:
//
//   (a) the layout is still settling: every write re-wraps the text and the
//       width drifts a pixel now and then. Then horizontal alignment cannot be
//       idempotent and the design has to change.
//   (b) 19's probe itself caused it: each stage was wrapped in its own undo
//       guard, so every stage was measured after an undo, not after the
//       previous write. Idempotency has to be measured in one continuous
//       history state.
//
// This probe measures (b) properly. It performs a long sequence of writes in a
// single history state, logs the width after every one, then restores the
// document exactly once.
//
//   S1  pristine: CENTER, then repeat CENTER five times
//       -> from which write onwards is the width constant?
//   S2  cycle CENTER, RIGHT, LEFT, CENTER, RIGHT, LEFT, CENTER
//       -> does a route back to CENTER land on the same width?
//   S3  write a different value twice (CENTER, LEFT, LEFT, CENTER, CENTER)
//       -> does a repeated value change anything at all?

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("20-horizontal-stability");

    var AM = PSTextAlign.AM;
    var layer = doc.activeLayer;

    var PRANGE = AM.stringID("paragraphStyleRange");
    var PSTYLE = AM.stringID("paragraphStyle");
    var ALIGN  = AM.stringID("align");

    function readTxt() {
        try { return AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id)); }
        catch (e) { PS_DIAG.log("readTxt failed: " + e); return null; }
    }

    function paragraphStyle() {
        try {
            return readTxt().getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE);
        } catch (e) { return null; }
    }

    function keyCount() {
        var ps = paragraphStyle();
        return ps ? ps.count : -1;
    }

    function alignValue() {
        var ps = paragraphStyle();
        if (!ps || !ps.hasKey(ALIGN)) { return "inherits"; }
        try { return AM.keyName(ps.getEnumerationValue(ALIGN)); } catch (e) { return "?"; }
    }

    function width() {
        var b = PS_DIAG.layerBounds(layer, false);
        if (!b) { return null; }
        return { left: b[0], right: b[2], width: b[2] - b[0] };
    }

    function setJustification(value, name) {
        layer.textItem.justification = value;
        var w = width();
        PS_DIAG.log("  " + pad(name, 8) + " width=" + w.width.toFixed(2) +
                    "  left=" + w.left.toFixed(2) + "  right=" + w.right.toFixed(2) +
                    "  keys=" + keyCount() + "  align=" + alignValue());
        return w;
    }

    function pad(s, n) {
        var out = String(s);
        while (out.length < n) { out += " "; }
        return out;
    }

    function report(name, widths) {
        if (widths.length < 2) { PS_DIAG.log("  " + name + ": not enough samples"); return; }
        var first = widths[0];
        var stableFrom = -1;
        for (var i = 0; i < widths.length; i++) {
            var allSame = true;
            for (var j = i; j < widths.length; j++) {
                if (Math.abs(widths[j] - first.width) > 0.01) { allSame = false; break; }
            }
            if (allSame) { stableFrom = i; break; }
        }
        PS_DIAG.log("  --- " + name + " ---");
        PS_DIAG.log("  width of the first sample: " + first.width.toFixed(2));
        if (stableFrom === -1) {
            PS_DIAG.log("  the width never settles: every write changed it");
        } else {
            PS_DIAG.log("  width matches the first sample from sample #" + stableFrom +
                        " onwards (" + (stableFrom + 1) + " writes needed)");
        }
        var min = widths[0].width, max = widths[0].width;
        for (var k = 0; k < widths.length; k++) {
            if (widths[k].width < min) { min = widths[k].width; }
            if (widths[k].width > max) { max = widths[k].width; }
        }
        PS_DIAG.log("  range: " + min.toFixed(2) + " .. " + max.toFixed(2) +
                    "  spread=" + (max - min).toFixed(2) + " px");
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        PS_DIAG.log("starting state: keys=" + keyCount() + "  align=" + alignValue());
        var w0 = width();
        PS_DIAG.log("starting width: " + w0.width.toFixed(2) +
                    "  left=" + w0.left.toFixed(2) + "  right=" + w0.right.toFixed(2));

        // Everything happens in ONE history state so that each measurement
        // follows the previous write, not an undo.
        PS_DIAG.withUndoGuard("20", function () {
            // ==========================================================
            PS_DIAG.section("S1: CENTER, then CENTER five times");
            var s1 = [];
            s1.push(setJustification(Justification.CENTER, "CENTER"));
            for (var i = 0; i < 5; i++) {
                s1.push(setJustification(Justification.CENTER, "CENTER"));
            }
            report("S1", s1);

            // ==========================================================
            PS_DIAG.section("S2: cycle CENTER, RIGHT, LEFT, CENTER, RIGHT, LEFT, CENTER");
            var s2 = [];
            var cycle = [Justification.CENTER, Justification.RIGHT, Justification.LEFT];
            var names = ["CENTER", "RIGHT", "LEFT"];
            for (var c = 0; c < 7; c++) {
                s2.push(setJustification(cycle[c % 3], names[c % 3]));
            }
            report("S2", s2);
            PS_DIAG.log("  every CENTER sample should have the same width:");
            for (var q = 0; q < s2.length; q++) {
                if (names[q % 3] === "CENTER") {
                    PS_DIAG.log("    sample #" + q + ": width " + s2[q].width.toFixed(2) +
                                "  left " + s2[q].left.toFixed(2));
                }
            }

            // ==========================================================
            PS_DIAG.section("S3: different values, then a repeated value");
            var s3 = [];
            s3.push(setJustification(Justification.LEFT, "LEFT"));
            s3.push(setJustification(Justification.RIGHT, "RIGHT"));
            s3.push(setJustification(Justification.RIGHT, "RIGHT"));
            s3.push(setJustification(Justification.CENTER, "CENTER"));
            s3.push(setJustification(Justification.CENTER, "CENTER"));
            PS_DIAG.log("  RIGHT repeated identical: " +
                        (Math.abs(s3[1].width - s3[2].width) < 0.01 && Math.abs(s3[1].left - s3[2].left) < 0.01));
            PS_DIAG.log("  CENTER repeated identical: " +
                        (Math.abs(s3[3].width - s3[4].width) < 0.01 && Math.abs(s3[3].left - s3[4].left) < 0.01));
            report("S3", s3);
        });

        PS_DIAG.section("Verdict data");
        PS_DIAG.log("starting width: " + w0.width.toFixed(2));
        PS_DIAG.log("S1 settles after a finite number of writes => the core can reach a");
        PS_DIAG.log("   stable state by writing twice; idempotency holds from then on.");
        PS_DIAG.log("S2 CENTER samples all equal => the result depends only on the value,");
        PS_DIAG.log("   not on the route.");
        PS_DIAG.log("S3 repeated values change nothing => no drift on re-application.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();