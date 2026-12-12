import { $, api, esc, renderPag, skeletonList } from './utils.js';
import { state } from './state.js';
import { isVodFav } from './favorites.js';
import { showDetail } from './detail.js';
import { playTvChannel, playTvVlc } from './tv.js';

export function renderVodList(items, target) {
  const el = $(target);
  el.innerHTML = '';
  items.forEach(m => {
    const parts = [];
    if (m.year && m.year !== '0') parts.push(m.year);
    if (m.rating_imdb && m.rating_imdb !== '0') parts.push('IMDb ' + m.rating_imdb);
    if (m.genre_str) parts.push(m.genre_str.substring(0, 50));
    if (m.is_series === '1' || m.is_series === 1) parts.push('📺 Series');
    const id = m.id || m.video_id;
    const div = document.createElement('div');
    div.className = 'card';
    div.dataset.movie = JSON.stringify(m);
    const poster = m.screenshot_uri || m.cover_big || m.logo || '';
    const posterSrc = poster ? '/api/poster?path=' + encodeURIComponent(poster) : '';
    const posterHtml = posterSrc
      ? `<img class="card-poster" src="${posterSrc}" onerror="this.outerHTML='<div class=\\'card-poster-ph\\'>🎬</div>'" loading="lazy" />`
      : '<div class="card-poster-ph">🎬</div>';
    const isFav = isVodFav(id);
    div.innerHTML = `${posterHtml}<div class="info"><div class="title">${esc(m.name || 'Untitled')}</div>
      <div class="meta">${esc(parts.join('  |  '))}</div></div>
      <div class="actions"><button class="btn-fav ${isFav ? 'active' : ''}" data-action="fav-vod" data-mid="${id}" title="${isFav ? 'Remove from favorites' : 'Add to favorites'}">★</button><button class="btn btn-accent" data-action="view" title="View details">View</button></div>`;
    div.addEventListener('click', () => showDetail(id, div));
    div.querySelector('[data-action="view"]').addEventListener('click', e => { e.stopPropagation(); showDetail(id, div); });
    div.querySelector('[data-action="fav-vod"]').addEventListener('click', async e => {
      e.stopPropagation();
      const { toggleFavVod } = await import('./favorites.js');
      toggleFavVod(e.currentTarget, id);
    });
    el.appendChild(div);
  });
}

export async function loadCategories() {
  const r = await api('/api/categories');
  if (!r.ok) return;
  const sel = $('#vod-cat');
  sel.innerHTML = '<option value="*">All</option>';
  r.data.filter(c => c.id !== '*').forEach(c => {
    sel.innerHTML += `<option value="${c.id}">${esc(c.title)}</option>`;
  });
  loadVod();
}

export function vodCatChange() {
  state.vodCat = $('#vod-cat').value;
  state.vodPage = 1;
  loadVod();
}

export function vodSortChange() {
  state.vodSort = $('#vod-sort').value;
  state.vodPage = 1;
  loadVod();
}

export async function loadVod() {
  $('#vod-list').innerHTML = skeletonList();
  const sort = state.vodSort || 'added';
  const r = await api(`/api/vod?cat=${state.vodCat}&page=${state.vodPage}&sortby=${sort}`);
  if (!r.ok || !r.data || !r.data.data || !r.data.data.length) {
    $('#vod-list').innerHTML = '<div class="empty">No results.</div>';
    $('#vod-pag').innerHTML = '';
    return;
  }
  const d = r.data;
  const total = parseInt(d.total_items || 0);
  const per = Math.max(parseInt(d.max_page_items || 14), 1);
  state.vodTotalPages = Math.max(1, Math.ceil(total / per));
  $('#vod-title').textContent = `VOD Library (${total})`;
  renderVodList(d.data, '#vod-list');
  renderPag('#vod-pag', state.vodPage, state.vodTotalPages, p => { state.vodPage = p; loadVod(); });
}

export async function loadRecent() {
  $('#recent-list').innerHTML = skeletonList();
  const r = await api(`/api/vod_recent?page=${state.recentPage}`);
  if (!r.ok || !r.data || !r.data.data || !r.data.data.length) {
    $('#recent-list').innerHTML = '<div class="empty">No recent additions.</div>';
    $('#recent-pag').innerHTML = '';
    return;
  }
  const d = r.data;
  const total = parseInt(d.total_items || 0);
  const per = Math.max(parseInt(d.max_page_items || 14), 1);
  state.recentTotalPages = Math.max(1, Math.ceil(total / per));
  $('#recent-title').textContent = `Recently Added (${total})`;
  renderVodList(d.data, '#recent-list');
  renderPag('#recent-pag', state.recentPage, state.recentTotalPages, p => { state.recentPage = p; loadRecent(); });
}

function buildTvSearchCard(ch) {
  const div = document.createElement('div');
  div.className = 'card';
  div.innerHTML = `<div class="ch-num">${esc(String(ch.number || ''))}</div>
    <div class="info"><div class="title">${esc(ch.name || '?')}</div></div>
    <div class="actions">
      <button class="btn btn-success btn-sm" data-action="play-tv" title="Play in browser">▶ Play</button>
      <button class="btn btn-dim btn-sm" data-action="vlc-tv" title="Open in VLC">VLC</button>
    </div>`;
  div.querySelector('[data-action="play-tv"]').addEventListener('click', () => {
    if (window.nav) window.nav('tv');
    playTvChannel(ch.cmd || '', ch.name || 'Channel', ch.id);
  });
  div.querySelector('[data-action="vlc-tv"]').addEventListener('click', e => {
    e.stopPropagation();
    playTvVlc(ch.cmd || '', ch.name || 'Channel');
  });
  return div;
}

export async function doSearch(page) {
  const q = $('#search-input').value.trim();
  if (!q) return;
  if (!page || q !== state.searchQuery) { page = 1; }
  state.searchQuery = q;
  state.searchPage = page;
  $('#search-list').innerHTML = skeletonList();
  $('#search-pag').innerHTML = '';

  const [vodR, tvR] = await Promise.all([
    api(`/api/vod?cat=*&page=${state.searchPage}&search=${encodeURIComponent(q)}`),
    page === 1 ? api(`/api/tv?genre=*&page=1&search=${encodeURIComponent(q)}`) : Promise.resolve(null),
  ]);

  const vodItems = (vodR && vodR.ok && vodR.data && vodR.data.data) ? vodR.data.data : [];
  const tvItems = (tvR && tvR.ok && tvR.data && tvR.data.data) ? tvR.data.data : [];

  if (!vodItems.length && !tvItems.length) {
    $('#search-list').innerHTML = '<div class="empty">No results for "' + esc(q) + '"</div>';
    return;
  }

  const host = $('#search-list');
  host.innerHTML = '';

  if (vodItems.length) {
    const d = vodR.data;
    const total = parseInt(d.total_items || 0);
    const per = Math.max(parseInt(d.max_page_items || 14), 1);
    state.searchTotalPages = Math.max(1, Math.ceil(total / per));
    const head = document.createElement('div');
    head.className = 'search-section';
    head.textContent = `Movies & Shows (${total})`;
    host.appendChild(head);
    const vodWrap = document.createElement('div');
    vodWrap.id = 'search-vod';
    host.appendChild(vodWrap);
    renderVodList(vodItems, '#search-vod');
    renderPag('#search-pag', state.searchPage, state.searchTotalPages, p => doSearch(p));
  }

  if (tvItems.length) {
    const head = document.createElement('div');
    head.className = 'search-section';
    head.textContent = `Live TV (${tvItems.length})`;
    host.appendChild(head);
    tvItems.forEach(ch => host.appendChild(buildTvSearchCard(ch)));
  }
}
