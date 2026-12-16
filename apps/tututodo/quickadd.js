/* ── Tututodo · quick add ────────────────────────────────────────────────
   Reads the details people type along with a task:

     "Call mom tomorrow 5pm !high #family"
     "Water plants every sat 9am ~Home"
     "Pay rent every 1st"
     "Dentist dec 3 at 2:30"

   parse(text, ctx) finds, in this order, and cuts out of the title:
     repeat     every day / weekday / other week / 3 months, every mon and
                thu, every 15th, every dec 25, daily, weekly, monthly ...
     date       today, tonight, tomorrow, the day after tomorrow, fri, next
                fri, this weekend, next week / month, in 3 days, in 2 hours,
                dec 25, 25 december, 2026-12-25, 12/25 (day-first where the
                locale writes dates that way); "on", "by" and "due" in
                front of a date go with it, "morning" / "evening" after it
                set a time
     time       5pm, 5:30 pm, 17:00, at 5 (1-6 read as afternoon), noon
     priority   !high !medium !low !none (or !h !m !l, !3 !2 !1, !!! !! !)
     tags       #word, any number of them
     list       ~name, matching the start of a list's name

   ctx: { today, now (minutes past midnight), weekStart, dayFirst,
          lists: [{ id, name }], ignore: { date, time, repeat, ... } }.
   Anything in `ignore` is left in the title: the quick-add bar shows what
   it found as chips, and dismissing one re-parses without it.          */
(function (kit) {
  "use strict";

  var D = kit.dates;

  var W = "\\p{L}\\p{N}_";
  var B = "(?<![" + W + "])";
  var E = "(?![" + W + "])";
  var MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
  var WD = "(?:sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)";
  var WD_LIST = WD + "(?:(?:\\s*,\\s*|\\s*&\\s*|\\s+and\\s+)" + WD + ")*";
  var WD_RUN = WD + "(?:(?:\\s*,\\s*|\\s*&\\s*|\\s+and\\s+|\\s+)" + WD + ")*";
  var NUM = "(\\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)";
  var ORD = "(?:st|nd|rd|th)?";
  var LEAD = "(?:(?:on|by|due)\\s+)?";
  var PART = "(?:\\s+(?:in\\s+the\\s+)?(?<part>morning|afternoon|evening|night))?";

  var NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  var PART_TIMES = { morning: "09:00", afternoon: "14:00", evening: "18:00", night: "20:00" };
  // Words that are weekdays only when something says so ("on sat", "next sun").
  var SHY_DAYS = { sat: 1, sun: 1, wed: 1 };

  function num(s) {
    s = s.toLowerCase();
    return NUMBERS[s] || parseInt(s, 10);
  }

  function wdIndex(s) { return ["su", "mo", "tu", "we", "th", "fr", "sa"].indexOf(s.slice(0, 2).toLowerCase()); }

  function monthIndex(s) { return ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(s.slice(0, 3).toLowerCase()); }

  function weekdaysIn(s) {
    var days = [];
    s.replace(new RegExp(B + WD + E, "giu"), function (w) {
      var i = wdIndex(w);
      if (days.indexOf(i) < 0) days.push(i);
      return w;
    });
    return days.sort();
  }

  /* A scan keeps the text with every recognised piece blanked out (so
     positions stay put) and the list of what was cut. */
  function Scan(text) {
    this.s = text;
    this.spans = [];
  }

  // Try `source` (wrapped in word boundaries unless raw) at each place it
  // matches until `fn` accepts one; cut that one out.
  Scan.prototype.take = function (kind, source, fn, raw) {
    var re = new RegExp(raw ? source : B + source + E, "giu");
    var m;
    while ((m = re.exec(this.s))) {
      if (fn(m) === false) {
        re.lastIndex = m.index + 1;
        continue;
      }
      this.cut(kind, m.index, m[0].length);
      return true;
    }
    return false;
  };

  Scan.prototype.cut = function (kind, at, len) {
    this.spans.push({ kind: kind, start: at, end: at + len, text: this.s.slice(at, at + len) });
    this.s = this.s.slice(0, at) + new Array(len + 1).join(" ") + this.s.slice(at + len);
  };

  function partOf(m) {
    return m.groups && m.groups.part ? m.groups.part.toLowerCase() : null;
  }

  /* ── Repeat ───────────────────────────────────────────────────────── */
  function readRepeat(sc, st) {
    var EVERY = "(?:every|each)\\s+";
    return (
      sc.take("repeat", EVERY + "(\\d{1,2})(?:st|nd|rd|th)(?:\\s+of\\s+(?:the|each|every)\\s+month)?", function (m) {
        var d = +m[1];
        if (d < 1 || d > 31) return false;
        st.repeat = { unit: "month", every: 1, anchor: d };
        st.dom = d;
      }) ||
      sc.take("repeat", EVERY + "(other\\s+)?" + WD_RUN, function (m) {
        st.repeat = { unit: "week", every: m[1] ? 2 : 1, days: weekdaysIn(m[0]) };
      }) ||
      sc.take("repeat", EVERY + NUM + "\\s+(day|week|month|year)s?(?:\\s+on\\s+(" + WD_LIST + "))?", function (m) {
        var n = num(m[1]);
        if (!(n >= 1 && n <= 999)) return false;
        st.repeat = { unit: m[2].toLowerCase(), every: n };
        if (m[3] && st.repeat.unit === "week") st.repeat.days = weekdaysIn(m[3]);
      }) ||
      sc.take("repeat", EVERY + "(other\\s+)?(day|weekday|weekend|week|month|year|morning|afternoon|evening|night)(?:\\s+on\\s+(" + WD_LIST + "))?", function (m) {
        var w = m[2].toLowerCase();
        var every = m[1] ? 2 : 1;
        if (PART_TIMES[w]) {
          st.repeat = { unit: "day", every: every };
          st.part = w;
        } else if (w === "weekday") st.repeat = { unit: "week", every: 1, days: [1, 2, 3, 4, 5] };
        else if (w === "weekend") st.repeat = { unit: "week", every: 1, days: [0, 6] };
        else st.repeat = { unit: w, every: every };
        if (m[3] && st.repeat.unit === "week") st.repeat.days = weekdaysIn(m[3]);
      }) ||
      // "every dec 25": yearly, and the date itself is read next.
      sc.take("repeat", "(?:every|each)(?=\\s+(?:" + MONTH + "\\s+\\d|\\d{1,2}" + ORD + "\\s+(?:of\\s+)?" + MONTH + "))", function () {
        st.repeat = { unit: "year", every: 1 };
      }) ||
      sc.take("repeat", "(daily|nightly|weekly|biweekly|fortnightly|monthly|quarterly|yearly|annually|weekdays|weekends)", function (m) {
        var w = m[1].toLowerCase();
        st.repeat = {
          daily: { unit: "day", every: 1 },
          nightly: { unit: "day", every: 1 },
          weekly: { unit: "week", every: 1 },
          biweekly: { unit: "week", every: 2 },
          fortnightly: { unit: "week", every: 2 },
          monthly: { unit: "month", every: 1 },
          quarterly: { unit: "month", every: 3 },
          yearly: { unit: "year", every: 1 },
          annually: { unit: "year", every: 1 },
          weekdays: { unit: "week", every: 1, days: [1, 2, 3, 4, 5] },
          weekends: { unit: "week", every: 1, days: [0, 6] }
        }[w];
        if (w === "nightly") st.part = "night";
      })
    );
  }

  /* ── Date ─────────────────────────────────────────────────────────── */

  // A month and day without a year means the next one to come.
  function upcoming(today, m, d, y) {
    if (m < 0 || m > 11 || d < 1) return null;
    if (y != null) {
      if (y < 100) y += 2000;
      if (y < 1970 || y > 2200 || d > D.daysInMonth(y, m)) return null;
      return D.make(y, m, d);
    }
    if (d > (m === 1 ? 29 : D.daysInMonth(2001, m))) return null;
    // This year's if it is still to come, else the next year that has it
    // (Feb 29 waits for a leap year).
    var ty = D.parts(today).y;
    for (var yy = ty; yy < ty + 9; yy++) {
      if (d > D.daysInMonth(yy, m)) continue;
      var c = D.make(yy, m, d);
      if (c >= today) return c;
    }
    return null;
  }

  function readDate(sc, st, ctx) {
    var today = ctx.today, ws = ctx.weekStart || 0;
    function set(day, m) {
      if (!day) return false;
      st.due = day;
      if (m) st.part = partOf(m) || st.part;
    }
    return (
      sc.take("date", LEAD + "(?:the\\s+)?day\\s+after\\s+tomorrow" + PART, function (m) {
        return set(D.addDays(today, 2), m);
      }) ||
      sc.take("date", LEAD + "(today|tonight|tomorrow|tmrw?|tmw|tomorow)" + PART, function (m) {
        var w = m[1].toLowerCase();
        if (w === "tonight") st.part = "night";
        return set(w === "today" || w === "tonight" ? today : D.addDays(today, 1), m);
      }) ||
      sc.take("date", "this\\s+(morning|afternoon|evening)", function (m) {
        st.part = m[1].toLowerCase();
        return set(today);
      }) ||
      sc.take("date", LEAD + "(this|next)\\s+(weekend|week|month|year)", function (m) {
        var which = m[1].toLowerCase(), what = m[2].toLowerCase();
        var p = D.parts(today);
        if (what === "weekend") {
          var sat = D.addDays(today, (6 - D.weekday(today) + 7) % 7);
          if (D.weekday(today) === 0) sat = D.addDays(today, -1);
          if (which === "this") return set(sat < today ? today : sat);
          var nextWeek = D.addDays(D.startOfWeek(today, ws), 7);
          return set(D.addDays(nextWeek, (6 - ws + 7) % 7));
        }
        if (which === "this") return false;
        if (what === "week") return set(D.addDays(D.startOfWeek(today, ws), 7));
        if (what === "month") return set(D.make(p.y, p.m + 1, 1));
        return set(D.make(p.y + 1, 0, 1));
      }) ||
      sc.take("date", "in\\s+" + NUM + "\\s+(day|week|month|year)s?", function (m) {
        var n = num(m[1]), u = m[2].toLowerCase();
        if (!(n >= 1 && n <= 999)) return false;
        if (u === "day") return set(D.addDays(today, n));
        if (u === "week") return set(D.addDays(today, 7 * n));
        return set(D.addMonths(today, u === "month" ? n : 12 * n));
      }) ||
      sc.take("date", "in\\s+" + NUM + "\\s+(hour|hr|minute|min)s?", function (m) {
        var n = num(m[1]), u = m[2].toLowerCase();
        if (!(n >= 1 && n <= 999)) return false;
        var at = (ctx.now || 0) + (u === "hour" || u === "hr" ? 60 * n : n);
        at = Math.ceil(at / 5) * 5;
        st.time = D.hhmm(at);
        return set(D.addDays(today, Math.floor(at / 1440)));
      }) ||
      sc.take("date", LEAD + MONTH + "\\s+(\\d{1,2})" + ORD + "(?:,?\\s+(\\d{4}))?" + PART, function (m) {
        return set(upcoming(today, monthIndex(m[1]), +m[2], m[3] ? +m[3] : null), m);
      }) ||
      sc.take("date", LEAD + "(?:the\\s+)?(\\d{1,2})" + ORD + "\\s+(?:of\\s+)?" + MONTH + "(?:,?\\s+(\\d{4}))?" + PART, function (m) {
        return set(upcoming(today, monthIndex(m[2]), +m[1], m[3] ? +m[3] : null), m);
      }) ||
      sc.take("date", LEAD + "(\\d{4})-(\\d{1,2})-(\\d{1,2})" + PART, function (m) {
        return set(upcoming(today, +m[2] - 1, +m[3], +m[1]), m);
      }) ||
      sc.take("date", LEAD + "(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?" + PART, function (m) {
        var a = +m[1], b = +m[2];
        var mo = ctx.dayFirst ? b : a, d = ctx.dayFirst ? a : b;
        return set(upcoming(today, mo - 1, d, m[3] ? +m[3] : null), m);
      }) ||
      sc.take("date", LEAD + "(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2})" + PART, function (m) {
        return set(upcoming(today, +m[2] - 1, +m[1], +m[3]), m);
      }) ||
      sc.take("date", "(?:(on|this|next|coming|by|due)\\s+)?(" + WD + ")" + PART, function (m) {
        var lead = m[1] ? m[1].toLowerCase() : "";
        var word = m[2].toLowerCase();
        if (!lead && SHY_DAYS[word]) return false;
        var wd = wdIndex(word);
        if (lead === "next") {
          var nextWeek = D.addDays(D.startOfWeek(today, ws), 7);
          return set(D.addDays(nextWeek, (wd - ws + 7) % 7), m);
        }
        return set(D.addDays(today, (wd - D.weekday(today) + 7) % 7), m);
      })
    );
  }

  /* ── Time ─────────────────────────────────────────────────────────── */
  // A bare hour: 1-6 is afternoon (nobody books "at 3" for 3am), 7-12 as is.
  function guessHour(h) { return h >= 1 && h <= 6 ? h + 12 : h; }

  function readTime(sc, st) {
    function set(h, min) {
      if (h > 23 || min > 59) return false;
      st.time = D.pad(h) + ":" + D.pad(min);
    }
    return (
      sc.take("time", "(?:(?:at|@)\\s*)?(\\d{1,2})(?::(\\d{2}))?\\s?([ap])\\.?m\\.?(?![" + W + "])", function (m) {
        var h = +m[1], min = m[2] ? +m[2] : 0;
        if (h < 1 || h > 12) return false;
        if (m[3].toLowerCase() === "p" && h < 12) h += 12;
        if (m[3].toLowerCase() === "a" && h === 12) h = 0;
        return set(h, min);
      }) ||
      sc.take("time", "(?:(?:at|@)\\s*)?(\\d{1,2}):(\\d{2})", function (m) {
        var h = +m[1];
        // "09:00" and "17:00" are clock times; "3:30" is a guess.
        if (m[1].length === 1) h = guessHour(h);
        return set(h, +m[2]);
      }) ||
      sc.take("time", "(?:at|@)\\s*(\\d{1,2})", function (m) {
        return set(m[1].length === 1 || +m[1] <= 12 ? guessHour(+m[1]) : +m[1], 0);
      }) ||
      sc.take("time", "(?:at\\s+)?(noon|midday)", function () {
        return set(12, 0);
      })
    );
  }

  /* ── Priority, tags, list ─────────────────────────────────────────── */
  var PRIORITY_WORDS = { high: 3, hi: 3, h: 3, "3": 3, medium: 2, med: 2, m: 2, "2": 2, low: 1, lo: 1, l: 1, "1": 1, none: 0, no: 0, "0": 0 };

  function readPriority(sc, st) {
    return sc.take("priority", "(?<!\\S)(?:!(high|hi|h|medium|med|m|low|lo|l|none|no|[0-3])|(!{1,3}))(?!\\S)", function (m) {
      st.priority = m[1] != null ? PRIORITY_WORDS[m[1].toLowerCase()] : m[2].length;
    }, true);
  }

  function readTags(sc, st) {
    var found = false;
    while (sc.take("tag", "(?<!\\S)#((?=[" + W + "\\-/]*\\p{L})[" + W + "][" + W + "\\-/]*)", function (m) {
      var tag = m[1].toLowerCase().replace(/[-/]+$/, "");
      if (st.tags.indexOf(tag) < 0) st.tags.push(tag);
    }, true)) found = true;
    return found;
  }

  function squash(s) { return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""); }

  function findList(word, lists) {
    var w = squash(word);
    if (!w) return null;
    var exact = null, prefix = null;
    (lists || []).forEach(function (l) {
      var n = squash(l.name);
      if (n === w && !exact) exact = l.id;
      else if (n.indexOf(w) === 0 && !prefix) prefix = l.id;
    });
    if (exact) return exact;
    if (w === "inbox") return "inbox";
    return prefix || ("inbox".indexOf(w) === 0 ? "inbox" : null);
  }

  function readList(sc, st, ctx) {
    return sc.take("list", "(?<!\\S)~([" + W + "\\-]+)", function (m) {
      var id = findList(m[1], ctx.lists);
      if (!id) return false;
      st.list = id;
    }, true);
  }

  /* ── All together ─────────────────────────────────────────────────── */
  function parse(text, ctx) {
    ctx = ctx || {};
    var ignore = ctx.ignore || {};
    var today = ctx.today;
    var sc = new Scan(String(text || ""));
    var st = { due: null, time: null, repeat: null, priority: null, tags: [], list: null, part: null, dom: null };

    if (!ignore.repeat) readRepeat(sc, st);
    if (!ignore.date) readDate(sc, st, ctx);
    if (!ignore.time && !st.time) readTime(sc, st);
    if (!ignore.priority) readPriority(sc, st);
    if (!ignore.tag) readTags(sc, st);
    if (!ignore.list) readList(sc, st, ctx);

    if (!st.time && st.part && !ignore.time) st.time = PART_TIMES[st.part];

    var repeat = st.repeat ? D.cleanRepeat(st.repeat) : null;
    // Without a date, a repeat starts on its first turn from the view's day
    // (ctx.base: Today, a calendar day) or from today, skipping today when
    // its time has gone. A bare time lands on the view's day, or else on its
    // next turn: today if still to come, otherwise tomorrow.
    var due = st.due, ws = ctx.weekStart || 0, now = ctx.now || 0;
    var base = D.isIso(ctx.base) ? ctx.base : null;
    var gone = st.time && D.minutes(st.time) <= now;
    if (repeat && !due) {
      due = D.firstOnOrAfter(repeat, base && base > today ? base : today, ws);
      if (due === today && gone) due = D.firstOnOrAfter(repeat, D.addDays(today, 1), ws);
    }
    if (st.time && !due) due = base || (gone ? D.addDays(today, 1) : today);
    if (repeat && (repeat.unit === "month" || repeat.unit === "year") && !repeat.anchor) {
      repeat.anchor = D.parts(due).d;
    }

    var found = {};
    sc.spans.forEach(function (s) {
      var k = s.kind;
      found[k] = found[k] ? found[k] + " " + s.text.trim() : s.text.trim();
    });

    return {
      title: sc.s.replace(/\s+/g, " ").trim().replace(/[\s,;:\u2013\u2014-]+$/, ""),
      due: due,
      time: due ? st.time : null,
      repeat: repeat,
      priority: st.priority,
      tags: st.tags,
      list: st.list,
      found: found,
      spans: sc.spans
    };
  }

  kit.quick = { parse: parse, findList: findList };
})(window.TututodoKit = window.TututodoKit || {});
