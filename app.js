/**
 * Heart of Worship — app.js
 * Vanilla JS single-file application.
 *
 * Editing model (Option A — no Cloud Function):
 *   - A passcode is stored in Firestore at  /config/editor  → { passcode: "..." }
 *   - When an editor enters the passcode, the app compares it client-side.
 *   - On match, the app signs in anonymously (Firebase Anonymous Auth).
 *   - Security rules allow writes only for signed-in users.
 */

// ── Firebase config ────────────────────────────────────────────────────────
const FIREBASE_CONFIG = {
  apiKey:            'AIzaSyCjSYSQcW3vgjkdsH4QGwK7pMl0M8XXrRo',
  authDomain:        'heart-of-worship-spwc.firebaseapp.com',
  projectId:         'heart-of-worship-spwc',
  storageBucket:     'heart-of-worship-spwc.firebasestorage.app',
  messagingSenderId: '249170805695',
  appId:             '1:249170805695:web:9fb0faa941ca1e4561970a',
};

// ── Firebase init ──────────────────────────────────────────────────────────
firebase.initializeApp(FIREBASE_CONFIG);
const db      = firebase.firestore();
const auth    = firebase.auth();
const storage = firebase.storage();

// Configure pdf.js worker (used by the import feature)
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

// ── Constants ──────────────────────────────────────────────────────────────
const KEY_REGEX = /^[A-G][b#]?m?$/;

// All common major + minor keys for the dropdowns
const KEY_OPTIONS = (() => {
  const majors = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const minors = majors.map(k => k + 'm');
  return [...majors, ...minors];
})();

function populateKeyDropdowns() {
  const keyEl = document.querySelector('#f-key');
  const fEl   = document.querySelector('#f-ftranspose');
  if (keyEl && keyEl.options.length <= 1) {
    KEY_OPTIONS.forEach(k => keyEl.insertAdjacentHTML('beforeend', `<option value="${k}">${k}</option>`));
  }
  if (fEl && fEl.options.length <= 1) {
    KEY_OPTIONS.forEach(k => fEl.insertAdjacentHTML('beforeend', `<option value="${k}">${k}</option>`));
  }
}
populateKeyDropdowns();

// ── Helpers ────────────────────────────────────────────────────────────────
const qs  = (sel, ctx = document) => ctx.querySelector(sel);
const qsa = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

const isNonEmpty = val => typeof val === 'string' && val.trim().length > 0;

const renderKeyBadge = (key, variant = 'default') =>
  `<span class="key-badge${variant === 'female' ? ' key-badge--female' : ''}" aria-label="${variant === 'female' ? 'Female key' : 'Key'}: ${key}">${key}</span>`;

const renderTimeSig = ts => {
  const [num, den] = ts.split('/');
  if (!den) return `<span class="time-sig"><span>${ts}</span></span>`;
  return `<span class="time-sig" aria-label="Time signature ${ts}"><span class="time-sig__num">${num}</span><span class="time-sig__den">${den}</span></span>`;
};

// Escape HTML then colour chord lines / section labels
const escapeHtml = s => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// A line is treated as a "chord line" if, ignoring spaces, it only contains
// chord-like tokens (A–G with optional accidental/quality/bass).
function isChordLine(line) {
  const t = line.trim();
  if (!t) return false;
  const tokens = t.split(/\s+/);
  return tokens.every(tok => /^[A-G][#b]?(m|maj|min|dim|aug|sus|add)?\d{0,2}(\/[A-G][#b]?)?$/.test(tok));
}

// ── Transpose helpers ────────────────────────────────────────────────────────
const SHARP_SCALE = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const FLAT_SCALE  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const FLAT_KEYS   = new Set(['F','Bb','Eb','Ab','Db','Gb','Dm','Gm','Cm','Fm','Bbm']);

function noteToIndex(note) {
  const i = SHARP_SCALE.indexOf(note);
  if (i >= 0) return i;
  const j = FLAT_SCALE.indexOf(note);
  return j; // -1 if not found
}

// Transpose a single chord token by `semitones`, choosing sharps/flats to match target
function transposeChord(chord, semitones, useFlats) {
  // pattern: root (+accidental), suffix, optional /bass
  const m = chord.match(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/);
  if (!m) return chord;
  const scale = useFlats ? FLAT_SCALE : SHARP_SCALE;
  const shift = root => {
    const idx = noteToIndex(root);
    if (idx < 0) return root;
    return scale[(idx + semitones + 1200) % 12];
  };
  const root = shift(m[1]);
  const suffix = m[2] || '';
  const bass = m[3] ? '/' + shift(m[3]) : '';
  return root + suffix + bass;
}

// Transpose a whole chord LINE while keeping character positions aligned.
// Replaces each chord token in place, padding/truncating so columns don't drift.
function transposeChordLine(line, semitones, useFlats) {
  return line.replace(/[A-G][#b]?(?:m|maj|min|dim|aug|sus|add)?\d{0,2}(?:\/[A-G][#b]?)?/g, (match) => {
    const out = transposeChord(match, semitones, useFlats);
    // keep alignment: pad or trim to original token width
    if (out.length < match.length) return out + ' '.repeat(match.length - out.length);
    if (out.length > match.length) return out; // let it grow slightly (rare)
    return out;
  });
}

function renderChordChart(text, semitones = 0, useFlats = false) {
  // Normalise all newline styles, then render each line as its own block so
  // line breaks are guaranteed regardless of surrounding flex/CSS.
  const lines = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const html = lines.map(line => {
    if (line.trim() === '') return `<div class="chart-line chart-line--blank">&nbsp;</div>`;
    const trimmed = line.trim();
    let cls = 'chart-line';
    if (/^\[.*\]$/.test(trimmed)) { cls += ' chart-label'; return `<div class="${cls}">${escapeHtml(line)}</div>`; }
    if (isChordLine(line)) {
      cls += ' chart-chords';
      const shifted = semitones ? transposeChordLine(line, semitones, useFlats) : line;
      return `<div class="${cls}">${escapeHtml(shifted)}</div>`;
    }
    return `<div class="${cls}">${escapeHtml(line)}</div>`;
  }).join('');
  return html;
}

function showToast(msg, ms = 3000) {
  let t = qs('.toast');
  if (!t) { t = Object.assign(document.createElement('div'), { className: 'toast' }); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('is-visible');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.remove('is-visible'), ms);
}

// Styled confirmation dialog — returns a Promise<boolean>
function showConfirm(message, confirmLabel = 'Confirm', danger = false) {
  return new Promise(resolve => {
    // Remove any existing confirm dialog
    qs('.confirm-dialog')?.remove();
    const overlay = document.createElement('div');
    overlay.className = 'confirm-overlay';
    overlay.innerHTML = `
      <div class="confirm-dialog" role="dialog" aria-modal="true">
        <p class="confirm-dialog__message"></p>
        <div class="confirm-dialog__actions">
          <button class="btn btn--ghost confirm-dialog__cancel">Cancel</button>
          <button class="btn ${danger ? 'btn--danger' : 'btn--primary'} confirm-dialog__ok"></button>
        </div>
      </div>`;
    overlay.querySelector('.confirm-dialog__message').textContent = message;
    overlay.querySelector('.confirm-dialog__ok').textContent = confirmLabel;
    document.body.appendChild(overlay);
    const cleanup = result => { overlay.remove(); resolve(result); };
    overlay.querySelector('.confirm-dialog__ok').addEventListener('click', () => cleanup(true));
    overlay.querySelector('.confirm-dialog__cancel').addEventListener('click', () => cleanup(false));
    overlay.addEventListener('click', e => { if (e.target === overlay) cleanup(false); });
  });
}

// ── State ──────────────────────────────────────────────────────────────────
let allSongs      = [];
let selectedLangs = new Set();
let searchQuery   = '';
let editingId     = null;

// Current logged-in user + derived permissions
let currentUser = null; // { username, role, perms:{add,edit,delete} }
let usersCache  = [];   // list of users from config/users
let songsVisible = false; // the song list is hidden on landing until shown
let sundayIds    = [];    // song IDs on the Upcoming Sunday Worship list
let sundayWeek   = '';    // ISO date (yyyy-mm-dd) of the upcoming Sunday this list is for
let sundayHistory = [];   // [{ date: 'yyyy-mm-dd', songIds: [...] }]
let offeringSongId = null; // id of the single Offering Song for the upcoming Sunday

// Special Meetings Worship state (config/specialMeeting + config/specialMeetingHistory)
let specialIds            = [];    // song IDs on the Special Meetings Worship list
let specialOfferingSongId = null; // id of the single Offering Song for the special meeting
let specialMeetingDate    = '';    // manually-set meeting date (yyyy-mm-dd) — no auto-calculation
let specialHistory        = [];    // [{ date: 'yyyy-mm-dd', songIds: [...], offeringSongId }]

// Worship Roster state (Firestore collection 'roster')
let rosterRoles     = [];   // [{ id, name }] from roster/roles
let rosterUsers     = [];   // [{ id, name }] from roster/users (roster personnel, NOT login users)
let rosterSunday    = { weekDate: '', assignments: [] }; // from roster/sunday
let rosterHistory   = [];   // [{ date, assignments }] from roster/sundayHistory
let rosterDraft = { exists: false, assignments: [] }; // from roster/draft (Prepare Roster draft)
let rosterSpecial       = { meetingDate: '', title: '', assignments: [] }; // from roster/specialMeeting
let rosterSpecialHistory = [];   // [{ date, assignments }] from roster/specialMeetingHistory
let rosterArchiveInFlight = false;
let sundayFuture       = [];  // [{ date, songIds, offeringSongId }] later weeks from config/sundayFuture
let rosterSundayFuture = [];  // [{ date, assignments }] later weeks from roster/sundayFuture
let selectedWeekISO    = '';  // selected date tab ('' = nearest week), shared by songs + roster panels
let activeSection   = 'songs'; // 'songs' | 'roster'

// ── Date helpers ─────────────────────────────────────────────────────────────
// <week-helpers>
// Returns the upcoming Sunday (today if today is Sunday) as a Date
function upcomingSundayDate(from = new Date()) {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const day = d.getDay();                 // 0 = Sunday
  const add = day === 0 ? 0 : (7 - day);
  d.setDate(d.getDate() + add);
  return d;
}
function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}
function formatDMY(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}
// Human-friendly label for past-Sunday pickers/toasts, e.g. "21 Dec 2026"
const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function formatDMYLong(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${Number(d)} ${MONTHS_SHORT[Number(m) - 1] || m} ${y}`;
}
// Returns the most recent Sunday BEFORE the upcoming one (last Sunday) as a Date
function lastSundayDate(from = new Date()) {
  const d = upcomingSundayDate(from);
  d.setDate(d.getDate() - 7);
  return d;
}
// The Sunday (yyyy-mm-dd) of the week containing the given ISO date — snaps an
// arbitrarily picked date back to that week's Sunday so archives stay Sundays.
function sundayOfISO(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - dt.getDay());
  return toISODate(dt);
}
// The last `count` Sundays before the upcoming one, newest first
function recentSundayISOs(count = 4) {
  const out = [];
  for (let i = 1; i <= count; i++) {
    const d = upcomingSundayDate();
    d.setDate(d.getDate() - 7 * i);
    out.push(toISODate(d));
  }
  return out;
}
function fromISODate(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}
// The Sunday of the current week: the most recent Sunday (today if Sunday)
function currentWeekSundayISO(from = new Date()) {
  return sundayOfISO(toISODate(from));
}
// The week date the upcoming Sunday should roll to after the week filed under
// `archivedISO` is moved into history: the first Sunday strictly AFTER both the
// archived Sunday and the stored week date, never earlier than the upcoming
// Sunday. Basing the roll on the stored week (not just "today's upcoming
// Sunday") guarantees the upcoming week always advances to a NEW date instead
// of being reset to the date it already had.
function nextWeekDateAfter(archivedISO, storedWeekISO, from = new Date()) {
  const base = [archivedISO, storedWeekISO].filter(Boolean).sort().pop()
    || toISODate(upcomingSundayDate(from));
  const dt = fromISODate(base);
  if (!dt) return toISODate(upcomingSundayDate(from));
  dt.setDate(dt.getDate() + 7);
  const todayUpcoming = upcomingSundayDate(from);
  while (dt < todayUpcoming) dt.setDate(dt.getDate() + 7);
  return toISODate(dt);
}

// The `count` Sundays shown as date tabs: the nearest upcoming Sunday (or the
// stored week when that is already ahead of it) and the following weeks.
function upcomingSundayISOs(anchorISO = '', count = 3, from = new Date()) {
  const base = [toISODate(upcomingSundayDate(from)), anchorISO || ''].sort().pop();
  const dt = fromISODate(base);
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(toISODate(dt));
    dt.setDate(dt.getDate() + 7);
  }
  return out;
}
function resolveWeek(isos, selectedISO) {
  return isos.includes(selectedISO) ? selectedISO : isos[0];
}
function weekEntry(weeks, iso) {
  return (weeks || []).find(w => w.date === iso) || null;
}
function upsertWeek(weeks, iso, patch) {
  const existing = weekEntry(weeks, iso) || {};
  return [...(weeks || []).filter(w => w.date !== iso), { ...existing, ...patch, date: iso }]
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}
// Split future entries around the new nearest week: the entry for that week is
// promoted, later entries stay, earlier ones expired (archived by the caller).
function rollWeeks(weeks, newWeekISO) {
  const list = Array.isArray(weeks) ? weeks : [];
  return {
    promoted:  list.find(w => w.date === newWeekISO) || null,
    remaining: list.filter(w => w.date > newWeekISO),
    expired:   list.filter(w => w.date < newWeekISO),
  };
}
function songWeekIsEmpty(w) {
  return !w || (!(w.songIds || []).length && !w.offeringSongId);
}
function rosterWeekIsEmpty(w) {
  return !w || !(w.assignments || []).length;
}
// </week-helpers>

// Permission helpers
const isLoggedIn = () => !!currentUser;
const isAdmin    = () => !!currentUser && currentUser.role === 'admin';
const canAdd     = () => isAdmin() || (!!currentUser && currentUser.role === 'editor' && currentUser.perms.add);
const canEdit    = () => isAdmin() || (!!currentUser && currentUser.role === 'editor' && currentUser.perms.edit);
const canDelete  = () => isAdmin() || (!!currentUser && currentUser.role === 'editor' && currentUser.perms.delete);
const canWriteAny= () => canAdd() || canEdit() || canDelete();
const canManageRoster = () => isAdmin() || (!!currentUser && currentUser.role === 'editor' && currentUser.perms.edit);

// ── Filter & derive ────────────────────────────────────────────────────────
const deriveLanguages = songs =>
  [...new Set(songs.filter(s => isNonEmpty(s.language)).map(s => s.language.trim()))]
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));

function applyFilters() {
  // The list stays hidden on the landing page until the user shows it
  // (or starts searching / filtering).
  if (!songsVisible) {
    qs('#song-list').hidden = true;
    return;
  }
  qs('#song-list').hidden = false;
  const q = searchQuery.trim().toLowerCase();
  const filtered = allSongs.filter(s => {
    const matchQ = !q || (s.title || '').toLowerCase().includes(q) || (s.artist || '').toLowerCase().includes(q);
    const matchL = !selectedLangs.size || (isNonEmpty(s.language) && selectedLangs.has(s.language.toLowerCase()));
    return matchQ && matchL;
  });
  renderSongList(filtered);
}

function setSongsVisible(visible) {
  songsVisible = visible;
  const btn = qs('#btn-show-songs');
  if (btn) {
    btn.setAttribute('aria-expanded', String(visible));
    btn.textContent = visible ? '📋 Hide songs' : '📋 Show all songs';
  }
  // The all-songs list, the Sunday Worship view and the Special Meetings view
  // are mutually exclusive: revealing the list closes both inline panels;
  // hiding the list leaves the panels closed until the user reopens them.
  if (visible) { hideSundayPanels(); hideSpecialPanels(); }
  applyFilters();
}

// ── Section tabs: Worship Songs / Worship Roster ──────────────────────────
function switchSection(name) {
  activeSection = (name === 'roster') ? 'roster' : 'songs';
  qs('#tab-songs').classList.toggle('is-active', activeSection === 'songs');
  qs('#tab-roster').classList.toggle('is-active', activeSection === 'roster');
  qs('#tab-songs').setAttribute('aria-selected', String(activeSection === 'songs'));
  qs('#tab-roster').setAttribute('aria-selected', String(activeSection === 'roster'));
  qs('#songs-section').hidden = activeSection !== 'songs';
  qs('#roster-section').hidden = activeSection !== 'roster';
  if (activeSection === 'roster') showRosterPanel('sunday');
}
qs('#tab-songs').addEventListener('click', () => switchSection('songs'));
qs('#tab-roster').addEventListener('click', () => switchSection('roster'));

// ── Render: chips ──────────────────────────────────────────────────────────
function renderChips() {
  const c = qs('#language-chips');
  c.innerHTML = deriveLanguages(allSongs).map(lang =>
    `<button class="chip${selectedLangs.has(lang.toLowerCase()) ? ' chip--active' : ''}" data-lang="${lang}">${lang}</button>`
  ).join('');
  qsa('.chip', c).forEach(chip => chip.addEventListener('click', () => {
    const l = chip.dataset.lang.toLowerCase();
    selectedLangs.has(l) ? selectedLangs.delete(l) : selectedLangs.add(l);
    if (!songsVisible) songsVisible = true; // selecting a filter reveals the list
    renderChips();
    setSongsVisible(songsVisible);
  }));
}

// ── Shared full song card (used by main list AND Sunday dialog) ─────────────
// opts.sundayAction: 'toggle' (★ Add/✓ On Sunday) | 'remove' (✕) | 'none'
function fullSongCardHtml(song, opts = {}) {
  const sundayMode = opts.sundayAction || 'toggle';
  const detailRows = [
    // Time signature and language shown at the top of the expanded section
    (isNonEmpty(song.timeSignature) || isNonEmpty(song.language)) ? `<div class="detail-row detail-row--meta">
      ${isNonEmpty(song.timeSignature) ? `<span class="detail-row__label">Time</span><span>${song.timeSignature}</span>` : ''}
      ${isNonEmpty(song.language) ? `<span class="detail-row__label" style="margin-left:.75rem;">Language</span><span>${song.language}</span>` : ''}
    </div>` : '',
    song.artist  && isNonEmpty(song.artist)  ? `<div class="detail-row"><span class="detail-row__label">Artist</span><span>${song.artist}</span></div>` : '',
    song.details && isNonEmpty(song.details) ? `<div class="detail-row"><span class="detail-row__label">Details</span><span>${song.details}</span></div>` : '',
    song.notes   && isNonEmpty(song.notes)   ? `<div class="detail-row"><span class="detail-row__label">Notes</span><span>${song.notes}</span></div>` : '',
    song.youtube && isNonEmpty(song.youtube) ? `<div class="detail-row"><span class="detail-row__label">Video</span><a href="${song.youtube}" target="_blank" rel="noopener">${song.youtube}</a></div>` : '',
    isNonEmpty(song.chart) ? `<div class="detail-row" style="flex-direction:column; align-items:stretch;">
      <div class="chart-collapse" data-chart-collapse="${song.id}">
        <div class="chart-toolbar" data-toolbar-for="${song.id}">
          <label class="transpose-ctl">Transpose to:
            <select class="transpose-select" data-song="${song.id}" data-origkey="${(song.key||'C').replace(/m$/,'')}">
              ${SHARP_SCALE.map(k => `<option value="${k}"${k===(song.key||'C').replace(/m$/,'')?' selected':''}>${k}</option>`).join('')}
            </select>
            <span class="transpose-semitones">0</span>
          </label>
        </div>
        <div class="chart-scroll"><div class="chord-chart" data-chart-for="${song.id}">${renderChordChart(song.chart)}</div></div>
      </div>
    </div>` : '',
    !isNonEmpty(song.chart) ? `<div class="detail-row"><span class="detail-row__label">Chords</span><span>No chords available</span></div>` : '',
  ].filter(Boolean).join('');

  let sundayBtn = '';
  // "+ Past Sunday" — append this song to one of the archived Sunday lists
  // (admin/editor only; hidden for public visitors and read-only users).
  const pastBtn = (sundayMode === 'toggle' && !opts.hideEdit && !opts.sundayCompact && canEdit())
    ? `<button class="btn btn--sm btn--outline btn--past-sunday" data-action="past-sunday" aria-label="Add ${song.title} to a past Sunday">🗓 + Past Sunday</button>`
    : '';
  // 🎁 Offering — same public visibility as the ★ Add to Sunday button
  const offeringBtn = (sundayMode === 'toggle' && !opts.sundayCompact)
    ? `<button class="btn btn--sm btn--offering${offeringSongId === song.id ? ' is-on' : ''}" data-action="offering" aria-label="Toggle Offering for ${song.title}">
        ${offeringSongId === song.id ? '✓ Offering' : '🎁 Offering'}
      </button>`
    : '';
  if (sundayMode === 'toggle' && !opts.sundayCompact) {
    const [nearestISO, ...laterISOs] = sundayWeekISOs();
    const onNearest = getSundayWeekSongs(nearestISO).songIds.includes(song.id);
    // "+" opens the week picker (later Sundays + Special); lit when the song is in any of them
    const inLater = laterISOs.some(iso => getSundayWeekSongs(iso).songIds.includes(song.id)) || specialIds.includes(song.id);
    sundayBtn = `<div class="song-card__sunday">
      <button class="btn btn--sm btn--sunday${onNearest ? ' is-on' : ''}" data-action="sunday" aria-label="Toggle Sunday for ${song.title}">
        ${onNearest ? '✓ Sunday' : '★ Sunday'}
      </button>
      <button type="button" class="btn btn--sm btn--week-plus${inLater ? ' is-on' : ''}" data-action="week-plus" aria-haspopup="true" aria-label="Add ${song.title} to a later Sunday or Special" title="Add to a later Sunday or Special">+</button>
      ${pastBtn}
      ${offeringBtn}
    </div>`;
  } else if (sundayMode === 'remove') {
    // ✕ remove is admin/editor only — public visitors get no remove button
    if (canEdit()) {
      sundayBtn = `<div class="song-card__sunday">
        <button class="btn btn--sm btn--icon-x" data-action="${opts.removeAction || 'sunday-remove'}" aria-label="Remove ${song.title} from Sunday" title="Remove from Sunday">✕</button>
      </div>`;
    }
  }

  const editDelete = (!opts.hideEdit) ? `<div class="song-card__actions">
    ${canEdit()   ? `<button class="btn btn--sm btn--outline" data-action="edit"   aria-label="Edit ${song.title}">Edit</button>` : ''}
    ${canDelete() ? `<button class="btn btn--sm btn--danger"  data-action="delete" aria-label="Delete ${song.title}">Delete</button>` : ''}
  </div>` : '';

  return `<article class="song-card" data-id="${song.id}">
    <div class="song-card__header">
      <span class="song-card__title">${song.title}</span>
      <div class="song-card__right">
        <div class="song-card__badges">
          ${renderKeyBadge(song.key)}
          ${opts.sundayCompact ? '' : (isNonEmpty(song.fTranspose) ? renderKeyBadge(song.fTranspose, 'female') : '')}
          ${opts.sundayCompact ? '' : (isNonEmpty(song.youtube)  ? `<a class="yt-link" href="${song.youtube}" target="_blank" rel="noopener" aria-label="Watch on YouTube">&#9654;</a>` : '')}
        </div>
        ${sundayBtn}
        ${editDelete}
      </div>
    </div>
    ${detailRows ? `<div class="song-card__detail">${detailRows}</div>` : ''}
  </article>`;
}

// Wire up click/expand/transpose events for all cards within a container
function wireCardEvents(container) {
  qsa('.song-card', container).forEach(card => {
    qs('.song-card__header', card).addEventListener('click', () => {
      qs('.song-card__detail', card)?.classList.toggle('is-open');
    });
    qs('[data-action="edit"]',          card)?.addEventListener('click', e => { e.stopPropagation(); openEditForm(card.dataset.id); });
    qs('[data-action="delete"]',        card)?.addEventListener('click', e => { e.stopPropagation(); confirmDelete(card.dataset.id); });
    qs('[data-action="sunday"]',        card)?.addEventListener('click', e => { e.stopPropagation(); toggleSunday(card.dataset.id); });
    qs('[data-action="sunday-remove"]', card)?.addEventListener('click', e => { e.stopPropagation(); toggleSunday(card.dataset.id, selectedSundayISO()); });
    qs('[data-action="offering"]',        card)?.addEventListener('click', e => { e.stopPropagation(); toggleOffering(card.dataset.id); });
    qs('[data-action="offering-remove"]', card)?.addEventListener('click', e => { e.stopPropagation(); toggleOffering(card.dataset.id, selectedSundayISO()); });
    qs('[data-action="past-sunday"]',   card)?.addEventListener('click', e => { e.stopPropagation(); togglePastSundayPicker(card); });
    qs('[data-action="week-plus"]',      card)?.addEventListener('click', e => { e.stopPropagation(); toggleWeekPicker(card, e.currentTarget); });
    qs('[data-action="special-remove"]',  card)?.addEventListener('click', e => { e.stopPropagation(); toggleSpecial(card.dataset.id); });
    qs('[data-action="special-offering-remove"]', card)?.addEventListener('click', e => { e.stopPropagation(); toggleSpecial(card.dataset.id); });
    // Transpose dropdown
    const sel = qs('.transpose-select', card);
    if (sel) {
      sel.addEventListener('click', e => e.stopPropagation());
      sel.addEventListener('change', e => {
        e.stopPropagation();
        const song = allSongs.find(s => s.id === card.dataset.id);
        if (!song) return;
        const origKey = sel.dataset.origkey || 'C';
        const target  = sel.value;
        const rawSemis = ((noteToIndex(target) - noteToIndex(origKey)) % 12 + 12) % 12;
        // Convert to shortest path: e.g. +9 becomes −3
        const semis = rawSemis > 6 ? rawSemis - 12 : rawSemis;
        const useFlats = FLAT_KEYS.has(target) || target.includes('b');
        const chartEl = qs(`[data-chart-for="${card.dataset.id}"]`, card);
        if (chartEl) chartEl.innerHTML = renderChordChart(song.chart, rawSemis, useFlats);
        // Update the ±N indicator
        const badge = qs('.transpose-semitones', card);
        if (badge) {
          badge.textContent = semis === 0 ? '0' : (semis > 0 ? `+${semis}` : `${semis}`);
          badge.className = 'transpose-semitones' + (semis === 0 ? '' : semis > 0 ? ' is-up' : ' is-down');
        }
      });
    }
  });
}

// ── Render: song list ──────────────────────────────────────────────────────
function renderSongList(songs) {
  const list = qs('#song-list');
  if (!songs.length) {
    list.innerHTML = `<p class="empty-state">${allSongs.length ? 'No songs match your search.' : 'No songs yet. Add the first one!'}</p>`;
    return;
  }
  list.innerHTML = songs.map(song => fullSongCardHtml(song, { sundayAction: 'toggle' })).join('');
  wireCardEvents(list);
}

// ── Upcoming Sunday Worship ──────────────────────────────────────────────────
// config/sunday → { songIds: [...], weekDate: 'yyyy-mm-dd' }  (live-synced)
// config/sundayHistory → { archives: [{ date, songIds }] }
db.collection('config').doc('sunday').onSnapshot(
  snap => {
    const data = snap.exists ? snap.data() : {};
    sundayIds  = Array.isArray(data.songIds) ? data.songIds : [];
    sundayWeek = data.weekDate || '';
    offeringSongId = isNonEmpty(data.offeringSongId) ? data.offeringSongId : null;
    maybeArchivePastWeek();   // auto-roll the week if it's in the past
    renderSunday();
    applyFilters();
  },
  err => console.error('sunday listener error:', err)
);

// config/sundayFuture → { weeks: [{ date, songIds, offeringSongId }] } — songs for the
// weeks AFTER the nearest one (config/sunday always holds the nearest week)
db.collection('config').doc('sundayFuture').onSnapshot(
  snap => {
    const d = snap.exists ? snap.data() : {};
    sundayFuture = Array.isArray(d.weeks) ? d.weeks : [];
    renderSunday();
    applyFilters();
  },
  err => console.error('sunday future listener error:', err)
);

db.collection('config').doc('sundayHistory').onSnapshot(
  snap => { sundayHistory = (snap.exists && Array.isArray(snap.data().archives)) ? snap.data().archives : []; },
  err  => console.error('sunday history listener error:', err)
);

// config/specialMeeting → { songIds: [...], offeringSongId, meetingDate: 'yyyy-mm-dd' | null }
db.collection('config').doc('specialMeeting').onSnapshot(
  snap => {
    const data = snap.exists ? snap.data() : {};
    specialIds            = Array.isArray(data.songIds) ? data.songIds : [];
    specialOfferingSongId = isNonEmpty(data.offeringSongId) ? data.offeringSongId : null;
    specialMeetingDate    = isNonEmpty(data.meetingDate) ? data.meetingDate : '';
    renderSpecial();
    applyFilters();
  },
  err => console.error('special meeting listener error:', err)
);

db.collection('config').doc('specialMeetingHistory').onSnapshot(
  snap => { specialHistory = (snap.exists && Array.isArray(snap.data().archives)) ? snap.data().archives : []; },
  err  => console.error('special meeting history listener error:', err)
);

// If the stored week date is before this week's upcoming Sunday, archive it
// and reset the current list for the new upcoming Sunday.
let archiveInFlight = false;
async function maybeArchivePastWeek() {
  const todayUpcoming = toISODate(upcomingSundayDate());
  // No week set yet → set it to the upcoming Sunday (no archive)
  if (!sundayWeek) {
    try { await ensureAnonAuthForSunday(); await db.collection('config').doc('sunday').set({ weekDate: todayUpcoming }, { merge: true }); } catch (e) { /* non-critical */ }
    return;
  }
  if (sundayWeek >= todayUpcoming) return;   // still current/future — nothing to do
  if (archiveInFlight) return;
  archiveInFlight = true;
  try {
    await ensureAnonAuthForSunday();
    await rollSundayWeek(sundayWeek, todayUpcoming);
  } catch (ex) {
    console.error('archive error:', ex);
  } finally {
    archiveInFlight = false;
  }
}

// Roll the nearest week forward in ONE batch: archive the old week (when it
// had songs), promote the later-week entry dated `newWeek` into config/sunday
// (or empty), file expired later-week entries under their own dates, and keep
// the remaining later weeks. Nothing is lost or duplicated.
async function rollSundayWeek(archiveDate, newWeek) {
  const idsOf = w => [...new Set([...(w.songIds || []), ...(w.offeringSongId ? [w.offeringSongId] : [])])];
  const ids = idsOf({ songIds: sundayIds, offeringSongId });
  const futureRef = db.collection('config').doc('sundayFuture');
  await db.runTransaction(async tx => {
    // Read the later weeks fresh so a concurrent later-week edit is not overwritten
    // Re-read the main doc so a concurrent roller with stale state cannot overwrite the promoted week
    const mainSnap = await tx.get(db.collection('config').doc('sunday'));
    if (mainSnap.exists && (mainSnap.data().weekDate || '') >= newWeek) return;
    const fsnap = await tx.get(futureRef);
    const weeks = (fsnap.exists && Array.isArray(fsnap.data().weeks)) ? fsnap.data().weeks : [];
    const { promoted, remaining, expired } = rollWeeks(weeks, newWeek);
    let archives = sundayHistory;
    let archivesChanged = false;
    if (archiveDate && ids.length) { archives = mergeSongArchive(archives, archiveDate, ids); archivesChanged = true; }
    expired.filter(w => !songWeekIsEmpty(w)).forEach(w => {
      archives = mergeSongArchive(archives, w.date, idsOf(w));
      archivesChanged = true;
    });
    if (archivesChanged) tx.set(db.collection('config').doc('sundayHistory'), { archives }, { merge: true });
    tx.set(db.collection('config').doc('sunday'), {
      songIds: promoted ? (promoted.songIds || []) : [],
      offeringSongId: promoted && promoted.offeringSongId ? promoted.offeringSongId : null,
      weekDate: newWeek,
    }, { merge: true });
    if (remaining.length !== weeks.length) tx.set(futureRef, { weeks: remaining }, { merge: true });
  });
}
// Cooldown guard shared by the Sunday and Offering toggles: a song cannot be
// added to the upcoming Sunday if it was sung recently — 5 months for
// Malayalam, 6 weeks for English and for songs with no language set.
// Returns the blocking history entry context, or null when the song is allowed.
function cooldownBlockFor(id) {
  const song = allSongs.find(s => s.id === id);
  const lang = (song && isNonEmpty(song.language)) ? song.language.trim().toLowerCase() : '';
  const isMalayalam = lang === 'malayalam';
  const cutoff = new Date();
  if (isMalayalam) {
    cutoff.setMonth(cutoff.getMonth() - 5);
  } else {
    cutoff.setDate(cutoff.getDate() - 42); // 6 weeks
  }
  const recent = sundayHistory
    .filter(entry => (Array.isArray(entry.songIds) ? entry.songIds : []).includes(id)
      && new Date(entry.date) >= cutoff)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0]; // most recent first
  return recent ? { song, entry: recent, isMalayalam } : null;
}

function cooldownToast(block) {
  const limit = block.isMalayalam ? '5 months' : '6 weeks';
  showToast('⛔ "' + (block.song ? block.song.title : 'This song') + '" was sung on ' + formatDMYLong(block.entry.date) + ' — cannot add within ' + limit + '.');
}

// Toggle this song as the ONE Offering Song for the upcoming Sunday. Public
// visitors can toggle it, exactly like the ★ Add to Sunday button.
async function toggleOffering(id, iso = sundayWeekISOs()[0]) {
  const currentOffering = getSundayWeekSongs(iso).offeringSongId;
  if (currentOffering === id) {
    try {
      await ensureAnonAuthForSunday();
      await setSundayWeekSongs(iso, { offeringSongId: null });
      showToast('Offering song removed.');
    } catch (ex) {
      console.error(ex);
      showToast('Could not update the Offering Song: ' + (ex.message || ex));
    }
    return;
  }
  if (currentOffering) {
    const current = allSongs.find(s => s.id === currentOffering);
    showToast('⛔ "' + (current ? current.title : 'Another song') + '" is already set as the Offering Song. Remove it first.');
    return;
  }
  const block = cooldownBlockFor(id);
  if (block) { cooldownToast(block); return; }
  try {
    await ensureAnonAuthForSunday();
    await setSundayWeekSongs(iso, { offeringSongId: id });
    showToast('Set as the Offering Song.');
  } catch (ex) {
    console.error(ex);
    showToast('Could not update the Offering Song: ' + (ex.message || ex));
  }
}

// ── Three upcoming Sundays: week accessors ──────────────────────────────────
// config/sunday + roster/sunday hold the NEAREST week; later weeks live in the
// sundayFuture docs. Tabs anchor on max(upcoming Sunday, stored weekDate).
const sundayWeekISOs     = () => upcomingSundayISOs(sundayWeek);
const rosterWeekISOs     = () => upcomingSundayISOs(rosterSunday.weekDate);
const selectedSundayISO  = () => resolveWeek(sundayWeekISOs(), selectedWeekISO);
const selectedRosterISO  = () => resolveWeek(rosterWeekISOs(), selectedWeekISO);

function getSundayWeekSongs(iso) {
  if (iso === sundayWeek) return { songIds: sundayIds, offeringSongId };
  const w = weekEntry(sundayFuture, iso);
  return { songIds: (w && w.songIds) || [], offeringSongId: (w && w.offeringSongId) || null };
}
function getRosterWeekAssignments(iso) {
  if (iso === rosterSunday.weekDate) return rosterSunday.assignments;
  const w = weekEntry(rosterSundayFuture, iso);
  return (w && w.assignments) || [];
}

// Write songs/offering for one week: the stored nearest week goes to
// config/sunday, any other week to config/sundayFuture (transaction, so two
// people editing different later weeks do not overwrite each other).
async function setSundayWeekSongs(iso, patch) {
  await ensureAnonAuthForSunday();
  if (iso === sundayWeek || (!sundayWeek && iso === sundayWeekISOs()[0])) {
    await db.collection('config').doc('sunday').set({ ...patch, weekDate: iso }, { merge: true });
    return;
  }
  const ref = db.collection('config').doc('sundayFuture');
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const weeks = (snap.exists && Array.isArray(snap.data().weeks)) ? snap.data().weeks : [];
    tx.set(ref, { weeks: upsertWeek(weeks, iso, patch).filter(w => !songWeekIsEmpty(w)) }, { merge: true });
  });
}
async function setRosterWeekAssignments(iso, assignments) {
  await ensureAnonAuthForSunday();
  if (iso === rosterSunday.weekDate || (!rosterSunday.weekDate && iso === rosterWeekISOs()[0])) {
    await db.collection('roster').doc('sunday').set({ assignments, weekDate: iso }, { merge: true });
    return;
  }
  const ref = db.collection('roster').doc('sundayFuture');
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const weeks = (snap.exists && Array.isArray(snap.data().weeks)) ? snap.data().weeks : [];
    tx.set(ref, { weeks: upsertWeek(weeks, iso, { assignments }).filter(w => !rosterWeekIsEmpty(w)) }, { merge: true });
  });
}

async function toggleSunday(id, iso = sundayWeekISOs()[0]) {
  const current = getSundayWeekSongs(iso).songIds;
  const removing = current.includes(id);

  if (!removing) {
    const block = cooldownBlockFor(id);
    if (block) { cooldownToast(block); return; }
  }

  const next = removing ? current.filter(x => x !== id) : [...current, id];
  const nearest = iso === sundayWeekISOs()[0];
  const label = nearest ? 'Sunday' : formatDMY(iso);
  try {
    await setSundayWeekSongs(iso, { songIds: next });
    showToast(removing ? `Removed from ${label}.` : `Added to ${label}.`);
  } catch (ex) {
    console.error(ex);
    showToast('Could not update Sunday list: ' + (ex.message || ex));
  }
}

// Anyone (even logged out) can modify the Sunday list, so make sure there is
// at least an anonymous Firebase session when they try.
async function ensureAnonAuthForSunday() {
  if (!auth.currentUser) await auth.signInAnonymously();
}

// ── Add a song to a previous Sunday archive (from a song card) ─────────────
// Shows an inline date picker under the card header listing the archived
// Sundays (newest first); picking one appends the song to that archive.
function togglePastSundayPicker(card) {
  if (!canEdit()) { showToast('You do not have permission to do this.'); return; }
  const existing = qs('.past-sunday-picker', card);
  if (existing) { existing.remove(); return; }
  // Archived Sundays plus the last 4 Sundays, so songs can also be added to a
  // past Sunday that has no archive entry yet.
  const weeks = [...new Set([
    ...sundayHistory.map(a => a.date),
    ...recentSundayISOs(),
  ])].sort((a, b) => (a < b ? 1 : -1)); // newest first
  if (!weeks.length) { showToast('No previous Sundays yet.'); return; }
  const wrap = document.createElement('div');
  wrap.className = 'past-sunday-picker';
  wrap.innerHTML = `<select class="field__input past-sunday-select" aria-label="Choose a past Sunday">
    <option value="">— choose a Sunday —</option>
    ${weeks.map(w => `<option value="${w}">${formatDMYLong(w)}</option>`).join('')}
  </select>`;
  qs('.song-card__header', card).appendChild(wrap);
  wrap.addEventListener('click', e => e.stopPropagation());
  const sel = qs('select', wrap);
  sel.addEventListener('click', e => e.stopPropagation());
  sel.addEventListener('change', e => {
    e.stopPropagation();
    const date = sel.value;
    wrap.remove();
    if (date) addSongToPastSunday(card.dataset.id, date);
  });
  sel.focus();
}

// ── "+" week picker on a song card ──────────────────────────────────────────
// Lists the two later Sundays plus Special; picking one toggles the song there
// (✓ marks the lists the song is already on). Same placement as the past-Sunday picker.
function toggleWeekPicker(card, anchorBtn) {
  // Independent floating dropdown (appended to <body>, positioned under the "+"
  // button) so it never changes the song row layout.
  const openForThisButton = anchorBtn.dataset.pickerOpen === '1';   // read BEFORE closing
  qsa('.week-picker').forEach(p => p._close ? p._close() : p.remove());
  if (openForThisButton) return;                                     // second click on "+" just closes
  const songId = card.dataset.id;
  const mark = on => (on ? '✓ ' : '');
  const wrap = document.createElement('div');
  wrap.className = 'week-picker';
  wrap.setAttribute('role', 'menu');
  wrap.innerHTML = sundayWeekISOs().slice(1).map(iso =>
    `<button type="button" role="menuitem" class="week-picker__item" data-week="${iso}">${mark(getSundayWeekSongs(iso).songIds.includes(songId))}${formatDMY(iso)}</button>`
  ).join('') +
    `<button type="button" role="menuitem" class="week-picker__item" data-week="special">${mark(specialIds.includes(songId))}Special</button>`;
  document.body.appendChild(wrap);
  anchorBtn.dataset.pickerOpen = '1';

  // Place under the button, keeping the menu inside the viewport
  const r = anchorBtn.getBoundingClientRect();
  const w = wrap.offsetWidth, h = wrap.offsetHeight;
  let left = r.left;
  if (left + w > window.innerWidth - 8) left = Math.max(8, window.innerWidth - w - 8);
  let top = r.bottom + 4;
  if (top + h > window.innerHeight - 8 && r.top - h - 4 > 8) top = r.top - h - 4;  // flip above if no room
  wrap.style.left = left + 'px';
  wrap.style.top  = top + 'px';

  const close = () => {
    wrap.remove();
    anchorBtn.dataset.pickerOpen = '';
    document.removeEventListener('mousedown', onDocDown);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('scroll', close, true);
    window.removeEventListener('resize', close);
  };
  wrap._close = close;
  const onDocDown = e => { if (!wrap.contains(e.target) && !anchorBtn.contains(e.target)) close(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  wrap.addEventListener('click', e => e.stopPropagation());
  qsa('.week-picker__item', wrap).forEach(btn => btn.addEventListener('click', () => {
    const week = btn.dataset.week;
    close();
    if (week === 'special') toggleSpecial(songId);
    else toggleSunday(songId, week);
  }));
  document.addEventListener('mousedown', onDocDown);
  document.addEventListener('keydown', onKey);
  window.addEventListener('scroll', close, true);
  window.addEventListener('resize', close);
}

async function addSongToPastSunday(songId, date) {
  if (!canEdit()) { showToast('You do not have permission to do this.'); return; }
  const label = formatDMYLong(date);
  const week = sundayHistory.find(a => a.date === date);
  const ids   = week && Array.isArray(week.songIds) ? week.songIds : [];
  if (ids.includes(songId)) { showToast(`Already in ${label}`); return; }
  try {
    await ensureAnonAuthForSunday();
    const archives = mergeSongArchive(sundayHistory, date, [songId]);
    await db.collection('config').doc('sundayHistory').set({ archives }, { merge: true });
    showToast(`Added to ${label}`);
  } catch (ex) {
    console.error(ex);
    showToast('Could not add to past Sunday: ' + (ex.message || ex));
  }
}

function sundayCardHtml(song, opts = {}) {
  // Compact collapsed row (title + key badge + admin/editor ✕ remove); the
  // full expandable detail (chords/lyrics, details/notes, transpose) opens on click.
  return fullSongCardHtml(song, { sundayAction: 'remove', hideEdit: true, sundayCompact: true, removeAction: opts.removeAction });
}

function weekTabsHtml(isos, selected) {
  return isos.map(iso => `<button type="button" class="week-tab${iso === selected ? ' is-active' : ''}" role="tab" aria-selected="${iso === selected}" data-week="${iso}">${formatDMY(iso)}</button>`).join('');
}

function renderSunday() {
  const clearBtn = qs('#btn-sunday-clear');
  const mlWrap   = qs('#sunday-list-malayalam');
  const enWrap   = qs('#sunday-list-english');
  const offWrap  = qs('#sunday-list-offering');
  if (!clearBtn || !mlWrap || !enWrap) return;

  // Date tabs: nearest upcoming Sunday + the next two
  const isos = sundayWeekISOs();
  const sel = selectedSundayISO();
  const isNearest = sel === isos[0];
  const tabsEl = qs('#sunday-week-tabs');
  if (tabsEl) tabsEl.innerHTML = weekTabsHtml(isos, sel);

  // Show the selected Sunday's date
  const dateEl = qs('#sunday-date');
  if (dateEl) dateEl.textContent = '📅 ' + formatDMY(sel);

  // Resolve IDs → song objects, preserving chosen order
  const week = getSundayWeekSongs(sel);
  const songs = week.songIds.map(id => allSongs.find(s => s.id === id)).filter(Boolean);
  // The single Offering Song (null when unset, or when the stored id points at
  // a song that no longer exists)
  const offeringSong = week.offeringSongId ? allSongs.find(s => s.id === week.offeringSongId) : null;

  clearBtn.hidden = !isAdmin() || (!songs.length && !offeringSong);
  // Move / Move to… apply to the nearest week only
  const moveBtn = qs('#btn-sunday-move');
  if (moveBtn) moveBtn.hidden = !isAdmin() || !isNearest || (!songs.length && !offeringSong);
  const moveToBtn = qs('#btn-sunday-move-to');
  if (moveToBtn) moveToBtn.hidden = !isAdmin() || !isNearest || (!songs.length && !offeringSong);

  const isMalayalam = s => (s.language || '').trim().toLowerCase() === 'malayalam';
  const ml = songs.filter(isMalayalam);
  const en = songs.filter(s => !isMalayalam(s)); // English + anything else

  mlWrap.innerHTML = ml.length
    ? ml.map(sundayCardHtml).join('')
    : '<p class="sunday-empty">No Malayalam songs added yet.</p>';
  enWrap.innerHTML = en.length
    ? en.map(sundayCardHtml).join('')
    : '<p class="sunday-empty">No English songs added yet.</p>';
  if (offWrap) {
    offWrap.innerHTML = offeringSong
      ? sundayCardHtml(offeringSong, { removeAction: 'offering-remove' })
      : '<p class="sunday-empty">No offering song added yet.</p>';
  }

  wireCardEvents(mlWrap);
  wireCardEvents(enWrap);
  if (offWrap) wireCardEvents(offWrap);

  // Compact read-only roster summary (populated on every render/open)
  const rosterSummary = qs('#sunday-roster-summary');
  if (rosterSummary) {
    rosterSummary.innerHTML = `<div class="sunday-roster-summary__heading">🗓 Sunday Worship Roster</div>` +
      (rosterRoles.length || getRosterWeekAssignments(sel).length
        ? (rosterSummaryCompactHtml(rosterEntriesFromRoles(rosterRoles, getRosterWeekAssignments(sel))) ||
           '<span class="sunday-roster-summary__person--none">No roster assignments yet.</span>')
        : '<span class="sunday-roster-summary__person--none">No roster roles defined yet.</span>');
  }
}

// Show / hide the inline Sunday Worship panels (no modal)
// The Sunday Worship view and the all-songs list are mutually exclusive:
// opening a Sunday panel hides the song list (default landing state), and
// revealing the song list closes the Sunday panels.
function showSundayPanel() {
  hideSpecialPanels();
  qs('#prev-sunday-panel').hidden = true;
  qs('#sunday-panel').hidden = false;
  const btn = qs('#btn-sunday-open');
  btn.classList.add('is-active');
  btn.textContent = '✝ Sunday Worship ✕';
  setSongsVisible(false);   // back to the landing state: Sunday view only
  renderSunday();
}
function hideSundayPanels() {
  qs('#sunday-panel').hidden = true;
  qs('#prev-sunday-panel').hidden = true;
  const btn = qs('#btn-sunday-open');
  btn.classList.remove('is-active');
  btn.textContent = '✝ Sunday Worship';
}
function showPrevSundayPanel() {
  qs('#sunday-panel').hidden = true;
  qs('#prev-sunday-panel').hidden = false;
  setSongsVisible(false);   // Sunday view only — hide the all-songs list
  renderPrevSundays();
}

// Toggle button: click shows the panel, clicking again hides it
qs('#btn-sunday-open').addEventListener('click', () => {
  qs('#sunday-panel').hidden ? showSundayPanel() : hideSundayPanels();
});
qs('#btn-sunday-close').addEventListener('click', hideSundayPanels);

// Default landing view: the Upcoming Sunday Worship panel is open with the
// Sunday button active, and the all-songs list stays hidden until the user
// explicitly shows it (or starts searching / filtering).
showSundayPanel();

// Date tabs: switch the selected Sunday (shared by the songs panel and the roster tab)
qs('#sunday-week-tabs').addEventListener('click', e => {
  const btn = e.target.closest('[data-week]');
  if (!btn) return;
  selectedWeekISO = btn.dataset.week;
  renderSunday();
  renderRosterSunday();
});

// Previous Sundays
qs('#btn-sunday-prev').addEventListener('click', showPrevSundayPanel);
qs('#btn-prev-sunday-close').addEventListener('click', hideSundayPanels);
qs('#btn-back-to-current').addEventListener('click', showSundayPanel);

function renderPrevSundays() {
  const wrap = qs('#prev-sunday-list');
  if (!sundayHistory.length) {
    wrap.innerHTML = '<p class="sunday-empty">No previous Sunday worship lists yet.</p>';
    return;
  }
  const isMalayalam = s => (s.language || '').trim().toLowerCase() === 'malayalam';
  wrap.innerHTML = sundayHistory
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : -1))   // newest first
    .map(week => {
      const songs = (week.songIds || []).map(id => allSongs.find(s => s.id === id)).filter(Boolean);
      const ml = songs.filter(isMalayalam);
      const en = songs.filter(s => !isMalayalam(s));
      const groupHtml = (label, list) => list.length
        ? `<div class="prev-week__group"><h4>🕊 ${label}</h4>${list.map(s =>
            `<div class="prev-week__song">${renderKeyBadge(s.key)} <span>${s.title}</span></div>`).join('')}</div>`
        : '';
      const removeBtn = isAdmin()
        ? `<button type="button" class="btn btn--sm btn--danger" data-remove-prev-sunday="${week.date}">🗑 Remove</button>`
        : '';
      return `<div class="prev-week">
        <div class="prev-week__date"><span>📅 ${formatDMY(week.date)}</span>${removeBtn}</div>
        ${songs.length ? (groupHtml('Malayalam', ml) + groupHtml('English', en)) : '<p class="sunday-empty">No songs recorded.</p>'}
      </div>`;
    }).join('');

  qsa('[data-remove-prev-sunday]', wrap).forEach(btn => {
    btn.addEventListener('click', () => removePrevSundayArchive(btn.dataset.removePrevSunday));
  });
}

// Remove one archived week from config/sundayHistory (admin only)
async function removePrevSundayArchive(date) {
  if (!isAdmin()) { showToast('Only admins can remove previous Sundays.'); return; }
  if (!(await showConfirm(`Remove the ${formatDMYLong(date)} worship songs from Previous Sundays?`, 'Remove', true))) return;
  try {
    await ensureAnonAuthForSunday();
    const archives = sundayHistory.filter(a => a.date !== date);
    await db.collection('config').doc('sundayHistory').set({ archives }, { merge: true });
    showToast(`Sunday songs for ${formatDMYLong(date)} removed.`);
    renderPrevSundays();
  } catch (ex) {
    console.error(ex);
    showToast('Could not remove: ' + (ex.message || ex));
  }
}

qs('#btn-sunday-clear').addEventListener('click', async () => {
  if (!isAdmin()) { showToast('Only admins can clear the Sunday list.'); return; }
  const sel = selectedSundayISO();
  if (!(await showConfirm(`Clear ALL songs, including the Offering Song, from the ${formatDMY(sel)} Sunday Worship list?`, 'Clear all', true))) return;
  try {
    await setSundayWeekSongs(sel, { songIds: [], offeringSongId: null });
    showToast('Sunday list cleared.');
  } catch (ex) {
    console.error(ex);
    showToast('Could not clear: ' + (ex.message || ex));
  }
});

// Shared archive merge helpers: when an archive already exists for a date,
// merge into it (songs deduplicated, roster assignments deduplicated by role)
// instead of overwriting whatever was already filed under that Sunday.
function mergeSongArchive(history, date, songIds) {
  const existing = (history || []).find(a => a.date === date);
  const ids = [...new Set([...(existing && Array.isArray(existing.songIds) ? existing.songIds : []), ...songIds])];
  return [{ date, songIds: ids }, ...(history || []).filter(a => a.date !== date)]
    .sort((a, b) => (a.date < b.date ? 1 : -1)) // newest first
    .slice(0, 52);
}
function mergeRosterArchive(history, date, assignments) {
  const existing = (history || []).find(a => a.date === date);
  const prev = (existing && Array.isArray(existing.assignments)) ? existing.assignments : [];
  const byRole = new Map(prev.map(a => [a.roleId, a]));
  (assignments || []).forEach(a => byRole.set(a.roleId, a)); // current week wins
  return [{ date, assignments: [...byRole.values()] }, ...(history || []).filter(a => a.date !== date)]
    .sort((a, b) => (a.date < b.date ? 1 : -1)) // newest first
    .slice(0, 52);
}

// Archive the current Upcoming Sunday songs under `date` (a past Sunday),
// empty the upcoming list and roll the week FORWARD to a new upcoming Sunday.
async function archiveSongsToDate(date) {
  await ensureAnonAuthForSunday();
  // Archive regular songs + the offering song under `date`, then promote the next week
  await rollSundayWeek(date, nextWeekDateAfter(date, sundayWeek));
}

// Inline "Move to…" picker: quick buttons for the last 4 Sundays plus a free
// date input. `onPick` receives the chosen Sunday's ISO date.
function toggleMovePicker(anchorBtn, onPick) {
  const existing = qs('.move-picker');
  if (existing) { existing.remove(); return; }
  const wrap = document.createElement('div');
  wrap.className = 'move-picker';
  wrap.innerHTML = `
    <div class="move-picker__quick">
      ${recentSundayISOs().map(iso => `<button type="button" class="btn btn--sm btn--outline" data-move-date="${iso}">🗓 ${formatDMYLong(iso)}</button>`).join('')}
      <button type="button" class="btn btn--sm btn--outline move-picker__custom">📅 Pick date…</button>
    </div>
    <input type="date" class="field__input move-picker__date" aria-label="Pick a past Sunday to move to" hidden />`;
  anchorBtn.parentElement.appendChild(wrap);
  const dateInput = qs('.move-picker__date', wrap);
  qsa('[data-move-date]', wrap).forEach(btn => btn.addEventListener('click', () => {
    wrap.remove();
    onPick(btn.dataset.moveDate);
  }));
  qs('.move-picker__custom', wrap).addEventListener('click', () => {
    dateInput.hidden = false;
    dateInput.focus();
  });
  dateInput.addEventListener('change', () => {
    const iso = sundayOfISO(dateInput.value);
    wrap.remove();
    if (iso) onPick(iso);
  });
  // Close the picker when clicking anywhere outside it (or its toggle button)
  const onDocDown = e => {
    if (wrap.contains(e.target) || anchorBtn.contains(e.target)) return;
    wrap.remove();
    document.removeEventListener('mousedown', onDocDown);
  };
  document.addEventListener('mousedown', onDocDown);
}

// Move the current Upcoming Sunday songs into Previous Sundays (archive),
// then empty the upcoming list. The ✓ On Sunday tags clear automatically
// because the song IDs are removed from config/sunday (live-synced).
qs('#btn-sunday-move').addEventListener('click', async () => {
  if (!isAdmin()) { showToast('Only admins can do this.'); return; }
  if (selectedSundayISO() !== sundayWeekISOs()[0]) return;
  if (!sundayIds.length && !offeringSongId) { showToast('No songs to move.'); return; }
  if (!(await showConfirm('Move all songs from Upcoming Sunday Worship into Previous Sundays?', 'Move', false))) return;
  try {
    // File the worship under the Sunday it belongs to: the stored week when that
    // week has already begun (not a future Sunday), otherwise this week's Sunday
    // (the most recent one — today if today is Sunday).
    const thisSunday = currentWeekSundayISO();
    const archiveDate = (sundayWeek && sundayWeek <= thisSunday) ? sundayWeek : thisSunday;
    await archiveSongsToDate(archiveDate);
    showToast('Moved to Previous Sundays. Upcoming list is now empty.');
    // Jump the user to the Previous Sundays view so they can see the moved list
    showPrevSundayPanel();
  } catch (ex) {
    console.error(ex);
    showToast('Could not move: ' + (ex.message || ex));
  }
});

// "Move to…" — archive the current Sunday songs under a SPECIFIC past Sunday
qs('#btn-sunday-move-to').addEventListener('click', () => {
  if (!isAdmin()) { showToast('Only admins can do this.'); return; }
  if (selectedSundayISO() !== sundayWeekISOs()[0]) return;
  if (!sundayIds.length && !offeringSongId) { showToast('No songs to move.'); return; }
  toggleMovePicker(qs('#btn-sunday-move-to'), async date => {
    if (!(await showConfirm(`Move all songs into the ${formatDMYLong(date)} archive?`, 'Move', false))) return;
    try {
      await archiveSongsToDate(date);
      showToast(`Moved to ${formatDMYLong(date)}. Upcoming list is now empty.`);
      showPrevSundayPanel();
    } catch (ex) {
      console.error(ex);
      showToast('Could not move: ' + (ex.message || ex));
    }
  });
});

// ── Special Meetings Worship ────────────────────────────────────────────────
// config/specialMeeting → { songIds, offeringSongId, meetingDate } (live-synced)
// config/specialMeetingHistory → { archives: [{ date, songIds, offeringSongId }] }
// Unlike Sunday Worship the meeting date is set manually (Prepare Roster); it
// is never recalculated from the calendar.

// Toggle this song on the Special Meetings list. Public visitors can toggle
// it, exactly like the ★ Add to Sunday button; the same cooldown rules apply.
async function toggleSpecial(id) {
  const removingSong    = specialIds.includes(id);
  const removingOffering = specialOfferingSongId === id;

  if (!removingSong && !removingOffering) {
    const block = cooldownBlockFor(id);
    if (block) { cooldownToast(block); return; }
  }

  try {
    await ensureAnonAuthForSunday();
    if (removingSong) {
      await db.collection('config').doc('specialMeeting').set({ songIds: specialIds.filter(x => x !== id) }, { merge: true });
      showToast('Removed from Special Meetings.');
    } else if (removingOffering) {
      await db.collection('config').doc('specialMeeting').set({ offeringSongId: null }, { merge: true });
      showToast('Special offering song removed.');
    } else {
      await db.collection('config').doc('specialMeeting').set({ songIds: [...specialIds, id], meetingDate: specialMeetingDate || null }, { merge: true });
      showToast('Added to Special Meetings.');
    }
  } catch (ex) {
    console.error(ex);
    showToast('Could not update the Special Meetings list: ' + (ex.message || ex));
  }
}

function renderSpecial() {
  const mlWrap  = qs('#special-list-malayalam');
  const enWrap  = qs('#special-list-english');
  const offWrap = qs('#special-list-offering');
  if (!mlWrap || !enWrap) return;

  // Show the manually-set meeting date (or the "no date" hint)
  const dateEl = qs('#special-date');
  if (dateEl) {
    dateEl.textContent = specialMeetingDate ? '📅 ' + formatDMY(specialMeetingDate) : '📅 No date set';
  }
  // Heading: the custom text set in Prepare Roster, else the default title
  const titleEl = qs('#special-panel-title');
  if (titleEl) titleEl.textContent = rosterSpecial.title ? '⛪ ' + rosterSpecial.title : '⛪ Special Meetings Worship';

  const songs = specialIds.map(id => allSongs.find(s => s.id === id)).filter(Boolean);
  const offeringSong = specialOfferingSongId ? allSongs.find(s => s.id === specialOfferingSongId) : null;

  const moveBtn = qs('#btn-special-move');
  if (moveBtn) moveBtn.hidden = !isAdmin() || (!songs.length && !offeringSong);

  const isMalayalam = s => (s.language || '').trim().toLowerCase() === 'malayalam';
  const ml = songs.filter(isMalayalam);
  const en = songs.filter(s => !isMalayalam(s));

  mlWrap.innerHTML = ml.length
    ? ml.map(s => sundayCardHtml(s, { removeAction: 'special-remove' })).join('')
    : '<p class="sunday-empty">No Malayalam songs added yet.</p>';
  enWrap.innerHTML = en.length
    ? en.map(s => sundayCardHtml(s, { removeAction: 'special-remove' })).join('')
    : '<p class="sunday-empty">No English songs added yet.</p>';
  if (offWrap) {
    offWrap.innerHTML = offeringSong
      ? sundayCardHtml(offeringSong, { removeAction: 'special-offering-remove' })
      : '<p class="sunday-empty">No offering song added yet.</p>';
  }

  wireCardEvents(mlWrap);
  wireCardEvents(enWrap);
  if (offWrap) wireCardEvents(offWrap);

  // Compact read-only roster summary for the special meeting
  const rosterSummary = qs('#special-roster-summary');
  if (rosterSummary) {
    rosterSummary.innerHTML = `<div class="sunday-roster-summary__heading">⛪ Special Meeting Roster</div>` +
      (rosterRoles.length || rosterSpecial.assignments.length
        ? (rosterSummaryCompactHtml(rosterEntriesFromRoles(rosterRoles, rosterSpecial.assignments)) ||
           '<span class="sunday-roster-summary__person--none">No roster assignments yet.</span>')
        : '<span class="sunday-roster-summary__person--none">No roster roles defined yet.</span>');
  }
}

// Show / hide the inline Special Meetings panels (no modal). The Special
// Meetings view is mutually exclusive with both the Sunday Worship view and
// the all-songs list.
function showSpecialPanel() {
  hideSundayPanels();
  qs('#special-prev-panel').hidden = true;
  qs('#special-panel').hidden = false;
  const btn = qs('#btn-special-open');
  btn.classList.add('is-active');
  btn.textContent = '⛪ Special Meetings ✕';
  setSongsVisible(false);
  renderSpecial();
}
function hideSpecialPanels() {
  qs('#special-panel').hidden = true;
  qs('#special-prev-panel').hidden = true;
  const btn = qs('#btn-special-open');
  btn.classList.remove('is-active');
  btn.textContent = '⛪ Special Meetings';
}
function showPrevSpecialPanel() {
  qs('#special-panel').hidden = true;
  qs('#special-prev-panel').hidden = false;
  setSongsVisible(false);
  renderPrevSpecial();
}

// Toggle button: click shows the panel, clicking again hides it
qs('#btn-special-open').addEventListener('click', () => {
  qs('#special-panel').hidden ? showSpecialPanel() : hideSpecialPanels();
});
qs('#btn-special-close').addEventListener('click', hideSpecialPanels);

// Previous Special Meetings
qs('#btn-special-prev-open').addEventListener('click', showPrevSpecialPanel);
qs('#btn-special-prev-back').addEventListener('click', showSpecialPanel);

function renderPrevSpecial() {
  const wrap = qs('#special-prev-list');
  if (!wrap) return;
  if (!specialHistory.length) {
    wrap.innerHTML = '<p class="sunday-empty">No previous special meeting lists yet.</p>';
    return;
  }
  const isMalayalam = s => (s.language || '').trim().toLowerCase() === 'malayalam';
  wrap.innerHTML = specialHistory
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : -1))   // newest first
    .map(meeting => {
      const ids = [...new Set([...(meeting.songIds || []), ...(meeting.offeringSongId ? [meeting.offeringSongId] : [])])];
      const songs = ids.map(id => allSongs.find(s => s.id === id)).filter(Boolean);
      const ml = songs.filter(isMalayalam);
      const en = songs.filter(s => !isMalayalam(s));
      const offeringSong = meeting.offeringSongId ? allSongs.find(s => s.id === meeting.offeringSongId) : null;
      const groupHtml = (label, list) => list.length
        ? `<div class="prev-week__group"><h4>🕊 ${label}</h4>${list.map(s =>
            `<div class="prev-week__song">${renderKeyBadge(s.key)} <span>${s.title}</span></div>`).join('')}</div>`
        : '';
      const offeringHtml = offeringSong
        ? `<div class="prev-week__group"><h4>🎁 Offering Song</h4><div class="prev-week__song">${renderKeyBadge(offeringSong.key)} <span>${offeringSong.title}</span></div></div>`
        : '';
      return `<div class="prev-week">
        <div class="prev-week__date"><span>📅 ${formatDMY(meeting.date)}</span></div>
        ${songs.length ? (groupHtml('Malayalam', ml) + groupHtml('English', en)) : '<p class="sunday-empty">No songs recorded.</p>'}
        ${offeringHtml}
      </div>`;
    }).join('');
}

// Archive the current Special Meeting into history, then clear it (admin only)
qs('#btn-special-move').addEventListener('click', async () => {
  if (!isAdmin()) { showToast('Only admins can do this.'); return; }
  const ids = [...new Set([...specialIds, ...(specialOfferingSongId ? [specialOfferingSongId] : [])])];
  if (!ids.length) { showToast('No songs to archive.'); return; }
  if (!(await showConfirm('Move all songs from this Special Meeting into Previous Special Meetings?', 'Archive', false))) return;
  try {
    await ensureAnonAuthForSunday();
    const date = specialMeetingDate || toISODate(new Date());
    const archives = [{ date, songIds: [...new Set([...specialIds, ...(specialOfferingSongId ? [specialOfferingSongId] : [])])], offeringSongId: specialOfferingSongId },
      ...specialHistory.filter(a => a.date !== date)]
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .slice(0, 52);
    await db.collection('config').doc('specialMeetingHistory').set({ archives }, { merge: true });
    await db.collection('config').doc('specialMeeting').set({ songIds: [], offeringSongId: null, meetingDate: null }, { merge: true });
    showToast('Special Meeting archived. Upcoming special list is now empty.');
    showPrevSpecialPanel();
  } catch (ex) {
    console.error(ex);
    showToast('Could not archive: ' + (ex.message || ex));
  }
});

// ── Worship Roster (Firestore) ──────────────────────────────────────────────
// roster/roles       → { roles: [ { id, name } ] }
// roster/users       → { users: [ { id, name } ] }   (roster personnel, NOT login users)
// roster/sunday      → { weekDate: 'yyyy-mm-dd', assignments: [ { roleId, roleName, userId, userName } ] }
// roster/sundayHistory → { archives: [ { date, assignments } ] } (newest first, capped at 52)
// Default roles seeded once when roster/roles is empty or missing, so a fresh
// install immediately has the standard Sunday worship roles available.
const DEFAULT_ROSTER_ROLE_NAMES = [
  'Malayalam WL', 'Malayalam 2', 'Malayalam 3', 'Malayalam 4',
  'English WL',  'English 2',  'English 3',  'English 4',
  'Offering Song', 'Acoustics', 'Keys & Rhythm',
  'Audio Engineer Tech Lead', 'Audio Engineer', 'Lyrics',
];
let rosterRolesSeedInFlight = false;

db.collection('roster').doc('roles').onSnapshot(
  snap => {
    const data  = snap.exists ? snap.data() : {};
    const roles = Array.isArray(data.roles) ? data.roles : [];
    rosterRoles = roles;
    if (!roles.length && !rosterRolesSeedInFlight) {
      rosterRolesSeedInFlight = true;
      ensureAnonAuthForSunday()
        .then(() => saveRosterRoles(DEFAULT_ROSTER_ROLE_NAMES.map(name => ({ id: newRosterId('r'), name }))))
        .catch(e => console.error('roster roles seed error:', e))
        .finally(() => { rosterRolesSeedInFlight = false; });
    }
    renderRosterRoles(); renderRosterPrepare(); renderRosterSunday(); renderRosterSpecial(); renderSpecial();
  },
  err  => console.error('roster roles listener error:', err)
);

db.collection('roster').doc('users').onSnapshot(
  snap => { rosterUsers = (snap.exists && Array.isArray(snap.data().users)) ? snap.data().users : []; renderRosterUsers(); renderRosterPrepare(); renderRosterSunday(); renderRosterSpecial(); renderSpecial(); },
  err  => console.error('roster users listener error:', err)
);

db.collection('roster').doc('sunday').onSnapshot(
  snap => {
    const d = snap.exists ? snap.data() : {};
    rosterSunday = {
      weekDate: d.weekDate || '',
      assignments: Array.isArray(d.assignments) ? d.assignments : [],
    };
    maybeArchivePastRoster();   // auto-roll the week if it's in the past
    renderRosterSunday();
    renderRosterPrepare();
    renderSunday();
  },
  err => console.error('roster sunday listener error:', err)
);

// roster/sundayFuture → { weeks: [{ date, assignments }] } — rosters for the weeks
// AFTER the nearest one (roster/sunday always holds the nearest week)
db.collection('roster').doc('sundayFuture').onSnapshot(
  snap => {
    const d = snap.exists ? snap.data() : {};
    rosterSundayFuture = Array.isArray(d.weeks) ? d.weeks : [];
    renderRosterSunday();
    renderRosterPrepare();
    renderSunday();
  },
  err => console.error('roster sunday future listener error:', err)
);

db.collection('roster').doc('draft').onSnapshot(
  snap => {
    const d = snap.exists ? snap.data() : {};
    rosterDraft = { exists: Array.isArray(d.assignments), assignments: Array.isArray(d.assignments) ? d.assignments : [] };
    renderRosterPrepare();
  },
  err => console.error('roster draft listener error:', err)
);

db.collection('roster').doc('sundayHistory').onSnapshot(
  snap => { rosterHistory = (snap.exists && Array.isArray(snap.data().archives)) ? snap.data().archives : []; },
  err  => console.error('roster history listener error:', err)
);

db.collection('roster').doc('specialMeeting').onSnapshot(
  snap => {
    const d = snap.exists ? snap.data() : {};
    rosterSpecial = {
      meetingDate:  isNonEmpty(d.meetingDate) ? d.meetingDate : '',
      title:        isNonEmpty(d.title) ? d.title.trim() : '',
      assignments:  Array.isArray(d.assignments) ? d.assignments : [],
    };
    renderRosterSpecial();
    renderRosterPrepare();
    renderSpecial();
  },
  err => console.error('roster special meeting listener error:', err)
);

db.collection('roster').doc('specialMeetingHistory').onSnapshot(
  snap => { rosterSpecialHistory = (snap.exists && Array.isArray(snap.data().archives)) ? snap.data().archives : []; },
  err  => console.error('roster special history listener error:', err)
);

// Roster twin of rollSundayWeek: one batch that archives the old week (when it
// had assignments), promotes the later-week roster dated `newWeek` into
// roster/sunday, files expired later-week rosters under their own dates and
// keeps the remaining later weeks.
async function rollRosterWeek(archiveDate, newWeek) {
  const futureRef = db.collection('roster').doc('sundayFuture');
  await db.runTransaction(async tx => {
    // Read the later weeks fresh so a concurrent later-week edit is not overwritten
    // Re-read the main doc so a concurrent roller with stale state cannot overwrite the promoted week
    const mainSnap = await tx.get(db.collection('roster').doc('sunday'));
    if (mainSnap.exists && (mainSnap.data().weekDate || '') >= newWeek) return;
    const fsnap = await tx.get(futureRef);
    const weeks = (fsnap.exists && Array.isArray(fsnap.data().weeks)) ? fsnap.data().weeks : [];
    const { promoted, remaining, expired } = rollWeeks(weeks, newWeek);
    let archives = rosterHistory;
    let archivesChanged = false;
    if (archiveDate && rosterSunday.assignments.length) {
      archives = mergeRosterArchive(archives, archiveDate, rosterSunday.assignments);
      archivesChanged = true;
    }
    expired.filter(w => !rosterWeekIsEmpty(w)).forEach(w => {
      archives = mergeRosterArchive(archives, w.date, w.assignments);
      archivesChanged = true;
    });
    if (archivesChanged) tx.set(db.collection('roster').doc('sundayHistory'), { archives }, { merge: true });
    tx.set(db.collection('roster').doc('sunday'), {
      assignments: promoted ? (promoted.assignments || []) : [],
      weekDate: newWeek,
    }, { merge: true });
    if (remaining.length !== weeks.length) tx.set(futureRef, { weeks: remaining }, { merge: true });
  });
}
// If the stored roster week date is before this week's upcoming Sunday,
// archive it and reset the roster for the new upcoming Sunday.
async function maybeArchivePastRoster() {
  const todayUpcoming = toISODate(upcomingSundayDate());
  // No week set yet → set it to the upcoming Sunday (no archive)
  if (!rosterSunday.weekDate) {
    try { await ensureAnonAuthForSunday(); await db.collection('roster').doc('sunday').set({ weekDate: todayUpcoming, assignments: [] }, { merge: true }); } catch (e) { /* non-critical */ }
    return;
  }
  if (rosterSunday.weekDate >= todayUpcoming) return;   // still current/future — nothing to do
  if (rosterArchiveInFlight) return;
  rosterArchiveInFlight = true;
  try {
    await ensureAnonAuthForSunday();
    await rollRosterWeek(rosterSunday.weekDate, todayUpcoming);
  } catch (ex) {
    console.error('roster archive error:', ex);
  } finally {
    rosterArchiveInFlight = false;
  }
}

// Panel navigation within the roster section
function showRosterPanel(which) {
  const panels = {
    sunday: '#roster-sunday-panel',
    special:'#roster-special-panel',
    specialPrev: '#roster-special-prev-panel',
    prepare:'#roster-prepare-panel',
    prev:   '#roster-prev-panel',
    roles:  '#roster-roles-panel',
    users:  '#roster-users-panel',
  };
  Object.entries(panels).forEach(([key, sel]) => {
    const el = qs(sel);
    if (el) el.hidden = key !== which;
  });
  if (which === 'prev') renderRosterPrev();
  else if (which === 'specialPrev') renderRosterSpecialPrev();
  else if (which === 'roles') renderRosterRoles();
  else if (which === 'users') renderRosterUsers();
  else if (which === 'prepare') renderRosterPrepare();
  else if (which === 'special') renderRosterSpecial();
  else renderRosterSunday();
}

// Roster toolbar + panel back buttons
qs('#btn-roster-sunday').addEventListener('click', () => showRosterPanel('sunday'));
qs('#btn-roster-special').addEventListener('click', () => showRosterPanel('special'));
qs('#btn-roster-special-prev-open').addEventListener('click', () => showRosterPanel('specialPrev'));
qs('#btn-roster-special-prev-back').addEventListener('click', () => showRosterPanel('special'));
qs('#btn-roster-prepare').addEventListener('click', () => showRosterPanel('prepare'));
qs('#btn-roster-roles').addEventListener('click', () => showRosterPanel('roles'));
qs('#btn-roster-users').addEventListener('click', () => showRosterPanel('users'));
qs('#btn-roster-prev-open').addEventListener('click', () => showRosterPanel('prev'));
qs('#btn-roster-prev-back').addEventListener('click', () => showRosterPanel('sunday'));
qs('#btn-roster-roles-back').addEventListener('click', () => showRosterPanel('sunday'));
qs('#btn-roster-users-back').addEventListener('click', () => showRosterPanel('sunday'));
qs('#btn-roster-prepare-back').addEventListener('click', () => showRosterPanel('sunday'));
qs('#roster-week-tabs').addEventListener('click', e => {
  const btn = e.target.closest('[data-week]');
  if (!btn) return;
  selectedWeekISO = btn.dataset.week;
  renderRosterSunday();
  renderSunday();
});
// Choosing a Sunday in Prepare Roster loads that date's existing roster into the
// draft grid so it can be edited (then Copy to Sunday Worship saves it back to
// that date). A date with no roster yet leaves the current draft untouched.
qs('#roster-copy-week').addEventListener('change', async () => {
  if (!canManageRoster()) return;
  const iso = qs('#roster-copy-week').value;
  const existing = getRosterWeekAssignments(iso);
  if (!existing.length) {
    showToast(`No roster set for ${formatDMY(iso)} yet. Your current draft is kept.`);
    return;
  }
  try {
    await ensureAnonAuthForSunday();
    await db.collection('roster').doc('draft').set({ assignments: existing.map(a => ({ ...a })) }, { merge: true });
    showToast(`Loaded the roster for ${formatDMY(iso)}. Edit it, then click Copy to Sunday Worship.`);
  } catch (ex) {
    console.error(ex);
    showToast('Could not load that roster: ' + (ex.message || ex));
  }
});
qs('#btn-roster-copy-sunday').addEventListener('click', async () => {
  if (!canManageRoster()) { showToast('You do not have permission to copy the roster.'); return; }
  const iso = qs('#roster-copy-week').value || rosterWeekISOs()[0];
  const replacing = getRosterWeekAssignments(iso).length > 0;
  const ok = await showConfirm(
    `Copy this roster to Sunday ${formatDMYLong(iso)}?` + (replacing ? ' It will replace the roster already set for that date.' : ''),
    'Copy', false);
  if (!ok) return;
  try {
    await setRosterWeekAssignments(iso, draftAssignments());
    selectedWeekISO = iso;
    showToast(iso === rosterWeekISOs()[0] ? 'Roster copied to Sunday Worship.' : `Roster copied to ${formatDMY(iso)}.`);
  } catch (ex) {
    console.error(ex);
    showToast('Could not copy roster: ' + (ex.message || ex));
    return;
  }
  switchSection('songs');
  showSundayPanel();
});

// Apply `fn(assignments)` to the nearest roster and every later-week roster and
// write them together (renames / removals must reach later weeks too).
async function mapAllSundayRosters(fn) {
  const mainRef = db.collection('roster').doc('sunday');
  const futureRef = db.collection('roster').doc('sundayFuture');
  await db.runTransaction(async tx => {
    const [mainSnap, futureSnap] = await Promise.all([tx.get(mainRef), tx.get(futureRef)]);
    const mainData = mainSnap.exists ? mainSnap.data() : {};
    const main = fn(Array.isArray(mainData.assignments) ? mainData.assignments : []);
    const futureWeeks = futureSnap.exists && Array.isArray(futureSnap.data().weeks) ? futureSnap.data().weeks : [];
    const weeks = futureWeeks.map(w => ({ ...w, assignments: fn(w.assignments || []) }));
    tx.set(mainRef, { assignments: main }, { merge: true });
    if (weeks.length) tx.set(futureRef, { weeks }, { merge: true });
  });
}
// Prepare Roster edits a draft; falls back to the Sunday roster until a draft exists.
function draftAssignments() {
  return rosterDraft.exists ? rosterDraft.assignments : rosterSunday.assignments;
}

// ── Roster display helpers (grouped card layout) ────────────────────────────
// Roles starting with "Malayalam" / "English" are worship-team slots listed
// under a group header; every other role is a support entry shown by name.

// Slot label inside a team group: strip the Malayalam/English prefix
// ("Malayalam WL" → "WL", "English 2" → "2").
function rosterSlotLabel(name, prefix) {
  const rest = String(name || '').trim().slice(prefix.length).trim();
  return rest || '1';
}

// Split role entries into the Malayalam group, the English group and the
// support roles. Entries are [{ name, person }] and only assigned ones are kept.
function splitRosterEntries(entries) {
  const malayalam = [], english = [], support = [];
  (entries || []).forEach(e => {
    if (!e || !e.person) return;
    const name = String(e.name || '').trim();
    if (!name) return;
    const lower = name.toLowerCase();
    if (lower.startsWith('malayalam')) malayalam.push({ label: rosterSlotLabel(name, 'malayalam'), person: e.person });
    else if (lower.startsWith('english')) english.push({ label: rosterSlotLabel(name, 'english'), person: e.person });
    else support.push({ label: name, person: e.person });
  });
  return { malayalam, english, support };
}

// Entries for the upcoming roster: roles drive the rows (assignments matched by roleId)
function rosterEntriesFromRoles(roles, assignments) {
  return (roles || []).map(role => {
    const a = (assignments || []).find(x => x.roleId === role.id);
    return { name: role.name, person: (a && a.userName) ? a.userName : '' };
  });
}

// Entries for an archived roster (denormalised roleName/userName snapshots)
function rosterEntriesFromAssignments(assignments) {
  return (assignments || []).map(a => ({ name: a.roleName || '', person: a.userName || '' }));
}

// White-card layout: teams (Malayalam/English groups with numbered slots) on
// the left, support roles on the right. Unassigned roles are skipped entirely.
// `removeBtn` (optional HTML) renders an admin-only 🗑 Remove action in the
// card header — used by the Previous Sunday Rosters list.
function rosterCardHtml(dateLabel, entries, removeBtn = '') {
  const { malayalam, english, support } = splitRosterEntries(entries);
  const groupHtml = (title, rows) => rows.length
    ? `<div class="roster-group">
        <div class="roster-group__title">🎵 ${title}</div>
        <div class="roster-group__rows">
          ${rows.map((r, i) => {
            const isWL = r.label === 'WL';
            const num = i + 1;
            const displayPerson = isWL ? `${escapeHtml(r.person)} <span class="roster-wl-tag">WL</span>` : escapeHtml(r.person);
            return `<div class="roster-group__row"><span class="roster-group__slot">${num}.</span><span class="roster-group__person">${displayPerson}</span></div>`;
          }).join('')}
        </div>
      </div>`
    : '';
  const hasAny = malayalam.length || english.length || support.length;
  return `<div class="roster-card">
    <div class="roster-card__header"><span>🗓 Roster — ${escapeHtml(dateLabel)}</span>${removeBtn}</div>
    ${hasAny
      ? `<div class="roster-card__body">
          <div class="roster-col roster-col--teams">${groupHtml('Malayalam', malayalam)}${groupHtml('English', english)}</div>
          <div class="roster-col roster-col--support">
            ${support.map(s => `<div class="roster-support-item"><span class="roster-support-item__role">${escapeHtml(s.label)}</span><span class="roster-support-item__person">${escapeHtml(s.person)}</span></div>`).join('')}
          </div>
        </div>`
      : '<p class="sunday-empty">No roster assignments yet. Assign people under Prepare Roster.</p>'}
  </div>`;
}

// Tiny grouped summary for the Sunday Worship songs modal (single compact block)
function rosterSummaryCompactHtml(entries) {
  const { malayalam, english, support } = splitRosterEntries(entries);
  const groupLines = (label, rows) => rows.length
    ? `<div class="roster-summary-compact__line"><span class="roster-summary-compact__label">${label}</span></div>`
      + rows.map((r, i) => {
          const isWL = r.label === 'WL';
          const display = isWL ? `${escapeHtml(r.person)} WL` : escapeHtml(r.person);
          return `<div class="roster-summary-compact__line roster-summary-compact__line--indent">${i + 1}. ${display}</div>`;
        }).join('')
    : '';
  const supportLines = support.map(s =>
    `<div class="roster-summary-compact__line"><strong>${escapeHtml(s.label)}:</strong> ${escapeHtml(s.person)}</div>`
  ).join('');
  const html = groupLines('Malayalam', malayalam) + groupLines('English', english) + supportLines;
  return html ? `<div class="roster-summary-compact">${html}</div>` : '';
}

// ── Render: upcoming Sunday roster ─────────────────────────────────────────
function renderRosterSunday() {
  const dateEl = qs('#roster-sunday-date');
  const wrap   = qs('#roster-assignment-list');
  if (!dateEl || !wrap) return;

  // The date now lives in the card header line
  const isos = rosterWeekISOs();
  const sel = selectedRosterISO();
  dateEl.textContent = '';
  const tabsEl = qs('#roster-week-tabs');
  if (tabsEl) tabsEl.innerHTML = weekTabsHtml(isos, sel);

  // Move / Move to… apply to the nearest week only
  const canMove = isAdmin() && sel === isos[0] && rosterSunday.assignments.length > 0;
  const moveBtn = qs('#btn-roster-move');
  if (moveBtn) moveBtn.hidden = !canMove;
  const moveToBtn = qs('#btn-roster-move-to');
  if (moveToBtn) moveToBtn.hidden = !canMove;

  wrap.innerHTML = rosterCardHtml(formatDMY(sel), rosterEntriesFromRoles(rosterRoles, getRosterWeekAssignments(sel)));
}

// ── Render: upcoming Special Meeting roster ─────────────────────────────────
function renderRosterSpecial() {
  const dateEl = qs('#roster-special-date');
  const wrap   = qs('#roster-special-list');
  if (!dateEl || !wrap) return;

  const iso = rosterSpecial.meetingDate || specialMeetingDate || '';
  dateEl.textContent = iso ? '📅 ' + formatDMY(iso) : '📅 No date set';

  // Heading: the custom text set in Prepare Roster, else the default title
  const titleEl = qs('#roster-special-panel-title');
  if (titleEl) titleEl.textContent = rosterSpecial.title ? '⛪ ' + rosterSpecial.title : '⛪ Special Meeting Worship Roster';

  const moveBtn = qs('#btn-roster-special-move');
  if (moveBtn) moveBtn.hidden = !isAdmin() || rosterSpecial.assignments.length === 0;

  wrap.innerHTML = rosterCardHtml(iso ? formatDMY(iso) : 'No date set', rosterEntriesFromRoles(rosterRoles, rosterSpecial.assignments));
}

// ── Render: prepare roster (assignment editor) ──────────────────────────────
function renderRosterPrepare() {
  const copyWeek = qs('#roster-copy-week');
  const wrap     = qs('#roster-prepare-list');
  if (!copyWeek || !wrap) return;

  // The date line is the Sunday picker: choose which Sunday "Copy to Sunday
  // Worship" will send this draft to (keeps the current choice, default nearest)
  const isos = rosterWeekISOs();
  {
    const keep = isos.includes(copyWeek.value) ? copyWeek.value : isos[0];
    copyWeek.innerHTML = isos.map(i => `<option value="${i}">${formatDMY(i)}</option>`).join('');
    copyWeek.value = keep;
  }

  // Special Meeting date field (set manually; feeds both special panels)
  const specialDateInput = qs('#roster-special-date-input');
  if (specialDateInput) specialDateInput.value = rosterSpecial.meetingDate || specialMeetingDate || '';
  const specialTitleInput = qs('#roster-special-title-input');
  if (specialTitleInput && document.activeElement !== specialTitleInput) specialTitleInput.value = rosterSpecial.title || '';

  if (!rosterRoles.length) {
    wrap.innerHTML = '<p class="sunday-empty">No roles yet. Add roles under Add/Edit Roles.</p>';
    return;
  }
  wrap.innerHTML = rosterRoles.map(role => {
    const current = draftAssignments().find(x => x.roleId === role.id);
    return `<div class="roster-assign-card" data-prepare-row="${role.id}">
      <span class="roster-assign-card__role">${escapeHtml(role.name)}</span>
      <select class="roster-prepare-select field__input" data-prepare-select="${role.id}"${canManageRoster() ? '' : ' disabled'}>
        <option value="">— Unassigned —</option>
        ${rosterUsers.map(u => `<option value="${u.id}"${current && current.userId === u.id ? ' selected' : ''}>${escapeHtml(u.name)}</option>`).join('')}
      </select>
    </div>`;
  }).join('');

  qsa('[data-prepare-select]', wrap).forEach(sel => {
    sel.addEventListener('change', () => setRosterAssignment(sel.dataset.prepareSelect, sel.value));
  });
}

// ── Render: previous Sunday rosters ─────────────────────────────────────────
function renderRosterPrev() {
  const wrap = qs('#roster-prev-list');
  if (!wrap) return;
  if (!rosterHistory.length) {
    wrap.innerHTML = '<p class="sunday-empty">No previous Sunday rosters yet.</p>';
    return;
  }
  wrap.innerHTML = rosterHistory
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : -1))   // newest first
    .map(week => rosterCardHtml(
      formatDMY(week.date),
      rosterEntriesFromAssignments(Array.isArray(week.assignments) ? week.assignments : []),
      isAdmin()
        ? `<button type="button" class="btn btn--sm btn--danger" data-remove-prev-roster="${week.date}">🗑 Remove</button>`
        : ''
    )).join('');

  qsa('[data-remove-prev-roster]', wrap).forEach(btn => {
    btn.addEventListener('click', () => removePrevRosterArchive(btn.dataset.removePrevRoster));
  });
}

// ── Render: previous Special Meeting rosters ─────────────────────────────────
function renderRosterSpecialPrev() {
  const wrap = qs('#roster-special-prev-list');
  if (!wrap) return;
  if (!rosterSpecialHistory.length) {
    wrap.innerHTML = '<p class="sunday-empty">No previous special meeting rosters yet.</p>';
    return;
  }
  wrap.innerHTML = rosterSpecialHistory
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : -1))   // newest first
    .map(week => rosterCardHtml(
      formatDMY(week.date),
      rosterEntriesFromAssignments(Array.isArray(week.assignments) ? week.assignments : [])
    )).join('');
}

// Prepare Roster → set the Special Meeting date (admin/editor only). The date
// is written to BOTH config/specialMeeting and roster/specialMeeting so the
// Special Meetings Worship panel and the Special Meeting Roster stay in sync.
qs('#btn-roster-special-date-set').addEventListener('click', async () => {
  if (!canManageRoster()) { showToast('You do not have permission to set the special meeting date.'); return; }
  const iso = qs('#roster-special-date-input').value;
  if (!iso) { showToast('Pick a date first.'); return; }
  try {
    await ensureAnonAuthForSunday();
    await db.collection('config').doc('specialMeeting').set({ meetingDate: iso }, { merge: true });
    const title = (qs('#roster-special-title-input').value || '').trim();
    await db.collection('roster').doc('specialMeeting').set({ meetingDate: iso, title: title || null, assignments: draftAssignments() }, { merge: true });
    showToast('Special meeting roster set for ' + formatDMY(iso) + '.');
  } catch (ex) {
    console.error(ex);
    showToast('Could not set the special meeting date: ' + (ex.message || ex));
  }
});

// Archive the current Special Meeting roster into Previous Special Rosters
// (admin only), then clear the upcoming special roster.
qs('#btn-roster-special-move').addEventListener('click', async () => {
  if (!isAdmin()) { showToast('Only admins can do this.'); return; }
  if (!rosterSpecial.assignments.length) { showToast('No assignments to archive.'); return; }
  if (!(await showConfirm('Move the special meeting roster into Previous Special Rosters?', 'Archive', false))) return;
  try {
    await ensureAnonAuthForSunday();
    const date = rosterSpecial.meetingDate || specialMeetingDate || toISODate(new Date());
    const archives = mergeRosterArchive(rosterSpecialHistory, date, rosterSpecial.assignments);
    await db.collection('roster').doc('specialMeetingHistory').set({ archives }, { merge: true });
    await db.collection('roster').doc('specialMeeting').set({ assignments: [], meetingDate: null, title: null }, { merge: true });
    showToast('Special meeting roster archived.');
    showRosterPanel('specialPrev');
  } catch (ex) {
    console.error(ex);
    showToast('Could not archive: ' + (ex.message || ex));
  }
});

// Remove one archived roster week from roster/sundayHistory (admin only)
async function removePrevRosterArchive(date) {
  if (!isAdmin()) { showToast('Only admins can remove previous rosters.'); return; }
  if (!(await showConfirm(`Remove the roster for ${formatDMYLong(date)} from Previous Sunday Rosters?`, 'Remove', true))) return;
  try {
    await ensureAnonAuthForSunday();
    const archives = rosterHistory.filter(a => a.date !== date);
    await db.collection('roster').doc('sundayHistory').set({ archives }, { merge: true });
    showToast(`Roster for ${formatDMYLong(date)} removed.`);
    renderRosterPrev();
  } catch (ex) {
    console.error(ex);
    showToast('Could not remove: ' + (ex.message || ex));
  }
}

// ── Render: roles panel ─────────────────────────────────────────────────────
function renderRosterRoles() {
  const wrap = qs('#roster-role-list');
  if (!wrap) return;
  if (!rosterRoles.length) {
    wrap.innerHTML = '<p class="sunday-empty">No roles yet. Add the first one above.</p>';
    return;
  }
  const manage = canManageRoster();
  wrap.innerHTML = rosterRoles.map(role => `<div class="roster-row" data-role-row="${role.id}">
    <span class="roster-row__role">${escapeHtml(role.name)}</span>
    ${manage ? `<div class="roster-row__actions">
      <button class="btn btn--sm btn--outline" data-edit-role="${role.id}">Edit</button>
      <button class="btn btn--sm btn--danger" data-remove-role="${role.id}">Remove</button>
    </div>` : ''}
  </div>`).join('');

  qsa('[data-remove-role]', wrap).forEach(btn => {
    btn.addEventListener('click', () => removeRosterRole(btn.dataset.removeRole));
  });
  qsa('[data-edit-role]', wrap).forEach(btn => {
    btn.addEventListener('click', () => {
      const row = qs(`[data-role-row="${btn.dataset.editRole}"]`, wrap);
      const role = rosterRoles.find(r => r.id === btn.dataset.editRole);
      if (!row || !role) return;
      row.innerHTML = `<div class="roster-assign-controls">
        <input class="field__input roster-role-edit" value="${escapeHtml(role.name)}" maxlength="80" style="max-width:240px;" />
        <button class="btn btn--sm btn--primary" data-save-role="${role.id}">✓ Save</button>
      </div>`;
      const inp = qs('.roster-role-edit', row);
      if (inp) {
        inp.focus();
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') updateRosterRole(role.id, inp.value); });
      }
      qs('[data-save-role]', row).addEventListener('click', () => updateRosterRole(role.id, inp ? inp.value : ''));
    });
  });
}

// ── Render: roster members panel ────────────────────────────────────────────
function renderRosterUsers() {
  const wrap = qs('#roster-user-list');
  if (!wrap) return;
  if (!rosterUsers.length) {
    wrap.innerHTML = '<p class="sunday-empty">No roster members yet. Add the first one above.</p>';
    return;
  }
  const manage = canManageRoster();
  wrap.innerHTML = rosterUsers.map(user => `<div class="roster-row" data-roster-user-row="${user.id}">
    <span class="roster-row__role">${escapeHtml(user.name)}</span>
    ${manage ? `<div class="roster-row__actions">
      <button class="btn btn--sm btn--outline" data-edit-user-roster="${user.id}">Edit</button>
      <button class="btn btn--sm btn--danger" data-remove-user-roster="${user.id}">Remove</button>
    </div>` : ''}
  </div>`).join('');

  qsa('[data-remove-user-roster]', wrap).forEach(btn => {
    btn.addEventListener('click', () => removeRosterUser(btn.dataset.removeUserRoster));
  });
  qsa('[data-edit-user-roster]', wrap).forEach(btn => {
    btn.addEventListener('click', () => {
      const row = qs(`[data-roster-user-row="${btn.dataset.editUserRoster}"]`, wrap);
      const user = rosterUsers.find(u => u.id === btn.dataset.editUserRoster);
      if (!row || !user) return;
      row.innerHTML = `<div class="roster-assign-controls">
        <input class="field__input roster-user-edit" value="${escapeHtml(user.name)}" maxlength="80" style="max-width:240px;" />
        <button class="btn btn--sm btn--primary" data-save-user-roster="${user.id}">✓ Save</button>
      </div>`;
      const inp = qs('.roster-user-edit', row);
      if (inp) {
        inp.focus();
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') updateRosterUser(user.id, inp.value); });
      }
      qs('[data-save-user-roster]', row).addEventListener('click', () => updateRosterUser(user.id, inp ? inp.value : ''));
    });
  });
}

// ── Roster writes ───────────────────────────────────────────────────────────
function newRosterId(prefix) {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

async function saveRosterRoles(next) {
  await db.collection('roster').doc('roles').set({ roles: next }, { merge: true });
  rosterRoles = next;
}

async function saveRosterUsers(next) {
  await db.collection('roster').doc('users').set({ users: next }, { merge: true });
  rosterUsers = next;
}

async function setRosterAssignment(roleId, userId) {
  if (!canManageRoster()) { showToast('You do not have permission to assign roles.'); return; }
  const role = rosterRoles.find(r => r.id === roleId);
  const user = rosterUsers.find(u => u.id === userId);
  const prev = draftAssignments();
  const next = (userId && user)
    ? [...prev.filter(a => a.roleId !== roleId), { roleId, roleName: role ? role.name : '', userId: user.id, userName: user.name }]
    : prev.filter(a => a.roleId !== roleId);
  try {
    await ensureAnonAuthForSunday();
    await db.collection('roster').doc('draft').set({ assignments: next }, { merge: true });
    showToast(userId ? 'Role assigned.' : 'Role unassigned.');
  } catch (ex) {
    console.error(ex);
    showToast('Could not assign: ' + (ex.message || ex));
  }
}

qs('#roster-role-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (!canManageRoster()) { showToast('You do not have permission to manage roles.'); return; }
  const input = qs('#roster-role-name');
  const name = input.value.trim();
  if (!name) { showToast('Enter a role name.'); return; }
  if (rosterRoles.some(r => r.name.toLowerCase() === name.toLowerCase())) { showToast('A role with that name already exists.'); return; }
  try {
    await ensureAnonAuthForSunday();
    await saveRosterRoles([...rosterRoles, { id: newRosterId('r'), name }]);
    qs('#roster-role-form').reset();
    showToast('Role added.');
  } catch (ex) {
    console.error(ex);
    showToast('Could not add role: ' + (ex.message || ex));
  }
});

qs('#roster-user-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (!canManageRoster()) { showToast('You do not have permission to manage roster members.'); return; }
  const input = qs('#roster-user-name');
  const name = input.value.trim();
  if (!name) { showToast('Enter a roster member name.'); return; }
  if (rosterUsers.some(u => u.name.toLowerCase() === name.toLowerCase())) { showToast('A roster member with that name already exists.'); return; }
  try {
    await ensureAnonAuthForSunday();
    await saveRosterUsers([...rosterUsers, { id: newRosterId('u'), name }]);
    qs('#roster-user-form').reset();
    showToast('Roster member added.');
  } catch (ex) {
    console.error(ex);
    showToast('Could not add roster member: ' + (ex.message || ex));
  }
});

async function updateRosterRole(id, newName) {
  if (!canManageRoster()) { showToast('You do not have permission to manage roles.'); return; }
  const name = String(newName || '').trim();
  if (!name) { showToast('Enter a role name.'); return; }
  if (!rosterRoles.some(r => r.id === id)) return;
  try {
    await ensureAnonAuthForSunday();
    await saveRosterRoles(rosterRoles.map(r => r.id === id ? { ...r, name } : r));
    // Keep the denormalised roleName snapshots fresh
    if ([rosterSunday.assignments, ...rosterSundayFuture.map(w => w.assignments || [])].some(l => l.some(a => a.roleId === id))) {
      await mapAllSundayRosters(list => list.map(a => a.roleId === id ? { ...a, roleName: name } : a));
    }
    showToast('Role updated.');
  } catch (ex) {
    console.error(ex);
    showToast('Could not update role: ' + (ex.message || ex));
  }
}

async function updateRosterUser(id, newName) {
  if (!canManageRoster()) { showToast('You do not have permission to manage roster members.'); return; }
  const name = String(newName || '').trim();
  if (!name) { showToast('Enter a roster member name.'); return; }
  if (!rosterUsers.some(u => u.id === id)) return;
  try {
    await ensureAnonAuthForSunday();
    await saveRosterUsers(rosterUsers.map(u => u.id === id ? { ...u, name } : u));
    // Keep the denormalised userName snapshots fresh
    if ([rosterSunday.assignments, ...rosterSundayFuture.map(w => w.assignments || [])].some(l => l.some(a => a.userId === id))) {
      await mapAllSundayRosters(list => list.map(a => a.userId === id ? { ...a, userName: name } : a));
    }
    showToast('Roster member updated.');
  } catch (ex) {
    console.error(ex);
    showToast('Could not update roster member: ' + (ex.message || ex));
  }
}

async function removeRosterRole(id) {
  if (!canManageRoster()) { showToast('You do not have permission to manage roles.'); return; }
  const role = rosterRoles.find(r => r.id === id);
  if (!role) return;
  if (!(await showConfirm(`Remove role "${role.name}"?`, 'Remove', true))) return;
  try {
    await ensureAnonAuthForSunday();
    await saveRosterRoles(rosterRoles.filter(r => r.id !== id));
    // Drop assignments that referenced the removed role
    await mapAllSundayRosters(list => list.filter(a => a.roleId !== id));
    showToast('Role removed.');
  } catch (ex) {
    console.error(ex);
    showToast('Could not remove role: ' + (ex.message || ex));
  }
}

async function removeRosterUser(id) {
  if (!canManageRoster()) { showToast('You do not have permission to manage roster members.'); return; }
  const user = rosterUsers.find(u => u.id === id);
  if (!user) return;
  if (!(await showConfirm(`Remove roster member "${user.name}"?`, 'Remove', true))) return;
  try {
    await ensureAnonAuthForSunday();
    await saveRosterUsers(rosterUsers.filter(u => u.id !== id));
    // Drop assignments that pointed at the removed member
    await mapAllSundayRosters(list => list.filter(a => a.userId !== id));
    showToast('Roster member removed.');
  } catch (ex) {
    console.error(ex);
    showToast('Could not remove roster member: ' + (ex.message || ex));
  }
}

// Archive the current upcoming roster under `date` (a past Sunday), empty the
// upcoming roster and roll the week FORWARD to a new upcoming Sunday.
async function archiveRosterToDate(date) {
  await ensureAnonAuthForSunday();
  await rollRosterWeek(date, nextWeekDateAfter(date, rosterSunday.weekDate));
}

// Move the upcoming Sunday roster into Previous Rosters (archive), then
// empty the upcoming roster — admin only.
qs('#btn-roster-move').addEventListener('click', async () => {
  if (!isAdmin()) { showToast('Only admins can do this.'); return; }
  if (selectedRosterISO() !== rosterWeekISOs()[0]) return;
  if (!rosterSunday.assignments.length) { showToast('No assignments to move.'); return; }
  if (!(await showConfirm('Move the upcoming Sunday roster into Previous Rosters?', 'Move', false))) return;
  try {
    // File the roster under the Sunday it belongs to: the stored week when that
    // week has already begun (not a future Sunday), otherwise this week's Sunday
    // (the most recent one — today if today is Sunday).
    const thisSunday = currentWeekSundayISO();
    const archiveDate = (rosterSunday.weekDate && rosterSunday.weekDate <= thisSunday) ? rosterSunday.weekDate : thisSunday;
    await archiveRosterToDate(archiveDate);
    showToast('Moved to Previous Rosters.');
    showRosterPanel('prev');
  } catch (ex) {
    console.error(ex);
    showToast('Could not move: ' + (ex.message || ex));
  }
});

// "Move to…" — archive the current roster under a SPECIFIC past Sunday
qs('#btn-roster-move-to').addEventListener('click', () => {
  if (!isAdmin()) { showToast('Only admins can do this.'); return; }
  if (selectedRosterISO() !== rosterWeekISOs()[0]) return;
  if (!rosterSunday.assignments.length) { showToast('No assignments to move.'); return; }
  toggleMovePicker(qs('#btn-roster-move-to'), async date => {
    if (!(await showConfirm(`Move the upcoming Sunday roster into the ${formatDMYLong(date)} archive?`, 'Move', false))) return;
    try {
      await archiveRosterToDate(date);
      showToast(`Moved to ${formatDMYLong(date)}.`);
      showRosterPanel('prev');
    } catch (ex) {
      console.error(ex);
      showToast('Could not move: ' + (ex.message || ex));
    }
  });
});

// ── Firestore subscription ─────────────────────────────────────────────────
qs('#song-list').innerHTML = '<div class="spinner"></div>';
db.collection('songs').orderBy('title').onSnapshot(
  snap => { allSongs = snap.docs.map(d => ({ id: d.id, ...d.data() })); renderChips(); applyFilters(); renderSunday(); renderSpecial(); },
  err  => { console.error(err); qs('#song-list').innerHTML = '<p class="empty-state">Could not load songs. Check your connection.<br/><button class="btn btn--outline" onclick="location.reload()">Retry</button></p>'; }
);

// ── Users: load list (admins manage this; login reads it) ───────────────────
// Stored in Firestore at config/users → { users: [ {username, passcode, role, perms} ] }
// Backwards-compat: if config/editor has a passcode and no users exist yet,
// that passcode acts as the first admin ("admin").

async function loadUsers() {
  const snap = await db.collection('config').doc('users').get();
  usersCache = (snap.exists && Array.isArray(snap.data().users)) ? snap.data().users : [];
  return usersCache;
}

async function getLegacyAdminPasscode() {
  const snap = await db.collection('config').doc('editor').get();
  return snap.exists ? (snap.data().passcode || '') : '';
}

async function saveUsers(users) {
  await db.collection('config').doc('users').set({ users }, { merge: true });
  usersCache = users;
}

// Apply the UI state for the current permission level
function applyPermissionUI() {
  const loggedIn = isLoggedIn();
  document.body.classList.toggle('is-editor', canWriteAny());
  document.body.classList.toggle('can-add', canAdd());
  document.body.classList.toggle('can-edit', canEdit());
  document.body.classList.toggle('can-delete', canDelete());

  // Header buttons
  const badge   = qs('#user-badge');
  const btnLogin = qs('#btn-login');
  const btnGear  = qs('#btn-settings');
  const btnOut   = qs('#btn-logout-header');

  if (loggedIn) {
    badge.hidden = false;
    badge.textContent = currentUser.username;
    btnLogin.hidden = true;
    // Gear shows for anyone logged in who can change settings OR is admin
    btnGear.hidden = !(canWriteAny() || isAdmin());
    btnOut.hidden = false;
  } else {
    badge.hidden = true;
    btnLogin.hidden = false;
    btnGear.hidden = true;
    btnOut.hidden = true;
  }

  // Add Song + Import buttons (present in HTML; just toggle visibility)
  const allowed = canAdd();
  qs('#btn-add-song').hidden    = !allowed;
  qs('#btn-import-song').hidden = !allowed;

  // Roster management buttons (Assign/Edit/Remove stay gated per render)
  const rosterAllowed = canManageRoster();
  qs('#btn-roster-prepare').hidden = !rosterAllowed;
  qs('#btn-roster-copy-sunday').hidden = !rosterAllowed;
  qs('#roster-copy-week').hidden = !rosterAllowed;
  qs('#btn-roster-roles').hidden = !rosterAllowed;
  qs('#btn-roster-users').hidden = !rosterAllowed;
  qs('#roster-special-date-field').hidden = !rosterAllowed;

  // Re-render song list so edit/delete buttons reflect permissions
  applyFilters();
  if (typeof renderSunday === 'function') renderSunday();
  renderRosterSunday();
  renderRosterSpecial();
  renderRosterPrepare();
  renderRosterRoles();
  renderRosterUsers();
  // Previous-lists render admin-only 🗑 Remove buttons, so refresh them too
  renderPrevSundays();
  renderPrevSpecial();
  renderRosterPrev();
  renderRosterSpecialPrev();
}

// Restore a session if present
(function restoreSession() {
  const saved = sessionStorage.getItem('hw_user');
  if (saved) {
    try { currentUser = JSON.parse(saved); } catch { currentUser = null; }
  }
})();

// Ensure we have an anonymous Firebase session for writes
async function ensureAnonAuth() {
  if (!auth.currentUser) await auth.signInAnonymously();
}

// ── Settings MENU → opens individual dialogs ────────────────────────────────
function refreshSettingsMenu() {
  qs('#menu-background').hidden = !isAdmin();     // background is admin-only
  qs('#menu-theme').hidden      = !isAdmin();     // theme colour admin-only
  qs('#menu-users').hidden      = !isAdmin();     // user management admin-only
  qs('#menu-password').hidden   = !isLoggedIn();  // anyone logged in
}

qs('#btn-settings').addEventListener('click', async () => {
  if (!(canWriteAny() || isAdmin())) { showToast('Log in first.'); return; }
  refreshSettingsMenu();
  qs('#settings-modal').showModal();
});
qs('#btn-settings-close').addEventListener('click', () => qs('#settings-modal').close());

// Menu item → Background dialog
qs('#menu-background').addEventListener('click', () => {
  qs('#settings-modal').close();
  qs('#bg-status').textContent = '';
  qs('#background-modal').showModal();
});
qs('#btn-bg-close').addEventListener('click', () => qs('#background-modal').close());

// Menu item → Users dialog
qs('#menu-users').addEventListener('click', async () => {
  qs('#settings-modal').close();
  try { await loadUsers(); } catch (e) { console.error(e); }
  renderUserList();
  qs('#users-modal').showModal();
});
qs('#btn-users-close').addEventListener('click', () => qs('#users-modal').close());

// Menu item → Reset password dialog
qs('#menu-password').addEventListener('click', () => {
  qs('#settings-modal').close();
  qs('#pw-status').textContent = '';
  qs('#pw-new').value = '';
  qs('#password-modal').showModal();
});
qs('#btn-pw-close').addEventListener('click', () => qs('#password-modal').close());

// ── Login modal open/close ──────────────────────────────────────────────────
qs('#btn-login').addEventListener('click', () => {
  qs('#login-error').hidden = true;
  qs('#login-username').value = '';
  qs('#login-passcode').value = '';
  const inp = qs('#login-passcode');
  inp.type = 'password';
  const tgl = qs('#btn-toggle-passcode');
  tgl.textContent = '👁';
  tgl.classList.remove('is-on');
  qs('#login-modal').showModal();
  setTimeout(() => qs('#login-username').focus(), 50);
});
qs('#btn-login-close').addEventListener('click', () => qs('#login-modal').close());
qs('#btn-login-cancel').addEventListener('click', () => qs('#login-modal').close());

// Logout from header
qs('#btn-logout-header').addEventListener('click', async () => {
  currentUser = null;
  sessionStorage.removeItem('hw_user');
  try { await auth.signOut(); } catch {}
  applyPermissionUI();
  showToast('Logged out.');
});

// Show/hide passcode toggle (login field)
qs('#btn-toggle-passcode').addEventListener('click', () => {
  const input  = qs('#login-passcode');
  const toggle = qs('#btn-toggle-passcode');
  const show   = input.type === 'password';
  input.type = show ? 'text' : 'password';
  toggle.textContent = show ? '🙈' : '👁';
  toggle.setAttribute('aria-label', show ? 'Hide passcode' : 'Show passcode');
  toggle.setAttribute('aria-pressed', String(show));
  toggle.classList.toggle('is-on', show);
  input.focus();
});

// ── Login ────────────────────────────────────────────────────────────────────
qs('#login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = qs('#login-error');
  const btn = qs('[type=submit]', e.target);
  const username = qs('#login-username').value.trim();
  const passcode = qs('#login-passcode').value.trim();
  err.hidden = true;
  btn.disabled = true; btn.textContent = 'Logging in…';
  try {
    await loadUsers();

    // Try to match a configured user
    let matched = usersCache.find(u =>
      u.username.toLowerCase() === username.toLowerCase() && u.passcode === passcode);

    // Legacy fallback: the original editor passcode logs in as admin
    if (!matched) {
      const legacy = await getLegacyAdminPasscode();
      if (legacy && passcode === legacy) {
        matched = { username: username || 'admin', role: 'admin', perms: { add: true, edit: true, delete: true } };
      }
    }

    if (!matched) {
      err.textContent = 'Incorrect username or passcode.';
      err.hidden = false;
      return;
    }

    // Normalise perms
    const role  = matched.role || 'editor';
    const perms = role === 'admin'
      ? { add: true, edit: true, delete: true }
      : role === 'readonly'
        ? { add: false, edit: false, delete: false }
        : { add: !!(matched.perms && matched.perms.add), edit: !!(matched.perms && matched.perms.edit), delete: !!(matched.perms && matched.perms.delete) };

    currentUser = { username: matched.username, role, perms };
    sessionStorage.setItem('hw_user', JSON.stringify(currentUser));

    if (canWriteAny()) await ensureAnonAuth();

    applyPermissionUI();
    qs('#login-modal').close();
    showToast(`Welcome, ${currentUser.username}!`);
  } catch (ex) {
    console.error(ex);
    err.textContent = 'Could not log in. Check your connection.';
    err.hidden = false;
  } finally {
    btn.disabled = false; btn.textContent = 'Log in';
  }
});

// ── User management (admins) ────────────────────────────────────────────────
function renderUserList() {
  const wrap = qs('#user-list');
  if (!usersCache.length) {
    wrap.innerHTML = '<p class="field__hint">No users yet. Add one below. (You are logged in via the original admin passcode.)</p>';
    return;
  }
  wrap.innerHTML = usersCache.map((u, i) => {
    const role = u.role || 'editor';
    const permText = role === 'editor'
      ? ['add','edit','delete'].filter(p => u.perms && u.perms[p]).join(', ') || 'no permissions'
      : (role === 'admin' ? 'full access' : 'view only');
    return `<div class="user-row">
      <div class="user-row__info">
        <span class="user-row__name">${u.username} <span class="role-tag role-tag--${role}">${role}</span></span>
        <span class="user-row__meta">${permText}</span>
      </div>
      <button class="btn btn--sm btn--danger" data-remove-user="${i}">Remove</button>
    </div>`;
  }).join('');

  qsa('[data-remove-user]', wrap).forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx = parseInt(btn.dataset.removeUser, 10);
      const u = usersCache[idx];
      if (!u) return;
      if (!(await showConfirm(`Remove user "${u.username}"?`, 'Remove', true))) return;
      const next = usersCache.filter((_, i) => i !== idx);
      try { await saveUsers(next); renderUserList(); showToast('User removed.'); }
      catch (ex) { showToast('Could not remove user: ' + (ex.message || ex)); }
    });
  });
}

// Toggle the editor-permissions fieldset based on role select
qs('#nu-role').addEventListener('change', () => {
  qs('#nu-perms').style.display = qs('#nu-role').value === 'editor' ? 'flex' : 'none';
});

qs('#adduser-form').addEventListener('submit', async e => {
  e.preventDefault();
  const err = qs('#adduser-error');
  err.hidden = true;
  const username = qs('#nu-username').value.trim();
  const passcode = qs('#nu-passcode').value.trim();
  const role     = qs('#nu-role').value;
  if (!username || !passcode) { err.textContent = 'Username and passcode are required.'; err.hidden = false; return; }
  if (usersCache.some(u => u.username.toLowerCase() === username.toLowerCase())) {
    err.textContent = 'A user with that username already exists.'; err.hidden = false; return;
  }
  const newUser = { username, passcode, role };
  if (role === 'editor') {
    newUser.perms = { add: qs('#nu-add').checked, edit: qs('#nu-edit').checked, delete: qs('#nu-delete').checked };
  }
  try {
    await saveUsers([...usersCache, newUser]);
    renderUserList();
    qs('#adduser-form').reset();
    qs('#nu-perms').style.display = 'flex';
    showToast('User added.');
  } catch (ex) {
    err.textContent = 'Could not add user: ' + (ex.message || ex);
    err.hidden = false;
  }
});

// ── Reset my own password ────────────────────────────────────────────────────
qs('#password-form').addEventListener('submit', async e => {
  e.preventDefault();
  const status = qs('#pw-status');
  const newPass = qs('#pw-new').value.trim();
  if (!newPass) { status.textContent = 'Enter a new passcode.'; return; }
  if (!currentUser) { status.textContent = 'You must be logged in.'; return; }
  status.textContent = 'Updating…';
  try {
    await loadUsers();
    const idx = usersCache.findIndex(u => u.username.toLowerCase() === currentUser.username.toLowerCase());
    if (idx >= 0) {
      // Update an existing managed user
      const next = usersCache.slice();
      next[idx] = { ...next[idx], passcode: newPass };
      await saveUsers(next);
    } else {
      // Legacy admin (logged in via config/editor passcode) → update that passcode
      await db.collection('config').doc('editor').set({ passcode: newPass }, { merge: true });
    }
    qs('#pw-new').value = '';
    status.textContent = 'Passcode updated.';
    showToast('Your passcode has been updated.');
    setTimeout(() => qs('#password-modal').close(), 800);
  } catch (ex) {
    console.error(ex);
    status.textContent = 'Could not update: ' + (ex.message || ex);
  }
});

// Apply initial permission UI (in case a session was restored)
if (currentUser) { ensureAnonAuth().finally(applyPermissionUI); } else { applyPermissionUI(); }

// ── Song form ──────────────────────────────────────────────────────────────
const FIELDS = { title: 'f-title', key: 'f-key', time: 'f-time', fTranspose: 'f-ftranspose', language: 'f-language', artist: 'f-artist', details: 'f-details', notes: 'f-notes', youtube: 'f-youtube', chart: 'f-chart' };

function openAddForm() {
  if (!canAdd()) { showToast('You do not have permission to add songs.'); return; }
  editingId = null;
  qs('#song-modal-title').textContent = 'Add Song';
  qs('#song-form').reset();
  qsa('.field__error').forEach(el => el.textContent = '');
  qsa('.field__input').forEach(el => el.classList.remove('is-invalid'));
  qs('#song-form-error').hidden = true;
  qs('#song-modal').showModal();
  qs('#f-title').focus();
}

// Make sure a <select> can show an arbitrary stored value (add it if missing)
function ensureSelectHasValue(sel, value) {
  if (!sel || !value) return;
  const exists = Array.from(sel.options).some(o => o.value === value);
  if (!exists) sel.insertAdjacentHTML('beforeend', `<option value="${value}">${value}</option>`);
}

function openEditForm(id) {
  if (!canEdit()) { showToast('You do not have permission to edit songs.'); return; }
  const s = allSongs.find(x => x.id === id);
  if (!s) return;
  editingId = id;
  qs('#song-modal-title').textContent = 'Edit Song';
  Object.entries(FIELDS).forEach(([k, fid]) => {
    const el = qs(`#${fid}`);
    const val = s[k === 'time' ? 'timeSignature' : k] || '';
    // For dropdowns, make sure the stored value is an available option
    if (el.tagName === 'SELECT') ensureSelectHasValue(el, val);
    el.value = val;
  });
  qsa('.field__error').forEach(el => el.textContent = '');
  qsa('.field__input').forEach(el => el.classList.remove('is-invalid'));
  qs('#song-form-error').hidden = true;
  qs('#song-modal').showModal();
}

function validateDraft(d) {
  const e = {};
  if (!isNonEmpty(d.title))         e.title      = 'Required.';
  if (!isNonEmpty(d.key))           e.key        = 'Required.';
  else if (!KEY_REGEX.test(d.key))  e.key        = 'Invalid format (e.g. G, Bm, F#).';
  if (!isNonEmpty(d.timeSignature)) e.time       = 'Required.';
  if (isNonEmpty(d.fTranspose) && !KEY_REGEX.test(d.fTranspose)) e.fTranspose = 'Invalid format.';
  if (isNonEmpty(d.youtube)) { try { new URL(d.youtube); } catch { e.youtube = 'Enter a valid URL.'; } }
  return e;
}

qs('#btn-cancel-song').addEventListener('click', () => { qs('#song-modal').close(); editingId = null; });

qs('#song-form').addEventListener('submit', async e => {
  e.preventDefault();
  qsa('.field__error').forEach(el => el.textContent = '');
  qsa('.field__input').forEach(el => el.classList.remove('is-invalid'));

  const draft = {
    title:         qs('#f-title').value.trim(),
    key:           qs('#f-key').value.trim(),
    timeSignature: qs('#f-time').value.trim(),
    fTranspose:    qs('#f-ftranspose').value.trim() || null,
    language:      qs('#f-language').value.trim()   || null,
    artist:        qs('#f-artist').value.trim()     || null,
    details:       qs('#f-details').value.trim()    || null,
    notes:         qs('#f-notes').value.trim()      || null,
    youtube:       qs('#f-youtube').value.trim()    || null,
    chart:         buildChart(qs('#f-chart').value) || null,
  };

  const errs = validateDraft(draft);
  if (Object.keys(errs).length) {
    const idMap = { title: 'f-title', key: 'f-key', time: 'f-time', fTranspose: 'f-ftranspose', youtube: 'f-youtube' };
    Object.entries(errs).forEach(([k, msg]) => {
      const errEl = qs(`#err-${k === 'time' ? 'time' : k}`);
      if (errEl) errEl.textContent = msg;
      const inp = idMap[k] ? qs(`#${idMap[k]}`) : null;
      if (inp) inp.classList.add('is-invalid');
    });
    const el = qs('#song-form-error');
    el.textContent = 'Please fix the highlighted field(s): ' + Object.keys(errs).join(', ') + '.';
    el.hidden = false;
    return;
  }

  const btn = qs('#btn-save-song');
  btn.disabled = true; btn.textContent = 'Saving…';
  qs('#song-form-error').hidden = true;
  try {
    const ts = firebase.firestore.FieldValue.serverTimestamp();
    if (editingId) {
      await db.collection('songs').doc(editingId).update({ ...draft, updatedAt: ts });
      showToast('Song updated.');
    } else {
      await db.collection('songs').add({ ...draft, createdAt: ts, updatedAt: ts });
      showToast('Song added.');
    }
    qs('#song-modal').close(); editingId = null;
  } catch (err) {
    const el = qs('#song-form-error');
    el.textContent = `Save failed: ${err.message}. Your changes have not been lost.`;
    el.hidden = false;
  } finally { btn.disabled = false; btn.textContent = 'Save'; }
});

// ── Delete ─────────────────────────────────────────────────────────────────
async function confirmDelete(id) {
  if (!canDelete()) { showToast('You do not have permission to delete songs.'); return; }
  const s = allSongs.find(x => x.id === id);
  if (!s || !(await showConfirm(`Delete "${s.title}"?`, 'Delete', true))) return;
  try { await db.collection('songs').doc(id).delete(); showToast('Song deleted.'); }
  catch (err) { showToast(`Delete failed: ${err.message}`); }
}

// ── Show / hide songs toggle ─────────────────────────────────────────────────
qs('#btn-show-songs').addEventListener('click', () => setSongsVisible(!songsVisible));

// ── Add / Import buttons (wired once; shown/hidden by permissions) ──────────
qs('#btn-add-song').addEventListener('click', openAddForm);
qs('#btn-import-song').addEventListener('click', openImportDialog);

// ── Search ─────────────────────────────────────────────────────────────────
qs('#search-input').addEventListener('input', e => {
  searchQuery = e.target.value;
  // Searching auto-reveals the list; clearing it does not force-hide
  if (searchQuery.trim() && !songsVisible) { setSongsVisible(true); return; }
  applyFilters();
});

// ── Import songs (CSV / Excel / pasted text) ────────────────────────────────
const IMPORT_FIELDS = ['title','key','timesignature','ftranspose','language','artist','details','notes','youtube','chart'];
let importParsed = []; // [{ data:{...}, valid:bool, error:'' }]

function openImportDialog() {
  if (!canAdd()) { showToast('You do not have permission to add songs.'); return; }
  qs('#import-preview').hidden = true;
  qs('#import-rows').innerHTML = '';
  qs('#import-summary').textContent = '';
  qs('#import-error').hidden = true;
  qs('#import-filename').textContent = '';
  const pasteBox = qs('#import-paste');
  if (pasteBox) pasteBox.value = '';
  qs('#btn-import-confirm').disabled = true;
  importParsed = [];
  qs('#import-modal').showModal();
}
qs('#btn-import-close').addEventListener('click', () => qs('#import-modal').close());
qs('#btn-import-cancel').addEventListener('click', () => qs('#import-modal').close());

// Normalise a header name → our canonical field key
function normaliseHeader(h) {
  const k = (h || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  // map a few friendly aliases
  if (k === 'timesig' || k === 'time' || k === 'timesignature') return 'timesignature';
  if (k === 'femalekey' || k === 'ftranspose' || k === 'femaletranspose') return 'ftranspose';
  return k;
}

// Turn an array-of-arrays (rows) into validated song objects
function buildFromRows(rows) {
  if (!rows.length) return [];
  const headers = rows[0].map(normaliseHeader);
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every(c => String(c ?? '').trim() === '')) continue; // skip blank lines
    const rec = {};
    headers.forEach((h, idx) => {
      if (IMPORT_FIELDS.includes(h)) rec[h] = String(row[idx] ?? '').trim();
    });
    const data = {
      title:         rec.title || '',
      key:           rec.key || '',
      timeSignature: rec.timesignature || '',
      fTranspose:    rec.ftranspose || null,
      language:      rec.language || null,
      artist:        rec.artist || null,
      details:       rec.details || null,
      notes:         rec.notes || null,
      youtube:       rec.youtube || null,
      chart:         rec.chart || null,
    };
    // validate
    let error = '';
    if (!isNonEmpty(data.title)) error = 'missing title';
    else if (!isNonEmpty(data.key)) error = 'missing key';
    else if (!KEY_REGEX.test(data.key)) error = 'bad key format';
    else if (!isNonEmpty(data.timeSignature)) error = 'missing time signature';
    else if (isNonEmpty(data.fTranspose) && !KEY_REGEX.test(data.fTranspose)) error = 'bad female-key format';
    out.push({ data, valid: !error, error });
  }
  return out;
}

// Split pasted text into rows, auto-detecting tab / comma / semicolon
function parseDelimited(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter(l => l.length);
  if (!lines.length) return [];
  // detect delimiter from the header line
  const header = lines[0];
  const delim = header.includes('\t') ? '\t' : (header.includes(';') ? ';' : ',');
  return lines.map(line => line.split(delim).map(c => c.trim()));
}

function renderImportPreview() {
  const wrap = qs('#import-rows');
  const valid = importParsed.filter(r => r.valid).length;
  const total = importParsed.length;
  qs('#import-summary').textContent = `${total} row(s) found · ${valid} valid · ${total - valid} will be skipped.`;
  wrap.innerHTML = importParsed.map(r => {
    const d = r.data;
    if (r.valid) {
      return `<div class="import-row import-row--ok">
        <span class="import-row__title">${d.title}</span>
        <span class="import-row__detail">${d.key} · ${d.timeSignature}${d.language ? ' · ' + d.language : ''}</span>
      </div>`;
    }
    return `<div class="import-row import-row--bad">
      <span class="import-row__title">${d.title || '(no title)'}</span>
      <span class="import-row__err">⚠ ${r.error}</span>
    </div>`;
  }).join('');
  qs('#import-preview').hidden = false;
  qs('#btn-import-confirm').disabled = valid === 0;
  qs('#import-error').hidden = true;
}

// Parse a plain-text document (txt/docx/pdf extracted text) with labelled
// fields at the top and a chords/lyrics body below. Returns one song object.
function buildFromDocument(text) {
  const lines = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const rec = { title:'', key:'', timeSignature:'', fTranspose:null, language:null, artist:null, details:null, notes:null, youtube:null, chart:null };

  // Field label aliases → our keys
  const labelMap = {
    title: 'title', song: 'title', name: 'title',
    artist: 'artist', by: 'artist', author: 'artist', composer: 'artist',
    key: 'key',
    time: 'timeSignature', timesignature: 'timeSignature', timesig: 'timeSignature', meter: 'timeSignature',
    language: 'language', lang: 'language',
    ftranspose: 'fTranspose', femalekey: 'fTranspose', female: 'fTranspose',
    details: 'details', scripture: 'details', reference: 'details',
    notes: 'notes', note: 'notes',
    youtube: 'youtube', video: 'youtube', link: 'youtube',
  };

  let i = 0;
  // Read labelled lines until we hit a blank line or a non-labelled line
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') { i++; break; } // blank line ends the header block
    const m = line.match(/^\s*([A-Za-z ]+?)\s*[:\-]\s*(.+)$/);
    if (!m) { break; } // first non-labelled line → body starts here
    const label = m[1].trim().toLowerCase().replace(/\s+/g, '');
    const value = m[2].trim();
    const field = labelMap[label];
    if (field) rec[field] = value;
    // if the label isn't recognised, treat it as the start of the body
    else { break; }
  }

  // Everything from line i onwards is the chords/lyrics chart
  const body = lines.slice(i).join('\n').trim();
  if (body) rec.chart = body;

  // If no explicit title label, use the first non-empty line as the title
  if (!rec.title) {
    const firstLine = lines.find(l => l.trim());
    if (firstLine) rec.title = firstLine.trim();
  }

  // Validate (same rules as rows)
  let error = '';
  if (!isNonEmpty(rec.title)) error = 'missing title';
  else if (!isNonEmpty(rec.key)) error = 'missing key';
  else if (!KEY_REGEX.test(rec.key)) error = 'bad or missing key (e.g. G, Bm, F#)';
  else if (!isNonEmpty(rec.timeSignature)) error = 'missing time signature';
  else if (isNonEmpty(rec.fTranspose) && !KEY_REGEX.test(rec.fTranspose)) error = 'bad female-key format';
  return [{ data: rec, valid: !error, error }];
}

// Detect whether pasted text uses VerseView inline chords glued to words,
// e.g. "Fnandi Cnandi Amen daivaGmme". Heuristic: many words start with a
// capital-letter chord token immediately followed by lowercase letters.
function looksLikeInlineChords(text) {
  // A capital chord root (A–G, optional accidental/quality) immediately followed
  // by a lowercase letter — anywhere, including mid-word (e.g. "LokeAnjanen").
  const glued = /[A-G](?:#|b)?(?:maj|min|aug|dim|sus|add|m)?(?:\d{1,2})?(?=[a-z])/g;
  const matches = (text.match(glued) || []).length;
  return matches >= 4;
}

// Convert VerseView inline-chord text → chords-above-lyrics chart.
// VerseView embeds chords MID-WORD (e.g. "daivaGmme" = daiva + Gm + me), so we
// scan the whole stream and split out chord tokens wherever they appear.
function convertInlineChords(text) {
  // Chord token: capital root A–G, optional accidental, quality, number, bass.
  // Anchored so a capital letter that begins a chord is recognised anywhere.
  const CHORD = /[A-G](?:#|b)?(?:maj|min|aug|dim|sus|add|m)?(?:7|9|11|13|6|5|4|2)?(?:\/[A-G](?:#|b)?)?/y;
  const WRAP = 46;

  // Preserve meaningful phrase breaks: VerseView uses runs of 2+ spaces (or
  // existing newlines) between phrases. Convert those to a marker, then
  // collapse the rest of the whitespace.
  let s = String(text)
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]{2,}/g, '\n')   // 2+ spaces = phrase break
    .replace(/[ \t]+/g, ' ')
    .trim();

  // Build an ordered list of events: {type:'chord', text} | {type:'lyric', text} | {type:'section', text}
  const events = [];
  let i = 0;
  let lyricBuf = '';
  const pushLyric = () => { if (lyricBuf) { events.push({ type: 'lyric', text: lyricBuf }); lyricBuf = ''; } };

  while (i < s.length) {
    const ch = s[i];

    // Phrase break (from a run of spaces or a newline) → line break event
    if (ch === '\n') {
      pushLyric();
      events.push({ type: 'break' });
      i++;
      continue;
    }

    // Section markers: a digit optionally in parentheses at a boundary
    const secMatch = s.slice(i).match(/^\(?(\d)\)?(?=\s|\n|$)/);
    if (secMatch && (i === 0 || s[i-1] === ' ' || s[i-1] === '\n')) {
      pushLyric();
      events.push({ type: 'section', text: secMatch[1] });
      i += secMatch[0].length;
      continue;
    }

    // Try to match a chord starting at a capital A–G
    if (ch >= 'A' && ch <= 'G') {
      CHORD.lastIndex = i;
      const m = CHORD.exec(s);
      if (m && m[0]) {
        // Heuristic: a capital A–G followed by lowercase that forms a word is a
        // chord only if the capital truly starts a chord token. VerseView always
        // glues real chords, so accept the match.
        pushLyric();
        events.push({ type: 'chord', text: m[0] });
        i += m[0].length;
        continue;
      }
    }
    lyricBuf += ch;
    i++;
  }
  pushLyric();

  // Now lay out: walk events, placing chords above the lyric column where they occur
  const out = [];
  let chordLine = '';
  let lyricLine = '';
  const flush = () => {
    if (lyricLine.trim() || chordLine.trim()) {
      if (chordLine.trim()) out.push(chordLine.replace(/\s+$/, ''));
      out.push(lyricLine.replace(/\s+$/, '') || ' ');
    }
    chordLine = ''; lyricLine = '';
  };

  events.forEach(ev => {
    if (ev.type === 'break') {
      flush();
      return;
    }
    if (ev.type === 'section') {
      flush();
      out.push('');
      out.push(`[Verse ${ev.text}]`);
      return;
    }
    if (ev.type === 'chord') {
      // place chord at current lyric cursor
      const col = lyricLine.length;
      while (chordLine.length < col) chordLine += ' ';
      // ensure a gap after the previous chord
      if (chordLine.length > col) chordLine += ' ';
      chordLine += ev.text + ' ';
      return;
    }
    // lyric text
    let txt = ev.text;
    while (txt.length) {
      const space = WRAP - lyricLine.length;
      if (space <= 0) { flush(); continue; }
      lyricLine += txt.slice(0, space);
      txt = txt.slice(space);
      if (txt.length) flush();
    }
  });
  flush();

  // Trim one leading space that can appear on wrapped lyric lines
  return out
    .map(l => (l.startsWith(' ') && !isChordLine(l) ? l.replace(/^ +/, '') : l))
    .join('\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Decide how to build the stored chart: run the VerseView-aware normaliser on
// the single Chords & Lyrics paste field. There is no separate
// lyrics-without-chords path any more.
function buildChart(chordsText) {
  const hasChords = chordsText && chordsText.trim();
  if (hasChords) return normaliseChart(chordsText);
  return null;
}

// Normalise a pasted chart into clean chords-above-lyrics layout.
// If the text is already in proper chords-above-lyrics format (alternating
// chord lines and lyric lines), return it as-is. Only apply conversion for
// VerseView glued inline chords.
function normaliseChart(text) {
  if (!text || !text.trim()) return text;

  // If it looks like inline glued chords (very few newlines, chords embedded
  // in words), run the inline converter.
  if (looksLikeInlineChords(text) && (text.match(/\n/g) || []).length < 4) {
    return convertInlineChords(text);
  }

  // Otherwise the text is already in a readable chord-above-lyrics format —
  // return it exactly as pasted, preserving all spacing and line breaks.
  return text.replace(/\r\n?/g, '\n');
}

// Smart parser for pasted song content (VerseView-style or generic chord sheet).
// Detects title + optional labelled fields, keeps chords/lyrics as the chart.
function buildFromPastedSong(text) {
  let raw = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // If VerseView glued the chords into the words, convert to a proper
  // chords-above-lyrics chart first.
  if (looksLikeInlineChords(raw)) {
    const chart = convertInlineChords(raw);
    // Try to grab a title: VerseView often has none, so use first lyric word group.
    const firstLyric = (chart.split('\n').find(l => l.trim() && !isChordLine(l) && !/^\[/.test(l)) || '').trim();
    const title = firstLyric.split(/\s+/).slice(0, 5).join(' ') || 'Untitled song';
    // Detect key from first chord token
    let key = '';
    const firstChordLine = chart.split('\n').find(l => isChordLine(l));
    if (firstChordLine) {
      const km = firstChordLine.trim().split(/\s+/)[0].match(/^([A-G][#b]?m?)/);
      if (km) key = km[1];
    }
    const rec = {
      title, key: key || 'C', timeSignature: '4/4',
      fTranspose: null, language: 'Malayalam', artist: null,
      details: null, notes: null, youtube: null, chart,
    };
    let error = '';
    if (!KEY_REGEX.test(rec.key)) error = 'detected key looks invalid: ' + rec.key;
    return [{ data: rec, valid: !error, error }];
  }

  // Strip common VerseView noise lines (nav, share, ads, comments prompts)
  const noise = /^(home|search|share|facebook|twitter|whatsapp|print|download|comments?|related posts|tags?:|category:|posted on|leave a reply|verseview).*$/i;
  let lines = raw.split('\n').map(l => l.replace(/\u00a0/g, ' ').trimEnd());

  // Drop leading/trailing blank + noise lines
  lines = lines.filter(l => !noise.test(l.trim()));

  const rec = { title:'', key:'', timeSignature:'', fTranspose:null, language:null, artist:null, details:null, notes:null, youtube:null, chart:null };

  // Try labelled fields first (Title:, Key:, etc.)
  const labelMap = {
    title:'title', song:'title', name:'title',
    artist:'artist', by:'artist', author:'artist', composer:'artist', singer:'artist',
    key:'key', scale:'key',
    time:'timeSignature', timesignature:'timeSignature', timesig:'timeSignature', meter:'timeSignature', tempo:'notes',
    language:'language', lang:'language',
    youtube:'youtube', video:'youtube', link:'youtube',
  };
  let bodyStart = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === '') { if (rec.title) { bodyStart = i + 1; break; } else continue; }
    const m = lines[i].match(/^\s*([A-Za-z ]{2,20}?)\s*[:\-]\s*(.+)$/);
    if (m && labelMap[m[1].trim().toLowerCase().replace(/\s+/g,'')]) {
      rec[labelMap[m[1].trim().toLowerCase().replace(/\s+/g,'')]] = m[2].trim();
      bodyStart = i + 1;
    } else if (!rec.title) {
      // first meaningful non-label line = title
      rec.title = lines[i].trim();
      bodyStart = i + 1;
    } else {
      break;
    }
  }

  // Try to detect a key from the first chord line if not labelled
  const body = lines.slice(bodyStart).join('\n').trim();
  if (body) rec.chart = body;
  if (!rec.key) {
    const chordLine = lines.slice(bodyStart).find(l => isChordLine(l));
    if (chordLine) {
      const first = chordLine.trim().split(/\s+/)[0];
      const km = first.match(/^([A-G][#b]?m?)/);
      if (km) rec.key = km[1];
    }
  }
  // Default a time signature if none found (common worship default)
  if (!rec.timeSignature) rec.timeSignature = '4/4';

  // Validate
  let error = '';
  if (!isNonEmpty(rec.title)) error = 'could not detect a title (add a "Title:" line)';
  else if (!isNonEmpty(rec.key)) error = 'could not detect a key (add a "Key:" line)';
  else if (!KEY_REGEX.test(rec.key)) error = 'detected key looks invalid: ' + rec.key;
  return [{ data: rec, valid: !error, error }];
}

// Extract text from a .docx file (mammoth) or .pdf (pdf.js)
async function extractDocxText(file) {
  const buf = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer: buf });
  return result.value || '';
}
async function extractPdfText(file) {
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  let out = '';
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    // Group items by their vertical position to rebuild lines
    const rows = {};
    content.items.forEach(it => {
      const y = Math.round(it.transform[5]);
      (rows[y] = rows[y] || []).push({ x: it.transform[4], s: it.str });
    });
    Object.keys(rows).sort((a,b) => b - a).forEach(y => {
      const line = rows[y].sort((a,b) => a.x - b.x).map(o => o.s).join('');
      out += line + '\n';
    });
    out += '\n';
  }
  return out;
}

// Paste from VerseView → preview
qs('#btn-import-parse-paste').addEventListener('click', () => {
  const text = qs('#import-paste').value;
  if (!text.trim()) { showToast('Paste a song first.'); return; }
  qs('#import-error').hidden = true;
  try {
    importParsed = buildFromPastedSong(text);
    renderImportPreview();
  } catch (ex) {
    console.error(ex);
    qs('#import-error').textContent = 'Could not parse the pasted song.';
    qs('#import-error').hidden = false;
    qs('#import-preview').hidden = false;
  }
});

// File → preview (routes by extension)
qs('#btn-import-file').addEventListener('click', () => qs('#import-file-input').click());
qs('#import-file-input').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  qs('#import-filename').textContent = file.name;
  qs('#import-error').hidden = true;
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith('.csv') || file.type === 'text/csv') {
      importParsed = buildFromRows(parseDelimited(await file.text()));
    } else if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      importParsed = buildFromRows(XLSX.utils.sheet_to_json(ws, { header: 1, blankrows: false, defval: '' }));
    } else if (name.endsWith('.txt')) {
      importParsed = buildFromDocument(await file.text());
    } else if (name.endsWith('.docx')) {
      importParsed = buildFromDocument(await extractDocxText(file));
    } else if (name.endsWith('.pdf')) {
      importParsed = buildFromDocument(await extractPdfText(file));
    } else if (name.endsWith('.doc')) {
      throw new Error('Old .doc files are not supported — please save as .docx or .txt.');
    } else {
      throw new Error('Unsupported file type.');
    }

    if (!importParsed.length) {
      qs('#import-error').textContent = 'No songs found in the file.';
      qs('#import-error').hidden = false;
      qs('#import-preview').hidden = false;
      return;
    }
    renderImportPreview();
  } catch (ex) {
    console.error(ex);
    qs('#import-error').textContent = 'Could not read the file: ' + (ex.message || ex);
    qs('#import-error').hidden = false;
    qs('#import-preview').hidden = false;
  } finally {
    e.target.value = '';
  }
});

// Confirm → write valid songs to Firestore (batched)
qs('#btn-import-confirm').addEventListener('click', async () => {
  if (!canAdd()) { showToast('You do not have permission to add songs.'); return; }
  const valid = importParsed.filter(r => r.valid);
  if (!valid.length) return;
  // Language chosen via the radio buttons applies to all imported songs
  const langRadio = document.querySelector('input[name="import-lang"]:checked');
  const importLang = langRadio ? langRadio.value : null;
  const btn = qs('#btn-import-confirm');
  btn.disabled = true; btn.textContent = 'Importing…';
  try {
    const ts = firebase.firestore.FieldValue.serverTimestamp();
    // Firestore batches cap at 500 ops; chunk to be safe
    const chunks = [];
    for (let i = 0; i < valid.length; i += 400) chunks.push(valid.slice(i, i + 400));
    for (const chunk of chunks) {
      const batch = db.batch();
      chunk.forEach(r => {
        const ref = db.collection('songs').doc();
        // Force the chosen language (fallback to any language already in the row)
        const data = { ...r.data, language: importLang || r.data.language || null };
        batch.set(ref, { ...data, createdAt: ts, updatedAt: ts });
      });
      await batch.commit();
    }
    qs('#import-modal').close();
    showToast(`Imported ${valid.length} song(s).`);
  } catch (ex) {
    console.error(ex);
    qs('#import-error').textContent = 'Import failed: ' + (ex.message || ex);
    qs('#import-error').hidden = false;
  } finally {
    btn.disabled = false; btn.textContent = 'Import valid songs';
  }
});

// ── Shared background image ──────────────────────────────────────────────────
// Stored in Firestore at config/appearance → { backgroundUrl }
// Applied live for everyone via onSnapshot. Uploads go to Firebase Storage.

const DEFAULT_BG = 'default-bg.svg'; // shipped in the repo, shown faded

function applyBackground(url) {
  const img = url || DEFAULT_BG;
  document.body.style.setProperty('--bg-image', `url("${img}")`);
  document.body.classList.add('has-bg');
}

// ── Theme colour ─────────────────────────────────────────────────────────────
// Preset palette: [name, main, light, tint]
const THEME_PALETTE = [
  ['Forest Green', '#2d5016', '#3d6b20', '#eaf2e3'],
  ['Deep Teal',    '#0f5257', '#13716e', '#e0f0ef'],
  ['Royal Blue',   '#1e3a8a', '#2b4fc0', '#e4e9f7'],
  ['Indigo',       '#3730a3', '#4f46c4', '#e8e6f7'],
  ['Plum',         '#6b21a8', '#8b2fc9', '#f1e6f8'],
  ['Maroon',       '#7f1d1d', '#a32626', '#f7e4e4'],
  ['Rust',         '#9a3412', '#c2410c', '#f8e7df'],
  ['Charcoal',     '#334155', '#475569', '#e6eaef'],
  ['Burgundy',     '#881337', '#a81b4a', '#f7e3ea'],
  ['Ocean',        '#155e75', '#1b7f9e', '#e0eef2'],
];
const DEFAULT_THEME = THEME_PALETTE[0];

function applyTheme(main) {
  const t = THEME_PALETTE.find(p => p[1] === main) || DEFAULT_THEME;
  document.documentElement.style.setProperty('--color-green',       t[1]);
  document.documentElement.style.setProperty('--color-green-light', t[2]);
  document.documentElement.style.setProperty('--color-green-tint',  t[3]);
}

// Live-sync background + theme for all users
db.collection('config').doc('appearance').onSnapshot(
  snap => {
    const d = snap.exists ? snap.data() : {};
    applyBackground(d.backgroundUrl || '');
    applyTheme(d.themeColor || DEFAULT_THEME[1]);
    renderThemeSwatches(d.themeColor || DEFAULT_THEME[1]);
  },
  err => console.error('appearance listener error:', err)
);

// Theme dialog
qs('#menu-theme').addEventListener('click', () => {
  qs('#settings-modal').close();
  qs('#theme-status').textContent = '';
  qs('#theme-modal').showModal();
});
qs('#btn-theme-close').addEventListener('click', () => qs('#theme-modal').close());

function renderThemeSwatches(current) {
  const wrap = qs('#theme-swatches');
  if (!wrap) return;
  wrap.innerHTML = THEME_PALETTE.map(p =>
    `<button class="theme-swatch${p[1] === current ? ' is-active' : ''}" title="${p[0]}" data-color="${p[1]}" style="background:${p[1]}"></button>`
  ).join('');
  qsa('.theme-swatch', wrap).forEach(sw => {
    sw.addEventListener('click', async () => {
      if (!isAdmin()) { showToast('Only admins can change the theme.'); return; }
      const color = sw.dataset.color;
      applyTheme(color);              // instant local feedback
      renderThemeSwatches(color);
      qs('#theme-status').textContent = 'Saving…';
      try {
        await ensureAnonAuthForSunday();
        await db.collection('config').doc('appearance').set({ themeColor: color }, { merge: true });
        qs('#theme-status').textContent = 'Theme updated for everyone.';
        showToast('Theme colour updated.');
      } catch (ex) {
        console.error(ex);
        qs('#theme-status').textContent = 'Could not save: ' + (ex.message || ex);
      }
    });
  });
}

// Trigger the hidden file picker (button lives in the Settings → Appearance section)
qs('#btn-bg-upload').addEventListener('click', () => qs('#bg-file-input').click());

// Handle the chosen file → upload to Storage → save URL to Firestore
qs('#bg-file-input').addEventListener('change', async e => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  if (!isAdmin()) { showToast('Only admins can change the background.'); return; }
  if (!file.type.startsWith('image/')) { qs('#bg-status').textContent = 'Please choose an image file.'; return; }
  if (file.size > 8 * 1024 * 1024) { qs('#bg-status').textContent = 'Image too large (max 8 MB).'; return; }

  const status = qs('#bg-status');
  status.textContent = 'Uploading…';
  try {
    const ref = storage.ref().child('backgrounds/current-' + Date.now() + '-' + file.name);
    const task = await ref.put(file);
    const url  = await task.ref.getDownloadURL();
    await db.collection('config').doc('appearance').set({ backgroundUrl: url }, { merge: true });
    status.textContent = 'Background updated!';
    showToast('Background updated.');
  } catch (ex) {
    console.error(ex);
    status.textContent = 'Upload failed: ' + (ex.message || ex);
  } finally {
    e.target.value = ''; // reset so same file can be re-picked
  }
});

// Remove the background (reset to default paper)
qs('#btn-bg-remove').addEventListener('click', async () => {
  if (!isAdmin()) { showToast('Only admins can change the background.'); return; }
  qs('#bg-status').textContent = 'Removing…';
  try {
    await db.collection('config').doc('appearance').set({ backgroundUrl: '' }, { merge: true });
    qs('#bg-status').textContent = 'Background removed.';
    showToast('Background removed.');
  } catch (ex) {
    console.error(ex);
    qs('#bg-status').textContent = 'Could not remove: ' + (ex.message || ex);
  }
});

