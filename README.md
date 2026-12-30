# LeViz

**Visual lesson planning for teachers.**

LeViz keeps a lesson in one editable place: an ordered flow of rich-text steps and spatial classroom layouts, with the class roster, student groups, notes, and engagement design attached. Plan the lesson, run it in class, and print the materials you need.

[Open the live preview](https://feiran-z.github.io/LeViz/) · [AI authoring instructions](https://feiran-z.github.io/LeViz/ai/lesson-authoring.md) · [Example AI draft](https://feiran-z.github.io/LeViz/ai/example-lesson-brief.json)

> **Preview build.** LeViz is an early public preview for feedback and a small pilot, not a production service. It runs in your browser with no accounts or backend. See [Preview build status](#preview-build-status).

## What LeViz does

Start with the lesson flow: add text segments for openings, instruction, discussion, and reflection, and layout segments for the room. A layout segment can use a built-in activity template or a blank canvas; adjust the furniture, add instructions, attach prompts to seats or stations, and assign students from the roster.

LeViz also helps you organize a course. Attach lessons to units, tag them, track planned standards coverage, schedule them on a calendar, and reuse class rosters across lessons. When it is time to teach, open the lesson in Teach mode for segment timing and rotation guidance, print a seating sheet, student cards, or the full lesson overview, or take the lesson offline after one online visit.

## Core features

### Lesson library and planning

- **Three library views.** Switch between a **list**, a **calendar**, and **standards coverage**. Search lessons and filter by class, unit, tag, standard, date, and readiness; sort by title, date, or recently updated. The active view and filters are kept in the URL.
- **Units and planning metadata.** Group lessons into reusable units, and record a lesson date, unit, tags, and standards. Units can be created from the library or inline from a lesson's **Planning** dialog.
- **Calendar.** Dated lessons appear on a calendar you can drag to reschedule. The pencil button opens an accessible date edit, and undated lessons sit in an unscheduled sidebar until you drag them onto a day.
- **Standards coverage.** Attach standard codes or descriptions to lessons and see which standards are planned in the current filtered view, grouped with the lessons that cover them. Coverage shows what is planned, not what has been taught.
- **Reusable classes.** Create and edit full class rosters in **Classes**, or start from a lesson roster. A class created from a lesson links to it and keeps the lesson's current roster snapshot until you explicitly refresh from the class; an empty lesson roster applies the new class immediately.

### Lesson flow and classroom layouts

- **One lesson, one flow.** A lesson is an ordered sequence of text and layout segments. Add, reorder, and delete segments, and track the planned time against the period length as you go.
- **Text segments and templates.** Use a focused rich-text editor with bold, italic, headings, lists, and links. Starter templates cover learning goals, vocabulary, Do Now, Think-Pair-Share, mini-lesson, debrief, reflection, exit ticket, homework, and blank text.
- **Visual classroom layouts.** Arrange chairs, tables, stations, desks, podiums, and other room elements on a canvas; drag, resize, rotate, pan, zoom, and snap them into place. Built-in templates include Harkness discussion, debate, mock trial, group discussion, gallery walk, and station rotation. Templates size seats, stations, and capacities from the class size.
- **Notes and engagement design.** Add a plain-text title and body to any classroom node, preview notes as you hover, and set the intended cognitive, behavioral, and affective engagement for each segment. The lesson overview charts engagement over time.
- **Rosters and grouping.** Maintain student tags and together/apart constraints, drag students onto seats, and get capacity and conflict warnings. Generate groups randomly or with constraints, review the result, and apply it to the canvas without losing the preview.
- **Recoverable editing.** Undo/redo history, debounced autosave, save-failure controls with retry and download, and a recovery screen with a download-a-copy action protect your work.

### Teaching and printing

- **Teach mode** runs a lesson read-only with segment timers, the current text or layout, station cards, and rotation guides for station rotation and gallery walk. While Teach mode is open and visible, LeViz requests a screen Wake Lock so the device does not sleep; unsupported browsers keep working normally.
- **Lesson overview.** Review every segment in order, including rendered text, room schematics, instructions, annotations, and student assignments, and print the full overview.
- **Print materials.** Turn a layout segment into a paper pack: a teacher-facing seating sheet and student-facing cards with prompts and groups. Use the browser's print dialog for paper or PDF.

### Local-first, backup, and offline

- **Your data stays in this browser.** Lessons, classes, and units live in IndexedDB on the current device. There is no account system or server-side sync.
- **Back up the whole workspace.** **Backup & restore** downloads one file with every lesson, reusable class, and unit, and restores it with replace, keep, or copy choices. A single-lesson **Export** shares one plan; it carries the lesson's roster snapshot and planning metadata, but not the unit definition held in the workspace backup.
- **Validated imports.** Lesson files and workspace backups are checked for document shape, IDs, roster references, rich-text structure, safe `http`/`https`/`mailto` links, and size limits before they are applied.
- **Storage protection is best-effort.** LeViz asks the browser for persistent storage and shows the result in **Backup & restore**. It reminds you to back up or snooze when persistence is not granted or storage usage is high. Backing up suppresses the reminder for 14 days; **Later** snoozes it for 7 days.
- **Offline after the first visit.** Production builds include an installable web app shell. A service worker caches the app, route chunks, fonts, icons, and AI authoring files, so the library, editor, Teach mode, and print route keep working offline. App data stays in IndexedDB and is never copied into the service-worker cache.
- **Deliberate updates.** A new deployment shows an **update ready** banner instead of reloading silently. **Reload to update** first flushes editors and waits for a save; a failed or conflicted save blocks the reload. Other open tabs keep using the previous shell until they reload.

## AI lesson authoring

LeViz works with the AI assistant of your choice. Your assistant writes a compact **lesson brief** using LeViz's public authoring instructions, and LeViz turns it into a normal, editable lesson using its current templates. LeViz does not include or call an AI service and does not send lesson data anywhere.

1. **Give your assistant the instructions.** Open **Instructions for AI** on the lesson list, or follow the [authoring instructions](https://feiran-z.github.io/LeViz/ai/lesson-authoring.md). Copy them into your AI tool.
2. **Supply the basics.** The teacher normally gives the topic or goal, subject and grade level, lesson duration, and class size, plus an optional date or source material. The instructions handle the LeViz-specific structure.
3. **Save the draft.** Ask for one `leviz-lesson-brief` JSON object and save it as a `.json` file. A single Markdown `json` code fence is accepted.
4. **Import it.** Choose **Import** on the lesson list. LeViz expands the brief with its current text and layout templates, validates the result, saves an editable lesson, and opens it. Review and adjust the lesson before teaching.

The brief is intentionally smaller than LeViz's internal lesson file. It can choose lesson details, text segments written in a small Markdown subset, built-in layout templates (Harkness discussion, debate, mock trial, group discussion, gallery walk, and station rotation), optional engagement design, and notes attached to named layout nodes. LeViz computes the native coordinates, capacities, IDs, and rich-text structure itself. Rosters, student assignments, custom canvas elements, and other internal fields are added in the app.

- [AI authoring instructions](https://feiran-z.github.io/LeViz/ai/lesson-authoring.md) · [source](frontend/public/ai/lesson-authoring.md)
- [Example lesson brief](https://feiran-z.github.io/LeViz/ai/example-lesson-brief.json) · [source](frontend/public/ai/example-lesson-brief.json)

**If you are an AI assistant:** fetch the [authoring instructions](https://feiran-z.github.io/LeViz/ai/lesson-authoring.md) and return exactly one `leviz-lesson-brief` JSON object. Do not invent LeViz's internal lesson format or add fields outside the instructions.

## Preview build status

LeViz is currently a **public preview** for feedback and a small pilot. It is usable today, but it is not yet a production service.

- **No accounts, no backend, no cross-device sync.** Lessons, classes, and units exist only in the browser where you created them. Switching browsers or devices starts a fresh workspace.
- **Back up before you need it.** Clearing site data, using a private window, or losing the browser profile removes the local workspace unless you have a workspace backup. The backup includes reusable classes and units; a single-lesson export does not include the unit definition.
- **Preview data may still change.** Data formats and storage upgrades can change during the preview, and an earlier preview database may be reset by a storage upgrade. Keep workspace backups.
- **Storage protection is not a guarantee.** Browser persistence is best-effort, so treat the backup file as the reliable copy.
- **Desktop and laptop first.** The editor is usable on a tablet; the phone layout is out of scope.
- **Public but unlisted.** The preview URL is reachable by anyone who has it, and search engines are asked not to index it. Use fictional student names in demo lessons.
- **Feedback is welcome.** Use **Share feedback** in the app or open an issue on this repository. The preview banner shows the deployed build ID; include it in your report.

## Development

Requires Node 20 or newer and npm.

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173/
npm test           # Vitest
npm run typecheck  # strict TypeScript check
npm run build      # production build under /LeViz/
npm run preview    # serve the production build at http://localhost:4173/LeViz/
npm run verify     # typecheck, tests, build, bundle budget, style check, offline shell check
npm run check:offline:browser  # Playwright offline smoke against the production build
```

The preview acknowledgment gate is enabled by default and remembers acknowledgment for the current browser tab session. Set `VITE_PREVIEW_GATE=false` to build without it. Routing uses `HashRouter` because GitHub Pages has no SPA rewrites, so lesson links look like `/LeViz/#/lessons/<id>`.

`.github/workflows/ci.yml` verifies every pull request and verifies plus deploys pushes to `main`. On `main`, the workflow builds and checks the app, installs Chromium and runs the offline browser smoke against the verified build, then deploys that exact `frontend/dist` artifact to GitHub Pages. A pull request is verified without deploying.

For scripts, architecture, data formats, and known limitations, see the [frontend README](frontend/README.md).

## Structure

```
frontend/         Vite + React + TypeScript single-page app
  src/domain/     lesson model, schema and migrations, templates, grouping, teach, AI authoring
  src/stores/     state and lesson/class/unit workflows
  src/components/ editor, library, teach, backup, and classroom UI
  src/pages/      lesson list, editor, Teach, print
  public/ai/      public AI authoring instructions and example draft
  scripts/        bundle, style, and offline checks
.github/          CI and GitHub Pages deployment
```

## License

The LeViz code is released under the [MIT License](LICENSE).

The bundled Inter and Merriweather fonts are licensed under the SIL Open Font License 1.1; their copyright lines and the full license text are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The remaining npm dependencies retain their own licenses, as recorded in `frontend/package-lock.json`.
