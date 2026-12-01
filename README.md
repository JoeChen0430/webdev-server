# webdev-server

Express.js HTTP server for the Kambaz application.
Since Chapter 6 (A6) the Kambaz data lives in MongoDB through Mongoose
(schema → model → DAO → routes). Lab 5 still uses in-memory objects and arrays.

## Run

```bash
npm install
npm run dev   # nodemon --exec tsx index.ts  (auto-restart)
npm start     # tsx index.ts                 (what Render runs)
```

MongoDB must be running first (locally `mongod` on port 27017). The server connects
before it starts listening; if MongoDB is unreachable it stops after about 30 seconds.

Copy `.env.example` to `.env` (never commit `.env`):

```
SERVER_ENV=development
CLIENT_URL=http://localhost:3000
SERVER_URL=http://localhost:4000
SESSION_SECRET=super secret session phrase
DATABASE_CONNECTION_STRING=mongodb://127.0.0.1:27017/kambaz
```

`CLIENT_URL` may list several origins separated by commas (e.g. Vercel production + a6 preview).
On Render, `DATABASE_CONNECTION_STRING` is the Atlas URI with `/kambaz` before the `?`.

### Seed data

`Kambaz/Database/*.json` are the seed files. Import each one into the collection with the
same name in the `kambaz` database (Compass → ADD DATA → Import JSON or CSV file):
`users`, `courses`, `modules`, `assignments`, `enrollments`.

## Routes

### Lab 5 (in memory)

| Method | Path |
| --- | --- |
| GET | `/`, `/hello`, `/lab5/welcome` |
| GET | `/lab5/{add,subtract,multiply,divide}/:a/:b` |
| GET | `/lab5/calculator?operation=add\|subtract\|multiply\|divide&a=&b=` |
| GET | `/lab5/assignment`, `/lab5/assignment/title`, `/lab5/assignment/title/:newTitle` |
| GET | `/lab5/assignment/score/:newScore`, `/lab5/assignment/completed/:completed` |
| GET | `/lab5/module`, `/lab5/module/name`, `/lab5/module/name/:newName` |
| GET | `/lab5/module/description`, `/lab5/module/description/:newDescription` |
| GET | `/lab5/todos[?completed=true]`, `/lab5/todos/create`, `/lab5/todos/:id` |
| GET | `/lab5/todos/:id/delete`, `/lab5/todos/:id/title/:title` |
| GET | `/lab5/todos/:id/completed/:completed`, `/lab5/todos/:id/description/:description` |
| POST | `/lab5/todos` (body = todo, responds with the new todo) |
| PUT | `/lab5/todos/:id` (body = updates, 404 if missing) |
| DELETE | `/lab5/todos/:id` (404 if missing) |

### Lab 6 (MongoDB `todos` collection)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/lab6/status` | `{ connected, state, database, host }` |
| GET, POST | `/lab6/todos[?completed=true]` | |
| GET, PUT, DELETE | `/lab6/todos/:id` | 404 if missing |

The client's Lab 6 demos call these when `NEXT_PUBLIC_USE_EXPRESS_LAB6=1`.

### Kambaz (MongoDB)

Who may do what is decided on the server from the session role (`Kambaz/auth.ts`):
401 = not signed in, 403 = wrong role. Reads of course content stay open.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/users/signup` `/signin` `/signout` `/profile` | session-based; 400 / 401 on failure. Signup role: FACULTY or STUDENT (anything else → STUDENT) |
| GET | `/api/users[?role=FACULTY \| ?name=thor]` | Users screen: all, by role, or by partial first/last name |
| POST | `/api/users` | ADMIN only |
| GET | `/api/users/:userId` | |
| PUT | `/api/users/:userId` | yourself or ADMIN; only ADMIN can change `role`. Responds with the saved user |
| DELETE | `/api/users/:userId` | ADMIN only; also removes the user's enrollments and attempts |
| GET | `/api/users/:userId/courses` | Dashboard. `current` = signed-in user (401 if none): FACULTY → authored + enrolled, others → enrolled |
| POST | `/api/users/current/courses` | FACULTY: create course (author = you) + enroll you |
| POST, DELETE | `/api/users/:uid/courses/:cid` | enroll / unenroll. `uid` = `current` or your own id; FACULTY / ADMIN may pass anyone's |
| GET | `/api/courses` | all courses (students browse to enroll) |
| POST | `/api/courses` | FACULTY: same as `/api/users/current/courses` |
| GET | `/api/courses/:courseId` | |
| PUT, DELETE | `/api/courses/:courseId` | FACULTY. PUT responds with the saved course; DELETE also removes its enrollments, quizzes, attempts |
| GET | `/api/courses/:cid/users` | People: users enrolled in a course (populate) |
| GET / POST | `/api/courses/:courseId/modules` | POST: FACULTY |
| PUT, DELETE | `/api/modules/:moduleId` | FACULTY. PUT responds with the saved module |
| GET / POST | `/api/courses/:courseId/assignments` | POST: FACULTY |
| GET / PUT, DELETE | `/api/assignments/:assignmentId` | PUT, DELETE: FACULTY. PUT responds with the saved assignment |

### Quizzes (final project — see `docs/api-contract.md`)

All need a signed-in user. Writes are FACULTY only. FACULTY get full questions; everyone else
gets them with the answers stripped and without `accessCode`, and only for published quizzes
(an unpublished one is a 404). `points` is always computed from the questions.

| Method | Path | Notes |
| --- | --- | --- |
| GET / POST | `/api/courses/:cid/quizzes` | POST: FACULTY, creates with defaults, responds with the quiz |
| GET | `/api/quizzes/:qid` | |
| PUT, DELETE | `/api/quizzes/:qid` | FACULTY. PUT = metadata (a `questions` array is accepted too); DELETE also removes attempts |
| PUT | `/api/quizzes/:qid/publish` | FACULTY, body `{ published: Boolean }` |
| GET / POST | `/api/quizzes/:qid/questions` | POST: FACULTY, appends, responds with the new question |
| PUT, DELETE | `/api/quizzes/:qid/questions/:questionId` | FACULTY. PUT merges into the question and responds with it |
| POST | `/api/quizzes/:qid/attempts` | start: checks access code, available/until, attempt limit (403). Resumes an unsubmitted attempt |
| PUT | `/api/attempts/:aid` | submit `{ answers: [{ question, answer }] }`; graded on the server; once only |
| GET | `/api/quizzes/:qid/attempts` | my attempts, oldest first |
| GET | `/api/quizzes/:qid/attempts/latest` | my latest attempt (404 if none) |

Every attempt response carries `questions`. While the attempt is in progress they are always
stripped. A submitted attempt gets the full questions (with the correct answers) only when
both of these hold (contract §5; `revealsCorrectAnswers` in `Kambaz/Quizzes/projection.ts`,
checked on every response):

1. **Show Correct Answers** allows it:

   | `showCorrectAnswers` | Allows the correct answers |
   | --- | --- |
   | `Immediately` (default, also when unset) | yes |
   | `After Due Date` | only once `dueDate` has passed (no `dueDate` = not yet); appears without resubmitting |
   | `Never` | no |

   Any other value is rejected with 400.

2. **The student can no longer answer the quiz** (`canStillAnswer`), so the answers cannot be
   copied into another attempt. That is the case when either
   - all attempts are used: their attempts for this quiz ≥ the limit (1 without Multiple
     Attempts, otherwise `howManyAttempts`), or
   - the quiz is closed: `untilDate` has passed, so the attempts left can never be started
     (rule 7) and hiding the answers would only punish the student.

   An attempt still in progress always counts as "can still answer": it can be submitted,
   so the earlier attempts stay hidden until it is.

The second condition sits on top of the setting and never replaces it: a closed quiz set to
`After Due Date` with `dueDate` still ahead shows nothing. Because both are checked on every
response, the answers appear on all of the student's attempts the moment the last one is
submitted (or the quiz closes), and disappear again if the faculty allows another attempt.
Whatever happens, the score and the attempt's own `answers[].correct` / `pointsEarned` are
always returned: students always see what they got right and wrong, just not what the right
answer was.

FACULTY Preview uses the same attempt routes but is kept in the session, not in `attempts`,
so there are no attempts to count: a preview counts as "can no longer answer" and follows
`showCorrectAnswers` alone.

Passwords are never returned (`select: false`). Bad input (validation error, duplicate
username) responds 400 with `{ message }`.

Signed-in requests from the React app must use `axios.create({ withCredentials: true })`.

## Tests

`scripts/` holds end-to-end checks that talk to a running server with `curl`. Each one makes
its own throwaway `e2e_*` users, course and quizzes and deletes them at the end, even if a
check fails halfway. They need `curl`, `python3` and `mongosh`.

| Script | Covers |
| --- | --- |
| `scripts/e2e.sh` | contract §3 rules 1–10, grading, faculty preview not stored |
| `scripts/e2e2.sh` | quiz list filtering, `/questions` projection, question CRUD, deleting a quiz deletes its attempts |
| `scripts/e2e3.sh` | course / module / assignment writes need the session cookie (401 without), reads do not |
| `scripts/e2e4.sh` | correct answers after submitting: Immediately / After Due Date / Never, bad value, hidden while the student can still answer (attempts left, attempt open), shown once the quiz closes, preview |

```bash
npm run dev                # in another terminal; local kambaz DB on :4000
scripts/e2e.sh             # each script exits non-zero if any check fails
```

To keep your own data out of it, point the server and the scripts at a scratch database.
`MONGO_URI` must be the database the server is using, since a few checks count documents directly:

```bash
DATABASE_CONNECTION_STRING=mongodb://127.0.0.1:27017/kambaz_test PORT=4100 npx tsx index.ts
API=http://localhost:4100/api MONGO_URI=mongodb://127.0.0.1:27017/kambaz_test scripts/e2e4.sh
```

The scratch database needs the seed data first (see [Seed data](#seed-data)).
