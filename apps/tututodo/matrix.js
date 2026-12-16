/* ── Tututodo · matrix ───────────────────────────────────────────────────
   The Eisenhower matrix: open tasks sorted into four boxes by two
   questions, both answered from the task itself.

     important   high or medium priority
     urgent      overdue, or due today or tomorrow

   Dragging a task to another box changes what it takes to land there:
   across the important line sets the priority (high in "Do first",
   medium in "Schedule", low in "Delegate", none in "Later"); into the
   urgent row dates it today; out of it removes the date, or moves a
   repeating task on to its next date after tomorrow.                    */
(function (kit) {
  "use strict";

  var D = kit.dates, M = kit.model, ui = kit.ui, h = ui.h, icon = ui.icon;
  var A = null, root = null;

  var QUADS = [
    { n: 1, name: "Do first", sub: "Urgent and important", tone: "red", imp: true, urg: true, prio: 3 },
    { n: 2, name: "Schedule", sub: "Important, not urgent", tone: "orange", imp: true, urg: false, prio: 2 },
    { n: 3, name: "Delegate", sub: "Urgent, not important", tone: "blue", imp: false, urg: true, prio: 1 },
    { n: 4, name: "Later", sub: "Neither urgent nor important", tone: "green", imp: false, urg: false, prio: 0 }
  ];

  function important(t) { return t.priority >= 2; }
  function urgent(t, td) { return !!t.due && t.due <= D.addDays(td, 1); }
  function quadOf(t, td) {
    var i = important(t), u = urgent(t, td);
    return i && u ? 1 : i ? 2 : u ? 3 : 4;
  }

  function mount(el, api) {
    root = el;
    A = api;
    A.registerDrop("quad", function (t, n) { move(t, +n); });
  }

  function move(t, n) {
    var td = A.today(), q = QUADS[n - 1];
    if (quadOf(t, td) === n) return;
    var patch = {}, said = [];
    if (important(t) !== q.imp) {
      patch.priority = q.prio;
      said.push(q.prio ? M.PRIORITY_NAMES[q.prio].toLowerCase() + " priority" : "no priority");
    }
    if (urgent(t, td) !== q.urg) {
      if (q.urg) {
        patch.due = td;
        said.push("due today");
      } else if (t.repeat) {
        var d = t.due, tomorrow = D.addDays(td, 1);
        for (var i = 0; d <= tomorrow && i < 5000; i++) d = D.nextOccurrence(t.repeat, d, A.weekStart());
        patch.due = d;
        said.push("next one " + A.onLabel(d));
      } else {
        patch.due = null;
        said.push("date removed");
      }
    }
    A.change("Move task", function () { M.updateTask(A.db, t.id, patch, A.now()); });
    var msg = said.join(", ");
    ui.toast(q.name + ": " + msg, "Undo", A.undo);
  }

  function render() {
    var td = A.today();
    var boxes = { 1: [], 2: [], 3: [], 4: [] };
    A.db.tasks.forEach(function (t) {
      if (t.deletedAt || t.done) return;
      boxes[quadOf(t, td)].push(t);
    });
    ui.clear(root);
    root.appendChild(h("div.view-head", null,
      h("h2.view-title", { text: "Matrix" }),
      h("p.view-sub", { text: "Important means high or medium priority. Urgent means overdue or due by tomorrow. Drag tasks between boxes." })));
    var grid = h("div.matrix");
    QUADS.forEach(function (q) {
      var tasks = M.sortTasks(boxes[q.n], "date");
      var box = h("section.quad.tone-" + q.tone, { "data-drop": "quad:" + q.n, "aria-labelledby": "quad-" + q.n });
      box.appendChild(h("div.quad-head", null,
        h("span.quad-badge", { text: String(q.n), "aria-hidden": "true" }),
        h("div.quad-names", null, h("h3", { id: "quad-" + q.n, text: q.name }), h("p", { text: q.sub })),
        h("span.group-count", { text: String(tasks.length) })));
      var list = h("div.task-list.scroll", { role: "list" });
      tasks.forEach(function (t) {
        list.appendChild(A.taskRow(t, { showList: t.list !== "inbox", fkey: "mx:" }));
      });
      if (!tasks.length) list.appendChild(h("p.quad-empty", { text: "Nothing here." }));
      box.appendChild(list);
      var input = h("input.quad-input", {
        type: "text",
        maxlength: "500",
        placeholder: "Add to " + q.name,
        "aria-label": "Add a task to " + q.name,
        dataset: { fkey: "mx-add:" + q.n },
        onkeydown: function (e) {
          if (e.key !== "Enter" || !input.value.trim()) return;
          e.preventDefault();
          var defaults = { priority: q.prio };
          if (q.urg) defaults.due = td;
          var t = A.addTask(input.value, defaults);
          if (t && quadOf(t, A.today()) !== q.n) ui.toast("Added to " + QUADS[quadOf(t, A.today()) - 1].name + ", going by its date and priority");
        }
      });
      box.appendChild(h("div.quad-add", null, icon("plus"), input));
      grid.appendChild(box);
    });
    root.appendChild(grid);
  }

  kit.views = kit.views || {};
  kit.views.matrix = { mount: mount, render: render, quadOf: quadOf };
})(window.TututodoKit = window.TututodoKit || {});
