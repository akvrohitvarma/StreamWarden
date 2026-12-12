import { $, $$, api, post, esc } from './utils.js';
import { state } from './state.js';

export async function loadFavoritesCache() {
  const r = await api('/api/favorites');
  if (r.ok) {
    state.favVod = r.vod || [];
    state.favTv = r.tv || [];
  }
}

export function isVodFav(id) {
  return state.favVod.some(f => String(f.id) === String(id));
}

export function isTvFav(id) {
  return state.favTv.some(f => String(f.id) === String(id));
}

export async function toggleFavVod(btn, mid) {
  const movie = state.detailMovieData || {};
  const item = {
    id: mid,
    name: movie.name || '',
    poster: movie.screenshot_uri || movie.cover_big || movie.logo || '',
    is_series: movie.is_series || '0',
    year: movie.year || '',
    rating_imdb: movie.rating_imdb || '',
  };
  const r = await post('/api/favorites/toggle', {kind: 'vod', item});
  if (r.ok) {
    if (r.added) {
      state.favVod.push(item);
      btn.classList.add('active');
    } else {
      state.favVod = state.favVod.filter(f => String(f.id) !== String(mid));
      btn.classList.remove('active');
    }
  }
}

export async function toggleFavTv(btn, chId, chName, chCmd, chNum) {
  const item = {id: chId, name: chName, cmd: chCmd, number: chNum};
  const r = await post('/api/favorites/toggle', {kind: 'tv', item});
  if (r.ok) {
    if (r.added) {
      state.favTv.push(item);
      btn.classList.add('active');
    } else {
      state.favTv = state.favTv.filter(f => String(f.id) !== String(chId));
      btn.classList.remove('active');
    }
  }
}

export function switchFavTab(tab) {
  state.favTab = tab;
  $$('.fav-tab').forEach(b => b.classList.toggle('active', b.dataset.fav === tab));
  loadFavorites();
}

export async function loadFavorites() {
  await loadFavoritesCache();
  const el = $('#fav-list');
  if (state.favTab === 'vod') {
    if (state.favVod.length === 0) {
      el.innerHTML = '<div class="empty">No favorites yet. Star movies or shows to see them here.</div>';
      return;
    }
    el.innerHTML = '';
    state.favVod.forEach(m => {
      const div = document.createElement('div');
      div.className = 'card';
      div.dataset.movie = JSON.stringify(m);
      const poster = m.poster || '';
      const posterSrc = poster ? '/api/poster?path=' + encodeURIComponent(poster) : '';
      const posterHtml = posterSrc
        ? `<img class="card-poster" src="${posterSrc}" onerror="this.outerHTML='<div class=\\'card-poster-ph\\'>🎬</div>'" loading="lazy" />`
        : '<div class="card-poster-ph">🎬</div>';
      const parts = [];
      if (m.year && m.year !== '0') parts.push(m.year);
      if (m.rating_imdb && m.rating_imdb !== '0') parts.push('IMDb ' + m.rating_imdb);
      if (m.is_series === '1' || m.is_series === 1) parts.push('📺 Series');
      div.innerHTML = `${posterHtml}<div class="info"><div class="title">${esc(m.name || 'Untitled')}</div>
        <div class="meta">${esc(parts.join('  |  '))}</div></div>
        <div class="actions"><button class="btn-fav active" data-action="unfav-vod" data-mid="${m.id}">★</button><button class="btn btn-accent" data-action="view">View</button></div>`;
      div.addEventListener('click', async () => {
        const { showDetail } = await import('./detail.js');
        showDetail(m.id, div);
      });
      div.querySelector('[data-action="view"]').addEventListener('click', async e => {
        e.stopPropagation();
        const { showDetail } = await import('./detail.js');
        showDetail(m.id, div);
      });
      div.querySelector('[data-action="unfav-vod"]').addEventListener('click', async e => {
        e.stopPropagation();
        await removeFavVod(e.currentTarget, m.id);
      });
      el.appendChild(div);
    });
  } else {
    if (state.favTv.length === 0) {
      el.innerHTML = '<div class="empty">No favorite channels yet. Star channels in Live TV.</div>';
      return;
    }
    el.innerHTML = '';
    state.favTv.forEach(ch => {
      const div = document.createElement('div');
      div.className = 'card';
      div.innerHTML = `<div class="ch-num">${esc(String(ch.number || ''))}</div>
        <div class="info"><div class="title">${esc(ch.name || '?')}</div></div>
        <div class="actions">
          <button class="btn-fav active" data-action="unfav-tv" data-chid="${esc(String(ch.id||''))}" title="Remove from favorites">★</button>
          <button class="btn btn-success btn-sm" data-action="play-tv" title="Play in browser">▶ Play</button>
          <button class="btn btn-dim btn-sm" data-action="vlc-tv" title="Open in VLC">VLC</button>
        </div>`;
      div.querySelector('[data-action="unfav-tv"]').addEventListener('click', async e => {
        e.stopPropagation();
        await removeFavTv(e.currentTarget, ch.id);
      });
      div.querySelector('[data-action="play-tv"]').addEventListener('click', async () => {
        if (window.nav) window.nav('tv');
        const { playTvChannel } = await import('./tv.js');
        playTvChannel(ch.cmd || '', ch.name || 'Channel', ch.id);
      });
      div.querySelector('[data-action="vlc-tv"]').addEventListener('click', async e => {
        e.stopPropagation();
        const { playTvVlc } = await import('./tv.js');
        playTvVlc(ch.cmd || '', ch.name || 'Channel');
      });
      el.appendChild(div);
    });
  }
}

async function removeFavVod(btn, mid) {
  const item = {id: mid};
  const r = await post('/api/favorites/toggle', {kind: 'vod', item});
  if (r.ok) {
    state.favVod = state.favVod.filter(f => String(f.id) !== String(mid));
    loadFavorites();
  }
}

async function removeFavTv(btn, chId) {
  const item = {id: chId};
  const r = await post('/api/favorites/toggle', {kind: 'tv', item});
  if (r.ok) {
    state.favTv = state.favTv.filter(f => String(f.id) !== String(chId));
    loadFavorites();
  }
}
