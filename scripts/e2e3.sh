#!/bin/bash
# Confirms the reported 401: the 8 course / module / assignment writes that were
# using cookie-less axios. Each is sent twice — without a cookie, then with a
# faculty cookie — so the diagnosis is proven, not assumed.
set -u
# Usage: scripts/e2e3.sh            (server on :4000, local kambaz DB)
#        API=http://localhost:4100/api MONGO_URI=mongodb://127.0.0.1:27017/kambaz_test scripts/e2e3.sh
# MONGO_URI must point at the same database the server uses.
API=${API:-http://localhost:4000/api}
MONGO_URI=${MONGO_URI:-mongodb://127.0.0.1:27017/kambaz}
TMP="$(mktemp -d)"   # cookie jars live here, never inside the repo
FAC="$TMP/f3.jar"; rm -f "$FAC"
STAMP=$(date +%s)
FAILED=0
cleanup() {
  echo
  echo "--- cleanup ---"
  mongosh --quiet "$MONGO_URI" --eval "
    db.courses.deleteMany({_id:'${CID:-}'});
    db.modules.deleteMany({course:'${CID:-}'});
    db.assignments.deleteMany({course:'${CID:-}'});
    db.enrollments.deleteMany({course:'${CID:-}'});
    db.users.deleteMany({username:/^e2e_/});
  " >/dev/null 2>&1 && echo "  removed test data"
  rm -rf "$TMP"
}
trap cleanup EXIT
pass() { echo "  PASS  $1"; }
fail() { echo "  FAIL  $1"; FAILED=1; }
jid() { python3 -c 'import sys,json;print(json.load(sys.stdin).get("_id",""))'; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

curl -s --retry 30 --retry-delay 1 --retry-connrefused -o /dev/null "$API/courses" || {
  echo "server never came up"; exit 1; }
echo "server up"

curl -s -c "$FAC" -H 'Content-Type: application/json' \
  -d "{\"username\":\"e2e_fac3_$STAMP\",\"password\":\"pw\",\"role\":\"FACULTY\"}" \
  "$API/users/signup" > /dev/null

CID=$(curl -s -b "$FAC" -H 'Content-Type: application/json' \
  -d '{"name":"E2E3","number":"E2E3","description":"d","image":"/images/reactjs.png"}' \
  "$API/users/current/courses" | jid)
MID=$(curl -s -b "$FAC" -H 'Content-Type: application/json' -d '{"name":"M1"}' \
  "$API/courses/$CID/modules" | jid)
AID=$(curl -s -b "$FAC" -H 'Content-Type: application/json' -d '{"title":"A1","points":10}' \
  "$API/courses/$CID/assignments" | jid)

# check <label> <method> <url> [body]
check() {
  local label=$1 method=$2 url=$3 body=${4:-}
  local args=(-X "$method" -H 'Content-Type: application/json')
  [ -n "$body" ] && args+=(-d "$body")
  local no=$(code "${args[@]}" "$url")
  local yes=$(code -b "$FAC" "${args[@]}" "$url")
  if [ "$no" = "401" ] && [ "$yes" != "401" ] && [ "$yes" != "403" ]; then
    pass "$label — no cookie: $no, faculty cookie: $yes"
  else
    fail "$label — no cookie: $no (want 401), faculty cookie: $yes (want 2xx)"
  fi
}

echo
echo "--- the 8 writes that were using cookie-less axios ---"
check "updateCourse       (client.ts:115)" PUT    "$API/courses/$CID" '{"name":"renamed"}'
check "createModule       (client.ts:149)" POST   "$API/courses/$CID/modules" '{"name":"M2"}'
check "updateModule       (client.ts:165)" PUT    "$API/modules/$MID" '{"name":"M1b"}'
check "createAssignment   (client.ts:191)" POST   "$API/courses/$CID/assignments" '{"title":"A2","points":5}'
check "updateAssignment   (client.ts:199)" PUT    "$API/assignments/$AID" '{"title":"A1b","points":5}'
check "deleteAssignment   (client.ts:207)" DELETE "$API/assignments/$AID"
check "deleteModule       (client.ts:157)" DELETE "$API/modules/$MID"
check "deleteCourse       (client.ts:110)" DELETE "$API/courses/$CID"

echo
echo "--- the reads must keep working with no cookie ---"
for u in "$API/courses" "$API/courses/$CID/modules" "$API/courses/$CID/assignments"; do
  c=$(code "$u")
  [ "$c" = "200" ] && pass "GET ${u#$API} -> $c" || fail "GET ${u#$API} -> $c (want 200)"
done

echo
[ "$FAILED" = "0" ] && echo "DIAGNOSIS CONFIRMED — all 8 need the cookie, reads do not" \
  || echo "SOMETHING DID NOT MATCH THE REPORT"
exit $FAILED
