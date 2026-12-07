const api = typeof browser !== "undefined" ? browser : chrome; // Firefox: promise-based `browser` namespace
// Runs on supported learning sites. Answers popup requests with extracted clips.
api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.cmd === 'extract') {
    const res = self.MEJ_EXTRACT.extract(document, location.href);
    // Engame flashcard app page: no lesson content, but progress is in localStorage.
    if (res.source === 'engame' && document.getElementById('start-btn')) {
      const keys = Object.keys(localStorage).filter((k) => /^(eq_|el)/.test(k));
      let wd = null;
      try { wd = JSON.parse(localStorage.getItem('eq_word_data') || 'null'); } catch (e) {}
      const n = wd ? Object.keys(wd).length : 0;
      res.diag = `eq_word_data: ${n} word(s) tracked. Storage keys: ${keys.join(', ') || 'none'}`;
      if (n) {
        fetch(new URL('/words.json', location.href).href)
          .then((r) => { if (!r.ok) throw new Error('words.json HTTP ' + r.status); return r.json(); })
          .then((words) => {
            const out = self.MEJ_EXTRACT.fromEngameProgress(words, wd, location.href);
            out.diag = res.diag + ` -> ${out.items.length} clip(s)`;
            sendResponse(out);
          })
          .catch((err) => { res.diag += ' | ' + err.message; sendResponse(res); });
        return true;
      }
    }
    sendResponse(res);
  } else if (msg && msg.cmd === 'selection') {
    const sel = window.getSelection();
    const text = sel ? sel.toString() : '';
    let ctx = '';
    if (sel && sel.rangeCount) {
      let n = sel.getRangeAt(0).commonAncestorContainer;
      if (n.nodeType === 3) n = n.parentElement;
      const block = n && n.closest ? n.closest('p, li, td, div') : null;
      ctx = block ? block.textContent : '';
    }
    sendResponse({ clip: self.MEJ_EXTRACT.fromSelection(text, ctx, location.href) });
  }
  return true;
});
