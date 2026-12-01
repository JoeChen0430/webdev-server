#!/bin/bash
# Show Correct Answers (contract §5): a submitted attempt carries the correct answers only
# when the quiz's setting allows it AND the student can no longer answer the quiz (attempts
# used up, or the quiz closed). The server decides on every response, so the same attempt is
# re-read after each change (e.g. "After Due Date" opens up once the date passes).
set -u
# Usage: scripts/e2e4.sh            (server on :4000, local kambaz DB)
#        API=http://localhost:4100/api MONGO_URI=mongodb://127.0.0.1:27017/kambaz_test scripts/e2e4.sh
# MONGO_URI must point at the same database the server uses.
API=${API:-http://localhost:4000/api}
MONGO_URI=${MONGO_URI:-mongodb://127.0.0.1:27017/kambaz}
TMP="$(mktemp -d)"   # cookie jars live here, never inside the repo
FAC="$TMP/f4.jar"; STU="$TMP/s4.jar"
STAMP=$(date +%s)
FAILED=0
FUTURE=$(python3 -c 'import datetime as d;print((d.datetime.now(d.timezone.utc)+d.timedelta(days=1)).isoformat())')
PAST=$(python3 -c 'import datetime as d;print((d.datetime.now(d.timezone.utc)-d.timedelta(days=1)).isoformat())')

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
# Reads an attempt from stdin and prints "revealed" if any question still carries an
# answer field, "hidden" if none does, plus the score and how many answers[].correct exist.
shape() {
  python3 -c '
import sys, json
a = json.load(sys.stdin)
qs = a.get("questions", [])
leak = any("trueFalseAnswer" in q or "possibleAnswers" in q or
           any("correct" in c for c in q.get("choices", [])) for q in qs)
marks = sum(1 for x in a.get("answers", []) if "correct" in x)
print(("revealed" if leak else "hidden"), a.get("score"), marks, len(qs))'
}
# The student's attempt list as one word per attempt, oldest first: "revealed hidden".
shapes() {
  curl -s -b "$STU" "$API/quizzes/$QID/attempts" | python3 -c '
import sys, json
def leak(q): return ("trueFalseAnswer" in q or "possibleAnswers" in q or
                    any("correct" in c for c in q.get("choices", [])))
print(" ".join("revealed" if any(leak(q) for q in a["questions"]) else "hidden"
               for a in json.load(sys.stdin)))'
}
QUESTIONS='[
  {"type":"MULTIPLE_CHOICE","title":"MC","points":4,"question":"?",
   "choices":[{"text":"right","correct":true},{"text":"wrong","correct":false}]},
  {"type":"TRUE_FALSE","title":"TF","points":3,"question":"?","trueFalseAnswer":true},
  {"type":"FILL_IN_BLANK","title":"FIB","points":2,"question":"?","possibleAnswers":["secret"]}]'
# A new published quiz in the test course; $1 = extra fields. Prints its _id.
mkquiz() {
  curl -s -b "$FAC" -H 'Content-Type: application/json' \
    -d "{\"title\":\"SCA\",\"published\":true,$1,\"questions\":$QUESTIONS}" \
    "$API/courses/$CID/quizzes" | jid
}
setting() { # $1 = JSON body for PUT /quizzes/:qid; prints the status code
  curl -s -b "$FAC" -X PUT -H 'Content-Type: application/json' -d "$1" \
    -o /dev/null -w '%{http_code}' "$API/quizzes/$QID"
}
latest() { curl -s -b "$STU" "$API/quizzes/$QID/attempts/latest" | shape; }
start() { curl -s -b "$1" -X POST -H 'Content-Type: application/json' -d '{}' "$API/quizzes/$QID/attempts"; }
submit() { # $1 = cookie jar, $2 = attempt id, $3 = body (default: no answers)
  local body='{"answers":[]}'
  [ $# -ge 3 ] && body=$3
  curl -s -b "$1" -X PUT -H 'Content-Type: application/json' -d "$body" "$API/attempts/$2"
}
attempt() { submit "$1" "$(start "$1" | jid)" | shape; } # start + submit; prints the shape

curl -s --retry 30 --retry-delay 1 --retry-connrefused -o /dev/null "$API/courses" || {
  echo "server never came up"; exit 1; }
echo "server up"

curl -s -c "$FAC" -H 'Content-Type: application/json' \
  -d "{\"username\":\"e2e_fac4_$STAMP\",\"password\":\"pw\",\"role\":\"FACULTY\"}" \
  "$API/users/signup" > /dev/null
curl -s -c "$STU" -H 'Content-Type: application/json' \
  -d "{\"username\":\"e2e_stu4_$STAMP\",\"password\":\"pw\",\"role\":\"STUDENT\"}" \
  "$API/users/signup" > /dev/null
CID=$(curl -s -b "$FAC" -H 'Content-Type: application/json' \
  -d '{"name":"E2E4","number":"E2E4"}' "$API/users/current/courses" | jid)

echo
echo "--- default ---"
NEW=$(curl -s -b "$FAC" -H 'Content-Type: application/json' -d '{}' "$API/courses/$CID/quizzes")
echo "$NEW" | grep -q '"showCorrectAnswers":"Immediately"' \
  && pass "a new quiz defaults to Immediately" || fail "default: $NEW"

# One attempt allowed (the default), so after submitting only the setting decides.
QID=$(mkquiz '"showCorrectAnswers":"Never"')
[ -n "$QID" ] && pass "quiz created with Never (1 attempt)" || { fail "quiz create"; exit 1; }

echo
echo "--- Never: the submit response itself ---"
START=$(start "$STU")
BODY=$(echo "$START" | python3 -c '
import sys, json
s = json.load(sys.stdin)
q = {x["title"]: x for x in s["questions"]}
right = [c for c in q["MC"]["choices"] if c["text"] == "right"][0]["_id"]
print(json.dumps({"answers": [
  {"question": q["MC"]["_id"], "answer": right},
  {"question": q["TF"]["_id"], "answer": False},
  {"question": q["FIB"]["_id"], "answer": "SECRET"}]}))')
SUB=$(submit "$STU" "$(echo "$START" | jid)" "$BODY")
read -r SHAPE SCORE MARKS NQ <<< "$(echo "$SUB" | shape)"
[ "$SHAPE" = "hidden" ] && pass "Never: submit response has no correct answers" || fail "Never leaked: $SUB"
[ "$SCORE" = "6" ] && [ "$MARKS" = "3" ] && [ "$NQ" = "3" ] \
  && pass "Never: still gets score 6 and right/wrong for all 3 questions" \
  || fail "Never: score=$SCORE marks=$MARKS questions=$NQ"
echo "$SUB" | grep -q 'secret' && fail "LEAK: possibleAnswers text in the submit response" \
  || pass "Never: fill-in-the-blank answer text absent"
read -r SHAPE _ <<< "$(latest)"
[ "$SHAPE" = "hidden" ] && pass "Never: GET latest hidden" || fail "Never: GET latest revealed"
[ "$(shapes)" = "hidden" ] && pass "Never: GET attempts list hidden" || fail "Never: GET attempts revealed"

echo
echo "--- Immediately ---"
setting '{"showCorrectAnswers":"Immediately"}' > /dev/null
read -r SHAPE _ <<< "$(latest)"
[ "$SHAPE" = "revealed" ] && pass "Immediately: the same attempt now shows the answers" \
  || fail "Immediately: still hidden"

echo
echo "--- After Due Date ---"
setting "{\"showCorrectAnswers\":\"After Due Date\",\"dueDate\":\"$FUTURE\"}" > /dev/null
read -r SHAPE _ <<< "$(latest)"
[ "$SHAPE" = "hidden" ] && pass "After Due Date, due tomorrow: hidden" || fail "revealed before the due date"
setting '{"dueDate":null}' > /dev/null
read -r SHAPE _ <<< "$(latest)"
[ "$SHAPE" = "hidden" ] && pass "After Due Date, no due date: hidden" || fail "revealed with no due date"
setting "{\"dueDate\":\"$PAST\"}" > /dev/null
read -r SHAPE _ <<< "$(latest)"
[ "$SHAPE" = "revealed" ] && pass "After Due Date, due yesterday: revealed, no resubmit needed" \
  || fail "still hidden after the due date"

echo
echo "--- bad value ---"
[ "$(setting '{"showCorrectAnswers":"Sometimes"}')" = "400" ] \
  && pass "unknown value -> 400" || fail "unknown value accepted"

echo
echo "--- Immediately, 3 attempts: hidden until the last one is in ---"
QID=$(mkquiz '"showCorrectAnswers":"Immediately","multipleAttempts":true,"howManyAttempts":3')
read -r SHAPE _ <<< "$(attempt "$STU")"
[ "$SHAPE" = "hidden" ] && pass "attempt 1 of 3: submit response has no answer fields" \
  || fail "attempt 1 of 3 revealed"
read -r SHAPE _ <<< "$(attempt "$STU")"
[ "$SHAPE" = "hidden" ] && pass "attempt 2 of 3: hidden" || fail "attempt 2 of 3 revealed"
A3=$(start "$STU" | jid)
# 3 of 3 started, so countAttempts already equals the limit; attempt 3 can still be submitted.
[ "$(shapes)" = "hidden hidden hidden" ] \
  && pass "attempt 3 open: attempts 1 and 2 still hidden (nothing to copy into it)" \
  || fail "answers visible while the last attempt is open: $(shapes)"
read -r SHAPE _ <<< "$(submit "$STU" "$A3" | shape)"
[ "$SHAPE" = "revealed" ] && pass "attempt 3 of 3: submit response has the answers" \
  || fail "last attempt still hidden"
[ "$(shapes)" = "revealed revealed revealed" ] && pass "all used: attempt 1 shows them too" \
  || fail "list after the last attempt: $(shapes)"
setting '{"howManyAttempts":4}' > /dev/null
read -r SHAPE _ <<< "$(latest)"
[ "$SHAPE" = "hidden" ] && pass "faculty allows a 4th attempt: hidden again" \
  || fail "revealed although an attempt is left"
setting '{"howManyAttempts":3,"showCorrectAnswers":"Never"}' > /dev/null
read -r SHAPE _ <<< "$(latest)"
[ "$SHAPE" = "hidden" ] && pass "all used but Never: hidden" || fail "Never revealed after the last attempt"

echo
echo "--- quiz closed with attempts left ---"
QID=$(mkquiz '"showCorrectAnswers":"Immediately","multipleAttempts":true,"howManyAttempts":3')
attempt "$STU" > /dev/null
setting "{\"untilDate\":\"$PAST\"}" > /dev/null
read -r SHAPE _ <<< "$(latest)"
[ "$SHAPE" = "revealed" ] && pass "1 of 3 used, untilDate passed: revealed (the 2 left can never be used)" \
  || fail "closed quiz still hides the answers"
[ "$(curl -s -b "$STU" -X POST -H 'Content-Type: application/json' -d '{}' \
  -o /dev/null -w '%{http_code}' "$API/quizzes/$QID/attempts")" = "403" ] \
  && pass "and a new attempt is refused with 403 (rule 7)" || fail "closed quiz let a new attempt start"
setting "{\"showCorrectAnswers\":\"After Due Date\",\"dueDate\":\"$FUTURE\"}" > /dev/null
read -r SHAPE _ <<< "$(latest)"
[ "$SHAPE" = "hidden" ] && pass "closed but After Due Date, due tomorrow: still hidden (setting still applies)" \
  || fail "closing the quiz overrode After Due Date"
# Closed while an attempt is open: it can still be submitted, so nothing is shown until it is.
setting '{"showCorrectAnswers":"Immediately","untilDate":null}' > /dev/null
A2=$(start "$STU" | jid)
setting "{\"untilDate\":\"$PAST\"}" > /dev/null
[ "$(shapes)" = "hidden hidden" ] && pass "closed while attempt 2 is open: attempt 1 hidden" \
  || fail "answers visible while an attempt is still open: $(shapes)"
read -r SHAPE _ <<< "$(submit "$STU" "$A2" | shape)"
[ "$SHAPE" = "revealed" ] && pass "attempt 2 submitted after closing: revealed" \
  || fail "closed, nothing open, still hidden"

echo
echo "--- faculty preview: nothing to count, the setting alone decides ---"
QID=$(mkquiz '"showCorrectAnswers":"Immediately","multipleAttempts":true,"howManyAttempts":3')
read -r SHAPE _ <<< "$(attempt "$FAC")"
[ "$SHAPE" = "revealed" ] && pass "Immediately, 3 allowed: preview 1 already shows the answers" \
  || fail "preview hidden under Immediately"
setting '{"showCorrectAnswers":"Never"}' > /dev/null
read -r SHAPE SCORE _ <<< "$(attempt "$FAC")"
[ "$SHAPE" = "hidden" ] && [ "$SCORE" = "0" ] \
  && pass "Never: preview hidden, score 0, like the student's" || fail "preview: $SHAPE score=$SCORE"
[ "$(mongosh --quiet "$MONGO_URI" --eval "db.attempts.countDocuments({quiz:'$QID'})")" = "0" ] \
  && pass "previews not stored in attempts" || fail "preview attempts were stored"

echo
[ "$FAILED" = "0" ] && echo "ALL SHOW-CORRECT-ANSWERS CHECKS PASSED" || echo "SOME CHECKS FAILED"
exit $FAILED
