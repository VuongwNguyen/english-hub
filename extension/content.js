const api = typeof browser !== "undefined" ? browser : chrome; // Firefox: promise-based `browser` namespace
// Runs on supported learning sites. Answers popup requests with extracted clips.
api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.cmd === 'extract') {
    sendResponse(self.MEJ_EXTRACT.extract(document, location.href));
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
