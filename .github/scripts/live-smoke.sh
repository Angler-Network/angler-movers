#!/usr/bin/env bash
# Checks the public instance from outside: main page, attribution, one stored note with a data source.
# /api/health gives the status and the build commit; then the main page and one note are checked.
set -euo pipefail

base="${LIVE_BASE_URL%/}"
attribution="Powered by CoinGecko API"
page="$(mktemp)"
reason="${SMOKE_REASON_FILE:-/dev/null}"

fail() {
  echo "::error::$1"
  echo "$1" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  echo "$1" > "$reason"
  exit 1
}

get() {
  local code
  code="$(curl -sS --retry 2 --retry-delay 5 --retry-all-errors -o "$page" -w '%{http_code}' --max-time 30 "$1")" || fail "GET $1: request failed"
  [[ "$code" == 200 ]] || fail "GET $1: HTTP $code"
}

get "$base/api/health"
if ! grep -q '"status":"ok"' "$page"; then
  failing="$(grep -oE '"[a-z]+":\{"state":"failing"' "$page" | cut -d'"' -f2 | paste -sd, - || true)"
  fail "/api/health: degraded, failing dependency: ${failing:-none named (the watchers stopped)}"
fi
commit="$(grep -oE '"commit":"[^"]*"' "$page" | cut -d'"' -f4 || true)"

get "$base/"
note="$(grep -oE 'href="/notes/[^"]+"' "$page" | sed -n 1p | cut -d'"' -f2 || true)"
[[ -n "$note" ]] || fail "main page: the store is empty, no note to check"
grep -q "$attribution" "$page" || fail "main page: no '$attribution' attribution"

get "$base$note"
sources="$(grep -oE 'href="https://(www\.)?(geckoterminal|coingecko)\.com/[^"]*"' "$page" | grep -vF '/en/api' || true)"
[[ -n "$sources" ]] || fail "$note: no CoinGecko data source link"
grep -q "$attribution" "$page" || fail "$note: no '$attribution' attribution"

echo "live smoke passed: $base/ and $base$note (commit ${commit:-unknown})"
