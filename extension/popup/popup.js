const api = typeof browser !== "undefined" ? browser : chrome; // Firefox: promise-based `browser` namespace
const $ = (id) => document.getElementById(id);
let found = [];

async function refreshCount() {
  const { inbox } = await api.runtime.sendMessage({ cmd: 'inbox' });
  $('inboxCount').textContent = `${inbox.length} in inbox`;
  return inbox;
}

function render(res) {
  found = res.items;
  if (!found.length) {
    $('status').textContent = `${res.sourceLabel}: nothing extractable on this page. Select text and right-click → "Save selection".`;
    return;
  }
  $('status').textContent = `${res.sourceLabel} · ${found.length} item(s) found`;
  $('items').innerHTML = '';
  found.forEach((it, i) => {
    const d = document.createElement('label');
    d.className = 'item';
    const cb = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true, value: i });
    const box = document.createElement('div');
    const tag = Object.assign(document.createElement('span'), { className: 'tag', textContent: it.type });
    const h = document.createElement('b');
    h.textContent = it.word || it.title;
    const p = document.createElement('p');
    p.textContent = (it.stats ? `[${it.stats}] ` : '') + (it.meaning || it.rule || it.content || it.url || '');
    box.append(tag, h, p);
    d.append(cb, box);
    $('items').append(d);
  });
  $('saveBtn').hidden = false;
}

async function init() {
  await refreshCount();
  const { hubUrl = '' } = await api.storage.local.get('hubUrl');
  $('hubUrl').value = hubUrl;
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  try {
    render(await api.tabs.sendMessage(tab.id, { cmd: 'extract' }));
  } catch {
    $('status').textContent = 'Open a VOA, British Council, Cambridge, Engame or TalkEnglish page (reload it if it was open before installing).';
  }
}

$('saveBtn').onclick = async () => {
  const picked = [...document.querySelectorAll('#items input:checked')].map((c) => found[+c.value]);
  const r = await api.runtime.sendMessage({ cmd: 'enqueue', clips: picked });
  $('msg').textContent = `Added ${r.added}, skipped ${r.duplicate} duplicate(s).`;
  refreshCount();
};
$('hubUrl').onchange = () => api.storage.local.set({ hubUrl: $('hubUrl').value.trim() });
$('openHub').onclick = async () => {
  const url = $('hubUrl').value.trim();
  await api.storage.local.set({ hubUrl: url });
  if (!url) return ($('msg').textContent = 'Enter the hub URL first.');
  const tabs = await api.tabs.query({ url: url.split('#')[0] });
  if (tabs[0]) { await api.tabs.update(tabs[0].id, { active: true }); await api.tabs.reload(tabs[0].id); }
  else await api.tabs.create({ url });
};
$('exportBtn').onclick = async () => {
  const inbox = await refreshCount();
  const blob = new Blob([JSON.stringify({ mejClips: 1, exportedAt: new Date().toISOString(), clips: inbox }, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `mej-clips-${new Date().toISOString().slice(0, 10)}.json` });
  a.click();
};
$('clearBtn').onclick = async () => {
  if (confirm('Remove all clips waiting in the inbox?')) { await api.runtime.sendMessage({ cmd: 'clear' }); refreshCount(); }
};
init();
