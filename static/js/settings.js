import { $, api, post, esc, openModal } from './utils.js';
import { loadPortalManager, showAddPortal, loadPortalSwitcher } from './portals.js';

const STB_MODELS = [
  'AuraHD', 'AuraHD1', 'AuraHD9',
  'MAG 200', 'MAG 245', 'MAG 245D', 'MAG 250', 'MAG 254', 'MAG 254W1', 'MAG 254W2',
  'MAG 255', 'MAG 255W1', 'MAG 255W2', 'MAG 256', 'MAG 260', 'MAG 270', 'MAG 275',
  'MAG 322', 'MAG 324', 'MAG 351', 'MAG 352', 'MAG 420', 'MAG 424', 'MAG 424w3'
];

export { loadPortalManager, showAddPortal, loadPortalSwitcher };

export async function loadSettings(connectFn) {
  const r = await api('/api/config');
  if (!r.ok) return;
  const c = r.config;
  const form = $('#settings-form');

  let modelOpts = STB_MODELS.map(m => {
    const val = m.replace(/\s+/g, '');
    return `<option value="${val}" ${c.device===val?'selected':''}>${m}</option>`;
  }).join('');

  const req_tag = '<span class="req-tag">REQUIRED</span>';
  form.innerHTML = `
    <div class="section-title">Portal Connection</div>
    <label>Portal URL ${req_tag}</label>
    <div class="hint">Your IPTV provider's portal address. In STB Emu this is just the domain (e.g. <strong>example.com</strong>), but here use the full URL: <strong>http://example.com/stalker_portal</strong></div>
    <input id="set-portal_url" value="${esc(c.portal_url || '')}" placeholder="http://example.com/stalker_portal">

    <label>MAC Address ${req_tag}</label>
    <div class="hint">Your device MAC address (from your provider). If this is your first time purchasing an IPTV subscription directly without using any streaming device like Firestick, Google TV, etc. — please use or tell the MAC address <strong>00:1A:79:00:00:00</strong> to your reseller.</div>
    <input id="set-mac" value="${esc(c.mac || '')}" placeholder="00:1A:79:00:00:00">

    <div class="section-title">STB Configuration</div>
    <div class="hint" style="margin-top:4px;line-height:1.5">These values can be found in your STB Emu app: <strong>Settings → Profile</strong> (select your profile) <strong>→ STB Configuration</strong></div>
    <label>STB Model ${req_tag}</label>
    <div class="hint">Select the set-top box model to emulate</div>
    <select id="set-device">${modelOpts}</select>

    <label>Serial Number</label>
    <div class="hint">Device serial number</div>
    <input id="set-serial" value="${esc(c.serial || '')}">

    <label>Hardware Version</label>
    <div class="hint">Hardware revision (default: 1.7-BD-00)</div>
    <input id="set-hw_version" value="${esc(c.hw_version || '1.7-BD-00')}" placeholder="1.7-BD-00">

    <div class="section-title">Downloads</div>
    <label>Download Folder</label>
    <div class="hint">Where downloaded files are saved</div>
    <div class="folder-row">
      <input id="set-download_dir" value="${esc(c.download_dir || '')}" readonly>
      <button class="btn btn-accent" id="btn-pick-folder">Browse...</button>
      <button class="btn btn-dim" id="btn-detect-dl">Auto-detect</button>
    </div>
  `;

  const enc = c.encoder || 'auto';
  const er = await api('/api/encoders');
  let encOpts = `<option value="auto" ${enc==='auto'?'selected':''}>Auto (best available)</option>`;
  if (er.ok && er.hardware && er.hardware.length > 0) {
    er.hardware.forEach(h => {
      encOpts += `<option value="${h.id}" ${enc===h.id?'selected':''}>${esc(h.name)} — ${esc(h.desc)} (${esc(h.platform)})</option>`;
    });
  }
  encOpts += `<option value="software" ${enc==='software'?'selected':''}>Software (libx264) — Slower, universal</option>`;
  const hwList = (er.ok && er.hardware && er.hardware.length > 0) ? er.hardware.map(h => h.name).join(', ') : 'None detected';

  form.innerHTML += `
    <label>H.264 Encoder</label>
    <div class="hint">For .MP4 (H.264) downloads. Detected: <strong>${esc(hwList)}</strong></div>
    <select id="set-encoder">${encOpts}</select>

    <label>VLC Path</label>
    <div class="hint">Path to VLC media player executable</div>
    <div class="folder-row">
      <input id="set-vlc_path" value="${esc(c.vlc_path || '')}" placeholder="Not detected">
      <button class="btn btn-dim" id="btn-detect-vlc">Auto-detect</button>
    </div>

    <div class="btns">
      <button class="btn btn-accent" id="btn-save-settings">Save & Reconnect</button>
      <button class="btn btn-dim" id="btn-reset-settings">Reset</button>
    </div>

    <div class="section-title">Portals</div>
    <div class="hint" style="margin-top:4px;line-height:1.5">Manage multiple IPTV portals. Each portal has its own credentials, favorites, and watch history.</div>
    <div id="portal-manager"></div>
    <button class="btn btn-accent btn-sm" style="margin-top:10px" id="btn-add-portal-toggle">+ Add Portal</button>
    <div id="portal-add-form"></div>

    <div class="section-title">Diagnostics</div>
    <div class="hint" style="margin-top:4px;line-height:1.5">Everything the tool sends to and receives from your IPTV provider — raw. The stuff no one usually shows you.</div>
    <button class="btn btn-dim btn-sm" style="margin-top:6px" id="btn-nerd-stats">📊 Stats for Nerds</button>

    <div class="section-title">Configuration File</div>
    <div class="hint" style="margin-top:4px;line-height:1.5">Location of the config file on disk. Change this to store your config in a custom directory (e.g. a synced folder).</div>
    <div class="folder-row" style="margin-top:6px">
      <input id="config-path-display" value="" readonly style="font-size:11px;color:var(--dim)">
      <button class="btn btn-dim" id="btn-change-config">Change</button>
    </div>

    <div class="section-title">Configuration Transfer</div>
    <div class="hint" style="margin-top:4px;line-height:1.5">Export your settings to share with others or back up between devices. Import a previously exported config file to restore settings.</div>
    <div class="config-io">
      <button class="btn btn-accent" id="btn-export">Export Config</button>
      <button class="btn btn-dim" id="btn-import-trigger">Import Config</button>
      <input type="file" id="import-file" accept=".json">
    </div>
  `;

  const cpRes = await api('/api/config_path');
  if (cpRes.ok) $('#config-path-display').value = cpRes.path;

  loadPortalManager();

  $('#btn-pick-folder').addEventListener('click', async () => {
    const r = await post('/api/pick_folder', {});
    if (r.ok && r.path) $('#set-download_dir').value = r.path;
  });
  $('#btn-detect-dl').addEventListener('click', () => detectDefault('download_dir'));
  $('#btn-detect-vlc').addEventListener('click', () => detectDefault('vlc_path'));
  $('#btn-save-settings').addEventListener('click', () => saveSettings(connectFn));
  $('#btn-reset-settings').addEventListener('click', () => loadSettings(connectFn));
  $('#btn-add-portal-toggle').addEventListener('click', showAddPortal);
  $('#btn-change-config').addEventListener('click', () => changeConfigPath(connectFn));
  $('#btn-nerd-stats').addEventListener('click', openStats);
  $('#btn-export').addEventListener('click', exportConfig);
  $('#btn-import-trigger').addEventListener('click', () => $('#import-file').click());
  $('#import-file').addEventListener('change', e => importConfig(e.target, connectFn));
}

function statsTable(obj) {
  const keys = Object.keys(obj || {});
  if (!keys.length) return '<div class="stats-na">— nothing returned —</div>';
  const rows = keys.map(k => {
    let v = obj[k];
    if (v === null || v === undefined || v === '') v = '<span class="stats-na">—</span>';
    else if (typeof v === 'object') v = '<code>' + esc(JSON.stringify(v)) + '</code>';
    else v = esc(String(v));
    return `<tr><td class="sk">${esc(k)}</td><td class="sv">${v}</td></tr>`;
  }).join('');
  return `<table class="stats-table">${rows}</table>`;
}

function renderStats(data) {
  let html = '<div class="modal-title">📊 Stats for Nerds</div><div class="stats-wrap">';
  html += `<div class="stats-group"><div class="stats-h">Sent to portal</div>${statsTable(data.sent)}</div>`;
  html += `<div class="stats-group"><div class="stats-h">Account profile (get_profile)</div>${statsTable(data.profile)}</div>`;
  const groups = data.groups || {};
  Object.keys(groups).forEach(g => {
    html += `<div class="stats-group"><div class="stats-h">${esc(g)}</div>${statsTable(groups[g])}</div>`;
  });
  html += '</div>';
  html += '<div class="modal-actions">'
    + '<button class="btn btn-dim" id="stats-fetch">Fetch extra details</button>'
    + '<button class="btn btn-accent" id="stats-close">Close</button></div>';
  return html;
}

async function openStats() {
  const m = openModal('<div class="modal-title">📊 Stats for Nerds</div><div class="stats-na">Loading…</div>');
  m.box.classList.add('stats-modal');
  const load = async (extra) => {
    const r = await api('/api/stats' + (extra ? '?extra=1' : ''));
    if (!r.ok) {
      m.box.innerHTML = '<div class="modal-title">📊 Stats for Nerds</div>'
        + `<div class="stats-na">${esc(r.error || 'Not connected to a portal.')}</div>`
        + '<div class="modal-actions"><button class="btn btn-accent" id="stats-close">Close</button></div>';
      m.box.querySelector('#stats-close').onclick = m.close;
      return;
    }
    m.box.innerHTML = renderStats(r);
    const fb = m.box.querySelector('#stats-fetch');
    if (fb) fb.onclick = () => { fb.disabled = true; fb.textContent = 'Fetching…'; load(true); };
    m.box.querySelector('#stats-close').onclick = m.close;
  };
  load(false);
}

async function detectDefault(field) {
  const r = await post('/api/detect_defaults', {});
  if (!r.ok) return;
  const val = r[field] || '';
  const el = $(`#set-${field}`);
  if (el) {
    el.value = val;
    $('#settings-status').textContent = val ? `Detected: ${val}` : `Could not auto-detect ${field.replace('_', ' ')}`;
    $('#settings-status').style.color = val ? 'var(--success)' : 'var(--warn)';
  }
}

async function saveSettings(connectFn) {
  const keys = ['portal_url', 'mac', 'device', 'serial', 'hw_version', 'download_dir', 'vlc_path', 'encoder'];
  const data = {};
  keys.forEach(k => {
    const el = $(`#set-${k}`);
    if (el) data[k] = el.value;
  });
  let url = (data.portal_url || '').trim();
  if (url && !url.startsWith('http')) url = 'http://' + url;
  if (url && !url.includes('/stalker_portal')) url = url.replace(/\/+$/, '') + '/stalker_portal';
  data.portal_url = url;
  $('#set-portal_url').value = url;
  await post('/api/config', data);
  $('#settings-status').textContent = 'Saved. Reconnecting...';
  $('#settings-status').style.color = 'var(--warn)';
  await connectFn();
  $('#settings-status').textContent = 'Connected.';
  $('#settings-status').style.color = 'var(--success)';
}

function exportConfig() {
  api('/api/config').then(r => {
    if (!r.ok) return;
    const blob = new Blob([JSON.stringify(r.config, null, 2)], {type: 'application/json'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'streamwarden-config.json';
    a.click();
    URL.revokeObjectURL(a.href);
    $('#settings-status').textContent = 'Config exported.';
    $('#settings-status').style.color = 'var(--success)';
  });
}

function importConfig(input, connectFn) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async function(e) {
    try {
      const cfg = JSON.parse(e.target.result);
      if (typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error('Invalid config');
      const defaults = await post('/api/detect_defaults', {});
      if (defaults.ok) { cfg.vlc_path = defaults.vlc_path; cfg.download_dir = defaults.download_dir; }
      await post('/api/config', cfg);
      $('#settings-status').textContent = 'Config imported. VLC & download path set for this OS. Reconnecting...';
      $('#settings-status').style.color = 'var(--warn)';
      await loadSettings(connectFn);
      await connectFn();
      $('#settings-status').textContent = 'Config imported and connected.';
      $('#settings-status').style.color = 'var(--success)';
    } catch (err) {
      $('#settings-status').textContent = 'Import failed: ' + err.message;
      $('#settings-status').style.color = 'var(--err)';
    }
    input.value = '';
  };
  reader.readAsText(file);
}

async function changeConfigPath(connectFn) {
  const r = await post('/api/pick_folder', {});
  if (!r.ok || !r.path) return;
  const res = await post('/api/config_path', {path: r.path});
  if (res.ok) {
    $('#config-path-display').value = res.path;
    $('#settings-status').textContent = 'Config moved to ' + res.path;
    $('#settings-status').style.color = 'var(--success)';
    await loadSettings(connectFn);
  } else {
    $('#settings-status').textContent = 'Failed: ' + (res.error || 'unknown error');
    $('#settings-status').style.color = 'var(--err)';
  }
}
