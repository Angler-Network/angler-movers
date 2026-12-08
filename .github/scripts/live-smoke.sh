#!/usr/bin/env bash
# Checks the public instance from outside: main page, attribution, one stored note with a data source.
set -euo pipefail

base="${LIVE_BASE_URL%/}"
attribution="Powered by CoinGecko API"
page="$(mktemp)"

fail() {
  echo "::error::$1"
  echo "$1" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  exit 1
}

get() {
  local code
  code="$(curl -sS -o "$page" -w '%{http_code}' --max-time 30 "$1")" || fail "GET $1: request failed"
  [[ "$code" == 200 ]] || fail "GET $1: HTTP $code"
}

get "$base/"
grep -q "$attribution" "$page" || fail "main page: no '$attribution' attribution"

note="$(grep -oE 'href="/notes/[^"]+"' "$page" | head -n 1 | cut -d'"' -f2)"
[[ -n "$note" ]] || fail "main page: no stored note listed"

get "$base$note"
grep -qE 'https://(www\.)?(geckoterminal|coingecko)\.com/' "$page" || fail "$note: no Coingecko data source link"
grep -q "$attribution" "$page" || fail "$note: no '$attribution' attribution"

echo "live smoke passed: $base/ and $base$note"
