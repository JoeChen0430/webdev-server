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

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/users/signup` `/signin` `/signout` `/profile` | session-based; 400 / 401 on failure |
| GET | `/api/users[?role=FACULTY \| ?name=thor]` | Users screen: all, by role, or by partial first/last name |
| POST | `/api/users` | create user |
| GET, PUT, DELETE | `/api/users/:userId` | PUT responds with the saved user; DELETE also removes the user's enrollments |
| GET | `/api/users/:userId/courses` | enrolled courses (populate); `current` = signed-in user (401 if none) |
| POST | `/api/users/current/courses` | create course + enroll creator (401 if not signed in) |
| POST, DELETE | `/api/users/:uid/courses/:cid` | enroll / unenroll (`uid` may be `current`) |
| GET, POST | `/api/courses` | |
| GET, PUT, DELETE | `/api/courses/:courseId` | PUT responds with the saved course; DELETE also removes its enrollments |
| GET | `/api/courses/:cid/users` | People: users enrolled in a course (populate) |
| GET, POST | `/api/courses/:courseId/modules` | |
| PUT, DELETE | `/api/modules/:moduleId` | PUT responds with the saved module |
| GET, POST | `/api/courses/:courseId/assignments` | |
| GET, PUT, DELETE | `/api/assignments/:assignmentId` | PUT responds with the saved assignment |

Passwords are never returned (`select: false`). Bad input (validation error, duplicate
username) responds 400 with `{ message }`.

Signed-in requests from the React app must use `axios.create({ withCredentials: true })`.
