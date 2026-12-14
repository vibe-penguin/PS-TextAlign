// PS-TextAlign — tests / diagnostics / 18_native_justification_check.jsx
//
// READ ONLY. This script changes nothing in the document.
// Select exactly one paragraph text layer before running.
//
// The outcome the tool relies on (probe 17): the first style write on a layer
// re-wraps the text once, 740 -> 768 px on the reference layer, and never
// again; every later write leaves the layout alone.
//
// One question is still open about that re-wrap: is it a side effect of the
// scripting write, or ordinary Photoshop behaviour? If the Paragraph panel also
// re-wraps when the alignment changes, the re-wrap is a property of the text
// engine and the tool merely triggers it. If the panel does NOT re-wrap, then a
// non-wrapping native path exists and this build is hiding something from the
// scripting API that is worth another search.
//
// How to run it:
//   1. Run this script on a layer whose paragraph style has been materialised
//      (31 keys). The paragraph-key count below tells you which state you are
//      in; if it says 3, do any alignment once first and run this again.
//   2. Change the paragraph alignment in the Paragraph panel (e.g. Left to
//      Center), then run the script again.
//   3. Compare: horizontal extents, paragraph key count, history state name.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("18-native-justification-check");

    var AM = PSTextAlign.AM;
    var layer = doc.activeLayer;

    var PRANGE = AM.stringID("paragraphStyleRange");
    var PSTYLE = AM.stringID("paragraphStyle");

    function paragraphKeys() {
        try {
            var ps = AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id))
                       .getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE);
            var names = [];
            for (var i = 0; i < ps.count; i++) { names.push(AM.keyName(ps.getKey(i))); }
            return { count: ps.count, names: names };
        } catch (e) { return { count: -1, names: [] }; }
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }

        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");

        var f = PS_DIAG.textFrame(layer);
        var b = PS_DIAG.layerBounds(layer, false);
        PS_DIAG.log("frame: " + f.width + "x" + f.height +
                    "  anchor=[" + f.positionX + ", " + f.positionY + "]");
        PS_DIAG.log("glyph bounds: " + PS_DIAG.formatBounds(b));

        var keys = paragraphKeys();
        PS_DIAG.log("paragraph style key count: " + keys.count +
                    (keys.count === 3 ? "  (sparse: untouched)" : "  (materialised)"));
        PS_DIAG.log("paragraph style keys: " + keys.names.join(", "));

        var align = "<unreadable>";
        try {
            var ps = AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id))
                       .getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE);
            var alignKey = AM.stringID("align");
            if (ps.hasKey(alignKey)) { align = AM.keyName(ps.getEnumerationValue(alignKey)); }
        } catch (e1) { align = "<unreadable>"; }
        PS_DIAG.log("paragraph align: " + align);

        var just = "<unreadable>";
        try { just = String(layer.textItem.justification); } catch (e2) { just = "<error>"; }
        PS_DIAG.log("textItem.justification: " + just);

        var stateName = "<unavailable>";
        try { stateName = String(doc.activeHistoryState.name); } catch (e3) { stateName = "<unavailable>"; }
        PS_DIAG.log("history state: " + stateName);

        PS_DIAG.section("What to compare");
        PS_DIAG.log("Run before and after changing the paragraph alignment in the");
        PS_DIAG.log("Paragraph panel. If the horizontal extents change, the panel re-wraps");
        PS_DIAG.log("too and the one-time re-wrap is ordinary Photoshop behaviour. If they");
        PS_DIAG.log("do not, a non-wrapping native path exists that the scripting API");
        PS_DIAG.log("does not expose.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();