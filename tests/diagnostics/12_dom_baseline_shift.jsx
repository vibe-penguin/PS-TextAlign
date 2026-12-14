// PS-TextAlign — tests / diagnostics / 12_dom_baseline_shift.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// 11 closed the Action Manager route for vertical text movement: on the one
// write path that leaves the layout untouched (the 'Txt ' object without
// 'paragraphStyleRange'), baselineShift was written as "10" and "-10", read
// back "0" both times, and moved nothing. The value is not accepted at all —
// the reflow was never the reason it was lost.
//
// The same run found something better: DOM textItem.justification is writable
// on PS 25.5 and reads back correctly. The DOM setters therefore go through a
// path the Action Manager descriptor write does not, and TextItem has a
// baselineShift property of its own. This probe tests it.
//
//   D1  read textItem.baselineShift (does the property exist and read?)
//   D2  set +10 pt -> movement, read back through the DOM and through AM
//   D3  set -10 pt -> symmetry
//   D4  set 0 pt twice -> idempotent restore, equal bounds
//   D5  set +18 pt -> a value unrelated to the font size (guards against a
//       font-metric control masquerading as a shift, as frameBaselineAlignment
//       did in 07)
//   D6  style fingerprint after every stage: runs, size, font, tracking,
//       leading, horizontal scale and the paragraph key count. A vertical
//       alignment lever is only usable if it changes nothing else.
//
// Read it like this: D2 moving the glyph box down by exactly 10 px at 72 ppi,
// with the paragraph style still at 3 keys and the fingerprint unchanged, is
// the vertical lever the whole project depends on. Anything that reflows
// horizontally or materialises the paragraph style is disqualified.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("12-dom-baseline-shift");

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
                    " anchor=[" + f.positionX + ", " + f.positionY + "]");
        return b;
    }

    function paragraphKeyCount(txt) {
        try {
            return txt.getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE).count;
        } catch (e) { return -1; }
    }

    function amShift(txt) {
        try {
            var st = txt.getList(RANGE).getObjectValue(0).getObjectValue(STYLE);
            return val(st, SHIFT);
        } catch (e) { return "<error " + e + ">"; }
    }

    function domShift() {
        try {
            var v = layer.textItem.baselineShift;
            if (v && v.as) { return v.as("pt").toFixed(4) + " pt (" + v.as("px").toFixed(4) + " px)"; }
            return String(v);
        } catch (e) { return "<error " + e + ">"; }
    }

    function fingerprint(txt, label) {
        var out = [];
        if (!txt) { out.push(label + ": <no descriptor>"); return out; }
        try {
            var rl = txt.getList(RANGE);
            out.push(label + " runs=" + rl.count +
                     " paragraphKeys=" + paragraphKeyCount(txt) +
                     " domShift=" + domShift());
            for (var i = 0; i < rl.count && i < 12; i++) {
                var item = rl.getObjectValue(i);
                var st = item.getObjectValue(STYLE);
                out.push("  run" + i + " from=" + val(item, AM.stringID("from")) +
                         " to=" + val(item, AM.stringID("to")) +
                         " size=" + val(st, AM.stringID("size")) +
                         " font=" + val(st, AM.stringID("fontName")) +
                         " track=" + val(st, AM.stringID("tracking")) +
                         " shift=" + val(st, SHIFT) +
                         " leading=" + val(st, AM.stringID("leading")) +
                         " autoLeading=" + val(st, AM.stringID("autoLeading")) +
                         " hScale=" + val(st, AM.stringID("horizontalScale")));
            }
        } catch (e1) {
            out.push(label + " fingerprint: <error " + e1 + ">");
        }
        return out;
    }

    function sameBounds(a, b) {
        if (!a || !b) { return false; }
        for (var i = 0; i < 4; i++) {
            if (Math.abs(a[i] - b[i]) > 0.01) { return false; }
        }
        return true;
    }

    function describeDelta(before, after) {
        if (!before || !after) { return "<unavailable>"; }
        return "dLeft=" + (after[0] - before[0]).toFixed(3) +
               " dTop=" + (after[1] - before[1]).toFixed(3) +
               " dRight=" + (after[2] - before[2]).toFixed(3) +
               " dBottom=" + (after[3] - before[3]).toFixed(3);
    }

    function setDomShift(pt) {
        layer.textItem.baselineShift = UnitValue(pt, "pt");
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        PS_DIAG.log("resolution: " + doc.resolution + " ppi (1 pt = " +
                    (doc.resolution / 72).toFixed(4) + " px)");

        var original = measure("original:");
        PS_DIAG.log("DOM baselineShift: " + domShift());
        PS_DIAG.log("AM baselineShift: " + amShift(readTxt()));
        PS_DIAG.lines(fingerprint(readTxt(), "original"));
        var originalFingerprint = fingerprint(readTxt(), "original").join("\n");

        // ==============================================================
        PS_DIAG.section("D1: does textItem.baselineShift exist?");
        var exists = false;
        try {
            var probe = layer.textItem.baselineShift;
            exists = (typeof probe !== "undefined");
            PS_DIAG.log("property read: " + exists + "  value: " + String(probe));
        } catch (e) {
            PS_DIAG.log("property read FAILED: " + e);
        }
        if (!exists) {
            PS_DIAG.log("TextItem.baselineShift is not readable on this build; nothing to test.");
            PS_DIAG.close();
            return;
        }

        // ==============================================================
        PS_DIAG.section("D2: textItem.baselineShift = +10 pt");
        PS_DIAG.withUndoGuard("D2", function () {
            var before = measure("  before:");
            var err = null;
            try { setDomShift(10); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  setter REJECTED: " + err); return; }
            var after = measure("  after :");
            PS_DIAG.log("  movement: " + describeDelta(before, after) +
                        "  (expect dTop=dBottom=+" + (doc.resolution / 72 * 10).toFixed(3) + " px)");
            PS_DIAG.log("  DOM reads back: " + domShift());
            PS_DIAG.log("  AM reads back : " + amShift(readTxt()));
            PS_DIAG.lines(fingerprint(readTxt(), "  after"));
        });

        // ==============================================================
        PS_DIAG.section("D3: textItem.baselineShift = -10 pt");
        PS_DIAG.withUndoGuard("D3", function () {
            var before = measure("  before:");
            var err = null;
            try { setDomShift(-10); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  setter REJECTED: " + err); return; }
            var after = measure("  after :");
            PS_DIAG.log("  movement: " + describeDelta(before, after) +
                        "  (expect dTop=dBottom=-" + (doc.resolution / 72 * 10).toFixed(3) + " px)");
            PS_DIAG.log("  DOM reads back: " + domShift());
            PS_DIAG.log("  AM reads back : " + amShift(readTxt()));
        });

        // ==============================================================
        PS_DIAG.section("D4: return to 0 pt, twice");
        PS_DIAG.withUndoGuard("D4", function () {
            measure("  before reset :");
            var err = null;
            try { setDomShift(0); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  first setter REJECTED: " + err); return; }
            var b1 = measure("  after first  :");
            try { setDomShift(0); } catch (e2) { PS_DIAG.log("  second setter REJECTED: " + e2); return; }
            var b2 = measure("  after second :");
            PS_DIAG.log("  first == second: " + sameBounds(b1, b2) + "  " + describeDelta(b1, b2));
            PS_DIAG.log("  equals original: " + sameBounds(original, b2) + "  " + describeDelta(original, b2));
            PS_DIAG.log("  DOM reads back: " + domShift());
        });

        // ==============================================================
        PS_DIAG.section("D5: textItem.baselineShift = +18 pt (not a font metric)");
        PS_DIAG.withUndoGuard("D5", function () {
            var before = measure("  before:");
            var err = null;
            try { setDomShift(18); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  setter REJECTED: " + err); return; }
            var after = measure("  after :");
            PS_DIAG.log("  movement: " + describeDelta(before, after) +
                        "  (expect dTop=dBottom=+" + (doc.resolution / 72 * 18).toFixed(3) + " px)");
            PS_DIAG.log("  DOM reads back: " + domShift());
            var fp = fingerprint(readTxt(), "  after").join("\n");
            PS_DIAG.log("  fingerprint identical to original: " + (fp === originalFingerprint));
            if (fp !== originalFingerprint) {
                PS_DIAG.section("  fingerprint diff");
                PS_DIAG.log("  --- original ---");
                PS_DIAG.lines(originalFingerprint.split("\n"));
                PS_DIAG.log("  --- after +18 pt ---");
                PS_DIAG.lines(fp.split("\n"));
            }
        });

        // ==============================================================
        PS_DIAG.section("Verdict data");
        PS_DIAG.log("original bounds: " + PS_DIAG.formatBounds(original));
        PS_DIAG.log("D2 movement equal to +10 px with paragraph keys still 3 => the DOM");
        PS_DIAG.log("   property is the vertical lever; route A is alive.");
        PS_DIAG.log("D2 rejected, or the movement is some other number => record the number");
        PS_DIAG.log("   and treat the property as a font-metric control, not a shift.");
        PS_DIAG.log("D4 equals original => the shift is reversible, so alignment can be");
        PS_DIAG.log("   re-derived from scratch on every run.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
