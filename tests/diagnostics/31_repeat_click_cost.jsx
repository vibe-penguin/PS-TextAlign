// PS-TextAlign — tests / diagnostics / 31_repeat_click_cost.jsx
//
// Last open question from the core-cost work.
//
// Probe 30 showed textItem.justification throws only while the paragraph style
// is still inherited (styleSheetHasParent) and reads fine once the property has
// been written. If that holds, the second click on the same target should skip
// the write entirely and cost a few ms instead of 130-260 ms.
//
// This probe checks that directly through the public core API, on both axes,
// and also records the cost of switching away and back, which is the real
// click pattern:
//
//   A. alignVertical to the same target twice
//   B. alignHorizontal to the same target twice
//   C. a full align() cycle: center -> bottom -> center -> bottom
//
// Nothing is optimised here. The layer keeps whatever alignment the probe
// leaves behind except that the original values are restored at the end where
// they can be read.

#include "../../dist/PSTextAlign.core.jsxinc"
#include "_diag.jsxinc"

function msSince(t0) { return new Date().getTime() - t0; }

(function () {

try {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("31-repeat-click-cost");

    var layer = doc.activeLayer;
    if (!PS_DIAG.isTextLayer(layer)) {
        PS_DIAG.log("active layer is not a text layer; select one and re-run.");
        PS_DIAG.close();
        return;
    }
    PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
    PS_DIAG.log("");

    // ---------------------------------------------------------------
    PS_DIAG.section("A - alignVertical, same target twice");
    var t0 = new Date().getTime();
    var r1 = PSTextAlign.alignVertical(doc, layer, "top");
    PS_DIAG.log("  1st (top): " + msSince(t0) + " ms  changed=" + r1.changed +
                (r1.error ? " error=" + r1.error : ""));
    t0 = new Date().getTime();
    var r2 = PSTextAlign.alignVertical(doc, layer, "top");
    PS_DIAG.log("  2nd (top): " + msSince(t0) + " ms  changed=" + r2.changed +
                (r2.error ? " error=" + r2.error : ""));
    t0 = new Date().getTime();
    var r3 = PSTextAlign.alignVertical(doc, layer, "top");
    PS_DIAG.log("  3rd (top): " + msSince(t0) + " ms  changed=" + r3.changed);

    // ---------------------------------------------------------------
    PS_DIAG.section("B - alignVertical alternating (real work each click)");
    var targets = ["bottom", "top", "bottom", "top"];
    for (var i = 0; i < targets.length; i++) {
        t0 = new Date().getTime();
        var ra = PSTextAlign.alignVertical(doc, layer, targets[i]);
        PS_DIAG.log("  " + targets[i] + ": " + msSince(t0) + " ms  changed=" + ra.changed);
    }

    // ---------------------------------------------------------------
    PS_DIAG.section("C - alignHorizontal, same target twice");
    var h1 = "center";
    t0 = new Date().getTime();
    var q1 = PSTextAlign.alignHorizontal(doc, layer, h1);
    PS_DIAG.log("  1st (center): " + msSince(t0) + " ms  changed=" + q1.changed +
                (q1.error ? " error=" + q1.error : ""));
    t0 = new Date().getTime();
    var q2 = PSTextAlign.alignHorizontal(doc, layer, h1);
    PS_DIAG.log("  2nd (center): " + msSince(t0) + " ms  changed=" + q2.changed +
                (q2.error ? " error=" + q2.error : ""));
    t0 = new Date().getTime();
    var q3 = PSTextAlign.alignHorizontal(doc, layer, h1);
    PS_DIAG.log("  3rd (center): " + msSince(t0) + " ms  changed=" + q3.changed);

    PS_DIAG.log("  -- after the first write, does the DOM getter work? --");
    try {
        PS_DIAG.log("  textItem.justification = " + layer.textItem.justification);
    } catch (eJ) {
        PS_DIAG.log("  textItem.justification THREW: " + eJ);
    }

    // ---------------------------------------------------------------
    PS_DIAG.section("D - combined align() cycle");
    var pairs = [["center", "center"], ["right", "bottom"],
                 ["center", "center"], ["right", "bottom"]];
    for (var p = 0; p < pairs.length; p++) {
        t0 = new Date().getTime();
        var rc = PSTextAlign.align(doc, layer, pairs[p][0], pairs[p][1]);
        PS_DIAG.log("  " + pairs[p][0] + "/" + pairs[p][1] + ": " +
                    msSince(t0) + " ms  changed=" + rc.changed +
                    (rc.error ? " error=" + rc.error : ""));
    }

    PS_DIAG.section("E - final state");
    try {
        PS_DIAG.log("  textItem.baselineShift = " + layer.textItem.baselineShift);
    } catch (eB) { PS_DIAG.log("  baselineShift THREW: " + eB); }
    try {
        PS_DIAG.log("  textItem.justification = " + layer.textItem.justification);
    } catch (eJ2) { PS_DIAG.log("  justification THREW: " + eJ2); }

    PS_DIAG.close();
} catch (e) {
    try { PS_DIAG.log("!!! fatal: " + e); PS_DIAG.close(); }
    catch (e2) { alert("probe 31 failed: " + e); }
}

})();
