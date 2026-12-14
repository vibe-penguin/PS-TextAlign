// PS-TextAlign — tests / diagnostics / 19_horizontal_only.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer that is still PRISTINE: one whose
// paragraph style has 3 keys (the script reports which state it is in).
//
// 18 showed that Photoshop's own Paragraph panel applies an alignment change by
// adding one key ('align') to the paragraph style — 3 keys became 4, not 31 —
// and the block moved sideways without changing a single line break (width 740
// before and after).
//
// That means horizontal alignment may be achievable with no re-wrap at all, as
// long as the baseline shift is never touched. 17's earlier CENTER test could
// not show this because that layer had already been materialised to 31 keys.
// This probe measures the clean case.
//
//   H1  pristine layer: textItem.justification = CENTER
//       -> width unchanged? line breaks unchanged?
//   H2  same layer: RIGHT, then LEFT (back to the original)
//       -> is the round trip exact?
//   H3  justify CENTER, then read the paragraph style
//       -> keys should be 3 or 4, never 31
//   H4  a write that changes nothing (CENTER on CENTER)
//       -> no movement, no layout change
//
// Read it like this: H1 keeping the width at 740 means horizontal alignment is
// lossless, and the one-time re-wrap warning belongs only to vertical moves.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("19-horizontal-only");

    var AM = PSTextAlign.AM;
    var layer = doc.activeLayer;

    var PRANGE = AM.stringID("paragraphStyleRange");
    var PSTYLE = AM.stringID("paragraphStyle");
    var ALIGN  = AM.stringID("align");

    function readTxt() {
        try { return AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id)); }
        catch (e) { PS_DIAG.log("readTxt failed: " + e); return null; }
    }

    function measure(label) {
        var f = PS_DIAG.textFrame(layer);
        var b = PS_DIAG.layerBounds(layer, false);
        PS_DIAG.log(label + " bounds=" + PS_DIAG.formatBounds(b) +
                    " frame=" + f.width + "x" + f.height +
                    "  keys=" + paragraphKeySummary());
        return b;
    }

    function paragraphStyle() {
        try {
            return readTxt().getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE);
        } catch (e) { return null; }
    }

    function paragraphKeySummary() {
        var ps = paragraphStyle();
        if (!ps) { return "<unreadable>"; }
        var parts = [];
        for (var i = 0; i < ps.count; i++) { parts.push(AM.keyName(ps.getKey(i))); }
        return ps.count + " [" + parts.join(", ") + "]";
    }

    function alignValue() {
        var ps = paragraphStyle();
        if (!ps || !ps.hasKey(ALIGN)) { return "<not set: inherits>"; }
        try { return AM.keyName(ps.getEnumerationValue(ALIGN)); } catch (e) { return "<unreadable>"; }
    }

    function domJustification() {
        try { return String(layer.textItem.justification); } catch (e) { return "<error>"; }
    }

    function setJustification(value, name) {
        var current = domJustification();
        layer.textItem.justification = value;
        var after = domJustification();
        PS_DIAG.log("  set " + name + ": from " + current + " to " + after);
        return after;
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");

        var original = measure("original:");
        PS_DIAG.log("original paragraph align: " + alignValue());
        PS_DIAG.log("original DOM justification: " + domJustification());

        var pristine = true;
        try {
            pristine = (readTxt().getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE).count <= 4);
        } catch (e0) { pristine = false; }
        if (!pristine) {
            PS_DIAG.log("");
            PS_DIAG.log("NOTE: this layer is already materialised (31 keys). The result will");
            PS_DIAG.log("   still be valid for layout stability, but H1 cannot show the");
            PS_DIAG.log("   clean first-write behaviour. Select a fresh text layer for that.");
        }

        // ==============================================================
        PS_DIAG.section("H1: first alignment on this layer -> CENTER");
        PS_DIAG.withUndoGuard("H1", function () {
            var before = measure("  before:");
            setJustification(Justification.CENTER, "CENTER");
            var after = measure("  after :");
            PS_DIAG.log("  width before " + (before[2] - before[0]).toFixed(3) +
                        "  after " + (after[2] - after[0]).toFixed(3) +
                        "   (equal => no re-wrap)");
            PS_DIAG.log("  paragraph align now: " + alignValue());
        });

        // ==============================================================
        PS_DIAG.section("H2: RIGHT, then back to the original alignment");
        PS_DIAG.withUndoGuard("H2", function () {
            var b0 = measure("  start   :");
            setJustification(Justification.RIGHT, "RIGHT");
            var b1 = measure("  right   :");
            var originalEnum = "<unknown>";
            try { originalEnum = domJustification(); } catch (e) { /* ignore */ }
            setJustification(Justification.LEFT, "LEFT");
            var b2 = measure("  left    :");
            setJustification(Justification.CENTER, "CENTER");
            var b3 = measure("  centre  :");
            PS_DIAG.log("  right width: " + (b1[2] - b1[0]).toFixed(3));
            PS_DIAG.log("  left width : " + (b2[2] - b2[0]).toFixed(3));
            PS_DIAG.log("  back to centre equals first centre: " +
                        (Math.abs(b3[0] - b0[0]) < 0.01 && Math.abs(b3[2] - b0[2]) < 0.01));
        });

        // ==============================================================
        PS_DIAG.section("H3: paragraph style after alignment");
        PS_DIAG.withUndoGuard("H3", function () {
            setJustification(Justification.CENTER, "CENTER");
            PS_DIAG.log("  keys: " + paragraphKeySummary());
            PS_DIAG.log("  align: " + alignValue());
        });

        // ==============================================================
        PS_DIAG.section("H4: write the same value again");
        PS_DIAG.withUndoGuard("H4", function () {
            var b0 = measure("  before:");
            var keys0 = paragraphKeySummary();
            setJustification(Justification.CENTER, "CENTER");
            var b1 = measure("  after :");
            PS_DIAG.log("  keys before: " + keys0);
            PS_DIAG.log("  keys after : " + paragraphKeySummary());
            PS_DIAG.log("  identical bounds: " +
                        (Math.abs(b1[0] - b0[0]) < 0.01 && Math.abs(b1[2] - b0[2]) < 0.01 &&
                         Math.abs(b1[1] - b0[1]) < 0.01 && Math.abs(b1[3] - b0[3]) < 0.01));
        });

        PS_DIAG.section("Verdict data");
        PS_DIAG.log("original: " + PS_DIAG.formatBounds(original));
        PS_DIAG.log("H1 width unchanged => horizontal alignment is lossless, and the");
        PS_DIAG.log("   one-time re-wrap warning belongs only to vertical moves.");
        PS_DIAG.log("H1 width changed => alignment re-wraps too, and the warning applies");
        PS_DIAG.log("   to any style write.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();