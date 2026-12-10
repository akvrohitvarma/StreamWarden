import { $, $$, api, post, esc, renderPag } from './utils.js';
import { state } from './state.js';
import { isTvFav, toggleFavTv } from './favorites.js';
import { playInBrowser, stopPlayer } from './player.js';

export async function loadTvGenres() {
  const r = await api('/api/tv_genres');
  if (!r.ok) return;
  const sel = $('#tv-genre');
  sel.innerHTML = '<option value="*">All</option>';
  r.data.forEach(g => { sel.innerHTML += `<option value="${g.id}">${esc(g.title)}</option>`; });
  loadTv();
}

export function tvGenreChange() {
  state.tvGenre = $('#tv-genre').value;
  state.tvPage = 1;
  state.tvSearchQuery = '';
  $('#tv-search-input').value = '';
  $('#tv-clear-search').style.display = 'none';
  loadTv();
}

export async function loadTv() {
  $('#tv-list').innerHTML = '<div class="empty">Loading...</div>';
  let url = `/api/tv?genre=${state.tvGenre}&page=${state.tvPage}`;
  if (state.tvSearchQuery) url += `&search=${encodeURIComponent(state.tvSearchQuery)}`;
  const r = await api(url);
  if (!r.ok || !r.data || !r.data.data || !r.data.data.length) {
    $('#tv-list').innerHTML = state.tvSearchQuery
      ? '<div class="empty">No channels found for "' + esc(state.tvSearchQuery) + '"</div>'
      : '<div class="empty">No channels.</div>';
    $('#tv-pag').innerHTML = '';
    return;
  }
  const d = r.data;
  const total = parseInt(d.total_items || 0);
  const per = Math.max(parseInt(d.max_page_items || 14), 1);
  state.tvTotalPages = Math.max(1, Math.ceil(total / per));
  $('#tv-title').textContent = state.tvSearchQuery
    ? `Live TV — "${esc(state.tvSearchQuery)}" (${total})`
    : `Live TV (${total} channels)`;

  const el = $('#tv-list');
  el.innerHTML = '';
  d.data.forEach(ch => {
    const div = document.createElement('div');
    div.className = 'card';
    div.dataset.chId = ch.id || '';
    const isFavCh = isTvFav(ch.id || ch.number || '');
    div.innerHTML = `<div class="ch-num">${esc(String(ch.number || ''))}</div>
      <div class="info"><div class="title">${esc(ch.name || '?')}</div><div class="epg-info" id="epg-${ch.id || ''}"></div></div>
      <div class="actions">
        <button class="btn-fav ${isFavCh ? 'active' : ''}" data-action="fav-tv">★</button>
        <button class="btn btn-success btn-sm" data-action="play-tv">▶ Play</button>
        <button class="btn btn-dim btn-sm" data-action="vlc-tv">VLC</button>
      </div>`;
    div.querySelector('[data-action="fav-tv"]').addEventListener('click', e => {
      e.stopPropagation();
      toggleFavTv(e.currentTarget, String(ch.id||''), ch.name||'', ch.cmd||'', String(ch.number||''));
    });
    div.querySelector('[data-action="play-tv"]').addEventListener('click', () => {
      playTvChannel(ch.cmd || '', ch.name || 'Channel', ch.id);
    });
    div.querySelector('[data-action="vlc-tv"]').addEventListener('click', e => {
      e.stopPropagation();
      playTvVlc(ch.cmd || '', ch.name || 'Channel');
    });
    el.appendChild(div);
  });
  renderPag('#tv-pag', state.tvPage, state.tvTotalPages, p => { state.tvPage = p; loadTv(); });
  fetchEpgForPage(d.data);
}

export async function playTvChannel(cmd, name, channelId) {
  const r = await post('/api/tv_play', {cmd, name});
  if (!r.ok) {
    alert('Error: ' + (r.error || 'Failed to get stream'));
    return;
  }
  if (r.url) {
    playInBrowser(r.url, name, channelId, r.hevc || false);
  }
}

async function playTvVlc(cmd, name) {
  const r = await post('/api/tv_play', {cmd, name, vlc: true});
  if (!r.ok) {
    alert('Error: ' + (r.error || 'Failed to get stream'));
    return;
  }
  if (r.player === 'vlc') return;
  if (r.player === 'none') alert('VLC path not set. Configure it in Settings.');
}

export function doTvSearch() {
  const q = $('#tv-search-input').value.trim();
  if (!q) return;
  state.tvSearchQuery = q;
  state.tvPage = 1;
  $('#tv-clear-search').style.display = 'inline-block';
  loadTv();
}

export function clearTvSearch() {
  state.tvSearchQuery = '';
  state.tvPage = 1;
  $('#tv-search-input').value = '';
  $('#tv-clear-search').style.display = 'none';
  loadTv();
}


async function fetchEpgForPage(channels) {
  for (const ch of channels) {
    if (ch.id) fetchEpgForChannel(ch.id);
  }
}

async function fetchEpgForChannel(channelId) {
  const epgEl = $(`#epg-${channelId}`);
  if (!epgEl) return;
  try {
    const r = await api(`/api/epg/${channelId}`);
    if (!r.ok || !r.programs || r.programs.length === 0) {
      epgEl.innerHTML = '<span class="epg-next">No EPG data</span>';
      return;
    }
    const now = r.programs[0];
    const next = r.programs.length > 1 ? r.programs[1] : null;
    let html = `<span class="epg-now">Now: ${esc(now.name)}`;
    if (now.t_time && now.t_time_to) html += ` (${esc(now.t_time)}–${esc(now.t_time_to)})`;
    html += '</span>';
    if (next) {
      html += `<br><span class="epg-next">Next: ${esc(next.name)}`;
      if (next.t_time) html += ` (${esc(next.t_time)})`;
      html += '</span>';
    }
    epgEl.innerHTML = html;
  } catch(e) {
    epgEl.innerHTML = '';
  }
}
