# Requirements Document

## Introduction

Heart of Worship is a shared, mobile-friendly worship-team management app. It gives any team member — musician, vocalist, or sound engineer — fast access to a song's key, alternate female-lead key, time signature, chords, and lyrics. It also lets the team plan the upcoming Sunday service, keep a dated archive of past services, and manage a team roster (role assignments per Sunday).

Read access is fully public and login-free. Editors unlock write access by logging in with a username/passcode checked against data stored in Firestore; on success the app establishes an anonymous Firebase session so writes are permitted. All data is stored in a shared backend so that every change is immediately visible to all users.

The frontend is three static files (HTML, CSS, JS) hosted on GitHub Pages, backed by Firebase Firestore (data), Firebase Storage (background images), and Firebase Anonymous Authentication (write access). There is no custom server or Cloud Function.

---

## Glossary

- **Song**: A record containing title, musical key, optional female-lead key, time signature, language, artist, details, notes, optional YouTube link, a chords+lyrics chart, and a plain lyrics field.
- **Song_List**: The alphabetically sorted collection of Songs, hidden on the landing page until the user chooses to show it.
- **Chord_Chart**: The chords-above-lyrics text stored on a Song and rendered in a monospace, horizontally scrollable view.
- **Lyrics_View**: A chords-free view of a Song's lyrics (Malayalam + English).
- **Transpose**: Shifting all chords in a Chord_Chart to a chosen target key.
- **Search_Bar**: The text input that filters the Song_List by title or artist.
- **Language_Filter**: Dynamically generated chip controls that filter by language.
- **Key_Badge / Time_Signature_Display**: Visual renderings of a Song's key and time signature.
- **Sunday_Worship**: The planned set of Songs for the upcoming Sunday service, split into Malayalam and English groups and dated to the upcoming Sunday.
- **Previous_Sundays**: A dated, read-only archive of past Sunday_Worship sets.
- **Import**: A feature that reads songs from an uploaded CSV, XLSX, TXT, DOCX, or PDF file and previews them before saving.
- **Worship_Roster**: The team-member role assignments for a given Sunday (who leads worship, plays keys, runs sound, etc.).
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
7. THE Song SHALL contain an optional `chart` field holding chords-above-lyrics text (chords + English only).
8. THE Song SHALL contain an optional `lyrics` field holding plain lyrics (Malayalam + English, no chords).
9. THE Backend SHALL assign every Song a stable, immutable unique identifier at creation time.
10. IF a Song form is submitted with a missing or empty required field (`title`, `key`, or `timeSignature`), THEN THE application SHALL reject the save and display a field-level validation error identifying each invalid field, retaining the entered data.

---

### Requirement 2: Two-Tab Navigation Header

**User Story:** As a user, I want a clean top navigation bar to switch between Worship Songs and Worship Roster, so that the two sections are clearly separated.

#### Acceptance Criteria

1. THE header SHALL display the app logo (teal circle with a cross mark) and the app name on the left.
2. THE header SHALL provide two navigation tabs in the centre: "Worship Songs" and "Worship Roster", styled as uppercase text links with an underline indicator on the active tab.
3. THE header SHALL display Login, Settings, and Logout controls on the right.
4. WHEN a tab is active, it SHALL be visually distinguished (green underline, darker colour).
5. THE header SHALL be responsive and stack the tabs on a second row on mobile.

---

### Requirement 3: Public Landing Page and Song List Display

**User Story:** As a worship team member, I want a clean landing page with quick actions, and the ability to reveal the full song list on demand, so that the page is uncluttered during rehearsal.

#### Acceptance Criteria

1. THE landing page SHALL show the Upcoming Sunday Worship panel by default without any user interaction.
2. THE landing page SHALL present action buttons: Sunday Worship, Show all songs, Add Song, and Import.
3. THE Song_List SHALL remain hidden on the landing page until the user activates "Show all songs", starts searching, or uses a language filter.
4. WHEN "Show all songs" is activated, the Sunday Worship panel SHALL be hidden and the Song_List SHALL be shown.
5. WHEN the Sunday Worship button is activated while the Song_List is visible, the Song_List SHALL be hidden and the Sunday Worship panel SHALL be shown.
6. THE Song_List SHALL display Songs sorted in ascending case-insensitive alphabetical order by `title`.
7. THE Song_List SHALL render each Song as a card showing `title`, Key_Badge(s), Time_Signature_Display, language tag, and action buttons all on a single row.
8. WHEN a Song has an `fTranspose` value, THE Key_Badge SHALL render the female-lead key as a distinctly styled (warm amber) badge.
9. WHEN a Song has a `youtube` value, THE card SHALL render a play icon that opens the URL in a new tab.
10. WHEN a Song card is expanded, THE card SHALL show non-empty details/notes/artist and provide buttons for the chords and lyrics views.
11. WHEN the Song_List is empty, THE Song_List SHALL display an empty-state message.

---

### Requirement 4: Chords, Lyrics Views, and Transpose

**User Story:** As a musician or singer, I want to switch between a chords view and a lyrics-only view, and transpose the chords, so that each person sees what they need.

#### Acceptance Criteria

1. THE expanded Song card SHALL provide two view buttons: "With Chords" and "Lyrics only".
2. WHEN "With Chords" is active, THE card SHALL render the Song's `chart` in a monospace horizontally scrollable view.
3. WHEN "Lyrics only" is active, THE card SHALL render the Song's `lyrics`, falling back to chord-stripped `chart`.
4. THE "With Chords" view SHALL provide a Transpose dropdown listing all target keys.
5. WHEN a target key is chosen, THE chords SHALL shift by the correct number of semitones, preserving chord-column alignment.
6. WHEN a view button that is already active is pressed again, THE view SHALL collapse.
7. THE chords view SHALL be horizontally scrollable on mobile.

---

### Requirement 5: Add, Edit, and Import Songs

**User Story:** As an Editor, I want to add songs by typing or pasting from VerseView, or by importing files, so that building the library is fast.

#### Acceptance Criteria

1. WHILE a user permitted to add is logged in, THE application SHALL display Add Song and Import controls.
2. THE Add/Edit form SHALL provide a "Chords & Lyrics" paste field and a separate "Lyrics only" paste field.
3. WHEN both paste fields contain text on save, THE application SHALL build the stored `chart` by keeping ALL chords aligned above clean English lines from the lyrics field.
4. WHEN only the chords field is provided, THE application SHALL parse VerseView-style inline chords into a chords-above-lyrics chart.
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

1. WHEN a user attempts to add a Malayalam song to the upcoming Sunday Worship, THE application SHALL check `config/sundayHistory.archives` for any entry containing that song within the last 5 months.
2. WHEN a user attempts to add an English or language-unset song to Sunday Worship, THE application SHALL apply a 6-week cooldown window.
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
7. THE Backend security rules SHALL allow public reads and require `request.auth != null` for all writes.

---

### Requirement 10: Upcoming Sunday Worship (Inline Panel)

**User Story:** As a worship planner, I want to assemble the songs for the upcoming Sunday, grouped by language and dated, so that the team knows the plan.

#### Acceptance Criteria

1. THE Sunday Worship panel SHALL be shown inline on the page by default on the landing page (not in a modal dialog).
2. THE Sunday Worship panel SHALL display the upcoming Sunday date in DD/MM/YYYY format.
3. THE Sunday Worship panel SHALL split songs into two columns: Malayalam/English song groups on the left, and the Sunday Worship Roster summary on the right.
4. ANY user SHALL be able to add a Song to Sunday_Worship via a toggle on each song card.
5. THE panel SHALL show Previous Sundays and Move to Previous Sunday controls at the bottom.
6. THE admin-only "Clear all" SHALL require confirmation before clearing.
7. EACH song card SHALL provide a "📅 Past Sunday" button (admin/editor only) to add the song directly to a previous archived Sunday.

---

### Requirement 11: Previous Sundays Archive

**User Story:** As a worship planner, I want to archive completed Sunday sets and keep a dated, locked history.

#### Acceptance Criteria

1. THE Previous Sundays view SHALL list archived weeks newest-first, each labelled with its date and grouped into Malayalam and English.
2. THE Previous_Sundays entries SHALL be read-only.
3. THE admin-only "Move to Previous Sunday" SHALL archive the current set, clear the upcoming list, and advance `weekDate` to the next upcoming Sunday.
4. THE admin-only "Move to…" button SHALL present the last 4 Sundays as quick-pick options plus a custom date picker, archiving to the chosen date.
5. WHEN archiving, IF an entry already exists for the chosen date, THE application SHALL merge the song IDs (deduplicated) into that entry.
6. THE application SHALL auto-archive a past-dated Sunday_Worship set when its week date has passed.
7. EACH archived entry SHALL have a 🗑 Remove button (admin only) to delete it from the history.

---

### Requirement 12: Worship Roster — Sunday Roster View

**User Story:** As a worship team member, I want to see who is assigned to each role for the upcoming Sunday, displayed clearly.

#### Acceptance Criteria

1. THE Sunday Worship Roster panel SHALL display assignments as a white card with two columns: left for Malayalam and English worship groups, right for support roles.
2. WITHIN each worship group, assigned slots SHALL be numbered (1. 2. 3.) with the WL tag displayed after the first singer's name.
3. Unassigned slots SHALL be omitted entirely from the display.
4. Support roles SHALL show the role name as a small-caps header with the assigned person's name below.
5. THE panel's Previous Rosters and Move buttons SHALL appear at the bottom of the card, below the assignments.
6. THE Previous Rosters view SHALL show archived roster cards in the same two-column format, with a 🗑 Remove button (admin only) per entry.

---

### Requirement 13: Worship Roster — Prepare Roster

**User Story:** As a worship planner, I want to assign team members to roles for the upcoming Sunday using a compact grid.

#### Acceptance Criteria

1. THE Prepare Roster panel SHALL display role cards in a 2-column grid (1 column on mobile).
2. EACH role card SHALL show the role name and an inline `<select>` dropdown of roster members, pre-selected to the current assignee or "— Unassigned —".
3. WHEN the dropdown value changes, THE assignment SHALL be saved to Firestore immediately with no Save button required.
4. THE "Copy to Sunday Worship" button SHALL open the Sunday Worship panel with the roster summary visible.
5. THE Prepare Roster panel SHALL be visible to admin and editor users only.

---

### Requirement 14: Worship Roster — Roles and Members Management

**User Story:** As an admin, I want to manage the list of roles and team members used in the roster.

#### Acceptance Criteria

1. THE Add/Edit Roles panel SHALL list all defined roles with Edit and Remove buttons per row.
2. THE Add/Edit Users panel SHALL list all roster members (separate from login users) with Edit and Remove buttons per row.
3. WHEN the `roster/roles` document is empty or missing, THE application SHALL seed 14 default roles: Malayalam WL, 2, 3, 4; English WL, 2, 3, 4; Offering Song, Acoustics, Keys & Rhythm, Audio Engineer Tech Lead, Audio Engineer, Lyrics.
4. WHEN a role or member is renamed or removed, THE application SHALL update any denormalised assignments in `roster/sunday`.
5. BOTH panels SHALL be visible to admin and editor users only.

---

### Requirement 15: Settings

**User Story:** As an administrator, I want a settings menu to customise appearance and manage users.

#### Acceptance Criteria

1. THE settings gear SHALL open a menu with items: Change background picture, Change theme colour, Manage users, Reset password.
2. THE "Change background picture" item (admin only) SHALL upload an image to Firebase Storage and sync it to all clients.
3. THE "Change theme colour" item (admin only) SHALL present a palette overriding primary green CSS variables, synced via `config/appearance.themeColor`.
4. THE "Manage users" item (admin only) SHALL allow adding/removing login users with role and per-permission toggles.
5. THE "Reset password" item SHALL be available to any logged-in user to change their own passcode.

---

### Requirement 16: Visual Design and Mobile Experience

**User Story:** As a worship team member on a phone or tablet, I want a calm, hymnal-like design that is easy to read on small screens.

#### Acceptance Criteria

1. THE header SHALL use a white/light background with a subtle bottom border (not the dark teal).
2. THE application SHALL use a warm paper-toned body background, Fraunces for headings, and Inter for UI text.
3. THE primary action colour SHALL be deep forest green by default, overridable by theme-colour setting.
4. THE Sunday Worship panel and roster cards SHALL use a frosted-glass (semi-transparent) background so the page background image shows through.
5. THE action buttons and toolbar rows SHALL be responsive and stack on small screens.
6. THE HTML `hidden` attribute SHALL always win over display rules.

---

### Requirement 17: Static Hosting and Backend Security

**User Story:** As a project maintainer, I want free static hosting with a secured backend.

#### Acceptance Criteria

1. THE frontend SHALL consist entirely of static HTML, CSS, and JavaScript deployable to GitHub Pages with no build step.
2. THE Backend SHALL store Songs in `songs/`, shared state in `config/`, and roster data in `roster/`.
3. THE Backend security rules SHALL allow public reads and require `request.auth != null` for all writes on `songs`, `config`, and `roster`.
4. THE frontend SHALL use cache-busting version query parameters on `styles.css` and `app.js`.
5. IF a Backend write fails, THE application SHALL surface an explicit error without silently discarding the change.
