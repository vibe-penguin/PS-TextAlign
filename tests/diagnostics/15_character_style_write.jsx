// PS-TextAlign — tests / diagnostics / 15_character_style_write.jsx
//
// MUTATES the active document, then restores via history state.
// Select exactly one paragraph text layer before running.
//
// 14 settled it with a read-only before/after pair around a manual change:
//
//   panel 0 pt  : bounds [160, 293, 900, 754], shift "0",  paragraph keys 3
//   panel 10 pt : bounds [160, 283, 900, 744], shift "10", paragraph keys 3
//   history     : "Set Character Style"
//
// So the panel writes a character-only style change. It moves the text up by
// exactly the shift and leaves both the layout and the paragraph style alone.
// textItem.baselineShift (probe 12) stores the same value but materialises the
// paragraph style and re-wraps, so the DOM property is not that path.
//
// 11's C2 write was the closest scripted equivalent — the whole 'Txt ' object
// without 'paragraphStyleRange', with the character style carrying the shift —
// and Photoshop accepted it while storing nothing. The likely reason is the
// range addressing: the descriptor reads 'from'/'to' back as strings ("0",
// "227"), and writing those strings back probably fails to match the range, so
// the style change has nothing to apply to.
//
// This probe sweeps that hypothesis:
//
//   W1  integer from/to, full character style, key "T   " class "TxLr"
//   W2  integer from/to, full character style, key "T   " class "Txt "
//   W3  integer from/to, minimal textStyle (only baselineShift)
//   W4  integer from/to, range end 226 instead of 227 (off-by-one)
//   W5  string from/to, full style (control: the 11 C2 write)
//   W6  W1 repeated twice (idempotency of an absolute write)
//
// Success is one verdict, read from four numbers: the shift reads back the
// written value, the paragraph style is still 3 keys, the glyph bounds move by
// exactly the shift and nothing else, and the first line's horizontal extents
// are untouched.

#include "../../src/core/ActionManager.jsxinc"
#include "_diag.jsxinc"

(function () {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("15-character-style-write");

    var AM = PSTextAlign.AM;
    var layer = doc.activeLayer;

    var T_KEY = AM.charID("T   ");
    var TXLR  = AM.charID("TxLr");
    var TXTCLS = AM.charID("Txt ");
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
    var FROM   = AM.stringID("from");
    var TO     = AM.stringID("to");

    var SHIFT_PT = 10;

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
                    " frame=" + f.width + "x" + f.height);
        return b;
    }

    function paragraphKeyCount() {
        try {
            return readTxt().getList(PRANGE).getObjectValue(0).getObjectValue(PSTYLE).count;
        } catch (e) { return -1; }
    }

    function readShift() {
        try {
            var st = readTxt().getList(RANGE).getObjectValue(0).getObjectValue(STYLE);
            return val(st, SHIFT);
        } catch (e) { return "<error " + e + ">"; }
    }

    function rangeEnd(txt) {
        try {
            var item = txt.getList(RANGE).getObjectValue(0);
            var s = String(item.getInteger(TO));
            return parseInt(s, 10);
        } catch (e1) {
            try {
                return parseInt(String(txt.getList(RANGE).getObjectValue(0).getString(TO)), 10);
            } catch (e2) { return -1; }
        }
    }

    // Build a 'Txt ' object that carries only character-level changes:
    // paragraph style ranges are removed, so Photoshop has nothing to
    // materialise and the layout is left alone (probe 10, G3).
    //
    //   rangeMode : "int" | "string" | "intMinusOne"
    //   styleMode : "full" | "minimal"
    function buildPayload(rangeMode, styleMode) {
        var txt = readTxt();
        if (!txt) { return null; }
        if (txt.hasKey(PRANGE)) { txt.erase(PRANGE); }

        var oldList = txt.getList(RANGE);
        var newList = new ActionList();
        for (var i = 0; i < oldList.count; i++) {
            var item = oldList.getObjectValue(i);
            var from = toInt(item, FROM);
            var to = toInt(item, TO);
            if (rangeMode === "intMinusOne") { to = to - 1; }

            var newItem = new ActionDescriptor();
            if (item.hasKey(STYLE) && styleMode === "minimal") {
                var minimal = new ActionDescriptor();
                minimal.putString(SHIFT, String(SHIFT_PT));
                newItem.putObject(STYLE, item.getObjectType(STYLE), minimal);
            } else if (item.hasKey(STYLE)) {
                var st = item.getObjectValue(STYLE);
                st.putString(SHIFT, String(SHIFT_PT));
                newItem.putObject(STYLE, item.getObjectType(STYLE), st);
            }

            if (rangeMode === "string") {
                newItem.putString(FROM, String(from));
                newItem.putString(TO, String(to));
            } else {
                newItem.putInteger(FROM, from);
                newItem.putInteger(TO, to);
            }
            newList.putObject(oldList.getObjectType(i), newItem);
        }
        txt.putList(RANGE, newList);
        return txt;
    }

    function toInt(obj, key) {
        try { return obj.getInteger(key); } catch (e1) { /* next */ }
        try { return parseInt(String(obj.getString(key)), 10); } catch (e2) { return 0; }
    }

    function write(kind, cls, payload) {
        if (doc.activeLayer.id !== layer.id) { doc.activeLayer = layer; }
        var ref = new ActionReference();
        ref.putEnumerated(LYR, ORDN, TRGT);
        var d = new ActionDescriptor();
        d.putReference(NULLR, ref);
        d.putObject(kind, cls, payload);
        executeAction(SETD, d, DialogModes.NO);
    }

    function trial(label, rangeMode, styleMode, kind, cls) {
        PS_DIAG.section(label);
        PS_DIAG.withUndoGuard(label, function () {
            var before = measure("  before:");
            var payload = buildPayload(rangeMode, styleMode);
            if (!payload) { PS_DIAG.log("  no descriptor; skipped"); return; }
            PS_DIAG.log("  textStyleRange count: " + payload.getList(RANGE).count +
                        "  first range: " + rangeDescription(payload, 0));

            var err = null;
            try { write(kind, cls, payload); } catch (e) { err = e; }
            if (err) { PS_DIAG.log("  write REJECTED: " + err); return; }

            var after = measure("  after :");
            PS_DIAG.log("  shift read back : " + readShift());
            PS_DIAG.log("  paragraph keys  : " + paragraphKeyCount() + "  (3 = layout-safe)");
            PS_DIAG.log("  vertical move   : " + (after[1] - before[1]).toFixed(3) + " px  (expect -" + SHIFT_PT + ")");
            PS_DIAG.log("  horizontal move : dLeft=" + (after[0] - before[0]).toFixed(3) +
                        " dRight=" + (after[2] - before[2]).toFixed(3) + "  (expect 0)");
        });
    }

    function rangeDescription(payload, index) {
        try {
            var item = payload.getList(RANGE).getObjectValue(index);
            return "from=" + val(item, FROM) + " to=" + val(item, TO);
        } catch (e) { return "<error>"; }
    }

    try {
        if (!PS_DIAG.isTextLayer(layer)) {
            PS_DIAG.log("active layer is not a text layer; select one and re-run.");
            PS_DIAG.close();
            return;
        }
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        var original = measure("original:");
        PS_DIAG.log("original shift: " + readShift() + "  paragraph keys: " + paragraphKeyCount());
        PS_DIAG.log("range end as read: " + rangeEnd(readTxt()));

        trial("W1: integer ranges, full style, T   /TxLr", "int", "full", T_KEY, TXLR);
        trial("W2: integer ranges, full style, T   /Txt ", "int", "full", T_KEY, TXTCLS);
        trial("W3: integer ranges, minimal style (shift only)", "int", "minimal", T_KEY, TXLR);
        trial("W4: integer ranges minus one, full style", "intMinusOne", "full", T_KEY, TXLR);
        trial("W5: string ranges, full style (11 C2 control)", "string", "full", T_KEY, TXLR);

        PS_DIAG.section("W6: W1 twice in a row");
        PS_DIAG.withUndoGuard("W6", function () {
            measure("  before first :");
            var p1 = buildPayload("int", "full");
            try { write(T_KEY, TXLR, p1); } catch (e) { PS_DIAG.log("  first REJECTED: " + e); return; }
            var b1 = measure("  after first  :");
            var p2 = buildPayload("int", "full");
            try { write(T_KEY, TXLR, p2); } catch (e2) { PS_DIAG.log("  second REJECTED: " + e2); return; }
            var b2 = measure("  after second :");
            PS_DIAG.log("  first == second: " + (Math.abs(b1[1] - b2[1]) < 0.01 && Math.abs(b1[3] - b2[3]) < 0.01));
            PS_DIAG.log("  shift after second: " + readShift());
        });

        PS_DIAG.section("Verdict data");
        PS_DIAG.log("original: " + PS_DIAG.formatBounds(original));
        PS_DIAG.log("A stage that shows shift 10, paragraph keys 3 and vertical move -10");
        PS_DIAG.log("   is the write path the panel uses; the core can be built on it.");
        PS_DIAG.log("If every stage stores nothing, the panel's action is not reachable");
        PS_DIAG.log("   through setd with a layer reference, and the DOM property is the");
        PS_DIAG.log("   only scripted route — with the re-wrap as a documented cost.");
    } catch (e) {
        PS_DIAG.log("!!! unhandled error: " + e + (e.line ? " (line " + e.line + ")" : ""));
    } finally {
        PS_DIAG.close();
    }
})();
