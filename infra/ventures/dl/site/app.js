const list = document.getElementById('list'), msg = document.getElementById('msg');
let data = { groups: [], items: [] }, links = {};
const mb = n => n == null ? '' : (n / 1048576).toFixed(1) + ' MB';
function render() {
  list.textContent = '';
  for (const g of data.groups) {
    const items = data.items.filter(i => i.group === g.id);
    if (!items.length) continue;
    const h = document.createElement('h2'); h.textContent = g.title; list.append(h);
    for (const it of items) {
      const row = document.createElement('div'); row.className = 'item';
      const t = document.createElement('div'); t.textContent = it.title;
      const s = document.createElement('small');
      s.textContent = [it.version && 'v' + it.version, it.os, mb(it.size), it.notes].filter(Boolean).join(' · ');
      t.append(s);
      const a = document.createElement('a'); a.className = 'btn';
      const href = it.free ? '/get/' + it.id : links[it.id];
      a.textContent = !it.ready ? 'Coming soon' : href ? 'Download' : 'Locked';
      if (href && it.ready) a.href = href; else a.setAttribute('aria-disabled', 'true');
      row.append(t, a); list.append(row);
    }
  }
}
fetch('/api/items').then(r => r.json()).then(j => { data = j; render(); });
document.getElementById('unlock').addEventListener('submit', async e => {
  e.preventDefault(); msg.textContent = 'Checking…';
  const r = await fetch('/api/unlock', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ key: document.getElementById('key').value }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { msg.textContent = j.error || 'Could not unlock.'; return; }
  links = j.links; msg.textContent = `Unlocked ${Object.keys(links).length} downloads. Links work for ${j.minutes} minutes.`;
  render();
});
