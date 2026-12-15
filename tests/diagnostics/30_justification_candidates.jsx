// PS-TextAlign — tests / diagnostics / 30_justification_candidates.jsx
//
// Probe 29 ruled out the obvious place: paragraphStyleRange[0].paragraphStyle
// in PS 25.5 carries only styleSheetHasParent, directionType, burasagari and
// the two composer flags - no justification, because the paragraph style
// inherits from a parent style sheet.
//
// This probe sweeps the remaining ways to read the current justification, and
// proves each answer against a known value: the layer is set to RIGHT first,
// so any candidate that reports "right" works and anything else does not.
//
// Why it matters: textItem.justification throws on read in this host, so
// Style.readJustification always returns null, so alignHorizontal can never
// detect "already this value" and always pays a ~130 ms justification write
// (probe 28). Any cheap and correct read here removes that.

#include "../../dist/PSTextAlign.core.jsxinc"
#include "_diag.jsxinc"

var PAR_RANGE = null;

function safeKeyDump(desc, label) {
    var out = [];
    var n = 0;
    try { n = desc.count; } catch (e) { return label + ": <unreadable>"; }
    for (var i = 0; i < n; i++) {
        var key = null, type = "?";
        try { key = desc.getKey(i); } catch (e2) { continue; }
        try { type = String(desc.getType(key)); } catch (e3) { type = "?"; }
        out.push(PSTextAlign.AM.keyName(key) + "(type " + type + ")");
    }
    return label + ": " + out.join(", ");
}

// Returns the justification string a candidate produced, or an error marker.
function tryCandidate(label, fn) {
    var t0 = new Date().getTime();
    var value = null, error = null;
    try {
        value = fn();
    } catch (e) {
        error = String(e);
    }
    var dt = new Date().getTime() - t0;
    if (error) {
        PS_DIAG.log("  " + label + ": THREW after " + dt + " ms: " +
                    error.substring(0, 90));
    } else {
        PS_DIAG.log("  " + label + ": \"" + value + "\"  (" + dt + " ms)");
    }
    return error ? null : value;
}

(function () {

try {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("30-justification-candidates");

    var layer = doc.activeLayer;
    if (!PS_DIAG.isTextLayer(layer)) {
        PS_DIAG.log("active layer is not a text layer; select one and re-run.");
        PS_DIAG.close();
        return;
    }
    PAR_RANGE = stringIDToTypeID("paragraphStyleRange");
    PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
    PS_DIAG.log("");

    // Establish a known value so every candidate can be checked against it.
    PS_DIAG.section("setup - set justification to RIGHT");
    try {
        layer.textItem.justification = Justification.RIGHT;
        PS_DIAG.log("  write accepted");
    } catch (eS) {
        PS_DIAG.log("  !!! write threw: " + eS);
    }

    // ---------------------------------------------------------------
    PS_DIAG.section("candidate 1 - DOM getter (known to throw)");
    tryCandidate("textItem.justification", function () {
        return String(layer.textItem.justification);
    });

    // ---------------------------------------------------------------
    PS_DIAG.section("candidate 2 - property-scoped executeActionGet");
    tryCandidate("property charID(\"Jstf\")", function () {
        var ref = new ActionReference();
        ref.putProperty(charID("Prpr"), charID("Jstf"));
        ref.putIdentifier(charID("Lyr "), layer.id);
        var d = executeActionGet(ref);
        var ks = [], n = d.count, i;
        for (i = 0; i < n; i++) { ks.push(PSTextAlign.AM.keyName(d.getKey(i))); }
        throw new Error("returned keys: " + ks.join(","));
    });
    tryCandidate("property stringIDToTypeID(\"justification\")", function () {
        var ref = new ActionReference();
        ref.putProperty(charID("Prpr"), stringIDToTypeID("justification"));
        ref.putIdentifier(charID("Lyr "), layer.id);
        var d = executeActionGet(ref);
        var ks = [], n = d.count, i;
        for (i = 0; i < n; i++) {
            var k = d.getKey(i);
            if (PSTextAlign.AM.keyName(k) === "justification") {
                return String(d.getEnumerationValue(k));
            }
            ks.push(PSTextAlign.AM.keyName(k));
        }
        throw new Error("returned keys: " + ks.join(","));
    });

    // ---------------------------------------------------------------
    PS_DIAG.section("candidate 3 - textStyleRange character style keys");
    try {
        var desc = PSTextAlign.AM.getLayerDescriptorById(layer.id);
        var text = PSTextAlign.AM.getTextDescriptor(desc);
        var list = text.getList(stringIDToTypeID("textStyleRange"));
        PS_DIAG.log("  textStyleRange count: " + list.count);
        for (var r = 0; r < list.count; r++) {
            var item = list.getObjectValue(r);
            PS_DIAG.log("  " + safeKeyDump(item, "range " + r));
            var style = item.getObjectValue(stringIDToTypeID("textStyle"));
            PS_DIAG.log("  " + safeKeyDump(style, "  textStyle " + r));
        }
    } catch (e3) {
        PS_DIAG.log("  textStyleRange read threw: " + e3);
    }

    // ---------------------------------------------------------------
    PS_DIAG.section("candidate 4 - every key on the Txt object worth a look");
    try {
        var desc2 = PSTextAlign.AM.getLayerDescriptorById(layer.id);
        var text2 = PSTextAlign.AM.getTextDescriptor(desc2);
        var n2 = text2.count;
        for (var k2 = 0; k2 < n2; k2++) {
            var key2 = text2.getKey(k2);
            var name2 = PSTextAlign.AM.keyName(key2);
            if (name2.indexOf("ustif") !== -1 || name2.indexOf("Jstf") !== -1) {
                PS_DIAG.log("  found key \"" + name2 + "\"");
            }
        }
        PS_DIAG.log("  Txt keys present: " + safeKeyDump(text2, "Txt").substring(5, 400));
    } catch (e4) {
        PS_DIAG.log("  Txt scan threw: " + e4);
    }

    // ---------------------------------------------------------------
    PS_DIAG.section("restore");
    try {
        layer.textItem.justification = Justification.LEFT;
        PS_DIAG.log("  justification restored to LEFT");
    } catch (eR) {
        PS_DIAG.log("  !!! restore threw: " + eR);
    }

    PS_DIAG.close();
} catch (e) {
    try { PS_DIAG.log("!!! fatal: " + e); PS_DIAG.close(); }
    catch (e2) { alert("probe 30 failed: " + e); }
}

})();
