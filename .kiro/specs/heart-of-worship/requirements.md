# Requirements Document

## Introduction

Heart of Worship is a shared, mobile-friendly worship-team management app. It gives any team member — musician, vocalist, or sound engineer — fast access to a song's key, alternate female-lead key, time signature, and transposable chord chart. It also lets the team plan the upcoming Sunday service (with one Offering Song), plan special meetings, keep a dated archive of past services, and manage a team roster (role assignments per Sunday and per special meeting).

Read access is fully public and login-free. Editors unlock write access by logging in with a username/passcode checked against data stored in Firestore; on success the app establishes an anonymous Firebase session so writes are permitted. All data is stored in a shared backend so that every change is immediately visible to all users.

The frontend is three static files (HTML, CSS, JS) hosted on GitHub Pages, backed by Firebase Firestore (data), Firebase Storage (background images), and Firebase Anonymous Authentication (write access). There is no custom server or Cloud Function.

---

## Glossary

- **Song**: A record containing title, musical key, optional female-lead key, time signature, language, artist, details, notes, optional YouTube link, and a chords+lyrics chart.
- **Song_List**: The alphabetically sorted collection of Songs, hidden on the landing page until the user chooses to show it.
- **Chord_Chart**: The chords-above-lyrics text stored on a Song and rendered in a monospace, horizontally scrollable view.
- **Transpose**: Shifting all chords in a Chord_Chart to a chosen target key.
- **Semitone_Badge**: A +N / -N indicator beside the Transpose dropdown showing the shortest-path semitone shift (e.g. G to D = -3).
- **Search_Bar**: The text input that filters the Song_List by title or artist.
- **Language_Filter**: Dynamically generated chip controls that filter by language.
- **Key_Badge / Time_Signature_Display**: Visual renderings of a Song's key and time signature.
- **Sunday_Worship**: The planned set of Songs for the upcoming Sunday service, split into Malayalam and English groups and dated to the upcoming Sunday.
- **Offering_Song**: The single song marked as the offering song for the upcoming Sunday (`config/sunday.offeringSongId`).
- **Previous_Sundays**: A dated archive of past Sunday_Worship sets.
- **Special_Meetings**: A separately planned worship set (Malayalam, English, Offering groups) for a special meeting, with its own date and heading, stored in `config/specialMeeting` and archived to `config/specialMeetingHistory`.
- **Roster_Draft**: The working copy of role assignments edited in Prepare Roster (`roster/draft`), published to the Sunday roster or a Special Meeting roster on demand.
- **Confirm_Dialog**: The styled in-app confirmation dialog (`showConfirm`) used instead of the native `confirm()`.
- **Import**: A feature that reads songs from an uploaded CSV, XLSX, TXT, DOCX, or PDF file and previews them before saving.
- **Worship_Roster**: The team-member role assignments for a given Sunday or special meeting (who leads worship, plays keys, runs sound, etc.).
- **Roster_Role**: A named slot in the roster (e.g. "Malayalam WL", "English 2", "Keys & Rhythm").
- **Roster_Member**: A named team member who can be assigned to roles (separate from login users).
- **User**: A login identity stored in the backend with a username, passcode, role, and per-permission flags.
- **Role**: One of Admin, Editor, or Read-only. Admins have all permissions; Editors have per-permission toggles (add/edit/delete); Read-only users cannot write.
- **Backend**: Firebase Firestore (data) + Firebase Storage (images) + Firebase Anonymous Auth (write sessions).

---

## Requirements

### Requirement 1: Song Record Structure

**User Story:** As a worship team member, I want each song to carry all the musical facts, chords, and lyrics in one place, so that I can find everything at a glance.

#### Acceptance Criteria

1. THE Song SHALL contain a `title` field (text, required).
2. THE Song SHALL contain a `key` field (required) chosen from a fixed dropdown of common major and minor keys (root A–G, optional accidental, optional minor suffix).
3. THE Song SHALL contain a `timeSignature` field (required), e.g. 4/4, 3/4, 6/8.
4. THE Song SHALL contain an `fTranspose` field (optional) chosen from the same key dropdown as `key`.
5. THE Song SHALL contain a `language` field chosen from a dropdown with values Malayalam and English.
6. THE Song SHALL contain optional `artist`, `details`, `notes`, and `youtube` fields, where `youtube` is a well-formed http/https URL when present.
7. THE Song SHALL contain an optional `chart` field holding chords-above-lyrics text. No separate plain-lyrics field is stored.
8. THE Backend SHALL assign every Song a stable, immutable unique identifier at creation time.
9. IF a Song form is submitted with a missing or empty required field (`title`, `key`, or `timeSignature`), THEN THE application SHALL reject the save and display a field-level validation error identifying each invalid field, retaining the entered data.

---

### Requirement 2: Two-Tab Navigation Header

**User Story:** As a user, I want a clean top navigation bar to switch between Worship Songs and Worship Roster, so that the two sections are clearly separated.

#### Acceptance Criteria

1. THE header SHALL be a white bar displaying the app logo mark and the app name on the left.
2. THE header SHALL provide two navigation tabs: "Worship Songs" and "Worship Roster", styled as uppercase text links with an underline indicator on the active tab.
3. THE header SHALL display Login, Settings, and Logout controls on the right.
4. WHEN a tab is active, it SHALL be visually distinguished (green underline, darker colour).
5. THE header SHALL be responsive and stack the tabs on a second row on mobile.

---

### Requirement 3: Public Landing Page and Song List Display

**User Story:** As a worship team member, I want a clean landing page with quick actions, and the ability to reveal the full song list on demand, so that the page is uncluttered during rehearsal.

#### Acceptance Criteria

1. THE landing page SHALL show the Upcoming Sunday Worship panel by default without any user interaction.
2. THE landing page SHALL present action buttons in this order: Sunday Worship, Special Meetings, Show all songs, Add Song, and Import.
3. THE Song_List SHALL remain hidden on the landing page until the user activates "Show all songs", starts searching, or uses a language filter.
4. WHEN "Show all songs" is activated, the Sunday Worship and Special Meetings panels SHALL be hidden and the Song_List SHALL be shown.
5. WHEN the Sunday Worship or Special Meetings button is activated while the Song_List is visible, the Song_List SHALL be hidden and the corresponding panel SHALL be shown.
6. THE Song_List SHALL display Songs sorted in ascending case-insensitive alphabetical order by `title`.
7. THE Song_List SHALL render each Song as a compact card whose collapsed row shows the `title` (in a reduced font size), the Key_Badge, the female-lead Key_Badge and YouTube icon when present, and the action buttons.
8. THE action buttons on a card SHALL be labelled "Sunday" (showing ★ Sunday or ✓ Sunday), "Past Sunday" (admin/editor only), "Offering", and a "+" week picker (after "Sunday") listing the two later Sundays and "Special", with Edit and Delete (permission-gated) inline on the same row.
9. ON mobile and tablet widths, THE card SHALL use two lines: the title on line 1, and the badges and buttons on line 2.
10. WHEN a Song has an `fTranspose` value, THE Key_Badge SHALL render the female-lead key as a distinctly styled (warm amber) badge.
11. WHEN a Song has a `youtube` value, THE card SHALL render a play icon that opens the URL in a new tab.
12. WHEN a Song card is expanded, THE card SHALL show the Time_Signature_Display, the language, non-empty details/notes/artist, and the chord chart.
13. WHEN the Song_List is empty, THE Song_List SHALL display an empty-state message.

---

### Requirement 4: Chords View and Transpose

**User Story:** As a musician or singer, I want to see the chords immediately when I open a song and transpose them, so that each person sees what they need.

#### Acceptance Criteria

1. WHEN a Song card is expanded, THE card SHALL show the chords view directly, rendering the Song's `chart` in a monospace horizontally scrollable view.
2. IF a Song has no `chart`, THEN THE expanded card SHALL show "No chords available".
3. THE chords view SHALL provide a Transpose dropdown listing all target keys.
4. WHEN a target key is chosen, THE chords SHALL shift by the correct number of semitones, preserving chord-column alignment.
5. WHEN a target key is chosen, THE card SHALL show a Semitone_Badge next to the dropdown with the shortest-path shift (e.g. G to D = -3, shown as "-3"; no shift shown as "0").
6. THE chords view SHALL be horizontally scrollable on mobile.

---

### Requirement 5: Add, Edit, and Import Songs

**User Story:** As an Editor, I want to add songs by typing or pasting from VerseView, or by importing files, so that building the library is fast.

#### Acceptance Criteria

1. WHILE a user permitted to add is logged in, THE application SHALL display Add Song and Import controls.
2. THE Add/Edit form SHALL provide a single "Chords & Lyrics" paste field.
3. WHEN pasted text is already in chords-above-lyrics layout, THE application SHALL store it exactly as pasted.
4. WHEN pasted text contains VerseView-style glued inline chords, THE application SHALL convert it into a chords-above-lyrics chart.
5. THE Import feature SHALL accept CSV, XLSX, TXT, DOCX, and PDF files and SHALL present a preview before saving.
6. WHEN an Editor edits a Song, THE form SHALL be pre-populated with the Song's current values.
7. WHEN an Editor cancels the form, THE application SHALL discard unsaved changes.
8. IF a persistence operation fails, THEN THE application SHALL show an error without discarding entered data.

---

### Requirement 6: Search and Language Filter

**User Story:** As a worship team member, I want to search by title or artist and filter by language, so that I can find the right song quickly.

#### Acceptance Criteria

1. WHEN the user types in the Search_Bar, THE Song_List SHALL display only Songs whose `title` or `artist` contains the text (case-insensitive).
2. THE Language_Filter SHALL generate one chip per distinct non-empty `language` value derived dynamically from the data.
3. WHEN language chips are selected, THE Song_List SHALL display only Songs matching any selected chip (OR logic).
4. WHEN both search text and language chips are active, THE Song_List SHALL show only Songs satisfying both.
5. WHEN search or language filter activates the song list, THE Sunday Worship panel SHALL be hidden.

---

### Requirement 7: Song Cooldown Guard

**User Story:** As a worship planner, I want the app to prevent adding a song that was recently sung, so that the congregation hears variety.

#### Acceptance Criteria

1. WHEN a user attempts to add a Malayalam song to the upcoming Sunday Worship, as the Offering_Song, or to Special_Meetings, THE application SHALL check `config/sundayHistory.archives` for any entry containing that song within the last 5 months.
2. WHEN a user attempts to add an English or language-unset song in those places, THE application SHALL apply a 6-week (42-day) cooldown window.
3. IF the song was sung within the cooldown window, THE application SHALL hard-block the add and show a toast naming the last sung date and the cooldown period. No override is permitted.
4. IF the song was NOT sung within the cooldown window, THE application SHALL proceed normally.
5. Removing a song from Sunday Worship SHALL never be blocked by the cooldown check.

---

### Requirement 8: Real-Time Data Synchronisation

**User Story:** As a worship team member, I want to see changes the moment they are saved, so that everyone works from the same information.

#### Acceptance Criteria

1. WHEN a Song, the Sunday_Worship list, user list, appearance settings, or roster data change, THE Backend SHALL broadcast the update to all active clients within a few seconds.
2. WHEN a client receives a broadcast update, THE affected view SHALL re-render without a manual page refresh.
3. WHEN a client starts or reconnects, THE application SHALL load the most recently persisted data before displaying it.

---

### Requirement 9: Authentication, Users, Roles, and Permissions

**User Story:** As an administrator, I want role-based logins so that only trusted people can edit.

#### Acceptance Criteria

1. THE header SHALL present a Login control; write controls SHALL be hidden by default.
2. WHEN a user submits a username and passcode, THE application SHALL verify them against `config/users` and on success establish an anonymous Backend session.
3. THE application SHALL support a legacy fallback: a passcode at `config/editor` logs in as admin.
4. WHEN logged in, THE header SHALL show a user badge, settings gear, and Logout control.
5. THE application SHALL support roles Admin, Editor (per-permission toggles: add/edit/delete), and Read-only.
6. THE Song_List SHALL show Edit and Delete controls only to users with those permissions, inline on the same card row as the title.
7. THE application SHALL allow public (not logged-in) visitors to view songs and to toggle Sunday, Offering, and Special on song cards.
8. THE Backend security rules SHALL allow public reads and require `request.auth != null` for all writes.

---

### Requirement 10: Upcoming Sunday Worship (Inline Panel)

**User Story:** As a worship planner, I want to assemble the songs for the upcoming Sunday, grouped by language and dated, so that the team knows the plan.

#### Acceptance Criteria

1. THE Sunday Worship panel SHALL be shown inline on the page by default on the landing page (not in a modal dialog), and songs SHALL render without login.
2. THE Sunday Worship panel SHALL display the upcoming Sunday date in DD/MM/YYYY format.
3. THE Sunday Worship panel SHALL split content into two columns: Malayalam, English, and Offering Song groups on the left, and the Sunday Worship Roster summary on the right.
4. THE roster summary SHALL list one entry per line, numbered 1. 2. 3., with the WL tag after the first singer.
5. ANY user SHALL be able to add a Song to Sunday_Worship via the "Sunday" toggle on each song card.
6. THE song cards inside the panel SHALL be compact and collapsed by default, showing the title and key badge, plus an admin/editor-only remove (✕) button.
7. THE Sunday Worship panel SHALL be mutually exclusive with the Song_List and the Special Meetings panel.
8. THE Sunday Worship panel and the Sunday Worship Roster SHALL show three date chips (nearest upcoming Sunday plus the next two); selecting a chip SHALL show that week's songs, offering and roster in the same window, and the nearest SHALL be selected by default.
9. THE offering, Move and Move to... actions SHALL apply to the nearest week only and be hidden on later weeks; Clear all SHALL apply to the selected week.
10. THE nearest week SHALL be stored in config/sunday and oster/sunday, later weeks in config/sundayFuture and oster/sundayFuture; WHEN the week rolls over, THE application SHALL promote the matching later-week entry into the nearest slot in one atomic write, and entries for passed weeks SHALL be archived under their own dates.
8. THE panel SHALL show Previous Sundays at the bottom, and admin-only Move to Previous Sunday, Move to…, and Clear all controls.
9. THE admin-only "Clear all" SHALL require confirmation, and SHALL also clear the Offering_Song.
10. EACH song card SHALL provide a "Past Sunday" button (admin/editor only) to add the song directly to a previous archived Sunday.

---

### Requirement 11: Offering Song

**User Story:** As a worship planner, I want to mark one song as the offering song for the upcoming Sunday, so that the team knows which song accompanies the offering.

#### Acceptance Criteria

1. ANY user SHALL be able to toggle the Offering_Song via the "Offering" button on a song card.
2. THE application SHALL store at most one Offering_Song, in `config/sunday.offeringSongId`.
3. IF another Offering_Song is already set, THEN THE application SHALL block the toggle and show a toast asking the user to remove it first.
4. THE application SHALL apply the same cooldown check to the Offering_Song as to any other Sunday song.
5. THE Sunday Worship panel SHALL show the Offering_Song in a separate "Offering Song" group.
6. WHEN the Sunday set is moved or auto-archived, THE archive entry SHALL include the Offering_Song id and `config/sunday.offeringSongId` SHALL be reset to null.

---

### Requirement 12: Previous Sundays Archive

**User Story:** As a worship planner, I want to archive completed Sunday sets and keep a dated history.

#### Acceptance Criteria

1. THE Previous Sundays view SHALL list archived weeks newest-first, each labelled with its date and grouped into Malayalam and English.
2. THE admin-only "Move to Previous Sunday" SHALL archive the current set under the correct past Sunday, clear the upcoming list, and advance `weekDate` to the next Sunday.
3. THE admin-only "Move to…" button SHALL present the last 4 Sundays as quick-pick options plus a custom date picker, archiving to the chosen date.
4. WHEN archiving, IF an entry already exists for the chosen date, THE application SHALL merge the song IDs (deduplicated) into that entry.
5. THE application SHALL auto-archive a past-dated Sunday_Worship set when its week date has passed.
6. EACH archived song week SHALL have a 🗑 Remove button (admin only) to delete it from the history.

---

### Requirement 13: Special Meetings

**User Story:** As a worship planner, I want to plan worship for a special meeting separately from the Sunday service, so that both sets and rosters stay distinct.

#### Acceptance Criteria

1. THE landing page SHALL provide a "Special Meetings" button between Sunday Worship and Show all songs that opens an inline Special Meetings Worship panel.
2. THE panel SHALL show Malayalam, English, and Offering groups, a roster summary, a Previous Special Meetings view, and an admin-only "Archive this meeting" button.
3. ANY user SHALL be able to add or remove a Song on the special meeting list via the "Special" entry of the "+" week picker on a song card, subject to the same cooldown guard as Sunday Worship.
4. THE special meeting data SHALL be stored in `config/specialMeeting` (`songIds`, `offeringSongId`, `meetingDate`) and archived to `config/specialMeetingHistory`.
5. THE special meeting date SHALL be set manually from Prepare Roster (Requirement 15), not computed from the calendar.
6. THE panel heading SHALL show the custom heading text set in Prepare Roster, defaulting to "Special Meetings Worship".
7. THE Worship Roster tab SHALL provide a "Special Meeting Roster" sub-section showing the special meeting assignments from `roster/specialMeeting`, with Previous Special Rosters and an "Archive this roster" button, headed by the custom text (default "Special Meeting Worship Roster").

---

### Requirement 14: Worship Roster — Sunday Roster View

**User Story:** As a worship team member, I want to see who is assigned to each role for the upcoming Sunday, displayed clearly.

#### Acceptance Criteria

1. THE Worship Roster tab SHALL provide five sub-sections: Sunday Worship Roster, Special Meeting Roster, Prepare Roster, Add/Edit Roles, and Add/Edit Users.
2. THE Sunday Worship Roster panel SHALL display assignments as a white card with two columns: left for Malayalam and English worship groups, right for support roles.
3. WITHIN each worship group, assigned slots SHALL be numbered (1. 2. 3.) with the WL tag displayed after the first singer's name.
4. Unassigned slots SHALL be omitted entirely from the display.
5. Support roles SHALL show the role name as a small-caps header with the assigned person's name below.
6. THE card's action buttons (Previous Rosters, Move to Previous, Move to…) SHALL appear at the bottom of the card, below the assignments.
7. THE Previous Rosters view SHALL show archived roster cards in the same two-column format, with a 🗑 Remove button (admin only) per entry.
8. THE roster "Move to Previous" and "Move to…" actions SHALL archive to `roster/sundayHistory`, clear `roster/sunday`, and advance `weekDate` to the next Sunday.

---

### Requirement 15: Worship Roster — Prepare Roster (Draft)

**User Story:** As a worship planner, I want to prepare assignments in a draft and publish them to the Sunday roster or a special meeting when ready.

#### Acceptance Criteria

1. THE Prepare Roster panel SHALL display role cards in a 2-column grid of inline selects (1 column on mobile).
2. EACH role card SHALL show the role name and a `<select>` of roster members, pre-selected to the current draft assignee or "— Unassigned —".
3. WHEN a dropdown value changes, THE assignment SHALL be saved to `roster/draft` immediately with no Save button, and SHALL NOT change the Sunday roster.
4. UNTIL a draft exists, THE panel SHALL display the assignments from `roster/sunday`.
5. THE "Copy to Sunday Worship" button SHALL copy the draft assignments to `roster/sunday` and open the Sunday Worship panel with the roster summary visible.
6. A week dropdown beside the button SHALL choose which of the three upcoming Sundays receives the copied roster (the nearest by default).
6. THE "Special Meeting Date" row SHALL provide a date input, a "Set Date" button, and a heading text input.
7. WHEN "Set Date" is pressed, THE application SHALL write `meetingDate` to `config/specialMeeting`, and `meetingDate`, `title`, and the draft assignments to `roster/specialMeeting`.
8. THE Prepare Roster panel SHALL be visible to admin and editor users only.

---

### Requirement 16: Worship Roster — Roles and Members Management

**User Story:** As an admin, I want to manage the list of roles and team members used in the roster.

#### Acceptance Criteria

1. THE Add/Edit Roles panel SHALL list all defined roles with Edit and Remove buttons per row.
2. THE Add/Edit Users panel SHALL list all roster members (separate from login users) with Edit and Remove buttons per row.
3. WHEN the `roster/roles` document is empty or missing, THE application SHALL seed 14 default roles: Malayalam WL, 2, 3, 4; English WL, 2, 3, 4; Offering Song, Acoustics, Keys & Rhythm, Audio Engineer Tech Lead, Audio Engineer, Lyrics.
4. WHEN a role or member is renamed or removed, THE application SHALL update any denormalised assignments in `roster/sunday` and `roster/sundayFuture`.
5. BOTH panels SHALL be visible to admin and editor users only.

---

### Requirement 17: Settings

**User Story:** As an administrator, I want a settings menu to customise appearance and manage users.

#### Acceptance Criteria

1. THE settings gear SHALL open a menu with items: Change background picture, Change theme colour, Manage users, Reset password.
2. THE "Change background picture" item (admin only) SHALL upload an image to Firebase Storage and sync it to all clients.
3. THE "Change theme colour" item (admin only) SHALL present a palette overriding primary green CSS variables, synced via `config/appearance.themeColor`.
4. THE "Manage users" item (admin only) SHALL allow adding/removing login users with role and per-permission toggles.
5. THE "Reset password" item SHALL be available to any logged-in user to change their own passcode.

---

### Requirement 18: Confirmation Dialogs

**User Story:** As an administrator, I want destructive and move actions to ask for confirmation in a clear in-app dialog.

#### Acceptance Criteria

1. THE application SHALL use a styled Confirm_Dialog instead of the native `confirm()` for all destructive and move actions (delete song, Clear all, Move to Previous, Archive, Remove archived entries).
2. WHEN the user cancels the Confirm_Dialog, THE action SHALL NOT be performed.

---

### Requirement 19: Visual Design and Mobile Experience

**User Story:** As a worship team member on a phone or tablet, I want a calm, hymnal-like design that is easy to read on small screens.

#### Acceptance Criteria

1. THE header SHALL use a white/light background with a subtle bottom border (not the dark teal).
2. THE application SHALL use a warm paper-toned body background, Fraunces for headings, and Inter for UI text.
3. THE primary action colour SHALL be deep forest green by default, overridable by theme-colour setting.
4. THE Sunday Worship panel, Special Meetings panel, and roster cards SHALL use a frosted-glass (semi-transparent) background so the page background image shows through.
5. THE action buttons and toolbar rows SHALL be responsive and stack on small screens.
6. THE HTML `hidden` attribute SHALL always win over display rules.

---

### Requirement 20: Static Hosting and Backend Security

**User Story:** As a project maintainer, I want free static hosting with a secured backend.

#### Acceptance Criteria

1. THE frontend SHALL consist entirely of static HTML, CSS, and JavaScript deployable to GitHub Pages with no build step.
2. THE Backend SHALL store Songs in `songs/`, shared state in `config/`, and roster data in `roster/`.
3. THE Backend security rules SHALL allow public reads and require `request.auth != null` for all writes on `songs`, `config`, and `roster`.
4. THE frontend SHALL use cache-busting version query parameters on `styles.css` and `app.js`.
5. IF a Backend write fails, THE application SHALL surface an explicit error without silently discarding the change.