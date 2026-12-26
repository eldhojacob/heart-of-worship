# Heart of Worship

A shared, mobile-friendly worship-team management app for song reference, Sunday service planning, and team roster scheduling. Built for a bilingual (Malayalam / English) congregation. No server, no build step, no cost.

**Live site:** https://eldhojacob.github.io/heart-of-worship

---

## What it does

The app has two main sections, switchable from the top navigation bar:

### 🎵 Worship Songs
- **Search** songs by title or artist (live, as you type)
- **Filter** by language — dynamic Malayalam / English chips
- **Song cards** show key badge, female-lead key (amber), time signature, language, and YouTube link
- **Two views per song:** With Chords (monospace, horizontally scrollable, with transpose to any key) and Lyrics only
- **Upcoming Sunday Worship** — shown by default on the landing page; pick songs for the upcoming Sunday grouped by Malayalam / English, plus one 🎁 Offering Song picked from any song card; switches to all-songs when you search or tap "Show all songs"
- **Previous Sundays** — dated read-only archive of past services; auto-archives past-dated sets; manual "Move to Previous Sunday" and "Move to…" (pick any date) options
- **Add songs** — via form, VerseView paste, or file import (CSV, XLSX, DOCX, PDF, TXT) with a preview before saving
- **Song cooldown guard** — Malayalam songs blocked for 5 months after last sung; English / no-language songs blocked for 6 weeks
- **Add to Previous Sunday** — add any song directly to a past archived Sunday from the song card (📅 Past Sunday button, admin/editor only)
- **Real-time sync** via Firestore `onSnapshot` — changes appear instantly for all users

### 🗓 Worship Roster
Four sub-sections, accessible from the roster toolbar:

| Sub-section | Purpose |
|---|---|
| **Sunday Worship Roster** | View the upcoming Sunday's team assignments in a two-column card (Malayalam/English on the left, support roles on the right). Navigate to Previous Rosters. Admin can move or archive. |
| **Prepare Roster** | Assign team members to roles using inline dropdowns — saves instantly, no Save button. 2-column grid layout. "Copy to Sunday Worship" button opens the song panel with the roster summary injected. |
| **Add/Edit Roles** | Manage role definitions (Malayalam WL, Malayalam 2–4, English WL, English 2–4, Offering Song, Acoustics, Keys & Rhythm, Audio Engineer Tech Lead, Audio Engineer, Lyrics). 14 defaults seeded automatically. |
| **Add/Edit Users** | Manage roster team members (musicians, vocalists, sound engineers). Completely separate from login users. |

Roster data is stored in Firestore (`roster/roles`, `roster/users`, `roster/sunday`, `roster/sundayHistory`) and syncs in real time.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Vanilla HTML + CSS + JavaScript (ES module, no bundler, no npm) |
| Hosting | GitHub Pages (free, auto-deploys on push to `main`) |
| Database | Firebase Firestore (real-time `onSnapshot` listeners) |
| File storage | Firebase Storage (background images) |
| Authentication | Firebase Anonymous Auth (write-gated; passcode checked client-side) |
| File import | SheetJS 0.20.3 (CSV/XLSX), mammoth.js 1.8.0 (DOCX), pdf.js 3.11.174 (PDF) — all via CDN |
| Fonts | Google Fonts — Fraunces (serif headings) + Inter (UI) |
| IDE / AI | Kiro AI (spec authoring, feature implementation, code review) |

No build tool, no bundler, no npm dependencies for the app itself. The three files `index.html`, `styles.css`, and `app.js` are the entire application.

---

## Project structure

```
heart-of-worship/
├── index.html          # App shell — all markup, dialogs, CDN script tags
├── styles.css          # Design tokens + all component styles  (?v=N cache-bust)
├── app.js              # All client-side logic (~2 300 lines)   (?v=N cache-bust)
├── default-bg.svg      # Fallback background illustration
├── firebase.json       # Firebase Hosting config (optional; site is on GitHub Pages)
├── .firebaserc         # Firebase project alias
└── .kiro/
    └── specs/heart-of-worship/
        ├── requirements.md   # Full EARS-format requirements
        ├── design.md         # Architecture, data models, security rules
        └── tasks.md          # Ordered build plan with dependency graph
```

---

## Firestore data model

### Songs
`songs/{autoId}`
```
title, key, timeSignature, fTranspose, language, artist,
details, notes, youtube, chart, lyrics, createdAt, updatedAt
```

### Config docs (`config/*`)
| Document | Fields |
|---|---|
| `editor` | `passcode` — legacy admin fallback |
| `users` | `users[]` — `{ username, passcode, role, perms: { add, edit, delete } }` |
| `appearance` | `themeColor`, `backgroundUrl` |
| `sunday` | `songIds[]`, `offeringSongId` (string \| null), `weekDate` |
| `sundayHistory` | `archives[]` — `{ date, songIds[] }` newest-first, max 52 |

### Roster docs (`roster/*`)
| Document | Fields |
|---|---|
| `roles` | `roles[]` — `{ id, name }` |
| `users` | `users[]` — `{ id, name }` (roster personnel, not login users) |
| `sunday` | `weekDate`, `assignments[]` — `{ roleId, roleName, userId, userName }` |
| `sundayHistory` | `archives[]` — `{ date, assignments[] }` newest-first, max 52 |

---

## Roles and permissions

| Role | Can do |
|---|---|
| **Admin** | Everything — add/edit/delete songs, manage login users, change background/theme, Sunday planning, roster management |
| **Editor** | Configurable per-permission: add songs, edit songs, delete songs, manage roster |
| **Read-only** | View only — same as a public visitor |
| **Public** | View songs, chord charts, lyrics, transpose; view Sunday Worship and roster (no login required) |

Login is username + passcode, checked client-side against `config/users`. Firebase Anonymous Auth is used to gate Firestore writes.

---

## Firestore security rules

```js
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    match /songs/{songId} {
      allow read: if true;
      allow create, update, delete: if request.auth != null;
    }

    match /config/{doc} {
      allow read: if true;
      allow write: if request.auth != null;
    }

    match /roster/{doc} {
      allow read: if true;
      allow write: if request.auth != null;
    }

    match /{document=**} { allow read, write: if false; }
  }
}
```

Apply these in Firebase Console → Firestore → Rules.

---

## Firebase Storage rules

```js
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read: if true;
      allow write: if request.auth != null;
    }
  }
}
```

---

## Setup (fresh install / new Firebase project)

### 1. Clone the repo
```bash
git clone https://github.com/eldhojacob/heart-of-worship.git
cd heart-of-worship
```

### 2. Create a Firebase project
1. Go to [console.firebase.google.com](https://console.firebase.google.com)
2. Create a new project
3. Enable **Firestore** (Native mode)
4. Enable **Authentication → Anonymous**
5. Enable **Storage**

### 3. Update Firebase config
Edit `app.js` — replace the `FIREBASE_CONFIG` block near the top with your project's web config (Firebase Console → Project settings → Your apps → Web app config).

### 4. Apply security rules
Paste the Firestore and Storage rules above into their respective Rules tabs in the Firebase Console.

### 5. Create the initial admin user
In Firestore, create:
- Collection `config`, document `users`, field `users` (array):
  ```json
  [{ "username": "admin", "passcode": "yourpasscode", "role": "admin",
     "perms": { "add": true, "edit": true, "delete": true } }]
  ```

### 6. Enable GitHub Pages
Repo **Settings → Pages** → Source: Deploy from a branch → `main` → `/ (root)` → Save.

The site will be live at `https://<your-username>.github.io/<repo-name>`.

---

## Everyday change workflow

1. Edit `index.html`, `styles.css`, or `app.js`
2. **Bump the cache-bust version** on BOTH asset references in `index.html`:
   `styles.css?v=N` and `app.js?v=N` → increment N by 1
3. Syntax-check: `node -c app.js` (needs Node LTS; no npm install required)
4. `git add index.html styles.css app.js`
5. `git commit -m "your message"`
6. `git push origin main`

GitHub Pages redeploys automatically. Test in an incognito tab on mobile.

> **Windows PowerShell note:** `git push` may print an exit-code-1 warning even when successful — confirm by the `main -> main` line in the output.

---

## Song cooldown rules

When adding a song to the upcoming Sunday Worship:

| Language | Cooldown |
|---|---|
| Malayalam | 6 months — cannot add if sung within the last 5 months |
| English | 6 weeks — cannot add if sung within the last 6 weeks |
| No language set | Same as English (6 weeks) |

The check runs against `config/sundayHistory.archives`. If blocked, a toast shows the last sung date. No override — hard block.

---

## Cost

Runs entirely within Firebase and GitHub free tiers at worship-team scale — effectively **$0/month**. The only optional cost is a custom domain (~$10–15/year).

---

## Porting to another machine or project

The app is fully self-contained. To run it pointing at a different Firebase project:

| What to change | Where |
|---|---|
| `FIREBASE_CONFIG` | `app.js` top of file |
| Firestore + Storage security rules | Firebase Console |
| Initial `config/users` document | Firestore Console |
| GitHub repo / Pages URL | Repo settings |

Everything else (`index.html`, `styles.css`, logic in `app.js`, CDN libraries) is portable as-is.

The Kiro spec in `.kiro/specs/heart-of-worship/` is fully portable — open the folder in Kiro on any machine to continue building.
