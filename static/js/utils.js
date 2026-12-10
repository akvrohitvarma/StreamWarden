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

export function timeAgo(ts) {
  const diff = Math.floor(Date.now() / 1000) - ts;
  if (diff < 60) return 'just now';
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
  if (diff < 604800) return Math.floor(diff / 86400) + 'd ago';
  return new Date(ts * 1000).toLocaleDateString();
}

export function renderPag(target, page, total, cb) {
  const el = $(target);
  if (total <= 1) { el.innerHTML = ''; return; }
  el.innerHTML = '';
  const prev = document.createElement('button');
  prev.className = 'btn btn-dim btn-lg';
  prev.textContent = '◀  Previous';
  prev.disabled = page <= 1;
  prev.onclick = () => { if(page>1) cb(page-1); };

  const info = document.createElement('span');
  info.textContent = `Page ${page} of ${total}`;

  const next = document.createElement('button');
  next.className = 'btn btn-accent btn-lg';
  next.textContent = 'Next  ▶';
  next.disabled = page >= total;
  next.onclick = () => { if(page<total) cb(page+1); };

  el.appendChild(prev);
  el.appendChild(info);
  el.appendChild(next);
}
