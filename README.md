# Game Archive

A minimal, offline-first personal video game archive for cataloging titles, ownership records, play sessions, franchises, DLCs, diary notes, and preservation details — designed strictly as a calm catalog, not a game launcher.

## Highlights

- **100% Local, Manual & Portable**: All records persist locally in IndexedDB (`game-archive` v3: `games`, `experiences`, `ips`, `customLists`) with full ownership — zero accounts, zero cloud lock-in, and zero background requests. Export/import portable JSON (v5, including plugin preferences, backward-compatible with v2–v4) and CSV backups anytime.
- **Steam-Inspired Dashboard**: Sticky quick game rail (search, Favorites, All Games, totals), spotlight hero with attached quick-stat strip and `+1h` log action, Recent Games shelf with wide lead card, Favorites shelf, Collections & Activity split, and Suggested to Add strip.
- **Streamlined Library & Detail View**:
  - Multi-facet filtering, status tabs, Grid/List/Grouped Alphabetical views, context menu, bulk edit/delete, and random backlog picker.
  - Compact Game Detail View with inline status/score controls, overflow action menu (`Copy summary`, `Duplicate`, `Delete game`), tabbed views (`Overview`, `Sessions`, `DLCs`, `Diary`, `Links`), and auto-hidden empty metadata cards.
- **VS Code–Style Hubs**: Fixed icon-only desktop sidebar (`56px`) paired with compact two-column layouts for **Settings** and **Statistics** (Overview, History, Backlog).
- **Franchises, Lists & Preservation**: Grid & Chronological Timeline franchise views, custom lists/shelves (with optional ranked mode), ownership/region/condition/serial/backup metadata, missing-field & duplicate audit, bulk CSV/text import, side-by-side 2-game comparison, and compressed local cover embedding (`Save Offline`).
- **Windows-Friendly Installable PWA**: Offline precaching via `vite-plugin-pwa`, `window-controls-overlay` desktop support, crisp dark `#16181A` title/theme integration, and downscaled local cover storage.
- **Optional Plugins (Settings → Plugins)**: Both plugins are **OFF by default**:
  - **Time Estimates**: Manual Main Story, Main + Extras, and 100% hour estimates with progress bars, comparison support, CSV export/import, and shortest-first sorting.
  - **Metadata APIs**: Manual user-triggered **Lookup Metadata** inside the Add/Edit Game modal and the collapsible **Free Game APIs** directory. Never sends automatic or background requests.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `/ or Ctrl/Cmd + K` | Focus global search |
| `Ctrl/Cmd + Shift + P` | Open Command Palette (Arrow keys auto-scroll, `Enter` opens, `Esc` closes) |
| `Alt + N` | Add new game |
| `[` / `]` | Previous / Next game inside Game Detail View |
| `Ctrl/Cmd + Enter` | Save inline notes or diary forms |
| `Esc` | Blur search/fields or close active dialog |

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8 (Rolldown), Tailwind CSS 4, `lucide-react`
- **Persistence**: IndexedDB (`game-archive` v3) + `localStorage` preferences, plugin toggles (`ga-plugins-v1`), and custom suggestions (`ga-custom-suggestions-v1`)
- **PWA**: `vite-plugin-pwa` with Workbox offline precaching
- **Optional Server (`server.ts`)**: Express hosting Vite middleware in dev and `/api/metadata/*` proxy routes only when **Metadata APIs** is enabled

## Repository Layout

```text
src/
  App.tsx                  Main shell, sidebar, Dashboard, Library, Franchises, Lists, Settings, History & Backlog
  types.ts                 Core domain types and tab/view unions
  constants.ts             Status metadata, formatting helpers, URL sanitizer
  index.css                Tailwind v4 theme tokens, typography, subtle motion & scrollbar styling
  components/              Lazy-loaded views & modals (GameDetailView, StatsView, CompareView, CommandPalette, etc.)
  lib/localDb.ts           IndexedDB v3 layer, cascade deletes, local JPEG cover compression
  lib/plugins.ts           Optional plugin toggles & backup timestamp helpers
  data/famousGames.ts      Static offline suggestion catalog + custom suggestion helpers
server.ts                  Optional Express dev wrapper & manual metadata proxy routes
vite.config.ts             Vite 8 + PWA manifest + vendor chunking configuration
.github/workflows/         CI verification (build.yml) and GitHub Release packaging (release.yml)
```

> Key architecture rules and invariants are documented in the header comments of each source file. Note: keep `esbuild` aligned (`^0.28.0`) with Vite 8 and `tsx` so GitHub Actions `npm install` resolves cleanly.

## Getting Started

```bash
npm install
npm run dev
```

The app runs on `http://localhost:3000`.

## Typecheck & Production Build

```bash
npm run lint
npm run build
```

## GitHub Actions & Windows `.exe` Builds

- **Build & Verify** (`.github/workflows/build.yml`): Runs TypeScript typecheck and web build on `ubuntu-latest`, then builds Windows **Setup** (NSIS) and **Portable** `.exe` installers on `windows-latest` using the isolated `desktop/` Electron wrapper (zero extra bloat in the web app). Download `game-archive-windows-exe` or `game-archive-web` from the **Actions** tab.
- **Release Build** (`.github/workflows/release.yml`): On any version tag (`v*`) or manual dispatch, builds and publishes `game-archive-dist.zip`, `Game-Archive-Setup-*.exe`, and `Game-Archive-Portable-*.exe` under **GitHub Releases**.

## Optional Free Game APIs (Plugin)

Enable **Metadata APIs** in **Settings → Plugins** to browse the directory of 13 free game APIs (6 no-key public sources and 7 free-key sources). API keys are never stored in browser UI or committed to Git. Configure any optional keys via server environment variables / `.env` / Secrets (see `.env.example`).
