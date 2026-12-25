/* ── Tututodo ────────────────────────────────────────────────────────────
   A to-do list with lists, smart lists, tags, checklists, repeats, a
   calendar, an Eisenhower matrix, a focus timer, habits and a board.

   Everything lives in this browser (localStorage, "tutu.tututodo.v1");
   nothing is sent anywhere. Dates and repeats are in dates.js, reading
   typed details in quickadd.js, the data and its rules in model.js, the
   DOM kit in ui.js and the date picker in picker.js. The other modes are
   calendar.js, matrix.js, focus.js, habits.js and board.js. This file keeps
   the state, saves it, undoes it, routes between views and draws the task
   list and the task details.

   Routes (the URL hash): #today #week #inbox #all #completed #trash
   #list/<id> #tag/<name> for tasks, and #calendar #matrix #focus #habits
   #board. */
(function () {
  "use strict";

  var kit = window.TututodoKit;
  var D = kit.dates, Q = kit.quick, M = kit.model, ui = kit.ui, P = kit.picker;
  var h = ui.h, icon = ui.icon, $ = ui.$;
  var views = kit.views || {};

  var STORE_KEY = "tutu.tututodo.v1";
  var LOCALE = (navigator.languages && navigator.languages[0]) || navigator.language || "en-US";

  /* ── Locale defaults ─────────────────────────────────────────────── */

  function localeWeekStart() {
    try {
      var loc = new Intl.Locale(LOCALE);
      var info = typeof loc.getWeekInfo === "function" ? loc.getWeekInfo() : loc.weekInfo;
      if (info && info.firstDay) return info.firstDay % 7;
    } catch (e) { /* older browser */ }
    return /^en(-(US|CA|PH|IN|ZA))?$|-(US|CA|JP|BR|MX|IL|KR|TW|HK)$/i.test(LOCALE) ? 0 : 1;
  }

  function localeH12() {
    try {
      var hc = new Intl.DateTimeFormat(LOCALE, { hour: "numeric" }).resolvedOptions().hourCycle;
      return hc === "h12" || hc === "h11";
    } catch (e) { return true; }
  }

  function localeDayFirst() {
    try {
      var order = new Intl.DateTimeFormat(LOCALE).formatToParts(new Date(2020, 11, 25)).filter(function (p) {
        return p.type === "day" || p.type === "month";
      });
      return order.length === 2 && order[0].type === "day";
    } catch (e) { return false; }
  }

  var DAY_FIRST = localeDayFirst();
  var WEEK_START = localeWeekStart();
  var H12 = localeH12();

  /* ── Clock (tests can move it) ───────────────────────────────────── */
  var clockOffset = 0;
  function now() { return Date.now() + clockOffset; }
  function today() { return D.iso(new Date(now())); }
  function nowMinutes() {
    var d = new Date(now());
    return d.getHours() * 60 + d.getMinutes();
  }

  /* ── Storage ─────────────────────────────────────────────────────── */
  var lastSaved = null, saveTimer = 0, saveWarned = false;

  function load() {
    var raw = null;
    try {
      raw = localStorage.getItem(STORE_KEY);
    } catch (e) { /* storage blocked */ }
    if (raw) {
      try {
        lastSaved = raw;
        return M.normalize(JSON.parse(raw));
      } catch (e) { /* unreadable: start fresh, but keep the old text */
        try { localStorage.setItem(STORE_KEY + ".broken", raw); } catch (err) { /* full */ }
      }
    }
    return M.seed(M.empty(), today(), now());
  }

  var db = load();

  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 150);
  }

  function saveNow() {
    clearTimeout(saveTimer);
    var json = JSON.stringify(db);
    if (json === lastSaved) return;
    try {
      localStorage.setItem(STORE_KEY, json);
      lastSaved = json;
      saveWarned = false;
    } catch (e) {
      if (!saveWarned) ui.toast("Couldn't save: this browser's storage is full or turned off.", null, null, 8000);
      saveWarned = true;
    }
  }

  window.addEventListener("pagehide", saveNow);
  document.addEventListener("visibilitychange", function () { if (document.hidden) saveNow(); });

  // Another tab saved: take its copy (edits are one person's, one at a time).
  window.addEventListener("storage", function (e) {
    if (e.key !== STORE_KEY) return;
    if (e.newValue === lastSaved) return;
    try {
      db = e.newValue ? M.normalize(JSON.parse(e.newValue)) : M.empty();
    } catch (err) { return; }
    lastSaved = e.newValue;
    undoStack.length = 0;
    if (app.selected && !M.task(db, app.selected)) app.selected = null;
    if (views.focus) views.focus.sync();
    render();
  });

  function weekStart() { return db.prefs.weekStart != null ? db.prefs.weekStart : WEEK_START; }
  function h12() { return db.prefs.h12 != null ? db.prefs.h12 : H12; }

  /* ── Undo ────────────────────────────────────────────────────────── */
  // Snapshots of the data (not display choices). A run of edits to the
  // same thing (typing a title) shares one snapshot.
  var undoStack = [];

  function snapshot(label, key) {
    var top = undoStack[undoStack.length - 1];
    var t = Date.now();
    if (key && top && top.key === key && t - top.at < 5000) {
      top.at = t;
      return;
    }
    undoStack.push({
      label: label, key: key || null, at: t,
      json: JSON.stringify({ lists: db.lists, tasks: db.tasks, habits: db.habits, sessions: db.focus.sessions })
    });
    if (undoStack.length > 80) undoStack.shift();
  }

  function undo() {
    var s = undoStack.pop();
    if (!s) {
      ui.toast("Nothing to undo");
      return;
    }
    var d = JSON.parse(s.json);
    db.lists = d.lists;
    db.tasks = d.tasks;
    db.habits = d.habits;
    db.focus.sessions = d.sessions;
    if (app.selected && !M.task(db, app.selected)) app.selected = null;
    if (app.view.kind === "list" && !M.list(db, app.view.id)) go("inbox");
    save();
    render();
    ui.toast("Undone: " + s.label.charAt(0).toLowerCase() + s.label.slice(1));
  }

  // Every change goes through here: snapshot, change, save, redraw.
  function change(label, fn, opts) {
    opts = opts || {};
    snapshot(label, opts.key);
    var out = fn();
    save();
    if (opts.render !== false) render(opts);
    return out;
  }

  /* ── State and routes ────────────────────────────────────────────── */
  var SMART = {
    today: { kind: "today", name: "Today", icon: "sun" },
    week: { kind: "week", name: "Next 7 Days", icon: "week" },
    inbox: { kind: "inbox", name: "Inbox", icon: "inbox" },
    all: { kind: "all", name: "All tasks", icon: "all" },
    completed: { kind: "completed", name: "Completed", icon: "done" },
    trash: { kind: "trash", name: "Trash", icon: "trash" }
  };
  var MODES = [
    { id: "tasks", name: "Tasks", icon: "tasks" },
    { id: "calendar", name: "Calendar", icon: "calendar" },
    { id: "matrix", name: "Matrix", icon: "matrix" },
    { id: "focus", name: "Focus", icon: "focus" },
    { id: "habits", name: "Habits", icon: "habits" },
    { id: "board", name: "Board", icon: "board" }
  ];

  var app = {
    mode: "tasks",
    view: { kind: "today" },
    route: "today",
    lastTaskRoute: "today",
    selected: null,
    navOpen: false,
    search: "",
    doneLimit: 30
  };

  function parseRoute(hash) {
    var r = String(hash || "").replace(/^#\/?/, "");
    try { r = decodeURIComponent(r); } catch (e) { /* leave as is */ }
    if (r !== "tasks" && MODES.some(function (m) { return m.id === r; })) return { mode: r };
    if (SMART[r]) return { mode: "tasks", view: { kind: SMART[r].kind }, route: r };
    var m = /^list\/(.+)$/.exec(r);
    if (m && M.list(db, m[1])) return { mode: "tasks", view: { kind: "list", id: m[1] }, route: r };
    m = /^tag\/(.+)$/.exec(r);
    if (m) return { mode: "tasks", view: { kind: "tag", id: m[1] }, route: r };
    return { mode: "tasks", view: { kind: "today" }, route: "today" };
  }

  function routeOf(view) {
    if (view.kind === "list") return "list/" + view.id;
    if (view.kind === "tag") return "tag/" + encodeURIComponent(view.id);
    return view.kind;
  }

  function applyRoute() {
    var r = parseRoute(location.hash);
    var was = app.route;
    app.mode = r.mode;
    if (r.view) {
      app.view = r.view;
      app.route = r.route;
      app.lastTaskRoute = r.route;
      app.search = "";
      $("search").value = "";
    }
    if (app.route !== was) {
      resetQuickAdd();
      app.doneLimit = 30;
      $("task-scroll").scrollTop = 0;
    }
    app.navOpen = false;
    ui.closePop();
    render();
  }

  function go(route) {
    if (location.hash === "#" + route) applyRoute();
    else location.hash = route;
  }

  function viewKey(v) {
    return v.kind === "list" ? "list:" + v.id : v.kind === "tag" ? "tag:" + v.id : v.kind;
  }

  function viewCfg(v) {
    var c = db.prefs.views[viewKey(v)] || {};
    return {
      group: ["date", "priority", "list", "none"].indexOf(c.group) >= 0 ? c.group : (v.kind === "search" ? "list" : "date"),
      sort: ["date", "priority", "title", "manual"].indexOf(c.sort) >= 0 ? c.sort : "date",
      closed: c.closed && typeof c.closed === "object" ? c.closed : {}
    };
  }

  function setViewCfg(v, patch) {
    var k = viewKey(v);
    db.prefs.views[k] = Object.assign({}, db.prefs.views[k] || {}, patch);
    save();
  }

  function viewName(v) {
    if (SMART[v.kind]) return SMART[v.kind].name;
    if (v.kind === "list") return (M.list(db, v.id) || {}).name || "List";
    if (v.kind === "tag") return "#" + v.id;
    if (v.kind === "search") return "Search";
    return "";
  }

  /* ── Labels ──────────────────────────────────────────────────────── */

  function dateLabel(day) { return D.label(day, today(), { dayFirst: DAY_FIRST }); }

  // For sentences: "today", "tomorrow", "on Fri", "on Dec 25".
  function onLabel(day) {
    var s = dateLabel(day);
    return /^(Today|Tomorrow|Yesterday)$/.test(s) ? s.toLowerCase() : "on " + s;
  }

  function whenLabel(t) {
    if (!t.due) return "";
    var td = today();
    if (t.due === td && t.time) return D.timeLabel(t.time, h12());
    var s = dateLabel(t.due);
    if (t.time) s += ", " + D.timeLabel(t.time, h12());
    return s;
  }

  function whenTone(t) {
    if (!t.due || t.done) return "";
    var td = today();
    if (t.due < td || (t.due === td && t.time && D.minutes(t.time) < nowMinutes())) return "late";
    if (t.due === td) return "today";
    if (t.due === D.addDays(td, 1)) return "soon";
    return "";
  }

  function listName(id) {
    if (id === "inbox") return "Inbox";
    var l = M.list(db, id);
    return l ? l.name : "Inbox";
  }

  function listColor(id) {
    var l = id !== "inbox" && M.list(db, id);
    return l ? M.COLORS[l.color] : "var(--ink-3)";
  }

  function tagColor(name) {
    var n = 0;
    for (var i = 0; i < name.length; i++) n = (n * 31 + name.charCodeAt(i)) >>> 0;
    return M.COLORS[M.COLOR_KEYS[n % M.COLOR_KEYS.length]];
  }

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }

  /* ── Tasks: actions ──────────────────────────────────────────────── */

  function quickCtx(ignore) {
    return { today: today(), now: nowMinutes(), weekStart: weekStart(), dayFirst: DAY_FIRST, lists: db.lists, ignore: ignore || {} };
  }

  // Fields for a task typed as `text`: the view's defaults, then what the
  // text says, then what was picked with the buttons.
  function fieldsFrom(text, defaults, ignore, pick) {
    text = String(text || "").trim();
    // The view's own day (Today, a calendar day, an urgent matrix box) is
    // where a bare time or a new repeat lands.
    var ctx = quickCtx(ignore);
    if (defaults && defaults.due) ctx.base = defaults.due;
    var p = Q.parse(text, ctx);
    var f = Object.assign({}, defaults || {});
    if (p.title) {
      f.title = p.title;
      if (p.due) {
        f.due = p.due;
        f.time = p.time;
      }
      if (p.repeat) f.repeat = p.repeat;
      if (p.priority != null) f.priority = p.priority;
      if (p.list) f.list = p.list;
      if (p.tags.length) {
        f.tags = (f.tags || []).slice();
        p.tags.forEach(function (g) { if (f.tags.indexOf(g) < 0) f.tags.push(g); });
      }
    } else f.title = text;
    if (pick) {
      Object.keys(pick).forEach(function (k) {
        if (pick[k] !== undefined) f[k] = pick[k];
      });
    }
    if (f.due === null) {
      f.time = null;
      f.repeat = null;
    }
    return { fields: f, parsed: p };
  }

  function addTask(text, defaults, ignore, pick, opts) {
    if (!String(text || "").trim()) return null;
    var f = fieldsFrom(text, defaults, ignore, pick).fields;
    var t = change("Add task", function () { return M.addTask(db, f, now()); }, opts);
    return t;
  }

  function toggleTask(id, row) {
    var t = M.task(db, id);
    if (!t || t.deletedAt) return;
    if (t.done) {
      change("Reopen task", function () { M.reopenTask(db, id, now()); });
      return;
    }
    snapshot("Complete task");
    var res = M.completeTask(db, id, now(), today(), weekStart());
    save();
    if (row) {
      row.classList.add("is-checking");
      var box = row.querySelector(".check");
      if (box) box.setAttribute("aria-checked", "true");
    }
    ui.toast(res && res.next ? "Done — next one " + onLabel(res.next) : "Done", "Undo", undo);
    if (row) setTimeout(render, 380);
    else render();
  }

  function trashTask(id) {
    var t = M.task(db, id);
    if (!t) return;
    change("Delete task", function () { M.trashTask(db, id, now()); });
    if (app.selected === id && app.view.kind !== "trash") {
      app.selected = null;
      render();
    }
    ui.toast("Moved to the trash", "Undo", undo);
  }

  function openTask(id, keyboard) {
    app.selected = id;
    render();
    var title = keyboard && document.querySelector(".detail-title");
    if (title) title.focus();
  }

  function closeDetail() {
    var id = app.selected;
    if (!id) return;
    app.selected = null;
    render();
    var back = document.querySelector('[data-fkey="row:' + id + '"]');
    if (back) back.focus({ preventScroll: true });
  }

  /* ── Drag and drop ───────────────────────────────────────────────── */
  // Targets say what they do in data-drop: "row" (a task row in a list),
  // "list:<id>", "due:<iso>", "tag:<name>", "trash", or a prefix a view
  // registered ("day:", "quad:").
  var dropHandlers = {};

  function acceptsTask(target, data) {
    if (data.type !== "task") return false;
    var spec = target.dataset.drop;
    if (spec === "row") return target.dataset.id !== data.id;
    return spec !== "side-list";
  }

  function dropTask(data, target, before) {
    var t = M.task(db, data.id);
    if (!t) return;
    var spec = target.dataset.drop;
    var colon = spec.indexOf(":");
    var kind = colon < 0 ? spec : spec.slice(0, colon), arg = colon < 0 ? "" : spec.slice(colon + 1);
    if (kind === "row") return dropOnRow(t, target, before);
    if (kind === "list") {
      if (t.list === arg) return;
      change("Move task", function () { M.updateTask(db, t.id, { list: arg }, now()); });
      ui.toast("Moved to " + listName(arg), "Undo", undo);
    } else if (kind === "due") {
      change("Reschedule task", function () { M.updateTask(db, t.id, { due: arg }, now()); });
      ui.toast("Moved to " + onLabel(arg), "Undo", undo);
    } else if (kind === "tag") {
      if (t.tags.indexOf(arg) >= 0) return;
      change("Tag task", function () { M.updateTask(db, t.id, { tags: t.tags.concat(arg) }, now()); });
      ui.toast("Tagged #" + arg, "Undo", undo);
    } else if (kind === "trash") {
      trashTask(t.id);
    } else if (dropHandlers[kind]) {
      dropHandlers[kind](t, arg, target);
    }
  }

  // Dropped on a row: take the row's group (its day, priority or list)
  // and, when hand-sorted, its place.
  function dropOnRow(t, row, before) {
    var other = M.task(db, row.dataset.id);
    var group = row.closest("[data-gkind]");
    if (!other || !group) return;
    var cfg = viewCfg(app.view);
    var patch = {}, what = null;
    var gk = group.dataset.gkind;
    if (gk === "day" && t.due !== group.dataset.gdate) {
      patch.due = group.dataset.gdate;
      what = "Moved to " + dateLabel(patch.due);
    } else if (gk === "nodate" && t.due) {
      patch.due = null;
      what = "Date removed";
    } else if (gk === "priority" && t.priority !== +group.dataset.gprio) {
      patch.priority = +group.dataset.gprio;
      what = patch.priority ? M.PRIORITY_NAMES[patch.priority] + " priority" : "No priority";
    } else if (gk === "list" && t.list !== group.dataset.glist) {
      patch.list = group.dataset.glist;
      what = "Moved to " + listName(patch.list);
    }
    var shown = Array.prototype.map.call(document.querySelectorAll("#task-scroll .group-open .task[data-id]"), function (n) {
      return M.task(db, n.dataset.id);
    }).filter(Boolean);
    var beforeId = before ? other.id : null;
    if (!before) {
      var i = shown.indexOf(other);
      beforeId = i >= 0 && shown[i + 1] ? shown[i + 1].id : null;
      if (beforeId === t.id) beforeId = shown[i + 2] ? shown[i + 2].id : null;
    }
    var reorder = cfg.sort === "manual" || !what;
    change(what ? "Move task" : "Reorder tasks", function () {
      if (what) M.updateTask(db, t.id, patch, now());
      if (reorder) M.reorder(db, shown, t.id, beforeId);
    });
    if (reorder && cfg.sort !== "manual") {
      setViewCfg(app.view, { sort: "manual" });
      render();
      ui.toast("Sorted by hand now (change it in the view menu)", "Undo", undo);
    } else if (what) ui.toast(what, "Undo", undo);
  }

  function makeDraggable(node, t) {
    ui.draggable(node, {
      data: function () { return { type: "task", id: t.id }; },
      accepts: acceptsTask,
      drop: dropTask
    });
  }

  /* ── Task rows ───────────────────────────────────────────────────── */
  // o: { drop: is a reorder target, compact, showList, noDate, fkey,
  //      noStage, onCheck, onOpen, extra, drag }
  function taskRow(t, o) {
    o = o || {};
    var cls = "div.task";
    if (t.done) cls += ".is-done";
    if (t.deletedAt) cls += ".is-trashed";
    if (app.selected === t.id) cls += ".is-selected";
    if (o.compact) cls += ".is-compact";
    var row = h(cls, {
      role: "listitem",
      "data-id": t.id,
      "data-drop": o.drop && !t.done ? "row" : null,
      "data-line": o.drop && !t.done ? "" : null
    });
    row.style.setProperty("--list", listColor(t.list));

    var check = h("button.check.p" + t.priority, {
      type: "button",
      role: "checkbox",
      "aria-checked": String(!!t.done),
      "aria-label": t.title || "Untitled task",
      disabled: !!t.deletedAt,
      "data-nodrag": "",
      dataset: { fkey: (o.fkey || "") + "chk:" + t.id },
      onclick: function (e) {
        e.stopPropagation();
        if (o.onCheck) o.onCheck(t, row);
        else toggleTask(t.id, row);
      }
    }, icon("check"));

    var meta = [];
    if (t.stage && !o.noStage) meta.push(h("span.meta.meta-stage.is-" + t.stage, { text: t.stage === "doing" ? "Doing" : "Waiting" }));
    if (t.subtasks.length) {
      var doneSubs = t.subtasks.filter(function (s) { return s.done; }).length;
      meta.push(h("span.meta.meta-subs", { title: doneSubs + " of " + t.subtasks.length + " steps done" }, icon("checklist"), doneSubs + "/" + t.subtasks.length));
    }
    if (t.notes.trim()) meta.push(h("span.meta", { title: "Has notes" }, icon("note")));
    if (focusMinutes[t.id]) meta.push(h("span.meta", { title: plural(focusMinutes[t.id], "minute") + " of focus" }, icon("focus"), focusMinutes[t.id] + "m"));
    t.tags.forEach(function (g) {
      meta.push(h("span.meta.meta-tag", { style: { "--tag": tagColor(g) }, text: "#" + g }));
    });
    if (o.showList) meta.push(h("span.meta.meta-list", null, h("span.dot", { style: { "--c": listColor(t.list) } }), listName(t.list)));

    var when = null;
    if (t.due && !o.noDate) {
      when = h("span.when" + (whenTone(t) ? ".is-" + whenTone(t) : ""), null,
        t.repeat ? icon("repeat") : null,
        h("span", { text: whenLabel(t) }));
    }
    if (t.done && o.doneDay) when = h("span.when", { text: o.doneDay });

    var main = h("button.task-main", {
      type: "button",
      dataset: { fkey: (o.fkey || "") + "row:" + t.id },
      onclick: function (e) {
        if (o.onOpen) o.onOpen(t);
        openTask(t.id, e.detail === 0);
      },
      onkeydown: rowKeys
    },
    h("span.task-line", null, h("span.task-title", { text: t.title || "Untitled" }), when),
    meta.length && !o.compact ? h("span.task-meta", null, meta) : null);

    row.appendChild(check);
    row.appendChild(main);
    if (o.extra) row.appendChild(o.extra);
    if (!t.done && !t.deletedAt && o.drag !== false) makeDraggable(row, t);
    return row;
  }

  function rowKeys(e) {
    var row = e.currentTarget.closest(".task");
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      var all = Array.prototype.slice.call(e.currentTarget.closest(".scroll, .mode, body").querySelectorAll(".task-main"));
      var i = all.indexOf(e.currentTarget) + (e.key === "ArrowDown" ? 1 : -1);
      if (all[i]) all[i].focus();
      e.preventDefault();
    } else if ((e.key === "Delete" || e.key === "Backspace") && row && !row.classList.contains("is-trashed")) {
      var next = row.nextElementSibling || row.previousElementSibling;
      var nextKey = next && next.querySelector(".task-main") ? next.querySelector(".task-main").dataset.fkey : null;
      trashTask(row.dataset.id);
      e.preventDefault();
      if (nextKey) {
        var n = document.querySelector('[data-fkey="' + nextKey + '"]');
        if (n) n.focus();
      }
    }
  }

  var focusMinutes = {};
  function countFocus() {
    focusMinutes = {};
    db.focus.sessions.forEach(function (s) {
      if (s.task) focusMinutes[s.task] = (focusMinutes[s.task] || 0) + s.min;
    });
  }

  /* ── Rail and sidebar ────────────────────────────────────────────── */

  function renderRail() {
    var rail = ui.clear($("rail"));
    MODES.forEach(function (m) {
      var on = app.mode === m.id;
      var b = h("button.rail-btn" + (on ? ".is-on" : ""), {
        type: "button",
        "aria-current": on ? "page" : null,
        dataset: { mode: m.id, fkey: "mode:" + m.id },
        title: m.name,
        onclick: function () {
          if (m.id === "tasks") go(app.lastTaskRoute);
          else go(m.id);
        }
      }, icon(m.icon), h("span.rail-label", { text: m.name }));
      if (m.id === "focus" && views.focus) {
        var badge = views.focus.badge();
        if (badge) b.appendChild(h("span.rail-badge", { text: badge }));
      }
      if (m.id === "tasks") {
        var c = M.counts(db, today());
        if (c.overdue) b.appendChild(h("span.rail-dot", { title: plural(c.overdue, "overdue task") }));
      }
      rail.appendChild(b);
    });
  }

  function sideItem(o) {
    var on = app.mode === "tasks" && app.route === o.route && !app.search;
    var item = h("li.side-item" + (on ? ".is-on" : ""), {
      "data-drop": o.drop || null,
      "data-line": o.line ? "" : null,
      "data-list": o.listId || null
    });
    var link = h("a.side-link", {
      href: "#" + o.route,
      "aria-current": on ? "page" : null,
      dataset: { fkey: "side:" + o.route },
      onclick: function () { app.navOpen = false; }
    },
    o.dot ? h("span.dot.side-dot", { style: { "--c": o.dot } }) : icon(o.icon),
    h("span.side-name", { text: o.name }),
    o.count ? h("span.side-count" + (o.urgent ? ".is-urgent" : ""), { text: String(o.count) }) : null);
    item.appendChild(link);
    if (o.menu) {
      item.appendChild(h("button.side-more", {
        type: "button",
        "aria-label": "Options for " + o.name,
        "data-nodrag": "",
        onclick: function (e) { e.preventDefault(); o.menu(e.currentTarget); }
      }, icon("more")));
    }
    return item;
  }

  function renderSidebar() {
    var side = ui.clear($("sidebar"));
    var td = today();
    var c = M.counts(db, td);
    var smart = h("ul.side-list", { "aria-label": "Smart lists" });
    smart.appendChild(sideItem({ route: "today", name: "Today", icon: "sun", count: c.today, urgent: c.overdue > 0, drop: "due:" + td }));
    smart.appendChild(sideItem({ route: "week", name: "Next 7 Days", icon: "week", count: c.week, drop: "due:" + D.addDays(td, 1) }));
    smart.appendChild(sideItem({ route: "inbox", name: "Inbox", icon: "inbox", count: c.inbox, drop: "list:inbox" }));
    smart.appendChild(sideItem({ route: "all", name: "All tasks", icon: "all", count: c.all }));
    side.appendChild(smart);

    side.appendChild(h("div.side-head", null,
      h("h2", { text: "Lists" }),
      h("button.side-add", { type: "button", "aria-label": "New list", title: "New list", onclick: function () { editList(null); } }, icon("plus"))));
    var lists = h("ul.side-list", { "aria-label": "Lists" });
    db.lists.forEach(function (l) {
      var item = sideItem({
        route: "list/" + l.id, name: l.name, dot: M.COLORS[l.color], count: c.lists[l.id] || 0,
        drop: "list:" + l.id, line: true, listId: l.id,
        menu: function (anchor) { listMenu(anchor, l); }
      });
      ui.draggable(item, {
        data: function () { return { type: "list", id: l.id }; },
        accepts: function (target, data) { return data.type === "list" && target.dataset.list && target.dataset.list !== data.id; },
        drop: function (data, target, before) {
          var ids = db.lists.map(function (x) { return x.id; }).filter(function (x) { return x !== data.id; });
          var at = ids.indexOf(target.dataset.list) + (before ? 0 : 1);
          change("Reorder lists", function () { M.moveList(db, data.id, at); });
        }
      });
      lists.appendChild(item);
    });
    if (!db.lists.length) lists.appendChild(h("li.side-empty", null, h("button.link-btn", { type: "button", onclick: function () { editList(null); } }, "Make a list")));
    side.appendChild(lists);

    var tags = M.tags(db);
    if (tags.length) {
      side.appendChild(h("div.side-head", null, h("h2", { text: "Tags" })));
      var tl = h("ul.side-list", { "aria-label": "Tags" });
      tags.forEach(function (g) {
        tl.appendChild(sideItem({
          route: "tag/" + encodeURIComponent(g.name), name: g.name, dot: tagColor(g.name), count: g.count,
          drop: "tag:" + g.name,
          menu: function (anchor) { tagMenu(anchor, g.name); }
        }));
      });
      side.appendChild(tl);
    }

    var tail = h("ul.side-list.side-tail");
    tail.appendChild(sideItem({ route: "completed", name: "Completed", icon: "done" }));
    tail.appendChild(sideItem({ route: "trash", name: "Trash", icon: "trash", count: c.trash, drop: "trash" }));
    side.appendChild(tail);
  }

  function listMenu(anchor, l) {
    ui.menu(anchor, [
      { label: "Edit list", icon: "edit", run: function () { editList(l); } },
      { label: "Delete list", icon: "trash", danger: true, run: function () { deleteList(l); } }
    ], { label: l.name });
  }

  function deleteList(l) {
    var n = db.tasks.filter(function (t) { return t.list === l.id && !t.deletedAt; }).length;
    ui.confirm({
      title: "Delete “" + l.name + "”?",
      text: n ? "Its " + plural(n, "task") + " will move to the Trash, where you can restore them." : "It has no tasks.",
      ok: "Delete list",
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      change("Delete list", function () { M.deleteList(db, l.id, now()); }, { render: false });
      if (app.view.kind === "list" && app.view.id === l.id) go("inbox");
      else render();
      ui.toast("List deleted", "Undo", undo);
    });
  }

  function tagMenu(anchor, name) {
    ui.menu(anchor, [
      { label: "Rename tag", icon: "edit", run: function () { renameTag(anchor, name); } },
      { label: "Remove tag from all tasks", icon: "trash", danger: true, run: function () {
        change("Remove tag", function () { M.deleteTag(db, name); }, { render: false });
        if (app.view.kind === "tag" && app.view.id === name) go("all");
        else render();
        ui.toast("Removed #" + name, "Undo", undo);
      } }
    ], { label: "#" + name });
  }

  function renameTag(anchor, name) {
    ui.popover(anchor.isConnected ? anchor : document.querySelector(".side-head"), {
      cls: "pop-form",
      label: "Rename tag",
      build: function (pop, api) {
        var input = h("input.field-input", { type: "text", value: name, "aria-label": "Tag name", autofocus: true, maxlength: "60" });
        var form = h("form", {
          onsubmit: function (e) {
            e.preventDefault();
            var to = M.cleanTag(input.value);
            api.close(true);
            if (!to || to === name) return;
            change("Rename tag", function () { M.renameTag(db, name, to); }, { render: false });
            if (app.view.kind === "tag" && app.view.id === name) go("tag/" + encodeURIComponent(to));
            else render();
          }
        }, h("label.pop-label", { text: "Rename #" + name }), input, h("div.pop-actions", null, h("button.btn.btn-pink.btn-xs", { type: "submit" }, "Rename")));
        pop.appendChild(form);
        setTimeout(function () { input.select(); }, 0);
      }
    });
  }

  /* ── List editor ─────────────────────────────────────────────────── */
  var editingList = null;

  function editList(l) {
    editingList = l;
    var dlg = $("dlg-list");
    $("list-title").textContent = l ? "Edit list" : "New list";
    $("list-ok").textContent = l ? "Save" : "Create list";
    $("list-name").value = l ? l.name : "";
    var colors = ui.clear($("list-colors"));
    var current = l ? l.color : M.COLOR_KEYS[db.lists.length % M.COLOR_KEYS.length];
    M.COLOR_KEYS.forEach(function (k) {
      colors.appendChild(h("label.swatch", { style: { "--c": M.COLORS[k] }, title: k },
        h("input", { type: "radio", name: "list-color", value: k, checked: k === current, "aria-label": k }),
        h("span")));
    });
    dlg.showModal();
    $("list-name").focus();
  }

  function saveList(e) {
    e.preventDefault();
    var name = $("list-name").value.trim();
    if (!name) {
      $("list-name").focus();
      return;
    }
    var picked = document.querySelector('input[name="list-color"]:checked');
    var color = picked ? picked.value : "blue";
    $("dlg-list").close();
    if (editingList) {
      var id = editingList.id;
      change("Edit list", function () { M.updateList(db, id, { name: name, color: color }); });
    } else {
      var l = change("New list", function () { return M.addList(db, name, color); }, { render: false });
      go("list/" + l.id);
      setTimeout(function () { $("qa-input").focus(); }, 0);
    }
  }

  /* ── Quick add ───────────────────────────────────────────────────── */
  var qa = { ignore: {}, pick: {} };

  function resetQuickAdd() {
    qa = { ignore: {}, pick: {} };
    renderChips();
  }

  function qaDefaults() {
    var v = app.view, f = {};
    if (v.kind === "today" || v.kind === "week") f.due = today();
    if (v.kind === "list") f.list = v.id;
    if (v.kind === "tag") f.tags = [v.id];
    return f;
  }

  function renderChips() {
    var box = $("qa-chips");
    if (!box) return;
    ui.clear(box);
    var text = $("qa-input").value;
    if (!text.trim() && !Object.keys(qa.pick).length) {
      box.hidden = true;
      return;
    }
    var res = fieldsFrom(text, qaDefaults(), qa.ignore, qa.pick);
    var f = res.fields, p = res.parsed;
    var chips = [];
    function chip(kind, ico, label, cls, picked) {
      chips.push(h("span.qa-chip" + (cls ? "." + cls : ""), null,
        icon(ico),
        h("span", { text: label }),
        h("button", {
          type: "button",
          "aria-label": "Don't use " + label,
          onclick: function () {
            if (picked) picked.forEach(function (k) { delete qa.pick[k]; });
            else (Array.isArray(kind) ? kind : [kind]).forEach(function (k) { qa.ignore[k] = true; });
            renderChips();
            $("qa-input").focus();
          }
        }, icon("x"))));
    }
    var datePicked = "due" in qa.pick;
    if ((p.found.date || p.found.time || datePicked) && f.due) {
      chip(["date", "time"], "calendar", whenLabel({ due: f.due, time: f.time }), whenTone({ due: f.due, time: f.time }) === "late" ? "is-late" : "", datePicked ? ["due", "time", "repeat"] : null);
    } else if (datePicked && !f.due) chip(null, "calendar", "No date", "", ["due", "time", "repeat"]);
    if ((p.found.repeat || (datePicked && f.repeat)) && f.repeat) chip("repeat", "repeat", D.describeRepeat(f.repeat, weekStart()), "", datePicked ? ["repeat"] : null);
    if ((p.found.priority || "priority" in qa.pick) && f.priority != null) chip("priority", "flag", f.priority ? M.PRIORITY_NAMES[f.priority] : "No priority", "p" + f.priority, "priority" in qa.pick ? ["priority"] : null);
    if ((p.found.list || "list" in qa.pick) && f.list) chip("list", "list", listName(f.list), "", "list" in qa.pick ? ["list"] : null);
    if (p.found.tag) p.tags.forEach(function (g) { chip("tag", "tag", "#" + g, ""); });
    box.hidden = !chips.length;
    chips.forEach(function (c) { box.appendChild(c); });
  }

  function submitQuickAdd(e) {
    e.preventDefault();
    var input = $("qa-input");
    var text = input.value;
    if (!text.trim()) return;
    var t = addTask(text, qaDefaults(), qa.ignore, qa.pick);
    input.value = "";
    resetQuickAdd();
    input.focus();
    if (!t) return;
    var vt = M.viewTasks(db, app.view, today());
    if (vt.open.indexOf(t) < 0) {
      var where = listName(t.list) + (t.due ? ", " + whenLabel(t) : "");
      ui.toast("Added to " + where, "Open", function () { openTask(t.id, true); });
    }
  }

  function qaPickDate(e) {
    var text = $("qa-input").value;
    var f = fieldsFrom(text, qaDefaults(), qa.ignore, qa.pick).fields;
    P.date(e.currentTarget, {
      value: { due: f.due, time: f.time, repeat: f.repeat },
      today: today(), weekStart: weekStart(), h12: h12(), dayFirst: DAY_FIRST,
      onChange: function (v) {
        qa.pick.due = v.due;
        qa.pick.time = v.time;
        qa.pick.repeat = v.repeat;
        renderChips();
      }
    });
  }

  function qaPickPriority(e) {
    var f = fieldsFrom($("qa-input").value, qaDefaults(), qa.ignore, qa.pick).fields;
    P.priority(e.currentTarget, f.priority || 0, function (p) {
      qa.pick.priority = p;
      renderChips();
      $("qa-input").focus();
    });
  }

  function qaPickList(e) {
    var f = fieldsFrom($("qa-input").value, qaDefaults(), qa.ignore, qa.pick).fields;
    P.list(e.currentTarget, db, f.list || "inbox", function (id) {
      qa.pick.list = id;
      renderChips();
      $("qa-input").focus();
    });
  }

  /* ── Task list ───────────────────────────────────────────────────── */

  var EMPTY = {
    today: ["Nothing due today", "Enjoy the free time, or add something above."],
    week: ["A clear week ahead", "Tasks with a date in the next seven days show up here."],
    inbox: ["Inbox zero", "Tasks without a list land here."],
    all: ["No open tasks", "Add one above."],
    list: ["No tasks yet", "Add one above, or drag one onto this list."],
    tag: ["Nothing tagged", "Add a task with this tag above."],
    search: ["No matches", "Try fewer or different words."],
    completed: ["Nothing completed yet", "Ticked-off tasks gather here."],
    trash: ["The trash is empty", "Deleted tasks wait here until you empty it."]
  };

  function groupLabel(g, view) {
    var td = today();
    switch (g.key) {
      case "overdue": return "Overdue";
      case "today": return "Today";
      case "tomorrow": return "Tomorrow";
      case "next": return "Next 7 days";
      case "later": return "Later";
      case "nodate": return "No date";
      case "all": return "Tasks";
    }
    if (g.kind === "day") {
      var n = D.diff(td, g.date);
      var long = D.longLabel(g.date, { dayFirst: DAY_FIRST });
      return n === 0 ? "Today · " + long : n === 1 ? "Tomorrow · " + long : long;
    }
    if (g.kind === "priority") return g.priority ? M.PRIORITY_NAMES[g.priority] + " priority" : "No priority";
    if (g.kind === "list") return listName(g.list);
    return view.kind;
  }

  function renderTasksMode() {
    var v = app.view;
    var cfg = viewCfg(v);
    var vt = M.viewTasks(db, v, today());
    $("view-title").textContent = viewName(v);
    var count = vt.open.length;
    $("view-count").textContent = v.kind === "completed" ? String(vt.done.length) : count ? String(count) : "";
    var editable = v.kind !== "completed" && v.kind !== "trash" && v.kind !== "search";
    $("quickadd").hidden = !editable;
    $("btn-view-menu").hidden = v.kind === "trash";
    $("btn-empty-trash").hidden = v.kind !== "trash" || !vt.open.length;
    var dot = $("view-dot");
    dot.hidden = v.kind !== "list";
    if (v.kind === "list") dot.style.setProperty("--c", listColor(v.id));
    $("qa-input").placeholder = v.kind === "today" ? "Add a task for today" : "Add a task to " + viewName(v);

    var strip = $("habit-strip");
    if (v.kind === "today" && views.habits) views.habits.strip(strip);
    else strip.hidden = true;

    var scroll = ui.clear($("task-scroll"));
    var body = h("div.task-body");
    scroll.appendChild(body);

    if (v.kind === "completed") return renderCompleted(body, vt.done);
    if (v.kind === "trash") return renderTrash(body, vt.open);

    var groups = M.groupTasks(db, vt.open, v, cfg.group, cfg.sort, today());
    groups.forEach(function (g) {
      var closed = !!cfg.closed[g.key];
      var sec = h("section.group" + (closed ? "" : ".group-open"), {
        "data-gkind": g.kind,
        "data-gdate": g.date || null,
        "data-gprio": g.priority != null ? String(g.priority) : null,
        "data-glist": g.list || null
      });
      if (cfg.group !== "none") {
        var head = h("div.group-head" + (g.key === "overdue" ? ".is-late" : ""), null,
          h("button.group-toggle", {
            type: "button",
            "aria-expanded": String(!closed),
            dataset: { fkey: "group:" + g.key },
            onclick: function () {
              var c = Object.assign({}, cfg.closed);
              if (closed) delete c[g.key];
              else c[g.key] = true;
              setViewCfg(v, { closed: c });
              render();
            }
          }, icon("down", "group-chev"), h("span", { text: groupLabel(g, v) }), h("span.group-count", { text: String(g.tasks.length) })));
        if (g.key === "overdue" && v.kind !== "week") {
          head.appendChild(h("button.link-btn.group-action", {
            type: "button",
            onclick: function () {
              var ids = g.tasks.map(function (t) { return t.id; });
              change("Move overdue tasks", function () {
                ids.forEach(function (id) { M.updateTask(db, id, { due: today() }, now()); });
              });
              ui.toast("Moved " + plural(ids.length, "task") + " to today", "Undo", undo);
            }
          }, "Move to today"));
        }
        sec.appendChild(head);
      }
      if (!closed) {
        var ul = h("div.task-list", { role: "list" });
        g.tasks.forEach(function (t) {
          ul.appendChild(taskRow(t, { drop: true, showList: v.kind !== "list" && t.list !== "inbox" }));
        });
        sec.appendChild(ul);
      }
      body.appendChild(sec);
    });

    if (!vt.open.length) body.appendChild(emptyState(v.kind));

    if (vt.done.length) {
      var open = !!db.prefs.doneOpen[viewKey(v)];
      var sec = h("section.group.group-done");
      sec.appendChild(h("div.group-head", null, h("button.group-toggle", {
        type: "button",
        "aria-expanded": String(open),
        dataset: { fkey: "group:done" },
        onclick: function () {
          db.prefs.doneOpen[viewKey(v)] = !open;
          save();
          render();
        }
      }, icon("down", "group-chev"), h("span", { text: "Completed" }), h("span.group-count", { text: String(vt.done.length) }))));
      if (open) {
        var list = h("div.task-list", { role: "list" });
        vt.done.slice(0, app.doneLimit).forEach(function (t) {
          list.appendChild(taskRow(t, { showList: v.kind !== "list" && t.list !== "inbox" }));
        });
        sec.appendChild(list);
        if (vt.done.length > app.doneLimit) sec.appendChild(moreButton(vt.done.length - app.doneLimit));
      }
      body.appendChild(sec);
    }
  }

  function moreButton(left) {
    return h("button.link-btn.show-more", {
      type: "button",
      onclick: function () {
        app.doneLimit += 100;
        render();
      }
    }, "Show " + Math.min(left, 100) + " more");
  }

  function emptyState(kind) {
    var e = EMPTY[kind] || EMPTY.all;
    return h("div.empty", null,
      h("div.empty-art", { "aria-hidden": "true" }, icon(kind === "trash" ? "trash" : kind === "search" ? "search" : kind === "completed" ? "done" : "check")),
      h("p.empty-title", { text: e[0] }),
      h("p.empty-text", { text: e[1] }));
  }

  function renderCompleted(body, done) {
    if (!done.length) {
      body.appendChild(emptyState("completed"));
      return;
    }
    var byDay = [], index = {};
    done.slice(0, app.doneLimit).forEach(function (t) {
      var d = M.dayOf(t.doneAt);
      if (!index[d]) {
        index[d] = { day: d, tasks: [] };
        byDay.push(index[d]);
      }
      index[d].tasks.push(t);
    });
    byDay.forEach(function (g) {
      var n = D.diff(g.day, today());
      var label = n === 0 ? "Today" : n === 1 ? "Yesterday" : D.longLabel(g.day, { dayFirst: DAY_FIRST, year: g.day.slice(0, 4) !== today().slice(0, 4) });
      var sec = h("section.group.group-open");
      sec.appendChild(h("div.group-head", null, h("span.group-plain", null, h("span", { text: label }), h("span.group-count", { text: String(g.tasks.length) }))));
      var list = h("div.task-list", { role: "list" });
      g.tasks.forEach(function (t) { list.appendChild(taskRow(t, { showList: true })); });
      sec.appendChild(list);
      body.appendChild(sec);
    });
    if (done.length > app.doneLimit) body.appendChild(moreButton(done.length - app.doneLimit));
  }

  function renderTrash(body, trashed) {
    if (!trashed.length) {
      body.appendChild(emptyState("trash"));
      return;
    }
    body.appendChild(h("p.trash-note", { text: "Deleted tasks stay here until you delete them for good or empty the trash." }));
    var list = h("div.task-list", { role: "list" });
    trashed.forEach(function (t) {
      list.appendChild(taskRow(t, {
        showList: true,
        extra: h("span.row-actions", null,
          h("button.icon-btn.icon-btn-sm", { type: "button", title: "Restore", "aria-label": "Restore " + (t.title || "task"), "data-nodrag": "", onclick: function () { restoreTask(t.id); } }, icon("restore")),
          h("button.icon-btn.icon-btn-sm", { type: "button", title: "Delete forever", "aria-label": "Delete " + (t.title || "task") + " forever", "data-nodrag": "", onclick: function () { purgeTask(t.id); } }, icon("x")))
      }));
    });
    body.appendChild(list);
  }

  function restoreTask(id) {
    change("Restore task", function () { M.restoreTask(db, id); });
    var t = M.task(db, id);
    ui.toast("Restored to " + listName(t ? t.list : "inbox"), "Undo", undo);
  }

  function purgeTask(id) {
    if (app.selected === id) app.selected = null;
    change("Delete task forever", function () { M.purgeTask(db, id); });
    ui.toast("Deleted for good", "Undo", undo);
  }

  function emptyTrash() {
    var n = db.tasks.filter(function (t) { return t.deletedAt; }).length;
    ui.confirm({ title: "Empty the trash?", text: plural(n, "task") + " will be deleted for good.", ok: "Empty trash", danger: true }).then(function (ok) {
      if (!ok) return;
      if (app.selected && (M.task(db, app.selected) || {}).deletedAt) app.selected = null;
      change("Empty trash", function () { M.emptyTrash(db); });
      ui.toast("Trash emptied", "Undo", undo);
    });
  }

  function viewMenu(e) {
    var v = app.view, cfg = viewCfg(v);
    var groups = [["date", "Date"], ["priority", "Priority"], ["list", "List"], ["none", "Nothing"]];
    if (v.kind === "list") groups = groups.filter(function (g) { return g[0] !== "list"; });
    var items = [{ heading: "Group by" }];
    groups.forEach(function (g) {
      items.push({ label: g[1], checked: cfg.group === g[0], run: function () { setViewCfg(v, { group: g[0], closed: {} }); render(); } });
    });
    items.push("-", { heading: "Sort by" });
    [["date", "Date"], ["priority", "Priority"], ["title", "Title"], ["manual", "By hand (drag)"]].forEach(function (s) {
      items.push({ label: s[1], checked: cfg.sort === s[0], run: function () { setViewCfg(v, { sort: s[0] }); render(); } });
    });
    if (v.kind === "list") {
      var l = M.list(db, v.id);
      items.push("-", { label: "Edit list", icon: "edit", run: function () { editList(l); } },
        { label: "Delete list", icon: "trash", danger: true, run: function () { deleteList(l); } });
    }
    ui.menu(e.currentTarget, items, { align: "end", label: "View options" });
  }

  /* ── Task details ────────────────────────────────────────────────── */

  function renderDetail() {
    var pane = $("detail");
    var t = app.selected ? M.task(db, app.selected) : null;
    if (t && t.deletedAt && app.view.kind !== "trash" && app.mode === "tasks") t = null;
    document.body.classList.toggle("has-detail", !!t);
    if (!t) {
      app.selected = null;
      pane.hidden = true;
      ui.clear(pane);
      return;
    }
    var focusKey = document.activeElement && pane.contains(document.activeElement) ? document.activeElement.dataset.fkey : null;
    var caret = focusKey && document.activeElement.selectionStart != null ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
    ui.clear(pane);
    pane.hidden = false;
    var ro = !!t.deletedAt;

    function patch(label, p, key) {
      change(label, function () { M.updateTask(db, t.id, p, now()); }, { key: key });
    }

    // Head: done, date, priority, menu, close
    var check = h("button.check.check-lg.p" + t.priority, {
      type: "button", role: "checkbox", "aria-checked": String(t.done), "aria-label": "Done", disabled: ro,
      dataset: { fkey: "d-check" },
      onclick: function () { toggleTask(t.id); }
    }, icon("check"));
    var dateBtn = h("button.d-date" + (whenTone(t) ? ".is-" + whenTone(t) : ""), {
      type: "button", disabled: ro, dataset: { fkey: "d-date" },
      onclick: function (e) {
        P.date(e.currentTarget, {
          value: { due: t.due, time: t.time, repeat: t.repeat },
          today: today(), weekStart: weekStart(), h12: h12(), dayFirst: DAY_FIRST,
          onChange: function (v) { patch("Change date", v, "date:" + t.id); }
        });
      }
    }, icon("calendar"), h("span", { text: t.due ? whenLabel(t) : "Add date" }), t.repeat ? icon("repeat") : null);
    var prioBtn = h("button.icon-btn.d-prio.p" + t.priority, {
      type: "button", disabled: ro, "aria-label": "Priority: " + M.PRIORITY_NAMES[t.priority], title: "Priority",
      dataset: { fkey: "d-prio" },
      onclick: function (e) { P.priority(e.currentTarget, t.priority, function (p) { patch("Change priority", { priority: p }); }); }
    }, icon("flag"));
    var moreBtn = h("button.icon-btn", {
      type: "button", "aria-label": "More", title: "More", dataset: { fkey: "d-more" },
      onclick: function (e) { detailMenu(e.currentTarget, t); }
    }, icon("more"));
    var closeBtn = h("button.icon-btn.d-close", { type: "button", "aria-label": "Close details", title: "Close", onclick: closeDetail }, icon("x"));
    var backBtn = h("button.icon-btn.d-back", { type: "button", "aria-label": "Back", onclick: closeDetail }, icon("left"));
    pane.appendChild(h("div.detail-head", null, backBtn, check, dateBtn, h("span.spacer"), prioBtn, moreBtn, closeBtn));

    var body = h("div.detail-body.scroll");
    if (ro) {
      body.appendChild(h("div.d-banner", null,
        h("span", { text: "This task is in the trash." }),
        h("button.btn.btn-ghost.btn-xs", { type: "button", onclick: function () { restoreTask(t.id); } }, "Restore")));
    }
    if (t.repeatOf && t.done) body.appendChild(h("p.d-note", null, icon("repeat"), "One completed time of a repeating task"));

    var title = h("textarea.detail-title", {
      rows: "1", placeholder: "What needs doing?", "aria-label": "Title", readonly: ro, maxlength: "500",
      dataset: { fkey: "d-title" },
      oninput: function () {
        var v = title.value.replace(/[\r\n]+/g, " ");
        if (v !== title.value) title.value = v;
        change("Edit title", function () { M.updateTask(db, t.id, { title: v }, now()); }, { key: "title:" + t.id, keepDetail: true });
      },
      onkeydown: function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          notes.focus();
        }
      }
    });
    title.value = t.title;
    body.appendChild(title);

    var notes = h("textarea.detail-notes", {
      rows: "2", placeholder: "Notes", "aria-label": "Notes", readonly: ro, maxlength: "20000",
      dataset: { fkey: "d-notes" },
      oninput: function () {
        change("Edit notes", function () { M.updateTask(db, t.id, { notes: notes.value }, now()); }, { key: "notes:" + t.id, keepDetail: true });
      }
    });
    notes.value = t.notes;
    body.appendChild(notes);

    body.appendChild(subtaskEditor(t, ro));
    body.appendChild(tagEditor(t, ro));
    pane.appendChild(body);

    var foc = M.taskFocus(db, t.id);
    pane.appendChild(h("div.detail-foot", null,
      h("button.d-list", {
        type: "button", disabled: ro, dataset: { fkey: "d-list" },
        onclick: function (e) {
          P.list(e.currentTarget, db, t.list, function (id) {
            if (id === t.list) return;
            patch("Move task", { list: id });
            ui.toast("Moved to " + listName(id), "Undo", undo);
          });
        }
      }, h("span.dot", { style: { "--c": listColor(t.list) } }), h("span", { text: listName(t.list) }), icon("down")),
      h("span.spacer"),
      foc.count ? h("span.d-stat", { title: "Focus sessions" }, icon("focus"), plural(foc.count, "session") + ", " + foc.min + " min") : null,
      !ro && !t.done && views.focus ? h("button.btn.btn-ghost.btn-xs", { type: "button", onclick: function () { views.focus.startFor(t.id); } }, icon("play"), "Focus") : null));

    ui.autoGrow(title);
    ui.autoGrow(notes);
    if (focusKey) {
      var again = pane.querySelector('[data-fkey="' + focusKey + '"]');
      if (again) {
        again.focus({ preventScroll: true });
        if (caret && again.setSelectionRange) try { again.setSelectionRange(caret[0], caret[1]); } catch (e) { /* not a text field */ }
      }
    }
  }

  function subtaskEditor(t, ro) {
    var done = t.subtasks.filter(function (s) { return s.done; }).length;
    var box = h("section.subtasks", { "aria-label": "Checklist" });
    if (t.subtasks.length) {
      box.appendChild(h("div.sub-head", null, icon("checklist"), h("span", { text: "Checklist" }), h("span.sub-count", { text: done + "/" + t.subtasks.length }),
        h("span.sub-bar", { "aria-hidden": "true" }, h("span", { style: { width: (100 * done / t.subtasks.length) + "%" } }))));
    }
    function setSubs(label, fn, key) {
      change(label, function () {
        var subs = JSON.parse(JSON.stringify(t.subtasks));
        fn(subs);
        M.updateTask(db, t.id, { subtasks: subs }, now());
      }, { key: key });
    }
    t.subtasks.forEach(function (s, i) {
      var input = h("input.sub-input" + (s.done ? ".is-done" : ""), {
        type: "text", value: s.title, readonly: ro, "aria-label": "Step " + (i + 1), maxlength: "500",
        dataset: { fkey: "sub:" + s.id },
        oninput: function () {
          change("Edit step", function () {
            var subs = JSON.parse(JSON.stringify(t.subtasks));
            subs[i].title = input.value;
            M.updateTask(db, t.id, { subtasks: subs }, now());
          }, { key: "sub:" + s.id, keepDetail: true });
        },
        onkeydown: function (e) {
          if (e.key === "Enter") {
            e.preventDefault();
            setSubs("Add step", function (subs) { subs.splice(i + 1, 0, { id: M.uid(), title: "", done: false }); });
            var inputs = document.querySelectorAll(".sub-input");
            if (inputs[i + 1]) inputs[i + 1].focus();
          } else if (e.key === "Backspace" && !input.value) {
            e.preventDefault();
            setSubs("Remove step", function (subs) { subs.splice(i, 1); });
            var left = document.querySelectorAll(".sub-input");
            var prev = left[Math.max(0, i - 1)] || $("sub-new");
            if (prev) prev.focus();
          } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            var all = document.querySelectorAll(".sub-input, #sub-new");
            var n = all[i + (e.key === "ArrowDown" ? 1 : -1)];
            if (n) {
              e.preventDefault();
              n.focus();
            }
          }
        }
      });
      box.appendChild(h("div.sub", null,
        h("button.check.check-sm", {
          type: "button", role: "checkbox", "aria-checked": String(s.done), "aria-label": s.title || "Step " + (i + 1), disabled: ro,
          dataset: { fkey: "subchk:" + s.id },
          onclick: function () { setSubs(s.done ? "Untick step" : "Tick step", function (subs) { subs[i].done = !subs[i].done; }); }
        }, icon("check")),
        input,
        ro ? null : h("button.sub-del", {
          type: "button", "aria-label": "Remove step", title: "Remove",
          onclick: function () { setSubs("Remove step", function (subs) { subs.splice(i, 1); }); }
        }, icon("x"))));
    });
    if (!ro) {
      var add = h("input.sub-input.sub-new", {
        type: "text", id: "sub-new", placeholder: t.subtasks.length ? "Add a step" : "Add a checklist step", "aria-label": "Add a step", maxlength: "500",
        dataset: { fkey: "sub-new" },
        onkeydown: function (e) {
          if (e.key === "Enter" && add.value.trim()) {
            e.preventDefault();
            var title = add.value.trim();
            setSubs("Add step", function (subs) { subs.push({ id: M.uid(), title: title, done: false }); });
            var fresh = $("sub-new");
            if (fresh) fresh.focus();
          } else if (e.key === "Backspace" && !add.value && t.subtasks.length) {
            var all = document.querySelectorAll(".sub-input:not(.sub-new)");
            if (all.length) {
              e.preventDefault();
              all[all.length - 1].focus();
            }
          }
        }
      });
      box.appendChild(h("div.sub.sub-adder", null, icon("plus"), add));
    }
    return box;
  }

  function tagEditor(t, ro) {
    var box = h("div.d-tags", { "aria-label": "Tags" });
    t.tags.forEach(function (g) {
      box.appendChild(h("span.tag-chip", { style: { "--tag": tagColor(g) } },
        h("span", { text: "#" + g }),
        ro ? null : h("button", {
          type: "button", "aria-label": "Remove tag " + g,
          onclick: function () {
            change("Remove tag", function () { M.updateTask(db, t.id, { tags: t.tags.filter(function (x) { return x !== g; }) }, now()); });
          }
        }, icon("x"))));
    });
    if (!ro) {
      var dl = h("datalist", { id: "tag-options" }, M.tags(db).filter(function (g) { return t.tags.indexOf(g.name) < 0; }).map(function (g) {
        return h("option", { value: g.name });
      }));
      var input = h("input.tag-input", {
        type: "text", placeholder: t.tags.length ? "Add tag" : "Add a tag", list: "tag-options", "aria-label": "Add a tag", maxlength: "60",
        dataset: { fkey: "d-tag" },
        onkeydown: function (e) {
          if ((e.key === "Enter" || e.key === "," || e.key === " ") && input.value.trim()) {
            e.preventDefault();
            var g = M.cleanTag(input.value);
            if (g && t.tags.indexOf(g) < 0) change("Add tag", function () { M.updateTask(db, t.id, { tags: t.tags.concat(g) }, now()); });
            else input.value = "";
          } else if (e.key === "Backspace" && !input.value && t.tags.length) {
            change("Remove tag", function () { M.updateTask(db, t.id, { tags: t.tags.slice(0, -1) }, now()); });
          }
        },
        onchange: function () {
          var g = M.cleanTag(input.value);
          if (g && t.tags.indexOf(g) < 0) change("Add tag", function () { M.updateTask(db, t.id, { tags: t.tags.concat(g) }, now()); });
        }
      });
      box.appendChild(h("span.tag-add", null, icon("tag"), input, dl));
    }
    return box;
  }

  function detailMenu(anchor, t) {
    var items = [];
    if (t.deletedAt) {
      items.push({ label: "Restore", icon: "restore", run: function () { restoreTask(t.id); } });
      items.push({ label: "Delete forever", icon: "x", danger: true, run: function () { purgeTask(t.id); } });
    } else {
      if (!t.done && views.focus) items.push({ label: "Start focus", icon: "focus", run: function () { views.focus.startFor(t.id); } });
      if (t.repeat && !t.done) {
        items.push({ label: "Skip this time", icon: "arrow", run: function () {
          var next = change("Skip once", function () { return M.skipOccurrence(db, t.id, today(), weekStart()); });
          ui.toast("Skipped — next one " + onLabel(next), "Undo", undo);
        } });
      }
      items.push({ label: "Duplicate", icon: "copy", run: function () {
        var c = change("Duplicate task", function () { return M.duplicateTask(db, t.id, now()); });
        if (c) openTask(c.id);
        ui.toast("Duplicated", "Undo", undo);
      } });
      items.push("-");
      items.push({ label: "Delete", icon: "trash", danger: true, run: function () { trashTask(t.id); } });
    }
    ui.menu(anchor, items, { align: "end", label: "Task options" });
  }

  /* ── Search ──────────────────────────────────────────────────────── */

  // Searching shows results in place of the current view; the URL keeps
  // the view, so clearing the search goes straight back to it.
  function onSearch() {
    var q = $("search").value;
    if (q.trim()) {
      app.search = q;
      app.mode = "tasks";
      app.view = { kind: "search", q: q };
      app.route = "search";
      render();
    } else clearSearch();
  }

  function clearSearch() {
    if (!app.search) return;
    app.search = "";
    $("search").value = "";
    applyRoute();
  }

  function renderSearchResults() {
    var v = app.view;
    var vt = M.viewTasks(db, v, today());
    $("view-title").textContent = "Search";
    $("view-count").textContent = vt.open.length + vt.done.length ? String(vt.open.length + vt.done.length) : "";
    $("view-dot").hidden = true;
    $("quickadd").hidden = true;
    $("btn-view-menu").hidden = true;
    $("btn-empty-trash").hidden = true;
    $("habit-strip").hidden = true;
    var scroll = ui.clear($("task-scroll"));
    var body = h("div.task-body");
    scroll.appendChild(body);
    if (!vt.open.length && !vt.done.length) {
      body.appendChild(emptyState("search"));
      return;
    }
    var groups = M.groupTasks(db, vt.open, v, "list", "date", today());
    groups.forEach(function (g) {
      var sec = h("section.group.group-open", { "data-gkind": "list", "data-glist": g.list });
      sec.appendChild(h("div.group-head", null, h("span.group-plain", null, h("span.dot", { style: { "--c": listColor(g.list) } }), h("span", { text: listName(g.list) }), h("span.group-count", { text: String(g.tasks.length) }))));
      var list = h("div.task-list", { role: "list" });
      g.tasks.forEach(function (t) { list.appendChild(taskRow(t, {})); });
      sec.appendChild(list);
      body.appendChild(sec);
    });
    if (vt.done.length) {
      var sec = h("section.group.group-open.group-done");
      sec.appendChild(h("div.group-head", null, h("span.group-plain", null, h("span", { text: "Completed" }), h("span.group-count", { text: String(vt.done.length) }))));
      var list = h("div.task-list", { role: "list" });
      vt.done.slice(0, 50).forEach(function (t) { list.appendChild(taskRow(t, { showList: true })); });
      sec.appendChild(list);
      body.appendChild(sec);
    }
  }

  /* ── Settings ────────────────────────────────────────────────────── */

  function settingsMenu(e) {
    var ws = weekStart(), twelve = h12();
    ui.menu(e.currentTarget, [
      { heading: "Week starts on" },
      { label: "Sunday", checked: ws === 0, run: function () { setPref("weekStart", 0); } },
      { label: "Monday", checked: ws === 1, run: function () { setPref("weekStart", 1); } },
      { label: "Saturday", checked: ws === 6, run: function () { setPref("weekStart", 6); } },
      "-",
      { heading: "Clock" },
      { label: "12-hour (5pm)", checked: twelve, run: function () { setPref("h12", true); } },
      { label: "24-hour (17:00)", checked: !twelve, run: function () { setPref("h12", false); } },
      "-",
      { label: "Save a backup file", icon: "download", run: exportBackup },
      { label: "Restore from a backup…", icon: "upload", run: function () { $("import-file").click(); } },
      { label: "Keyboard shortcuts", icon: "keyboard", hint: "?", run: function () { $("dlg-keys").showModal(); } },
      "-",
      { label: "Erase everything…", icon: "trash", danger: true, run: eraseAll }
    ], { align: "end", label: "Settings" });
  }

  function setPref(k, v) {
    db.prefs[k] = v;
    save();
    render();
  }

  function exportBackup() {
    saveNow();
    var data = JSON.parse(JSON.stringify(db));
    data.focus.timer = null;
    data.app = "tututodo";
    data.exported = new Date(now()).toISOString();
    var blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
    var a = h("a", { href: URL.createObjectURL(blob), download: "tututodo-" + today() + ".json" });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
    ui.toast("Backup saved: " + plural(db.tasks.length, "task") + ", " + plural(db.habits.length, "habit"));
  }

  function importBackup(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var raw;
      try {
        raw = JSON.parse(reader.result);
      } catch (e) {
        ui.toast("That file isn't a Tututodo backup.");
        return;
      }
      if (!raw || typeof raw !== "object" || (!Array.isArray(raw.tasks) && !Array.isArray(raw.habits))) {
        ui.toast("That file isn't a Tututodo backup.");
        return;
      }
      var next = M.normalize(raw);
      ui.confirm({
        title: "Replace everything with this backup?",
        text: "It has " + plural(next.tasks.length, "task") + ", " + plural(next.lists.length, "list") + " and " + plural(next.habits.length, "habit") + ". What's here now is replaced (Undo brings it back).",
        ok: "Restore backup"
      }).then(function (ok) {
        if (!ok) return;
        var timer = db.focus.timer;
        snapshot("Restore backup");
        db = next;
        db.focus.timer = timer;
        app.selected = null;
        save();
        go("today");
        render();
        ui.toast("Backup restored", "Undo", undo);
      });
    };
    reader.readAsText(file);
  }

  function eraseAll() {
    ui.confirm({
      title: "Erase everything?",
      text: "Every task, list, habit and focus session in this browser is deleted. Save a backup first if you might want them back.",
      ok: "Erase everything",
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      snapshot("Erase everything");
      var prefs = db.prefs;
      db = M.empty();
      db.prefs = prefs;
      app.selected = null;
      if (views.focus) views.focus.sync();
      save();
      go("today");
      ui.toast("Everything erased", "Undo", undo);
    });
  }

  /* ── Render ──────────────────────────────────────────────────────── */
  var rendering = false;

  function render(opts) {
    opts = opts || {};
    if (rendering) return;
    rendering = true;
    try {
      var active = document.activeElement;
      var focusKey = active && active.dataset ? active.dataset.fkey : null;
      countFocus();
      var shell = $("shell");
      shell.dataset.mode = app.mode;
      shell.classList.toggle("nav-open", app.navOpen);
      $("scrim").hidden = !app.navOpen;
      $("btn-nav").setAttribute("aria-expanded", String(app.navOpen));
      MODES.forEach(function (m) { $("mode-" + m.id).hidden = app.mode !== m.id; });
      renderRail();
      renderSidebar();
      if (app.mode === "tasks") {
        if (app.view.kind === "search") renderSearchResults();
        else renderTasksMode();
      } else if (views[app.mode]) views[app.mode].render();
      if (!opts.keepDetail) renderDetail();
      document.title = (views.focus && views.focus.titlePrefix() || "") + (app.mode === "tasks" ? viewName(app.view) : MODES.filter(function (m) { return m.id === app.mode; })[0].name) + " — Tututodo";
      if (focusKey && (!document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected)) {
        var again = document.querySelector('[data-fkey="' + focusKey.replace(/"/g, '\\"') + '"]');
        if (again) again.focus({ preventScroll: true });
      }
    } finally {
      rendering = false;
    }
  }

  /* ── Keys ────────────────────────────────────────────────────────── */

  function focusQuickAdd() {
    if (app.mode !== "tasks" || app.view.kind === "completed" || app.view.kind === "trash" || app.view.kind === "search") {
      if (app.mode !== "tasks" || app.view.kind !== "today") go(app.mode === "tasks" ? "inbox" : app.lastTaskRoute);
    }
    setTimeout(function () {
      var input = $("qa-input");
      if (!$("quickadd").hidden) input.focus();
    }, 0);
  }

  function focusSearch() {
    $("shell").classList.add("search-open");
    $("search").focus();
    $("search").select();
  }

  document.addEventListener("keydown", function (e) {
    if (e.defaultPrevented) return;
    var typing = ui.isTyping();
    var mod = e.metaKey || e.ctrlKey;
    var k = e.key;
    if (document.querySelector("dialog[open]")) return;
    if (mod && !e.shiftKey && !e.altKey && k.toLowerCase() === "z" && !typing) {
      e.preventDefault();
      undo();
      return;
    }
    if (mod && k.toLowerCase() === "k") {
      e.preventDefault();
      focusSearch();
      return;
    }
    if (k === "Escape") {
      if (document.activeElement === $("search")) {
        if ($("search").value) clearSearch();
        $("shell").classList.remove("search-open");
        $("search").blur();
      } else if (app.navOpen) {
        app.navOpen = false;
        render();
      } else if (app.selected) closeDetail();
      else if (typing) document.activeElement.blur();
      return;
    }
    if (typing || mod || e.altKey) return;
    if (k === "n" || k === "+") {
      e.preventDefault();
      focusQuickAdd();
    } else if (k === "/") {
      e.preventDefault();
      focusSearch();
    } else if (k === "?") {
      e.preventDefault();
      $("dlg-keys").showModal();
    } else if (k >= "1" && k <= String(MODES.length)) {
      var m = MODES[+k - 1];
      go(m.id === "tasks" ? app.lastTaskRoute : m.id);
    }
  });

  /* ── The API the views use ───────────────────────────────────────── */
  var api = {
    get db() { return db; },
    today: today,
    now: now,
    nowMinutes: nowMinutes,
    weekStart: weekStart,
    h12: h12,
    dayFirst: DAY_FIRST,
    change: change,
    snapshot: snapshot,
    save: save,
    saveNow: saveNow,
    render: render,
    undo: undo,
    go: go,
    openTask: openTask,
    selected: function () { return app.selected; },
    toggleTask: toggleTask,
    trashTask: trashTask,
    addTask: addTask,
    fieldsFrom: fieldsFrom,
    taskRow: taskRow,
    makeDraggable: makeDraggable,
    dateLabel: dateLabel,
    onLabel: onLabel,
    whenLabel: whenLabel,
    whenTone: whenTone,
    listName: listName,
    listColor: listColor,
    plural: plural,
    registerDrop: function (kind, fn) { dropHandlers[kind] = fn; }
  };

  /* ── Start ───────────────────────────────────────────────────────── */

  function midnightWatch() {
    var day = today();
    setInterval(function () {
      if (today() !== day) {
        day = today();
        render();
      }
    }, 30000);
  }

  function init() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-icon]"), function (n) {
      n.classList.add("ico");
      n.setAttribute("aria-hidden", "true");
      n.innerHTML = '<svg viewBox="0 0 24 24" focusable="false">' + ui.ICONS[n.dataset.icon] + "</svg>";
    });
    $("list-cancel").addEventListener("click", function () { $("dlg-list").close(); });
    $("btn-nav").addEventListener("click", function () {
      app.navOpen = !app.navOpen;
      render();
      if (app.navOpen) {
        var on = document.querySelector(".side-item.is-on .side-link") || document.querySelector(".side-link");
        if (on) on.focus();
      }
    });
    $("scrim").addEventListener("click", function () {
      app.navOpen = false;
      render();
    });
    $("btn-menu").addEventListener("click", settingsMenu);
    $("btn-view-menu").addEventListener("click", viewMenu);
    $("btn-empty-trash").addEventListener("click", emptyTrash);
    $("btn-search").addEventListener("click", focusSearch);
    $("search").addEventListener("input", onSearch);
    $("search").addEventListener("blur", function () {
      if (!$("search").value) $("shell").classList.remove("search-open");
    });
    $("quickadd").addEventListener("submit", submitQuickAdd);
    $("qa-input").addEventListener("input", renderChips);
    $("qa-date").addEventListener("click", qaPickDate);
    $("qa-prio").addEventListener("click", qaPickPriority);
    $("qa-list").addEventListener("click", qaPickList);
    $("list-form").addEventListener("submit", saveList);
    $("import-file").addEventListener("change", function (e) {
      importBackup(e.target.files[0]);
      e.target.value = "";
    });

    Object.keys(views).forEach(function (k) {
      if (views[k].mount) views[k].mount($("mode-" + k), api);
    });

    if (!location.hash) history.replaceState(null, "", "#today");
    window.addEventListener("hashchange", applyRoute);
    saveNow();
    applyRoute();
    midnightWatch();
  }

  /* ── Test hooks ──────────────────────────────────────────────────── */
  window.Tututodo = {
    db: function () { return JSON.parse(JSON.stringify(db)); },
    state: function () {
      return { mode: app.mode, view: app.view, route: app.route, selected: app.selected, undo: undoStack.length, today: today() };
    },
    add: function (text, defaults) {
      var t = addTask(text, defaults || qaDefaults());
      return t ? JSON.parse(JSON.stringify(t)) : null;
    },
    parse: function (text) { return Q.parse(text, quickCtx()); },
    complete: function (id) { toggleTask(id); },
    open: openTask,
    go: go,
    undo: undo,
    setNow: function (ms) {
      clockOffset = ms - Date.now();
      render();
    },
    reset: function (seeded) {
      db = seeded ? M.seed(M.empty(), today(), now()) : M.empty();
      undoStack.length = 0;
      app.selected = null;
      if (views.focus) views.focus.sync();
      saveNow();
      render();
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
