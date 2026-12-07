const api = typeof browser !== "undefined" ? browser : chrome; // Firefox: promise-based `browser` namespace
// Inbox storage + context menu. Inbox = clips waiting to be synced into the hub.
async function getInbox() {
  const { inbox = [] } = await api.storage.local.get('inbox');
  return inbox;
}
async function addClips(clips) {
  const inbox = await getInbox();
  // Only dedupe against the inbox: the hub dedupes stored clips itself, so a word deleted in the hub can be clipped again.
  const have = new Set(inbox.map((c) => c.clipId));
  let added = 0, duplicate = 0;
  for (const c of clips) {
    if (have.has(c.clipId)) { duplicate++; continue; }
    have.add(c.clipId);
    inbox.push({ ...c, collectedAt: new Date().toISOString() });
    added++;
  }
  await api.storage.local.set({ inbox });
  await updateBadge(inbox.length);
  return { added, duplicate, total: inbox.length };
}
async function updateBadge(n) {
  await api.browserAction.setBadgeText({ text: n ? String(n) : '' });
  await api.browserAction.setBadgeBackgroundColor({ color: '#3867e8' });
}

api.runtime.onInstalled.addListener(async () => {
  api.contextMenus.create({
    id: 'mej-clip-selection',
    title: 'Save selection to My English Journey',
    contexts: ['selection'],
  });
  updateBadge((await getInbox()).length);
});

api.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'mej-clip-selection' || !tab) return;
  try {
    const res = await api.tabs.sendMessage(tab.id, { cmd: 'selection' });
    if (res && res.clip) await addClips([res.clip]);
  } catch (e) {
    console.warn('MEJ: no content script on this tab', e);
  }
});

api.runtime.onMessage.addListener((msg, _s, sendResponse) => {
  (async () => {
    if (msg.cmd === 'enqueue') sendResponse(await addClips(msg.clips || []));
    else if (msg.cmd === 'inbox') sendResponse({ inbox: await getInbox() });
    else if (msg.cmd === 'ack') {
      // hub confirmed these clipIds are stored -> drop from inbox, remember to avoid re-clipping
      const ids = new Set(msg.ids || []);
      const inbox = (await getInbox()).filter((c) => !ids.has(c.clipId));
      const { synced = [] } = await api.storage.local.get('synced');
      await api.storage.local.set({ inbox, synced: [...new Set([...synced, ...ids])].slice(-5000) });
      await updateBadge(inbox.length);
      sendResponse({ left: inbox.length });
    } else if (msg.cmd === 'saved') {
      const { synced = [] } = await api.storage.local.get('synced');
      sendResponse({ ids: [...synced, ...(await getInbox()).map((c) => c.clipId)] });
    } else if (msg.cmd === 'forget') {
      // clips deleted inside the hub: allow them to show up (and be saved) again
      const gone = new Set(msg.ids || []);
      const { synced = [] } = await api.storage.local.get('synced');
      await api.storage.local.set({ synced: synced.filter((id) => !gone.has(id)) });
      sendResponse({ ok: true });
    } else if (msg.cmd === 'clear') {
      await api.storage.local.set({ inbox: [] });
      await updateBadge(0);
      sendResponse({ ok: true });
    }
  })();
  return true;
});
