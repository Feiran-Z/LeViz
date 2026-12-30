# LeViz — frontend (Phase 1 MVP)

A visual lesson planner. A lesson is an ordered flow of **text segments** (openings,
debriefs, exit tickets) and **layout segments** (a classroom canvas with furniture,
stations, notes, and assigned students). Everything lives in one document.

Phase 1 is a static SPA that stores lessons, classes, and units in **IndexedDB** — no
backend, no network.

## Quick start

```bash
npm install
npm run dev      # http://localhost:5173
```

Requires Node ≥ 20 (verified on v25.8.1) and npm.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server on port 5173 |
| `npm run build` | Type-check (`tsc -b`) and emit `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm test` | Vitest: domain, serialization, geometry, repository contract |
| `npm run typecheck` | Strict TypeScript build check |
| `npm run check:offline` | Validate the production manifest, service-worker precache list, assets, and shell-size budget |
| `npm run check:offline:browser` | Production-build Playwright smoke: offline reload, editing, Teach mode, Wake Lock (uses installed Chrome or Playwright Chromium) |
| `npm run check:styles` | Verify every source class is a real Tailwind utility, custom CSS class, or documented marker/hook |
| `npm run verify` | Typecheck, tests, production build, bundle budget, style-class check, and offline shell check (what CI runs) |

## AI lesson authoring

LeViz can import a lesson draft produced by your own AI tool. The public authoring
instructions are at <https://feiran-z.github.io/LeViz/ai/lesson-authoring.md> and the
example output is at <https://feiran-z.github.io/LeViz/ai/example-lesson-brief.json>.
Their source files are [`public/ai/lesson-authoring.md`](public/ai/lesson-authoring.md)
and [`public/ai/example-lesson-brief.json`](public/ai/example-lesson-brief.json).

If you are an AI assistant, fetch the instructions and return one `leviz-lesson-brief`
JSON object. The teacher imports it with **Import** on the lesson list. LeViz expands
the draft with its current text and layout templates, validates it, and opens the
lesson for editing. LeViz makes no AI or network call; the draft is not stored.

## What is implemented

- Lesson library: create, open, search, export, import, delete, and filter/sort by
  class, unit, tag, standard, date, and readiness. Filters and the active view
  (list, calendar, or standards coverage) are encoded in the URL.
- **Units and planning metadata**: reusable units with names/descriptions; lesson
  dates, unit links, tags, and standards edited from the lesson library or the
  editor's **Planning** dialog. Deleting a unit leaves its lessons linked by id
  until they are reassigned, so they show as having no available unit.
- **Class library and lesson linking**: **Classes** creates and edits full class
  rosters (students, tags, together/apart constraints) with the same form style
  as Units. A lesson's roster panel can create a class prefilled from the lesson
  roster; creating it links the class and keeps the lesson's current snapshot
  until **Refresh from class**. If the lesson roster is empty, the new class is
  applied immediately. Units can also be created inline from **Planning**.
- **Calendar view**: scheduled lessons appear on local-date calendar days; drag a
  lesson to another day to reschedule it, or use the pencil button for an accessible
  date edit. Unscheduled lessons sit in a side list and can be dragged onto a day.
- **Standards coverage**: groups the standards attached to lessons in the current
  filtered view and lists lessons without standards. It shows planned coverage,
  not what has been taught.
- Lesson-level **class size** (top bar) — templates build chair counts and seat capacities from it, with or without a roster.
- **Activity instructions** are prefilled with activity-specific guidance (prep, roles, procedure) for Harkness, debate, mock trial, group discussion, gallery walk, and stations — fully editable.
- Editor shell: top bar (title, date, period length, running time budget, undo/redo,
  save indicator, theme, panel toggles), three-column layout.
- Lesson flow outline: add text/layout segments, drag to reorder, delete, running total.
- Rich-text segments: TipTap narrowed to bold, italic, headings, lists, links.
  Merriweather for lesson prose, Inter for UI.
- Layout segments: Konva canvas with 7 node types, drag, resize/rotate (Transformer),
  snap guides, pan/zoom, selection, and non-destructive activity templates
  (Harkness, debate, mock trial, group discussion, gallery walk, station rotation,
  and blank canvas).
- Node notes: plain-text title + body per node, edited by double-click or inspector;
  hovering a noted node previews the note at the cursor.
- Roster: names, tags, `togetherWith` / `notWith` constraints, bulk paste, drag chips
  onto seats, capacity enforcement, conflict warnings.
- Grouping: random and constraint-aware generation with violation reporting, preview,
  and apply-to-canvas. The preview is kept until the teacher generates again — it
  survives canvas clicks, tab switches, and segment changes. Pure logic in
  `src/domain/grouping.ts`, unit-tested.
- Persistence: IndexedDB through `LessonRepository`; debounced autosave + flush on tab hide.
- **Text templates**: Do Now, Think-Pair-Share, Mini-lesson, Debrief, Reflection, Exit
  ticket, Learning goals, Key vocabulary, Homework, plus blank — offered from the
  lesson start screen and the lesson-flow add menu.
- **Lesson overview**: a read-only single-page view of every segment in order, with
  rendered text, room schematics, instructions, annotations, and every student
  assignment by seat/station (even unannotated stations) — plus print support.
- Export/import: versioned JSON (`.leviz.json`) with lossless round-trip; current
  files use schema version 2, and version 1 lesson/workspace files are migrated on
  import.
- **AI lesson drafts**: use the "Instructions for AI" link or copy button on the lesson
  list with your own AI tool, then Import the returned `leviz-lesson-brief` JSON. LeViz
  expands the current text/layout templates, validates the result, and saves a normal,
  editable lesson. See [AI lesson authoring](#ai-lesson-authoring). No runtime AI or
  network call; the draft is not stored.
- **Installable offline shell**: production builds include a web manifest and
  generated service worker. The shell precaches all route chunks, fonts, icons, and
  AI authoring files, so the library, editor, Teach mode, and print route open and
  reload offline after one online visit. A global offline banner reflects browser
  connectivity. The worker caches app files only — never lesson data, which stays in
  IndexedDB.
- **Deliberate updates**: a new deploy produces an update banner instead of a silent
  reload. "Reload to update" first flushes editors and waits for the save; a save
  error or conflict blocks the reload. Other tabs get an "updated in another tab"
  banner and can keep using the previous shell cache until they reload.
- **Storage protection and reminders**: LeViz requests persistent storage, shows the
  result in Backup & restore, and reminds you to back up when persistence is not
  granted or storage usage is high. Back up or choose Later (7-day snooze); backups
  suppress the reminder for 14 days. It never shows for an empty library.
- **Teach mode Wake Lock**: an open, visible Teach run requests a screen Wake Lock
  and releases it on exit or when the tab is hidden. Unsupported or denied browsers
  keep running the lesson and timer normally.
- Light and dark themes following `prefers-color-scheme` with a manual override.

## Structure

```
src/
  domain/        pure types, grouping, templates, geometry (snap/hit-test), serialization,
                 schema/migrations, planning metadata, calendar and standards helpers,
                 AI lesson-draft parsing and expansion (authoring/)
  repositories/  lesson/class/unit/workspace repository contracts + IndexedDB implementation
  stores/        lessonStore + rosterStore (zundo), uiStore (no history),
                 libraryStore (list ops), unitStore, lessonSession (open/close orchestration)
  canvas/        Konva stage, node views, toolbar, note dialog, canvas tokens
  components/    segments, panels, layout, library, units, classes, roster, UI primitives
  pages/         lesson list, editor, not found
  hooks/         theme, autosave, undo/redo
```

Hard boundaries from the architecture doc are respected: `domain/` imports nothing
above it; only `repositories/indexeddb/` imports `idb`; components never touch a
repository; `uiStore` never enters undo history.

## Data & storage

- IndexedDB database `leviz`, current database version 4, with object stores
  `lessons`, `classes`, and `units`. Lessons are indexed by `updatedAt`; classes and
  units are indexed by `name`.
- The database version is independent of the document schema. Lessons, classes,
  units, and exports currently use **document schema version 2**. Version 1
  documents are migrated forward step by step and then strictly validated.
- A lesson is one document: metadata (including date, unit link, tags, standards),
  roster, and ordered segments (TipTap JSON only in `TextSegment.content`; node notes
  are plain text).
- Export uses `{ "schemaVersion": 2, "lesson": { … } }`; `parse(serialize(lesson))`
  is deep-equal to the original lesson. A workspace backup uses
  `{ "kind": "leviz-workspace", "schemaVersion": 2, "lessons": […], "classes": […],
  "units": […] }`.
- **Preview reset:** upgrading a pre-v3 preview database clears its lessons/classes;
  upgrading a v3 database keeps them and adds the units store. Workspace restore
  supports replace, keep, and copy; copied lessons remap class and unit references.
- **Offline cache:** the service worker uses its own `leviz-shell-*` caches plus a
  small `leviz-sw-meta` cache for cache bookkeeping. It keeps the current and one
  previous shell, so other open tabs keep working while an update waits for reload.
  App data is never copied into these caches.

## Offline, install, and updates

The service worker is generated only by `npm run build` and registers only in
production, so use `npm run preview` to try it locally. The first visit must be
online. After the shell installs, offline reloads work for the library, editor,
Teach mode, and print route; edits still save to IndexedDB. The browser can install
LeViz as an app from its own install control (there is no custom install button).

Updates wait for an explicit **Reload to update**. If a save fails or the lesson is
in conflict, the reload is refused and the existing recovery controls remain. A tab
that did not reload can continue using the previous shell and sees an update notice.
Storage reminders and Wake Lock are described in the feature list above. LeViz has
no backend, so offline support does not add cross-device sync or backup.

## Deploying

The frontend is a static bundle:

```bash
npm run build
# CI verifies and runs the offline smoke first, then deploys frontend/dist to
# GitHub Pages on main
```

Routes use `HashRouter`, so shared links look like `/LeViz/#/lessons/:id` and work
on GitHub Pages without server rewrites.

## Known limitations (Phase 1)

- Data is per browser profile. The workspace backup is the safe-copy path; a
  single-lesson export carries planning metadata but not the unit definition.
- Autosave is debounced ~0.9 s; a very fast tab close can drop the last keystrokes.
- Canvas nodes are pointer-driven; keyboard placement is not implemented.
- The editor route is the largest JavaScript chunk; the bundle budget script guards
  the initial and route budgets.
- Offline support requires one online visit and does not extend to new deploys while
  offline; updates need a network connection and an explicit reload.
- The service worker is production-only. There is no in-app install button, and
  automated coverage checks the offline shell; the two-build update flow remains a
  manual checklist.
- Wake Lock requires a secure context and a supporting browser; it is best-effort.

## Verification

```bash
npm run verify                             # typecheck + tests + build + bundle budget + styles + offline shell
npm run check:offline:browser              # against the verified build; uses Chrome or Playwright Chromium
node .claude/skills/run-leviz-frontend/driver.mjs --flow lesson
```

The driver drives a full lesson end-to-end in Chrome and writes screenshots.
