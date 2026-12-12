import { $, api, post, esc, timeAgo, confirmModal } from './utils.js';

export async function addHistory(mid, name, movieData, episodeName, episodeId) {
  const entry = {
    id: mid,
    name: name || '',
    poster: (movieData && (movieData.screenshot_uri || movieData.cover_big || movieData.logo)) || '',
    is_series: (movieData && movieData.is_series) || '0',
  };
  if (episodeName) {
    entry.episode_name = episodeName;
    entry.episode_id = episodeId || '';
  }
  await post('/api/history', {entry});
}

export async function loadHistory() {
  const r = await api('/api/history');
  const el = $('#history-list');
  if (!r.ok || !r.history || r.history.length === 0) {
    el.innerHTML = '<div class="empty">No watch history yet. Play something to see it here.</div>';
    return;
  }
  el.innerHTML = '';
  r.history.forEach(h => {
    const div = document.createElement('div');
    div.className = 'history-card';
    div.dataset.movie = JSON.stringify({id: h.id, name: h.name, screenshot_uri: h.poster, is_series: h.is_series});
    const poster = h.poster || '';
    const posterSrc = poster ? '/api/poster?path=' + encodeURIComponent(poster) : '';
    const posterHtml = posterSrc
      ? `<img class="h-poster" src="${posterSrc}" onerror="this.outerHTML='<div class=\\'h-poster-ph\\'>🎬</div>'" loading="lazy" />`
      : '<div class="h-poster-ph">🎬</div>';
    let subtitle = '';
    if (h.episode_name) subtitle = h.episode_name;
    div.innerHTML = `${posterHtml}
      <div class="h-info"><div class="h-title">${esc(h.name || 'Untitled')}</div>
      <div class="h-meta">${subtitle ? esc(subtitle) : (h.is_series === '1' ? '📺 Series' : 'Movie')}</div></div>
      <div class="h-time">${timeAgo(h.timestamp || 0)}</div>
      <div class="actions"><button class="btn btn-accent btn-sm" data-action="view">View</button></div>`;
    div.addEventListener('click', async () => {
      const { showDetail } = await import('./detail.js');
      showDetail(h.id, div);
    });
    div.querySelector('[data-action="view"]').addEventListener('click', async e => {
      e.stopPropagation();
      const { showDetail } = await import('./detail.js');
      showDetail(h.id, div);
    });
    el.appendChild(div);
  });
}

export async function clearHistory() {
  if (!(await confirmModal('Clear all watch history?', { title: 'Clear History', okLabel: 'Clear All' }))) return;
  await post('/api/history/clear', {});
  loadHistory();
}
