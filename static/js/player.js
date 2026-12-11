import { $, api, esc } from './utils.js';
import { state } from './state.js';

let hls = null;
let mpegtsPlayer = null;
let playerInited = false;

export function initPlayer() {
  if (playerInited) return;
  playerInited = true;
  const video = $('#tv-video');
  video.addEventListener('dblclick', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else $('#tv-player').requestFullscreen();
  });
}

function destroyPlayers() {
  const video = $('#tv-video');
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
  video.addEventListener('playing', () => { loading.style.display = 'none'; }, {once: true});
  video.addEventListener('error', () => {
    loading.innerHTML = '<div class="hevc-hint">Transcode failed. Try the VLC button.</div>';
    loading.style.display = 'block';
  }, {once: true});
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
  video.addEventListener('error', () => {
    loading.textContent = 'Cannot play this channel in browser. Try VLC.';
    loading.style.display = 'block';
  }, {once: true});
}

export async function playInBrowser(streamUrl, channelName, channelId) {
  initPlayer();
  const wrap = $('#tv-player');
  const video = $('#tv-video');
  const loading = $('#tv-player-loading');

  const placeholder = document.getElementById('tv-panel-placeholder');
  const panelInfo = document.getElementById('tv-panel-info');
  if (placeholder) placeholder.style.display = 'none';
  wrap.style.display = 'block';
  if (panelInfo) panelInfo.style.display = 'block';
  loading.textContent = 'Loading ' + channelName + '...';
  loading.style.display = 'block';
  state.tvPlayerChannel = {name: channelName, id: channelId, url: streamUrl};

  destroyPlayers();

  const proxyUrl = '/api/stream_proxy?url=' + encodeURIComponent(streamUrl);
  const isHls = streamUrl.includes('.m3u8');
  const isTs = streamUrl.includes('.ts') || streamUrl.includes('/live/') || streamUrl.includes(':8080/');

  const onHevc = () => playTranscoded(video, streamUrl, loading);

  if (isHls) {
    tryHls(video, proxyUrl, loading, () => {
      tryMpegts(video, proxyUrl, loading, () => tryNative(video, proxyUrl, loading));
    }, onHevc);
  } else if (isTs) {
    tryMpegts(video, proxyUrl, loading, () => {
      tryHls(video, proxyUrl, loading, () => tryNative(video, proxyUrl, loading), onHevc);
    });
  } else {
    tryHls(video, proxyUrl, loading, () => {
      tryMpegts(video, proxyUrl, loading, () => tryNative(video, proxyUrl, loading));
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
  destroyPlayers();
  const wrap = $('#tv-player');
  wrap.style.display = 'none';
  const placeholder = document.getElementById('tv-panel-placeholder');
  const panelInfo = document.getElementById('tv-panel-info');
  if (placeholder) placeholder.style.display = 'flex';
  if (panelInfo) panelInfo.style.display = 'none';
  state.tvPlayerChannel = null;
}

