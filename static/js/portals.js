import { $, api, post, esc, toast, confirmModal } from './utils.js';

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
      if (!(await confirmModal('Delete this portal? Its favorites and history will be lost.', { title: 'Delete Portal', okLabel: 'Delete' }))) return;
      const r = await fetch(`/api/portals/${btn.dataset.idx}`, {method: 'DELETE'});
      const data = await r.json();
      if (data.ok) {
        loadPortalManager();
        loadPortalSwitcher();
        $('#settings-status').textContent = 'Portal deleted.';
        $('#settings-status').style.color = 'var(--success)';
      } else { toast(data.error || 'Cannot delete portal.', 'error'); }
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
    <label>Device Type <span class="opt">(optional)</span></label>
    <div class="hint">Leave blank to reuse your current portal's device profile. Only change if this account uses a different box.</div>
    <input id="new-portal-device" placeholder="inherit from current portal">
    <label>Serial <span class="opt">(optional)</span></label>
    <input id="new-portal-serial" placeholder="inherit from current portal">
    <div class="pf-actions">
      <button class="btn btn-accent btn-sm" id="btn-add-portal">Add</button>
      <button class="btn btn-dim btn-sm" id="btn-test-portal">Test Connection</button>
      <button class="btn btn-dim btn-sm" id="btn-cancel-portal">Cancel</button>
    </div>
    <div class="pf-test-result" id="pf-test-result"></div>
  </div>`;
  $('#btn-add-portal').addEventListener('click', addPortal);
  $('#btn-test-portal').addEventListener('click', testPortal);
  $('#btn-cancel-portal').addEventListener('click', () => { el.innerHTML = ''; });
}

function _portalFormData() {
  return {
    name: $('#new-portal-name').value.trim(),
    portal_url: $('#new-portal-url').value.trim(),
    mac: $('#new-portal-mac').value.trim(),
    device: $('#new-portal-device').value.trim(),
    serial: $('#new-portal-serial').value.trim(),
  };
}

async function testPortal() {
  const d = _portalFormData();
  const out = $('#pf-test-result');
  if (!d.portal_url) { toast('Portal URL is required.', 'warn'); return; }
  const btn = $('#btn-test-portal');
  btn.disabled = true;
  out.textContent = 'Testing connection…';
  out.style.color = 'var(--dim)';
  try {
    const r = await post('/api/portals/test', d);
    if (r.ok) {
      const exp = (r.profile.expire || '').substring(0, 10);
      const who = (r.profile.fname ? ' as ' + r.profile.fname : '') + (exp ? ' — expires ' + exp : '');
      if (r.content_ok) {
        out.textContent = '✓ Connected & content loads' + who;
        out.style.color = 'var(--success)';
        toast('Connection verified', 'success');
      } else {
        out.textContent = '⚠ ' + (r.content_err || 'Connected, but content did not load.');
        out.style.color = 'var(--warn)';
        toast('Connected, but content unavailable', 'warn');
      }
    } else {
      out.textContent = '✕ ' + (r.error || 'Connection failed');
      out.style.color = 'var(--err)';
    }
  } catch (e) {
    out.textContent = '✕ ' + e;
    out.style.color = 'var(--err)';
  } finally {
    btn.disabled = false;
  }
}

async function addPortal() {
  const d = _portalFormData();
  if (!d.portal_url) { toast('Portal URL is required.', 'warn'); return; }
  if (!d.name) d.name = 'Portal';
  const r = await post('/api/portals', d);
  if (r.ok) {
    $('#portal-add-form').innerHTML = '';
    loadPortalManager();
    loadPortalSwitcher();
    $('#settings-status').textContent = 'Portal added.';
    $('#settings-status').style.color = 'var(--success)';
  }
}
