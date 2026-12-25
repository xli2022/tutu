/* ── Tututodo · board ────────────────────────────────────────────────────
   A kanban board shaped for ADHD: little to look at, one thing at a time.

     Later      no date, or a date still to come; folded to a few cards
     Today      due today or overdue
     Doing      being worked on: holds 1 task (up to 3 if you say so)
     Waiting    stuck on someone or something else
     Done       ticked off today; empty again tomorrow

   Later, Today and Done are read from the task itself, so the board and
   the lists always agree; Doing and Waiting are the task's `stage`. The
   rules for moving are in model.js (moveTo).

   Cards marked #low-energy or #5min can be shown on their own. They are
   ordinary tags, so quick add, the sidebar and search know them too.    */
(function (kit) {
  "use strict";

  var D = kit.dates, M = kit.model, ui = kit.ui, h = ui.h, icon = ui.icon;
  var A = null, root = null;

  var COLS = [
    { id: "later", name: "Later", tone: "cream", empty: "Nothing parked here." },
    { id: "today", name: "Today", tone: "yellow", empty: "Nothing for today. Pull a card over from Later." },
    { id: "doing", name: "Doing", tone: "mint", empty: "Drag one card here, or let Pick for me choose." },
    { id: "waiting", name: "Waiting", tone: "lilac", empty: "Stuck on someone else? Park it here." },
    { id: "done", name: "Done", tone: "sky", empty: "Finished cards land here." }
  ];
  var COL = {};
  COLS.forEach(function (c) { COL[c.id] = c; });
  var COLORS = { later: "var(--bg-3)", today: "var(--yellow)", doing: "var(--mint)", waiting: "var(--lilac)", done: "var(--sky)" };

  var MARKS = [
    { tag: "low-energy", name: "Low energy", icon: "battery" },
    { tag: "5min", name: "5 minutes", icon: "bolt" }
  ];

  var LATER_SHOWN = 5;      // cards in Later before "Show more"
  var STUCK = 3;            // days overdue

  // What is only about looking, not saved: a filter that outlived the visit
  // would hide tasks from someone who has forgotten it is on.
  var filter = {}, laterOpen = false, drafts = {}, lastPick = null, fresh = null, placed = false;

  function limit() { return A.db.prefs.board.limit; }

  function rules() { return { today: A.today(), now: A.now(), weekStart: A.weekStart(), limit: limit() }; }

  function quote(t) {
    var s = t.title || "Untitled";
    return "“" + (s.length > 32 ? s.slice(0, 31).trim() + "…" : s) + "”";
  }

  function mount(el, api) {
    root = el;
    A = api;
    A.registerDrop("col", function (t, col, target) {
      if (col === "done") finish(t, null, target);
      else move(t, col);
    });
  }

  /* ── Moving ───────────────────────────────────────────────────────── */

  function move(t, col) {
    var res = null, o = rules();
    if (M.columnOf(t, o.today) === col) return;
    fresh = t.id;
    A.change("Move card", function () { res = M.moveTo(A.db, t.id, col, o); });
    if (!res) return;
    var msg = "Moved to " + COL[col].name;
    if (col === "doing") msg = "Doing " + quote(t) + sentBack(res.out);
    else if (col === "later" && res.dated) msg += res.due ? ", next one " + A.onLabel(res.due) : ", date removed";
    ui.toast(msg, "Undo", A.undo);
    show(col);
  }

  function sentBack(ids) {
    if (!ids.length) return "";
    return ". " + (ids.length === 1 ? quote(M.task(A.db, ids[0])) : A.plural(ids.length, "card")) + " went back to Today";
  }

  // Ticked, dropped on Done or moved there from the menu.
  function finish(t, row, from) {
    if (t.done) return;
    celebrate(row ? row.querySelector(".check") : from);
    fresh = t.id;
    var again = t.repeat;
    A.toggleTask(t.id, row);
    // A repeating task's own message says when it is next due.
    if (!again) ui.toast(tally(), "Undo", A.undo);
  }

  function tally() {
    var n = M.columns(A.db, A.today()).done.length;
    return n === 1 ? "Done. First one today!" : "Done. That's " + n + " today!";
  }

  function reopen(t) {
    A.toggleTask(t.id);
    ui.toast("Back in " + COL[M.columnOf(t, A.today())].name, "Undo", A.undo);
  }

  // Picking again swaps the last pick for another, so it also re-rolls.
  function pick() {
    var pool = M.columns(A.db, A.today()).today.filter(fits);
    if (!pool.length) {
      ui.toast(filtering() ? "No card in Today matches the filter" : "Nothing in Today to pick from");
      return;
    }
    var others = pool.filter(function (t) { return t.id !== lastPick; });
    var t = M.pickOne(others.length ? others : pool, A.today());
    lastPick = t.id;
    move(t, "doing");
  }

  function add(col, text) {
    text = text.trim();
    if (!text) return;
    var td = A.today(), o = rules(), res = null, t = null;
    var defaults = {};
    if (col === "today") defaults.due = td;
    // Added while filtering, a card gets the marks that keep it in view.
    if (filtering() && (col === "today" || col === "later")) defaults.tags = active();
    var fields = A.fieldsFrom(text, defaults).fields;
    drafts[col] = "";
    A.change("Add task", function () {
      t = M.addTask(A.db, fields, o.now);
      fresh = t.id;
      if (col === "doing" || col === "waiting") res = M.moveTo(A.db, t.id, col, o);
      if (col === "done") M.completeTask(A.db, t.id, o.now, td, o.weekStart);
    });
    if (col === "done") celebrate(root.querySelector('[data-col="done"] .bcol-count'));
    var at = M.columnOf(t, td);
    if (col === "done") ui.toast(tally(), "Undo", A.undo);
    else if (res && res.out.length) ui.toast("Doing " + quote(t) + sentBack(res.out), "Undo", A.undo);
    else if ((col === "today" || col === "later") && at !== col) ui.toast("Added to " + COL[at].name + ", going by its date");
  }

  /* ── The filter ───────────────────────────────────────────────────── */

  function active() {
    return MARKS.filter(function (m) { return filter[m.tag]; }).map(function (m) { return m.tag; });
  }
  function filtering() { return active().length > 0; }
  function fits(t) {
    return active().every(function (g) { return t.tags.indexOf(g) >= 0; });
  }

  function toggleMark(t, m) {
    var on = t.tags.indexOf(m.tag) >= 0;
    A.change(on ? "Unmark card" : "Mark card", function () {
      M.updateTask(A.db, t.id, { tags: on ? t.tags.filter(function (g) { return g !== m.tag; }) : t.tags.concat(m.tag) }, A.now());
    });
  }

  /* ── Menus ────────────────────────────────────────────────────────── */

  function cardMenu(anchor, t) {
    var at = M.columnOf(t, A.today());
    var items = [{ heading: "Move to" }];
    COLS.forEach(function (c) {
      if (c.id === at) return;
      items.push({
        label: c.name,
        dot: COLORS[c.id],
        run: function () {
          if (c.id === "done") finish(t, cardOf(t.id));
          else move(t, c.id);
        }
      });
    });
    if (!t.done) {
      items.push("-", { heading: "Good for" });
      MARKS.forEach(function (m) {
        items.push({ label: m.name, icon: m.icon, checked: t.tags.indexOf(m.tag) >= 0, run: function () { toggleMark(t, m); } });
      });
    }
    ui.menu(anchor, items, { align: "end", label: "Move or mark this card" });
  }

  function stuckMenu(anchor, t) {
    ui.menu(anchor, [
      { heading: "Been here a while" },
      { label: "Break it into steps", icon: "checklist", run: function () {
        A.openTask(t.id);
        var step = ui.$("sub-new");
        if (step) step.focus();
      } },
      { label: "Move to Later", icon: "arrow", run: function () { move(t, "later"); } },
      { label: "Drop it", icon: "trash", danger: true, run: function () { A.trashTask(t.id); } }
    ], { label: "Stuck card" });
  }

  function limitMenu(anchor) {
    ui.menu(anchor, [{ heading: "Cards at once" }].concat([1, 2, 3].map(function (n) {
      return {
        label: n === 1 ? "1, the calmest" : String(n),
        checked: limit() === n,
        run: function () {
          A.db.prefs.board.limit = n;
          A.save();
          A.render();
        }
      };
    })), { align: "end", label: "Doing limit" });
  }

  /* ── Cards ────────────────────────────────────────────────────────── */

  function cardOf(id) { return root.querySelector('.task[data-id="' + id + '"]'); }

  function card(t, col, td) {
    var row = A.taskRow(t, {
      fkey: "bd:",
      showList: t.list !== "inbox",
      noDate: (col === "today" && t.due === td && !t.time && !t.repeat) || col === "done",
      noStage: true,
      drag: false,
      onCheck: function (x, node) {
        if (x.done) reopen(x);
        else finish(x, node);
      },
      extra: h("button.card-more", {
        type: "button",
        "aria-label": "Move or mark " + (t.title || "this card"),
        title: "Move or mark",
        "aria-haspopup": "menu",
        "data-nodrag": "",
        dataset: { fkey: "bd:more:" + t.id },
        onclick: function (e) { cardMenu(e.currentTarget, t); }
      }, icon("more"))
    });
    row.classList.add("bcard");
    if (t.id === fresh) row.classList.add("is-fresh");
    A.makeDraggable(row, t);

    var foot = [];
    if (col === "doing" && kit.views.focus) {
      var f = kit.views.focus.state();
      var on = f.task === t.id && f.phase === "focus" && f.status !== "idle";
      foot.push(h("button.btn.btn-xs.btn-pink", {
        type: "button",
        "data-nodrag": "",
        dataset: { fkey: "bd:focus:" + t.id },
        onclick: function () {
          if (on) A.go("focus");
          else kit.views.focus.startFor(t.id);
        }
      }, icon(on ? "focus" : "play"), on ? "See timer" : "Start focus"));
    }
    var late = col === "today" ? M.overdueDays(t, td) : 0;
    if (late >= STUCK) {
      foot.push(h("button.stuck", {
        type: "button",
        "aria-haspopup": "menu",
        "data-nodrag": "",
        dataset: { fkey: "bd:stuck:" + t.id },
        onclick: function (e) { stuckMenu(e.currentTarget, t); }
      }, "Stuck " + A.plural(late, "day"), icon("down")));
    }
    if (col === "waiting") {
      var n = D.diff(M.dayOf(t.stageAt), td);
      if (n > 0) foot.push(h("span.card-note", null, icon("hourglass"), "Waiting " + A.plural(n, "day")));
    }
    if (foot.length) row.appendChild(h("div.card-foot", null, foot));
    return row;
  }

  /* ── Columns ──────────────────────────────────────────────────────── */

  function column(c, tasks, td) {
    var pickable = c.id === "later" || c.id === "today";
    var shown = pickable ? tasks.filter(fits) : tasks;
    var over = c.id === "doing" && tasks.length > limit();

    var count;
    if (c.id === "doing") {
      count = h("button.bcol-count.bcol-limit" + (over ? ".is-over" : ""), {
        type: "button",
        "aria-haspopup": "menu",
        "aria-label": tasks.length + " of " + limit() + " in Doing. Change the limit",
        title: "Change the limit",
        dataset: { fkey: "bd:limit" },
        onclick: function (e) { limitMenu(e.currentTarget); }
      }, tasks.length + "/" + limit(), icon("down"));
    } else {
      count = h("span.bcol-count", { text: shown.length === tasks.length ? String(tasks.length) : shown.length + " of " + tasks.length });
    }
    var box = h("section.bcol.tone-" + c.tone, { "data-drop": "col:" + c.id, "data-col": c.id, "aria-labelledby": "bcol-" + c.id },
      h("div.bcol-head", null, h("h3", { id: "bcol-" + c.id, text: c.name }), count));

    var list = h("div.task-list.scroll", { role: "list", dataset: { keep: c.id } });
    var folded = c.id === "later" && !laterOpen && shown.length > LATER_SHOWN + 1;
    (folded ? shown.slice(0, LATER_SHOWN) : shown).forEach(function (t) { list.appendChild(card(t, c.id, td)); });
    if (!shown.length) list.appendChild(h("p.bcol-empty", { text: tasks.length ? "No match for the filter." : c.empty }));
    if (c.id === "later" && shown.length > LATER_SHOWN + 1) {
      list.appendChild(h("button.link-btn.bcol-fold", {
        type: "button",
        "aria-expanded": String(!folded),
        dataset: { fkey: "bd:fold" },
        onclick: function () {
          laterOpen = !laterOpen;
          A.render();
        }
      }, folded ? "Show " + (shown.length - LATER_SHOWN) + " more" : "Show fewer"));
    }
    box.appendChild(list);

    var ask = c.id === "done" ? "Already done?" : "Add to " + c.name;
    var input = h("input.quad-input", {
      type: "text",
      maxlength: "500",
      enterkeyhint: "done",
      value: drafts[c.id] || "",
      placeholder: ask,
      "aria-label": c.id === "done" ? "Add something you already did" : "Add a task to " + c.name,
      dataset: { fkey: "bd-add:" + c.id },
      oninput: function () { drafts[c.id] = input.value; },
      onkeydown: function (e) {
        if (e.key !== "Enter" || e.isComposing) return;
        e.preventDefault();
        add(c.id, input.value);
      }
    });
    box.appendChild(h("div.quad-add", null, icon("plus"), input));
    return box;
  }

  function render() {
    var td = A.today();
    var cols = M.columns(A.db, td);
    var old = root.querySelector(".board");
    var kept = {}, left = old ? old.scrollLeft : 0;
    Array.prototype.forEach.call(root.querySelectorAll("[data-keep]"), function (n) { kept[n.dataset.keep] = n.scrollTop; });

    ui.clear(root);
    root.appendChild(h("div.view-head", null,
      h("h2.view-title", { text: "Board" }),
      h("span.spacer"),
      h("div.bd-tools", null,
        h("div.bd-filter", { role: "group", "aria-label": "Show only cards that are" }, MARKS.map(function (m) {
          return h("button.pill-btn", {
            type: "button",
            "aria-pressed": String(!!filter[m.tag]),
            title: "Show only #" + m.tag + " cards in Later and Today",
            dataset: { fkey: "bd:filter:" + m.tag },
            onclick: function () {
              filter[m.tag] = !filter[m.tag];
              A.render();
            }
          }, icon(m.icon), m.name);
        })),
        h("button.btn.btn-xs.btn-yellow", {
          type: "button",
          title: "Can't decide? Moves a card from Today to Doing",
          dataset: { fkey: "bd:pick" },
          onclick: pick
        }, icon("dice"), "Pick for me")),
      h("p.view-sub", { text: "Pull a few cards into Today and one into Doing. Drag cards, or use a card's ⋯ menu." })));

    // Phones show a column at a time; these jump to one, and take drops.
    var tabs = h("div.bd-tabs", { role: "group", "aria-label": "Columns" }, COLS.map(function (c) {
      return h("button.bd-tab", {
        type: "button",
        "data-drop": "col:" + c.id,
        "data-tab": c.id,
        dataset: { fkey: "bd:tab:" + c.id },
        style: { "--q": COLORS[c.id] },
        onclick: function () { show(c.id); }
      }, h("span", { text: c.name }), h("span.bd-tab-n", { text: String(cols[c.id].length) }));
    }));
    root.appendChild(tabs);

    var board = h("div.board", { "data-hscroll": "" });
    COLS.forEach(function (c) { board.appendChild(column(c, cols[c.id], td)); });
    root.appendChild(board);
    board.addEventListener("scroll", markTab, { passive: true });
    fresh = null;

    Array.prototype.forEach.call(root.querySelectorAll("[data-keep]"), function (n) {
      if (kept[n.dataset.keep]) n.scrollTop = kept[n.dataset.keep];
    });
    // The first look is at what matters now, not at Later.
    if (placed) board.scrollLeft = left;
    else if (board.clientWidth) {
      placed = true;
      show(cols.doing.length ? "doing" : "today", true);
    }
    markTab();
  }

  function scrolls() {
    var b = root.querySelector(".board");
    return b && b.scrollWidth > b.clientWidth + 4 ? b : null;
  }

  function calm() { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }

  // Bring a column into view where the board scrolls sideways.
  function show(col, now) {
    var b = scrolls();
    var n = b && b.querySelector('[data-col="' + col + '"]');
    if (!n) return;
    b.scrollTo({ left: n.offsetLeft - (b.clientWidth - n.offsetWidth) / 2, behavior: now || calm() ? "auto" : "smooth" });
  }

  function markTab() {
    var b = root.querySelector(".board");
    if (!b) return;
    var mid = b.scrollLeft + b.clientWidth / 2, best = null, gap = Infinity;
    Array.prototype.forEach.call(b.children, function (n) {
      var d = Math.abs(n.offsetLeft + n.offsetWidth / 2 - mid);
      if (d < gap) {
        gap = d;
        best = n.dataset.col;
      }
    });
    Array.prototype.forEach.call(root.querySelectorAll("[data-tab]"), function (n) {
      if (n.dataset.tab === best) n.setAttribute("aria-current", "true");
      else n.removeAttribute("aria-current");
    });
  }

  /* ── A small party ────────────────────────────────────────────────── */

  var CONFETTI = ["--yellow", "--coral", "--sky", "--mint", "--lilac", "--pink"];

  function celebrate(from) {
    if (calm() || !from || !document.body.animate) return;
    var r = from.getBoundingClientRect();
    var x = r.left + r.width / 2, y = Math.min(r.top + r.height / 2, r.top + 60);
    var box = h("div.confetti", { "aria-hidden": "true", style: { left: x + "px", top: y + "px" } });
    document.body.appendChild(box);
    for (var i = 0; i < 18; i++) {
      var bit = h("i", { style: { background: "var(" + CONFETTI[i % CONFETTI.length] + ")", "border-radius": i % 3 ? "2px" : "50%" } });
      box.appendChild(bit);
      var a = Math.PI * 2 * (i + Math.random() * .7) / 18, reach = 46 + Math.random() * 58;
      var dx = Math.cos(a) * reach, dy = Math.sin(a) * reach * .8 - 26, turn = (Math.random() * 2 - 1) * 420;
      bit.animate([
        { transform: "translate(0, 0) scale(.3)", opacity: 1 },
        { transform: "translate(" + dx + "px," + dy + "px) rotate(" + turn / 2 + "deg) scale(1)", opacity: 1, offset: .55, easing: "ease-in" },
        { transform: "translate(" + dx * 1.15 + "px," + (dy + 64) + "px) rotate(" + turn + "deg) scale(.8)", opacity: 0 }
      ], { duration: 780 + Math.random() * 260, easing: "cubic-bezier(.15,.8,.35,1)", fill: "forwards" });
    }
    setTimeout(function () { box.remove(); }, 1100);
  }

  kit.views = kit.views || {};
  kit.views.board = { mount: mount, render: render };
})(window.TututodoKit = window.TututodoKit || {});
