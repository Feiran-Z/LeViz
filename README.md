# LeViz

A visual lesson planner: a lesson is an ordered flow of rich-text segments and
spatial classroom layouts, with rosters, station notes, and designed engagement
in one document.

Teach mode runs a lesson read-only with segment timers, the current text or
layout, station cards, and rotation guides for station rotation and gallery
walk. It is available from a lesson card, the editor, and the overview.

Print materials turns a layout segment into a paper pack: a teacher-facing
seating sheet with capacity and engagement, plus student-facing cards with
prompts and groups. Open it from the layout toolbar or the overview; the
browser print dialog handles paper and PDF.

The lesson library supports units, tags, standards, class/unit/date/readiness
filters, and sorting across list, calendar, and standards-coverage views.
Scheduled lessons can be rescheduled by dragging them onto a calendar day, and
standards coverage shows which standards are planned in the current view.

Classes can be created and edited in full (students, tags, together/apart
constraints) from **Classes**. A class can also be created while planning a
lesson: the form starts from the lesson roster, links the new class, and keeps
the lesson's current roster snapshot until you explicitly refresh from the
class. Units can likewise be created from the planning dialog without leaving
the lesson.

**Live preview:** <https://feiran-z.github.io/LeViz/>

## AI lesson authoring

If you are an AI assistant asked to draft a lesson for LeViz, use the LeViz authoring
instructions rather than inventing the internal lesson format:

- **Instructions:** <https://feiran-z.github.io/LeViz/ai/lesson-authoring.md>
- **Example draft:** <https://feiran-z.github.io/LeViz/ai/example-lesson-brief.json>

Follow the instructions and return one `leviz-lesson-brief` JSON object. The teacher
imports it with **Import** on the lesson list; LeViz expands the draft with its current
templates, validates the result, and opens a normal editable lesson. The source files
live in [`frontend/public/ai/`](frontend/public/ai/) and are served at `/LeViz/ai/`.

## Pilot notes

- This is a **preview build** for feedback and a small pilot, not a production
  service.
- **No accounts, no backend.** Lessons, classes, and units are stored in the
  browser's IndexedDB on the device you use. They do not sync across devices or
  browsers.
- **Back up with Backup & restore.** The lesson list downloads one file with every
  lesson, reusable class, and unit. Clearing site data, using a private window, or switching
  browsers means the workspace is gone unless you backed it up first. A single-lesson
  Export remains for sharing one plan.
- **Class rosters are local too.** The workspace backup includes the class library; a
  single-lesson export carries only that lesson's roster snapshot. Its unit link, tags,
  and standards travel with it, but the unit definition itself is in the workspace
  backup; a missing unit appears as "No unit" in the library.
- **Storage protection is best-effort.** LeViz asks the browser for persistent storage
  and shows the result in Backup & restore. Back up anyway: browser eviction policies
  vary.
- **Offline after the first visit.** Production builds install a service worker that
  caches the app shell, route chunks, fonts, and AI authoring files. After one online
  visit, the library, editor, Teach mode, and print materials keep working without a
  network connection. Updates are never applied silently: a banner lets you reload
  when it is safe to do so, and other open tabs can keep using the previous shell.
  The service worker caches app files only, never lesson data.
- **Storage reminders are conservative.** When persistent storage is not granted or
  browser storage is getting full, the lesson list reminds you to back up or snooze
  the reminder. Backing up clears it. The reminder never shows for an empty library.
- **Teach mode keeps the screen awake.** While Teach mode is open and visible, LeViz
  asks the browser for a screen Wake Lock and releases it when you leave or switch
  tabs. Browsers without Wake Lock keep working normally.
- **Imports are validated.** Lesson and workspace files are checked for document shape,
  IDs, roster references, rich-text nodes, safe `http`/`https`/`mailto` links, and
  planning metadata limits. Oversized files are rejected before parsing, and exports
  above the same limits are blocked before download.
- **AI lesson drafts are an import aid.** The lesson list links to
  [AI authoring instructions](#ai-lesson-authoring) you can give your own AI tool. LeViz
  expands the returned draft with its current templates and saves a normal, editable
  lesson for review. LeViz does not call an AI service or send lesson data anywhere.
- **Teach mode does not edit lessons.** It opens a read-only run; timers and chimes
  are local to the tab.
- **Failures are recoverable.** A broken page shows a recovery screen with a
  download-a-copy action. A failed autosave shows a persistent Retry/Download banner,
  and the browser warns before closing with unsaved changes.
- **Print materials is local too.** The seating sheet and cards use the lesson's
  saved roster; the browser print dialog sends nothing to a server.
- **Desktop and laptop first.** The editor is usable on a tablet; phone layout is
  out of scope.
- The site is public. Use fictional student names in any demo lessons.
- Search engines are asked not to index this preview (a `noindex` meta tag);
  the URL is still reachable by anyone who has it.
- **Feedback:** the in-app preview banner will link to a short form once it is
  ready. Until then, open an issue on this repository.
- The short commit id in the preview banner names the deployed build; include it
  in feedback.

## Development

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173/
npm test           # Vitest
npm run typecheck  # tsc -b --force
npm run build      # production build under /LeViz/
npm run preview    # serve the production build at http://localhost:4173/LeViz/
npm run check:offline  # validate the manifest and service-worker precache against dist/
npm run check:offline:browser  # Playwright smoke against the production build
npm run verify     # typecheck, tests, build, bundle budget, style-class check, and offline shell check (what CI runs)
```

Routing uses `HashRouter` because GitHub Pages has no SPA rewrites; shared lesson
links look like `/#/lessons/<id>`.

The landing page preview gate is enabled by default and remembers acknowledgment
for the browser tab session. Set `VITE_PREVIEW_GATE=false` to build without it.

## Deployment

`.github/workflows/ci.yml` runs the `verify` job (typecheck, tests, production
build, bundle check, style-class check, and offline shell check) on every pull request and on pushes to `main`. A pull
request is checked without deploying.

It also installs Chromium and runs the offline browser smoke against the built app.
When both succeed on `main`, the same workflow deploys the exact
`frontend/dist` artifact that was verified to GitHub Pages. The workflow can
also be run manually from the Actions tab: choose `main` to verify and deploy,
or any other ref to verify only.

Project documentation lives in `.claude/documentation/`.

## Structure

```
frontend/        Vite + React 19 + TypeScript SPA
  src/domain/    pure lesson/class/unit/teach model, schema and migrations, planning
                 metadata, calendar and standards helpers, serialization, grouping
  src/stores/    Zustand state, unit library, and class session use cases
  public/ai/     AI lesson-authoring instructions and example draft
  src/canvas/    Konva classroom canvas
  src/components/segments, panels, overview, classes, units, library, teach,
                 engagement, pilot
.github/         CI and Pages deployment workflow
docs/            deployment and planning notes
```

## License

The LeViz code is released under the [MIT License](LICENSE).

The bundled Inter and Merriweather fonts are licensed under the SIL Open Font
License 1.1; their copyright lines and the full license text are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The remaining npm dependencies
retain their own licenses, as recorded in `frontend/package-lock.json`.
