# tutu

A little arcade of self-contained web apps, published to GitHub Pages.

**Live:** https://xli2022.github.io/tutu/

## Layout

The site is served straight from the repository root, so the site files *are*
the repo:

```
index.html                   # the hub ("Tutu 2U"): renders a card per app
.nojekyll                    # serve files as-is; do not run Jekyll
assets/
  site.css                   # shared design system: Midnight (surfaces, accent, buttons, backdrop)
  brutal.css                 # Pop theme on top of site.css (hub + Tututodo)
  hub.css  hub.js            # hub-only styles + app cards, card art, ticker
  apps.js                    # THE APP REGISTRY
  fonts/                     # Geist + Space Grotesk, self-hosted (OFL: fonts/LICENSE-*.txt)
  favicon.svg
apps/
  sugarsnap/                 # one folder per app
    index.html  sugarsnap.css  sugarsnap.js
  spendscape/
    index.html  spendscape.css  spendscape.js   # page, styles, state + wiring
    formats.js  categories.js  analysis.js      # parsing, categorising, numbers
    pdfstatement.js                             # reading PDF statements
    plan.js     planview.js                     # the budget's maths, its screens
    vault.js                                    # password-locked storage
    charts.js   sample.js                       # SVG charts, demo household
    vendor/pdfjs/                               # Mozilla pdf.js, unmodified
  tututodo/
    index.html  tututodo.css  tututodo.js       # page, styles, state + wiring
    dates.js  quickadd.js  model.js             # day maths, quick-add parser, data
    ui.js  picker.js                            # menus, popovers, drag, date picker
    calendar.js  matrix.js  focus.js            # the other views
    habits.js  board.js
```

No build step and no external requests: plain static files. The one
third-party piece is Mozilla's [pdf.js](https://mozilla.github.io/pdf.js/),
vendored unmodified in `apps/spendscape/vendor/pdfjs/` (see its README for
version and checksums) and loaded only when someone opens a PDF. Everything
also works opened straight from disk, except reading PDFs: browsers don't load
JavaScript modules from `file://`, so that needs the page served over http(s).

## The look

Every page links `assets/site.css`, the shared design system. A page can then
add one theme on top of it. There are two looks:

**Midnight** (`site.css` alone: Sugarsnap, Spendscape)

- **Surfaces**: near-black (`--bg-*`, `--panel*`) with hairline borders
  (`--line`), text in `--text` / `--text-dim`, and `--ink` for text on light
  fills. The backdrop is a faint grid under a glow of the page's accent.
- **Type**: Geist, self-hosted. Its figures are tabular where a page asks for
  `font-variant-numeric: tabular-nums`.
- **Buttons**: `.btn` and `.btn-pink` are the primary action, white on black;
  `.btn-ghost` is the quiet one, `.btn-yellow` a soft accent tint and
  `.btn-blue` a solid accent fill. A variant can set `--btn-1`, `--btn-2`
  (a subtle top-to-bottom fill) and `--btn-fg`.

**Pop** (`site.css` + `brutal.css`: the hub, Tututodo), neo-brutalist

- **Surfaces**: cream paper with a dot grid, white panels, thick black
  outlines (`--border`) and hard offset shadows. The same token names as
  Midnight, so a page moves over by linking `brutal.css` after `site.css`.
- **Flat fills**: `--yellow`, `--coral`, `--sky`, `--mint`, `--lilac`,
  `--pink`, used whole rather than as tints.
- **Type**: Space Grotesk, self-hosted.
- **Buttons**: the same classes, as flat blocks with an outline that press
  into their shadow: `.btn` / `.btn-pink` black, `.btn-ghost` white,
  `.btn-yellow` yellow, `.btn-blue` the page's accent. A variant can set
  `--btn-1` (fill), `--btn-fg` and `--btn-sh` (shadow colour).

Either way, each page sets **one accent**, `--accent`, in its own `:root`:
yellow on the hub, mint in Tututodo, pink in Sugarsnap, sky in Spendscape.
It marks what is selected or focused; other colour carries meaning
(priorities, categories, list colours) and comes from the `--c-*` palette or
the app's own.

## Adding an app

1. Create `apps/<slug>/` with its own `index.html`.
2. Link `../../assets/site.css` to inherit the shared look (and
   `../../assets/brutal.css` after it for Pop), set your app's `--accent` in
   its own `:root`, and link `../../` to get home.
3. Add one entry to `window.TUTU_APPS` in `assets/apps.js`:

```js
{
  slug: "my-app",              // must match the folder name
  name: "My App",
  tagline: "One short line",
  blurb: "A sentence or two for the card.",
  tags: ["Puzzle"],
  color: "#8fd3ff",            // optional: the card's colour on the hub
  icon: "candy",               // a key of ICONS in assets/hub.js; ART may draw the card's picture
  cta: "Open",                 // optional button label; defaults to "Play"
}
```

The hub picks it up automatically: each app gets a numbered card, in
registry order, coloured with its `color` (or the next colour of the hub's
palette). An app whose `icon` has no entry in `ART` shows its icon on the
card instead, or its initial. The "More on the way" box comes last and
stretches over the rest of the final row.
Everything in the repo is published, so there is nothing else to wire up.

## Apps

### Sugarsnap

A triple-match candy puzzle. Tap any candy that is not covered and it flies into
the tray; three of a kind pop. Fill every tray slot and you are out. Ten levels,
ten candies, plus undo / shuffle / hint. Progress is kept in `localStorage`.

Boards are generated by **simulated solve**: the generator repeatedly takes three
currently-uncovered positions and stamps them with one candy type, so every board
is guaranteed clearable — a player who finds that order never needs more than
three tray slots. Types still land scattered across layers, so finding it remains
a real puzzle.

A tap plays out in beats: the candy flies to its tray slot (340ms) before the
match is allowed to resolve, the three matched candies then swell in place,
slide into the middle one and burst; candies uncovered by the tap light up a
beat later, once the candy that was covering them has moved off.

#### Difficulty

The ramp is measured, not guessed. The percentages below are how often a
competent solver that **never uses a power-up** clears each level, over hundreds
of simulated runs:

| # | Level | Tiles | Candies | Layers | Tray | Win |
|---|-------|------:|--------:|-------:|-----:|----:|
| 1 | Sweet Start | 21 | 4 | 2 | 7 | 100% |
| 2 | Jelly Garden | 30 | 5 | 2 | 7 | 100% |
| 3 | Gummy Grove | 45 | 6 | 3 | 7 | 100% |
| 4 | Lollipop Lane | 60 | 7 | 3 | 7 | 99% |
| 5 | Caramel Court | 81 | 8 | 4 | 7 | 99% |
| 6 | Marshmallow Mile | 87 | 9 | 4 | 7 | 83% |
| 7 | Toffee Tower | 102 | 10 | 4 | 7 | 76% |
| 8 | Liquorice Labyrinth | 120 | 10 | 5 | 7 | 67% |
| 9 | Peppermint Peak | 150 | 10 | 5 | **6** | 38% |
| 10 | Candy Castle | 165 | 10 | 6 | **6** | 25% |

Three levers, in order of strength:

- **Layer shape.** Levels 1–5 are pyramids, shrinking on both axes, so every
  layer keeps an exposed fringe and there is always plenty of choice. From 6 on
  the rows stay constant, which stacks each column in line: reaching the bottom
  of a column means peeling every layer above it in order. This is what actually
  makes the late levels hard — a pyramid sits near 95% however big it gets.
- **Tray size.** Taking one slot away is a far stronger squeeze than any amount
  of extra tiles, and it keeps the board legible, so the last two levels use it
  rather than stacking deeper. Depth stops at six layers: at seven the free
  tiles shrink to a narrow stripe and the board stops reading as a pile.
- **Candy count and power-up budget**, tapering from 4 candies and a full
  three-undo kit to all 10 candies with a single hint.

`window.Sugarsnap` exposes `state()`, `pick(id)`, `start(level)`, `undo()`,
`shuffle()`, `hint()` and `settle()` for driving the game from a test harness.
`settle()` resolves every in-flight placement at once, for tests that care
about board logic rather than animation timing.

### Spendscape

A household budget planner and bank statement explorer, in four tabs:

- **Plan**: what's safe to spend a day, the split between Needs, Wants and
  Savings, an envelope for each category, savings goals, bills on their way,
  no-spend days, and the whole month as one flow from pay to envelopes.
- **Spending**: every transaction sorted into a category and charted over time:
  stacked bars, a flowing stacked area or trend lines by category; money in
  against money out; a day-by-day calendar; where the income went; top
  merchants; bills and subscriptions it spotted; plain-language insights; and
  a searchable transaction list where any transaction can be re-filed.
- **Us**: who in the household spent what, whose card is whose, pocket money.
- **Wrapped**: a month told as a story, in a tone the user picks (hype, roast or
  just the facts).

It works from the files a bank lets you download, from purchases typed in by
hand, or both. "Try it with sample data" loads fifteen months of made-up
statements for two accounts and a household of three with a plan. The sample
and anything planned on it leave when the user's own statements arrive.

**Nothing leaves the browser.** Files are read with `FileReader` and parsed in
the page; there are no network requests. PDFs are opened by the vendored pdf.js
in a worker served from the same site, given the file's bytes directly, with
code evaluation and every fetch it could make (fonts, character maps,
WebAssembly, colour profiles) switched off; a locked PDF's password is used to
open it and is not kept.

**What is kept is locked with the user's password.** After the first import,
Spendscape offers to keep the statements in the browser (`localStorage`, entry
`tutu.spendscape.v1`) for next time, sealed with a password the user chooses;
the next visit opens on a lock screen that asks for it. `vault.js` seals with
the browser's own Web Crypto: PBKDF2-SHA-256 with a random salt and 600,000
iterations turns the password into a non-extractable AES-256-GCM key, and each
save is gzipped (where the browser can) and encrypted under a fresh random IV;
a wrong password or any tampering fails GCM's check. The password is never
stored and the key lives only in the open tab.

Everything about the user's money goes in the vault: the statements
(spreadsheets and OFX/QIF files as their text, a PDF as the transactions read
from it, never the file), the plan, the household, what was typed in, their
category changes and the column layouts they fixed. Only display choices stay readable; the sample data is never kept, and
without a password nothing about their money is kept at all. A forgotten
password can't be recovered, only *started over*. The menu can stop keeping
(which deletes the locked copy), change the password, or clear everything. If
storage fills up, the biggest statements are left out and the user is told
which. Open tabs follow each other's saves rather than overwrite them, and a
tab whose password was changed elsewhere locks itself. Data an earlier version
kept readable is loaded once, and the user is asked to lock it or remove it.

#### The plan

`plan.js` is pure maths over the transactions (tested in Node); `planview.js`
draws it. A month starts on the 1st.

- **A first plan** is drafted from up to six full months of statements: what
  usually comes in, and the usual spend per category. Without statements the
  user gives their income and picks a split.
- **Versions**: a change to the plan counts from the current month on, so past
  months keep the plan they had.
- **Envelopes** come in three kinds. *Everyday* ones are what's safe to spend.
  *Bills* are held back until they are paid. *Saves up* ones carry what's left
  into the next month, for trips and gifts.
- **Safe to spend** is what's left of the everyday money divided by the days
  left. Bills to come and savings are taken out first.
- **Moving money** covers an overspent envelope from one with some to spare, for
  that month only.
- **Savings** count when a goal is marked as put away, or when a transfer to a
  savings account shows up on a statement.

**Typing a purchase** takes one line: `ramen 18`, `gas 40 yesterday`,
`lego 35 #gifts`, `socks 12 mia`. When its statement arrives, `reconcile()`
pairs the two so nothing counts twice: the same amount within a week, with the
name or category agreeing. A near miss (a tip added, a different category) is
asked about, and any pairing can be taken apart again. The statement's line
stands, with the category and person that were typed.

**Whose purchase** it was comes from what was said about that one, then what was
typed with it, then its merchant, then the card's owner; otherwise it counts as
Together. Everyone sees everything: there are no accounts or private entries.

#### Reading statements

`formats.js` turns a file into `{ date, amount, desc, memo, bankCat, account }`,
with `amount` signed from the account holder's side (negative is money out).

- **CSV / TSV**, any delimiter, any column order, with or without a header row,
  with or without a preamble above it. Columns are matched by name (English
  and the common European bank headings) and then checked against what they
  actually hold; anything still missing is found from the values alone.
- **Dates**: year-first, day-first, month-first, month names, compact `20250304`,
  Quicken's `3/4'25`. Day-first vs month-first is settled by any value above 12,
  then by which reading keeps the rows in date order, then by hints such as
  decimal commas or a pound/euro currency.
- **Amounts**: currency signs and codes, `1.234,56`, `(12.50)`, `12.50-`, `CR`/`DR`.
- **Signs**: separate debit/credit columns; a type column for unsigned amounts;
  otherwise the descriptions ("PAYMENT THANK YOU" is money in), the running
  balance and the plain majority vote on whether purchases are negative or
  positive (credit card exports often make them positive).
- **OFX / QFX** (SGML and XML) and **QIF**.
- Text is decoded as UTF-8, UTF-16 when a byte-order mark says so, and
  Windows-1252 otherwise.

When a spreadsheet leaves real doubt (an unsettled date order, guessed signs,
a missing column) the user gets a short review dialog with a live preview and a
count of money in and out. A layout fixed there is remembered by its header
row, so that bank's next export goes straight in.

#### PDF statements

A PDF is laid out for printing, so `pdfstatement.js` reads it from where the
words sit rather than from any one bank's format. pdf.js supplies each page's
text with positions; `parse()` (pure, so it is tested in Node) does the rest:

- **Lines and cells**: text is grouped into lines by height and into cells by
  the gaps between words. Whole lines printed as one run padded with spaces
  (typewriter-style statements) are cut at the padding, and an amount crowded
  by a long description is still split off.
- **Column headings** are found by their words ("Trans Date", "Withdrawals/
  Subtractions", "Money in (£)", "Balance"...), including headings stacked over
  two or three lines and tables printed two or three times side by side. A
  row's date must sit in a date column, and its amounts are placed by column.
- **Sections** ("Payments", "Other Credits", "Checks Paid", "Purchases, Balance
  Transfers & Other Charges"...) give the direction when the columns don't;
  summaries, daily balances, interest calculations, year-to-date totals and
  notices are skipped. "(continued)" titles carry a section, and its printed
  total, across a page break.
- **Signs**: in/out columns, `CR`/`DR`, printed minus signs (which mean opposite
  things on a card and a bank statement), sections, type columns, and a
  running balance, which settles any direction that was only a guess.
- **Dates and years**: day-first or month-first comes from the statement
  period if only one reading makes sense, then from the row dates; rows
  printed without a year take it from the statement period, so a January
  statement's December rows land in the year before.
- **Noise**: running heads and feet repeated on every page are ignored, a row
  needs words as well as a date and an amount, rows dated outside the
  statement period (a payment due date, an offer's end date) are dropped, and
  a row with no column headings or section to vouch for it must line up with
  other rows. Undated interest and fee lines take the closing date.
- **Checks**: every "Total ..." line the statement prints and its opening and
  closing balances are compared with what was read. A statement that adds up
  goes straight in; one that doesn't, or whose signs had to be guessed, gets
  the review dialog with the checks listed, a live preview and a switch to
  swap money in and out. Locked PDFs ask for their password; scans (no text)
  and non-statements are reported rather than half-read.

Re-importing overlapping statements adds only what is new: a transaction's id
is its date, amount and description plus how many times that trio already
appeared in its file, so two identical coffees on one day both survive.

#### Categories

`categories.js` holds 21 categories, each an expense, income or transfer.
Transfers (between your own accounts, card payments, Venmo/Zelle and the like)
count as neither spending nor income, and refunds net down the category they
came from. First match wins:

1. a transaction the user re-filed by hand,
2. a rule the user made for its merchant ("file every Blue Bottle under Dining"),
3. a known merchant or unmistakable phrase (a few hundred of them),
4. the bank's own category column, when the export has one,
5. generic words ("restaurant", "pharmacy"),
6. otherwise money in is Income and money out is Uncategorized.

Merchant names are cleaned for display and grouping: card-processor prefixes,
store numbers, references, dates and padded locations are stripped, so
`POS PURCHASE SQ *BLUE BOTTLE COFFEE 0432  OAKLAND CA` becomes *Blue Bottle
Coffee*.

#### Charts

`charts.js` is a small hand-written SVG library: no dependencies, animated with
`requestAnimationFrame`, and still when the user prefers reduced motion. Every
chart has a hover/focus tooltip that lists every series with the value first;
the period charts and the calendar can be read with the arrow keys; the two
period charts have a table view, and the category breakdown is itself a table.

The eight category colours are a validated categorical palette, checked with an
OKLab colour-vision simulation and for contrast against the dark card surface
(`#121216`) the charts sit on. The top eight categories by all-time spend hold
them; the rest fold into a grey *Everything else*. Colours follow the category,
not its rank in the current view, and keep their slot when the user re-files
things, so nothing repaints under them. The three pots and the people have
validated palettes of their own. The calendar uses a single-hue ramp, brighter
for more, split at spending quantiles, so one rent day does not wash out the
month.

Filters narrow in this order: account → person → date range (presets or the brush over
the whole history) → a focused category (every chart) → an opened period (the
details below the divider) → a day, merchant or search (the transaction list).

`window.Spendscape` exposes `state()`, `txns()`, `loadSample()`,
`importText(name, text)`, `setTab()`, `report("2026-12")`, `setToday(isoDate)`,
`setPreset()`, `setGran()`, `setMode()`, `setFocus()` and
`togglePeriod(isoDate)` for driving the app from a test harness.

### Tututodo

A to-do list and planner in the spirit of TickTick. Tasks live in lists, with
smart lists for Today, Next 7 Days, Inbox and All; each task can have a due
date and time, a priority, tags, notes, a checklist and a repeat. Around the
list sit five more views: a month/week **calendar**, an **Eisenhower matrix**,
a **focus timer**, a **habit tracker** and a **board**. It is a plain page: no
notifications, no install, no account.

**Everything stays in the browser**, in `localStorage` under
`tutu.tututodo.v1`. The menu saves a backup file
(`tututodo-YYYY-MM-DD.json`) and restores one, which replaces what is there
after a confirmation. Open tabs follow each other's saves. The first visit
starts with a short *Welcome* list that teaches the app by doing.

Every change can be undone: Ctrl/Cmd+Z, or the *Undo* on the toast that
follows it. That covers ticking, deleting, moving, editing, emptying the
trash and restoring a backup.

#### Quick add

Details typed into a task's title are read out of it and shown as chips
before the task is added; a chip's × keeps those words in the title instead.

- **Dates**: `today`, `tomorrow`, `fri`, `next week`, `dec 25`, `25 dec`,
  `in 3 days`, `next month`. Short weekdays that are also words (`sat`,
  `sun`, `wed`) need a lead word: `on sat`, `this sun`.
- **Times**: `5pm`, `17:30`, `at 9` (a bare hour from 1 to 6 means pm),
  `morning`, `tonight`.
- **Repeats**: `daily`, `every weekday`, `every mon, wed and fri`,
  `every 2 weeks`, `every 1st`, `every dec 25`, `every morning`.
- **Priority** `!high` `!med` `!low`, or `!!!` `!!` `!`; **tags** `#tag`;
  **list** `~work` (matched by the start of its name).

A bare time lands on the day the view is about (Today, a calendar day, an
urgent matrix box) and otherwise on its next turn: today if still to come,
else tomorrow. A new repeat starts on its first turn from that day, skipping
today when its time has already gone.

#### Repeats

Ticking a repeating task leaves a done copy in Completed and moves the task
to its next date, with its checklist reset. A repeat counts from the due date,
or from the day it is done ("Count from the day it's done"); *Skip this time*
moves on without a done copy.

#### Moving things

Tasks can be dragged with the mouse, or after a long press on touch. Dropped
into another group of a list (a day, a priority, a list) a task takes that
group's value; dropped within its own group it changes place, and a list
sorted by date, priority or title switches to sorting by hand. In the
sidebar, Today makes a task due today, Next 7 Days due tomorrow, a list or tag
files it there and the Trash deletes it. Calendar days, matrix boxes and board
columns are drop targets too.

#### Matrix

*Important* means high or medium priority; *urgent* means overdue or due by
tomorrow. Dropping a task in a box sets its priority (high for *Do first*,
medium for *Schedule*, low for *Delegate*, none for *Later*); moving it into
an urgent box makes it due today, and moving it out of one clears its date (a
repeating task moves on to its first date after tomorrow instead).

#### Board

A kanban board shaped for ADHD: little to look at, one thing at a time.

| Column | Holds | A card moved here |
| --- | --- | --- |
| **Later** | no date, or a date to come | loses a date already here (a repeating task moves to its next one) |
| **Today** | due today or overdue | becomes due today, unless it is overdue already |
| **Doing** | what is being worked on | gets `stage: "doing"` |
| **Waiting** | stuck on someone else | gets `stage: "waiting"` |
| **Done** | ticked off today | is ticked off |

Later, Today and Done are read from the task, so the board and the lists always
agree; only Doing and Waiting are stored, and show as a badge in the lists.
Cards move by dragging or from their ⋯ menu. On phones the board shows a column
at a time, and the tabs above it take drops.

- **Doing holds one card** (or two or three, set from its count). One too many
  sends the longest-standing back to Today.
- **Pick for me** moves a card from Today to Doing by luck, leaning to priority
  and overdue ones. Pressing it again swaps the pick for another.
- **Low energy** and **5 minutes** show only the Later and Today cards tagged
  `#low-energy` or `#5min`. They are ordinary tags, so quick add takes them.
  The filter isn't saved, so it can't go on hiding tasks unnoticed.
- **Stuck** marks cards in Today that are three or more days overdue, and offers
  to break them into steps, move them to Later or drop them.
- Later is folded to five cards, undated ones first and newest at the top.
- Finishing a card sets off some confetti (not with reduced motion) and counts
  the day so far.

#### Focus and habits

The focus timer runs 25-minute focuses with 5-minute breaks and a 15-minute
break after every fourth, all adjustable, with an optional chime. It keeps
running when the tab is in the background, shows its time in the tab title,
and logs each finished focus (and a stopped one of five minutes or more)
against the task chosen for it. The stats show today, the week, all time and the
last seven days.

Habits can be daily, on chosen weekdays, or a number of times a week, with a
daily goal and unit ("8 glasses"). Each day is a ring that fills as it is
ticked; shift-click or right-click counts back. Streaks count scheduled days,
or whole weeks for weekly habits, and today's still-open day doesn't break one.
Today's habits also appear as a strip above the Today list.

`window.Tututodo` exposes `db()`, `state()`, `add(text)`, `parse(text)`,
`complete(id)`, `open(id)`, `go(route)`, `undo()`, `setNow(ms)` and
`reset(seeded)` for driving the app from a test harness. `setNow` moves the
app's clock, for testing the timer, repeats and day changes.

## Deployment

GitHub Pages is configured under **Settings → Pages** as
**Source: Deploy from a branch**, branch `master`, folder **/ (root)**.

Pushing to `master` is the whole deploy. GitHub runs its own *pages build and
deployment* job; there is no workflow in this repo and nothing to maintain.

Two things this setup depends on:

- **`.nojekyll` must stay at the repo root.** Branch-based Pages runs the files
  through Jekyll by default, which skips paths beginning with `_` and can
  rewrite others. This file turns that off and serves the tree verbatim.
- **Paths stay relative.** The site is served from `/tutu/`, not a domain root,
  so absolute paths like `/assets/…` would break. Use `assets/…` from the hub
  and `../../assets/…` from an app.

## Local preview

```sh
python3 -m http.server 8000   # from the repo root; http://localhost:8000
```
