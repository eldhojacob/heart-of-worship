# Implementation Plan

## Overview

This plan documents the Heart of Worship app as fully built and deployed. All tasks 1–20 describe shipped functionality. Task 21 (automated tests) is optional/pending. The plan is ordered so the app can be rebuilt from scratch on any machine, or extended from the current state.

---

## Tasks

### Foundation

- [ ] 1. Project scaffold and Firebase wiring
  - Create `index.html`, `styles.css`, `app.js` as plain static files (no build step).
  - Load Google Fonts (Fraunces, Inter), Firebase compat SDK 10.12.0, SheetJS 0.20.3, mammoth.js 1.8.0, and pdf.js 3.11.174 from CDN in `index.html`.
  - Add `FIREBASE_CONFIG` to `app.js` and initialise `firestore()`, `auth()`, `storage()`.
  - Add cache-busting `?v=N` on both `styles.css` and `app.js` includes.
  - _Requirements: 17.1, 17.4_

- [ ] 2. Design tokens and base layout
  - Define CSS variables: paper background, forest green, amber, font stacks.
  - Add `[hidden] { display: none !important; }` rule.
  - Build the two-tab navigation header: white background, logo mark (teal circle + cross), app title, nav tabs (Worship Songs / Worship Roster), login/settings/logout on right.
  - _Requirements: 2.1–2.5, 16.1, 16.2_

### Worship Songs

- [ ] 3. Song data model and render helpers
  - Implement `renderKeyBadge` (green default, amber female-lead) and `renderTimeSig`.
  - Implement `isChordLine`, `renderChordChart`, `renderLyricsOnly`.
  - Implement transpose helpers (`SHARP_SCALE`/`FLAT_SCALE`, `transposeChord`, `transposeChordLine`).
  - _Requirements: 1.1–1.4, 4.1–4.6_

- [ ] 4. Firestore song subscription and song list
  - Subscribe to `songs` ordered by title; rebuild `allSongs` on each snapshot.
  - Implement landing page default state: Sunday Worship panel shown, song list hidden.
  - Render song cards via `fullSongCardHtml` + `wireCardEvents`.
  - Edit/Delete buttons inline on the same row as the title (no second row).
  - _Requirements: 3.1–3.11, 9.6_

- [ ] 5. Search and language filter
  - Implement live title/artist search and dynamic language chips.
  - Apply search + language filters together (intersection).
  - When filter activates song list, hide Sunday Worship panel.
  - _Requirements: 6.1–6.5_

- [ ] 6. Authentication, users, roles, permissions
  - Implement login: match username/passcode against `config/users` (legacy `config/editor` fallback).
  - Store resolved user in `sessionStorage`; restore on load.
  - Implement `isAdmin`, `canAdd`, `canEdit`, `canDelete`, `canWriteAny`, `applyPermissionUI`.
  - _Requirements: 9.1–9.7_

- [ ] 7. Add / Edit song form with chord-lyric merge
  - Build the form with key/language dropdowns and two paste fields.
  - Implement `buildChart` dispatch: both fields → `mergeChordsOverMixedLyrics`; chords only → `normaliseChart`/`convertInlineChords`.
  - Implement save (create/update), validation, cancel, error retention.
  - _Requirements: 5.1–5.8_

- [ ] 8. Delete song
  - Admin/editor-gated delete with confirmation prompt.
  - _Requirements: 9.5_

- [ ] 9. Import feature
  - Import dialog accepting CSV, XLSX, TXT, DOCX, PDF.
  - Extractors for each format; `buildFromPastedSong` for VerseView paste.
  - Preview with per-row validation before batch save.
  - _Requirements: 5.5_

### Sunday Worship

- [ ] 10. Upcoming Sunday Worship inline panel
  - Show inline panel (`#sunday-panel`) by default on page load — no modal.
  - Two-column layout: Malayalam/English songs left, roster summary right.
  - Frosted-glass background (semi-transparent, `backdrop-filter: blur`).
  - Mutual exclusion with song list: opening Sunday panel hides song list; "Show all songs" hides Sunday panel.
  - Implement `toggleSunday` writing `config/sunday` with live sync.
  - Admin-only "Clear all" with confirmation.
  - _Requirements: 10.1–10.6_

- [ ] 11. Song cooldown guard
  - In `toggleSunday`, before adding: check `sundayHistory` archives.
  - Malayalam → 5-month cooldown; English/unset → 6-week cooldown.
  - Hard-block with toast showing last sung date and cooldown period. No override.
  - _Requirements: 7.1–7.5_

- [ ] 12. Add song to previous Sunday from card
  - "📅 Past Sunday" button on each song card (admin/editor only).
  - Inline picker showing last 4 Sundays + custom date input.
  - Appends song id to `config/sundayHistory.archives` for chosen date (creates or merges).
  - _Requirements: 10.7_

- [ ] 13. Previous Sundays archive and Move-to-Previous
  - `renderPrevSundays`: newest-first, dated, grouped, read-only. Inline panel.
  - `maybeArchivePastWeek`: auto-archive when stored week date has passed.
  - "Move to Previous Sunday": archive under last past Sunday, clear `config/sunday`, advance `weekDate` to next upcoming Sunday.
  - "Move to…" picker: last 4 Sundays quick-pick + custom date; merge if entry exists for that date.
  - 🗑 Remove button per archive entry (admin only).
  - _Requirements: 11.1–11.7_

- [ ] 14. Settings menu
  - Settings gear → menu → individual dialogs for background, theme, users, password.
  - Background: upload to Storage, apply, sync via `config/appearance.backgroundUrl`.
  - Theme: palette overriding `--color-green` vars via `config/appearance.themeColor`.
  - Manage users: add/remove with role + per-permission toggles.
  - Reset password: any logged-in user.
  - _Requirements: 15.1–15.5_

### Worship Roster

- [ ] 15. Worship Roster section — scaffold
  - Add `#roster-section` shown when "Worship Roster" tab is active.
  - Four sub-category toolbar buttons: Sunday Worship Roster, Prepare Roster, Add/Edit Roles, Add/Edit Users.
  - Add Firestore `onSnapshot` listeners for `roster/roles`, `roster/users`, `roster/sunday`, `roster/sundayHistory`.
  - Seed 14 default roles in `roster/roles` on first load if document is empty.
  - _Requirements: 12.1, 14.3_

- [ ] 16. Sunday Worship Roster display
  - White card with two-column layout: Malayalam/English groups (left), support roles (right).
  - Assigned slots numbered 1. 2. 3. with WL tag after first singer's name.
  - Unassigned slots omitted entirely.
  - Action buttons (Previous Rosters, Move to Previous, Move to…) at the bottom of the card.
  - Previous Rosters view: same card format, newest-first, with 🗑 Remove per entry (admin only).
  - _Requirements: 12.1–12.6_

- [ ] 17. Prepare Roster (assignment editor)
  - 2-column grid of role cards, each with an inline `<select>` dropdown.
  - Saves immediately on `change` event via `setRosterAssignment`, no Save button.
  - "Copy to Sunday Worship" button opens the Sunday panel (roster summary auto-populates).
  - Admin/editor only.
  - _Requirements: 13.1–13.5_

- [ ] 18. Roster Move-to-Previous
  - "Move to Previous Sunday Roster" archives current assignments to `roster/sundayHistory`, clears `roster/sunday`, advances `weekDate`.
  - "Move to…" picker: last 4 Sundays + custom date, merges if entry exists.
  - Auto-archive via `maybeArchivePastRoster` when `roster/sunday.weekDate` is in the past.
  - _Requirements: 12.5, 12.6_

- [ ] 19. Add/Edit Roles panel
  - List all roles from `roster/roles` with inline Edit and Remove per row.
  - "+ Add Role" form at top.
  - Renaming/removing a role updates denormalised assignments in `roster/sunday`.
  - Admin/editor only.
  - _Requirements: 14.1, 14.4, 14.5_

- [ ] 20. Add/Edit Users (Roster Members) panel
  - List all members from `roster/users` with inline Edit and Remove per row.
  - "+ Add User" form at top.
  - Completely separate from login users in `config/users`.
  - Admin/editor only.
  - _Requirements: 14.2, 14.5_

### Optional

- [ ] 21. Automated tests for pure logic
  - Add fast-check property tests (runner: Vitest) for: chord-merge preservation, lyrics-only has no chords, transpose correctness, filters, language derivation, Sunday snapshot reflection, move-to-previous weekDate advance, cooldown cutoff calculation.
  - Extract pure functions (`transposeChordLine`, `isChordLine`, `mergeChordsOverMixedLyrics`, date helpers) into a testable module.

---

## Task Dependency Graph

```mermaid
graph TD
  T1[1. Scaffold + Firebase] --> T2[2. Header + tokens]
  T1 --> T3[3. Song helpers]
  T2 --> T4[4. Song list]
  T3 --> T4
  T4 --> T5[5. Search + filter]
  T1 --> T6[6. Auth + permissions]
  T6 --> T7[7. Add/Edit form]
  T4 --> T7
  T7 --> T8[8. Delete]
  T7 --> T9[9. Import]
  T4 --> T10[10. Sunday panel]
  T6 --> T10
  T10 --> T11[11. Cooldown guard]
  T10 --> T12[12. Add to past Sunday]
  T10 --> T13[13. Previous Sundays]
  T6 --> T14[14. Settings]
  T7 --> T14
  T1 --> T15[15. Roster scaffold]
  T6 --> T15
  T15 --> T16[16. Sunday roster display]
  T15 --> T17[17. Prepare roster]
  T16 --> T18[18. Roster move-to-previous]
  T15 --> T19[19. Roles panel]
  T15 --> T20[20. Members panel]
  T8 --> T21[21. Optional tests]
  T9 --> T21
  T13 --> T21
  T18 --> T21
  T20 --> T21
```

---

## Notes

The live app has been built and deployed at `https://eldhojacob.github.io/heart-of-worship`. All tasks 1–20 describe shipped features. Checkboxes are intentionally left unchecked so this file can serve as a from-scratch rebuild guide on any machine. Task 21 is a genuine backlog item — no test infrastructure exists yet.
