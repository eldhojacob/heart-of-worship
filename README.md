# Heart of Worship

A shared, mobile-friendly worship-team management app for song reference, Sunday service planning, and team roster scheduling. Built for a bilingual (Malayalam / English) congregation. No server, no build step, no cost.

**Live site:** https://eldhojacob.github.io/heart-of-worship

---

## What it does

The app has two main sections, switchable from the top navigation bar:

### 🎵 Worship Songs
- **Search** songs by title or artist (live, as you type)
- **Filter** by language — dynamic Malayalam / English chips
- **Compact song cards** — the collapsed row shows the title, key badge (plus the amber female-lead key badge and a YouTube icon when set) and the action buttons; on mobile/tablet the title is on line 1 and the badges and buttons on line 2. Time signature, language, artist, details and notes appear when the card is expanded
- **Chords view with transpose** — expanding a card shows the chord chart directly (monospace, horizontally scrollable) with a Transpose dropdown. A **+N / -N semitone badge** next to the dropdown (shortest path, e.g. G to D = -3) tells a keyboardist the keyboard transpose number. Songs without a chart show "No chords available"
- **Song card buttons** — `★ Sunday` / `✓ Sunday`, `🗓 + Past Sunday` (admin/editor only), `🎁 Offering`, `+` (week picker: the two later Sundays and Special); Edit / Delete (permission-gated) sit inline on the same row
- **Upcoming Sunday Worship** — an inline panel shown by default on the landing page (not a modal); songs show without login. Two columns: songs on the left (Malayalam, English and a single 🎁 Offering Song group; compact cards, collapsed by default), roster summary on the right (one numbered entry per line, `WL` tag after the first singer). Frosted-glass background. Mutually exclusive with the all-songs list: searching or "Show all songs" hides it
- **Three upcoming Sundays** - the Sunday Worship panel and the Sunday Worship Roster show three date chips (nearest Sunday plus the next two). The nearest is selected by default; clicking a chip shows that week's songs, offering and roster (the roster summary follows the selected chip). The + button after Sunday on a song card lists the two later Sundays and Special; picking one adds (or removes) the song there. Offering, Move to Previous Sunday and Move to... apply to the nearest week only; Clear all applies to the selected week. When the week turns over, the next week's songs and roster are promoted into the nearest slot.
- **Offering Song** — one offering song per upcoming Sunday (`config/sunday.offeringSongId`). Toggle it with the `🎁 Offering` button on any song card (public). Only one at a time: if another is already set, a toast asks you to remove it first. It is included in the archive when the Sunday is moved or auto-archived, cleared by Clear all, and uses the same cooldown check
- **Special Meetings** — a "⛪ Special Meetings" toolbar button (between Sunday Worship and Show all songs) opens an inline Special Meetings Worship panel (Malayalam / English / Offering groups, roster summary, Previous Special Meetings, admin "Archive this meeting"). Add songs with the `+` picker on a song card (choose Special) (same cooldown guard). The date and heading are set in Prepare Roster
- **Previous Sundays** — dated archive of past services; auto-archives past-dated sets. Admin actions: "Move to Previous Sunday" (archives under the correct past Sunday, then advances `weekDate` to the next Sunday), "Move to…" (last 4 Sundays or a custom date; merges into an existing entry and de-duplicates), and a 🗑 Remove button on each archived week
- **Add to Previous Sunday** — the `🗓 + Past Sunday` button on a song card adds the song to an archived Sunday (admin/editor only)
- **Add songs** — via form (a single "Chords & Lyrics" paste field), VerseView paste, or file import (CSV, XLSX, DOCX, PDF, TXT) with a preview before saving. Pasted chord-above-lyrics text is kept exactly as pasted; only VerseView-style glued inline chords are converted
- **Song cooldown guard** — Malayalam songs blocked for 5 months after last sung; English / no-language songs blocked for 6 weeks (see below)
- **Styled confirmation dialogs** — all destructive or move actions use an in-app confirm dialog instead of the browser `confirm()`
- **Real-time sync** via Firestore `onSnapshot` — changes appear instantly for all users

### 🗓 Worship Roster
Five sub-sections, accessible from the roster toolbar:

| Sub-section | Purpose |
|---|---|
| **Sunday Worship Roster** | View the upcoming Sunday's team assignments in a two-column card (Malayalam/English groups numbered with a `WL` tag on the left, support roles on the right; unassigned roles omitted). Previous Rosters and move/archive buttons sit at the bottom of the card. Admin can move or archive; archived rosters have a 🗑 Remove button (admin). |
| **Special Meeting Roster** | View the upcoming special meeting's roster in the same card layout, with Previous Special Rosters and "Archive this roster". The heading is the custom text set in Prepare Roster (default "Special Meeting Worship Roster"). |
| **Prepare Roster** | A **draft** editor. Assign team members to roles using inline dropdowns (2-column grid, saves on change, no Save button). Changes go to `roster/draft`; the Sunday roster is not touched until you press **Copy to Sunday Worship**, which copies the draft to `roster/sunday` and opens the Sunday panel. A week dropdown beside the button chooses which of the three upcoming Sundays receives the roster (later weeks go to `roster/sundayFuture`). The **Special Meeting Date** row has a date input, a **Set Date** button and a heading text input: Set Date writes the date and heading to `config/specialMeeting` and `roster/specialMeeting`, together with the draft assignments. |
| **Add/Edit Roles** | Manage role definitions (Malayalam WL, Malayalam 2–4, English WL, English 2–4, Offering Song, Acoustics, Keys & Rhythm, Audio Engineer Tech Lead, Audio Engineer, Lyrics). 14 defaults seeded automatically. |
| **Add/Edit Users** | Manage roster team members (musicians, vocalists, sound engineers). Completely separate from login users. |

Roster data is stored in Firestore (`roster/roles`, `roster/users`, `roster/draft`, `roster/sunday`, `roster/sundayFuture`, `roster/sundayHistory`, `roster/specialMeeting`, `roster/specialMeetingHistory`) and syncs in real time. Until a draft exists, Prepare Roster shows the current `roster/sunday` assignments.

### Header
White bar with the logo mark and title on the left, uppercase text tabs (Worship Songs / Worship Roster, underline on the active tab) in the centre, and Login / Settings / Logout on the right.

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
├── app.js              # All client-side logic (~3 000 lines)   (?v=N cache-bust)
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
details, notes, youtube, chart, createdAt, updatedAt
```

### Config docs (`config/*`)
| Document | Fields |
|---|---|
| `editor` | `passcode` — legacy admin fallback |
| `users` | `users[]` — `{ username, passcode, role, perms: { add, edit, delete } }` |
| `appearance` | `themeColor`, `backgroundUrl` |
| `sunday` | `songIds[]`, `offeringSongId` (string \| null), `weekDate` |
| sundayFuture | weeks[] - { date, songIds[], offeringSongId } for the Sundays after the nearest one (promoted into sunday when the week rolls) |
| `sundayHistory` | `archives[]` — `{ date, songIds[] }` newest-first, max 52 (the Offering Song id is included in `songIds[]` when archived) |
| `specialMeeting` | `songIds[]`, `offeringSongId` (string \| null), `meetingDate` (string \| null) |
| `specialMeetingHistory` | `archives[]` — `{ date, songIds[], offeringSongId }` |

### Roster docs (`roster/*`)
| Document | Fields |
|---|---|
| `roles` | `roles[]` — `{ id, name }` |
| `users` | `users[]` — `{ id, name }` (roster personnel, not login users) |
| `draft` | `assignments[]` — Prepare Roster working copy |
| `sunday` | `weekDate`, `assignments[]` — `{ roleId, roleName, userId, userName }` |
| sundayFuture | weeks[] - { date, assignments[] } for the Sundays after the nearest one |
| `sundayHistory` | `archives[]` — `{ date, assignments[] }` newest-first, max 52 |
| `specialMeeting` | `meetingDate`, `title` (custom heading), `assignments[]` |
| `specialMeetingHistory` | `archives[]` — archived special meeting rosters |

---

## Roles and permissions

| Role | Can do |
|---|---|
| **Admin** | Everything — add/edit/delete songs, manage login users, change background/theme, Sunday and special meeting planning, roster management, remove archived entries |
| **Editor** | Configurable per-permission: add songs, edit songs, delete songs, manage roster |
| **Read-only** | View only — same as a public visitor |
| **Public** | View songs and chord charts, transpose; view Sunday Worship, Special Meetings and rosters; toggle Sunday / Offering / Special on song cards (no login required) |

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
   `styles.css?v=N` and `app.js?v=N` → increment N by 1 (bump N)
3. Syntax-check: `node -c app.js` (needs Node LTS; no npm install required)
4. `git add index.html styles.css app.js`
5. `git commit -m "your message"`
6. `git push origin main`

GitHub Pages redeploys automatically. Test in an incognito tab on mobile.

> **Windows PowerShell note:** `git push` may print an exit-code-1 warning even when successful — confirm by the `main -> main` line in the output.

---

## Song cooldown rules

When adding a song to the upcoming Sunday Worship (`★ Sunday`), as the Offering Song (`🎁 Offering`), or to a Special Meeting (Special via the `+` picker):

| Language | Cooldown |
|---|---|
| Malayalam | 5 months — cannot add if sung within the last 5 months |
| English | 6 weeks (42 days) — cannot add if sung within the last 6 weeks |
| No language set | Same as English (6 weeks) |

The check runs against `config/sundayHistory.archives`. If blocked, a toast shows the last sung date and the cooldown period. No override — hard block. Removing a song is never blocked.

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
