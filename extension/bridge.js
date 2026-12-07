const api = typeof browser !== "undefined" ? browser : chrome; // Firefox: promise-based `browser` namespace
// Runs only on the hub page (must contain <meta name="mej-hub">). Moves clips inbox -> hub.
(function () {
  if (!document.querySelector('meta[name="mej-hub"]')) return;
  const post = (data) => window.postMessage({ mej: true, from: 'bridge', ...data }, '*');

  async function push() {
    const { inbox } = await api.runtime.sendMessage({ cmd: 'inbox' });
    post({ type: 'clips', clips: inbox || [] });
  }
  window.addEventListener('message', async (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.mej !== true || d.from !== 'hub') return;
    if (d.type === 'hub-ready' || d.type === 'pull') await push();
    if (d.type === 'forget') await api.runtime.sendMessage({ cmd: 'forget', ids: d.ids });
    if (d.type === 'ack') await api.runtime.sendMessage({ cmd: 'ack', ids: d.ids });
  });
  api.storage.onChanged.addListener((ch, area) => {
    if (area === 'local' && ch.inbox) push();
  });
  post({ type: 'present' });
  push();
})();
