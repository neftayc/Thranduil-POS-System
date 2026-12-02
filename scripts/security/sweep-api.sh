#!/usr/bin/env bash
# F0-T10: calls every route under server/api without a session and reports any status other than 401/404.
# Usage: bash scripts/security/sweep-api.sh [base_url]   (default http://localhost:3000)
# Allowed exceptions (public by design): auth/sign-in, auth/sign-out, agent/identification/{lookup,approve},
# agent/context, agent/instructions, agent/identification (connector token: 401 or 503).
set -u
BASE="${1:-http://localhost:3000}"
cd "$(dirname "$0")/../../server/api"
ALLOWED='^(auth/sign-in|auth/sign-out|agent/identification/lookup|agent/identification/approve|agent/context|agent/instructions|agent/identification)$'
total=0; bad=0
while IFS= read -r f; do
  base=${f%.ts}
  case "$base" in *"[...]"*) continue;; esac
  method=GET
  case "$base" in *.post) method=POST;; *.patch) method=PATCH;; *.delete) method=DELETE;; *.put) method=PUT;; esac
  route=$(echo "$base" | sed -E 's/\.(get|post|patch|delete|put)$//; s#/index$##; s#^index$##')
  path=$(echo "$route" | sed -E 's#\[[^]]+\]#00000000-0000-0000-0000-000000000000#g')
  status=$(curl -s -o /dev/null -w '%{http_code}' -X "$method" -H 'content-type: application/json' --data-binary '{}' -m 30 "$BASE/api/$path")
  total=$((total+1))
  if [ "$status" != 401 ] && [ "$status" != 404 ]; then
    if echo "$route" | grep -Eq "$ALLOWED"; then
      printf "permitida  %-6s %-48s %s\n" "$method" "/api/$path" "$status"
    else
      bad=$((bad+1)); printf "ABIERTA    %-6s %-48s %s\n" "$method" "/api/$path" "$status"
    fi
  fi
done < <(find . -name '*.ts' | sed 's#^\./##' | sort)
echo "rutas: $total · abiertas fuera de la lista: $bad"
[ "$bad" = 0 ]
