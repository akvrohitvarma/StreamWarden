import { $, api, post, esc, getPref, setPref } from './utils.js';
import { state } from './state.js';

let hls = null;
let mpegtsPlayer = null;
let playerInited = false;

let reconnectN = 0;
let reconnectTimer = null;
let stallTimer = null;
const MAX_RECONNECT = 5;

function clearReconnectTimers() {
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  if (stallTimer) { clearInterval(stallTimer); stallTimer = null; }
}

function markEstablished(loading) {
  reconnectN = 0;
  loading.style.display = 'none';
  armStallWatch(loading);
}

function armStallWatch(loading) {
  const video = $('#tv-video');
  if (stallTimer) clearInterval(stallTimer);
  let last = -1, frozen = 0;
  stallTimer = setInterval(() => {
    if (!state.tvPlayerChannel) { clearInterval(stallTimer); stallTimer = null; return; }
    if (video.paused || video.ended) { frozen = 0; return; }
    if (video.currentTime === last) {
      frozen += 2;
      if (frozen >= 12) { clearInterval(stallTimer); stallTimer = null; scheduleReconnect(loading); }
    } else { frozen = 0; last = video.currentTime; }
  }, 2000);
}

function scheduleReconnect(loading) {
  clearReconnectTimers();
  const ch = state.tvPlayerChannel;
  if (!ch) return;
  if (!ch.cmd || reconnectN >= MAX_RECONNECT) {
    loading.innerHTML = '<div class="hevc-hint">Stream unavailable. Try again, or use the VLC button.</div>';
    loading.style.display = 'block';
    return;
  }
  reconnectN++;
  loading.innerHTML = `<div class="hevc-hint">Reconnecting&hellip; (${reconnectN}/${MAX_RECONNECT})</div>`;
  loading.style.display = 'block';
  reconnectTimer = setTimeout(async () => {
    const r = await post('/api/tv_play', { cmd: ch.cmd, name: ch.name });
    if (r && r.ok && r.url) playInBrowser(r.url, ch.name, ch.id, ch.cmd, true);
    else scheduleReconnect(loading);
  }, 2000);
}

export function initPlayer() {
  if (playerInited) return;
  playerInited = true;
  const video = $('#tv-video');

  const savedVol = parseFloat(getPref('volume', '1'));
  if (!isNaN(savedVol)) video.volume = Math.min(1, Math.max(0, savedVol));
  video.muted = getPref('muted', '0') === '1';
  video.addEventListener('volumechange', () => {
    setPref('volume', String(video.volume));
    setPref('muted', video.muted ? '1' : '0');
  });

  video.addEventListener('dblclick', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else $('#tv-player').requestFullscreen();
  });
}

function destroyPlayers() {
  const video = $('#tv-video');
  if (stallTimer) { clearInterval(stallTimer); stallTimer = null; }
  if (hls) { hls.destroy(); hls = null; }
  if (mpegtsPlayer) { mpegtsPlayer.pause(); mpegtsPlayer.unload(); mpegtsPlayer.detachMediaElement(); mpegtsPlayer.destroy(); mpegtsPlayer = null; }
  video.pause();
  video.removeAttribute('src');
  video.load();
}

function tryHls(video, proxyUrl, loading, onFail, onHevc) {
  if (typeof Hls === 'undefined' || !Hls.isSupported()) { onFail(); return; }
  hls = new Hls({ maxBufferLength: 30, maxMaxBufferLength: 60, liveSyncDurationCount: 3 });
  hls.loadSource(proxyUrl);
  hls.attachMedia(video);
  hls.on(Hls.Events.MANIFEST_PARSED, () => {
    const hevc = (hls.levels || []).some(l => {
      const vc = (l.videoCodec || l.codec || '').toLowerCase();
      return vc.startsWith('hvc1') || vc.startsWith('hev1');
    });
    if (hevc) {
      hls.destroy(); hls = null;
      onHevc();
      return;
    }
    video.play().catch(() => {});
    loading.style.display = 'none';
  });
  hls.on(Hls.Events.ERROR, (_, data) => {
    if (data.fatal) {
      hls.destroy(); hls = null;
      onFail();
    }
  });
}

function playTranscoded(video, streamUrl, loading) {
  const turl = '/api/stream_transcode?url=' + encodeURIComponent(streamUrl);
  loading.innerHTML = '<div class="hevc-hint">Transcoding HEVC &rarr; H.264&hellip;</div>';
  loading.style.display = 'block';
  video.removeAttribute('src');
  video.load();
  video.src = turl;
  video.addEventListener('playing', () => markEstablished(loading), {once: true});
  video.addEventListener('error', () => scheduleReconnect(loading), {once: true});
  video.play().catch(() => {});
}

function tryMpegts(video, proxyUrl, loading, onFail) {
  if (typeof mpegts === 'undefined' || !mpegts.isSupported()) { onFail(); return; }
  mpegtsPlayer = mpegts.createPlayer({
    type: 'mpegts', isLive: true, url: proxyUrl,
  }, {
    enableWorker: true, liveBufferLatencyChasing: true,
    liveBufferLatencyMaxLatency: 3, liveBufferLatencyMinRemain: 0.5,
  });
  mpegtsPlayer.attachMediaElement(video);
  mpegtsPlayer.load();
  mpegtsPlayer.play().catch(() => {});
  video.addEventListener('playing', () => { loading.style.display = 'none'; }, {once: true});
  let failed = false;
  mpegtsPlayer.on(mpegts.Events.ERROR, () => {
    if (failed) return;
    failed = true;
    mpegtsPlayer.pause(); mpegtsPlayer.unload(); mpegtsPlayer.detachMediaElement(); mpegtsPlayer.destroy(); mpegtsPlayer = null;
    onFail();
  });
}

function tryNative(video, proxyUrl, loading) {
  video.src = proxyUrl;
  video.addEventListener('loadeddata', () => { video.play().catch(() => {}); loading.style.display = 'none'; }, {once: true});
  video.addEventListener('error', () => scheduleReconnect(loading), {once: true});
}

export async function playInBrowser(streamUrl, channelName, channelId, cmd, isReconnect = false) {
  initPlayer();
  const wrap = $('#tv-player');
  const video = $('#tv-video');
  const loading = $('#tv-player-loading');

  const placeholder = document.getElementById('tv-panel-placeholder');
  const panelInfo = document.getElementById('tv-panel-info');
  if (placeholder) placeholder.style.display = 'none';
  wrap.style.display = 'block';
  if (panelInfo) panelInfo.style.display = 'block';
  if (!isReconnect) { reconnectN = 0; loading.textContent = 'Loading ' + channelName + '...'; }
  loading.style.display = 'block';
  const prevCmd = state.tvPlayerChannel && state.tvPlayerChannel.cmd;
  state.tvPlayerChannel = {name: channelName, id: channelId, url: streamUrl, cmd: cmd || prevCmd};

  clearReconnectTimers();
  destroyPlayers();

  video.addEventListener('playing', () => markEstablished(loading), {once: true});

  const proxyUrl = '/api/stream_proxy?url=' + encodeURIComponent(streamUrl);
  const isHls = streamUrl.includes('.m3u8');
  const isTs = streamUrl.includes('.ts') || streamUrl.includes('/live/') || streamUrl.includes(':8080/');

  const onHevc = () => playTranscoded(video, streamUrl, loading);
  const onAllFail = () => tryNative(video, proxyUrl, loading);

  if (isHls) {
    tryHls(video, proxyUrl, loading, () => {
      tryMpegts(video, proxyUrl, loading, onAllFail);
    }, onHevc);
  } else if (isTs) {
    tryMpegts(video, proxyUrl, loading, () => {
      tryHls(video, proxyUrl, loading, onAllFail, onHevc);
    });
  } else {
    tryHls(video, proxyUrl, loading, () => {
      tryMpegts(video, proxyUrl, loading, onAllFail);
    }, onHevc);
  }

  $('#tp-ch-name').textContent = channelName;
  $('#tp-epg-info').innerHTML = '<span class="epg-loading">Loading EPG...</span>';
  if (channelId) {
    try {
      const r = await api(`/api/epg/${channelId}`);
      if (r.ok && r.programs && r.programs.length > 0) {
        let epgHtml = `<span class="epg-now">Now: ${esc(r.programs[0].name)}`;
        if (r.programs[0].t_time && r.programs[0].t_time_to) epgHtml += ` (${esc(r.programs[0].t_time)}–${esc(r.programs[0].t_time_to)})`;
        epgHtml += '</span>';
        if (r.programs.length > 1) {
          epgHtml += `<br><span class="epg-next">Next: ${esc(r.programs[1].name)}`;
          if (r.programs[1].t_time) epgHtml += ` (${esc(r.programs[1].t_time)})`;
          epgHtml += '</span>';
        }
        $('#tp-epg-info').innerHTML = epgHtml;
      } else {
        $('#tp-epg-info').innerHTML = '<span class="epg-next">No EPG data</span>';
      }
    } catch(e) {
      $('#tp-epg-info').innerHTML = '';
    }
  }
}

export function stopPlayer() {
  clearReconnectTimers();
  reconnectN = 0;
  destroyPlayers();
  const wrap = $('#tv-player');
  wrap.style.display = 'none';
  const placeholder = document.getElementById('tv-panel-placeholder');
  const panelInfo = document.getElementById('tv-panel-info');
  if (placeholder) placeholder.style.display = 'flex';
  if (panelInfo) panelInfo.style.display = 'none';
  document.querySelectorAll('#tv-list .card.playing').forEach(c => c.classList.remove('playing'));
  state.tvPlayerChannel = null;
  window.dispatchEvent(new CustomEvent('sw-player-stopped'));
}

