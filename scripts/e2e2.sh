#!/bin/bash
# Gap test: the endpoints the first e2e run did not cover.
#   - GET /api/courses/:cid/quizzes      (list-level rule 2 filtering + projection)
#   - GET /api/quizzes/:qid/questions    (the obvious back door for answers)
#   - POST/PUT/DELETE questions          (faculty-only, and 404s)
#   - DELETE /api/quizzes/:qid           (does it take its attempts with it)
set -u
# Usage: scripts/e2e2.sh            (server on :4000, local kambaz DB)
#        API=http://localhost:4100/api MONGO_URI=mongodb://127.0.0.1:27017/kambaz_test scripts/e2e2.sh
# MONGO_URI must point at the same database the server uses.
API=${API:-http://localhost:4000/api}
MONGO_URI=${MONGO_URI:-mongodb://127.0.0.1:27017/kambaz}
TMP="$(mktemp -d)"   # cookie jars live here, never inside the repo
FAC="$TMP/f2.jar"; STU="$TMP/s2.jar"
rm -f "$FAC" "$STU"
STAMP=$(date +%s)
FAILED=0
cleanup() {
  echo
  echo "--- cleanup ---"
  mongosh --quiet "$MONGO_URI" --eval "
    db.quizzes.deleteMany({course:'${CID:-}'});
    db.attempts.deleteMany({course:'${CID:-}'});
    db.courses.deleteMany({_id:'${CID:-}'});
    db.enrollments.deleteMany({course:'${CID:-}'});
    db.users.deleteMany({username:/^e2e_/});
  " >/dev/null 2>&1 && echo "  removed test data"
  rm -rf "$TMP"
}
trap cleanup EXIT
pass() { echo "  PASS  $1"; }
fail() { echo "  FAIL  $1"; FAILED=1; }
jid() { python3 -c 'import sys,json;print(json.load(sys.stdin).get("_id",""))'; }

curl -s --retry 30 --retry-delay 1 --retry-connrefused -o /dev/null "$API/courses" || {
  echo "server never came up"; exit 1; }
echo "server up"

curl -s -c "$FAC" -H 'Content-Type: application/json' \
  -d "{\"username\":\"e2e_fac2_$STAMP\",\"password\":\"pw\",\"role\":\"FACULTY\"}" \
  "$API/users/signup" > /dev/null
curl -s -c "$STU" -H 'Content-Type: application/json' \
  -d "{\"username\":\"e2e_stu2_$STAMP\",\"password\":\"pw\",\"role\":\"STUDENT\"}" \
  "$API/users/signup" > /dev/null

CID=$(curl -s -b "$FAC" -H 'Content-Type: application/json' \
  -d '{"name":"E2E2","number":"E2E2","description":"d","image":"/images/reactjs.png"}' \
  "$API/users/current/courses" | jid)

mkq() { # $1 = title, $2 = published
  curl -s -b "$FAC" -H 'Content-Type: application/json' -d "{
    \"title\":\"$1\",
    \"questions\":[{\"type\":\"MULTIPLE_CHOICE\",\"title\":\"Q\",\"points\":7,
      \"question\":\"?\",\"choices\":[{\"text\":\"yes\",\"correct\":true},{\"text\":\"no\",\"correct\":false}]},
      {\"type\":\"FILL_IN_BLANK\",\"title\":\"F\",\"points\":3,\"question\":\"?\",\"possibleAnswers\":[\"secret\"]}]}" \
    "$API/courses/$CID/quizzes" | jid
}
PUB=$(mkq "Published Quiz"); DRAFT=$(mkq "Draft Quiz")
curl -s -b "$FAC" -X PUT -H 'Content-Type: application/json' -d '{"published":true}' \
  -o /dev/null "$API/quizzes/$PUB/publish"

echo
echo "--- rule 2 at the LIST level (not covered last time) ---"
FLIST=$(curl -s -b "$FAC" "$API/courses/$CID/quizzes")
SLIST=$(curl -s -b "$STU" "$API/courses/$CID/quizzes")
[ "$(echo "$FLIST" | python3 -c 'import sys,json;print(len(json.load(sys.stdin)))')" = "2" ] \
  && pass "faculty list shows both quizzes" || fail "faculty list: $FLIST"
[ "$(echo "$SLIST" | python3 -c 'import sys,json;print(len(json.load(sys.stdin)))')" = "1" ] \
  && pass "student list shows only the published one" || fail "student list: $SLIST"
echo "$SLIST" | grep -q "Draft Quiz" && fail "LEAK: draft quiz title in student list" || pass "draft title absent"
echo "$SLIST" | grep -q '"correct"\|possibleAnswers' \
  && fail "LEAK: list projection carried answers" || pass "list projection strips answers"
echo "$SLIST" | grep -q '"points":10' && pass "list still sums points (10)" || fail "list points: $SLIST"

echo
echo "--- GET /questions: the back door ---"
SQ=$(curl -s -b "$STU" "$API/quizzes/$PUB/questions")
echo "$SQ" | grep -q '"correct"' && fail "LEAK: /questions gave a student choices[].correct" || pass "no correct flag"
echo "$SQ" | grep -q 'secret' && fail "LEAK: /questions gave a student possibleAnswers" || pass "no possibleAnswers"
echo "$SQ" | grep -q '"text":"yes"' && pass "student still gets choice text" || fail "choice text missing: $SQ"
curl -s -b "$STU" -o /dev/null -w '%{http_code}\n' "$API/quizzes/$DRAFT/questions" | grep -q 404 \
  && pass "student /questions on a draft -> 404" || fail "student read a draft's questions"
FQ=$(curl -s -b "$FAC" "$API/quizzes/$PUB/questions")
echo "$FQ" | grep -q 'secret' && pass "faculty /questions keeps answers" || fail "faculty lost answers"

echo
echo "--- questions CRUD ---"
NQ=$(curl -s -b "$FAC" -H 'Content-Type: application/json' \
  -d '{"type":"TRUE_FALSE","title":"added","points":5,"question":"q","trueFalseAnswer":true}' \
  "$API/quizzes/$PUB/questions")
QID3=$(echo "$NQ" | jid)
[ -n "$QID3" ] && pass "faculty added a question" || fail "add question: $NQ"
curl -s -b "$FAC" "$API/quizzes/$PUB" | grep -q '"points":15' \
  && pass "rule 9: total repriced to 15 after the add" || fail "points not repriced"

curl -s -b "$STU" -X POST -H 'Content-Type: application/json' \
  -d '{"type":"TRUE_FALSE","title":"hack","points":1,"question":"q","trueFalseAnswer":true}' \
  -o /dev/null -w '%{http_code}\n' "$API/quizzes/$PUB/questions" | grep -qE '40[13]' \
  && pass "rule 1: student POST question refused" || fail "student added a question"
curl -s -b "$STU" -X DELETE -o /dev/null -w '%{http_code}\n' \
  "$API/quizzes/$PUB/questions/$QID3" | grep -qE '40[13]' \
  && pass "rule 1: student DELETE question refused" || fail "student deleted a question"

UPD=$(curl -s -b "$FAC" -X PUT -H 'Content-Type: application/json' \
  -d '{"title":"renamed","points":20}' "$API/quizzes/$PUB/questions/$QID3")
echo "$UPD" | grep -q '"title":"renamed"' && pass "faculty updated a question" || fail "update: $UPD"
curl -s -b "$FAC" -X PUT -H 'Content-Type: application/json' -d '{"title":"x"}' \
  -o /dev/null -w '%{http_code}\n' "$API/quizzes/$PUB/questions/nope" | grep -q 404 \
  && pass "unknown question id -> 404" || fail "unknown question id not 404"
curl -s -b "$FAC" -X DELETE -o /dev/null "$API/quizzes/$PUB/questions/$QID3"
curl -s -b "$FAC" "$API/quizzes/$PUB" | grep -q '"points":10' \
  && pass "delete question repriced back to 10" || fail "points after delete"

echo
echo "--- DELETE quiz takes its attempts ---"
AID=$(curl -s -b "$STU" -X POST -H 'Content-Type: application/json' -d '{}' \
  "$API/quizzes/$PUB/attempts" | jid)
[ -n "$AID" ] && pass "student started an attempt" || fail "attempt start"
BEFORE=$(mongosh --quiet "$MONGO_URI" --eval "db.attempts.countDocuments({quiz:'$PUB'})")
curl -s -b "$FAC" -X DELETE -o /dev/null "$API/quizzes/$PUB"
AFTER=$(mongosh --quiet "$MONGO_URI" --eval "db.attempts.countDocuments({quiz:'$PUB'})")
[ "$BEFORE" = "1" ] && [ "$AFTER" = "0" ] \
  && pass "deleting the quiz removed its attempt ($BEFORE -> $AFTER)" \
  || fail "orphaned attempts: before=$BEFORE after=$AFTER"
curl -s -b "$FAC" -X DELETE -o /dev/null -w '%{http_code}\n' "$API/quizzes/$PUB" | grep -q 404 \
  && pass "second DELETE -> 404" || fail "second delete not 404"

echo
[ "$FAILED" = "0" ] && echo "ALL GAP CHECKS PASSED" || echo "SOME GAP CHECKS FAILED"
exit $FAILED
