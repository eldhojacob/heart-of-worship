# Implementation Plan

## Overview

This plan documents the Heart of Worship app as fully built and deployed. All tasks 1–25 describe shipped functionality. Task 26 (automated tests) is optional/pending. The plan is ordered so the app can be rebuilt from scratch on any machine, or extended from the current state.

---

## Tasks

### Foundation

- [ ] 1. Project scaffold and Firebase wiring
  - Create `index.html`, `styles.css`, `app.js` as plain static files (no build step).
  - Load Google Fonts (Fraunces, Inter), Firebase compat SDK 10.12.0, SheetJS 0.20.3, mammoth.js 1.8.0, and pdf.js 3.11.174 from CDN in `index.html`.
  - Add `FIREBASE_CONFIG` to `app.js` and initialise `firestore()`, `auth()`, `storage()`.
  - Add cache-busting `?v=N` on both `styles.css` and `app.js` includes.
  - _Requirements: 20.1, 20.4_

- [ ] 2. Design tokens and base layout
  - Define CSS variables: paper background, forest green, amber, font stacks.
  - Add `[hidden] { display: none !important; }` rule.
  - Build the two-tab navigation header: white background, logo mark (teal circle + cross), app title, nav tabs (Worship Songs / Worship Roster), login/settings/logout on right.
  - _Requirements: 2.1–2.5, 19.1, 19.2_

### Worship Songs

- [ ] 3. Song data model and render helpers
  - Implement `renderKeyBadge` (green default, amber female-lead) and `renderTimeSig`.
  - Implement `isChordLine`, `renderChordChart` (chords view only).
  - Implement transpose helpers (`SHARP_SCALE`/`FLAT_SCALE`, `transposeChord`, `transposeChordLine`).
  - _Requirements: 1.1–1.4, 4.1–4.4_

- [ ] 4. Firestore song subscription and compact song cards
  - Subscribe to `songs` ordered by title; rebuild `allSongs` on each snapshot.
  - Implement landing page default state: Sunday Worship panel shown, song list hidden.
  - Render song cards via `fullSongCardHtml` + `wireCardEvents`.
  - Compact layout with a smaller title font: collapsed row = title + key badge (+ female key badge, YouTube icon) + buttons. Time signature and language live in the expanded section.
  - Mobile/tablet: two lines (title on line 1, badges and buttons on line 2).
  - Button labels: "Sunday" (★ Sunday / ✓ Sunday), "Past Sunday", "Offering", "+" week picker (later Sundays and Special). Edit/Delete inline on the same row.
  - _Requirements: 3.1–3.13, 9.6_

- [ ] 5. Chords view and transpose with semitone badge
  - Expanded card shows the chart directly with a Transpose dropdown; "No chords available" when there is no chart.
  - Show a +N / -N semitone badge beside the dropdown (shortest path, e.g. G to D = -3; `0` when unchanged).
  - _Requirements: 4.1–4.6_

- [ ] 6. Search and language filter
  - Implement live title/artist search and dynamic language chips.
  - Apply search + language filters together (intersection).
  - When filter activates song list, hide Sunday Worship panel.
  - _Requirements: 6.1–6.5_

- [ ] 7. Authentication, users, roles, permissions
  - Implement login: match username/passcode against `config/users` (legacy `config/editor` fallback).
  - Store resolved user in `sessionStorage`; restore on load.
  - Implement `isAdmin`, `canAdd`, `canEdit`, `canDelete`, `canWriteAny`, `applyPermissionUI`.
  - Public visitors can still toggle Sunday/Offering/Special via `ensureAnonAuthForSunday`.
  - _Requirements: 9.1–9.8_

- [ ] 8. Add / Edit song form
  - Build the form with key/language dropdowns and a single "Chords & Lyrics" paste field (`#f-chart`).
  - `buildChart` → `normaliseChart`: keep pasted chord-above-lyrics text exactly as pasted; only convert VerseView-style glued inline chords (`convertInlineChords`). No `lyrics` field is written.
  - Implement save (create/update), validation, cancel, error retention.
  - _Requirements: 1.7, 1.9, 5.1–5.4, 5.6–5.8_

- [ ] 9. Delete song
  - Admin/editor-gated delete using the styled confirmation dialog (task 11).
  - _Requirements: 9.6, 18.1_

- [ ] 10. Import feature
  - Import dialog accepting CSV, XLSX, TXT, DOCX, PDF.
  - Extractors for each format; `buildFromPastedSong` for VerseView paste.
  - Preview with per-row validation before batch save.
  - _Requirements: 5.5_

- [ ] 11. Styled confirmation dialog
  - Implement `showConfirm(message, confirmLabel, danger)` returning a Promise, replacing native `confirm()`.
  - Use it for delete song, Clear all, Move to Previous, Archive, and Remove (archived entries).
  - _Requirements: 18.1, 18.2_

### Sunday Worship

- [ ] 12. Upcoming Sunday Worship inline panel
  - Show inline panel (`#sunday-panel`) by default on page load — no modal; songs render without login.
  - Two-column layout: Malayalam / English / Offering Song groups left, roster summary right (one numbered entry per line, WL tag after first singer).
  - Frosted-glass background (semi-transparent, `backdrop-filter: blur`).
  - Compact song cards in the panel, collapsed by default (title + key + admin/editor remove ✕).
  - Mutual exclusion with the song list and Special Meetings panel.
  - Implement `toggleSunday` writing `config/sunday` with live sync.
  - Admin-only "Clear all" with confirmation (also clears the Offering Song).
  - _Requirements: 10.1–10.9_

- [ ] 13. Song cooldown guard
  - `cooldownBlockFor(id)` checks `sundayHistory` archives; `cooldownToast` explains the block.
  - Malayalam → 5-month cooldown; English/unset → 6-week (42-day) cooldown.
  - Hard-block with toast showing last sung date and cooldown period. No override. Removal never blocked.
  - Applied to Sunday, Offering and Special toggles.
  - _Requirements: 7.1–7.5_

- [ ] 14. Offering Song
  - `config/sunday.offeringSongId` holds a single song id.
  - `toggleOffering(id)`: public toggle button on every song card; blocked with a toast if another offering song is set; same cooldown check.
  - Render an "Offering Song" group in the Sunday panel.
  - Include the offering song id in archives on Move / auto-archive; reset it on move and Clear all.
  - _Requirements: 11.1–11.6_

- [ ] 15. Add song to previous Sunday from card
  - "Past Sunday" button on each song card (admin/editor only).
  - Inline picker showing last 4 Sundays + custom date input.
  - Appends song id to `config/sundayHistory.archives` for chosen date (creates or merges, de-duplicated).
  - _Requirements: 10.10, 12.4_

- [ ] 16. Previous Sundays archive and Move-to-Previous
  - `renderPrevSundays`: newest-first, dated, grouped. Inline panel.
  - `maybeArchivePastWeek`: auto-archive when stored week date has passed.
  - "Move to Previous Sunday": archive under the correct past Sunday, clear `config/sunday`, advance `weekDate` via `nextWeekDateAfter`.
  - "Move to…" picker: last 4 Sundays quick-pick + custom date; merge and de-duplicate if entry exists for that date.
  - 🗑 Remove button per archived week (admin only).
  - _Requirements: 12.1–12.6_

- [ ] 17. Special Meetings worship panel
  - Toolbar button "Special Meetings" between Sunday Worship and Show all songs; inline `#special-panel` (Malayalam / English / Offering groups, roster summary).
  - "Special" entry in the song-card "+" week picker (`toggleSpecial`) with the same cooldown guard.
  - Subscribe to `config/specialMeeting` (`songIds`, `offeringSongId`, `meetingDate`) and `config/specialMeetingHistory` (`archives`).
  - Previous Special Meetings view and admin "Archive this meeting".
  - Panel heading uses the custom title from `roster/specialMeeting` (default "Special Meetings Worship"); date is set manually (task 22).
  - _Requirements: 13.1–13.6_

- [ ] 18. Settings menu
  - Settings gear → menu → individual dialogs for background, theme, users, password.
  - Background: upload to Storage, apply, sync via `config/appearance.backgroundUrl`.
  - Theme: palette overriding `--color-green` vars via `config/appearance.themeColor`.
  - Manage users: add/remove with role + per-permission toggles.
  - Reset password: any logged-in user.
  - _Requirements: 17.1–17.5_

### Worship Roster

- [ ] 19. Worship Roster section — scaffold
  - Add `#roster-section` shown when "Worship Roster" tab is active.
  - Five sub-category toolbar buttons: Sunday Worship Roster, Special Meeting Roster, Prepare Roster, Add/Edit Roles, Add/Edit Users.
  - Add Firestore `onSnapshot` listeners for `roster/roles`, `roster/users`, `roster/draft`, `roster/sunday`, `roster/sundayHistory`, `roster/specialMeeting`, `roster/specialMeetingHistory`.
  - Seed 14 default roles in `roster/roles` on first load if document is empty.
  - _Requirements: 14.1, 16.3_

- [ ] 20. Sunday Worship Roster display
  - White card with two-column layout: Malayalam/English groups (left), support roles (right).
  - Assigned slots numbered 1. 2. 3. with WL tag after first singer's name.
  - Unassigned slots omitted entirely.
  - Action buttons (Previous Rosters, Move to Previous, Move to…) at the bottom of the card.
  - Previous Rosters view: same card format, newest-first, with 🗑 Remove per entry (admin only).
  - _Requirements: 14.2–14.7_

- [ ] 21. Prepare Roster (draft editor)
  - 2-column grid of role cards, each with an inline `<select>`.
  - Saves on `change` to `roster/draft` via `setRosterAssignment`, no Save button; display falls back to `roster/sunday` until a draft exists (`draftAssignments`).
  - "Copy to Sunday Worship" copies the draft to `roster/sunday` and opens the Sunday panel.
  - Admin/editor only.
  - _Requirements: 15.1–15.5, 15.8_

- [ ] 21a. Three upcoming Sundays
  - Date chips on the Sunday Worship panel and Sunday Worship Roster; nearest week in `config/sunday` / `roster/sunday`, later weeks in `config/sundayFuture` / `roster/sundayFuture`.
  - `+` week picker on song cards, week dropdown beside Copy to Sunday Worship, roll-forward promotion in one transaction.
- [ ] 22. Special Meeting roster and Set Date
  - "Special Meeting Date" row in Prepare Roster: date input, "Set Date" button, heading text input.
  - Set Date writes `meetingDate` to `config/specialMeeting`, and `meetingDate`, `title` and the draft assignments to `roster/specialMeeting`.
  - Special Meeting Roster panel with custom heading (default "Special Meeting Worship Roster"), Previous Special Rosters, and "Archive this roster" (to `roster/specialMeetingHistory`).
  - _Requirements: 13.5–13.7, 15.6–15.7_

- [ ] 23. Roster Move-to-Previous
  - "Move to Previous Sunday Roster" archives current assignments to `roster/sundayHistory`, clears `roster/sunday`, advances `weekDate` via `nextWeekDateAfter`.
  - "Move to…" picker: last 4 Sundays + custom date, merges if entry exists.
  - Auto-archive via `maybeArchivePastRoster` when `roster/sunday.weekDate` is in the past.
  - _Requirements: 14.6, 14.7, 14.8_

- [ ] 24. Add/Edit Roles panel
  - List all roles from `roster/roles` with inline Edit and Remove per row.
  - "+ Add Role" form at top.
  - Renaming/removing a role updates denormalised assignments in `roster/sunday`.
  - Admin/editor only.
  - _Requirements: 16.1, 16.4, 16.5_

- [ ] 25. Add/Edit Users (Roster Members) panel
  - List all members from `roster/users` with inline Edit and Remove per row.
  - "+ Add User" form at top.
  - Completely separate from login users in `config/users`.
  - Admin/editor only.
  - _Requirements: 16.2, 16.5_
### Optional

- [ ] 26. Automated tests for pure logic
  - Add fast-check property tests (runner: Vitest) for: transpose correctness and semitone badge value, filters, language derivation, Sunday snapshot reflection, move-to-previous weekDate advance, cooldown cutoff calculation.
  - Extract pure functions (`transposeChordLine`, `isChordLine`, `normaliseChart`, date helpers) into a testable module.

---

## Task Dependency Graph

```mermaid
graph TD
  T1[1. Scaffold + Firebase] --> T2[2. Header + tokens]
  T1 --> T3[3. Song helpers]
  T2 --> T4[4. Song list + compact cards]
  T3 --> T4
  T4 --> T5[5. Chords + semitone badge]
  T4 --> T6[6. Search + filter]
  T1 --> T7[7. Auth + permissions]
  T7 --> T8[8. Add/Edit form]
  T4 --> T8
  T7 --> T11[11. Confirm dialog]
  T11 --> T9[9. Delete]
  T8 --> T9
  T8 --> T10[10. Import]
  T4 --> T12[12. Sunday panel]
  T7 --> T12
  T11 --> T12
  T12 --> T13[13. Cooldown guard]
  T13 --> T14[14. Offering song]
  T12 --> T15[15. Add to past Sunday]
  T12 --> T16[16. Previous Sundays]
  T13 --> T17[17. Special Meetings panel]
  T12 --> T17
  T7 --> T18[18. Settings]
  T8 --> T18
  T1 --> T19[19. Roster scaffold]
  T7 --> T19
  T19 --> T20[20. Sunday roster display]
  T19 --> T21[21. Prepare roster draft]
  T21 --> T22[22. Special roster + Set Date]
  T17 --> T22
  T20 --> T23[23. Roster move-to-previous]
  T19 --> T24[24. Roles panel]
  T19 --> T25[25. Members panel]
  T9 --> T26[26. Optional tests]
  T10 --> T26
  T5 --> T26
  T16 --> T26
  T23 --> T26
  T25 --> T26
```

---

## Notes

The live app has been built and deployed at `https://eldhojacob.github.io/heart-of-worship`. All tasks 1–25 describe shipped features. Checkboxes are intentionally left unchecked so this file can serve as a from-scratch rebuild guide on any machine. Task 26 is a genuine backlog item — no test infrastructure exists yet. `app.js` is roughly 3,000 lines. Each change to `index.html`, `styles.css` or `app.js` needs the `?v=N` cache-bust bumped (bump N).