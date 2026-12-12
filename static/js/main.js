import { $, $$, post, debounce, getPref, setPref, openModal } from './utils.js';
import { state } from './state.js';
import { loadCategories, vodCatChange, vodSortChange, loadRecent, doSearch } from './vod.js';
import { loadTvGenres, tvGenreChange, doTvSearch, clearTvSearch, channelStep } from './tv.js';
import { loadFavoritesCache, switchFavTab, loadFavorites } from './favorites.js';
import { loadHistory, clearHistory } from './history.js';
import { loadDownloads, clearFinishedDownloads } from './downloads.js';
import { loadSettings, loadPortalSwitcher } from './settings.js';
import { backFromDetail } from './detail.js';
import { stopPlayer } from './player.js';

let _shortcutModal = null;
const SHORTCUTS = [
  { keys: ['/'], desc: 'Focus search' },
  { keys: ['↑', '↓'], desc: 'Previous / next channel (Live TV)' },
  { keys: ['Space'], desc: 'Play / pause' },
  { keys: ['F'], desc: 'Fullscreen player' },
  { keys: ['Esc'], desc: 'Stop player / close dialog' },
  { keys: ['?'], desc: 'Show this help' },
];

function toggleShortcuts() {
  if (_shortcutModal) { _shortcutModal.close(); _shortcutModal = null; return; }
  const rows = SHORTCUTS.map(s =>
    `<div class="sc-row"><span class="sc-desc">${s.desc}</span>`
    + `<span class="sc-keys">${s.keys.map(k => `<span class="sc-key">${k}</span>`).join('')}</span></div>`
  ).join('');
  _shortcutModal = openModal(`<div class="modal-title">Keyboard Shortcuts</div><div class="sc-list">${rows}</div>`);
  const orig = _shortcutModal.close;
  _shortcutModal.close = () => { orig(); _shortcutModal = null; };
  _shortcutModal.backdrop.addEventListener('click', e => { if (e.target === _shortcutModal.backdrop) _shortcutModal = null; });
}

function applyTheme(theme) {
  if (theme === 'light') document.documentElement.setAttribute('data-theme', 'light');
  else document.documentElement.removeAttribute('data-theme');
  const btn = $('#theme-toggle');
  if (btn) btn.textContent = theme === 'light' ? '☀️' : '🌙';
}

function toggleTheme() {
  const next = getPref('theme', 'dark') === 'light' ? 'dark' : 'light';
  setPref('theme', next);
  applyTheme(next);
}

function nav(page) {
  state.currentPage = page;
  $$('#main .page').forEach(p => p.classList.remove('active'));
  $(`#page-${page}`).classList.add('active');
  $$('#sidebar nav a').forEach(a => a.classList.toggle('active', a.dataset.page === page));
  if (page === 'downloads') loadDownloads();
  if (page === 'favorites') loadFavorites();
  if (page === 'history') loadHistory();
  if (page === 'recent') loadRecent();
}

async function connect() {
  $('#conn-status').textContent = '● Connecting...';
  $('#conn-status').className = 'status';
  const r = await post('/api/connect', {});
  if (r.ok) {
    $('#conn-status').textContent = '● Connected';
    $('#conn-status').className = 'status ok';
    $('#user-name').textContent = r.profile.fname || '';
    $('#user-mac').textContent = 'MAC: ' + (r.profile.mac || '');
    const rawExp = (r.profile.expire || '').trim();
    let expLabel = rawExp;
    const d = parseExpiry(rawExp);
    if (d) {
      expLabel = d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
      const now = new Date(); now.setHours(0,0,0,0);
      const daysLeft = Math.ceil((d - now) / 86400000);
      if (daysLeft > 0) expLabel += ` (${daysLeft} day${daysLeft !== 1 ? 's' : ''} left)`;
      else if (daysLeft === 0) expLabel += ' (expires today)';
      else expLabel += ' (expired)';
    }
    $('#user-exp').textContent = 'Expires: ' + expLabel;
    loadCategories();
    loadTvGenres();
    loadFavoritesCache();
    loadPortalSwitcher();
  } else {
    $('#conn-status').textContent = '● Not connected';
    $('#conn-status').className = 'status';
    showConnError(r.error || 'Could not connect to the portal.');
  }
}

function parseExpiry(raw) {
  if (!raw) return null;
  // day-first with separators: 05/12/2027 or 05.12.2027 or 05-12-2027 (treat as DD/MM/YYYY)
  let m = raw.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/);
  if (m) {
    const d = new Date(+m[3], +m[2] - 1, +m[1]);
    if (!isNaN(d)) return d;
  }
  // ISO: 2027-12-05[...]
  m = raw.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) {
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (!isNaN(d)) return d;
  }
  // month-name formats: "December 5, 2027"
  const d = new Date(raw);
  return isNaN(d) ? null : d;
}

function showConnError(errMsg) {
  const noPortal = /portal|not configured|no portal|url/i.test(errMsg) && /configur|missing|no portal|required/i.test(errMsg);
  const title = noPortal ? 'No portal configured yet' : 'Can’t reach your portal';
  const body = noPortal
    ? 'Add your IPTV portal (URL + MAC address) to get started.'
    : 'Check the portal URL and MAC in Settings, then retry. The portal may also be temporarily down.';
  const host = $('#vod-list');
  if (host) {
    host.innerHTML = `<div class="conn-error">
      <div class="conn-error-icon">📡</div>
      <div class="conn-error-title">${title}</div>
      <div class="conn-error-msg">${body}</div>
      <div class="conn-error-detail"></div>
      <div class="conn-error-actions">
        <button class="btn btn-accent" id="ce-settings">Open Settings</button>
        <button class="btn btn-dim" id="ce-retry">Retry</button>
      </div></div>`;
    const det = host.querySelector('.conn-error-detail');
    if (det) det.textContent = errMsg || '';
    const s = document.getElementById('ce-settings');
    const rt = document.getElementById('ce-retry');
    if (s) s.onclick = () => nav('settings');
    if (rt) rt.onclick = () => connect();
  }
}

// expose to HTML onclick handlers
window.nav = nav;
window.vodCatChange = vodCatChange;
window.vodSortChange = vodSortChange;
window.tvGenreChange = tvGenreChange;
window.doTvSearch = doTvSearch;
window.clearTvSearch = clearTvSearch;
window.doSearch = doSearch;
window.switchFavTab = switchFavTab;
window.clearHistory = clearHistory;
window.clearFinishedDownloads = clearFinishedDownloads;
window.backFromDetail = backFromDetail;
window.stopPlayer = stopPlayer;
window.toggleTheme = toggleTheme;
window.toggleShortcuts = toggleShortcuts;

// keyboard shortcuts
function playerVisible() {
  const p = $('#tv-player');
  return p && p.style.display !== 'none';
}

document.addEventListener('keydown', e => {
  const tag = (e.target.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;

  if (e.key === 'Escape') {
    if (_shortcutModal) { _shortcutModal.close(); return; }
    if (typing) { e.target.blur(); return; }
    if (playerVisible()) stopPlayer();
    return;
  }
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

  if (e.key === '?') {
    e.preventDefault();
    toggleShortcuts();
    return;
  }
  if (e.key === '/') {
    e.preventDefault();
    if (state.currentPage === 'tv') $('#tv-search-input').focus();
    else if (state.currentPage === 'search') $('#search-input').focus();
    else { nav('search'); setTimeout(() => $('#search-input').focus(), 60); }
    return;
  }

  const video = $('#tv-video');
  if (e.key === ' ' && playerVisible() && video) {
    e.preventDefault();
    if (video.paused) video.play().catch(() => {}); else video.pause();
    return;
  }
  if ((e.key === 'f' || e.key === 'F') && playerVisible()) {
    if (document.fullscreenElement) document.exitFullscreen();
    else $('#tv-player').requestFullscreen();
    return;
  }
  if (state.currentPage === 'tv' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    channelStep(e.key === 'ArrowDown' ? 1 : -1);
  }
});

// live (debounced) search
const searchInput = $('#search-input');
if (searchInput) {
  searchInput.addEventListener('input', debounce(() => {
    if (searchInput.value.trim().length >= 2) doSearch();
  }, 400));
}
const tvSearchInput = $('#tv-search-input');
if (tvSearchInput) {
  tvSearchInput.addEventListener('input', debounce(() => {
    const q = tvSearchInput.value.trim();
    if (q.length >= 2) doTvSearch();
    else if (q.length === 0) clearTvSearch();
  }, 400));
}

// boot
applyTheme(getPref('theme', 'dark'));
connect();
loadSettings(connect);
