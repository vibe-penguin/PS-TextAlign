// PS-TextAlign — tests / diagnostics / 27_core_cost_profile.jsx
//
// Probe 26 measured a click that really moves text at ~450 ms of core work.
// This probe breaks that 450 ms down into the individual DOM / Action Manager
// calls the core makes, so an optimisation is based on numbers instead of a
// guess about which property is expensive.
//
// Nothing is optimised here and the core is not modified. Each operation is
// run 20 times and the average is logged. The original baseline shift and
// justification are restored at the end.
//
// What the numbers decide:
//   * if layer.boundsNoEffects dominates, the descriptor already carries the
//     bounds and the DOM getter is the thing to replace;
//   * if every textItem.* getter costs the same, the cost is per round-trip
//     and the answer is to read the layer descriptor once and pull every field
//     out of it;
//   * if the write itself is the expensive part, the redundant verification
//     measure in Align.alignVertical is the place to start.

#include "../../dist/PSTextAlign.core.jsxinc"
#include "_diag.jsxinc"

var ITER = 20;

function timeIt(label, fn, iterations) {
    var n = iterations || ITER;
    var i;
    try { fn(); } catch (e0) {
        PS_DIAG.log("  " + label + ": THREW on warm-up: " + e0);
        return -1;
    }
    var t0 = new Date().getTime();
    for (i = 0; i < n; i++) {
        try { fn(); } catch (e) { PS_DIAG.log("  " + label + ": THREW: " + e); return -1; }
    }
    var dt = new Date().getTime() - t0;
    var avg = Math.round(dt / n * 10) / 10;
    PS_DIAG.log("  " + label + ": avg " + avg + " ms  (total " + dt + " ms / " + n + ")");
    return avg;
}

(function () {

try {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("27-core-cost-profile");

    var layer = doc.activeLayer;
    if (!PS_DIAG.isTextLayer(layer)) {
        PS_DIAG.log("active layer is not a text layer; select one and re-run.");
        PS_DIAG.close();
        return;
    }

    var item = layer.textItem;
    PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
    PS_DIAG.log("resolution: " + doc.resolution + " ppi   pxPerPt=" + (doc.resolution / 72));
    PS_DIAG.log("iterations per operation: " + ITER);
    PS_DIAG.log("");

    // Remember the state so the profile leaves no trace. The first run of this
    // probe died on these two lines with "General Photoshop error ... not
    // available in this version", so every read is guarded and reported: if a
    // DOM getter throws for this layer, the core is silently falling back and
    // that is worth knowing before anything is optimised.
    var origShift = null, origJust = null;
    PS_DIAG.section("0 - state to restore");
    try {
        origShift = layer.textItem.baselineShift;
        PS_DIAG.log("  textItem.baselineShift = " + origShift);
    } catch (eS0) {
        PS_DIAG.log("  textItem.baselineShift THREW: " + eS0);
    }
    try {
        origJust = layer.textItem.justification;
        PS_DIAG.log("  textItem.justification = " + origJust);
    } catch (eJ0) {
        PS_DIAG.log("  textItem.justification THREW: " + eJ0);
    }

    // ---------------------------------------------------------------
    PS_DIAG.section("A - single property reads (what measureLayer calls)");
    timeIt("doc.resolution", function () { var v = doc.resolution; });
    timeIt("layer.textItem", function () { var v = layer.textItem; });
    timeIt("textItem.kind", function () { var v = layer.textItem.kind; });
    timeIt("textItem.position", function () { var v = layer.textItem.position; });
    timeIt("textItem.width", function () { var v = layer.textItem.width; });
    timeIt("textItem.height", function () { var v = layer.textItem.height; });
    timeIt("textItem.baselineShift", function () { var v = layer.textItem.baselineShift; });
    timeIt("textItem.justification", function () { var v = layer.textItem.justification; });
    timeIt("layer.kind", function () { var v = layer.kind; });
    timeIt("layer.boundsNoEffects", function () { var v = layer.boundsNoEffects; });

    // ---------------------------------------------------------------
    PS_DIAG.section("B - Action Manager reads");
    timeIt("AM.getLayerDescriptorById", function () {
        var d = PSTextAlign.AM.getLayerDescriptorById(layer.id);
    });
    timeIt("AM.getLayerDescriptorById + getTextDescriptor", function () {
        var d = PSTextAlign.AM.getLayerDescriptorById(layer.id);
        var t = PSTextAlign.AM.getTextDescriptor(d);
    });
    timeIt("executeActionGet on active layer (no id)", function () {
        var ref = new ActionReference();
        ref.putEnumerated(PSTextAlign.AM.charID("Lyr "),
                          PSTextAlign.AM.charID("Ordn"),
                          PSTextAlign.AM.charID("Trgt"));
        var d = executeActionGet(ref);
    });

    // ---------------------------------------------------------------
    PS_DIAG.section("C - composite core calls");
    timeIt("Geometry.measureLayer", function () {
        var g = PSTextAlign.Geometry.measureLayer(layer, doc);
    });
    timeIt("Style.readBaselineShift", function () {
        var v = PSTextAlign.Style.readBaselineShift(layer);
    });
    timeIt("Style.readJustification", function () {
        var v = PSTextAlign.Style.readJustification(layer);
    });
    timeIt("Align.alignVertical (repeat same target, no write)", function () {
        var r = PSTextAlign.Align.alignVertical(layer, doc, "top");
    });
    timeIt("Align.alignVertical (alternating top/bottom, real writes)", function () {
        var r1 = PSTextAlign.Align.alignVertical(layer, doc, "top");
        var r2 = PSTextAlign.Align.alignVertical(layer, doc, "bottom");
    }, 8);

    // ---------------------------------------------------------------
    PS_DIAG.section("D - writes");
    timeIt("textItem.baselineShift = same value", function () {
        layer.textItem.baselineShift = origShift;
    }, 10);
    timeIt("textItem.justification = same value", function () {
        layer.textItem.justification = origJust;
    }, 10);

    // ---------------------------------------------------------------
    PS_DIAG.section("E - text descriptor contents (what a single read returns)");
    var full = PSTextAlign.AM.getLayerDescriptorById(layer.id);
    var textDesc = PSTextAlign.AM.getTextDescriptor(full);
    if (!textDesc) {
        PS_DIAG.log("  no Txt object on this layer");
    } else {
        var keys = [];
        var kc = 0;
        try { kc = textDesc.count; } catch (eK) { kc = 0; }
        for (var ki = 0; ki < kc; ki++) {
            var key = null;
            try { key = textDesc.getKey(ki); } catch (eKey) { continue; }
            keys.push(PSTextAlign.AM.keyName(key));
        }
        PS_DIAG.log("  Txt keys: " + keys.join(", "));
    }
    PS_DIAG.log("");
    PS_DIAG.log("  full layer descriptor, depth 4, strings clipped:");
    var lines = PSTextAlign.AM.dumpDescriptor(full, "layer", { maxString: 80, maxDepth: 4 });
    for (var li = 0; li < lines.length; li++) { PS_DIAG.log("    " + lines[li]); }

    // ---------------------------------------------------------------
    // Restore. Skip anything that could not be read in the first place,
    // otherwise the probe would write a null back into the layer.
    if (origShift !== null) {
        try { layer.textItem.baselineShift = origShift; } catch (eR1) {}
    }
    if (origJust !== null) {
        try { layer.textItem.justification = origJust; } catch (eR2) {}
    }
    PS_DIAG.log("");
    PS_DIAG.log("original values restored");

    PS_DIAG.close();
} catch (e) {
    try { PS_DIAG.log("!!! fatal: " + e); PS_DIAG.close(); }
    catch (e2) { alert("probe 27 failed: " + e); }
}

})();
