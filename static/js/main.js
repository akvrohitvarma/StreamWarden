import { $, $$, post } from './utils.js';
import { state } from './state.js';
import { loadCategories, vodCatChange, loadRecent, doSearch } from './vod.js';
import { loadTvGenres, tvGenreChange, doTvSearch, clearTvSearch } from './tv.js';
import { loadFavoritesCache, switchFavTab, loadFavorites } from './favorites.js';
import { loadHistory, clearHistory } from './history.js';
import { loadDownloads, clearFinishedDownloads } from './downloads.js';
import { loadSettings, loadPortalSwitcher } from './settings.js';
import { backFromDetail } from './detail.js';
import { stopPlayer } from './player.js';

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
    const rawExp = (r.profile.expire || '').substring(0, 10);
    let expLabel = rawExp;
    try {
      const d = new Date(rawExp + 'T00:00:00');
      if (!isNaN(d)) {
        expLabel = d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
        const now = new Date(); now.setHours(0,0,0,0);
        const daysLeft = Math.ceil((d - now) / 86400000);
        if (daysLeft > 0) expLabel += ` (${daysLeft} day${daysLeft !== 1 ? 's' : ''} left)`;
        else if (daysLeft === 0) expLabel += ' (expires today)';
        else expLabel += ' (expired)';
      }
    } catch(e) {}
    $('#user-exp').textContent = 'Expires: ' + expLabel;
    loadCategories();
    loadTvGenres();
    loadFavoritesCache();
    loadPortalSwitcher();
  } else {
    $('#conn-status').textContent = '● Failed: ' + (r.error || 'Unknown');
    $('#conn-status').className = 'status';
  }
}

// expose to HTML onclick handlers
window.nav = nav;
window.vodCatChange = vodCatChange;
window.tvGenreChange = tvGenreChange;
window.doTvSearch = doTvSearch;
window.clearTvSearch = clearTvSearch;
window.doSearch = doSearch;
window.switchFavTab = switchFavTab;
window.clearHistory = clearHistory;
window.clearFinishedDownloads = clearFinishedDownloads;
window.backFromDetail = backFromDetail;
window.stopPlayer = stopPlayer;

// boot
connect();
loadSettings(connect);
