// PS-TextAlign — tests / diagnostics / 17_oneshot_materialisation.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// Where things stand after 16:
//
//   * Action Manager never applies baselineShift, in any form tried — not with
//     integer ranges, not with string ranges (rejected), not with the paragraph
//     style kept or dropped. X5 also proved that a full write does not apply it.
//   * Every "layout-safe" write so far was also a write that stored nothing, so
//     "safe" may simply mean "Photoshop ignored the character style".
//   * The only lever that actually moves the text is DOM textItem.baselineShift,
//     and it materialises the paragraph style (3 -> 31 keys) and re-wraps once
//     (740 -> 768 px).
//
// If that re-wrap happens exactly once per layer and every later write is
// stable, the tool is still viable: the cost is one layout change on first use,
// which has to be reported as a warning and documented. If the layout keeps
// moving, nothing can be built on this lever.
//
//   Y1  one materialising write, then five alternating shift writes
//       -> does the layout move once and then stay put?
//   Y2  materialise, then justification CENTER, then two shift writes
//       -> do horizontal and vertical coexist without further changes?
//   Y3  probe two candidate action IDs for the panel's own operation, to see
//       whether an "action exists" signal can be had at all.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("17-oneshot-materialisation");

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

    function measure(label) {
        var f = PS_DIAG.textFrame(layer);
        var b = PS_DIAG.layerBounds(layer, false);
        PS_DIAG.log(label + " bounds=" + PS_DIAG.formatBounds(b) +
                    " frame=" + f.width + "x" + f.height +
                    " shift=" + readShift() + " keys=" + paragraphKeyCount());
        return b;
    }

    function paragraphKeyCount() {
        try {
            return readTxt().getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE).count;
        } catch (e) { return -1; }
    }

    function readShift() {
        try {
            var st = readTxt().getList(RANGE).getObjectValue(0).getObjectValue(STYLE);
            return val(st, SHIFT);
        } catch (e) { return "<error>"; }
    }

    function currentShiftValue() {
        try {
            var st = readTxt().getList(RANGE).getObjectValue(0).getObjectValue(STYLE);
            try { return parseFloat(st.getString(SHIFT)); } catch (e1) { return st.getUnitDoubleValue(SHIFT); }
        } catch (e2) { return 0; }
    }

    function setDomShift(pt) {
        layer.textItem.baselineShift = UnitValue(pt, "pt");
    }

    function sameBounds(a, b) {
        if (!a || !b) { return false; }
        for (var i = 0; i < 4; i++) {
            if (Math.abs(a[i] - b[i]) > 0.01) { return false; }
        }
        return true;
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        PS_DIAG.log("resolution: " + doc.resolution + " ppi");

        var originalShift = currentShiftValue();
        var originalBounds = measure("original:");

        // ==============================================================
        PS_DIAG.section("Y1: one materialising write, then five alternating writes");
        PS_DIAG.withUndoGuard("Y1", function () {
            var b0 = measure("  start        :");
            setDomShift(originalShift + 10);
            var b1 = measure("  after write 1:");
            PS_DIAG.log("  layout moved on write 1: " + !sameBounds(b0, b1));

            var stability = [];
            var offsets = [10, -10, 20, 0, 5];
            for (var i = 0; i < offsets.length; i++) {
                setDomShift(originalShift + offsets[i]);
                var b = measure("  after write " + (i + 2) + " (shift " +
                                (originalShift + offsets[i]) + "):");
                stability.push(b);
            }

            var allSameLayout = true;
            for (var j = 0; j < stability.length; j++) {
                if (stability[j][0] !== b1[0] || stability[j][2] !== b1[2]) { allSameLayout = false; }
            }
            PS_DIAG.log("  --- summary ---");
            PS_DIAG.log("  horizontal extents after write 1: " + b1[0] + " .. " + b1[2]);
            PS_DIAG.log("  all later writes kept those extents: " + allSameLayout);
            PS_DIAG.log("  paragraph keys now: " + paragraphKeyCount() +
                        "  (31 = materialised, and it stays that way)");
        });

        // ==============================================================
        PS_DIAG.section("Y2: justification and shift together");
        PS_DIAG.withUndoGuard("Y2", function () {
            measure("  start        :");
            var err = null;
            try { layer.textItem.justification = Justification.CENTER; } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  justification rejected: " + err); return; }
            var centered = measure("  after CENTER :");

            setDomShift(originalShift + 10);
            var afterShift = measure("  after +10 pt :");
            PS_DIAG.log("  vertical move: " + (afterShift[1] - centered[1]).toFixed(3) +
                        " px (expect -10)");
            PS_DIAG.log("  horizontal move: dLeft=" + (afterShift[0] - centered[0]).toFixed(3) +
                        " dRight=" + (afterShift[2] - centered[2]).toFixed(3) + " (expect 0 0)");

            setDomShift(originalShift);
            var back = measure("  back to base :");
            PS_DIAG.log("  vertical restored: " + (Math.abs(back[1] - centered[1]) < 0.01));
            PS_DIAG.log("  horizontal still centred: " +
                        (Math.abs(back[0] - centered[0]) < 0.01 &&
                         Math.abs(back[2] - centered[2]) < 0.01));
        });

        // ==============================================================
        PS_DIAG.section("Y3: candidate action IDs for the panel's own operation");
        var candidates = ["setCharacterStyle", "setTextStyle"];
        for (var ci = 0; ci < candidates.length; ci++) {
            var id = AM.stringID(candidates[ci]);
            if (!id) { PS_DIAG.log("  " + candidates[ci] + ": no such scripting ID"); continue; }
            var ref = new ActionReference();
            ref.putEnumerated(AM.charID("Lyr "), AM.charID("Ordn"), AM.charID("Trgt"));
            var d = new ActionDescriptor();
            d.putReference(AM.charID("null"), ref);
            var err2 = null;
            try { executeAction(id, d, DialogModes.NO); } catch (e2) { err2 = e2; }
            PS_DIAG.log("  " + candidates[ci] + " (id " + id + "): " +
                        (err2 ? ("rejected — " + err2) : "accepted"));
        }
        PS_DIAG.log("  (a rejection that names a missing action means the ID exists but the");
        PS_DIAG.log("   descriptor is wrong; a missing-action error means the ID is not");
        PS_DIAG.log("   callable and the panel path cannot be reproduced this way)");

        PS_DIAG.section("Verdict data");
        PS_DIAG.log("original: " + PS_DIAG.formatBounds(originalBounds) +
                    "  shift " + originalShift);
        PS_DIAG.log("Y1 layout moved once and later writes kept the extents => the cost is");
        PS_DIAG.log("   one re-wrap per layer, and the core can be built on the DOM lever.");
        PS_DIAG.log("Y1 layout kept moving => nothing can be built on it.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
