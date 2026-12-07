#!/usr/bin/env bash
# Serve ONLY my_english_journey.html on http://localhost:8080 and open it in Firefox.
# (Not a plain http.server on the repo root: that would expose .env.local.)
# Usage: scripts/hub.sh [port]     Stop with Ctrl+C.
set -euo pipefail
PORT="${1:-${HUB_PORT:-8080}}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
URL="http://localhost:${PORT}/my_english_journey.html"

if ss -ltn "sport = :${PORT}" 2>/dev/null | grep -q LISTEN; then
  echo "Port ${PORT} is busy. Try: scripts/hub.sh 8081" >&2; exit 1
fi

( sleep 1; command -v firefox >/dev/null && nohup firefox "$URL" >/dev/null 2>&1 & ) &
echo "Hub: $URL  (Ctrl+C to stop)"
exec python3 -I - "$ROOT/my_english_journey.html" "$PORT" <<'PY'
import sys, http.server
FILE, PORT = sys.argv[1], int(sys.argv[2])
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.split('?')[0] not in ('/', '/my_english_journey.html'):
            self.send_error(404); return
        body = open(FILE, 'rb').read()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
PY
