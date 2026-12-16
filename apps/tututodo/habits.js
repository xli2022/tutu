/* ── Tututodo · habits ───────────────────────────────────────────────────
   Habits to check in on: every day, on some weekdays, or a number of
   times a week, each with a daily goal (one walk, eight glasses).

   The week grid takes a tap per check-in; a habit with a goal above one
   counts up and starts over after the goal, and a right-click or shift-
   click counts down. Opening a habit shows its month, streaks and totals.
   Today's habits also sit in a strip at the top of the Today list.     */
(function (kit) {
  "use strict";

  var D = kit.dates, M = kit.model, ui = kit.ui, h = ui.h, icon = ui.icon, $ = ui.$;
  var A = null, root = null;
  var weekOf = null;      // a day in the week on screen
  var viewing = null;     // the habit open in the detail dialog
  var viewMonth = null;

  var EMOJI = ["✨", "💧", "📖", "🚶", "🏃", "🧘", "💪", "🥗", "🍎", "😴", "🪥", "💊", "✍️", "🎸", "🎨", "🌱", "🧹", "💻", "📵", "☀️", "🙏", "🧠", "🐶", "💰"];
  var IDEAS = [
    { name: "Drink water", emoji: "💧", color: "blue", goal: 8, unit: "glasses" },
    { name: "Read", emoji: "📖", color: "purple" },
    { name: "Walk", emoji: "🚶", color: "green" },
    { name: "Meditate", emoji: "🧘", color: "teal" },
    { name: "Work out", emoji: "💪", color: "orange", freq: { type: "weekly", times: 3 } },
    { name: "In bed by 11", emoji: "😴", color: "pink" }
  ];

  function mount(el, api) {
    root = el;
    A = api;
    $("habit-form").addEventListener("submit", saveForm);
    $("dlg-habit-view").addEventListener("close", function () { viewing = null; });
  }

  function color(hb) { return M.COLORS[hb.color]; }

  function freqText(hb) {
    var f = hb.freq;
    var s = f.type === "daily" ? "Every day" : f.type === "weekly" ? f.times + " times a week" : f.days.map(function (d) { return D.WEEKDAYS[d]; }).join(", ");
    if (f.type === "weekly" && f.times === 1) s = "Once a week";
    if (hb.goal > 1) s += " · " + hb.goal + " " + (hb.unit || "times") + " a day";
    return s;
  }

  /* ── Check-ins ────────────────────────────────────────────────────── */

  function bump(hb, day, dir) {
    var n = hb.log[day] || 0;
    var next = hb.goal === 1 ? (dir < 0 ? 0 : n ? 0 : 1) : dir < 0 ? Math.max(0, n - 1) : n >= hb.goal ? 0 : n + 1;
    if (next === n) return;
    A.change(next > n ? "Check in" : "Undo check-in", function () { M.setCheckins(A.db, hb.id, day, next); }, { key: "hb:" + hb.id + ":" + day });
    if (day === A.today() && next >= hb.goal && n < hb.goal) {
      var st = M.habitStats(M.habit(A.db, hb.id), A.today(), A.weekStart());
      var streak = st.streak > 1 ? " — " + st.streak + (st.unit === "week" ? " weeks" : " days") + " in a row" : "";
      ui.toast(hb.emoji + " " + hb.name + " done" + streak, "Undo", A.undo);
    }
    if (viewing) drawView();
  }

  function dayButton(hb, d, td, cls) {
    var n = hb.log[d] || 0, done = n >= hb.goal, sched = M.scheduled(hb, d), future = d > td;
    var state = hb.goal > 1 ? n + " of " + hb.goal + (hb.unit ? " " + hb.unit : "") : done ? "done" : "not done";
    var b = h("button." + cls + (done ? ".is-done" : n ? ".is-part" : "") + (sched ? "" : ".is-rest") + (future ? ".is-future" : "") + (d === td ? ".is-today" : ""), {
      type: "button",
      disabled: future,
      style: { "--c": color(hb), "--p": String(Math.min(1, n / hb.goal)) },
      "aria-label": hb.name + ", " + D.longLabel(d, { dayFirst: A.dayFirst }) + ": " + state + (sched ? "" : " (a rest day)"),
      "aria-pressed": hb.goal === 1 ? String(done) : null,
      title: D.longLabel(d, { dayFirst: A.dayFirst }) + ": " + state,
      dataset: { fkey: cls + ":" + hb.id + ":" + d },
      onclick: function (e) { bump(hb, d, e.shiftKey ? -1 : 1); },
      oncontextmenu: function (e) {
        e.preventDefault();
        bump(hb, d, -1);
      }
    }, done ? icon("check") : hb.goal > 1 && n ? h("span.hb-n", { text: String(n) }) : null);
    return b;
  }

  /* ── The week grid ────────────────────────────────────────────────── */

  function render() {
    var td = A.today(), ws = A.weekStart();
    if (!weekOf) weekOf = td;
    var days = D.weekDays(weekOf, ws);
    var thisWeek = days.indexOf(td) >= 0;
    var active = A.db.habits.filter(function (x) { return !x.archived; });
    var archived = A.db.habits.filter(function (x) { return x.archived; });
    ui.clear(root);

    root.appendChild(h("div.view-head", null,
      h("h2.view-title", { text: "Habits" }),
      active.length ? h("div.cal-nav", null,
        h("button.icon-btn.icon-btn-sm", { type: "button", "aria-label": "Previous week", dataset: { fkey: "hb-prev" }, onclick: function () { weekOf = D.addDays(weekOf, -7); render(); } }, icon("left")),
        h("button.pill-btn", { type: "button", disabled: thisWeek, dataset: { fkey: "hb-this" }, onclick: function () { weekOf = td; render(); } }, thisWeek ? "This week" : weekLabel(days)),
        h("button.icon-btn.icon-btn-sm", { type: "button", "aria-label": "Next week", disabled: thisWeek, dataset: { fkey: "hb-next" }, onclick: function () { weekOf = D.addDays(weekOf, 7); render(); } }, icon("right"))) : null,
      h("span.spacer"),
      h("button.btn.btn-pink.btn-sm", { type: "button", dataset: { fkey: "hb-new" }, onclick: function () { edit(null); } }, icon("plus"), "New habit")));

    var wrap = h("div.habits.scroll");
    if (!active.length) wrap.appendChild(emptyState());
    else {
      var table = h("div.hb-table", { role: "table", "aria-label": "Habits this week" });
      var head = h("div.hb-row.hb-headrow", { role: "row" }, h("span.hb-namecell", { role: "columnheader" }, h("span.sr-only", { text: "Habit" })));
      days.forEach(function (d) {
        head.appendChild(h("span.hb-dayhead" + (d === td ? ".is-today" : ""), { role: "columnheader", "aria-label": D.longLabel(d, { dayFirst: A.dayFirst }) },
          h("span", { text: D.WEEKDAYS[D.weekday(d)].slice(0, 2) }), h("span.hb-dnum", { text: String(+d.slice(8)) })));
      });
      table.appendChild(head);
      active.forEach(function (hb) {
        var st = M.habitStats(hb, td, ws);
        var row = h("div.hb-row", { role: "row", style: { "--c": color(hb) } });
        row.appendChild(h("button.hb-namecell", {
          role: "rowheader",
          type: "button",
          dataset: { fkey: "hb-open:" + hb.id },
          onclick: function () { view(hb.id); }
        },
        h("span.hb-emoji", { text: hb.emoji, "aria-hidden": "true" }),
        h("span.hb-text", null,
          h("span.hb-name", { text: hb.name }),
          h("span.hb-sub", null,
            st.streak ? h("span.hb-streak", { title: "Current streak" }, "🔥 " + st.streak + (st.unit === "week" ? "w" : "d")) : null,
            h("span", { text: st.weekDone + "/" + st.weekTarget + " this week" })))));
        days.forEach(function (d) {
          row.appendChild(h("span.hb-cell", { role: "cell" }, dayButton(hb, d, td, "hb-day")));
        });
        table.appendChild(row);
      });
      wrap.appendChild(table);
      wrap.appendChild(h("p.hint", { text: "Tap a day to check in. For habits with a daily goal, each tap counts one; right-click or shift-click to count back." }));
    }

    if (archived.length) {
      var det = h("details.hb-archived");
      det.appendChild(h("summary", { text: "Archived (" + archived.length + ")" }));
      var ul = h("ul");
      archived.forEach(function (hb) {
        ul.appendChild(h("li", null,
          h("span.hb-emoji", { text: hb.emoji, style: { "--c": color(hb) }, "aria-hidden": "true" }),
          h("span", { text: hb.name }),
          h("span.spacer"),
          h("button.link-btn", { type: "button", onclick: function () { view(hb.id); } }, "Open"),
          h("button.link-btn", { type: "button", onclick: function () { setArchived(hb, false); } }, "Bring back")));
      });
      det.appendChild(ul);
      wrap.appendChild(det);
    }
    root.appendChild(wrap);
  }

  function weekLabel(days) {
    var a = D.parts(days[0]), b = D.parts(days[6]);
    return A.dayFirst
      ? a.d + " " + D.MONTHS[a.m] + " – " + b.d + " " + D.MONTHS[b.m]
      : D.MONTHS[a.m] + " " + a.d + " – " + (a.m === b.m ? "" : D.MONTHS[b.m] + " ") + b.d;
  }

  function emptyState() {
    var box = h("div.empty.hb-empty");
    box.appendChild(h("div.empty-art", { "aria-hidden": "true" }, icon("habits")));
    box.appendChild(h("p.empty-title", { text: "Start a habit" }));
    box.appendChild(h("p.empty-text", { text: "Pick one to begin with, or make your own." }));
    var ideas = h("div.ideas");
    IDEAS.forEach(function (idea) {
      ideas.appendChild(h("button.idea", {
        type: "button",
        style: { "--c": M.COLORS[idea.color] },
        onclick: function () {
          A.change("New habit", function () { M.addHabit(A.db, idea, A.today()); });
          ui.toast(idea.emoji + " " + idea.name + " added", "Undo", A.undo);
        }
      }, h("span", { text: idea.emoji, "aria-hidden": "true" }), idea.name));
    });
    box.appendChild(ideas);
    box.appendChild(h("button.btn.btn-ghost", { type: "button", onclick: function () { edit(null); } }, icon("plus"), "Make your own"));
    return box;
  }

  /* ── Today strip ──────────────────────────────────────────────────── */

  function strip(box) {
    var td = A.today();
    var list = A.db.habits.filter(function (x) { return !x.archived && M.scheduled(x, td); });
    ui.clear(box);
    box.hidden = !list.length;
    if (!list.length) return;
    box.appendChild(h("a.strip-label", { href: "#habits" }, icon("habits"), h("span", { text: "Habits" })));
    var row = h("div.strip-row");
    list.forEach(function (hb) {
      var n = hb.log[td] || 0, done = n >= hb.goal;
      row.appendChild(h("button.strip-chip" + (done ? ".is-done" : ""), {
        type: "button",
        style: { "--c": color(hb), "--p": String(Math.min(1, n / hb.goal)) },
        "aria-pressed": hb.goal === 1 ? String(done) : null,
        "aria-label": hb.name + (hb.goal > 1 ? ": " + n + " of " + hb.goal : done ? ": done" : ""),
        dataset: { fkey: "strip:" + hb.id },
        onclick: function (e) { bump(hb, td, e.shiftKey ? -1 : 1); },
        oncontextmenu: function (e) {
          e.preventDefault();
          bump(hb, td, -1);
        }
      },
      h("span.strip-emoji", { text: hb.emoji, "aria-hidden": "true" }),
      h("span.strip-name", { text: hb.name }),
      hb.goal > 1 ? h("span.strip-n", { text: n + "/" + hb.goal }) : done ? icon("check") : null));
    });
    box.appendChild(row);
  }

  /* ── One habit ────────────────────────────────────────────────────── */

  function view(id) {
    viewing = id;
    viewMonth = D.startOfMonth(A.today());
    drawView();
    var dlg = $("dlg-habit-view");
    if (!dlg.open) dlg.showModal();
  }

  function drawView() {
    var hb = viewing && M.habit(A.db, viewing);
    var dlg = $("dlg-habit-view");
    if (!hb) {
      if (dlg.open) dlg.close();
      return;
    }
    var keep = document.activeElement && dlg.contains(document.activeElement) ? document.activeElement.dataset.fkey : null;
    var body = ui.clear($("habit-view-body"));
    var td = A.today(), ws = A.weekStart();
    var st = M.habitStats(hb, td, ws);
    $("habit-view-title").textContent = hb.name;
    body.style.setProperty("--c", color(hb));
    body.appendChild(h("div.hv-head", null,
      h("span.hb-emoji.hb-emoji-lg", { text: hb.emoji, "aria-hidden": "true" }),
      h("div", null, h("p.hv-freq", { text: freqText(hb) }), hb.archived ? h("p.hv-arch", { text: "Archived" }) : null)));
    var unit = st.unit === "week" ? "week" : "day";
    body.appendChild(h("div.stat-tiles", null,
      tile(String(st.streak), "current streak (" + unit + "s)"),
      tile(String(st.best), "best streak"),
      tile(String(st.total), "days done"),
      tile(String(st.month), "days this month")));

    var grid = h("div.hv-grid", { role: "grid", "aria-label": D.monthTitle(viewMonth) });
    var head = h("div.hv-row", { role: "row" });
    for (var i = 0; i < 7; i++) head.appendChild(h("span.hv-wd", { role: "columnheader", text: D.WEEKDAYS[(ws + i) % 7].slice(0, 2) }));
    grid.appendChild(head);
    var days = D.monthGrid(viewMonth, ws);
    var row;
    days.forEach(function (d, j) {
      if (j % 7 === 0) {
        row = h("div.hv-row", { role: "row" });
        grid.appendChild(row);
      }
      var cell = h("span.hv-cell" + (d.slice(0, 7) !== viewMonth.slice(0, 7) ? ".is-out" : ""), { role: "gridcell" });
      var b = dayButton(hb, d, td, "hv-day");
      b.appendChild(h("span.hv-num", { text: String(+d.slice(8)) }));
      cell.appendChild(b);
      row.appendChild(cell);
    });
    body.appendChild(h("div.hv-month", null,
      h("button.icon-btn.icon-btn-sm", { type: "button", "aria-label": "Previous month", dataset: { fkey: "hv-prev" }, onclick: function () { viewMonth = D.addMonths(viewMonth, -1, 1); drawView(); } }, icon("left")),
      h("span", { text: D.monthTitle(viewMonth) }),
      h("button.icon-btn.icon-btn-sm", { type: "button", "aria-label": "Next month", disabled: viewMonth >= D.startOfMonth(td), dataset: { fkey: "hv-next" }, onclick: function () { viewMonth = D.addMonths(viewMonth, 1, 1); drawView(); } }, icon("right"))));
    body.appendChild(grid);
    body.appendChild(h("div.sheet-actions.sheet-actions-row", null,
      h("button.btn.btn-ghost.btn-sm.btn-danger-text", { type: "button", onclick: function () { remove(hb); } }, icon("trash"), "Delete"),
      h("span.spacer"),
      h("button.btn.btn-ghost.btn-sm", { type: "button", onclick: function () { setArchived(hb, !hb.archived); } }, icon("archive"), hb.archived ? "Bring back" : "Archive"),
      h("button.btn.btn-pink.btn-sm", { type: "button", onclick: function () { edit(hb); } }, icon("edit"), "Edit")));
    if (keep) {
      var again = dlg.querySelector('[data-fkey="' + keep + '"]');
      if (again) again.focus({ preventScroll: true });
    }
  }

  function tile(value, label) {
    return h("div.stat-tile", null, h("span.stat-value", { text: value }), h("span.stat-label", { text: label }));
  }

  function setArchived(hb, on) {
    A.change(on ? "Archive habit" : "Bring back habit", function () { M.updateHabit(A.db, hb.id, { archived: on }); });
    ui.toast(on ? hb.name + " archived; its history is kept" : hb.name + " is back", "Undo", A.undo);
    if (viewing) drawView();
  }

  function remove(hb) {
    $("dlg-habit-view").close();
    ui.confirm({
      title: "Delete “" + hb.name + "”?",
      text: "Its check-ins go too. Archive it instead to keep its history.",
      ok: "Delete habit",
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      A.change("Delete habit", function () { M.deleteHabit(A.db, hb.id); });
      ui.toast("Habit deleted", "Undo", A.undo);
    });
  }

  /* ── The editor ───────────────────────────────────────────────────── */
  var editing = null;
  var draft = null;

  function edit(hb) {
    editing = hb ? hb.id : null;
    draft = hb
      ? { name: hb.name, emoji: hb.emoji, color: hb.color, freq: JSON.parse(JSON.stringify(hb.freq)), goal: hb.goal, unit: hb.unit }
      : { name: "", emoji: "✨", color: M.COLOR_KEYS[(A.db.habits.length + 4) % M.COLOR_KEYS.length], freq: { type: "daily" }, goal: 1, unit: "" };
    var view = $("dlg-habit-view");
    if (view.open) view.close();
    $("habit-title").textContent = hb ? "Edit habit" : "New habit";
    drawForm();
    $("dlg-habit").showModal();
    $("habit-name").focus();
  }

  function drawForm() {
    var form = ui.clear($("habit-form"));
    var name = h("input.field-input", {
      id: "habit-name", type: "text", maxlength: "80", required: true, value: draft.name, placeholder: "Read 10 pages",
      oninput: function () { draft.name = name.value; }
    });
    form.appendChild(h("label.field", null, h("span", { text: "Name" }), name));

    var emojis = h("div.emoji-grid", { role: "radiogroup", "aria-label": "Icon" });
    var list = EMOJI.indexOf(draft.emoji) >= 0 ? EMOJI : [draft.emoji].concat(EMOJI);
    list.forEach(function (e) {
      emojis.appendChild(h("label.emoji-opt", null,
        h("input", { type: "radio", name: "habit-emoji", value: e, checked: e === draft.emoji, onchange: function () { draft.emoji = e; } }),
        h("span", { text: e })));
    });
    form.appendChild(h("div.field", null, h("span", { text: "Icon" }), emojis));

    var colors = h("div.swatches", { role: "radiogroup", "aria-label": "Colour" });
    M.COLOR_KEYS.forEach(function (k) {
      colors.appendChild(h("label.swatch", { style: { "--c": M.COLORS[k] }, title: k },
        h("input", { type: "radio", name: "habit-color", value: k, checked: k === draft.color, "aria-label": k, onchange: function () { draft.color = k; } }),
        h("span")));
    });
    form.appendChild(h("div.field", null, h("span", { text: "Colour" }), colors));

    var f = draft.freq;
    var seg = h("div.seg.seg-wide", { role: "radiogroup", "aria-label": "How often" });
    [["daily", "Every day"], ["days", "Some days"], ["weekly", "Times a week"]].forEach(function (o) {
      seg.appendChild(h("button", {
        type: "button", role: "radio", "aria-checked": String(f.type === o[0]), "aria-pressed": String(f.type === o[0]),
        onclick: function () {
          if (o[0] === "days") draft.freq = { type: "days", days: f.days || [1, 2, 3, 4, 5] };
          else if (o[0] === "weekly") draft.freq = { type: "weekly", times: f.times || 3 };
          else draft.freq = { type: "daily" };
          drawForm();
          var again = $("habit-form").querySelector('[role="radio"][aria-checked="true"]');
          if (again) again.focus();
        }
      }, o[1]));
    });
    var oftenBox = h("div.field", null, h("span", { text: "How often" }), seg);
    if (f.type === "days") {
      var days = h("div.pk-days.hb-days", { role: "group", "aria-label": "On these days" });
      for (var i = 0; i < 7; i++) {
        (function (wd) {
          var on = f.days.indexOf(wd) >= 0;
          days.appendChild(h("button.pk-dow" + (on ? ".is-on" : ""), {
            type: "button", "aria-pressed": String(on), "aria-label": D.WEEKDAYS_LONG[wd], text: D.WEEKDAYS[wd].slice(0, 2),
            onclick: function (e) {
              var set = f.days.filter(function (x) { return x !== wd; });
              if (!on) set.push(wd);
              if (!set.length) return;
              draft.freq = { type: "days", days: set.sort() };
              drawForm();
              var b = $("habit-form").querySelector('[aria-label="' + D.WEEKDAYS_LONG[wd] + '"]');
              if (b) b.focus();
            }
          }));
        })((A.weekStart() + i) % 7);
      }
      oftenBox.appendChild(days);
    } else if (f.type === "weekly") {
      var times = h("select.field-input.field-narrow", {
        "aria-label": "Times a week",
        onchange: function () { draft.freq = { type: "weekly", times: +times.value }; }
      }, [1, 2, 3, 4, 5, 6].map(function (n) { return h("option", { value: String(n), text: n === 1 ? "once a week" : n + " times a week" }); }));
      times.value = String(f.times);
      oftenBox.appendChild(times);
    }
    form.appendChild(oftenBox);

    var goal = h("input.field-input.num-input", {
      type: "number", min: "1", max: "99", value: String(draft.goal), "aria-label": "Daily goal",
      oninput: function () { draft.goal = Math.max(1, Math.min(99, Math.floor(+goal.value) || 1)); }
    });
    var unit = h("input.field-input", {
      type: "text", maxlength: "20", value: draft.unit, placeholder: "times", "aria-label": "Unit, such as glasses or pages",
      oninput: function () { draft.unit = unit.value; }
    });
    form.appendChild(h("div.field", null, h("span", { text: "Each day it counts" }), h("div.goal-row", null, goal, unit)));

    form.appendChild(h("div.sheet-actions.sheet-actions-row", null,
      h("span.spacer"),
      h("button.btn.btn-ghost", { type: "button", onclick: function () { $("dlg-habit").close(); } }, "Cancel"),
      h("button.btn.btn-pink", { type: "submit" }, editing ? "Save" : "Add habit")));
  }

  function saveForm(e) {
    e.preventDefault();
    draft.name = draft.name.trim();
    if (!draft.name) {
      $("habit-name").focus();
      return;
    }
    $("dlg-habit").close();
    if (editing) {
      var id = editing;
      A.change("Edit habit", function () { M.updateHabit(A.db, id, draft); });
    } else {
      A.change("New habit", function () { M.addHabit(A.db, draft, A.today()); });
      if (A.db.habits.length === 1) ui.toast("Tap a day to check in");
    }
  }

  kit.views = kit.views || {};
  kit.views.habits = {
    mount: mount,
    render: render,
    strip: strip,
    edit: edit,
    view: view,
    redraw: function () { if (viewing) drawView(); }
  };
})(window.TututodoKit = window.TututodoKit || {});
