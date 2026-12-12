import { $, api, post, esc, toast } from './utils.js';
import { state } from './state.js';

let _activeDl = {};

function _notifyDone(name) {
  toast('Download complete: ' + name, 'success', 5000);
  try {
    if (window.Notification && Notification.permission === 'granted') {
      new Notification('StreamWarden', { body: 'Download complete: ' + name });
    }
  } catch (e) {}
}

export function startDlPolling() {
  try {
    if (window.Notification && Notification.permission === 'default') Notification.requestPermission();
  } catch (e) {}
  if (state.dlPollTimer) return;
  state.dlPollTimer = setInterval(async () => {
    if (state.currentPage === 'downloads') await loadDownloads();
    const st = await api('/api/download_status');
    if (!st.ok) return;
    const entries = Object.entries(st.downloads);
    const isActive = d => d.status === 'downloading' || d.status === 'transcoding' || d.status === 'muxing';
    const nowActive = {};
    entries.forEach(([id, d]) => { if (isActive(d)) nowActive[id] = d.name; });
    // anything that was active last tick and isn't now (and didn't error/cancel) = completed
    for (const id in _activeDl) {
      if (!nowActive[id]) {
        const d = st.downloads[id];
        if (!d || (!d.status.startsWith('error') && d.status !== 'cancelled')) {
          _notifyDone(_activeDl[id]);
        }
      }
    }
    _activeDl = nowActive;
    if (Object.keys(nowActive).length === 0) { clearInterval(state.dlPollTimer); state.dlPollTimer = null; }
  }, 1500);
}

export async function loadDownloads() {
  const el = $('#dl-list');
  let html = '';

  const st = await api('/api/download_status');
  if (st.ok) {
    const entries = Object.entries(st.downloads);
    const active = entries.filter(([,d]) => d.status === 'downloading' || d.status === 'transcoding' || d.status === 'muxing');
    const errors = entries.filter(([,d]) => d.status.startsWith('error'));
    const cancelled = entries.filter(([,d]) => d.status === 'cancelled');

    if (active.length > 0) {
      html += '<div class="dl-section-title">In Progress</div>';
      active.forEach(([id, d]) => {
        const pct = Math.round(d.percent || 0);
        const phase = d.phase || d.status || 'download';
        let phaseLabel = 'Downloading...';
        let barColor = 'var(--accent)';
        if (phase === 'transcoding') { phaseLabel = 'Transcoding to H.264 MP4...'; barColor = 'var(--warn)'; }
        else if (phase === 'muxing') { phaseLabel = 'Muxing (remuxing streams)...'; barColor = 'var(--success)'; }
        const metaParts = [`<span style="color:${barColor};font-weight:600">${esc(phaseLabel)}</span>`];
        if (phase === 'download') metaParts.push(`<span>${pct}%</span>`);
        if (d.speed) metaParts.push('<span>' + esc(d.speed) + '</span>');
        if (d.eta) metaParts.push('<span>' + (phase === 'download' ? 'ETA: ' : '') + esc(d.eta) + '</span>');
        const barStyle = phase === 'transcoding'
          ? `background:repeating-linear-gradient(90deg,${barColor} 0%,${barColor} 30%,var(--input) 30%,var(--input) 50%);animation:barPulse 1.5s ease-in-out infinite`
          : `background:${barColor};width:${pct}%`;
        html += `<div class="dl-active">
          <div class="dl-actions"><button class="btn btn-err btn-sm" data-action="cancel" data-dlid="${id}">Cancel</button></div>
          <div class="dl-name">${esc(d.name)}</div>
          <div class="dl-bar-bg"><div class="dl-bar" style="${barStyle}"></div></div>
          <div class="dl-meta">${metaParts.join('')}</div>
        </div>`;
      });
    }

    if (errors.length > 0) {
      html += '<div class="dl-section-title">Failed</div>';
      errors.forEach(([id, d]) => {
        html += `<div class="dl-active" style="border-color:var(--err)">
          <div class="dl-actions"><button class="btn btn-warn btn-sm" data-action="retry" data-dlid="${id}">Retry</button></div>
          <div class="dl-name">${esc(d.name)}</div>
          <div class="dl-meta" style="color:var(--err)"><span>${esc(d.status)}</span></div>
        </div>`;
      });
    }

    if (cancelled.length > 0) {
      html += '<div class="dl-section-title">Cancelled</div>';
      cancelled.forEach(([id, d]) => {
        html += `<div class="dl-active" style="border-color:var(--dim)">
          <div class="dl-actions"><button class="btn btn-warn btn-sm" data-action="retry" data-dlid="${id}">Retry</button></div>
          <div class="dl-name">${esc(d.name)}</div>
          <div class="dl-meta"><span style="color:var(--dim)">Cancelled</span></div>
        </div>`;
      });
    }
  }

  const r = await api('/api/downloads_list');
  if (r.ok && r.files.length > 0) {
    html += '<div class="dl-section-title">Completed</div>';
    r.files.forEach(f => {
      html += `<div class="card" data-path="${esc(f.path)}" data-name="${esc(f.name)}">
        <div class="info"><div class="title">${esc(f.name)}</div></div>
        <div class="dl-size">${f.size_mb} MB</div>
        <div class="actions">
          <button class="btn btn-success btn-sm" data-action="play-file" title="Play file">▶ Play</button>
          <button class="btn btn-dim btn-sm" data-action="reveal-file" title="Reveal in Finder">📂</button>
        </div></div>`;
    });
  }

  if (!html) html = '<div class="empty">No downloads yet. Browse VOD and hit Download.</div>';
  el.innerHTML = html;

  el.querySelectorAll('[data-action="cancel"]').forEach(btn => {
    btn.addEventListener('click', () => cancelDownload(btn.dataset.dlid));
  });
  el.querySelectorAll('[data-action="retry"]').forEach(btn => {
    btn.addEventListener('click', () => retryDownload(btn.dataset.dlid));
  });
  el.querySelectorAll('[data-action="play-file"]').forEach(btn => {
    const card = btn.closest('.card');
    btn.addEventListener('click', () => post('/api/play', {url: card.dataset.path, name: card.dataset.name}));
  });
  el.querySelectorAll('[data-action="reveal-file"]').forEach(btn => {
    const card = btn.closest('.card');
    btn.addEventListener('click', async () => {
      const r = await post('/api/download/reveal', {path: card.dataset.path});
      if (!r.ok) toast(r.error || 'Could not reveal file', 'error');
    });
  });
}

async function cancelDownload(dlId) {
  await post(`/api/download/cancel/${dlId}`, {});
  loadDownloads();
}

async function retryDownload(dlId) {
  await post(`/api/download/retry/${dlId}`, {});
  startDlPolling();
  loadDownloads();
}

export async function clearFinishedDownloads() {
  await post('/api/download/clear', {});
  loadDownloads();
}
