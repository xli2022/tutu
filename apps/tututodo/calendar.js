/* ── Tututodo · calendar ─────────────────────────────────────────────────
   Month and week views of tasks by date. Drag a task onto a day to move
   it there; drag one from the "No date" tray to schedule it. A repeating
   task's later dates show as faint ghosts (open them to change the
   series). On a phone the month shows dots, and the day tapped opens
   below the grid.                                                       */
(function (kit) {
  "use strict";

  var D = kit.dates, M = kit.model, ui = kit.ui, h = ui.h, icon = ui.icon;
  var A = null, root = null;
  var cur = null;      // a day in the month or week on screen
  var picked = null;   // the day opened under the grid on a phone
  var focusDay = null; // the day that keeps keyboard focus in the grid

  function mount(el, api) {
    root = el;
    A = api;
    A.registerDrop("day", function (t, day) {
      if (t.due === day) return;
      A.change("Reschedule task", function () { M.updateTask(A.db, t.id, { due: day }, A.now()); });
      ui.toast("Moved to " + D.longLabel(day, { dayFirst: A.dayFirst }), "Undo", A.undo);
    });
  }

  function prefs() { return A.db.prefs.calendar; }

  function narrow() { return window.matchMedia("(max-width: 720px)").matches; }

  /* Tasks by day across [from, to]: open ones on their date (overdue ones
     stay where they were due), later dates of repeats as ghosts, and, if
     shown, completed ones on their date or the day they were done. */
  function collect(from, to) {
    var by = {};
    function put(day, item) { (by[day] = by[day] || []).push(item); }
    var showDone = prefs().done, ws = A.weekStart();
    A.db.tasks.forEach(function (t) {
      if (t.deletedAt) return;
      if (t.done) {
        if (!showDone) return;
        var d = t.due || M.dayOf(t.doneAt);
        if (d >= from && d <= to) put(d, { t: t, day: d });
        return;
      }
      if (!t.due) return;
      if (t.due >= from && t.due <= to) put(t.due, { t: t, day: t.due });
      if (t.repeat && t.due <= to) {
        D.occurrences(t.repeat, t.due, from, to, ws, 800).forEach(function (d) {
          put(d, { t: t, day: d, ghost: true });
        });
      }
    });
    Object.keys(by).forEach(function (d) {
      by[d].sort(function (a, b) {
        var at = a.t.time || "99", bt = b.t.time || "99";
        return (a.t.done - b.t.done) || (!!a.ghost - !!b.ghost) || (at < bt ? -1 : at > bt ? 1 : 0) ||
          b.t.priority - a.t.priority || a.t.order - b.t.order;
      });
    });
    return by;
  }

  function chip(item, week) {
    var t = item.t;
    var cls = "button.cal-chip.p" + t.priority;
    if (t.done) cls += ".is-done";
    if (item.ghost) cls += ".is-ghost";
    if (!item.ghost && A.selected() === t.id) cls += ".is-selected";
    if (week) cls += ".is-week";
    var time = t.time ? D.timeLabel(t.time, A.h12()) : "";
    var c = h(cls, {
      type: "button",
      style: { "--c": A.listColor(t.list) },
      title: (t.title || "Untitled") + (time ? ", " + time : "") + (item.ghost ? " (repeats)" : t.done ? " (done)" : ""),
      dataset: { fkey: "cal:" + t.id + ":" + item.day },
      onclick: function (e) {
        e.stopPropagation();
        A.openTask(t.id, e.detail === 0);
      }
    },
    item.ghost ? icon("repeat") : t.done ? icon("check") : null,
    time ? h("span.cal-time", { text: time }) : null,
    h("span.cal-title", { text: t.title || "Untitled" }));
    if (!t.done && !item.ghost) A.makeDraggable(c, t);
    return c;
  }

  function addPopover(anchor, day) {
    var items = collect(day, day)[day] || [];
    ui.popover(anchor, {
      cls: "cal-pop",
      label: D.longLabel(day, { dayFirst: A.dayFirst }),
      build: function (pop, api) {
        var list = h("div.cal-pop-list");
        function draw() {
          ui.clear(list);
          items = collect(day, day)[day] || [];
          if (!items.length) list.appendChild(h("p.cal-pop-empty", { text: "Nothing on this day yet." }));
          items.forEach(function (it) {
            var t = it.t;
            list.appendChild(h("div.cal-pop-item" + (t.done ? ".is-done" : "") + (it.ghost ? ".is-ghost" : ""), { style: { "--c": A.listColor(t.list) } },
              it.ghost ? h("span.cal-pop-rep", { title: "Repeats" }, icon("repeat")) : h("button.check.check-sm.p" + t.priority, {
                type: "button", role: "checkbox", "aria-checked": String(t.done), "aria-label": t.title || "Untitled",
                onclick: function () {
                  A.toggleTask(t.id);
                  draw();
                }
              }, icon("check")),
              h("button.cal-pop-title", {
                type: "button",
                onclick: function (e) {
                  api.close(false);
                  A.openTask(t.id, e.detail === 0);
                }
              }, t.time ? h("span.cal-time", { text: D.timeLabel(t.time, A.h12()) }) : null, h("span", { text: t.title || "Untitled" }))));
          });
          api.place();
        }
        var input = h("input.field-input", {
          type: "text",
          autofocus: true,
          maxlength: "500",
          placeholder: "Add a task",
          "aria-label": "Add a task on " + D.longLabel(day, { dayFirst: A.dayFirst }),
          onkeydown: function (e) {
            if (e.key !== "Enter" || !input.value.trim()) return;
            e.preventDefault();
            var t = A.addTask(input.value, { due: day });
            input.value = "";
            draw();
            if (t && t.due !== day) ui.toast("Added for " + A.dateLabel(t.due));
          }
        });
        pop.appendChild(h("div.cal-pop-head", null,
          h("strong", { text: D.longLabel(day, { dayFirst: A.dayFirst, year: day.slice(0, 4) !== A.today().slice(0, 4) }) }),
          h("button.icon-btn.icon-btn-sm", { type: "button", "aria-label": "Close", onclick: function () { api.close(true); } }, icon("x"))));
        pop.appendChild(list);
        pop.appendChild(h("div.cal-pop-add", null, icon("plus"), input));
        draw();
      }
    });
  }

  function dayKeys(e, d) {
    var step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    focusDay = D.addDays(d, step);
    var mode = prefs().mode;
    var inView = mode === "week"
      ? D.startOfWeek(focusDay, A.weekStart()) === D.startOfWeek(cur, A.weekStart())
      : focusDay.slice(0, 7) === cur.slice(0, 7);
    if (!inView) {
      cur = focusDay;
      render();
    }
    if (narrow()) {
      picked = focusDay;
      render();
    }
    var b = root.querySelector('[data-fkey="calday:' + focusDay + '"]');
    if (b) b.focus();
  }

  function renderMonth(body, td) {
    var ws = A.weekStart();
    var days = D.monthGrid(cur, ws);
    var by = collect(days[0], days[41]);
    var small = narrow();
    var tabDay = focusDay && days.indexOf(focusDay) >= 0 ? focusDay : (cur.slice(0, 7) === td.slice(0, 7) ? td : D.startOfMonth(cur));
    var grid = h("div.cal-grid", { role: "grid", "aria-label": D.monthTitle(cur) });
    var head = h("div.cal-row.cal-wd", { role: "row" });
    for (var i = 0; i < 7; i++) head.appendChild(h("div.cal-wdname", { role: "columnheader", text: D.WEEKDAYS[(ws + i) % 7] }));
    grid.appendChild(head);
    var weeks = h("div.cal-weeks");
    grid.appendChild(weeks);
    var row;
    days.forEach(function (d, i) {
      if (i % 7 === 0) {
        row = h("div.cal-row", { role: "row" });
        weeks.appendChild(row);
      }
      var items = by[d] || [];
      var cls = "div.cal-cell";
      if (d.slice(0, 7) !== cur.slice(0, 7)) cls += ".is-out";
      if (d === td) cls += ".is-today";
      if (d < td) cls += ".is-past";
      if (small && d === picked) cls += ".is-picked";
      var dayBtn = h("button.cal-num", {
        type: "button",
        tabindex: d === tabDay ? "0" : "-1",
        "aria-label": D.longLabel(d, { dayFirst: A.dayFirst, year: true }) + (items.length ? ", " + A.plural(items.length, "task") : ""),
        dataset: { fkey: "calday:" + d },
        onclick: function (e) {
          e.stopPropagation();
          focusDay = d;
          if (small) {
            picked = d;
            render();
          } else addPopover(e.currentTarget, d);
        },
        onkeydown: function (e) { dayKeys(e, d); }
      }, h("span", { text: String(+d.slice(8)) }), d.slice(8) === "01" ? h("span.cal-mon", { text: D.MONTHS[+d.slice(5, 7) - 1] }) : null);
      var cell = h(cls, {
        role: "gridcell",
        "data-drop": "day:" + d,
        onclick: function (e) {
          if (e.target.closest(".cal-chip, .cal-more")) return;
          dayBtn.click();
        }
      }, dayBtn);
      if (small) {
        var dots = h("div.cal-dots", { "aria-hidden": "true" });
        items.slice(0, 4).forEach(function (it) {
          dots.appendChild(h("span.dot" + (it.t.done ? ".is-done" : "") + (it.ghost ? ".is-ghost" : ""), { style: { "--c": A.listColor(it.t.list) } }));
        });
        cell.appendChild(dots);
      } else {
        var list = h("div.cal-items");
        var show = items.length <= 3 ? items : items.slice(0, 2);
        show.forEach(function (it) { list.appendChild(chip(it)); });
        if (items.length > 3) {
          list.appendChild(h("button.cal-more", {
            type: "button",
            onclick: function (e) {
              e.stopPropagation();
              addPopover(dayBtn, d);
            }
          }, "+" + (items.length - 2) + " more"));
        }
        cell.appendChild(list);
      }
      row.appendChild(cell);
    });
    body.appendChild(grid);
    if (small) body.appendChild(agenda(picked || td, by));
  }

  function renderWeek(body, td) {
    var ws = A.weekStart();
    var days = D.weekDays(cur, ws);
    var by = collect(days[0], days[6]);
    var tabDay = focusDay && days.indexOf(focusDay) >= 0 ? focusDay : (days.indexOf(td) >= 0 ? td : days[0]);
    var wrap = h("div.cal-week", { role: "grid", "aria-label": "Week of " + D.longLabel(days[0], { dayFirst: A.dayFirst }) });
    days.forEach(function (d) {
      var items = by[d] || [];
      var col = h("div.cal-col" + (d === td ? ".is-today" : "") + (d < td ? ".is-past" : ""), { role: "gridcell", "data-drop": "day:" + d });
      col.appendChild(h("button.cal-col-head", {
        type: "button",
        tabindex: d === tabDay ? "0" : "-1",
        "aria-label": D.longLabel(d, { dayFirst: A.dayFirst, year: true }) + (items.length ? ", " + A.plural(items.length, "task") : ""),
        dataset: { fkey: "calday:" + d },
        onclick: function (e) {
          focusDay = d;
          addPopover(e.currentTarget, d);
        },
        onkeydown: function (e) { dayKeys(e, d); }
      }, h("span.cal-col-wd", { text: D.WEEKDAYS[D.weekday(d)] }), h("span.cal-col-num", { text: String(+d.slice(8)) })));
      var list = h("div.cal-col-items.scroll");
      items.forEach(function (it) { list.appendChild(chip(it, true)); });
      col.appendChild(list);
      col.appendChild(h("button.cal-col-add", {
        type: "button",
        "aria-label": "Add a task on " + D.longLabel(d, { dayFirst: A.dayFirst }),
        tabindex: "-1",
        onclick: function (e) { addPopover(e.currentTarget, d); }
      }, icon("plus")));
      wrap.appendChild(col);
    });
    body.appendChild(wrap);
  }

  // The tapped day's tasks, under the grid on a phone.
  function agenda(day, by) {
    var items = by[day] || collect(day, day)[day] || [];
    var box = h("section.cal-agenda", { "aria-label": D.longLabel(day, { dayFirst: A.dayFirst }) });
    box.appendChild(h("h3.cal-agenda-head", { text: A.dateLabel(day) === D.longLabel(day, { dayFirst: A.dayFirst }) ? A.dateLabel(day) : A.dateLabel(day) + " · " + D.longLabel(day, { dayFirst: A.dayFirst }) }));
    var list = h("div.task-list", { role: "list" });
    items.forEach(function (it) {
      if (it.ghost) {
        list.appendChild(h("div.task.is-ghost", { role: "listitem" },
          h("span.check-ghost", { "aria-hidden": "true" }, icon("repeat")),
          h("button.task-main", { type: "button", onclick: function (e) { A.openTask(it.t.id, e.detail === 0); } },
            h("span.task-line", null, h("span.task-title", { text: it.t.title || "Untitled" }), h("span.when", { text: "Repeats" })))));
      } else list.appendChild(A.taskRow(it.t, { noDate: !it.t.time, showList: it.t.list !== "inbox", drag: false, fkey: "ag:" }));
    });
    if (!items.length) list.appendChild(h("p.cal-pop-empty", { text: "Nothing on this day." }));
    box.appendChild(list);
    var input = h("input.field-input", {
      type: "text", maxlength: "500", placeholder: "Add a task on " + A.dateLabel(day),
      "aria-label": "Add a task on " + D.longLabel(day, { dayFirst: A.dayFirst }),
      dataset: { fkey: "ag-add" },
      onkeydown: function (e) {
        if (e.key !== "Enter" || !input.value.trim()) return;
        e.preventDefault();
        A.addTask(input.value, { due: day });
      }
    });
    box.appendChild(h("div.cal-pop-add", null, icon("plus"), input));
    return box;
  }

  function renderSide() {
    var undated = A.db.tasks.filter(function (t) { return !t.deletedAt && !t.done && !t.due; });
    undated = M.sortTasks(undated, "priority");
    var side = h("aside.cal-side", { "aria-label": "Tasks without a date" });
    side.appendChild(h("div.cal-side-head", null, h("h3", { text: "No date" }), h("span.group-count", { text: String(undated.length) })));
    side.appendChild(h("p.cal-side-hint", { text: undated.length ? "Drag a task onto a day to schedule it." : "Every task has a date." }));
    var list = h("div.task-list.scroll", { role: "list" });
    undated.forEach(function (t) { list.appendChild(A.taskRow(t, { compact: true, showList: false, fkey: "side:" })); });
    side.appendChild(list);
    return side;
  }

  function render() {
    var td = A.today();
    if (!cur) cur = td;
    var p = prefs();
    var week = p.mode === "week";
    ui.clear(root);
    var title = week ? weekTitle() : D.monthTitle(cur);
    function shift(n) {
      cur = week ? D.addDays(cur, 7 * n) : D.addMonths(D.startOfMonth(cur), n, 1);
      focusDay = null;
      render();
    }
    root.appendChild(h("div.view-head.cal-head", null,
      h("h2.view-title", { text: title }),
      h("div.cal-nav", null,
        h("button.icon-btn.icon-btn-sm", { type: "button", "aria-label": week ? "Previous week" : "Previous month", dataset: { fkey: "cal-prev" }, onclick: function () { shift(-1); } }, icon("left")),
        h("button.pill-btn", { type: "button", dataset: { fkey: "cal-today" }, onclick: function () { cur = td; picked = td; focusDay = null; render(); } }, "Today"),
        h("button.icon-btn.icon-btn-sm", { type: "button", "aria-label": week ? "Next week" : "Next month", dataset: { fkey: "cal-next" }, onclick: function () { shift(1); } }, icon("right"))),
      h("span.spacer"),
      h("div.seg", { role: "group", "aria-label": "Calendar layout" },
        h("button", { type: "button", "aria-pressed": String(!week), dataset: { fkey: "cal-month" }, onclick: function () { setPref({ mode: "month" }); } }, "Month"),
        h("button", { type: "button", "aria-pressed": String(week), dataset: { fkey: "cal-week" }, onclick: function () { setPref({ mode: "week" }); } }, "Week")),
      h("button.icon-btn", {
        type: "button", "aria-label": "Calendar options", dataset: { fkey: "cal-menu" },
        onclick: function (e) {
          ui.menu(e.currentTarget, [
            { label: "Show completed tasks", checked: p.done, run: function () { setPref({ done: !p.done }); } },
            { label: "Show tasks with no date", checked: p.side, run: function () { setPref({ side: !p.side }); } }
          ], { align: "end", label: "Calendar options" });
        }
      }, icon("more"))));

    var layout = h("div.cal-layout" + (p.side ? ".with-side" : ""));
    var body = h("div.cal-body");
    if (week) renderWeek(body, td);
    else renderMonth(body, td);
    layout.appendChild(body);
    if (p.side) layout.appendChild(renderSide());
    root.appendChild(layout);
  }

  function weekTitle() {
    var days = D.weekDays(cur, A.weekStart());
    var a = D.parts(days[0]), b = D.parts(days[6]);
    if (a.m === b.m) return D.MONTHS_LONG[a.m] + " " + a.d + "–" + b.d + ", " + b.y;
    return D.MONTHS[a.m] + " " + a.d + " – " + D.MONTHS[b.m] + " " + b.d + ", " + b.y;
  }

  function setPref(patch) {
    Object.assign(A.db.prefs.calendar, patch);
    A.save();
    render();
  }

  kit.views = kit.views || {};
  kit.views.calendar = {
    mount: mount,
    render: render,
    show: function (day) {
      cur = day;
      picked = day;
    }
  };
})(window.TututodoKit = window.TututodoKit || {});
