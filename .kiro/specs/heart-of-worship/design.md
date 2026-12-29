# Design Document — Heart of Worship

## Overview

Heart of Worship is a read-optimised, mobile-first worship-team reference tool. Any
visitor can browse, search, filter, view and transpose chords, and plan the Sunday
service and special meetings without logging in. Editors log in with a username/passcode checked client-side
against a user list stored in Firestore; on a successful match the app signs in with
Firebase **Anonymous Auth** so that Firestore security rules (which require
`request.auth != null`) permit writes.

The entire frontend is three static files — `index.html`, `styles.css`, `app.js` —
deployed to GitHub Pages. There is no build step, no bundler, and **no Cloud
Function** (an earlier passcode-verification function was removed in favour of the
simpler client-side check + anonymous session model). All shared state lives in
Firestore and is pushed to every open tab in real time via `onSnapshot` listeners.
Background images are stored in Firebase Storage.

---

## Architecture

```
┌────────────────────────────────────────────────────────────────┐
│                        GitHub Pages                             │
│   index.html  →  styles.css  →  app.js  (ES module)             │
│       │  Firebase compat SDK (CDN) + SheetJS / mammoth / pdf.js │
│   ┌───▼────────────────────────────────────────────────────┐   │
│   │                 Firebase Project                        │   │
│   │   ┌──────────────┐  ┌──────────────┐  ┌─────────────┐   │   │
│   │   │  Firestore   │  │   Storage    │  │  Anonymous  │   │   │
│   │   │              │  │ (bg images)  │  │    Auth     │   │   │
│   │   │ /songs/{id}  │  └──────────────┘  └─────────────┘   │   │
│   │   │ /config/editor      (legacy passcode)              │   │
│   │   │ /config/users       (users, roles, perms)          │   │
│   │   │ /config/appearance  (themeColor, bg)               │   │
│   │   │ /config/sunday      (songIds, offeringSongId, weekDate) │ │
│   │   │ /config/sundayHistory (archives[])                 │   │
│   │   │ /config/specialMeeting (songIds, offeringSongId,   │   │
│   │   │                         meetingDate)               │   │
│   │   │ /config/specialMeetingHistory (archives[])         │   │
│   │   │ /roster/roles, users, draft, sunday, sundayHistory,│   │
│   │   │   specialMeeting, specialMeetingHistory            │   │
│   │   │ onSnapshot listeners → live UI                     │   │
│   │   └────────────────────────────────────────────────────┘  │
│   └─────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────┘
```

### Key design choices

| Decision | Rationale |
|---|---|
| Static HTML + vanilla JS | No build step; deploys directly to GitHub Pages |
| Anonymous Auth (no Cloud Function) | Removed an IAM-constrained `signBlob` dependency; passcode is matched client-side against `config/users`, then an anonymous session unlocks writes |
| Firestore `onSnapshot` for all shared docs | Built-in real-time push for songs, users, appearance, Sunday and special meeting lists, rosters, and history |
| `config/*` and `roster/*` documents for shared app state | One place per concern (users, appearance, sunday, special meeting, history, roster, draft); public read, auth-required write |
| Prepare Roster writes to a draft doc | Editing assignments does not disturb the published Sunday roster until "Copy to Sunday Worship" or "Set Date" is pressed |
| Chords view only | Simpler cards; the pasted chart is stored as pasted |
| In-app `showConfirm` dialog | Consistent styled confirmation instead of the browser `confirm()` |
| sessionStorage for the logged-in user | Keeps the role/permissions across refresh within the tab |
| Cache-busting `?v=N` on CSS/JS | Mobile browsers cache aggressively; bumping the version forces a reload |
| CDN parsers (SheetJS, mammoth.js, pdf.js) | File import without a backend |

---

## Components and Interfaces

`app.js` is a single well-structured module. Logical areas:

```
1. Firebase init + config
2. Constants (KEY_OPTIONS, SHARP/FLAT scales, regexes)
3. Render helpers (key badge, time sig, chord chart)
4. Transpose helpers
5. State (allSongs, currentUser, sundayIds, offeringSongId, sundayWeek, sundayHistory,
   specialIds, specialMeetingDate, rosterDraft, …)
6. showConfirm (styled confirmation dialog)
7. Song list + card rendering + card event wiring
8. Sunday Worship + Offering Song + Previous Sundays (cooldown guard)
9. Special Meetings panel + history
10. Worship Roster (Sunday / Special / Prepare draft / Roles / Users)
11. Users / auth / permissions / settings dialogs
12. Add / Edit form + chart normalisation
13. Import (CSV/XLSX/TXT/DOCX/PDF + paste) + preview
14. Firestore subscriptions + bootstrap
```

### Shared song card

`fullSongCardHtml(song, opts)` renders a compact card used in several contexts via `opts`:
- `sundayAction: 'toggle'` — main list. Collapsed row: title (smaller font), key badge,
  female-key badge, YouTube icon, then buttons `★ Sunday` / `✓ Sunday`, `🗓 + Past Sunday`
  (admin/editor), `🎁 Offering`, a `+` week picker (later Sundays and Special), and inline Edit / Delete. On mobile/tablet the
  title is line 1 and badges + buttons are line 2. Time signature, language, artist, details,
  notes and the chord chart are in the expanded section.
- `sundayAction: 'remove'` + `hideEdit: true` + `sundayCompact` — Sunday / Special panels
  (collapsed by default, title + key + admin/editor remove ✕).
- `hideEdit: true` — read-only contexts (archive display).

`wireCardEvents(container)` attaches: header expand/collapse, edit/delete,
Sunday/Offering/Special toggles, remove, Past Sunday, and the transpose dropdown.

### Chord rendering

- `renderChordChart(text, semitones, useFlats)` — splits text into line `<div>`s;
  classifies each line as a section label (`[Verse N]`), a chord line
  (`isChordLine`), or a lyric line; transposes chord lines in place while keeping
  column alignment.
- `isChordLine(line)` — true when every whitespace-separated token is a chord token.
- The expanded card shows the chart directly with the Transpose dropdown; songs without a
  chart show "No chords available".

### Transpose

- `SHARP_SCALE` / `FLAT_SCALE` / `FLAT_KEYS` drive sharp-vs-flat choice.
- `transposeChord` shifts a single chord (root + suffix + optional bass).
- `transposeChordLine` replaces each chord token in a line, padding to preserve the
  monospace column layout.
- On dropdown change the semitone shift is converted to the shortest path (values above 6
  become value − 12, e.g. G to D = −3) and shown in the `.transpose-semitones` badge as
  `+N` / `-N` / `0`, so a keyboardist knows the keyboard transpose number.

### Confirmation dialog

`showConfirm(message, confirmLabel, danger)` returns a Promise<boolean> and renders a styled
dialog. It replaces native `confirm()` for delete, Clear all, Move, Archive and Remove actions.

### Sunday Worship / Offering Song / Previous Sundays

- `renderSunday()` resolves `sundayIds` → song objects, splits Malayalam vs English, shows
  the Offering Song group, the upcoming date (DD/MM/YYYY), and the roster summary column
  (numbered entries, WL tag after the first singer). It is an inline panel shown by default,
  mutually exclusive with the song list and the Special Meetings panel.
- `cooldownBlockFor(id)` / `cooldownToast(block)` — Malayalam: 5 months; English and
  language-unset: 42 days. Checked against `sundayHistory`. Hard block, no override. Used by
  `toggleSunday`, `toggleOffering`, and `toggleSpecial`.
- `toggleSunday(id, iso)` adds/removes a song ID for the given week (default: nearest). The nearest week lives in `config/sunday`; later weeks live in `config/sundayFuture` (`weeks[]` of `{ date, songIds, offeringSongId }`) and are written in a transaction. `rollSundayWeek` archives the old week and promotes the matching later week into `config/sunday` in one transaction, after the future doc has loaded. The roster twin uses `roster/sundayFuture` with `rollRosterWeek`. Tabs come from `upcomingSundayISOs(anchor)`; `toggleWeekPicker` renders the `+` picker.
- `toggleOffering(id)` sets or clears `config/sunday.offeringSongId`; blocked with a toast when
  a different offering song is already set.
- `maybeArchivePastWeek()` auto-archives a set (songIds plus offering song) whose `weekDate`
  has passed into `config/sundayHistory.archives` and resets the upcoming list.
- **Move to Previous Sunday** (admin-only) archives the current songs under the correct past
  Sunday, empties `config/sunday` (including `offeringSongId`), and sets `weekDate` with
  `nextWeekDateAfter(date, storedWeek)`.
- **Move to…** shows the last 4 Sundays plus a custom date; the entry is merged into an
  existing archive for that date and de-duplicated. **Past Sunday** on a song card adds a
  single song to an archived Sunday the same way.
- `renderPrevSundays()` lists archived weeks newest-first, dated and grouped; admins get a
  🗑 Remove button on each week.

### Special Meetings

- `config/specialMeeting` holds `songIds`, `offeringSongId`, `meetingDate`; archives go to
  `config/specialMeetingHistory.archives` (`{ date, songIds, offeringSongId }`).
- `toggleSpecial(id)` adds/removes a song (cooldown-guarded). The inline panel renders
  Malayalam / English / Offering groups, the roster summary, Previous Special Meetings, and an
  admin "Archive this meeting" button.
- The date is never computed from the calendar; it is set via Prepare Roster "Set Date". The
  panel and roster headings use `roster/specialMeeting.title`, defaulting to "Special Meetings
  Worship" / "Special Meeting Worship Roster".

### Worship Roster

Five sub-sections: Sunday Worship Roster, Special Meeting Roster, Prepare Roster, Add/Edit
Roles, Add/Edit Users. 14 default roles are seeded when `roster/roles` is empty.
- Sunday roster card: two columns (Malayalam/English groups numbered with WL tag; support
  roles on the right; unassigned omitted), action buttons at the bottom.
- **Prepare Roster** is a draft editor: `setRosterAssignment` writes `roster/draft.assignments`
  on each select change (no Save button). `draftAssignments()` falls back to
  `roster/sunday` until a draft exists. "Copy to Sunday Worship" writes the draft to
  `roster/sunday` and opens the Sunday panel. "Set Date" (date input + heading input) writes
  `config/specialMeeting.meetingDate` and `roster/specialMeeting` `{ meetingDate, title,
  assignments }`.
- `maybeArchivePastRoster()` and the roster Move / Move to… actions archive to
  `roster/sundayHistory`; special rosters archive to `roster/specialMeetingHistory`.
### Auth / users / permissions

- `loadUsers()` reads `config/users`; `getLegacyAdminPasscode()` reads
  `config/editor` for the legacy admin fallback.
- Login matches username/passcode against the user list (or legacy passcode), stores
  the resolved user in `sessionStorage`, calls `auth.signInAnonymously()` to unlock
  writes, and applies UI via `applyPermissionUI()`.
- Permission helpers: `isLoggedIn`, `isAdmin`, `canAdd`, `canEdit`, `canDelete`,
  `canWriteAny`. Body classes (`is-editor`, `can-add`, …) gate control visibility.
- `ensureAnonAuthForSunday()` / `ensureAnonAuth()` guarantee an anonymous session
  before any write (including the public Sunday toggles).

### Settings dialogs

A settings **menu** opens individual dialogs: background upload (Storage), theme
colour palette (writes `config/appearance.themeColor`, overrides CSS vars
`--color-green/-light/-tint`), manage users (admin), and reset password (any
logged-in user).

### Add / Edit form

The form provides a single paste field, `#f-chart` (Chords & Lyrics). On save,
`buildChart(chordsText)` calls `normaliseChart`, which keeps pasted chord-above-lyrics text
exactly as pasted. Only VerseView-style glued inline chords (chords embedded mid-word) are
converted by `convertInlineChords` into chords-above-lyrics. No `lyrics` field is written.

### Import

`buildFromPastedSong` and file extractors (`extractDocxText`, `extractPdfText`,
SheetJS for CSV/XLSX) parse uploads, detect title/artist/key/time/language and
chords/lyrics, and present a preview before saving. The user picks Malayalam or
English for the batch.

---

## Data Models

### Firestore collection: `songs/{songId}`

```ts
interface Song {
  id: string;              // Firestore doc ID (immutable)
  title: string;           // required
  key: string;             // required, from the key dropdown
  timeSignature: string;   // required, e.g. "4/4"
  fTranspose?: string;     // optional female-lead key
  language?: string;       // "Malayalam" | "English"
  artist?: string;
  details?: string;
  notes?: string;
  youtube?: string;        // http/https URL
  chart?: string;          // chords-above-lyrics, stored as pasted
}
```

### Shared config documents

```ts
// config/users
interface UsersDoc { users: Array<{
  username: string; passcode: string; role: 'admin'|'editor'|'readonly';
  perms: { add: boolean; edit: boolean; delete: boolean };
}>; }

// config/editor  (legacy admin fallback)
interface EditorDoc { passcode: string; }

// config/appearance
interface AppearanceDoc { themeColor?: string; bgImageUrl?: string; }

// config/sunday  (upcoming set)
interface SundayDoc { songIds: string[]; offeringSongId: string | null; weekDate: string; /* yyyy-mm-dd */ }

// config/sundayFuture  (weeks after the nearest: { weeks: [{ date, songIds, offeringSongId }] })
// roster/sundayFuture  (weeks after the nearest: { weeks: [{ date, assignments }] })
// config/sundayHistory  (archive)
interface SundayHistoryDoc {
  // songIds includes the Offering Song id when archived
  archives: Array<{ date: string; /* yyyy-mm-dd */ songIds: string[] }>; // newest-first, ~52 kept
}

// config/specialMeeting  (upcoming special meeting)
interface SpecialMeetingDoc { songIds: string[]; offeringSongId: string | null; meetingDate: string | null; }

// config/specialMeetingHistory
interface SpecialMeetingHistoryDoc {
  archives: Array<{ date: string; songIds: string[]; offeringSongId: string | null }>;
}

// roster/roles, roster/users
interface RosterRolesDoc { roles: Array<{ id: string; name: string }>; }
interface RosterUsersDoc { users: Array<{ id: string; name: string }>; }   // not login users

type Assignment = { roleId: string; roleName: string; userId: string; userName: string };

// roster/draft  (Prepare Roster working copy)
interface RosterDraftDoc { assignments: Assignment[]; }

// roster/sunday  (published upcoming Sunday roster)
interface RosterSundayDoc { weekDate: string; assignments: Assignment[]; }

// roster/sundayHistory
interface RosterSundayHistoryDoc { archives: Array<{ date: string; assignments: Assignment[] }>; }

// roster/specialMeeting
interface RosterSpecialDoc { meetingDate: string | null; title: string | null; assignments: Assignment[]; }

// roster/specialMeetingHistory
interface RosterSpecialHistoryDoc { archives: Array<{ date: string; title?: string; assignments: Assignment[] }>; }
```

### Client-side state

```ts
let allSongs: Song[];
let currentUser: { username; role; perms } | null;
let usersCache: UsersDoc['users'];
let songsVisible: boolean;          // landing list hidden until shown
let sundayIds: string[];
let offeringSongId: string | null;
let sundayWeek: string;             // yyyy-mm-dd
let sundayHistory: SundayHistoryDoc['archives'];
let specialIds: string[];
let specialOfferingSongId: string | null;
let specialMeetingDate: string | null;
let specialHistory: SpecialMeetingHistoryDoc['archives'];
```

---

## Firebase Security Rules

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

Writes require any authenticated session; the app establishes an **anonymous**
session at login (and before public Sunday / Offering / Special toggles). Passcode/role checks are
performed client-side against `config/users`.

---

## Authentication Flow (no Cloud Function)

```
Browser
  │  user enters username + passcode
  │  read config/users  (and config/editor as legacy fallback)
  │  match client-side
  │   ├─ no match → show error, stay locked
  │   └─ match → resolve role + perms
  │               auth.signInAnonymously()   // unlock writes
  │               sessionStorage['hw_user'] = user
  │               applyPermissionUI()         // reveal allowed controls
```

Session persistence: the resolved user is restored from `sessionStorage` on load;
Firestore writes work while the anonymous Firebase session is active.

---

## Real-Time Sync

A set of `onSnapshot` listeners is attached once at startup:

```js
db.collection('songs').orderBy('title').onSnapshot(/* → allSongs, re-render */);
db.collection('config').doc('sunday').onSnapshot(/* → sundayIds/week, re-render */);
db.collection('config').doc('sundayHistory').onSnapshot(/* → sundayHistory */);
db.collection('config').doc('specialMeeting').onSnapshot(/* → specialIds, meetingDate */);
db.collection('config').doc('specialMeetingHistory').onSnapshot(/* → specialHistory */);
db.collection('roster').doc('roles' | 'users' | 'draft' | 'sunday' | 'sundayHistory' |
                         'specialMeeting' | 'specialMeetingHistory').onSnapshot(/* → roster state */);
// plus appearance + users reads on demand / at login
```

Each delivery rebuilds the relevant state and re-renders. Language chips are derived
on every songs delivery by scanning distinct non-empty `language` values. The Sunday
listener also calls `maybeArchivePastWeek()` to roll past weeks into history.

---

## Deployment

```
/ (repo root → GitHub Pages)
├── index.html     (loads fonts, Firebase compat SDK, CDN parsers, styles.css?v=N, app.js?v=N)
├── styles.css
├── app.js
├── firebase.json
└── .gitignore     (functions/ and node artefacts excluded; Cloud Function removed)
```

Workflow: edit files in the working clone, bump the `?v=N` cache-busting version on
both `styles.css` and `app.js` in `index.html`, run `node -c app.js` to check syntax,
then `git add` / `commit` / `push origin main`. GitHub Pages serves the three static
files; Firestore + Storage + Anonymous Auth provide the backend.

---

## Error Handling

| Scenario | Behaviour |
|---|---|
| Firestore read error (songs) | Banner "Could not load songs. Check your connection." + retry |
| Sunday/history listener error | Logged to console; UI stays on last good state |
| Login passcode wrong / no match | Inline error; controls stay locked |
| Add/Edit save fails | Error shown; form data retained for retry |
| Sunday / Offering / Special toggle, clear, or move fails | Toast "Could not …: {reason}" |
| Song blocked by cooldown, or a second Offering Song | Toast naming the last sung date / the existing offering song; no write |
| Background upload fails | Status message in the background dialog |
| Import parse error | Error shown in the import dialog; preview not populated |

---

## Testing Strategy

The pure client-side logic (chart normalisation, transpose, filtering, language
derivation, date formatting, key-format checks) is suited to property-based and
example tests runnable in Node without a browser. Firestore security rules and the
Storage upload are covered by manual/emulator checks. Mobile layout (horizontal
chord scrolling, two-line song cards, equal-width buttons) is verified on-device
(Samsung + iPhone) in private/incognito tabs to bypass cache.

Suggested property-based library: fast-check; runner: Vitest.

---

## Correctness Properties

### Property 1: Transpose is correct and alignment-preserving
*For any* chord line and any target key, `transposeChordLine` SHALL shift every chord
by the correct semitone interval using sharps/flats appropriate to the target, and
SHALL keep each chord's starting column within one character of its original column.
**Validates: Requirements 4.4**

### Property 2: Semitone badge uses the shortest path
*For any* original key and target key, the semitone badge SHALL show a value in the range
−6..+6 congruent (mod 12) to the interval from original to target, and `0` when unchanged.
**Validates: Requirements 4.5**

### Property 3: Pasted chart is preserved
*For any* pasted text that is already in chords-above-lyrics layout (no glued inline
chords), `normaliseChart` SHALL return it unchanged. **Validates: Requirements 5.3**

### Property 4: Key badge variant selection
*For any* valid key, `renderKeyBadge(key,'default')` SHALL output the green badge; for
any `fTranspose`, `renderKeyBadge(fTranspose,'female')` SHALL output the amber
`key-badge--female`; a song without `fTranspose` SHALL produce no female badge.
**Validates: Requirements 3.10**

### Property 5: Time-signature parsing
*For any* `N/M` string with positive integers, `renderTimeSig` SHALL render N as the
numerator and M as the denominator. **Validates: Requirements 3.12**

### Property 6: Search filter correctness
*For any* song array and query, the search SHALL return exactly those songs whose
`title` or `artist` contains the query (case-insensitive); empty/whitespace query
returns all. **Validates: Requirements 6.1**

### Property 7: Language derivation
*For any* song array, `deriveLanguages` SHALL return sorted, distinct, non-empty
language values (case-insensitive), excluding null/empty. **Validates: Requirements 6.2**

### Property 8: Combined filter is the intersection
*For any* song array, query, and selected chip set, the applied filter SHALL return
exactly the songs matching both the search predicate and the language predicate.
**Validates: Requirements 6.3, 6.4**

### Property 9: Sunday store reflects every snapshot
*For any* sequence of `config/sunday` snapshots, after each delivery the rendered
Sunday list SHALL contain exactly the songs whose IDs are in that snapshot (that
still exist), split correctly into Malayalam and English. **Validates: Requirements 10.1, 8.1, 8.2**

### Property 10: Move-to-Previous archives and clears atomically
*For any* non-empty upcoming set, invoking the move operation SHALL result in a
Previous_Sundays archive entry (dated with the worship date) containing exactly those
song IDs, an empty `config/sunday.songIds`, and a `weekDate` equal to the next
upcoming Sunday. **Validates: Requirements 12.2, 12.4**

### Property 11: Upcoming-Sunday date computation
*For any* date, `upcomingSundayDate` SHALL return that same date when it is a Sunday,
otherwise the next Sunday, and `formatDMY(toISODate(d))` SHALL render it as
DD/MM/YYYY. **Validates: Requirements 10.2**

### Property 12: Single Offering Song
*For any* sequence of `toggleOffering` calls, `config/sunday.offeringSongId` SHALL hold at
most one song id, and a toggle for a different song while one is set SHALL not write.
**Validates: Requirements 11.2, 11.3**

### Property 13: Cooldown window
*For any* song and history, `cooldownBlockFor` SHALL block a Malayalam song sung within the last
5 months and an English or language-unset song sung within the last 42 days, and SHALL return
null otherwise. **Validates: Requirements 7.1, 7.2, 7.3**

### Property 14: Draft does not alter the published roster
*For any* sequence of `setRosterAssignment` calls, `roster/sunday` SHALL remain unchanged until
"Copy to Sunday Worship" is invoked, after which `roster/sunday.assignments` SHALL equal the
draft. **Validates: Requirements 15.3, 15.5**
