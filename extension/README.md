# My English Journey Collector (Firefox only)

1. Firefox: `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → pick `extension/manifest.json` (lasts until Firefox restarts).
   Or run `npx web-ext run --source-dir extension` from the repo root. Permanent install needs signing (`npx web-ext sign`) or Developer Edition/Nightly.
2. Serve the hub: `python3 -m http.server 8080` in the repo root → http://localhost:8080/my_english_journey.html
   (or open the file directly and allow it; Firefox grants file:// via the manifest match).
3. On a VOA / British Council / Cambridge / Engame / TalkEnglish page: click the toolbar icon → tick items → **Save selected to inbox**.
   Or select text → right-click → *Save selection to My English Journey*.
4. Open the hub (popup → *Open hub & sync*). Clips merge automatically, de-duplicated by `clipId`.
   Fallback: *Download JSON*, then hub → *Import backup* (accepts clip files without replacing data).

Tests: `NODE_PATH=<dir with jsdom> node --test extension/test/` (jsdom ≥27 needs Node 22+; not added to package.json).
