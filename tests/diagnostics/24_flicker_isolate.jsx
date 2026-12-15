// PS-TextAlign — tests / diagnostics / 24_flicker_isolate.jsx
//
// Isolates the pointer flicker and the click latency reported for the UI.
// The shipped UI was already reduced to plain native buttons and the flicker
// stayed, so it is not caused by the custom onDraw painting. This probe walks
// four stages, each one a superset of the previous:
//
//   1. empty modal dialog          -> flicker here means the host / modal loop
//   2. + app.refresh()             -> flicker only here means app.refresh()
//   3. + suspendHistory + core     -> flicker only here means the alignment work
//   4. palette instead of a dialog -> can a non-modal window survive at all
//
// After every stage the probe asks whether the pointer flickered and logs the
// answer plus the wall-clock cost of the click.
//
// Run with a paragraph text layer selected, then check logs/.

#targetengine "PS_TA_Probe24"

#include "../../dist/PSTextAlign.core.jsxinc"
#include "_diag.jsxinc"

// suspendHistory evaluates its script in the global scope of this engine.
function probe24Run() {
    var doc = app.activeDocument;
    return PSTextAlign.alignVertical(doc, doc.activeLayer, "top");
}

(function () {

var answers = [];

function ask(question) {
    var yes = confirm(question + "\n\nOK = YES    Cancel = NO");
    PS_DIAG.log("    answer: " + (yes ? "YES" : "NO"));
    return yes;
}

function banner(text) {
    alert(text);
}

// ------------------------------------------------------------------
// Stage 1 — empty modal dialog, nothing else
// ------------------------------------------------------------------
function stage1_bareDialog() {
    PS_DIAG.section("stage 1 - empty modal dialog (no core, no refresh)");
    banner("STAGE 1\n\nA window will open. Move the pointer over it for a few\n" +
           "seconds and watch the cursor, then click Close.\n\n" +
           "The probe will then ask if the pointer flickered.");
    var w = new Window("dialog", "stage 1 - empty dialog");
    w.orientation = "column";
    w.alignChildren = ["fill", "top"];
    w.margins = 14;
    w.add("statictext", undefined, "Watch the pointer, then click Close.");
    var b = w.add("button", undefined, "Close");
    b.onClick = function () { w.close(); };
    w.show();
    PS_DIAG.log("  dialog closed");
    answers.push(["1 bare dialog", ask("STAGE 1: while the empty window was open, did the mouse pointer flicker?")]);
}

// ------------------------------------------------------------------
// Stage 2 — same dialog plus a button that forces a canvas repaint
// ------------------------------------------------------------------
function stage2_refresh() {
    PS_DIAG.section("stage 2 - modal dialog + app.refresh()");
    banner("STAGE 2\n\nSame empty window, plus a 'Refresh canvas' button.\n\n" +
           "1. First watch the pointer without clicking anything.\n" +
           "2. Then click 'Refresh canvas' three or four times.\n" +
           "3. Then click Close.");
    var w = new Window("dialog", "stage 2 - dialog + refresh");
    w.orientation = "column";
    w.alignChildren = ["fill", "top"];
    w.margins = 14;
    w.spacing = 6;
    w.add("statictext", undefined, "Watch the pointer, click Refresh a few times.");
    var r = w.add("button", undefined, "Refresh canvas");
    r.onClick = function () {
        var t0 = new Date().getTime();
        try { app.refresh(); } catch (e) { PS_DIAG.log("  app.refresh threw: " + e); }
        PS_DIAG.log("  app.refresh() took " + (new Date().getTime() - t0) + " ms");
    };
    var b = w.add("button", undefined, "Close");
    b.onClick = function () { w.close(); };
    w.show();
    PS_DIAG.log("  dialog closed");
    answers.push(["2 refresh idle", ask("STAGE 2: before you clicked anything, did the pointer flicker?")]);
    answers.push(["2 refresh click", ask("STAGE 2: after clicking 'Refresh canvas', did the pointer flicker or stall?")]);
}

// ------------------------------------------------------------------
// Stage 3 — the real click path: suspendHistory + core + app.refresh
// ------------------------------------------------------------------
function stage3_align() {
    PS_DIAG.section("stage 3 - modal dialog + suspendHistory + core + app.refresh");
    banner("STAGE 3\n\nThis is the real click path of the UI.\n\n" +
           "1. Watch the pointer without clicking.\n" +
           "2. Click 'Align Top' two or three times and watch how long\n" +
           "   the text takes to move.\n" +
           "3. Click Close.");
    var w = new Window("dialog", "stage 3 - full click path");
    w.orientation = "column";
    w.alignChildren = ["fill", "top"];
    w.margins = 14;
    w.spacing = 6;
    var info = w.add("statictext", undefined, "no clicks yet");
    var a = w.add("button", undefined, "Align Top");
    var n = 0;
    a.onClick = function () {
        n++;
        var t0 = new Date().getTime();
        var doc = app.activeDocument;
        try {
            doc.suspendHistory("probe24 align top", "probe24Run()");
        } catch (e) {
            PS_DIAG.log("  suspendHistory threw: " + e);
            info.text = "error: " + e;
            return;
        }
        var tAlign = new Date().getTime() - t0;
        var t1 = new Date().getTime();
        try { app.refresh(); } catch (e2) {}
        var tRefresh = new Date().getTime() - t1;
        PS_DIAG.log("  click " + n + ": align " + tAlign + " ms, refresh " + tRefresh + " ms");
        info.text = "click " + n + ": " + tAlign + " ms align, " + tRefresh + " ms refresh";
    };
    var b = w.add("button", undefined, "Close");
    b.onClick = function () { w.close(); };
    w.show();
    PS_DIAG.log("  dialog closed");
    answers.push(["3 align idle", ask("STAGE 3: before you clicked anything, did the pointer flicker?")]);
    answers.push(["3 align click", ask("STAGE 3: after clicking 'Align Top', did the pointer flicker or stall?")]);
}

// ------------------------------------------------------------------
// Stage 4 — palette instead of a modal dialog
// ------------------------------------------------------------------
function stage4_palette() {
    PS_DIAG.section("stage 4 - non-modal palette");
    var w = null;
    try {
        w = new Window("palette", "stage 4 - palette", undefined, { resizeable: false });
        PS_DIAG.log("  new Window(\"palette\") ok");
    } catch (eW) {
        PS_DIAG.log("  !!! new Window(\"palette\") threw: " + eW);
        answers.push(["4 palette", false]);
        return;
    }
    w.orientation = "column";
    w.alignChildren = ["fill", "top"];
    w.margins = 14;
    w.spacing = 6;
    w.add("statictext", undefined, "If you can see this palette, it appeared.");
    var b = w.add("button", undefined, "Close palette");
    b.onClick = function () { w.close(); };
    w.onClose = function () { PS_DIAG.log("  palette closed by user"); return true; };

    try {
        w.show();
        PS_DIAG.log("  palette.show() returned immediately; visible=" + w.visible);
    } catch (eS) {
        PS_DIAG.log("  !!! palette.show() threw: " + eS);
        answers.push(["4 palette", false]);
        return;
    }

    var yes = ask("STAGE 4: did a small palette window appear on screen (and stay) after Stage 3?");
    answers.push(["4 palette", yes]);
    PS_DIAG.log("  after the answer, visible=" + w.visible);
    try {
        if (w.visible) { w.close(); PS_DIAG.log("  palette closed by the probe"); }
    } catch (e6) {}
}

// ------------------------------------------------------------------
// Driver
// ------------------------------------------------------------------
try {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("24-flicker-isolate");

    var layer = doc.activeLayer;
    if (!PS_DIAG.isTextLayer(layer)) {
        PS_DIAG.log("active layer is not a text layer; select one and re-run.");
        PS_DIAG.close();
    } else {
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        PS_DIAG.log("engine: #targetengine \"PS_TA_Probe24\"");
        PS_DIAG.log("");

        stage1_bareDialog();
        stage2_refresh();
        stage3_align();
        stage4_palette();

        PS_DIAG.section("summary");
        for (var i = 0; i < answers.length; i++) {
            PS_DIAG.log("  " + answers[i][0] + ": " + (answers[i][1] ? "YES" : "NO"));
        }
        PS_DIAG.close();
    }
} catch (e) {
    try { PS_DIAG.log("!!! fatal: " + e); PS_DIAG.close(); } catch (e2) { alert("probe 24 failed: " + e); }
}

})();
