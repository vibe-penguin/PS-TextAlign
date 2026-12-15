// PS-TextAlign — tests / diagnostics / 26_repaint_nudge.jsx
//
// Probe 25 showed that a non-modal palette created from File > Scripts > Browse
// is destroyed as soon as the file finishes executing (it flashed and closed).
// Probe 24 stage 4 only looked alive because a confirm() was still blocking the
// script at that moment. So the UI has to stay a modal dialog.
//
// That leaves one question: app.refresh() inside the modal dialog costs
// 1.0 -> 9.6 s and grows with every call (probe 24 log). Is there a cheaper
// nudge that still makes Photoshop repaint the document canvas?
//
// Candidates, each isolated in its own stage, each timed:
//   1. dlg.update()                      - the flush the UI already calls
//   2. doc.activeLayer = doc.activeLayer  - reassign the same layer
//   3. switch active layer away and back  - reselect route
//   4. dlg.hide() + dlg.show()            - force the app around the window
// and app.refresh() once at the end, for a same-session cost comparison.
//
// PASS evidence for a stage: the text visibly moves on the canvas after the
// click, and the logged nudge cost is far below app.refresh().

#include "../../dist/PSTextAlign.core.jsxinc"
#include "_diag.jsxinc"

// suspendHistory evaluates its script in the global scope of this engine.
function probe26Run(vertical) {
    var doc = app.activeDocument;
    return PSTextAlign.alignVertical(doc, doc.activeLayer, vertical);
}

(function () {

var answers = [];

function ask(question) {
    var yes = confirm(question + "\n\nOK = YES    Cancel = NO");
    PS_DIAG.log("    answer: " + (yes ? "YES" : "NO"));
    answers.push([question.substring(0, 46), yes]);
    return yes;
}

// One stage: a modal dialog whose button alternates top/bottom, so every click
// really moves the text, then runs the nudge under test.
function stage(title, explanation, nudgeName, nudgeFn) {
    PS_DIAG.section("stage: " + title);
    alert(explanation);
    var w = new Window("dialog", title);
    w.orientation = "column";
    w.alignChildren = ["fill", "top"];
    w.margins = 14;
    w.spacing = 6;
    var info = w.add("statictext", undefined, "no clicks yet");
    var n = 0, flip = false;

    var runBtn = w.add("button", undefined, "Align (alternates top / bottom)");
    runBtn.onClick = function () {
        n++;
        flip = !flip;
        var vertical = flip ? "top" : "bottom";
        var t0 = new Date().getTime();
        try {
            var doc = app.activeDocument;
            doc.suspendHistory("probe26 " + title, "probe26Run('" + vertical + "')");
        } catch (e) {
            PS_DIAG.log("  suspendHistory threw: " + e);
            info.text = "error: " + e;
            return;
        }
        var tAlign = new Date().getTime() - t0;
        var t1 = new Date().getTime();
        var note = "";
        try {
            note = nudgeFn(w, doc);
        } catch (e2) {
            note = "threw: " + e2;
        }
        var tNudge = new Date().getTime() - t1;
        PS_DIAG.log("  click " + n + " (" + vertical + "): align " + tAlign +
                    " ms, " + nudgeName + " " + tNudge + " ms" +
                    (note ? ", " + note : ""));
        info.text = "click " + n + ": align " + tAlign + " ms, " +
                    nudgeName + " " + tNudge + " ms";
    };

    var closeBtn = w.add("button", undefined, "Close");
    closeBtn.onClick = function () { w.close(); };
    w.show();
    PS_DIAG.log("  dialog closed");
    answers.push([title, ask("STAGE " + title + ": did the text visibly move on the canvas after clicking Align?")]);
}

// -- the nudges under test ------------------------------------------------

function nudgeUpdate(w, doc) {
    w.update();
    return "ok";
}

function nudgeReassign(w, doc) {
    doc.activeLayer = doc.activeLayer;
    return "ok";
}

function nudgeReselect(w, doc) {
    var original = doc.activeLayer;
    var other = null;
    var list = doc.layers;
    for (var i = 0; i < list.length; i++) {
        if (list[i] !== original) { other = list[i]; break; }
    }
    if (!other) { return "no second layer, skipped"; }
    doc.activeLayer = other;
    doc.activeLayer = original;
    return "ok";
}

function nudgeHideShow(w, doc) {
    w.hide();
    w.show();
    return "ok";
}

try {
    var doc = PS_DIAG.requireDocument();
    PS_DIAG.open("26-repaint-nudge");

    var layer = doc.activeLayer;
    if (!PS_DIAG.isTextLayer(layer)) {
        PS_DIAG.log("active layer is not a text layer; select one and re-run.");
        PS_DIAG.close();
    } else {
        PS_DIAG.log("layer: \"" + layer.name + "\" (id " + layer.id + ")");
        PS_DIAG.log("document layers: " + doc.layers.length);
        PS_DIAG.log("");

        stage("1 dlg.update()",
              "STAGE 1\n\nNudge under test: dlg.update() only.\n\n" +
              "Click 'Align' five or six times and watch the canvas.",
              "update()", nudgeUpdate);

        stage("2 activeLayer reassign",
              "STAGE 2\n\nNudge under test: doc.activeLayer = doc.activeLayer.\n\n" +
              "Click 'Align' five or six times and watch the canvas.",
              "reassign", nudgeReassign);

        stage("3 reselect other layer",
              "STAGE 3\n\nNudge under test: switch the active layer away and back.\n\n" +
              "Click 'Align' five or six times and watch the canvas.",
              "reselect", nudgeReselect);

        stage("4 dialog hide/show",
              "STAGE 4\n\nNudge under test: hide the window and show it again.\n\n" +
              "Click 'Align' five or six times and watch the canvas.",
              "hide/show", nudgeHideShow);

        PS_DIAG.section("baseline for comparison");
        var t0 = new Date().getTime();
        try { app.refresh(); } catch (e3) {}
        PS_DIAG.log("  app.refresh() alone in this session: " + (new Date().getTime() - t0) + " ms");

        PS_DIAG.section("summary");
        for (var i = 0; i < answers.length; i++) {
            PS_DIAG.log("  " + answers[i][0] + ": " + (answers[i][1] ? "YES" : "NO"));
        }
        PS_DIAG.close();
    }
} catch (e) {
    try { PS_DIAG.log("!!! fatal: " + e); PS_DIAG.close(); }
    catch (e2) { alert("probe 26 failed: " + e); }
}

})();
