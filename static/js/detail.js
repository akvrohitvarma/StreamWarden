import { $, $$, api, post, esc } from './utils.js';
import { state } from './state.js';
import { isVodFav, toggleFavVod } from './favorites.js';
import { addHistory } from './history.js';
import { startDlPolling } from './downloads.js';

export async function showDetail(mid, cardEl) {
  state.detailPrev = state.currentPage;
  let movie = {};
  try { movie = JSON.parse(cardEl.dataset.movie); } catch(e) {}
  state.detailStreamUrl = '';
  state.detailMovieData = movie;

  $$('#main .page').forEach(p => p.classList.remove('active'));
  $('#page-detail').classList.add('active');

  $('#det-title').textContent = movie.name || 'Untitled';
  const posterWrap = $('#det-poster-wrap');
  const posterPath = movie.screenshot_uri || movie.cover_big || movie.logo || '';
  if (posterPath) {
    const posterSrc = '/api/poster?path=' + encodeURIComponent(posterPath);
    posterWrap.innerHTML = `<img class="detail-poster" src="${posterSrc}" onerror="this.outerHTML='<div class=\\'detail-poster-ph\\'>🎬</div>'" />`;
  } else {
    posterWrap.innerHTML = '<div class="detail-poster-ph">🎬</div>';
  }
  const grid = $('#det-info');
  grid.innerHTML = '';
  const isSeries = movie.is_series === '1' || movie.is_series === 1;
  const fields = [['Type', isSeries ? 'TV Series' : 'Movie'], ['Year', movie.year], ['Genre', movie.genre_str], ['IMDb', movie.rating_imdb],
                  ['Director', movie.director], ['Actors', movie.actors], ['Country', movie.country]];
  fields.forEach(([l, v]) => {
    if (v && v !== '0') grid.innerHTML += `<div class="lbl">${l}</div><div>${esc(String(v).substring(0,200))}</div>`;
  });
  $('#det-desc').textContent = (movie.description || '').substring(0, 600);
  $('#det-status').textContent = 'Loading stream info...';
  $('#det-status').style.color = 'var(--warn)';
  $('#det-url').style.display = 'none';
  $('#det-actions').innerHTML = '';
  $('#det-codec-info').style.display = 'none';
  $('#det-qual-picker').style.display = 'none';
  $('#det-fmt-picker').style.display = 'none';
  $('#det-fmt-hint').style.display = 'none';
  $('#det-encoder-info').style.display = 'none';
  $('#det-sub-picker').style.display = 'none';
  $('#det-series').style.display = 'none';
  state.detailQuality = 'best';
  state.detailMovieName = movie.name || 'Stream';
  state.detailMovieId = mid;

  const r = await api(`/api/movie/${mid}`);
  if (!r.ok || !r.data || !r.data.data || !r.data.data.length) {
    $('#det-status').textContent = 'No playable files found.';
    $('#det-status').style.color = 'var(--err)';
    return;
  }

  const firstItem = r.data.data[0];

  if (firstItem.is_season) {
    await showSeriesBrowser(mid, movie, r.data.data);
    return;
  }

  const fid = firstItem.id;
  const quality = firstItem.name || '';
  $('#det-status').textContent = quality ? `Quality: ${quality} — Getting URL...` : 'Getting URL...';

  const sr = await api(`/api/stream/${fid}`);
  if (!sr.ok || !sr.url) {
    $('#det-status').textContent = 'Failed to get stream.';
    $('#det-status').style.color = 'var(--err)';
    return;
  }
  state.detailStreamUrl = sr.url;
  $('#det-status').textContent = quality ? quality + ' — Probing format...' : 'Probing format...';
  $('#det-status').style.color = 'var(--warn)';
  $('#det-url').textContent = sr.url;
  $('#det-url').style.display = 'block';

  const safeName = movie.name || 'Stream';

  const pr = await api(`/api/probe?url=${encodeURIComponent(sr.url)}`);
  let nativeFmt = 'mp4';
  let vcodec = 'unknown', acodec = 'unknown';
  let qualities = [];
  if (pr.ok) {
    nativeFmt = pr.native || 'mp4';
    vcodec = pr.vcodec || 'unknown';
    acodec = pr.acodec || 'unknown';
    qualities = pr.qualities || [];
  }
  state.detailNativeFormat = nativeFmt;
  state.detailFormat = nativeFmt;
  state.detailQuality = 'best';

  const ci = $('#det-codec-info');
  ci.style.display = 'block';
  ci.innerHTML = `Video: <span>${esc(vcodec)}</span> &nbsp;|&nbsp; Audio: <span>${esc(acodec)}</span> &nbsp;|&nbsp; Native: <span>.${esc(nativeFmt)}</span>`;

  renderQualityPicker(qualities);
  renderFormatPicker(nativeFmt);
  renderEncoderInfo();
  renderSubtitlePicker(pr.subtitles || []);

  $('#det-status').textContent = quality || 'Stream ready.';
  $('#det-status').style.color = 'var(--success)';

  const actEl = $('#det-actions');
  actEl.innerHTML = '';

  const btnFav = document.createElement('button');
  btnFav.className = 'btn-fav btn-lg ' + (isVodFav(mid) ? 'active' : '');
  btnFav.textContent = '★';
  btnFav.style.fontSize = '24px';
  btnFav.onclick = () => toggleFavVod(btnFav, mid);

  const btnPlay = document.createElement('button');
  btnPlay.className = 'btn btn-success btn-lg';
  btnPlay.textContent = '▶  Stream in VLC';
  btnPlay.onclick = () => playStream(safeName);

  const btnDl = document.createElement('button');
  btnDl.className = 'btn btn-accent btn-lg';
  btnDl.id = 'btn-download';
  btnDl.textContent = '⬇  Download .' + nativeFmt.toUpperCase();
  btnDl.onclick = () => downloadStream(safeName);

  const btnCopy = document.createElement('button');
  btnCopy.className = 'btn btn-dim btn-lg';
  btnCopy.textContent = 'Copy URL';
  btnCopy.onclick = () => copyUrl();

  actEl.appendChild(btnFav);
  actEl.appendChild(btnPlay);
  actEl.appendChild(btnDl);
  actEl.appendChild(btnCopy);
}

function renderQualityPicker(qualities) {
  const el = $('#det-qual-picker');
  if (!qualities || qualities.length === 0) { el.style.display = 'none'; return; }
  el.style.display = 'flex';
  el.innerHTML = '<div class="qual-label">Quality:</div>';
  const bestBtn = document.createElement('button');
  bestBtn.className = 'qual-btn active';
  bestBtn.innerHTML = 'Best<span class="qual-tag">Max</span>';
  bestBtn.onclick = () => {
    state.detailQuality = 'best';
    el.querySelectorAll('.qual-btn').forEach(b => b.classList.remove('active'));
    bestBtn.classList.add('active');
  };
  el.appendChild(bestBtn);
  qualities.forEach(q => {
    const btn = document.createElement('button');
    btn.className = 'qual-btn';
    let inner = esc(q.label);
    if (q.bitrate_kbps) inner += `<span class="qual-br">${q.bitrate_kbps} kbps</span>`;
    btn.innerHTML = inner;
    btn.onclick = () => {
      state.detailQuality = String(q.height);
      el.querySelectorAll('.qual-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    };
    el.appendChild(btn);
  });
}

function renderFormatPicker(nativeFmt) {
  const el = $('#det-fmt-picker');
  el.style.display = 'flex';
  el.innerHTML = '<div class="fmt-label">Download format:</div>';
  const formats = [{id: nativeFmt, label: '.' + nativeFmt.toUpperCase(), native: true}];
  if (nativeFmt !== 'mkv') formats.push({id: 'mkv', label: '.MKV'});
  if (nativeFmt !== 'mp4') formats.push({id: 'mp4', label: '.MP4'});
  if (nativeFmt !== 'ts') formats.push({id: 'ts', label: '.TS'});
  formats.push({id: 'mp4-compat', label: '.MP4 (H.264)', desc: 'Re-encoded H.264+AAC CRF 18 — QuickTime/Windows compatible, near-lossless'});

  const hint = $('#det-fmt-hint');
  hint.style.display = 'block';
  hint.innerHTML = '<strong>Tip:</strong> Select <strong>.MP4 (H.264)</strong> if you want to play the file on Mac (QuickTime/Finder) or Windows without VLC. Other formats use the original codec — fastest download, full quality, but may require VLC to play.';

  formats.forEach(f => {
    const btn = document.createElement('button');
    btn.className = 'fmt-btn' + (f.id === state.detailFormat ? ' active' : '');
    btn.innerHTML = f.label + (f.native ? '<span class="fmt-tag">Native</span>' : '');
    if (f.desc) btn.title = f.desc;
    btn.onclick = () => {
      state.detailFormat = f.id;
      el.querySelectorAll('.fmt-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const dlBtn = $('#btn-download');
      if (dlBtn) {
        const ext = f.id === 'mp4-compat' ? 'MP4' : f.id.toUpperCase();
        dlBtn.textContent = '⬇  Download .' + ext;
      }
    };
    el.appendChild(btn);
  });
}

async function renderEncoderInfo() {
  const el = $('#det-encoder-info');
  try {
    const r = await api('/api/encoders');
    if (!r.ok) { el.style.display = 'none'; return; }
    const cfg = await api('/api/config');
    const currentEnc = (cfg.ok && cfg.config && cfg.config.encoder) ? cfg.config.encoder : 'libx264';
    const enc = (r.encoders || r.hardware || []).find(e => e.id === currentEnc);
    const label = enc ? enc.name : currentEnc;
    el.style.display = 'block';
    el.innerHTML = `Encoder: <span class="enc-name">${esc(label)}</span> &nbsp;<span class="enc-hint">— Go to Settings to change encoder</span>`;
  } catch(e) { el.style.display = 'none'; }
}

function renderSubtitlePicker(subs) {
  const el = $('#det-sub-picker');
  if (!subs || subs.length === 0) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.innerHTML = '<div class="sub-label">Subtitles (downloaded alongside video):</div><div class="sub-list" id="sub-list"></div>';
  const list = $('#sub-list');
  subs.forEach(s => {
    const item = document.createElement('label');
    item.className = 'sub-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.value = s.lang; cb.dataset.subLang = s.lang;
    item.appendChild(cb);
    const txt = document.createElement('span');
    txt.textContent = s.name || s.lang;
    item.appendChild(txt);
    if (s.auto) {
      const tag = document.createElement('span');
      tag.className = 'sub-auto'; tag.textContent = '(auto)';
      item.appendChild(tag);
    }
    list.appendChild(item);
  });
}

function getSelectedSubtitles() {
  const cbs = document.querySelectorAll('#sub-list input[type=checkbox]:checked');
  return Array.from(cbs).map(cb => cb.value);
}

async function playStream(name) {
  if (!state.detailStreamUrl) return;
  $('#det-status').textContent = 'Opening VLC...';
  $('#det-status').style.color = 'var(--warn)';
  const r = await post('/api/play', {url: state.detailStreamUrl, name});
  if (r.player === 'vlc') {
    $('#det-status').textContent = 'VLC launched.';
    $('#det-status').style.color = 'var(--success)';
    addHistory(state.detailMovieId, name, state.detailMovieData);
  } else {
    $('#det-status').textContent = 'VLC not found. Copy the URL and open manually.';
    $('#det-status').style.color = 'var(--err)';
  }
}

async function downloadStream(name) {
  if (!state.detailStreamUrl) return;
  const fmt = state.detailFormat || 'mp4';
  const ext = fmt === 'mp4-compat' ? 'MP4' : fmt.toUpperCase();
  $('#det-status').textContent = `Starting .${ext} download...`;
  $('#det-status').style.color = 'var(--warn)';
  const selectedSubs = getSelectedSubtitles();
  const r = await post('/api/download', {url: state.detailStreamUrl, name, format: fmt, quality: state.detailQuality, subtitles: selectedSubs});
  if (r.ok) {
    $('#det-status').textContent = 'Download started — check Downloads page.';
    $('#det-status').style.color = 'var(--success)';
    startDlPolling();
  } else {
    $('#det-status').textContent = 'Failed: ' + r.error;
    $('#det-status').style.color = 'var(--err)';
  }
}

function copyUrl() {
  if (!state.detailStreamUrl) return;
  navigator.clipboard.writeText(state.detailStreamUrl);
  $('#det-status').textContent = 'Copied to clipboard.';
  $('#det-status').style.color = 'var(--success)';
}

export function backFromDetail() {
  $$('#main .page').forEach(p => p.classList.remove('active'));
  $(`#page-${state.detailPrev}`).classList.add('active');
}

// ---- series browser ----
async function showSeriesBrowser(mid, movie, seasons) {
  const sb = $('#det-series');
  sb.style.display = 'block';
  sb.innerHTML = `<div class="sb-label">Seasons &amp; Episodes</div>
    <div class="sb-seasons" id="sb-seasons"></div>
    <div id="sb-episodes-wrap"></div>`;

  const seasonsEl = $('#sb-seasons');
  seasons.forEach((s, i) => {
    const btn = document.createElement('button');
    btn.className = 'sb-season-btn' + (i === 0 ? ' active' : '');
    btn.textContent = s.name || `Season ${s.season_number || (i+1)}`;
    btn.onclick = () => {
      seasonsEl.querySelectorAll('.sb-season-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      loadEpisodes(mid, s.id, movie);
    };
    seasonsEl.appendChild(btn);
  });

  if (seasons.length > 0) await loadEpisodes(mid, seasons[0].id, movie);
  $('#det-status').textContent = `${seasons.length} season${seasons.length > 1 ? 's' : ''} available`;
  $('#det-status').style.color = 'var(--success)';
}

async function loadEpisodes(mid, seasonId, movie) {
  const wrap = $('#sb-episodes-wrap');
  wrap.innerHTML = '<div class="empty">Loading episodes...</div>';

  const r = await api(`/api/episodes/${mid}/${seasonId}`);
  if (!r.ok || !r.data || !r.data.data || !r.data.data.length) {
    wrap.innerHTML = '<div class="empty">No episodes found.</div>';
    return;
  }

  const eps = r.data.data;
  const showName = movie.name || 'Show';

  wrap.innerHTML = `<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
    <span class="sb-sel-info" id="sb-sel-count">0 selected</span>
    <span class="sb-select-all" id="sb-toggle-all">Select All</span>
  </div>
  <div class="sb-episodes" id="sb-ep-list"></div>
  <div class="sb-batch" id="sb-batch" style="display:none">
    <div class="sb-sel-info" id="sb-batch-info"></div>
    <button class="btn btn-success" id="sb-batch-vlc">▶ Play Selected in VLC</button>
    <button class="btn btn-accent" id="sb-batch-dl">⬇ Download Selected</button>
  </div>`;

  const listEl = $('#sb-ep-list');
  eps.forEach(ep => {
    const row = document.createElement('div');
    row.className = 'sb-ep';
    row.dataset.epId = ep.id;
    row.dataset.seasonId = seasonId;
    const dateStr = ep.date_add ? ep.date_add.split(' ')[0] : '';
    row.innerHTML = `<input type="checkbox" class="ep-cb" value="${ep.id}" data-name="${esc(ep.name || '')}">
      <div class="ep-name">${esc(ep.name || 'Episode ' + (ep.series_number || '?'))}</div>
      <div class="ep-date">${esc(dateStr)}</div>
      <div class="ep-actions">
        <button class="btn btn-success ep-play-btn">▶</button>
        <button class="btn btn-accent ep-dl-btn">⬇</button>
      </div>`;
    const playBtn = row.querySelector('.ep-play-btn');
    const dlBtn = row.querySelector('.ep-dl-btn');
    playBtn.onclick = async e => {
      e.stopPropagation();
      playBtn.textContent = '...';
      const url = await getEpisodeUrl(mid, seasonId, ep.id);
      if (url) {
        await post('/api/play', {url, name: showName + ' - ' + (ep.name || 'Episode')});
        addHistory(mid, showName, movie, ep.name || 'Episode', ep.id);
        playBtn.textContent = '✓';
      } else { playBtn.textContent = '✗'; }
      setTimeout(() => playBtn.textContent = '▶', 2000);
    };
    dlBtn.onclick = async e => {
      e.stopPropagation();
      dlBtn.textContent = '...';
      const url = await getEpisodeUrl(mid, seasonId, ep.id);
      if (url) {
        await post('/api/download', {url, name: showName + ' - ' + (ep.name || 'Episode'), format: 'mp4', quality: 'best', subtitles: []});
        dlBtn.textContent = '✓';
        startDlPolling();
      } else { dlBtn.textContent = '✗'; }
      setTimeout(() => dlBtn.textContent = '⬇', 2000);
    };
    listEl.appendChild(row);
  });

  const updateSelCount = () => {
    const checked = listEl.querySelectorAll('.ep-cb:checked').length;
    $('#sb-sel-count').textContent = checked + ' selected';
    $('#sb-batch').style.display = checked > 0 ? 'flex' : 'none';
    $('#sb-batch-info').textContent = checked + ' episode' + (checked > 1 ? 's' : '') + ' selected';
  };
  listEl.addEventListener('change', updateSelCount);

  let allSelected = false;
  $('#sb-toggle-all').onclick = () => {
    allSelected = !allSelected;
    listEl.querySelectorAll('.ep-cb').forEach(cb => cb.checked = allSelected);
    $('#sb-toggle-all').textContent = allSelected ? 'Deselect All' : 'Select All';
    updateSelCount();
  };

  $('#sb-batch-vlc').onclick = async () => {
    const cbs = listEl.querySelectorAll('.ep-cb:checked');
    for (const cb of cbs) {
      const row = cb.closest('.sb-ep');
      const url = await getEpisodeUrl(mid, row.dataset.seasonId, cb.value);
      if (url) await post('/api/play', {url, name: showName + ' - ' + (cb.dataset.name || 'Episode')});
    }
  };

  $('#sb-batch-dl').onclick = async () => {
    const cbs = listEl.querySelectorAll('.ep-cb:checked');
    for (const cb of cbs) {
      const row = cb.closest('.sb-ep');
      const url = await getEpisodeUrl(mid, row.dataset.seasonId, cb.value);
      if (url) await post('/api/download', {url, name: showName + ' - ' + (cb.dataset.name || 'Episode'), format: 'mp4', quality: 'best', subtitles: []});
    }
    startDlPolling();
    $('#det-status').textContent = `${cbs.length} download(s) queued — check Downloads page.`;
    $('#det-status').style.color = 'var(--success)';
  };
}

async function getEpisodeUrl(mid, seasonId, epId) {
  const r = await api(`/api/episode_files/${mid}/${seasonId}/${epId}`);
  if (r.ok && r.url) return r.url;
  return '';
}
