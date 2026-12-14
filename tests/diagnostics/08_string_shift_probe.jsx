// PS-TextAlign — tests / diagnostics / 08_string_shift_probe.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// 07 closed two doors (partial writes are rejected; firstBaselineMinimum
// refuses a string write) and opened one (frameBaselineAlignment is writable
// and moves the text by font-metric amounts). Every successful write so far
// also re-lays out the text horizontally.
//
// One hypothesis was never actually executed: style values are strings on this
// build, and the baseline-shift write has only ever been attempted with
// putUnitDouble. Probe 06 bailed out before reaching its shift test.
//
// This probe runs that test and answers three things in one pass:
//
//   S1  What does paragraphStyleRange actually contain? (Only three keys showed
//       up in the 05 dump, which is suspiciously sparse.)
//   S2  Null write control: does a verbatim write reflow, reproducibly?
//   S3  String baseline shift: does "10" store, and does the text move?
//
// Plus a full style/paragraph fingerprint before and after, so a destructive
// write cannot pass unnoticed.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("08-string-shift");

    var AM = PSTextAlign.AM;
    var layer = doc.activeLayer;

    var T_KEY = AM.charID("T   ");
    var TXLR  = AM.charID("TxLr");
    var LYR   = AM.charID("Lyr ");
    var ORDN  = AM.charID("Ordn");
    var TRGT  = AM.charID("Trgt");
    var NULLR = AM.charID("null");
    var SETD  = AM.charID("setd");

    var RANGE = AM.stringID("textStyleRange");
    var PRANGE = AM.stringID("paragraphStyleRange");
    var STYLE = AM.stringID("textStyle");
    var PSTYLE = AM.stringID("paragraphStyle");
    var SHIFT = AM.stringID("baselineShift");

    var PROBE_SHIFT_PT = 10;

    function readTxt() {
        try { return AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id)); }
        catch (e) { PS_DIAG.log("readTxt failed: " + e); return null; }
    }

    function writeTxt(txt) {
        var ref = new ActionReference();
        ref.putEnumerated(LYR, ORDN, TRGT);
        var d = new ActionDescriptor();
        d.putReference(NULLR, ref);
        d.putObject(T_KEY, TXLR, txt);
        executeAction(SETD, d, DialogModes.NO);
    }

    // Read a value without caring how it is stored.
    function val(obj, key) {
        if (!obj || !obj.hasKey(key)) { return "<absent>"; }
        try { return "s\"" + obj.getString(key) + "\""; } catch (e1) { /* next */ }
        try { return "u" + obj.getUnitDoubleValue(key); } catch (e2) { /* next */ }
        try { return "d" + obj.getDouble(key); } catch (e3) { /* next */ }
        try { return "i" + obj.getInteger(key); } catch (e4) { /* next */ }
        try { return "e:" + AM.keyName(obj.getEnumerationValue(key)); } catch (e5) { return "<unreadable>"; }
    }

    function dumpObjectKeys(obj, path) {
        if (!obj) { return; }
        var count = 0;
        try { count = obj.count; } catch (e) { count = 0; }
        for (var i = 0; i < count && i < 200; i++) {
            var k;
            try { k = obj.getKey(i); } catch (e2) { continue; }
            PS_DIAG.log("  " + path + "." + AM.keyName(k) + " = " + val(obj, k));
        }
    }

    // Fingerprint: everything a destructive write would disturb.
    function fingerprint(txt, label) {
        var out = [];
        if (!txt) { return label + ": <no descriptor>"; }
        try {
            var rl = txt.getList(RANGE);
            out.push(label + " runs=" + rl.count);
            for (var i = 0; i < rl.count; i++) {
                var item = rl.getObjectValue(i);
                var st = item.getObjectValue(STYLE);
                out.push("  run" + i + " from=" + val(item, AM.stringID("from")) +
                         " to=" + val(item, AM.stringID("to")) +
                         " size=" + val(st, AM.stringID("size")) +
                         " font=" + val(st, AM.stringID("fontName")) +
                         " track=" + val(st, AM.stringID("tracking")) +
                         " shift=" + val(st, SHIFT) +
                         " autoKern=" + val(st, AM.stringID("autoKern")) +
                         " autoLeading=" + val(st, AM.stringID("autoLeading")) +
                         " hScale=" + val(st, AM.stringID("horizontalScale")));
            }
        } catch (e1) {
            out.push(label + " runs: <error " + e1 + ">");
        }
        try {
            var pl = txt.getList(PRANGE);
            out.push(label + " paragraphs=" + pl.count);
            for (var j = 0; j < pl.count; j++) {
                var pitem = pl.getObjectValue(j);
                var ps = pitem.getObjectValue(PSTYLE);
                out.push("  para" + j + " keys=" + ps.count +
                         " from=" + val(pitem, AM.stringID("from")) +
                         " to=" + val(pitem, AM.stringID("to")));
            }
        } catch (e2) {
            out.push(label + " paragraphs: <error " + e2 + ">");
        }
        return out.join("\n");
    }

    function measure(label) {
        var f = PS_DIAG.textFrame(layer);
        var b = PS_DIAG.layerBounds(layer, false);
        PS_DIAG.log(label + " bounds=" + PS_DIAG.formatBounds(b) +
                    " frame=" + f.width + "x" + f.height +
                    " anchor=[" + f.positionX + ", " + f.positionY + "]");
        return b;
    }

    function applyStringShift(txt, deltaPt) {
        var list = txt.getList(RANGE);
        var newList = new ActionList();
        var count = 0;
        for (var i = 0; i < list.count; i++) {
            var item = list.getObjectValue(i);
            if (item.hasKey(STYLE)) {
                var st = item.getObjectValue(STYLE);
                var cur = 0;
                if (st.hasKey(SHIFT)) {
                    try { cur = parseFloat(st.getString(SHIFT)); } catch (e1) {
                        try { cur = st.getUnitDoubleValue(SHIFT); } catch (e2) { cur = 0; }
                    }
                }
                st.putString(SHIFT, String(cur + deltaPt));
                item.putObject(STYLE, item.getObjectType(STYLE), st);
                count++;
            }
            newList.putObject(list.getObjectType(i), item);
        }
        txt.putList(RANGE, newList);
        return count;
    }

    function readShift(txt) {
        try {
            var st = txt.getList(RANGE).getObjectValue(0).getObjectValue(STYLE);
            return val(st, SHIFT);
        } catch (e) { return "<error " + e + ">"; }
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");

        // ==============================================================
        PS_DIAG.section("S1: paragraphStyleRange contents");
        var t0 = readTxt();
        try {
            var pl = t0.getList(PRANGE);
            PS_DIAG.log("paragraph ranges: " + pl.count);
            for (var i = 0; i < pl.count; i++) {
                var pitem = pl.getObjectValue(i);
                PS_DIAG.log("paragraph " + i + " item keys:");
                dumpObjectKeys(pitem, "p" + i);
                if (pitem.hasKey(PSTYLE)) {
                    PS_DIAG.log("paragraph " + i + " style keys:");
                    dumpObjectKeys(pitem.getObjectValue(PSTYLE), "p" + i + ".style");
                }
            }
        } catch (e1) {
            PS_DIAG.log("paragraph dump failed: " + e1);
        }

        PS_DIAG.section("S1b: style fingerprint before");
        PS_DIAG.lines(fingerprint(t0, "before").split("\n"));

        // ==============================================================
        PS_DIAG.section("S2: null write control");
        PS_DIAG.withUndoGuard("null write", function () {
            measure("  before:");
            writeTxt(readTxt());
            measure("  after :");
            PS_DIAG.lines(fingerprint(readTxt(), "  after-null").split("\n"));
        });

        // ==============================================================
        PS_DIAG.section("S3: string baseline shift +" + PROBE_SHIFT_PT + " pt");
        PS_DIAG.withUndoGuard("string shift", function () {
            measure("  before:");
            var beforePrint = fingerprint(readTxt(), "  before");

            var txt = readTxt();
            var written = applyStringShift(txt, PROBE_SHIFT_PT);
            PS_DIAG.log("  runs rewritten: " + written);

            var err = null;
            try { writeTxt(txt); } catch (e) { err = e; }
            if (err) {
                PS_DIAG.log("  write failed: " + err);
                return;
            }

            var after = measure("  after :");
            var t2 = readTxt();
            PS_DIAG.log("  baselineShift read back: " + readShift(t2));

            PS_DIAG.section("  fingerprint comparison");
            var afterPrint = fingerprint(t2, "  after");
            if (beforePrint === afterPrint) {
                PS_DIAG.log("  fingerprint identical: no style drift detected");
            } else {
                PS_DIAG.log("  >>> FINGERPRINT DIFFERS:");
                PS_DIAG.log("  --- before ---");
                PS_DIAG.lines(beforePrint.split("\n"));
                PS_DIAG.log("  --- after ---");
                PS_DIAG.lines(afterPrint.split("\n"));
            }
        });

        PS_DIAG.section("S4: negative shift control");
        PS_DIAG.withUndoGuard("negative shift", function () {
            measure("  before:");
            var txt = readTxt();
            applyStringShift(txt, -PROBE_SHIFT_PT);
            try { writeTxt(txt); } catch (e) { PS_DIAG.log("  write failed: " + e); return; }
            measure("  after :");
            PS_DIAG.log("  baselineShift read back: " + readShift(readTxt()));
        });

        PS_DIAG.section("How to read this");
        PS_DIAG.log("If 'read back' shows 10 and bounds moved down ~10 px, the string write works.");
        PS_DIAG.log("Then the only remaining question is the horizontal reflow in S2/S3.");
        PS_DIAG.log("If 'read back' still shows 0, the engine discards the property on write,");
        PS_DIAG.log("and route A is finished on this build.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
