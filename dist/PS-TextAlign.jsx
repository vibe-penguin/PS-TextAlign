// PS-TextAlign — dist / PS-TextAlign.jsx
//
// Dialog UI + core library. Visual design follows PS-TextAlign-Prototype.html.
//
// Live refresh (Prompt2.md §3):
//   * Every click = one suspendHistory + one alignment batch + one forced
//     repaint (app.refresh). Probes 22/23 test whether the host honours it.
//   * A non-modal palette was tried first; it does not survive script end in
//     this host (probe 23 log), so the UI runs as a modal dialog and stays
//     open until the user closes it.
//   * All alignment work is delegated to PSTextAlign core. Nothing here
//     computes positions.

#include "../src/core/ActionManager.jsxinc"
#include "../src/core/Geometry.jsxinc"
#include "../src/core/Style.jsxinc"
#include "../src/core/Align.jsxinc"
#include "../src/PSTextAlign.jsxinc"

// suspendHistory evaluates its second argument in this engine's global scope,
// so the worker must be a global function and its inputs a global object.
var PS_TA_JOB = {
    doc: null, layers: null, horizontal: null, vertical: null, results: null
};

function PS_TA_Run() {
    PS_TA_JOB.results = PSTextAlign.alignBatch(
        PS_TA_JOB.doc,
        PS_TA_JOB.layers,
        PS_TA_JOB.horizontal,
        PS_TA_JOB.vertical
    );
}

(function () {

// ── Palette (matches prototype CSS variables, RGBA 0–1) ─────────────────────
var C = {
    btn:       [0.180, 0.180, 0.180, 1], // #2e2e2e
    btnHover:  [0.227, 0.227, 0.227, 1], // #3a3a3a
    border:    [0.282, 0.282, 0.282, 1], // #484848
    borderHov: [0.467, 0.467, 0.467, 1], // #777
    active:    [0.208, 0.345, 0.494, 1], // #35587e
    activeBdr: [0.333, 0.467, 0.612, 1], // #55779c
    glyph:     [0.941, 0.941, 0.941, 1], // #f0f0f0
    frameStk:  [0.565, 0.565, 0.565, 1], // #909090
    blue:      [0.475, 0.655, 0.878, 1], // #79a7e0
    muted:     [0.765, 0.765, 0.765, 1], // #c3c3c3
    text:      [0.906, 0.906, 0.906, 1], // #e7e7e7
    previewBg: [0.189, 0.189, 0.189, 1], // #303030
    previewBox:[0.141, 0.141, 0.141, 1], // #242424
    guide:     [0.333, 0.333, 0.333, 1], // #555
    white:     [1.000, 1.000, 1.000, 1],
    line:      [0.251, 0.251, 0.251, 1]  // #404040
};

var H_VALS   = ["left", "center", "right"];
var V_VALS   = ["top",  "center", "bottom"];
var H_LABELS = ["Left", "Center", "Right"];
var V_LABELS = ["Top",  "Center", "Bottom"];

// h: 0=left 1=center 2=right    v: 0=top 1=center 2=bottom
var state = { h: 1, v: 1 };

var hBtns = [], vBtns = [], cBtns = [];
var statusEl = null, msgEl = null, dlg = null;
var DEFAULT_MSG = "Apply to selected paragraph text layers";

// ── Drawing helpers ─────────────────────────────────────────────────────────
function brush(g, c) { return g.newBrush(g.BrushType.SOLID_COLOR, c); }
function pen(g, c, w) { return g.newPen(g.PenType.SOLID_COLOR, c, w || 1); }

function rect(g, fillC, strokeC, strokeW, x, y, w, h) {
    g.newPath();
    g.rectPath(x, y, w, h);
    if (fillC)   { g.fillPath(brush(g, fillC)); }
    if (strokeC) { g.strokePath(pen(g, strokeC, strokeW || 1)); }
}

function line(g, p, x1, y1, x2, y2) {
    g.newPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.strokePath(p);
}

// ── Icon geometry (taken verbatim from the prototype SVG viewBoxes) ─────────
// Horizontal: viewBox 24x24, three lines, no frame.
function drawHIcon(g, h, cx, cy, size) {
    var s = size / 24;
    var x0 = cx - size / 2, y0 = cy - size / 2;
    var p = pen(g, C.glyph, Math.max(1.4, 2 * s));
    var widths = [15, 11, 13];
    var ys = [7, 12, 17];
    for (var i = 0; i < 3; i++) {
        var w = widths[i] * s;
        var x = (h === 0) ? x0 + 4 * s :
                (h === 1) ? x0 + 12 * s - w / 2 :
                            x0 + 20 * s - w;
        var y = y0 + ys[i] * s;
        line(g, p, x, y, x + w, y);
    }
}

// Vertical: viewBox 24x24, frame + three lines shifted as a block.
function drawVIcon(g, v, cx, cy, size) {
    var s = size / 24;
    var x0 = cx - size / 2, y0 = cy - size / 2;
    rect(g, null, C.frameStk, Math.max(1, 1.2 * s),
        x0 + 3 * s, y0 + 2 * s, 18 * s, 20 * s);
    var p = pen(g, C.glyph, Math.max(1, 1.2 * s));
    for (var i = 0; i < 3; i++) {
        var y = y0 + (5 + v * 5 + i * 2.3) * s;
        line(g, p, x0 + 6 * s, y, x0 + 18 * s, y);
    }
}

// Combined: viewBox 76x60, frame + three lines positioned by h and v.
function drawCIcon(g, h, v, cx, cy, size) {
    var s = size / 76;
    var hgt = 60 * s;
    var x0 = cx - size / 2, y0 = cy - hgt / 2;
    rect(g, null, C.frameStk, Math.max(1, 1.7 * s),
        x0 + 4 * s, y0 + 4 * s, 68 * s, 52 * s);
    var p = pen(g, C.glyph, Math.max(1.3, 3.2 * s));
    var widths = [28, 20, 25];
    for (var i = 0; i < 3; i++) {
        var w = widths[i] * s;
        var x = (h === 0) ? x0 + 10 * s :
                (h === 1) ? x0 + 38 * s - w / 2 :
                            x0 + 66 * s - w;
        var y = y0 + (11 + v * 15 + i * 5.8) * s;
        line(g, p, x, y, x + w, y);
    }
}

// ── Custom-drawn icon button ────────────────────────────────────────────────
// Containers in this host's ScriptUI have no notify(); buttons do. Fall back
// to hide/show for groups so a redraw never throws.
function redraw(el) {
    if (!el) { return; }
    try { el.notify("onDraw"); return; } catch (e) { /* no notify on containers */ }
    try { el.hide(); el.show(); } catch (e2) { /* leave as drawn */ }
}

function makeIconBtn(parent, type, hi, vi, w, h, tip, onClickFn) {
    var btn = parent.add("button", [0, 0, w, h], "");
    btn.helpTip = tip;
    btn._active = false;
    btn._hover  = false;
    btn._type = type;
    btn._hi = hi;
    btn._vi = vi;

    btn.onDraw = function () {
        var g = this.graphics;
        var W = this.size[0], Hh = this.size[1];
        var bg  = this._active ? C.active    : (this._hover ? C.btnHover : C.btn);
        var bdr = this._active ? C.activeBdr : (this._hover ? C.borderHov : C.border);
        rect(g, bg, bdr, 1, 0.5, 0.5, W - 1, Hh - 1);

        if (this._type === "h") {
            drawHIcon(g, this._hi, W / 2, Hh / 2, 24);
        } else if (this._type === "v") {
            drawVIcon(g, this._vi, W / 2, Hh / 2, 24);
        } else {
            drawCIcon(g, this._hi, this._vi, W / 2, Hh / 2, Math.min(W, Hh) * 0.95);
        }
    };

    // No mouseover/mouseout repaint. In this host, repainting a button under
    // the pointer re-fires the hover events, which loops forever: the cursor
    // blinks and every click feels one second late. Hover styling is dropped;
    // the active state is still drawn on click.
    btn.onClick = onClickFn;
    return btn;
}

// Sync the active highlight across H row, V row and the nine-grid.
// Only buttons whose state actually flips are repainted: a full 15-button
// repaint after every click is what made the highlight lag by a second.
function syncActive() {
    var i, b, want;
    for (i = 0; i < hBtns.length; i++) {
        b = hBtns[i];
        want = (b._hi === state.h);
        if (b._active !== want) { b._active = want; redraw(b); }
    }
    for (i = 0; i < vBtns.length; i++) {
        b = vBtns[i];
        want = (b._vi === state.v);
        if (b._active !== want) { b._active = want; redraw(b); }
    }
    for (i = 0; i < cBtns.length; i++) {
        b = cBtns[i];
        want = (b._hi === state.h && b._vi === state.v);
        if (b._active !== want) { b._active = want; redraw(b); }
    }
    var txt = V_LABELS[state.v] + " / " + H_LABELS[state.h];
    if (statusEl && statusEl.text !== txt) { statusEl.text = txt; }
}

// ── Document interaction ────────────────────────────────────────────────────
function getTargetLayers() {
    var doc;
    try { doc = app.activeDocument; } catch (e) { return null; }
    var layers = [];
    try {
        var sel = doc.activeLayer;
        if (sel && sel.kind === LayerKind.TEXT &&
            sel.textItem.kind === TextType.PARAGRAPHTEXT) {
            layers.push(sel);
        }
    } catch (e2) { /* no usable layer */ }
    return { doc: doc, layers: layers };
}

// Force the document canvas to repaint after an Action Manager write.
//
// app.refresh() is the obvious way and it is what probe 22 validated, but
// probe 24 measured it at 956 ms on the first call, climbing to 9 614 ms by
// the 27th call in the same modal session. That growth is the lag, and the
// multi-second block behind it is what makes the pointer flicker.
//
// Probe 26 stage 3 found a far cheaper trigger: make Photoshop change the
// active layer and immediately put it back. That repaints the document in
// ~200 ms and stays flat across many clicks. Layer selection is not an
// undoable step, so the history is unaffected. app.refresh() remains as the
// fallback for a document where no second layer exists.
function repaintCanvas(doc, keepLayer) {
    try {
        var other = null;
        var list = doc.layers;
        for (var i = 0; i < list.length; i++) {
            if (list[i] !== keepLayer) { other = list[i]; break; }
        }
        if (other) {
            doc.activeLayer = other;
            doc.activeLayer = keepLayer;
            return;
        }
    } catch (eSel) { /* fall through to the full refresh */ }
    try { app.refresh(); } catch (e) { /* older hosts */ }
}

// Keep the status line short; long engine sentences are shortened here rather
// than shown in a modal alert on every click.
function shortMessage(text) {
    if (!text) { return ""; }
    if (text.indexOf("Line breaks changed") === 0) {
        return "Note: line breaks changed once (style materialised).";
    }
    if (text.indexOf("Text block is taller") === 0) {
        return "Note: text is taller than the frame.";
    }
    if (text.length > 78) { return text.substring(0, 75) + "..."; }
    return text;
}

function setMessage(text) {
    if (msgEl) { msgEl.text = text || DEFAULT_MSG; }
}

function applyAlign(horizontal, vertical) {
    var t = getTargetLayers();
    if (!t) {
        setMessage("Error: open a document first.");
        return false;
    }
    if (!t.layers.length) {
        setMessage("Error: select a paragraph text layer first.");
        return false;
    }
    PS_TA_JOB.doc        = t.doc;
    PS_TA_JOB.layers     = t.layers;
    PS_TA_JOB.horizontal = horizontal;
    PS_TA_JOB.vertical   = vertical;
    PS_TA_JOB.results    = null;

    // ASCII only: ExtendScript reads this file in the system codepage, so a
    // multi-byte separator would turn into a box in the history panel.
    var label = "PS-TextAlign" +
                (horizontal ? " - " + horizontal : "") +
                (vertical   ? " - " + vertical   : "");
    try {
        t.doc.suspendHistory(label, "PS_TA_Run()");
    } catch (e) {
        setMessage("Error: " + shortMessage(String(e)));
        return false;
    }
    var results = PS_TA_JOB.results || [];
    var warnings = [], errors = [], anyChanged = false;
    for (var i = 0; i < results.length; i++) {
        var r = results[i];
        if (r.changed) { anyChanged = true; }
        if (!r.success && r.error) { errors.push("Layer " + r.layerId + ": " + r.error); }
        for (var w = 0; w < r.warnings.length; w++) {
            var wt = r.warnings[w], dup = false;
            for (var k = 0; k < warnings.length; k++) {
                if (warnings[k] === wt) { dup = true; break; }
            }
            if (!dup) { warnings.push(wt); }
        }
    }
    // Only repaint the canvas when something actually moved; a no-op click
    // should not cost a repaint at all.
    if (anyChanged) { repaintCanvas(t.doc, t.layers[0]); }

    if (errors.length)        { setMessage("Error: " + shortMessage(errors[0])); }
    else if (warnings.length) { setMessage(shortMessage(warnings[0])); }
    else                      { setMessage(DEFAULT_MSG); }
    return !errors.length;
}

// Highlight first, then do the alignment work. ScriptUI does not paint between
// a click handler and the end of the script's turn, so changing the highlight
// is not enough on its own: the window has to be flushed before the alignment
// work starts, or the highlight only appears once the work has finished (that
// is the 1-2 s the user perceives). update() can pump pending events, so a
// click arriving during the flush re-enters this handler; `busy` drops it.
var busy = false;
function forcePaint() {
    if (!dlg) { return; }
    try { dlg.update(); } catch (e) {
        try { dlg.layout.layout(true); } catch (e2) { /* nothing else to try */ }
    }
}

function onHClick(hi) {
    if (busy) { return; }
    busy = true;
    state.h = hi;
    syncActive();
    forcePaint();
    applyAlign(H_VALS[hi], null);
    busy = false;
}
function onVClick(vi) {
    if (busy) { return; }
    busy = true;
    state.v = vi;
    syncActive();
    forcePaint();
    applyAlign(null, V_VALS[vi]);
    busy = false;
}
function onCClick(hi, vi) {
    if (busy) { return; }
    busy = true;
    state.h = hi; state.v = vi;
    syncActive();
    forcePaint();
    applyAlign(H_VALS[hi], V_VALS[vi]);
    busy = false;
}

// ── Layout ──────────────────────────────────────────────────────────────────
var COL_W = 170;

dlg = new Window("dialog", "PS-TextAlign");
dlg.orientation = "column";
dlg.alignChildren = ["fill", "top"];
dlg.margins = 15;
dlg.spacing = 0;

// The window background is left to the host theme. Overriding it with
// graphics.backgroundColor made the dialog repaint continuously in this
// host — the pointer kept flickering between arrow and busy.

// Header: icon + title + version
var header = dlg.add("group");
header.orientation = "row";
header.alignChildren = ["fill", "center"];
header.spacing = 8;
header.preferredSize = [-1, 30];

var brand = header.add("group");
brand.orientation = "row";
brand.alignChildren = ["left", "center"];
brand.spacing = 8;

var brandIcon = brand.add("group");
brandIcon.preferredSize = [17, 18];
brandIcon.onDraw = function () {
    var g = this.graphics, s = 18 / 20;
    var p = pen(g, C.text, 1.3);
    line(g, p, 3 * s, 3 * s, 17 * s, 3 * s);
    line(g, p, 3 * s, 3 * s, 3 * s, 6 * s);
    line(g, p, 17 * s, 3 * s, 17 * s, 6 * s);
    line(g, p, 10 * s, 3 * s, 10 * s, 17 * s);
    line(g, p, 7 * s, 17 * s, 13 * s, 17 * s);
};

var titleTxt = brand.add("statictext", undefined, "PS-TextAlign");
try { titleTxt.graphics.font = titleTxt.graphics.newFont("Arial", 13, ScriptUI.FontStyle.BOLD); }
catch (eF) {}


var headerLine = dlg.add("group");
headerLine.preferredSize = [-1, 1];
headerLine.onDraw = function () {
    var g = this.graphics;
    line(g, pen(g, C.line, 1), 0, 0.5, this.size[0], 0.5);
};

// Body: controls | preview
var body = dlg.add("group");
body.orientation = "row";
body.alignChildren = ["top", "top"];
body.spacing = 16;
body.margins = [0, 14, 0, 12];

// Left column — Horizontal, Vertical, Combined
var ctrlCol = body.add("group");
ctrlCol.orientation = "column";
ctrlCol.alignChildren = ["fill", "top"];
ctrlCol.spacing = 4;
ctrlCol.preferredSize = [COL_W, -1];

function addLabel(parent, text) {
    var t = parent.add("statictext", undefined, text);
    t.preferredSize = [-1, 16];
    return t;
}

addLabel(ctrlCol, "Horizontal");
var hRow = ctrlCol.add("group");
hRow.orientation = "row";
hRow.alignChildren = ["left", "top"];
hRow.spacing = 4;
var hi;
for (hi = 0; hi < 3; hi++) {
    (function (idx) {
        hBtns.push(makeIconBtn(hRow, "h", idx, 0, 54, 38,
            "Horizontal: " + H_LABELS[idx],
            function () { onHClick(idx); }));
    })(hi);
}

addLabel(ctrlCol, "Vertical");
var vRow = ctrlCol.add("group");
vRow.orientation = "row";
vRow.alignChildren = ["left", "top"];
vRow.spacing = 4;
var vi;
for (vi = 0; vi < 3; vi++) {
    (function (idx) {
        vBtns.push(makeIconBtn(vRow, "v", 0, idx, 54, 42,
            "Vertical: " + V_LABELS[idx],
            function () { onVClick(idx); }));
    })(vi);
}

addLabel(ctrlCol, "Combined Alignment");
var cGrid = ctrlCol.add("group");
cGrid.orientation = "row";
cGrid.alignChildren = ["left", "top"];
cGrid.spacing = 4;
var cCols = [];
for (var ci = 0; ci < 3; ci++) {
    var gcol = cGrid.add("group");
    gcol.orientation = "column";
    gcol.alignChildren = ["top", "top"];
    gcol.spacing = 4;
    cCols.push(gcol);
}
for (var rv = 0; rv < 3; rv++) {
    for (var rh = 0; rh < 3; rh++) {
        (function (hIdx, vIdx) {
            cBtns.push(makeIconBtn(cCols[hIdx], "c", hIdx, vIdx, 54, 45,
                V_LABELS[vIdx] + " / " + H_LABELS[hIdx],
                function () { onCClick(hIdx, vIdx); }));
        })(rh, rv);
    }
}

// Status: current alignment pair (replaces the prototype's preview column,
// which existed only until real-document live preview was verified).
var statusRow = ctrlCol.add("group");
statusRow.orientation = "row";
statusRow.alignment = ["fill", "top"];
statusRow.margins = [0, 6, 0, 0];

statusEl = statusRow.add("statictext", undefined,
    V_LABELS[state.v] + " / " + H_LABELS[state.h]);
statusEl.alignment = ["center", "top"];
statusEl.preferredSize = [-1, 18];
try { statusEl.graphics.font = statusEl.graphics.newFont("Arial", 11, ScriptUI.FontStyle.BOLD); }
catch (eS) {}

// Footer
var footerLine = dlg.add("group");
footerLine.preferredSize = [-1, 1];
footerLine.onDraw = function () {
    var g = this.graphics;
    line(g, pen(g, C.line, 1), 0, 0.5, this.size[0], 0.5);
};

var footer = dlg.add("group");
footer.orientation = "row";
footer.alignChildren = ["left", "center"];
footer.spacing = 6;
footer.margins = [0, 10, 0, 0];
footer.preferredSize = [-1, 24];

var footerIcon = footer.add("group");
footerIcon.preferredSize = [16, 16];
footerIcon.onDraw = function () {
    var g = this.graphics, p = pen(g, C.muted, 1.1);
    line(g, p, 2, 5, 8, 2);  line(g, p, 8, 2, 14, 5);
    line(g, p, 8, 2, 8, 8);
    line(g, p, 2, 5, 2, 9);  line(g, p, 14, 5, 14, 9);
    line(g, p, 2, 9, 8, 12); line(g, p, 14, 9, 8, 12);
};

// Message line: warnings and errors go here instead of a modal alert.
msgEl = footer.add("statictext", undefined, DEFAULT_MSG);
msgEl.preferredSize = [-1, 16];

// Buttons row
var buttonRow = dlg.add("group");
buttonRow.orientation = "row";
buttonRow.alignChildren = ["fill", "center"];
buttonRow.margins = [0, 8, 0, 0];
buttonRow.preferredSize = [-1, 28];

var closeBtn = buttonRow.add("button", undefined, "Close");
closeBtn.preferredSize = [-1, 26];
closeBtn.onClick = function () { dlg.close(); };

syncActive();

dlg.show();

})();
