// PS-TextAlign — tests / diagnostics / 11_shift_without_paragraph.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// 10 bisected the horizontal reflow (740 -> 768 px) to a single cause: writing
// the 'paragraphStyleRange' list. A write that omits it leaves the layout
// untouched to 0.01 px; a write that includes it re-composes the text, because
// Photoshop expands the stored 3-key paragraph delta into 31 keys and lays the
// text out again from those defaults. 'textShape' and 'textStyleRange' are
// innocent.
//
// Every earlier baseline-shift attempt carried 'paragraphStyleRange', so the
// shift was always discarded by the same re-composition. This probe writes the
// character style without it, which is the first fair test of route A.
//
//   C1  write without paragraphStyleRange, shift untouched
//       -> reconfirms 10's G3 on a fresh state.
//   C2  same write, absolute baselineShift +10 pt
//       -> does the value stick, and do the glyphs move down by 10 px
//          (1 pt = 1 px at 72 ppi)?
//   C3  same write, absolute baselineShift -10 pt
//       -> positive/negative symmetry.
//   C4  absolute +20 pt applied twice
//       -> an absolute write must be idempotent: equal bounds both times.
//   C5  DOM textItem.justification = CENTER / RIGHT / LEFT
//       -> the alternative horizontal route. If it works it never touches
//          'paragraphStyleRange' at all, so horizontal alignment would not
//          bring the reflow back.
//   C6  after C5, write without paragraphStyleRange again
//       -> does a character-style write undo the justification?
//
// Each stage reports a style fingerprint (runs, fonts, sizes, tracking,
// leading, per-run shift) and the paragraph style key count, so a destructive
// write cannot pass unnoticed.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("11-shift-without-paragraph");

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

    function readTxt() {
        try { return AM.getTextDescriptor(AM.getLayerDescriptorById(layer.id)); }
        catch (e) { PS_DIAG.log("readTxt failed: " + e); return null; }
    }

    // The only write path that survived 10: the whole 'Txt ' object minus
    // 'paragraphStyleRange'. Everything else (textKey, textShape, text style
    // ranges, kerning) goes back unchanged.
    function writeTxt(txt) {
        if (doc.activeLayer.id !== layer.id) { doc.activeLayer = layer; }
        var payload = readTxt();
        if (!payload) { throw new Error("no text descriptor"); }
        if (payload.hasKey(PRANGE)) { payload.erase(PRANGE); }
        // Carry over the caller's character style ranges when given.
        if (txt && txt.hasKey(RANGE)) {
            payload.putList(RANGE, txt.getList(RANGE));
        }
        var ref = new ActionReference();
        ref.putEnumerated(LYR, ORDN, TRGT);
        var d = new ActionDescriptor();
        d.putReference(NULLR, ref);
        d.putObject(T_KEY, TXLR, payload);
        executeAction(SETD, d, DialogModes.NO);
    }

    function outOfExtended() {
        try { doc.activeLayer = layer; } catch (e) { /* ignore */ }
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

    // Set the shift of every run to an absolute value in points.
    function setShiftTo(txt, pt) {
        var list = txt.getList(RANGE);
        var out = new ActionList();
        var n = 0;
        for (var i = 0; i < list.count; i++) {
            var item = list.getObjectValue(i);
            if (item.hasKey(STYLE)) {
                var st = item.getObjectValue(STYLE);
                st.putString(SHIFT, String(pt));
                item.putObject(STYLE, item.getObjectType(STYLE), st);
                n++;
            }
            out.putObject(list.getObjectType(i), item);
        }
        txt.putList(RANGE, out);
        return n;
    }

    function shiftOf(txt) {
        try {
            var st = txt.getList(RANGE).getObjectValue(0).getObjectValue(STYLE);
            return val(st, SHIFT);
        } catch (e) { return "<error " + e + ">"; }
    }

    function paragraphKeyCount(txt) {
        try {
            var ps = txt.getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE);
            return ps.count;
        } catch (e) { return -1; }
    }

    function fingerprint(txt, label) {
        var out = [];
        if (!txt) { out.push(label + ": <no descriptor>"); return out; }
        try {
            var rl = txt.getList(RANGE);
            out.push(label + " runs=" + rl.count + " paragraphKeys=" + paragraphKeyCount(txt));
            for (var i = 0; i < rl.count && i < 12; i++) {
                var item = rl.getObjectValue(i);
                var st = item.getObjectValue(STYLE);
                out.push("  run" + i + " from=" + val(item, AM.stringID("from")) +
                         " to=" + val(item, AM.stringID("to")) +
                         " size=" + val(st, AM.stringID("size")) +
                         " font=" + val(st, AM.stringID("fontName")) +
                         " track=" + val(st, AM.stringID("tracking")) +
                         " shift=" + val(st, SHIFT) +
                         " autoLeading=" + val(st, AM.stringID("autoLeading")) +
                         " hScale=" + val(st, AM.stringID("horizontalScale")));
            }
        } catch (e1) {
            out.push(label + " fingerprint: <error " + e1 + ">");
        }
        return out;
    }

    // How far the glyph box sits off-centre inside the frame, in px. Zero for a
    // properly centred block; used to prove that a later write did not undo the
    // justification, without relying on a getter that throws on this build.
    function leftRightAsymmetry(bounds) {
        if (!bounds) { return 999999; }
        var f = PS_DIAG.textFrame(layer);
        if (!f || f.positionX === null || f.width === null) { return 999999; }
        var leftGap = bounds[0] - f.positionX;
        var rightGap = (f.positionX + f.width) - bounds[2];
        return Math.abs(leftGap - rightGap);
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

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");

        var original = measure("original:");
        PS_DIAG.log("original shift: " + shiftOf(readTxt()) +
                    "  paragraph keys: " + paragraphKeyCount(readTxt()));
        PS_DIAG.lines(fingerprint(readTxt(), "original"));

        // ==============================================================
        PS_DIAG.section("C1: write without paragraphStyleRange, shift untouched");
        PS_DIAG.withUndoGuard("C1", function () {
            measure("  before:");
            var err = null;
            try { writeTxt(null); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  write REJECTED: " + err); return; }
            var b = measure("  after :");
            PS_DIAG.log("  stable=" + sameBounds(original, b) + "  " + describeDelta(original, b));
            PS_DIAG.log("  shift: " + shiftOf(readTxt()) +
                        "  paragraph keys: " + paragraphKeyCount(readTxt()));
            PS_DIAG.lines(fingerprint(readTxt(), "  after"));
        });

        // ==============================================================
        PS_DIAG.section("C2: write without paragraphStyleRange, absolute shift +10 pt");
        PS_DIAG.withUndoGuard("C2", function () {
            var before = measure("  before:");
            var txt = readTxt();
            PS_DIAG.log("  runs given shift +10: " + setShiftTo(txt, 10));
            var err = null;
            try { writeTxt(txt); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  write REJECTED: " + err); return; }
            var after = measure("  after :");
            PS_DIAG.log("  shift read back: " + shiftOf(readTxt()));
            PS_DIAG.log("  movement: " + describeDelta(before, after) +
                        "  (expect dTop=dBottom=+10 at 72 ppi if the shift is applied)");
            PS_DIAG.lines(fingerprint(readTxt(), "  after"));
        });

        // ==============================================================
        PS_DIAG.section("C3: same write, absolute shift -10 pt");
        PS_DIAG.withUndoGuard("C3", function () {
            var before = measure("  before:");
            var txt = readTxt();
            setShiftTo(txt, -10);
            var err = null;
            try { writeTxt(txt); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  write REJECTED: " + err); return; }
            var after = measure("  after :");
            PS_DIAG.log("  shift read back: " + shiftOf(readTxt()));
            PS_DIAG.log("  movement: " + describeDelta(before, after) +
                        "  (expect dTop=dBottom=-10)");
        });

        // ==============================================================
        PS_DIAG.section("C4: absolute +20 pt applied twice");
        PS_DIAG.withUndoGuard("C4", function () {
            measure("  before first :");
            var txt = readTxt();
            setShiftTo(txt, 20);
            var err = null;
            try { writeTxt(txt); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  first REJECTED: " + err); return; }
            var b1 = measure("  after first  :");

            var txt2 = readTxt();
            setShiftTo(txt2, 20);
            err = null;
            try { writeTxt(txt2); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  second REJECTED: " + err); return; }
            var b2 = measure("  after second :");

            PS_DIAG.log("  first == second: " + sameBounds(b1, b2) +
                        "  " + describeDelta(b1, b2));
            PS_DIAG.log("  shift after second: " + shiftOf(readTxt()));
        });

        // ==============================================================
        PS_DIAG.section("C5: DOM textItem.justification as the horizontal route");
        var justifications = [
            ["CENTER", Justification.CENTER],
            ["RIGHT",  Justification.RIGHT],
            ["LEFT",   Justification.LEFT]
        ];
        for (var ji = 0; ji < justifications.length; ji++) {
            var jName = justifications[ji][0];
            var jValue = justifications[ji][1];
            PS_DIAG.withUndoGuard("C5 " + jName, (function (name, value) {
                return function () {
                    var before = measure("  " + name + " before:");
                    var err = null;
                    try { layer.textItem.justification = value; } catch (e) { err = e; }
                    if (err) { PS_DIAG.log("  setter REJECTED: " + err); return; }
                    var after = measure("  " + name + " after :");
                    PS_DIAG.log("  movement: " + describeDelta(before, after));
                    var readBack = "<error>";
                    try { readBack = String(layer.textItem.justification); } catch (e2) { readBack = "<error " + e2 + ">"; }
                    PS_DIAG.log("  textItem.justification reads back: " + readBack);
                    PS_DIAG.log("  paragraph keys: " + paragraphKeyCount(readTxt()));
                };
            })(jName, jValue));
        }

        // ==============================================================
        PS_DIAG.section("C6: justification CENTER, then a character-style write");
        PS_DIAG.withUndoGuard("C6", function () {
            var err = null;
            try { layer.textItem.justification = Justification.CENTER; } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  justification rejected: " + err); return; }
            var centered = measure("  after centering:");
            var txt = readTxt();
            setShiftTo(txt, 5);
            err = null;
            try { writeTxt(txt); } catch (e2) { err = e2; }
            if (err) { PS_DIAG.log("  write REJECTED: " + err); return; }
            var afterWrite = measure("  after shift write:");
            PS_DIAG.log("  centering survived the write: " +
                        (Math.abs(leftRightAsymmetry(afterWrite) -
                                  leftRightAsymmetry(centered)) < 1));
            PS_DIAG.log("  shift read back: " + shiftOf(readTxt()));
        });

        // ==============================================================
        PS_DIAG.section("Verdict data");
        PS_DIAG.log("original bounds: " + PS_DIAG.formatBounds(original));
        PS_DIAG.log("C2 read back 10 and dTop == dBottom == +10 => route A works.");
        PS_DIAG.log("C2 read back 0 => the character style write is still discarding it;");
        PS_DIAG.log("   route A is finished on this build.");
        PS_DIAG.log("C4 first == second => absolute writes are idempotent.");
        PS_DIAG.log("C5 setter accepted and bounds move => horizontal alignment is");
        PS_DIAG.log("   available without touching paragraphStyleRange.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
