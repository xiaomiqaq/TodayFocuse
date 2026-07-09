# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — start Electron + Vite dev (HMR for renderer)
- `npm run build` — production build (main + preload + renderer)
- `npm run typecheck` — the **only** validation gate (no test framework). Runs `typecheck:node` then `typecheck:web`. Always run this before reporting a change done.
- `npm run dist` — build + package as Windows portable `.exe` via `electron-builder` (output: `dist/TodayFocuse-<ver>-portable.exe`)
- `npm run dist:dir` — build + unpacked dir only (no portable compression). **Use this when iterating on packaging issues** — it skips the slow NSIS compression step.
- No lint script, no test script.

On this machine (Windows + Git Bash), Node is not on PATH by default. Prepend before any npm/node command:
```
export PATH="/d/tools/NodeJS:$PATH"
```

To kill a stuck dev session from Git Bash:
```
cmd.exe //c "taskkill /F /IM electron.exe /T 2>nul; exit 0"
```

## Workflow: spec-first for non-trivial changes

**Rule:** Before writing code for any non-trivial change, write a design spec first. This lets teammates — and their agents — see the next goal without spelunking through diffs or guessing intent from commits.

**What counts as non-trivial (write a spec first):**
- Crosses multiple files or process boundaries (main / preload / renderer / server)
- Adds a new feature, domain, or entity
- Changes architecture, data model, or IPC/API contract
- Modifies DB schema (sqlite or Postgres)
- Anything that will take more than ~30 min, or that you'd want to explain to a teammate before doing

**What does NOT need a spec:** typo fixes, single-line bugfixes, comment-only changes, pure refactors with no behavior change.

**Where specs live:**
- Design spec → `docs/superpowers/specs/YYYY-MM-DD-<slug>.md`
- Implementation plan (task-by-task, optional second pass) → `docs/superpowers/plans/YYYY-MM-DD-<slug>.md`
- File naming: ISO date prefix + kebab-case slug; one file per spec

**Required sections in a design spec:** Context (why) / 决策摘要 (decisions table) / 架构总览 (diagram) / 关键决策与权衡 (trade-offs) / 验证清单 (acceptance checklist). See `docs/superpowers/specs/2026-07-09-local-first-sync-design.md` as a template.

**Active specs (read these before starting related work):**
- `2026-06-28-backend-split-design.md` — original backend split (HTTP direct-connect) — **superseded** by the local-first direction
- `2026-07-09-local-first-sync-design.md` — **current direction**: local sqlite primary + Postgres sync mirror via Push/Pull

If a change contradicts or supersedes an existing spec, mark the old one's `状态:` field as "superseded by ..." rather than deleting it — history matters for future agents.

## Architecture

Three-process Electron app scaffolded by `electron-vite`. All three are TypeScript and share types via `src/shared/types.ts`.

### Process boundaries (critical)

- **Main** (`electron/main/`): Node runtime. Owns SQLite via `better-sqlite3` (synchronous). Exposes all DB operations through `ipcMain.handle` channels registered in `electron/main/ipc/*.ts`.
- **Preload** (`electron/preload/index.ts`):Bridge. Implements the `Api` interface from `src/shared/types.ts` one channel at a time via `ipcRenderer.invoke`. Context-isolation enabled, `nodeIntegration: false` — renderer can only call what preload exposes on `window.api`.
- **Renderer** (`src/`): React 18 + Vite. Accesses main only through `window.api`. Import types from `@/lib/types` (re-exports `src/shared/types.ts`).

**Adding a new main-process capability is a 3-file change**: handler in `electron/main/ipc/<area>.ts`, register in `electron/main/ipc/index.ts`, add to the `Api` interface in `src/shared/types.ts`, and bridge in `electron/preload/index.ts`. The TS contract (`Api`) is load-bearing — typecheck will fail across all three if they drift.

### Database

- File: `app.getPath('userData')/TodayFocuse/db.sqlite` (WAL mode, foreign_keys ON).
- **Schema is inline** in `electron/main/db/schema.ts` (a TS template string, not `.sql`) so the bundler can pack it. `CREATE TABLE IF NOT EXISTS` is idempotent and runs every boot.
- **Migrations** live as functions in `electron/main/db/index.ts`, called from `runMigrations()` **before** `SCHEMA_SQL` runs. Pattern for every migration: `PRAGMA table_info(<table>)` → detect missing column → `ALTER TABLE ADD COLUMN`. Never rebuild tables for additive changes. If the table doesn't exist yet (fresh install), the migration returns early — `SCHEMA_SQL` will create it with the new column already present.
- WAL mode means there will be `db.sqlite-wal` / `db.sqlite-shm` sidecar files. Close via `closeDb()` before quit (already wired in `before-quit`).

### Domain model: Outcome/Action (intentional simplification)

The app deliberately avoids the traditional "goal / sub-goal / task" three-level type system. There are only two entity kinds:

- **Goal** (outcome): lives in `goals` table, can be nested arbitrarily deep via `parent_id` (cycle-guarded in both UI and IPC). A "sub-goal" is just a Goal with `parent_id` set — same type, same table, same fields. Progress is **purely manual**: `progress = min(100, round(current_value / target_value * 100))` when `target_value > 0`, else `0`. No weighted aggregation across children, no task-count rollup into progress.
- **Task** (action): lives in `tasks` table. Carries `parent_increment: number`. When a task is completed (or a daily repeating occurrence is marked done), `parent_increment` is **added** to the parent goal's `current_value`. Reversing completion subtracts it. This replaces the old `goal_weight` weighted-aggregation system — those columns still exist in the schema for migration safety but are not read anywhere.

The +N / -N logic is split across two handlers in `electron/main/ipc/tasks.ts`:
- `tasks:update` — hooks status flips (`pending`↔`completed`) for one-off tasks (`repeat_type === 'none'`).
- `tasks:toggleCompletion` — inserts/deletes a row in `task_completions` for repeating tasks, applying +N/-N per day.

Any change to this contract needs to touch both paths.

### Repeating tasks

`repeat_type` ∈ `none | daily | weekdays | weekly`. Repeating tasks have a single row; per-day completion is tracked in `task_completions(task_id, completed_date)`. The `tasks:list` handler has a `scheduled_date` filter that expands the applicable repeat occurrences for that date via an inline SQL clause (don't pull this into JS — the backend owns it). The `CalendarPage` mirrors the same `repeatApplies` logic in TS to expand repeats across a month grid (see `src/pages/CalendarPage.tsx`) because it loads all tasks without a date filter.

### State management

Zustand stores in `src/stores/` are per-domain (`taskStore`, `goalStore`, `pomodoroStore`). Stores cache server state (e.g. `byGoal: Record<number, Task[]>`) and invalidate narrowly — when you add a store field that caches, wire invalidation in every mutator that could affect it. IPC calls go through `window.api`, never `fetch`.

### Path alias

`@/` → `src/` (configured in `electron.vite.config.ts` and `tsconfig.web.json`). Use `@/lib/types`, `@/stores/...`, `@/components/...` in renderer code.

## UI conventions

- Tailwind via CSS variables (theme tokens like `surface`, `accent`, `muted`, `fg`, `danger`, `warning`, `success` defined in `src/styles/`). Reusable button classes: `btn-primary`, `btn-ghost`, `btn-outline`. Small chips: `chip`. Cards: `card`.
- Chinese is the primary UI language — match it when adding user-facing strings.
- Icons from `lucide-react`. No emoji in code unless explicitly requested.

## Dev workflow gotchas

- Vite HMR picks up renderer/preload changes automatically. **Main-process changes require an Electron restart** (electron-vite will rebuild `out/main/index.js` but won't hot-reload the running Electron instance).
- `better-sqlite3` is a native module — if `npm install` fails, it's usually a node-gyp/VS toolchain issue, not a code problem.
- On a blank screen: check the main-process console (the terminal where `npm run dev` ran), not just the renderer devtools. Most "blank screen" bugs are IPC handler errors thrown synchronously during `registerIpc()` or `initDb()`.

## Packaging (electron-builder)

Config lives inline in the `build` field of `package.json` (no separate `electron-builder.yml`). Current target is `win portable` only.

- **Native modules**: `asarUnpack: ["**/*.{node,dll}"]` is load-bearing — `better-sqlite3`'s prebuilt `.node` binary cannot be `require`d from inside an asar archive. If you add another native dep, verify it loads from the packaged app.
- **`@electron/rebuild` runs automatically** during `electron-builder` against the bundled Electron version (32.x) — don't manually `npm rebuild` unless asked.
- **Default Electron icon is used**. To customize, drop a multi-resolution `build/icon.ico` and add `"icon": "build/icon.ico"` under `build.win`.
- **No code signing**. Windows SmartScreen will warn end users — acceptable for personal use, blocker for public distribution.
- `dist/` and `out/` are both gitignored.
