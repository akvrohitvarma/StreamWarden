import { $, $$, api, post, esc, renderPag, toast, skeletonList, getPref, setPref } from './utils.js';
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
  $('#tv-list').innerHTML = skeletonList();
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
    if (state.tvPlayerChannel && String(state.tvPlayerChannel.id) === String(ch.id || '')) {
      div.classList.add('playing');
    }
    div.dataset.chId = ch.id || '';
    const isFavCh = isTvFav(ch.id || ch.number || '');
    div.innerHTML = `<div class="ch-num">${esc(String(ch.number || ''))}</div>
      <div class="info"><div class="title">${esc(ch.name || '?')}</div><div class="epg-info" id="epg-${ch.id || ''}"></div></div>
      <div class="actions">
        <button class="btn-fav ${isFavCh ? 'active' : ''}" data-action="fav-tv" title="${isFavCh ? 'Remove from favorites' : 'Add to favorites'}">★</button>
        <button class="btn btn-success btn-sm" data-action="play-tv" title="Play in browser">▶ Play</button>
        <button class="btn btn-dim btn-sm" data-action="vlc-tv" title="Open in VLC">VLC</button>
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
  renderResume();
}

window.addEventListener('sw-player-stopped', () => renderResume());

function renderResume() {
  const ph = $('#tv-panel-placeholder');
  if (!ph || state.tvPlayerChannel) return;
  let last = null;
  try { last = JSON.parse(getPref('lastCh', 'null')); } catch (e) {}
  if (!last || !last.cmd) {
    ph.textContent = 'Click a channel to start watching';
    return;
  }
  ph.innerHTML = '<div class="tv-resume">Last watched</div>';
  const btn = document.createElement('button');
  btn.className = 'btn btn-accent';
  btn.textContent = '▶ Resume ' + last.name;
  btn.addEventListener('click', () => playTvChannel(last.cmd, last.name, last.id));
  ph.appendChild(btn);
  const hint = document.createElement('div');
  hint.className = 'tv-resume-hint';
  hint.textContent = 'or click any channel on the left';
  ph.appendChild(hint);
}

export function channelStep(dir) {
  const cards = Array.from(document.querySelectorAll('#tv-list .card'));
  if (!cards.length) return;
  let idx = cards.findIndex(c => c.classList.contains('playing'));
  if (idx === -1) idx = dir > 0 ? -1 : cards.length;
  let next = idx + dir;
  if (next < 0) next = 0;
  if (next > cards.length - 1) next = cards.length - 1;
  const card = cards[next];
  card.scrollIntoView({ block: 'nearest' });
  const btn = card.querySelector('[data-action="play-tv"]');
  if (btn) btn.click();
}

export function markPlayingChannel(channelId) {
  $$('#tv-list .card.playing').forEach(c => c.classList.remove('playing'));
  if (channelId == null) return;
  const card = document.querySelector(`#tv-list .card[data-ch-id="${channelId}"]`);
  if (card) card.classList.add('playing');
}

export async function playTvChannel(cmd, name, channelId) {
  const r = await post('/api/tv_play', {cmd, name});
  if (!r.ok) {
    toast(r.error || 'Failed to get stream', 'error');
    return;
  }
  if (r.url) {
    playInBrowser(r.url, name, channelId, cmd);
    markPlayingChannel(channelId);
    setPref('lastCh', JSON.stringify({ id: channelId, name, cmd }));
  }
}

export async function playTvVlc(cmd, name) {
  const r = await post('/api/tv_play', {cmd, name, vlc: true});
  if (!r.ok) {
    toast(r.error || 'Failed to get stream', 'error');
    return;
  }
  if (r.player === 'vlc') toast('Opening ' + name + ' in VLC', 'success');
  if (r.player === 'none') toast('VLC path not set. Configure it in Settings.', 'warn');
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
