// PS-TextAlign — tests / diagnostics / 28_write_path_profile.jsx
//
// Probe 27 settled the question it was written for: reads are cheap (5.5 ms
// for a whole measureLayer, 0.9 ms for the full layer descriptor) and the
// ~290 ms is the baselineShift WRITE, even when the value does not change.
//
// Two things this probe measures next:
//
//   A. the real key names inside the Txt descriptor (probe 27 stopped at depth
//      4 and never reached textStyleRange / paragraphStyleRange), so a future
//      descriptor-based read can be written against verified keys rather than
//      guessed ones;
//   B. whether any write path is cheaper than the DOM setter. Everything that
//      mutates text runs on a duplicate layer that is deleted afterwards, so
//      the real layer is never touched.
//
// Also confirmed by probe 27 and re-checked here: textItem.justification throws
// on read in PS 25.5, which is why Style.readJustification always returns null.

#include "../../dist/PSTextAlign.core.jsxinc"
#include "_diag.jsxinc"

function timeIt(label, fn, iterations) {
    var n = iterations || 10;
    try { fn(); } catch (e0) {
        PS_DIAG.log("  " + label + ": THREW on warm-up: " + e0);
        return -1;
    }
    var t0 = new Date().getTime();
    for (var i = 0; i < n; i++) {
        try { fn(); } catch (e) { PS_DIAG.log("  " + label + ": THREW: " + e); return -1; }
    }
    var dt = new Date().getTime() - t0;
    PS_DIAG.log("  " + label + ": avg " + (Math.round(dt / n * 10) / 10) +
                " ms  (total " + dt + " ms / " + n + ")");
    return dt / n;
}

(function () {

try {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("28-write-path-profile");

    var layer = doc.activeLayer;
    if (!PS_DIAG.isTextLayer(layer)) {
        PS_DIAG.log("active layer is not a text layer; select one and re-run.");
        PS_DIAG.close();
        return;
    }
    PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
    PS_DIAG.log("");

    // ---------------------------------------------------------------
    // A. The text descriptor, deep enough to reach the style ranges.
    // ---------------------------------------------------------------
    PS_DIAG.section("A - Txt descriptor, depth 8");
    var full = PSTextAlign.AM.getLayerDescriptorById(layer.id);
    var textDesc = PSTextAlign.AM.getTextDescriptor(full);
    if (!textDesc) {
        PS_DIAG.log("  no Txt object on this layer; stopping.");
        PS_DIAG.close();
        return;
    }
    var lines = PSTextAlign.AM.dumpDescriptor(textDesc, "Txt",
                  { maxString: 60, maxDepth: 8 });
    for (var li = 0; li < lines.length; li++) { PS_DIAG.log("    " + lines[li]); }

    // ---------------------------------------------------------------
    // B. What a descriptor-based justification read would cost.
    // ---------------------------------------------------------------
    PS_DIAG.section("B - justification read paths");
    timeIt("DOM textItem.justification (expected to throw)", function () {
        try { var v = layer.textItem.justification; } catch (e) { throw e; }
    }, 5);

    timeIt("descriptor: Txt.paragraphStyleRange[0].paragraphStyle", function () {
        var d = PSTextAlign.AM.getLayerDescriptorById(layer.id);
        var t = PSTextAlign.AM.getTextDescriptor(d);
        var list = t.getList(PSTextAlign.AM.charID("paragraphStyleRange"));
        var item = list.getObjectValue(0);
        var style = item.getObjectValue(PSTextAlign.AM.charID("paragraphStyle"));
        var just = style.getEnumerationValue(PSTextAlign.AM.charID("justification"));
        var name = PSTextAlign.AM.keyName(just);
    }, 10);

    // ---------------------------------------------------------------
    // C. Write benchmarks, all on a throwaway duplicate of the layer.
    // ---------------------------------------------------------------
    PS_DIAG.section("C - write benchmarks on a duplicate layer");
    var dup = null;
    try {
        dup = layer.duplicate();
        PS_DIAG.log("  duplicate created: \"" + dup.name + "\" (id " + dup.id + ")");
    } catch (eD) {
        PS_DIAG.log("  !!! duplicate failed: " + eD);
    }

    if (dup) {
        var baseShift = null;
        try { baseShift = dup.textItem.baselineShift; } catch (eB) {}
        PS_DIAG.log("  duplicate baselineShift = " + baseShift);

        var v = (baseShift && typeof baseShift.as === "function")
              ? baseShift.as("pt") : (Number(baseShift) || 0);

        timeIt("write baselineShift, same value", function () {
            dup.textItem.baselineShift = UnitValue(v, "pt");
        }, 10);

        timeIt("write baselineShift, different value (+2 pt)", function () {
            dup.textItem.baselineShift = UnitValue(v + 2, "pt");
            dup.textItem.baselineShift = UnitValue(v, "pt");
        }, 8);

        PS_DIAG.log("  -- two consecutive writes vs one --");
        timeIt("one write (same value)", function () {
            dup.textItem.baselineShift = UnitValue(v, "pt");
        }, 5);
        timeIt("two writes in a row (same value)", function () {
            dup.textItem.baselineShift = UnitValue(v, "pt");
            dup.textItem.baselineShift = UnitValue(v, "pt");
        }, 5);

        PS_DIAG.log("  -- does a write after a read cost the same? --");
        timeIt("read + write", function () {
            var cur = dup.textItem.baselineShift;
            dup.textItem.baselineShift = UnitValue(v, "pt");
        }, 5);

        PS_DIAG.log("  -- DOM justification write (constant, not a getter) --");
        timeIt("write justification = LEFT", function () {
            dup.textItem.justification = Justification.LEFT;
        }, 5);

        PS_DIAG.log("  -- a bounding-box read right after a write --");
        timeIt("write + boundsNoEffects", function () {
            dup.textItem.baselineShift = UnitValue(v, "pt");
            var bb = dup.boundsNoEffects;
        }, 5);

        try {
            dup.remove();
            PS_DIAG.log("  duplicate removed");
        } catch (eR) {
            PS_DIAG.log("  !!! removing the duplicate failed: " + eR);
        }
    }

    // ---------------------------------------------------------------
    // D. Document sanity after all of that.
    // ---------------------------------------------------------------
    PS_DIAG.section("D - document check");
    PS_DIAG.log("  documents: " + app.documents.length);
    PS_DIAG.log("  layers in active document: " + app.activeDocument.layers.length);
    PS_DIAG.log("  original layer still present: " +
                (PSTextAlign.AM.getLayerDescriptorById(layer.id) ? "yes" : "no"));
    var shiftNow = "unreadable";
    try { shiftNow = layer.textItem.baselineShift; } catch (eSn) { shiftNow = "threw"; }
    PS_DIAG.log("  original baselineShift: " + shiftNow);

    PS_DIAG.close();
} catch (e) {
    try { PS_DIAG.log("!!! fatal: " + e); PS_DIAG.close(); }
    catch (e2) { alert("probe 28 failed: " + e); }
}

})();
