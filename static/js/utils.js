export const $ = s => document.querySelector(s);
export const $$ = s => document.querySelectorAll(s);

export function esc(s) {
  const d = document.createElement('div');
  d.textContent = s || '';
  return d.innerHTML;
}

export async function api(url, opts) {
  const r = await fetch(url, opts);
  return r.json();
}

export async function post(url, body) {
  return api(url, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
}

const _TOAST_ICONS = { info: 'ℹ', success: '✓', error: '✕', warn: '⚠' };

export function toast(msg, type = 'info', duration = 3500) {
  let wrap = document.getElementById('toast-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'toast-wrap';
    document.body.appendChild(wrap);
  }
  const t = document.createElement('div');
  t.className = 'toast toast-' + type;
  t.innerHTML = `<span class="toast-icon">${_TOAST_ICONS[type] || _TOAST_ICONS.info}</span>`
    + `<span class="toast-msg"></span>`;
  t.querySelector('.toast-msg').textContent = msg;
  wrap.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 250);
  }, duration);
}

export function openModal(innerHTML) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const box = document.createElement('div');
  box.className = 'modal-box';
  box.innerHTML = innerHTML;
  backdrop.appendChild(box);
  document.body.appendChild(backdrop);
  requestAnimationFrame(() => backdrop.classList.add('show'));
  const close = () => {
    backdrop.classList.remove('show');
    setTimeout(() => backdrop.remove(), 200);
  };
  backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
  return { backdrop, box, close };
}

export function confirmModal(message, { title = 'Confirm', okLabel = 'Confirm', danger = true } = {}) {
  return new Promise(resolve => {
    const okClass = danger ? 'btn-err' : 'btn-accent';
    const { box, close } = openModal(
      `<div class="modal-title">${esc(title)}</div>`
      + `<div class="modal-msg"></div>`
      + `<div class="modal-actions">`
      + `<button class="btn btn-dim" data-m="cancel">Cancel</button>`
      + `<button class="btn ${okClass}" data-m="ok">${esc(okLabel)}</button></div>`
    );
    box.querySelector('.modal-msg').textContent = message;
    const done = v => { close(); resolve(v); };
    box.querySelector('[data-m="ok"]').addEventListener('click', () => done(true));
    box.querySelector('[data-m="cancel"]').addEventListener('click', () => done(false));
  });
}

export function debounce(fn, ms = 400) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export function getPref(key, fallback = null) {
  try {
    const v = localStorage.getItem('sw_' + key);
    return v === null ? fallback : v;
  } catch (e) { return fallback; }
}

export function setPref(key, value) {
  try { localStorage.setItem('sw_' + key, value); } catch (e) {}
}

export function skeletonList(n = 8) {
  const card = '<div class="skel-card">'
    + '<div class="skel-box skel-poster"></div>'
    + '<div class="skel-lines"><div class="skel-box skel-line mid"></div>'
    + '<div class="skel-box skel-line short"></div></div></div>';
  return '<div class="skel-list">' + card.repeat(n) + '</div>';
}

export function timeAgo(ts) {
  const diff = Math.floor(Date.now() / 1000) - ts;
  if (diff < 60) return 'just now';
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
  if (diff < 604800) return Math.floor(diff / 86400) + 'd ago';
  return new Date(ts * 1000).toLocaleDateString();
}

function _pageNumbers(page, total) {
  const out = [];
  const add = n => { if (!out.includes(n)) out.push(n); };
  add(1);
  for (let p = page - 2; p <= page + 2; p++) {
    if (p > 1 && p < total) add(p);
  }
  if (total > 1) add(total);
  out.sort((a, b) => a - b);
  const withGaps = [];
  for (let i = 0; i < out.length; i++) {
    if (i > 0 && out[i] - out[i - 1] > 1) withGaps.push('...');
    withGaps.push(out[i]);
  }
  return withGaps;
}

export function renderPag(target, page, total, cb) {
  const el = $(target);
  if (total <= 1) { el.innerHTML = ''; return; }
  el.innerHTML = '';

  const prev = document.createElement('button');
  prev.className = 'btn btn-dim btn-sm pag-nav';
  prev.textContent = '◀';
  prev.title = page <= 1 ? 'Jump to last page' : 'Previous';
  prev.onclick = () => cb(page > 1 ? page - 1 : total);
  el.appendChild(prev);

  for (const n of _pageNumbers(page, total)) {
    if (n === '...') {
      const dots = document.createElement('span');
      dots.className = 'pag-dots';
      dots.textContent = '…';
      el.appendChild(dots);
      continue;
    }
    const b = document.createElement('button');
    b.className = 'btn btn-sm pag-num' + (n === page ? ' btn-accent active' : ' btn-dim');
    b.textContent = String(n);
    if (n !== page) b.onclick = () => cb(n);
    el.appendChild(b);
  }

  const next = document.createElement('button');
  next.className = 'btn btn-dim btn-sm pag-nav';
  next.textContent = '▶';
  next.title = page >= total ? 'Jump to first page' : 'Next';
  next.onclick = () => cb(page < total ? page + 1 : 1);
  el.appendChild(next);
}
