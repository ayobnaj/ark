# Game Archive

A minimal, offline-first personal video game archive for cataloging titles, ownership records, sessions, franchises, DLCs, diary notes, and preservation details — built strictly as a calm catalog, not a game launcher.

## Highlights

- **100% Local, Manual & Portable**: All records persist locally in IndexedDB (`game-archive`) with full ownership — zero accounts, zero cloud lock-in. Export/import portable JSON (v5, including plugin preferences, backward-compatible with v2–v4) and CSV backups anytime.
- **Optional Plugins (Settings → Plugins)**: Both plugins are **OFF by default** so the core archive remains purely offline and manual:
  - **Time Estimates**: Adds manual Main Story, Main + Extras, and 100% hour estimates to game records, detail progress bars, comparison view, CSV export/import, and shortest-first backlog/library sorting.
  - **Metadata APIs**: Enables manual user-triggered **Lookup Metadata** inside the Add/Edit Game modal and the collapsible **Free Game APIs** directory. Zero background or automatic requests are ever sent.
- **Catalog & Preservation**: Track platforms, storefront, format, price paid, value/hour, region, language, storage location, condition, archive version, serial/ID, backup verification, and one-click local cover embedding (`Save Offline`).
- **Organization**: Franchises with Grid & Chronological Timeline views, custom lists/shelves (with optional ranked mode), multi-facet library filters, archive maintenance/audit (missing fields & duplicate detection), and bulk edit actions.
- **Personal Journal**: Multiple play sessions, DLC/Expansion tracking, timestamped Diary & Timeline entries, side-by-side 2-game comparison, and archive statistics.
- **Bulk Import**: Add games offline from a plain list of titles or a quoted CSV spreadsheet with duplicate detection.
- **Reserved Disabled Modules**: **Metadata Automation**, **Media Gallery**, **Mods**, and **Game Maps** placeholders remain intentionally disabled.

## Tech Stack

- React 19 + TypeScript + Vite 8 + Tailwind CSS 4
- Optional Express server (`server.ts`) hosting Vite middleware in dev and `/api/metadata/*` proxy routes when the **Metadata APIs** plugin is enabled
- IndexedDB for zero-account offline persistence + PWA manifest

## Getting Started

```bash
npm install
npm run dev
```

The app runs on `http://localhost:3000`.

## Production Build

```bash
npm run lint
npm run build
```

## GitHub Actions & Installable Builds

- **Build & Verify** (`.github/workflows/build.yml`): Runs TypeScript typecheck + production Vite build on every push/PR to `main`/`master` (or manual dispatch), verifies PWA output, and uploads a downloadable `game-archive-web.zip` artifact in the **Actions** tab.
- **Release Build** (`.github/workflows/release.yml`): On any version tag (`v*`) or manual dispatch, builds and publishes `game-archive-dist.zip` under **GitHub Releases**.

## Optional Free Game APIs (Plugin)

Enable **Metadata APIs** in **Settings → Plugins** to view the directory of 13 verified free game APIs (6 no-key public sources and 7 free-key sources). API keys are never stored in browser UI or committed to Git. Set any optional keys in server environment variables / `.env` / Secrets (see `.env.example`) and the server automatically activates them for manual lookup.

