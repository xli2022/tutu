/* ── Tututodo · model ────────────────────────────────────────────────────
   The data and everything that changes it, with no page in sight (so it
   runs, and is tested, in Node too).

   db = {
     v: 1,
     lists:  [{ id, name, color }]                  in sidebar order
     tasks:  [{ id, title, notes, list, due, time, repeat, priority, tags,
                subtasks: [{ id, title, done }], done, doneAt, deletedAt,
                created, updated, order, stage, stageAt, repeatOf }]
     habits: [{ id, name, emoji, color, freq, goal, created, archived,
                log: { "2026-12-16": count } }]
     focus:  { sessions: [{ id, start, end, min, task, title }],
               settings: { focus, short, long, every, autoBreak,
                           autoFocus, sound },
               timer }                              the running pomodoro
     prefs:  { weekStart, h12, views, calendar, board, doneOpen }
   }

   "inbox" is the built-in list every task without one lives in. A task's
   `priority` is 0 none, 1 low, 2 medium, 3 high. Times are epoch ms;
   days are ISO dates (see dates.js). A task in the trash keeps everything
   and gets a `deletedAt`. `stage` is null, "doing" or "waiting": the two
   board columns a task's dates can't say, and `stageAt` is when it went in.

   Completing a repeating task leaves a completed copy behind (`repeatOf`
   points back) and moves the task itself on to its next date, so the
   calendar and the completed list keep a record of each time it was done. */
(function (kit) {
  "use strict";

  var D = kit.dates;

  var COLORS = {
    pink: "#ff9fcb", red: "#ff7a7a", orange: "#ffa94d", yellow: "#ffd23f",
    green: "#a6e36a", teal: "#7fe0b6", blue: "#8fd3ff", purple: "#b9a7ff"
  };
  var COLOR_KEYS = Object.keys(COLORS);

  var PRIORITY_NAMES = ["None", "Low", "Medium", "High"];

  var STAGES = ["doing", "waiting"];

  var FOCUS_DEFAULTS = { focus: 25, short: 5, long: 15, every: 4, autoBreak: true, autoFocus: false, sound: true };

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function str(v, max) { return typeof v === "string" ? v.slice(0, max || 1000) : ""; }

  function num(v) { return typeof v === "number" && isFinite(v) ? v : 0; }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function dayOf(ms) { return D.iso(new Date(ms)); }

  function cleanTag(t) {
    return typeof t === "string" ? t.trim().toLowerCase().replace(/^#+/, "").replace(/\s+/g, "-").slice(0, 60) : "";
  }

  /* ── Shape ────────────────────────────────────────────────────────── */

  function empty() {
    return {
      v: 1,
      lists: [],
      tasks: [],
      habits: [],
      focus: { sessions: [], settings: clone(FOCUS_DEFAULTS), timer: null },
      prefs: { weekStart: null, h12: null, views: {}, calendar: { mode: "month", done: true, side: true }, board: { limit: 1 }, doneOpen: {} }
    };
  }

  function cleanList(l) {
    if (!l || typeof l !== "object" || typeof l.id !== "string" || !l.id || l.id === "inbox") return null;
    return { id: l.id, name: str(l.name, 80) || "Untitled", color: COLORS[l.color] ? l.color : "blue" };
  }

  function cleanTask(t, known) {
    if (!t || typeof t !== "object" || typeof t.id !== "string" || !t.id) return null;
    var due = D.isIso(t.due) ? t.due : null;
    var tags = [];
    (Array.isArray(t.tags) ? t.tags : []).forEach(function (x) {
      x = cleanTag(x);
      if (x && tags.indexOf(x) < 0) tags.push(x);
    });
    var out = {
      id: t.id,
      title: str(t.title, 500),
      notes: str(t.notes, 20000),
      list: t.list === "inbox" || (known && known[t.list]) ? t.list : "inbox",
      due: due,
      time: due && D.isTime(t.time) ? t.time : null,
      repeat: due ? D.cleanRepeat(t.repeat) : null,
      priority: [0, 1, 2, 3].indexOf(t.priority) >= 0 ? t.priority : 0,
      tags: tags,
      subtasks: (Array.isArray(t.subtasks) ? t.subtasks : []).filter(function (s) {
        return s && typeof s === "object";
      }).slice(0, 200).map(function (s) {
        return { id: str(s.id, 40) || uid(), title: str(s.title, 500), done: !!s.done };
      }),
      done: !!t.done,
      doneAt: t.done ? num(t.doneAt) || Date.now() : null,
      deletedAt: num(t.deletedAt) || null,
      created: num(t.created) || Date.now(),
      updated: num(t.updated) || num(t.created) || Date.now(),
      order: num(t.order),
      stage: !t.done && STAGES.indexOf(t.stage) >= 0 ? t.stage : null,
      stageAt: null
    };
    if (out.stage) out.stageAt = num(t.stageAt) || out.updated;
    if (typeof t.repeatOf === "string" && t.repeatOf) out.repeatOf = t.repeatOf;
    return out;
  }

  function cleanFreq(f) {
    if (f && f.type === "days" && Array.isArray(f.days)) {
      var days = f.days.map(Number).filter(function (d, i, a) {
        return d >= 0 && d <= 6 && a.indexOf(d) === i;
      }).sort();
      if (days.length && days.length < 7) return { type: "days", days: days };
    }
    if (f && f.type === "weekly") {
      var n = Math.floor(+f.times);
      if (n >= 1 && n <= 6) return { type: "weekly", times: n };
    }
    return { type: "daily" };
  }

  function cleanHabit(h) {
    if (!h || typeof h !== "object" || typeof h.id !== "string" || !h.id) return null;
    var log = {};
    if (h.log && typeof h.log === "object") {
      Object.keys(h.log).forEach(function (k) {
        var n = Math.floor(+h.log[k]);
        if (D.isIso(k) && n > 0) log[k] = Math.min(n, 99);
      });
    }
    return {
      id: h.id,
      name: str(h.name, 80) || "Habit",
      emoji: str(h.emoji, 16) || "✨",
      color: COLORS[h.color] ? h.color : "green",
      freq: cleanFreq(h.freq),
      goal: Math.min(99, Math.max(1, Math.floor(+h.goal) || 1)),
      unit: str(h.unit, 20),
      created: D.isIso(h.created) ? h.created : D.iso(new Date()),
      archived: !!h.archived,
      log: log
    };
  }

  function cleanSession(s) {
    if (!s || typeof s !== "object" || !num(s.start) || !num(s.end) || s.end < s.start) return null;
    return {
      id: str(s.id, 40) || uid(),
      start: s.start,
      end: s.end,
      min: Math.max(1, Math.round(num(s.min) || (s.end - s.start) / 60000)),
      task: typeof s.task === "string" ? s.task : null,
      title: str(s.title, 500)
    };
  }

  function cleanFocusSettings(s) {
    var out = clone(FOCUS_DEFAULTS);
    if (!s || typeof s !== "object") return out;
    [["focus", 1, 180], ["short", 1, 60], ["long", 1, 90], ["every", 1, 12]].forEach(function (k) {
      var n = Math.floor(+s[k[0]]);
      if (n >= k[1] && n <= k[2]) out[k[0]] = n;
    });
    ["autoBreak", "autoFocus", "sound"].forEach(function (k) {
      if (typeof s[k] === "boolean") out[k] = s[k];
    });
    return out;
  }

  // Anything stored (or imported) comes through here: unknown fields are
  // dropped and broken ones replaced, so the rest of the app can trust it.
  function normalize(raw) {
    var db = empty();
    if (!raw || typeof raw !== "object") return db;
    var known = {};
    (Array.isArray(raw.lists) ? raw.lists : []).forEach(function (l) {
      l = cleanList(l);
      if (l && !known[l.id]) {
        known[l.id] = true;
        db.lists.push(l);
      }
    });
    var seen = {};
    (Array.isArray(raw.tasks) ? raw.tasks : []).forEach(function (t) {
      t = cleanTask(t, known);
      if (t && !seen[t.id]) {
        seen[t.id] = true;
        db.tasks.push(t);
      }
    });
    (Array.isArray(raw.habits) ? raw.habits : []).forEach(function (h) {
      h = cleanHabit(h);
      if (h) db.habits.push(h);
    });
    var f = raw.focus && typeof raw.focus === "object" ? raw.focus : {};
    (Array.isArray(f.sessions) ? f.sessions : []).forEach(function (s) {
      s = cleanSession(s);
      if (s) db.focus.sessions.push(s);
    });
    db.focus.settings = cleanFocusSettings(f.settings);
    if (f.timer && typeof f.timer === "object") db.focus.timer = f.timer;
    var p = raw.prefs && typeof raw.prefs === "object" ? raw.prefs : {};
    if ([0, 1, 6].indexOf(p.weekStart) >= 0) db.prefs.weekStart = p.weekStart;
    if (typeof p.h12 === "boolean") db.prefs.h12 = p.h12;
    if (p.views && typeof p.views === "object") db.prefs.views = p.views;
    if (p.calendar && typeof p.calendar === "object") {
      db.prefs.calendar = {
        mode: p.calendar.mode === "week" ? "week" : "month",
        done: p.calendar.done !== false,
        side: p.calendar.side !== false
      };
    }
    if (p.board && typeof p.board === "object" && [1, 2, 3].indexOf(p.board.limit) >= 0) db.prefs.board.limit = p.board.limit;
    if (p.doneOpen && typeof p.doneOpen === "object") db.prefs.doneOpen = p.doneOpen;
    return db;
  }

  /* ── Lookups ──────────────────────────────────────────────────────── */

  function task(db, id) {
    for (var i = 0; i < db.tasks.length; i++) if (db.tasks[i].id === id) return db.tasks[i];
    return null;
  }

  function list(db, id) {
    for (var i = 0; i < db.lists.length; i++) if (db.lists[i].id === id) return db.lists[i];
    return null;
  }

  function habit(db, id) {
    for (var i = 0; i < db.habits.length; i++) if (db.habits[i].id === id) return db.habits[i];
    return null;
  }

  function known(db) {
    var k = {};
    db.lists.forEach(function (l) { k[l.id] = true; });
    return k;
  }

  /* ── Tasks ────────────────────────────────────────────────────────── */

  // New tasks go to the top of a hand-sorted list.
  function addTask(db, fields, now) {
    now = now || Date.now();
    var t = cleanTask(Object.assign({ id: uid(), created: now, updated: now, order: -now }, fields), known(db));
    db.tasks.push(t);
    return t;
  }

  // Patch a task; it is cleaned again, so a task that loses its date loses
  // its time and repeat with it.
  function updateTask(db, id, patch, now) {
    var t = task(db, id);
    if (!t) return null;
    var next = cleanTask(Object.assign({}, t, patch, { updated: now || Date.now() }), known(db));
    Object.keys(next).forEach(function (k) { t[k] = next[k]; });
    if (!next.repeatOf) delete t.repeatOf;
    return t;
  }

  // The date after this one, skipping any already gone by: ticking off a
  // daily task three days late means it is next due tomorrow.
  function nextDue(t, today, weekStart) {
    var base = t.repeat.fromDone ? today : t.due;
    var next = D.nextOccurrence(t.repeat, base, weekStart);
    for (var n = 0; next <= today && n < 5000; n++) next = D.nextOccurrence(t.repeat, next, weekStart);
    return next;
  }

  function completeTask(db, id, now, today, weekStart) {
    var t = task(db, id);
    if (!t || t.done || t.deletedAt) return null;
    now = now || Date.now();
    t.stage = t.stageAt = null;
    if (t.repeat && t.due) {
      var copy = clone(t);
      copy.id = uid();
      copy.repeat = null;
      copy.repeatOf = t.id;
      copy.done = true;
      copy.doneAt = now;
      copy.created = now;
      copy.updated = now;
      db.tasks.push(copy);
      t.due = nextDue(t, today, weekStart);
      t.subtasks.forEach(function (s) { s.done = false; });
      t.updated = now;
      return { copy: copy.id, next: t.due };
    }
    t.done = true;
    t.doneAt = now;
    t.updated = now;
    return { copy: null, next: null };
  }

  function reopenTask(db, id, now) {
    var t = task(db, id);
    if (!t || !t.done) return null;
    t.done = false;
    t.doneAt = null;
    t.updated = now || Date.now();
    return t;
  }

  function skipOccurrence(db, id, today, weekStart) {
    var t = task(db, id);
    if (!t || !t.repeat || !t.due) return null;
    t.due = D.nextOccurrence(t.repeat, t.due, weekStart);
    t.updated = Date.now();
    return t.due;
  }

  function trashTask(db, id, now) {
    var t = task(db, id);
    if (t && !t.deletedAt) t.deletedAt = now || Date.now();
    return t;
  }

  function restoreTask(db, id) {
    var t = task(db, id);
    if (!t) return null;
    t.deletedAt = null;
    t.stage = t.stageAt = null;
    if (t.list !== "inbox" && !list(db, t.list)) t.list = "inbox";
    return t;
  }

  function purgeTask(db, id) {
    db.tasks = db.tasks.filter(function (t) { return t.id !== id; });
  }

  function emptyTrash(db) {
    db.tasks = db.tasks.filter(function (t) { return !t.deletedAt; });
  }

  function duplicateTask(db, id, now) {
    var t = task(db, id);
    if (!t) return null;
    var c = clone(t);
    delete c.repeatOf;
    c.id = uid();
    c.done = false;
    c.doneAt = null;
    c.deletedAt = null;
    c.stage = c.stageAt = null;
    c.created = c.updated = now || Date.now();
    c.order = t.order - 0.5;
    c.subtasks.forEach(function (s) { s.id = uid(); });
    c = cleanTask(c, known(db));
    db.tasks.push(c);
    return c;
  }

  /* ── Lists and tags ───────────────────────────────────────────────── */

  function addList(db, name, color) {
    var l = cleanList({ id: uid(), name: name, color: color });
    db.lists.push(l);
    return l;
  }

  function updateList(db, id, patch) {
    var l = list(db, id);
    if (!l) return null;
    var n = cleanList(Object.assign({}, l, patch));
    l.name = n.name;
    l.color = n.color;
    return l;
  }

  // A deleted list's tasks go to the trash (from where they come back to
  // the Inbox).
  function deleteList(db, id, now) {
    now = now || Date.now();
    db.tasks.forEach(function (t) {
      if (t.list !== id) return;
      t.list = "inbox";
      if (!t.deletedAt) t.deletedAt = now;
    });
    db.lists = db.lists.filter(function (l) { return l.id !== id; });
  }

  function moveList(db, id, index) {
    var l = list(db, id);
    if (!l) return;
    db.lists = db.lists.filter(function (x) { return x !== l; });
    db.lists.splice(Math.max(0, Math.min(index, db.lists.length)), 0, l);
  }

  // Tags in use, with how many open tasks carry each.
  function tags(db) {
    var counts = {};
    db.tasks.forEach(function (t) {
      if (t.deletedAt) return;
      t.tags.forEach(function (g) {
        counts[g] = (counts[g] || 0) + (t.done ? 0 : 1);
      });
    });
    return Object.keys(counts).sort().map(function (g) { return { name: g, count: counts[g] }; });
  }

  function renameTag(db, from, to) {
    to = cleanTag(to);
    if (!to || to === from) return;
    db.tasks.forEach(function (t) {
      var i = t.tags.indexOf(from);
      if (i < 0) return;
      t.tags.splice(i, 1);
      if (t.tags.indexOf(to) < 0) t.tags.splice(i, 0, to);
    });
  }

  function deleteTag(db, name) {
    db.tasks.forEach(function (t) {
      t.tags = t.tags.filter(function (g) { return g !== name; });
    });
  }

  /* ── Views ────────────────────────────────────────────────────────── */
  // view: { kind: "today" | "week" | "inbox" | "all" | "list" | "tag" |
  //               "search" | "completed" | "trash", id, q }

  function searchWords(q) {
    return String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
  }

  function matches(t, words) {
    if (!words.length) return false;
    var hay = (t.title + " " + t.notes + " " + t.tags.map(function (g) { return "#" + g; }).join(" ") + " " +
      t.subtasks.map(function (s) { return s.title; }).join(" ")).toLowerCase();
    return words.every(function (w) { return hay.indexOf(w) >= 0; });
  }

  function inView(t, view, today, words) {
    switch (view.kind) {
      case "today": return !!t.due && t.due <= today;
      case "week": return !!t.due && t.due <= D.addDays(today, 6);
      case "inbox": return t.list === "inbox";
      case "all": return true;
      case "list": return t.list === view.id;
      case "tag": return t.tags.indexOf(view.id) >= 0;
      case "search": return matches(t, words);
    }
    return false;
  }

  // Open tasks the view shows and the completed ones listed under them:
  // done today for Today, this past week for Next 7 Days, all for the rest.
  function viewTasks(db, view, today) {
    var open = [], done = [];
    var words = searchWords(view.q);
    db.tasks.forEach(function (t) {
      if (view.kind === "trash") {
        if (t.deletedAt) open.push(t);
        return;
      }
      if (t.deletedAt) return;
      if (view.kind === "completed") {
        if (t.done) done.push(t);
        return;
      }
      if (!t.done) {
        if (inView(t, view, today, words)) open.push(t);
      } else if (view.kind === "today") {
        if (dayOf(t.doneAt) === today) done.push(t);
      } else if (view.kind === "week") {
        if (D.diff(dayOf(t.doneAt), today) < 7) done.push(t);
      } else if (inView(t, view, today, words)) done.push(t);
    });
    if (view.kind === "trash") open.sort(function (a, b) { return b.deletedAt - a.deletedAt; });
    done.sort(function (a, b) { return b.doneAt - a.doneAt; });
    return { open: open, done: done };
  }

  function counts(db, today) {
    var c = { today: 0, week: 0, inbox: 0, all: 0, overdue: 0, lists: {}, trash: 0 };
    var weekEnd = D.addDays(today, 6);
    db.tasks.forEach(function (t) {
      if (t.deletedAt) {
        c.trash++;
        return;
      }
      if (t.done) return;
      c.all++;
      if (t.due && t.due <= today) c.today++;
      if (t.due && t.due < today) c.overdue++;
      if (t.due && t.due <= weekEnd) c.week++;
      if (t.list === "inbox") c.inbox++;
      else c.lists[t.list] = (c.lists[t.list] || 0) + 1;
    });
    return c;
  }

  // Timed tasks first, in time order, then the rest of the day.
  function byDate(a, b) {
    var ad = a.due || "9999", bd = b.due || "9999";
    if (ad !== bd) return ad < bd ? -1 : 1;
    var at = a.time || "99", bt = b.time || "99";
    if (at !== bt) return at < bt ? -1 : 1;
    return b.priority - a.priority || a.order - b.order || a.created - b.created;
  }

  var SORTS = {
    date: byDate,
    priority: function (a, b) { return b.priority - a.priority || byDate(a, b); },
    title: function (a, b) {
      return a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }) || byDate(a, b);
    },
    manual: function (a, b) { return a.order - b.order || a.created - b.created; }
  };

  function sortTasks(tasks, mode) {
    return tasks.slice().sort(SORTS[mode] || byDate);
  }

  /* Groups for a view's open tasks: [{ key, kind, date, tasks }].
     By date, Next 7 Days gets a group per day and every other view the
     buckets Overdue / Today / Tomorrow / Next 7 days / Later / No date.
     `kind` says what dropping a task on the group should change. */
  function groupTasks(db, tasks, view, by, sort, today) {
    var groups = [], index = {};
    function add(key, kind, extra) {
      var g = Object.assign({ key: key, kind: kind, tasks: [] }, extra || {});
      index[key] = g;
      groups.push(g);
      return g;
    }
    if (by === "date") {
      add("overdue", "overdue");
      if (view.kind === "week") {
        for (var i = 0; i < 7; i++) add("d:" + D.addDays(today, i), "day", { date: D.addDays(today, i) });
      } else {
        add("today", "day", { date: today });
        add("tomorrow", "day", { date: D.addDays(today, 1) });
        add("next", "range");
        add("later", "range");
      }
      add("nodate", "nodate");
    } else if (by === "priority") {
      [3, 2, 1, 0].forEach(function (p) { add("p" + p, "priority", { priority: p }); });
    } else if (by === "list") {
      add("l:inbox", "list", { list: "inbox" });
      db.lists.forEach(function (l) { add("l:" + l.id, "list", { list: l.id }); });
    } else {
      add("all", "all");
    }
    var tomorrow = D.addDays(today, 1), week = D.addDays(today, 7);
    tasks.forEach(function (t) {
      var key;
      if (by === "date") {
        if (!t.due) key = "nodate";
        else if (t.due < today) key = "overdue";
        else if (view.kind === "week") key = "d:" + t.due;
        else if (t.due === today) key = "today";
        else if (t.due === tomorrow) key = "tomorrow";
        else if (t.due <= week) key = "next";
        else key = "later";
      } else if (by === "priority") key = "p" + t.priority;
      else if (by === "list") key = "l:" + t.list;
      else key = "all";
      (index[key] || groups[groups.length - 1]).tasks.push(t);
    });
    return groups.filter(function (g) { return g.tasks.length; }).map(function (g) {
      g.tasks = sortTasks(g.tasks, sort);
      return g;
    });
  }

  // Give the tasks the order they are shown in, then move one before
  // `beforeId` (or to the end of them).
  function reorder(db, shown, id, beforeId) {
    var ids = shown.map(function (t) { return t.id; }).filter(function (x) { return x !== id; });
    var at = beforeId ? ids.indexOf(beforeId) : -1;
    if (at < 0) at = ids.length;
    ids.splice(at, 0, id);
    ids.forEach(function (x, i) {
      var t = task(db, x);
      if (t) t.order = (i + 1) * 1024;
    });
  }

  /* ── Board ────────────────────────────────────────────────────────── */

  // The column a task is in: "later" | "today" | "doing" | "waiting" |
  // "done" (today's only), or null when it isn't on the board.
  function columnOf(t, today) {
    if (t.deletedAt) return null;
    if (t.done) return dayOf(t.doneAt) === today ? "done" : null;
    if (t.stage) return t.stage;
    return t.due && t.due <= today ? "today" : "later";
  }

  // Later leads with what has no date, newest first: a dated task comes up
  // by itself on its day, an undated one only if it is seen.
  function byLater(a, b) {
    if (!a.due !== !b.due) return a.due ? 1 : -1;
    return a.due ? byDate(a, b) : a.order - b.order || b.created - a.created;
  }

  function columns(db, today) {
    var cols = { later: [], today: [], doing: [], waiting: [], done: [] };
    db.tasks.forEach(function (t) {
      var c = columnOf(t, today);
      if (c) cols[c].push(t);
    });
    function byStage(a, b) { return a.stageAt - b.stageAt; }
    cols.later.sort(byLater);
    cols.today.sort(byDate);
    cols.doing.sort(byStage);
    cols.waiting.sort(byStage);
    cols.done.sort(function (a, b) { return b.doneAt - a.doneAt; });
    return cols;
  }

  /* Move an open or done task to a column (all but "done", which is
     completeTask's). Only what keeps it out of the column changes: Today
     dates a task without a date, or with a later one, today; Later drops a
     date already here, or moves a repeating task to its next date.

     Doing holds `limit` tasks. One too many sends the longest-standing back
     to Today, and `out` lists those. */
  function moveTo(db, id, col, o) {
    var t = task(db, id);
    if (!t || t.deletedAt || columnOf(t, o.today) === col) return null;
    var now = o.now || Date.now();
    if (t.done) reopenTask(db, id, now);
    var res = { due: t.due, out: [] };
    t.stage = STAGES.indexOf(col) >= 0 ? col : null;
    t.stageAt = t.stage ? now : null;
    t.updated = now;
    if (col === "today" && !(t.due && t.due <= o.today)) t.due = o.today;
    if (col === "later" && t.due && t.due <= o.today) {
      if (t.repeat) t.due = nextDue(t, o.today, o.weekStart);
      else t.due = t.time = null;
    }
    res.dated = t.due !== res.due;
    res.due = t.due;
    if (col === "doing") {
      var others = columns(db, o.today).doing.filter(function (x) { return x !== t; });
      others.slice(0, Math.max(0, others.length + 1 - o.limit)).forEach(function (x) {
        moveTo(db, x.id, "today", o);
        res.out.push(x.id);
      });
    }
    return res;
  }

  // Days a task has been overdue; the board calls three or more stuck.
  function overdueDays(t, today) {
    return !t.done && t.due && t.due < today ? D.diff(t.due, today) : 0;
  }

  // One of `tasks` by luck, with the odds leaning to priority and overdue.
  function pickOne(tasks, today, rnd) {
    var weights = tasks.map(function (t) { return 1 + t.priority + (overdueDays(t, today) ? 1 : 0); });
    var at = (rnd == null ? Math.random() : rnd) * weights.reduce(function (a, b) { return a + b; }, 0);
    for (var i = 0; i < tasks.length; i++) {
      at -= weights[i];
      if (at < 0) return tasks[i];
    }
    return tasks[tasks.length - 1] || null;
  }

  /* ── Habits ───────────────────────────────────────────────────────── */

  function addHabit(db, fields, today) {
    var h = cleanHabit(Object.assign({ id: uid(), created: today, log: {} }, fields));
    db.habits.push(h);
    return h;
  }

  function updateHabit(db, id, patch) {
    var h = habit(db, id);
    if (!h) return null;
    var n = cleanHabit(Object.assign({}, h, patch));
    Object.keys(n).forEach(function (k) { h[k] = n[k]; });
    return h;
  }

  function deleteHabit(db, id) {
    db.habits = db.habits.filter(function (h) { return h.id !== id; });
  }

  function setCheckins(db, id, day, n) {
    var h = habit(db, id);
    if (!h) return null;
    n = Math.max(0, Math.min(99, Math.floor(n) || 0));
    if (n) h.log[day] = n;
    else delete h.log[day];
    return h;
  }

  function scheduled(h, day) {
    return h.freq.type !== "days" || h.freq.days.indexOf(D.weekday(day)) >= 0;
  }

  function doneOn(h, day) { return (h.log[day] || 0) >= h.goal; }

  function firstDay(h) {
    var first = h.created;
    Object.keys(h.log).forEach(function (k) { if (k < first) first = k; });
    return first;
  }

  function weekCount(h, start) {
    var n = 0;
    for (var i = 0; i < 7; i++) if (doneOn(h, D.addDays(start, i))) n++;
    return n;
  }

  /* Streaks count scheduled days in a row (or, for "N times a week",
     weeks in a row that made it). Today only breaks a streak once it is
     over, so an unticked today shows the streak up to yesterday. */
  function habitStats(h, today, weekStart) {
    var first = firstDay(h);
    var total = 0;
    Object.keys(h.log).forEach(function (k) { if (k <= today && doneOn(h, k)) total++; });
    var monthStart = D.startOfMonth(today);
    var month = 0;
    for (var d = monthStart; d <= today; d = D.addDays(d, 1)) if (doneOn(h, d)) month++;
    var streak = 0, best = 0, run = 0;
    var thisWeek = D.startOfWeek(today, weekStart);
    if (h.freq.type === "weekly") {
      var need = h.freq.times;
      var w = thisWeek;
      if (weekCount(h, w) < need) w = D.addDays(w, -7);
      for (; w >= D.startOfWeek(first, weekStart) && weekCount(h, w) >= need; w = D.addDays(w, -7)) streak++;
      for (w = D.startOfWeek(first, weekStart); w <= thisWeek; w = D.addDays(w, 7)) {
        if (weekCount(h, w) >= need) best = Math.max(best, ++run);
        else if (w < thisWeek) run = 0;
      }
      return { streak: streak, best: best, total: total, month: month, unit: "week",
        weekDone: weekCount(h, thisWeek), weekTarget: need };
    }
    var day = today;
    if (scheduled(h, today) && !doneOn(h, today)) day = D.addDays(today, -1);
    for (var n = 0; day >= first && n < 5000; day = D.addDays(day, -1), n++) {
      if (!scheduled(h, day)) continue;
      if (doneOn(h, day)) streak++;
      else break;
    }
    for (d = first; d <= today; d = D.addDays(d, 1)) {
      if (!scheduled(h, d)) continue;
      if (doneOn(h, d)) best = Math.max(best, ++run);
      else if (d < today) run = 0;
    }
    var target = 0, got = 0;
    for (var i = 0; i < 7; i++) {
      var x = D.addDays(thisWeek, i);
      if (!scheduled(h, x)) continue;
      target++;
      if (doneOn(h, x)) got++;
    }
    return { streak: streak, best: best, total: total, month: month, unit: "day", weekDone: got, weekTarget: target };
  }

  /* ── Focus ────────────────────────────────────────────────────────── */

  function addSession(db, s) {
    s = cleanSession(Object.assign({ id: uid() }, s));
    if (s) db.focus.sessions.push(s);
    return s;
  }

  function focusStats(db, today) {
    var days = [];
    for (var i = 6; i >= 0; i--) days.push({ day: D.addDays(today, -i), min: 0, count: 0 });
    var byDay = {};
    days.forEach(function (d) { byDay[d.day] = d; });
    var total = 0;
    db.focus.sessions.forEach(function (s) {
      total += s.min;
      var d = byDay[dayOf(s.start)];
      if (d) {
        d.min += s.min;
        d.count++;
      }
    });
    return { days: days, today: byDay[today], total: total, count: db.focus.sessions.length };
  }

  function taskFocus(db, id) {
    var out = { count: 0, min: 0 };
    db.focus.sessions.forEach(function (s) {
      if (s.task !== id) return;
      out.count++;
      out.min += s.min;
    });
    return out;
  }

  /* ── A first visit ────────────────────────────────────────────────── */
  function seed(db, today, now) {
    now = now || Date.now();
    var welcome = addList(db, "Welcome", "pink");
    addList(db, "Personal", "blue");
    addList(db, "Work", "orange");
    var tips = [
      { title: "Tick the circle to complete a task", due: today, priority: 3 },
      { title: "Type the details as you add a task: \"Water plants every sat 9am #home\"", due: today },
      { title: "Open a task for notes, a checklist and tags", notes: "Everything you type here saves as you go.",
        subtasks: [{ title: "Like this step", done: true }, { title: "And this one", done: false }] },
      { title: "Drag a task onto a day in the Calendar to move it", due: D.addDays(today, 1), tags: ["tips"] },
      { title: "Sort what matters in the Matrix: urgent × important", priority: 2, tags: ["tips"] },
      { title: "Pull one card at a time into Doing on the Board", tags: ["tips"] },
      { title: "Focus on one task for 25 minutes from its ⋯ menu", tags: ["tips"] },
      { title: "Build a habit in Habits: water, reading, a walk…", due: D.addDays(today, 2), priority: 1 }
    ];
    tips.forEach(function (f, i) {
      addTask(db, Object.assign({ list: welcome.id, order: (i + 1) * 1024 }, f, {
        subtasks: (f.subtasks || []).map(function (s) { return Object.assign({ id: uid() }, s); })
      }), now - i);
    });
    return db;
  }

  kit.model = {
    COLORS: COLORS,
    COLOR_KEYS: COLOR_KEYS,
    PRIORITY_NAMES: PRIORITY_NAMES,
    FOCUS_DEFAULTS: FOCUS_DEFAULTS,
    uid: uid,
    dayOf: dayOf,
    cleanTag: cleanTag,
    empty: empty,
    normalize: normalize,
    task: task,
    list: list,
    habit: habit,
    addTask: addTask,
    updateTask: updateTask,
    completeTask: completeTask,
    reopenTask: reopenTask,
    skipOccurrence: skipOccurrence,
    trashTask: trashTask,
    restoreTask: restoreTask,
    purgeTask: purgeTask,
    emptyTrash: emptyTrash,
    duplicateTask: duplicateTask,
    addList: addList,
    updateList: updateList,
    deleteList: deleteList,
    moveList: moveList,
    tags: tags,
    renameTag: renameTag,
    deleteTag: deleteTag,
    viewTasks: viewTasks,
    counts: counts,
    sortTasks: sortTasks,
    groupTasks: groupTasks,
    reorder: reorder,
    columnOf: columnOf,
    columns: columns,
    moveTo: moveTo,
    overdueDays: overdueDays,
    pickOne: pickOne,
    addHabit: addHabit,
    updateHabit: updateHabit,
    deleteHabit: deleteHabit,
    setCheckins: setCheckins,
    scheduled: scheduled,
    doneOn: doneOn,
    habitStats: habitStats,
    addSession: addSession,
    focusStats: focusStats,
    taskFocus: taskFocus,
    seed: seed
  };
})(window.TututodoKit = window.TututodoKit || {});
