import { $, api, post, esc } from './utils.js';

export async function loadPortalSwitcher() {
  const r = await api('/api/portals');
  if (!r.ok) return;
  const el = $('#portal-switcher');
  if (r.portals.length <= 1) { el.innerHTML = ''; return; }
  let opts = '';
  r.portals.forEach(p => {
    opts += `<option value="${p.index}" ${p.active ? 'selected' : ''}>${esc(p.name)}</option>`;
  });
  el.innerHTML = `<div class="ps-label">Portal</div><select id="portal-select">${opts}</select>`;
  $('#portal-select').addEventListener('change', e => switchPortal(e.target.value));
}

async function switchPortal(idx) {
  await post('/api/portals/switch', {index: parseInt(idx)});
  window.location.reload();
}

export async function loadPortalManager() {
  const r = await api('/api/portals');
  if (!r.ok) return;
  const el = $('#portal-manager');
  if (!r.portals.length) {
    el.innerHTML = '<div class="empty" style="padding:10px">No portals configured.</div>';
    return;
  }
  el.innerHTML = '<div class="portal-list">' + r.portals.map(p => {
    const isActive = p.active;
    return `<div class="portal-item ${isActive ? 'active' : ''}">
      <div style="flex:1">
        <div class="pi-name">${esc(p.name)}${isActive ? ' <span style="color:var(--success);font-size:10px">● Active</span>' : ''}</div>
        <div class="pi-url">${esc(p.portal_url || 'No URL set')}</div>
      </div>
      <div class="pi-actions">
        ${!isActive ? `<button class="btn btn-accent btn-sm" data-action="switch-portal" data-idx="${p.index}">Switch</button>` : ''}
        <button class="btn btn-err btn-sm" data-action="delete-portal" data-idx="${p.index}">Delete</button>
      </div>
    </div>`;
  }).join('') + '</div>';

  el.querySelectorAll('[data-action="switch-portal"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await post('/api/portals/switch', {index: parseInt(btn.dataset.idx)});
      window.location.reload();
    });
  });
  el.querySelectorAll('[data-action="delete-portal"]').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this portal? Its favorites and history will be lost.')) return;
      const r = await fetch(`/api/portals/${btn.dataset.idx}`, {method: 'DELETE'});
      const data = await r.json();
      if (data.ok) {
        loadPortalManager();
        loadPortalSwitcher();
        $('#settings-status').textContent = 'Portal deleted.';
        $('#settings-status').style.color = 'var(--success)';
      } else { alert(data.error || 'Cannot delete portal.'); }
    });
  });
}

export function showAddPortal() {
  const el = $('#portal-add-form');
  if (el.innerHTML) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="portal-form">
    <label>Portal Name</label>
    <input id="new-portal-name" placeholder="My Portal">
    <label>Portal URL</label>
    <input id="new-portal-url" placeholder="http://example.com/stalker_portal">
    <label>MAC Address</label>
    <div class="hint">If purchasing IPTV directly without a streaming device, tell your reseller to use <strong>00:1A:79:00:00:00</strong></div>
    <input id="new-portal-mac" placeholder="00:1A:79:00:00:00">
    <div class="pf-actions">
      <button class="btn btn-accent btn-sm" id="btn-add-portal">Add</button>
      <button class="btn btn-dim btn-sm" id="btn-cancel-portal">Cancel</button>
    </div>
  </div>`;
  $('#btn-add-portal').addEventListener('click', addPortal);
  $('#btn-cancel-portal').addEventListener('click', () => { el.innerHTML = ''; });
}

async function addPortal() {
  const name = $('#new-portal-name').value.trim();
  const url = $('#new-portal-url').value.trim();
  const mac = $('#new-portal-mac').value.trim();
  if (!url) { alert('Portal URL is required.'); return; }
  const r = await post('/api/portals', {name: name || 'Portal', portal_url: url, mac});
  if (r.ok) {
    $('#portal-add-form').innerHTML = '';
    loadPortalManager();
    loadPortalSwitcher();
    $('#settings-status').textContent = 'Portal added.';
    $('#settings-status').style.color = 'var(--success)';
  }
}
