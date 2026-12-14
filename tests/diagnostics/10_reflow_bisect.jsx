// PS-TextAlign — tests / diagnostics / 10_reflow_bisect.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// 09 tried to dodge the horizontal reflow (740 -> 768 px on every write) by
// writing a complete 31-key paragraph style. Photoshop rejected both writes
// with a generic "program error", so that test produced no verdict at all.
//
// Two things are worth separating before another attempt at route A:
//
//   (a) WHAT actually changes on a verbatim write. Every probe so far wrote the
//       whole 'Txt ' object back and watched the bounds move, but never showed
//       which field moved them. 04 tried and was defeated by a dumper that
//       swallowed enumeration errors. This probe dumps the 'Txt ' subtree before
//       and after and diffs it path by path.
//   (b) WHETHER the reflow survives dropping parts of the descriptor. The text
//       area ('textShape') is written back on every attempt; if PS re-derives
//       the frame from it instead of keeping the layer's own, that alone could
//       explain the wider line box. Erasing one top-level key at a time is the
//       cheapest way to find out, and unlike 07's sub-object writes a nearly
//       complete 'Txt ' object may still be accepted.
//
// Stages, each history-guarded and measured:
//   G1  verbatim write (control; expected to reflow) + deep before/after diff
//   G2  write without 'textShape'
//   G3  write without 'paragraphStyleRange'
//   G4  write without 'textStyleRange'
//   G5  write without 'textShape', baselineShift +10 pt
//   G6  write without 'textShape', twice in a row (is the result stable?)
//
// Read it like this: the first stage whose bounds equal the original bounds
// identifies the offending key. A stage that keeps the bounds AND stores the
// shift is the write path the core can use. If every stage reflows, the text
// engine re-composes on any descriptor write and route A is finished on this
// build — that conclusion then goes into docs/LIMITATIONS.md.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("10-reflow-bisect");

    var AM = PSTextAlign.AM;
    var layer = doc.activeLayer;

    var T_KEY = AM.charID("T   ");
    var TXLR  = AM.charID("TxLr");
    var LYR   = AM.charID("Lyr ");
    var ORDN  = AM.charID("Ordn");
    var TRGT  = AM.charID("Trgt");
    var NULLR = AM.charID("null");
    var SETD  = AM.charID("setd");

    var RANGE  = AM.stringID("textStyleRange");
    var PRANGE = AM.stringID("paragraphStyleRange");
    var STYLE  = AM.stringID("textStyle");
    var PSTYLE = AM.stringID("paragraphStyle");
    var SHIFT  = AM.stringID("baselineShift");

    var KEY_TEXTSHAPE = AM.stringID("textShape");
    var KEY_BOUNDS    = AM.stringID("bounds");
    var KEY_BBOX      = AM.stringID("boundingBox");

    var PROBE_SHIFT_PT = 10;

    function readTxt() {
        try { return AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id)); }
        catch (e) { PS_DIAG.log("readTxt failed: " + e); return null; }
    }

    function writeTxt(txt) {
        if (doc.activeLayer.id !== layer.id) { doc.activeLayer = layer; }
        var ref = new ActionReference();
        ref.putEnumerated(LYR, ORDN, TRGT);
        var d = new ActionDescriptor();
        d.putReference(NULLR, ref);
        d.putObject(T_KEY, TXLR, txt);
        executeAction(SETD, d, DialogModes.NO);
        return true;
    }

    // A fresh copy of the current 'Txt ' object with the given keys erased.
    // Always re-read first: a stale descriptor would mask the previous stage.
    function txtWithout(eraseList) {
        var txt = readTxt();
        if (!txt) { return null; }
        for (var i = 0; i < eraseList.length; i++) {
            var k = eraseList[i];
            if (k && txt.hasKey(k)) { txt.erase(k); }
        }
        return txt;
    }

    function measure(label) {
        var f = PS_DIAG.textFrame(layer);
        var b = PS_DIAG.layerBounds(layer, false);
        PS_DIAG.log(label + " bounds=" + PS_DIAG.formatBounds(b) +
                    " frame=" + f.width + "x" + f.height +
                    " anchor=[" + f.positionX + ", " + f.positionY + "]");
        return b;
    }

    function readShift(txt) {
        try {
            var st = txt.getList(RANGE).getObjectValue(0).getObjectValue(STYLE);
            return val(st, SHIFT);
        } catch (e) { return "<error " + e + ">"; }
    }

    function val(obj, key) {
        if (!obj || !obj.hasKey(key)) { return "<absent>"; }
        try { return "s\"" + obj.getString(key) + "\""; } catch (e1) { /* next */ }
        try { return "u" + obj.getUnitDoubleValue(key); } catch (e2) { /* next */ }
        try { return "d" + obj.getDouble(key); } catch (e3) { /* next */ }
        try { return "i" + obj.getInteger(key); } catch (e4) { /* next */ }
        try { return "e:" + AM.keyName(obj.getEnumerationValue(key)); } catch (e5) { return "<unreadable>"; }
    }

    function setShift(txt, deltaPt) {
        var list = txt.getList(RANGE);
        var out = new ActionList();
        var n = 0;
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
                n++;
            }
            out.putObject(list.getObjectType(i), item);
        }
        txt.putList(RANGE, out);
        return n;
    }

    // Top-level key inventory of the 'Txt ' object, as "name" strings.
    function txtKeyNames(txt) {
        var names = [];
        if (!txt) { return names; }
        for (var i = 0; i < txt.count; i++) {
            try { names.push(AM.keyName(txt.getKey(i))) } catch (e) { /* skip */ }
        }
        return names;
    }

    // One trial: rewrite the layer with a modified descriptor and report what
    // happened to the geometry. Returns the measured bounds.
    function trial(label, eraseList, shiftPt) {
        var result = null;
        PS_DIAG.section(label);
        PS_DIAG.withUndoGuard(label, function () {
            measure("  before:");
            var txt = txtWithout(eraseList);
            if (!txt) { PS_DIAG.log("  no descriptor; skipped"); return; }
            var removed = [];
            for (var i = 0; i < eraseList.length; i++) {
                removed.push(AM.keyName(eraseList[i]));
            }
            PS_DIAG.log("  erased from write: " + (removed.length ? removed.join(", ") : "<nothing>") +
                        "   (remaining top-level keys: " + txt.count + ")");
            PS_DIAG.log("  remaining: " + txtKeyNames(txt).join(", "));
            if (shiftPt !== null) {
                var n = setShift(txt, shiftPt);
                PS_DIAG.log("  runs given shift " + shiftPt + ": " + n);
            }
            var err = null;
            try { writeTxt(txt); } catch (e) { err = e; }
            if (err) {
                PS_DIAG.log("  write REJECTED: " + err);
                return;
            }
            PS_DIAG.log("  write accepted");
            result = measure("  after :");
            PS_DIAG.log("  baselineShift: " + readShift(readTxt()));
        });
        return result;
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

        var original = measure("original:");
        PS_DIAG.log("original baselineShift: " + readShift(readTxt()));
        PS_DIAG.log("'Txt ' top-level keys: " + txtKeyNames(readTxt()).join(", "));

        // ==============================================================
        PS_DIAG.section("G1: verbatim write + deep before/after diff");
        var g1Bounds = null;
        PS_DIAG.withUndoGuard("G1", function () {
            measure("  before:");
            var beforeLines = AM.dumpDescriptor(readTxt(), "txt");
            PS_DIAG.log("  dump lines before: " + beforeLines.length);

            var err = null;
            try { writeTxt(readTxt()); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  write REJECTED: " + err); return; }
            PS_DIAG.log("  write accepted");
            g1Bounds = measure("  after :");

            var afterLines = AM.dumpDescriptor(readTxt(), "txt");
            PS_DIAG.log("  dump lines after: " + afterLines.length);
            PS_DIAG.log("  --- 'Txt ' subtree diff ---");
            PS_DIAG.reportDiff(PS_DIAG.diff(beforeLines, afterLines), { limit: 300 });
        });

        // ==============================================================
        var g2Bounds = trial("G2: write without textShape", [KEY_TEXTSHAPE], null);
        var g3Bounds = trial("G3: write without paragraphStyleRange", [PRANGE], null);
        var g4Bounds = trial("G4: write without textStyleRange", [RANGE], null);
        var g5Bounds = trial("G5: write without textShape, baselineShift +" + PROBE_SHIFT_PT + " pt",
                             [KEY_TEXTSHAPE], PROBE_SHIFT_PT);

        // ==============================================================
        PS_DIAG.section("G6: write without textShape twice in a row");
        PS_DIAG.withUndoGuard("G6 first", function () {
            measure("  before first :");
            try { writeTxt(txtWithout([KEY_TEXTSHAPE])); } catch (e) { PS_DIAG.log("  first REJECTED: " + e); return; }
            var b1 = measure("  after first  :");
            try { writeTxt(txtWithout([KEY_TEXTSHAPE])); } catch (e) { PS_DIAG.log("  second REJECTED: " + e); return; }
            var b2 = measure("  after second :");
            PS_DIAG.log("  first == second: " + sameBounds(b1, b2) +
                        (sameBounds(b1, b2) ? "" : "  (an accumulating offset would show here)"));
        });

        // ==============================================================
        PS_DIAG.section("Verdict data");
        PS_DIAG.log("original            : " + PS_DIAG.formatBounds(original));
        PS_DIAG.log("G1 verbatim         : " + PS_DIAG.formatBounds(g1Bounds) +
                    "   stable=" + sameBounds(original, g1Bounds));
        PS_DIAG.log("G2 no textShape     : " + PS_DIAG.formatBounds(g2Bounds) +
                    "   stable=" + sameBounds(original, g2Bounds));
        PS_DIAG.log("G3 no paragraphStyle: " + PS_DIAG.formatBounds(g3Bounds) +
                    "   stable=" + sameBounds(original, g3Bounds));
        PS_DIAG.log("G4 no textStyle     : " + PS_DIAG.formatBounds(g4Bounds) +
                    "   stable=" + sameBounds(original, g4Bounds));
        PS_DIAG.log("G5 no textShape+shift: " + PS_DIAG.formatBounds(g5Bounds) +
                    "   stable=" + sameBounds(original, g5Bounds));
        PS_DIAG.section("How to read this");
        PS_DIAG.log("A stage marked stable=true did not move the text: that key is not");
        PS_DIAG.log("   required for the write, and the reflow came from elsewhere.");
        PS_DIAG.log("Every stage stable=false => the engine re-composes on any 'Txt '");
        PS_DIAG.log("   write and route A is finished on this build.");
        PS_DIAG.log("G5 accepted with shift read back 10 and stable=true => route A");
        PS_DIAG.log("   works: implement it on top of that write path.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
