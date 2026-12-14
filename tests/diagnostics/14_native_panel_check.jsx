// PS-TextAlign — tests / diagnostics / 14_native_panel_check.jsx
//
// READ ONLY. This script changes nothing in the document.
// Select exactly one paragraph text layer before running.
//
// Why: the Character panel's own Baseline Shift does not re-wrap the text,
// while the same change made through textItem.baselineShift (probe 12) does — it
// materialises the paragraph style from 3 keys to 31 and the layout goes from
// 740 px to 768 px. Probe 13 then showed that Photoshop rejects any paragraph
// style that is not its own materialisation, so a value cannot be pinned back.
//
// The question this answers: does the native, panel-driven write also
// materialise the paragraph style?
//
//   * paragraph style still 3 keys after the manual change
//       -> there is a character-only write path; its Action Manager form is
//          still to be found, and the tool can use it.
//   * paragraph style 31 keys after the manual change
//       -> the style is materialised either way, so the re-wrap happens exactly
//          once and earlier comparisons were contaminated by an already
//          materialised document.
//
// How to run it:
//   1. Run this script. Keep the log file name.
//   2. Without touching anything else, set Baseline Shift to 10 pt in the
//      Character panel (with the whole text selected, or with just the text
//      layer selected — say which in your reply).
//   3. Run this script again and send both logs.
//
// The two logs differ only in the numbers the manual change is supposed to
// move, so the difference is the evidence.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("14-native-panel-check");

    var AM = PSTextAlign.AM;
    var layer = doc.activeLayer;

    var RANGE  = AM.stringID("textStyleRange");
    var PRANGE = AM.stringID("paragraphStyleRange");
    var STYLE  = AM.stringID("textStyle");
    var PSTYLE = AM.stringID("paragraphStyle");
    var SHIFT  = AM.stringID("baselineShift");

    function readTxt() {
        try { return AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id)); }
        catch (e) { PS_DIAG.log("readTxt failed: " + e); return null; }
    }

    function val(obj, key) {
        if (!obj || !obj.hasKey(key)) { return "<absent>"; }
        try { return "s\"" + obj.getString(key) + "\""; } catch (e1) { /* next */ }
        try { return "u" + obj.getUnitDoubleValue(key); } catch (e2) { /* next */ }
        try { return "d" + obj.getDouble(key); } catch (e3) { /* next */ }
        try { return "i" + obj.getInteger(key); } catch (e4) { /* next */ }
        try { return "e:" + AM.keyName(obj.getEnumerationValue(key)); } catch (e5) { return "<unreadable>"; }
    }

    function layerBounds() {
        try {
            var b = layer.boundsNoEffects;
            return [b[0].as("px"), b[1].as("px"), b[2].as("px"), b[3].as("px")];
        } catch (e) { return null; }
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }

        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");

        var f = PS_DIAG.textFrame(layer);
        PS_DIAG.log("frame: " + f.width + "x" + f.height +
                    "  anchor=[" + f.positionX + ", " + f.positionY + "]");
        PS_DIAG.log("glyph bounds: " + PS_DIAG.formatBounds(layerBounds()));

        var domShift = "<error>";
        try {
            var v = layer.textItem.baselineShift;
            domShift = (v && v.as) ? (v.as("pt").toFixed(4) + " pt") : String(v);
        } catch (e1) { domShift = "<error " + e1 + ">"; }
        PS_DIAG.log("DOM baselineShift: " + domShift);
        PS_DIAG.log("AM  baselineShift: " + val(
            readTxt().getList(RANGE).getObjectValue(0).getObjectValue(STYLE), SHIFT));

        // The decisive number.
        var keyCount = -1;
        var keyNames = [];
        try {
            var ps = readTxt().getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE);
            keyCount = ps.count;
            for (var i = 0; i < ps.count; i++) { keyNames.push(AM.keyName(ps.getKey(i))); }
        } catch (e2) { keyCount = -1; }
        PS_DIAG.log("paragraph style key count: " + keyCount);
        PS_DIAG.log("paragraph style keys: " + (keyNames.length ? keyNames.join(", ") : "<none>"));

        var contents = "";
        try { contents = String(layer.textItem.contents); } catch (e3) { contents = "<unreadable>"; }
        PS_DIAG.log("contents length: " + contents.length);

        var stateName = "<unavailable>";
        try { stateName = String(doc.activeHistoryState.name); } catch (e4) { stateName = "<unavailable>"; }
        PS_DIAG.log("history state: " + stateName);

        PS_DIAG.section("What to compare");
        PS_DIAG.log("Run this before and after the manual Character-panel change.");
        PS_DIAG.log("If the paragraph key count stays " + keyCount + " and only the");
        PS_DIAG.log("   glyph bounds move, the native write is character-only.");
        PS_DIAG.log("If it grows to 31, the style is materialised by the panel too.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
