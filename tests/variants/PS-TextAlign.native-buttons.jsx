// PS-TextAlign — tests / variants / PS-TextAlign.native-buttons.jsx
//
// EXPERIMENTAL BUILD — not a release. Purpose: find out whether the pointer
// flicker in the main UI comes from custom-drawn buttons (onDraw over a native
// button) or from something else in the window.
//
// Differences from dist/PS-TextAlign.jsx:
//   * every alignment button is a plain native ScriptUI button, no onDraw;
//   * icons are replaced by short text labels (arrows in the nine-grid);
//   * selection is shown in the status line only, because a native button has
//     no custom "active" appearance;
//   * live refresh behaviour is identical: one suspendHistory per click,
//     app.refresh() only when a layer actually changed.

#include "../../dist/PSTextAlign.core.jsxinc"

var PS_TA_N_JOB = {
    doc: null, layers: null, horizontal: null, vertical: null, results: null
};
function PS_TA_N_Run() {
    PS_TA_N_JOB.results = PSTextAlign.alignBatch(
        PS_TA_N_JOB.doc, PS_TA_N_JOB.layers,
        PS_TA_N_JOB.horizontal, PS_TA_N_JOB.vertical
    );
}

(function () {

var H_VALS   = ["left", "center", "right"];
var V_VALS   = ["top",  "center", "bottom"];
var H_LABELS = ["Left", "Center", "Right"];
var V_LABELS = ["Top",  "Center", "Bottom"];
// ASCII labels on purpose: multi-byte arrow characters are read in the system
// codepage by ExtendScript and would render as boxes in this test build.
var GRID_LABELS = ["TL", "TC", "TR",
                   "ML", "MC", "MR",
                   "BL", "BC", "BR"];

var state = { h: 1, v: 1 };
var statusEl = null, msgEl = null, dlg = null;
var DEFAULT_MSG = "Apply to selected paragraph text layers";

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

function repaintCanvas() {
    try { app.refresh(); } catch (e) { /* older hosts */ }
}

function applyAlign(horizontal, vertical) {
    var t = getTargetLayers();
    if (!t) { setMessage("Error: open a document first."); return false; }
    if (!t.layers.length) {
        setMessage("Error: select a paragraph text layer first.");
        return false;
    }
    PS_TA_N_JOB.doc        = t.doc;
    PS_TA_N_JOB.layers     = t.layers;
    PS_TA_N_JOB.horizontal = horizontal;
    PS_TA_N_JOB.vertical   = vertical;
    PS_TA_N_JOB.results    = null;

    var label = "PS-TextAlign" +
                (horizontal ? " - " + horizontal : "") +
                (vertical   ? " - " + vertical   : "");
    try {
        t.doc.suspendHistory(label, "PS_TA_N_Run()");
    } catch (e) {
        setMessage("Error: " + shortMessage(String(e)));
        return false;
    }

    var results = PS_TA_N_JOB.results || [];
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
    if (anyChanged) { repaintCanvas(); }

    if (errors.length)        { setMessage("Error: " + shortMessage(errors[0])); }
    else if (warnings.length) { setMessage(shortMessage(warnings[0])); }
    else                      { setMessage(DEFAULT_MSG); }
    return !errors.length;
}

function refreshStatus() {
    if (statusEl) {
        statusEl.text = V_LABELS[state.v] + " / " + H_LABELS[state.h];
    }
}

// ScriptUI does not paint between a click handler and the end of the script's
// turn, so a highlight changed inside the handler stays invisible until the
// alignment work finishes. Flushing the window first is what makes the click
// feel immediate. update() may pump pending events, so a click arriving during
// the flush re-enters this handler; `busy` drops it.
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
    state.h = hi; refreshStatus(); forcePaint();
    applyAlign(H_VALS[hi], null);
    busy = false;
}
function onVClick(vi) {
    if (busy) { return; }
    busy = true;
    state.v = vi; refreshStatus(); forcePaint();
    applyAlign(null, V_VALS[vi]);
    busy = false;
}
function onCClick(hi, vi) {
    if (busy) { return; }
    busy = true;
    state.h = hi; state.v = vi; refreshStatus(); forcePaint();
    applyAlign(H_VALS[hi], V_VALS[vi]);
    busy = false;
}

function nativeBtn(parent, label, w, h, tip, onClickFn) {
    var b = parent.add("button", [0, 0, w, h], label);
    if (tip) { b.helpTip = tip; }
    b.onClick = onClickFn;
    return b;
}

dlg = new Window("dialog", "PS-TextAlign");
dlg.orientation = "column";
dlg.alignChildren = ["fill", "top"];
dlg.margins = 14;
dlg.spacing = 4;

var title = dlg.add("statictext", undefined, "PS-TextAlign");
try { title.graphics.font = title.graphics.newFont("Arial", 13, ScriptUI.FontStyle.BOLD); }
catch (eF) {}
title.preferredSize = [-1, 24];

dlg.add("statictext", undefined, "Horizontal");
var hRow = dlg.add("group");
hRow.orientation = "row";
hRow.alignChildren = ["left", "top"];
hRow.spacing = 4;
for (var hi = 0; hi < 3; hi++) {
    (function (idx) {
        nativeBtn(hRow, ["L", "C", "R"][idx], 54, 26,
            "Horizontal: " + H_LABELS[idx],
            function () { onHClick(idx); });
    })(hi);
}

dlg.add("statictext", undefined, "Vertical");
var vRow = dlg.add("group");
vRow.orientation = "row";
vRow.alignChildren = ["left", "top"];
vRow.spacing = 4;
for (var vi = 0; vi < 3; vi++) {
    (function (idx) {
        nativeBtn(vRow, ["T", "M", "B"][idx], 54, 26,
            "Vertical: " + V_LABELS[idx],
            function () { onVClick(idx); });
    })(vi);
}

dlg.add("statictext", undefined, "Combined Alignment");
var grid = dlg.add("group");
grid.orientation = "row";
grid.alignChildren = ["left", "top"];
grid.spacing = 4;
var cols = [];
for (var ci = 0; ci < 3; ci++) {
    var col = grid.add("group");
    col.orientation = "column";
    col.alignChildren = ["top", "top"];
    col.spacing = 4;
    cols.push(col);
}
for (var rv = 0; rv < 3; rv++) {
    for (var rh = 0; rh < 3; rh++) {
        (function (hIdx, vIdx, arrowIdx) {
            nativeBtn(cols[hIdx], GRID_LABELS[arrowIdx], 54, 30,
                V_LABELS[vIdx] + " / " + H_LABELS[hIdx],
                function () { onCClick(hIdx, vIdx); });
        })(rh, rv, rv * 3 + rh);
    }
}

statusEl = dlg.add("statictext", undefined,
    V_LABELS[state.v] + " / " + H_LABELS[state.h]);
statusEl.alignment = ["center", "top"];
statusEl.preferredSize = [-1, 18];

msgEl = dlg.add("statictext", undefined, DEFAULT_MSG);
msgEl.preferredSize = [-1, 16];

var closeBtn = dlg.add("button", [0, 0, 100, 26], "Close");
closeBtn.alignment = ["fill", "top"];
closeBtn.onClick = function () { dlg.close(); };

dlg.show();

})();
