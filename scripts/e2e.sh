#!/bin/bash
# End-to-end check of the Quizzes contract against the local server.
# Creates two throwaway users and one quiz; cleans up at the end.
set -u
# Usage: scripts/e2e.sh            (server on :4000, local kambaz DB)
#        API=http://localhost:4100/api MONGO_URI=mongodb://127.0.0.1:27017/kambaz_test scripts/e2e.sh
# MONGO_URI must point at the same database the server uses.
API=${API:-http://localhost:4000/api}
MONGO_URI=${MONGO_URI:-mongodb://127.0.0.1:27017/kambaz}
TMP="$(mktemp -d)"   # cookie jars live here, never inside the repo
FAC="$TMP/faculty.jar"
STU="$TMP/student.jar"
rm -f "$FAC" "$STU"

STAMP=$(date +%s)
FU="e2e_fac_$STAMP"
SU="e2e_stu_$STAMP"

cleanup() {
  echo
  echo "--- cleanup ---"
  mongosh --quiet "$MONGO_URI" --eval "
    db.attempts.deleteMany({quiz:'${QID:-}'});
    db.quizzes.deleteMany({_id:'${QID:-}'});
    db.courses.deleteMany({_id:'${CID:-}'});
    db.enrollments.deleteMany({course:'${CID:-}'});
    db.users.deleteMany({username:/^e2e_/});
  " >/dev/null 2>&1 && echo "  removed test data"
  rm -rf "$TMP"
}
trap cleanup EXIT
pass() { echo "  PASS  $1"; }
fail() { echo "  FAIL  $1"; FAILED=1; }
FAILED=0

# Wait for the server to accept connections.
curl -s --retry 30 --retry-delay 1 --retry-connrefused -o /dev/null "$API/courses" || {
  echo "server never came up"; exit 1; }
echo "server up"

echo
echo "--- signup ---"
FACJSON=$(curl -s -c "$FAC" -H 'Content-Type: application/json' \
  -d "{\"username\":\"$FU\",\"password\":\"pw\",\"role\":\"FACULTY\"}" "$API/users/signup")
STUJSON=$(curl -s -c "$STU" -H 'Content-Type: application/json' \
  -d "{\"username\":\"$SU\",\"password\":\"pw\",\"role\":\"STUDENT\"}" "$API/users/signup")
echo "$FACJSON" | grep -q '"role":"FACULTY"' && pass "signup honors role=FACULTY" || fail "signup role FACULTY: $FACJSON"
echo "$STUJSON" | grep -q '"role":"STUDENT"' && pass "signup honors role=STUDENT" || fail "signup role STUDENT: $STUJSON"

# Rule 3.1 check: can a student claim ADMIN at signup?
ADMJSON=$(curl -s -H 'Content-Type: application/json' \
  -d "{\"username\":\"e2e_adm_$STAMP\",\"password\":\"pw\",\"role\":\"ADMIN\"}" "$API/users/signup")
echo "$ADMJSON" | grep -q '"role":"STUDENT"' && pass "signup refuses self-assigned ADMIN (falls back to STUDENT)" \
  || fail "self-assigned ADMIN got through: $ADMJSON"

echo
echo "--- course + quiz (faculty) ---"
CID=$(curl -s -b "$FAC" -H 'Content-Type: application/json' \
  -d '{"name":"E2E Course","number":"E2E1","description":"d","image":"/images/reactjs.png"}' \
  "$API/users/current/courses" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("_id",""))')
[ -n "$CID" ] && pass "faculty created course $CID" || { fail "course create"; exit 1; }

QID=$(curl -s -b "$FAC" -H 'Content-Type: application/json' -d '{
  "title":"E2E Quiz","accessCode":"OPEN1","shuffleAnswers":true,
  "questions":[
    {"type":"MULTIPLE_CHOICE","title":"Capital","points":10,"question":"Capital of France?",
     "choices":[{"text":"Paris","correct":true},{"text":"Lyon","correct":false}]},
    {"type":"TRUE_FALSE","title":"TF","points":5,"question":"Sky is blue","trueFalseAnswer":false},
    {"type":"FILL_IN_BLANK","title":"FIB","points":5,"question":"2+2=?","possibleAnswers":["Four","4"]}
  ]}' "$API/courses/$CID/quizzes" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("_id",""))')
[ -n "$QID" ] && pass "faculty created quiz $QID" || { fail "quiz create"; exit 1; }

FACQ=$(curl -s -b "$FAC" "$API/quizzes/$QID")
echo "$FACQ" | grep -q '"points":20' && pass "rule 9: points summed server-side (20)" \
  || fail "points not summed: $(echo "$FACQ" | head -c 200)"
echo "$FACQ" | grep -q '"correct":true' && pass "faculty projection keeps answers" || fail "faculty lost answers"

echo
echo "--- rule 2: unpublished quiz is invisible to students ---"
curl -s -b "$STU" -o /dev/null -w '%{http_code}\n' "$API/quizzes/$QID" | grep -q 404 \
  && pass "student GET unpublished quiz -> 404" || fail "student saw an unpublished quiz"

curl -s -b "$STU" -X PUT -H 'Content-Type: application/json' -d '{"title":"hacked"}' \
  -o /dev/null -w '%{http_code}\n' "$API/quizzes/$QID" | grep -qE '40[13]' \
  && pass "rule 1: student PUT quiz refused" || fail "student edited a quiz"

curl -s -b "$FAC" -X PUT -H 'Content-Type: application/json' -d '{"published":true}' \
  -o /dev/null "$API/quizzes/$QID/publish"
echo "  (published)"

echo
echo "--- rule 3: student must not receive answers ---"
STUQ=$(curl -s -b "$STU" "$API/quizzes/$QID")
echo "$STUQ" | grep -q '"correct"' && fail "LEAK: choices[].correct reached a student" || pass "no choices[].correct"
echo "$STUQ" | grep -q 'trueFalseAnswer' && fail "LEAK: trueFalseAnswer reached a student" || pass "no trueFalseAnswer"
echo "$STUQ" | grep -q 'possibleAnswers' && fail "LEAK: possibleAnswers reached a student" || pass "no possibleAnswers"
echo "$STUQ" | grep -q 'accessCode' && fail "LEAK: accessCode reached a student" || pass "no accessCode"
echo "$STUQ" | grep -q '"points":20' && pass "student still sees total points" || fail "student lost points"

echo
echo "--- rule 6: access code ---"
curl -s -b "$STU" -X POST -H 'Content-Type: application/json' -d '{"accessCode":"WRONG"}' \
  -o /dev/null -w '%{http_code}\n' "$API/quizzes/$QID/attempts" | grep -q 403 \
  && pass "wrong access code -> 403" || fail "wrong access code accepted"

START=$(curl -s -b "$STU" -X POST -H 'Content-Type: application/json' -d '{"accessCode":"OPEN1"}' \
  "$API/quizzes/$QID/attempts")
AID=$(echo "$START" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("_id",""))')
[ -n "$AID" ] && pass "correct access code starts attempt $AID" || { fail "start: $START"; exit 1; }
echo "$START" | grep -q '"correct"\|trueFalseAnswer\|possibleAnswers' \
  && fail "LEAK: start response carried answers" || pass "start response is stripped too"

echo
echo "--- rule 4 + 8 + §4: grading ---"
# Answer Q1 correctly by choice _id, Q2 correctly (false), Q3 with wrong case ("four").
python3 - "$QID" "$AID" "$STU" "$API" <<'PY' > "$TMP/submit.json"
import json,subprocess,sys
qid,aid,jar,api=sys.argv[1:5]
quiz=json.loads(subprocess.run(["curl","-s","-b",jar,f"{api}/quizzes/{qid}"],capture_output=True,text=True).stdout)
qs={q["title"]:q for q in quiz["questions"]}
paris=[c for c in qs["Capital"]["choices"] if c["text"]=="Paris"][0]["_id"]
body={"answers":[
  {"question":qs["Capital"]["_id"],"answer":paris},
  {"question":qs["TF"]["_id"],"answer":False},
  {"question":qs["FIB"]["_id"],"answer":"  four  "},
  {"question":qs["Capital"]["_id"],"answer":paris,"correct":True,"pointsEarned":999},
]}
print(subprocess.run(["curl","-s","-b",jar,"-X","PUT","-H","Content-Type: application/json",
  "-d",json.dumps(body),f"{api}/attempts/{aid}"],capture_output=True,text=True).stdout)
PY
SUB=$(cat "$TMP/submit.json")
echo "$SUB" | grep -q '"score":20' && pass "score 20/20 (MC by _id, TF=false, FIB case/space-insensitive)" \
  || fail "score wrong: $(echo "$SUB" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d.get("score"),"/",d.get("maxScore"))' 2>/dev/null || echo "$SUB" | head -c 300)"
echo "$SUB" | grep -q '999' && fail "client-supplied pointsEarned was stored" || pass "rule 4: client score/correct ignored"
echo "$SUB" | grep -q '"correct":true' && pass "submitted view reveals answers (contract §5)" || fail "no feedback after submit"

echo
echo "--- rule 5: attempt limit ---"
curl -s -b "$STU" -X POST -H 'Content-Type: application/json' -d '{"accessCode":"OPEN1"}' \
  -o /dev/null -w '%{http_code}\n' "$API/quizzes/$QID/attempts" | grep -q 403 \
  && pass "second attempt refused (multipleAttempts=false)" || fail "attempt limit not enforced"

echo
echo "--- rule 10: attempts are per-user ---"
OTHER=$(curl -s -c "$TMP/o.jar" -H 'Content-Type: application/json' \
  -d "{\"username\":\"e2e_oth_$STAMP\",\"password\":\"pw\",\"role\":\"STUDENT\"}" "$API/users/signup")
curl -s -b "$TMP/o.jar" -X PUT -H 'Content-Type: application/json' -d '{"answers":[]}' \
  -o /dev/null -w '%{http_code}\n' "$API/attempts/$AID" | grep -q 404 \
  && pass "another student PUT on my attempt -> 404" || fail "cross-user attempt access"
curl -s -b "$TMP/o.jar" "$API/quizzes/$QID/attempts" | grep -q "$AID" \
  && fail "another student listed my attempt" || pass "another student's list excludes my attempt"

echo
echo "--- §5: faculty preview is not persisted ---"
PAID=$(curl -s -b "$FAC" -X POST -H 'Content-Type: application/json' -d '{}' \
  "$API/quizzes/$QID/attempts" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("_id",""))')
[ -n "$PAID" ] && pass "faculty preview started (no access code needed)" || fail "faculty preview"
COUNT=$(mongosh --quiet "$MONGO_URI" --eval "db.attempts.countDocuments({quiz:'$QID'})" 2>/dev/null)
[ "$COUNT" = "1" ] && pass "attempts collection holds only the student's 1 attempt (preview not written)" \
  || fail "attempts collection has $COUNT docs, expected 1"

echo
[ "$FAILED" = "0" ] && echo "ALL CHECKS PASSED" || echo "SOME CHECKS FAILED"
exit $FAILED
