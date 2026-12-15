// PS-TextAlign — tests / diagnostics / 29_justification_read.jsx
//
// Probe 27 found that textItem.justification throws on read in PS 25.5, so
// Style.readJustification always returns null and every horizontal click
// writes a style change that may be a no-op (a write costs 130-260 ms, probe
// 28). This probe verifies a descriptor-based replacement against real keys
// before anything in src/core/ is changed.
//
// It answers three questions:
//   A. what the paragraph style descriptor actually contains (key names, not
//      guesses), and whether the justification enum maps to the names the core
//      already uses ("left", "center", ...);
//   B. what reading it that way costs;
//   C. whether the descriptor reflects a write immediately, which is what
//      makes the "already set, skip the write" check safe.
//
// Probe 28's attempt at this failed because paragraphStyleRange is a string
// ID and charID() returns null for it; this version uses stringIDToTypeID.

#include "../../dist/PSTextAlign.core.jsxinc"
#include "_diag.jsxinc"

var PAR_RANGE = null;   // string ID "paragraphStyleRange"
var PAR_STYLE = null;   // string ID "paragraphStyle"

function readStyleRanges(textDesc) {
    var out = [];
    var list = textDesc.getList(PAR_RANGE);
    var n = list.count;
    for (var i = 0; i < n; i++) {
        var range = list.getObjectValue(i);
        var ks = [];
        var kc = range.count;
        for (var k = 0; k < kc; k++) {
            ks.push(PSTextAlign.AM.keyName(range.getKey(k)));
        }
        out.push({ index: i, keys: ks, raw: range });
    }
    return out;
}

function justificationOfRange(range) {
    var style = range.getObjectValue(PAR_STYLE);
    var keys = [];
    var kc = style.count;
    var k;
    for (k = 0; k < kc; k++) { keys.push(PSTextAlign.AM.keyName(style.getKey(k))); }
    // Look for the justification key by name rather than assuming an ID.
    for (k = 0; k < kc; k++) {
        var key = style.getKey(k);
        var name = PSTextAlign.AM.keyName(key);
        if (name === "justification" || name === "Jstf") {
            var val = style.getEnumerationValue(key);
            return { found: true, key: name, valueId: val,
                     valueName: PSTextAlign.AM.keyName(val), typeId: null,
                     allKeys: keys };
        }
    }
    return { found: false, allKeys: keys };
}

(function () {

try {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("29-justification-read");

    var layer = doc.activeLayer;
    if (!PS_DIAG.isTextLayer(layer)) {
        PS_DIAG.log("active layer is not a text layer; select one and re-run.");
        PS_DIAG.close();
        return;
    }

    PAR_RANGE = stringIDToTypeID("paragraphStyleRange");
    PAR_STYLE = stringIDToTypeID("paragraphStyle");
    PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
    PS_DIAG.log("paragraphStyleRange id: " + PAR_RANGE + "   paragraphStyle id: " + PAR_STYLE);
    PS_DIAG.log("");

    // ---------------------------------------------------------------
    PS_DIAG.section("A - paragraph style ranges");
    var desc = PSTextAlign.AM.getLayerDescriptorById(layer.id);
    var text = PSTextAlign.AM.getTextDescriptor(desc);
    var ranges = readStyleRanges(text);
    PS_DIAG.log("  range count: " + ranges.length);
    for (var i = 0; i < ranges.length; i++) {
        PS_DIAG.log("  range " + i + " keys: " + ranges[i].keys.join(", "));
        var j = justificationOfRange(ranges[i].raw);
        if (j.found) {
            PS_DIAG.log("    justification key=\"" + j.key + "\" id=" + j.valueId +
                        " name=\"" + j.valueName + "\"");
            PS_DIAG.log("    paragraphStyle keys: " + j.allKeys.join(", "));
        } else {
            PS_DIAG.log("    no justification key; paragraphStyle keys: " +
                        j.allKeys.join(", "));
        }
    }

    // ---------------------------------------------------------------
    PS_DIAG.section("B - cost of the descriptor read");
    var t0 = new Date().getTime();
    var n = 20, rounds = 0;
    for (var r = 0; r < n; r++) {
        var d2 = PSTextAlign.AM.getLayerDescriptorById(layer.id);
        var t2 = PSTextAlign.AM.getTextDescriptor(d2);
        var l2 = t2.getList(PAR_RANGE);
        var range2 = l2.getObjectValue(0);
        var style2 = range2.getObjectValue(PAR_STYLE);
        var sKeys = style2.count;
        for (var s = 0; s < sKeys; s++) {
            var sk = style2.getKey(s);
            if (PSTextAlign.AM.keyName(sk) === "justification") {
                var sv = style2.getEnumerationValue(sk);
                var sn = PSTextAlign.AM.keyName(sv);
                rounds++;
            }
        }
    }
    PS_DIAG.log("  descriptor justification read: " +
                (Math.round((new Date().getTime() - t0) / n * 10) / 10) +
                " ms avg over " + n + " reads (found " + rounds + " times)");

    // ---------------------------------------------------------------
    PS_DIAG.section("C - does the descriptor follow a write?");
    var before = null, after = null;
    try {
        var d3 = PSTextAlign.AM.getLayerDescriptorById(layer.id);
        var t3 = PSTextAlign.AM.getTextDescriptor(d3);
        before = justificationOfRange(readStyleRanges(t3)[0].raw);

        layer.textItem.justification = Justification.RIGHT;

        var d4 = PSTextAlign.AM.getLayerDescriptorById(layer.id);
        var t4 = PSTextAlign.AM.getTextDescriptor(d4);
        after = justificationOfRange(readStyleRanges(t4)[0].raw);
    } catch (eC) {
        PS_DIAG.log("  write/read test threw: " + eC);
    }
    if (before && after) {
        PS_DIAG.log("  before write: " + before.valueName);
        PS_DIAG.log("  after  write: " + after.valueName);
        PS_DIAG.log("  descriptor followed the write: " +
                    (before.valueName !== after.valueName ? "YES" : "NO"));
    }

    PS_DIAG.log("  restoring justification to LEFT");
    try { layer.textItem.justification = Justification.LEFT; } catch (eR) {
        PS_DIAG.log("  !!! restore threw: " + eR);
    }

    PS_DIAG.close();
} catch (e) {
    try { PS_DIAG.log("!!! fatal: " + e); PS_DIAG.close(); }
    catch (e2) { alert("probe 29 failed: " + e); }
}

})();
