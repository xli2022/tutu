/* ── Tututodo · picker ───────────────────────────────────────────────────
   The date / time / repeat popover, and the small priority and list menus.
   Changes apply as they are made (each one can be undone), so closing the
   picker any way at all keeps what was picked.                          */
(function (kit) {
  "use strict";

  var D = kit.dates, M = kit.model, ui = kit.ui, h = ui.h, icon = ui.icon;

  var REPEAT_UNITS = [["day", "day", "days"], ["week", "week", "weeks"], ["month", "month", "months"], ["year", "year", "years"]];

  function presetKey(r, due) {
    if (!r) return "";
    if (r.fromDone || r.every !== 1) return "custom";
    var days = (r.days || []).join(",");
    if (r.unit === "day") return "day";
    if (r.unit === "week" && days === "1,2,3,4,5") return "weekday";
    if (r.unit === "week" && (!days || (due && days === String(D.weekday(due))))) return "week";
    if (r.unit === "month" && (!r.anchor || (due && r.anchor === D.parts(due).d))) return "month";
    if (r.unit === "year" && (!r.anchor || (due && r.anchor === D.parts(due).d))) return "year";
    return "custom";
  }

  function preset(key, due) {
    var p = D.parts(due);
    switch (key) {
      case "day": return { unit: "day", every: 1 };
      case "weekday": return { unit: "week", every: 1, days: [1, 2, 3, 4, 5] };
      case "week": return { unit: "week", every: 1, days: [D.weekday(due)] };
      case "month": return { unit: "month", every: 1, anchor: p.d };
      case "year": return { unit: "year", every: 1, anchor: p.d };
    }
    return null;
  }

  /* opts: { value: { due, time, repeat }, today, weekStart, h12, dayFirst,
             onChange(patch) }                                            */
  function date(anchor, opts) {
    var v = { due: opts.value.due || null, time: opts.value.time || null, repeat: opts.value.repeat || null };
    var month = D.startOfMonth(v.due || opts.today);
    var custom = presetKey(v.repeat, v.due) === "custom";
    var focusDay = null;

    return ui.popover(anchor, {
      cls: "picker",
      label: "Date and time",
      build: function (pop, api) {
        function commit(patch) {
          Object.assign(v, patch);
          if ((v.time || v.repeat) && !v.due) v.due = opts.today;
          if (!v.due) {
            v.time = null;
            v.repeat = null;
          }
          if (v.repeat) {
            v.repeat = D.cleanRepeat(v.repeat);
            if ((v.repeat.unit === "month" || v.repeat.unit === "year") && !v.repeat.anchor) v.repeat.anchor = D.parts(v.due).d;
          }
          opts.onChange({ due: v.due, time: v.time, repeat: v.repeat });
          draw();
        }

        function quick(label, ico, day) {
          var on = day === v.due || (!day && !v.due);
          return h("button.pk-quick" + (on ? ".is-on" : ""), {
            type: "button",
            title: label,
            onclick: function () {
              if (day) month = D.startOfMonth(day);
              commit({ due: day });
              if (!day) api.close(true);
            }
          }, icon(ico), h("span", { text: label }));
        }

        function draw() {
          var keep = document.activeElement && pop.contains(document.activeElement) ? document.activeElement.dataset.pk : null;
          ui.clear(pop);
          var td = opts.today, ws = opts.weekStart;
          var nextWeek = D.addDays(D.startOfWeek(td, ws), 7);

          pop.appendChild(h("div.pk-quicks",
            null,
            quick("Today", "sun", td),
            quick("Tomorrow", "arrow", D.addDays(td, 1)),
            quick("Next week", "week", nextWeek),
            quick("No date", "x", null)));

          // Month grid
          var grid = h("div.pk-grid", { role: "grid", "aria-label": D.monthTitle(month) });
          var head = h("div.pk-row.pk-wd", { role: "row" });
          for (var i = 0; i < 7; i++) head.appendChild(h("span", { role: "columnheader", text: D.WEEKDAYS[(ws + i) % 7].slice(0, 2) }));
          grid.appendChild(head);
          var days = D.monthGrid(month, ws);
          var row;
          days.forEach(function (d, i) {
            if (i % 7 === 0) {
              row = h("div.pk-row", { role: "row" });
              grid.appendChild(row);
            }
            var cls = "pk-day";
            if (d.slice(0, 7) !== month.slice(0, 7)) cls += ".is-out";
            if (d === td) cls += ".is-today";
            if (d === v.due) cls += ".is-on";
            if (d < td) cls += ".is-past";
            var tab = d === (focusDay || v.due || (month.slice(0, 7) === td.slice(0, 7) ? td : month)) ? "0" : "-1";
            row.appendChild(h("button." + cls, {
              type: "button",
              role: "gridcell",
              tabindex: tab,
              "aria-selected": String(d === v.due),
              "aria-label": D.longLabel(d, { dayFirst: opts.dayFirst, year: true }),
              dataset: { pk: "d" + d, day: d },
              text: String(+d.slice(8)),
              onclick: function () {
                focusDay = d;
                if (d.slice(0, 7) !== month.slice(0, 7)) month = D.startOfMonth(d);
                commit({ due: d });
              },
              onkeydown: function (e) {
                var step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
                if (!step) return;
                e.preventDefault();
                focusDay = D.addDays(d, step);
                if (focusDay.slice(0, 7) !== month.slice(0, 7)) month = D.startOfMonth(focusDay);
                draw();
                var b = pop.querySelector('[data-day="' + focusDay + '"]');
                if (b) b.focus();
              }
            }));
          });

          pop.appendChild(h("div.pk-month",
            null,
            h("button.pk-nav", { type: "button", "aria-label": "Previous month", dataset: { pk: "prev" }, onclick: function () { month = D.addMonths(month, -1, 1); focusDay = null; draw(); } }, icon("left")),
            h("span.pk-title", { text: D.monthTitle(month) }),
            h("button.pk-nav", { type: "button", "aria-label": "Next month", dataset: { pk: "next" }, onclick: function () { month = D.addMonths(month, 1, 1); focusDay = null; draw(); } }, icon("right"))));
          pop.appendChild(grid);

          // Time
          var timeIn = h("input.pk-time", {
            type: "time",
            value: v.time || "",
            "aria-label": "Time",
            dataset: { pk: "time" },
            onchange: function () { commit({ time: timeIn.value || null }); }
          });
          pop.appendChild(h("div.pk-line",
            null,
            icon("clock"),
            h("span.pk-label", { text: "Time" }),
            timeIn,
            v.time ? h("button.pk-clear", { type: "button", "aria-label": "Remove time", dataset: { pk: "notime" }, onclick: function () { commit({ time: null }); } }, icon("x")) : null));

          // Repeat
          var due = v.due || td;
          var p = D.parts(due);
          var key = custom ? "custom" : presetKey(v.repeat, v.due);
          var sel = h("select.pk-select", {
            "aria-label": "Repeat",
            dataset: { pk: "repeat" },
            onchange: function () {
              custom = sel.value === "custom";
              if (custom) commit({ repeat: v.repeat || preset("week", due) });
              else commit({ repeat: preset(sel.value, due) });
            }
          },
          h("option", { value: "", text: "Never" }),
          h("option", { value: "day", text: "Daily" }),
          h("option", { value: "weekday", text: "Weekdays" }),
          h("option", { value: "week", text: "Weekly on " + D.WEEKDAYS_LONG[D.weekday(due)] }),
          h("option", { value: "month", text: "Monthly on the " + D.ordinal(p.d) }),
          h("option", { value: "year", text: "Yearly on " + (opts.dayFirst ? p.d + " " + D.MONTHS[p.m] : D.MONTHS[p.m] + " " + p.d) }),
          h("option", { value: "custom", text: "Custom…" }));
          sel.value = key;
          pop.appendChild(h("div.pk-line", null, icon("repeat"), h("span.pk-label", { text: "Repeat" }), sel));

          if (custom && v.repeat) pop.appendChild(customEditor());
          if (v.repeat) pop.appendChild(h("p.pk-summary", { text: D.describeRepeat(v.repeat, ws) }));

          pop.appendChild(h("div.pk-foot",
            null,
            h("button.btn.btn-ghost.btn-xs", { type: "button", dataset: { pk: "clear" }, onclick: function () { commit({ due: null }); api.close(true); } }, "Clear"),
            h("button.btn.btn-pink.btn-xs", { type: "button", dataset: { pk: "done" }, onclick: function () { api.close(true); } }, "Done")));

          if (keep) {
            var again = pop.querySelector('[data-pk="' + keep + '"]');
            if (again) again.focus({ preventScroll: true });
          }
          api.place();
        }

        function customEditor() {
          var r = v.repeat;
          var box = h("div.pk-custom");
          var every = h("input.pk-every", {
            type: "number", min: "1", max: "99", value: String(r.every || 1), "aria-label": "Repeat every",
            dataset: { pk: "every" },
            onchange: function () { commit({ repeat: Object.assign({}, r, { every: Math.max(1, Math.min(99, +every.value || 1)) }) }); }
          });
          var unit = h("select.pk-select", {
            "aria-label": "Unit",
            dataset: { pk: "unit" },
            onchange: function () {
              var u = unit.value;
              var next = { unit: u, every: r.every, fromDone: r.fromDone };
              if (u === "week") next.days = [D.weekday(v.due)];
              commit({ repeat: next });
            }
          }, REPEAT_UNITS.map(function (x) {
            return h("option", { value: x[0], text: (r.every || 1) === 1 ? x[1] : x[2] });
          }));
          unit.value = r.unit;
          box.appendChild(h("div.pk-line", null, h("span.pk-label", { text: "Every" }), every, unit));
          if (r.unit === "week") {
            var ws = opts.weekStart;
            var days = h("div.pk-days", { role: "group", "aria-label": "On these days" });
            for (var i = 0; i < 7; i++) {
              (function (wd) {
                var on = (r.days || []).indexOf(wd) >= 0;
                days.appendChild(h("button.pk-dow" + (on ? ".is-on" : ""), {
                  type: "button",
                  "aria-pressed": String(on),
                  "aria-label": D.WEEKDAYS_LONG[wd],
                  dataset: { pk: "dow" + wd },
                  text: D.WEEKDAYS[wd].slice(0, 2),
                  onclick: function () {
                    var set = (r.days || []).filter(function (x) { return x !== wd; });
                    if (!on) set.push(wd);
                    var next = Object.assign({}, r, { days: set });
                    var patch = { repeat: next };
                    if (set.length && set.indexOf(D.weekday(v.due)) < 0) patch.due = D.firstOnOrAfter(D.cleanRepeat(next), v.due, ws);
                    commit(patch);
                  }
                }));
              })((ws + i) % 7);
            }
            box.appendChild(days);
          }
          var fromDone = h("input", {
            type: "checkbox", checked: !!r.fromDone, dataset: { pk: "fromdone" },
            onchange: function () { commit({ repeat: Object.assign({}, r, { fromDone: fromDone.checked }) }); }
          });
          box.appendChild(h("label.pk-check", null, fromDone, h("span", { text: "Count from the day it's done" })));
          return box;
        }

        draw();
      }
    });
  }

  var PRIORITY_CLASSES = ["p0", "p1", "p2", "p3"];

  function priority(anchor, value, onPick) {
    return ui.menu(anchor, [3, 2, 1, 0].map(function (p) {
      return {
        label: p ? M.PRIORITY_NAMES[p] + " priority" : "No priority",
        icon: "flag",
        iconCls: PRIORITY_CLASSES[p],
        hint: "!!!".slice(0, p),
        checked: value === p,
        run: function () { onPick(p); }
      };
    }), { label: "Priority" });
  }

  function list(anchor, db, value, onPick) {
    var items = [{ label: "Inbox", icon: "inbox", checked: value === "inbox", run: function () { onPick("inbox"); } }];
    db.lists.forEach(function (l) {
      items.push({ label: l.name, dot: M.COLORS[l.color], checked: value === l.id, run: function () { onPick(l.id); } });
    });
    return ui.menu(anchor, items, { label: "List" });
  }

  kit.picker = { date: date, priority: priority, list: list };
})(window.TututodoKit = window.TututodoKit || {});
