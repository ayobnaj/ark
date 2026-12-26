# Game Archive

A minimal, offline-first personal video game archive for cataloging titles, ownership records, sessions, franchises, DLCs, diary notes, and preservation details — built strictly as a calm catalog, not a game launcher.

## Highlights

- **Local & Offline-First**: All records persist locally in IndexedDB (`game-archive`) with full JSON (v4, backward-compatible with v2/v3) and CSV backup/export.
- **Catalog & Preservation**: Track platforms, storefront, format, price paid, value/hour, region, language, storage location, condition, archive version, serial/ID, and backup verification.
- **Organization**: Franchises with Grid & Chronological Timeline views, custom lists/shelves (with optional ranked mode), multi-facet library filters, archive maintenance/audit (missing fields & duplicate detection), and bulk edit actions.
- **Personal Journal**: Multiple play sessions, DLC/Expansion tracking, timestamped Diary & Timeline entries, side-by-side 2-game comparison, and archive statistics.
- **Bulk Import**: Add games offline from a plain list of titles or a quoted CSV spreadsheet with duplicate detection.
- **Optional Manual Lookup (No API Keys Required)**: Inside the Add/Edit Game modal, an explicit user-triggered **Lookup Metadata** action queries public no-key endpoints (**Steam / CheapShark**, **GOG Catalog**, **PCGamingWiki**, **FreeToGame**) via a local Express proxy with a bounded 5-minute cache. Zero background requests are sent automatically.
- **Reserved Disabled Modules**: Local **Plugins**, **Metadata Automation**, **Media Gallery**, **Mods**, and **Game Maps** placeholders remain intentionally disabled.

## Tech Stack

- React 19 + TypeScript + Vite 8 + Tailwind CSS 4
- Express server (`server.ts`) hosting Vite middleware in dev and `/api/metadata/*` proxy routes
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

## Optional Free Game APIs

The Settings page includes a collapsible directory of 13 verified free game APIs (6 no-key public sources and 7 free-key sources). API keys are never stored in browser UI or committed to Git. See `.env.example` for optional server-side environment variable names if you choose to wire additional providers on your server.
