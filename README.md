# Shelf Life — a book exchange & digital reading room

**Lab project: Task List Management Website.** One application, two opposing design briefs, the same functionality underneath.

Readers **give** books (upload a PDF they're allowed to share), **take** books others gave, **discover** millions more through the Open Library, **read** PDFs in the browser, and **organise** everything in their own lists and shelves. The book collections are the managed lists.

## Run it

Requires Node.js 22.13+ (uses the built-in `node:sqlite`; nothing native to compile).

```bash
npm install
npm run dev        # API on :3001 + Vite on http://localhost:5173
```

Or as a single production server:

```bash
npm run build
npm start          # http://localhost:3001
```

On first start the database is seeded with three readers and six public-domain / openly licensed books, typeset as real PDFs. Sign in as **demo@shelflife.test / readingroom**, or click "Use the demo reader" on the sign-in page. Set `SEED=0` to start with an empty room.

```bash
npm test           # API tests: auth, uploads, access control, list CRUD, reorder, XP
npm run e2e        # UI end-to-end test in a real browser (needs a build + Edge/Chrome; set BROWSER_PATH otherwise)
```

## Switching modes

The **Minimal / Immersive** switch sits in the header on every page (including the reader), and the **`\`** key toggles it. The choice is remembered, and search filters live in the URL, so switching mid-task keeps your place.

| Lab requirement | Minimal mode | Immersive mode |
|---|---|---|
| Design | Clean, hairline layout, one typeface (Inter) | Studio desk on a grid; floating, draggable windows; editorial grotesk + serif italics + mono labels |
| Colour | Light warm white, ink, a single accent | Dark ink room with cream paper; vermilion, cobalt, lime and rose accents |
| Text & controls | Few controls, plain selects, simple cards and rows | Folders, catalogue tabs, card-catalogue search, toggles, CD player, sticky note |
| Motion | Effectively none (a card lifts slightly on hover) | Covers fall into a pile (shuffle / tidy up), 3D tilt covers, spinnable 3D book, page-turn reader, scroll-speed marquee, intro and curtain transitions |
| Gamification | A one-line XP / level / streak summary | Library card with XP bar, levels, 14-day streak calendar, six badge stamps, XP toasts, level-up celebration |
| Mobile & speed | Bottom tab bar, 2-column grid; fonts load only as used; pdf.js loads only when reading | Stacks into a single column with a floating tab bar |

Both modes call the same hooks (`useDiscover`, `useLibraryView`, `useLibrary`) and the same API. Only the presentation differs.

## List management (the "task list")

In **Library** (Minimal) or **Archive** (Immersive):

- **Display:** All / Reading / Want to read / Finished / Given by me / each custom shelf, with counts.
- **Add:** take a book given here, save an Open Library work, or give your own.
- **Edit:** status, current page / total pages, private note, shelf, and title/author corrections.
- **Delete:** remove an item (with a confirm step); delete a shelf (its books stay in your library).
- **Search & sort:** filter within a list; sort by your own order, recently added, title, author or progress.
- **Organise:** drag to reorder (rows in Minimal, book spines on a shelf in Immersive), with up/down buttons as a keyboard alternative. Create, rename and recolour shelves.

## Architecture

```
server/            Express 5 + node:sqlite
  db.js            schema: users, sessions, books, shelves, library_items, events
  auth.js          bcrypt passwords, httpOnly session cookies, login throttling
  books.js         upload (PDF magic-byte check, 60 MB cap), edit, delete, take, access-controlled file streaming
  library.js       list items + shelves CRUD, reorder
  stats.js         XP ledger (idempotent per action), levels, streaks, badges
  seed.js          typesets demo PDFs with pdf-lib; fetches covers from Open Library
src/
  state/           auth, mode, toasts, library store (optimistic updates)
  pages/           shared data hooks + page components
  minimal/         Minimal views
  immersive/       Immersive views: desk hero, CD player, 3D book, spines, library card
  audio/engine.ts  original generative music (Web Audio), four tracks
  lib/             API client, Open Library client, pdf.js loader
```

**Access control.** PDFs are never served as static files. They stream through `/api/books/:id/file`, which requires a session and allows only public books or the owner's private ones. Private books return 404 to everyone else. Public sharing requires a distributable licence (public domain, Creative Commons, own work, or permission) *and* an explicit rights confirmation, enforced on the server. Making a book private removes it from other readers' libraries. State-changing requests from other origins are rejected.

**External APIs.** Open Library provides discovery (search and subjects), metadata autofill and covers when giving a book, work descriptions and author bios. It needs no key and is cached per session. Everything else (auth, storage, lists) is local, because it has to work offline and stay private.

**Music.** The CD player's tracks are synthesised live in the browser, so they're original and royalty-free, with no downloads.

### Why not Supabase?

The brief suggested Supabase. A self-contained server means the project runs with `npm install` alone: no accounts, keys or network needed for grading. The data layer is small (`db.js` plus SQL in three route files), so moving to Supabase Postgres + Storage + Auth later is a contained change.
