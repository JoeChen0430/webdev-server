import "dotenv/config";
import express from "express";
import cors from "cors";
import session from "express-session";
import type { SessionOptions } from "express-session";
import mongoose from "mongoose";
import Hello from "./Hello";
import Lab5 from "./Lab5/index";
import Lab6 from "./Lab6/index";
import UserRoutes from "./Kambaz/Users/routes";
import CourseRoutes from "./Kambaz/Courses/routes";
import ModuleRoutes from "./Kambaz/Modules/routes";
import AssignmentRoutes from "./Kambaz/Assignments/routes";
import EnrollmentRoutes from "./Kambaz/Enrollments/routes";
import QuizRoutes from "./Kambaz/Quizzes/routes";
import AttemptRoutes from "./Kambaz/Attempts/routes";

// 0) Connect to MongoDB before any route can run a query.
//    Locally: mongodb://127.0.0.1:27017/kambaz. On Render: the Atlas URI (with /kambaz in the path).
const CONNECTION_STRING =
  process.env.DATABASE_CONNECTION_STRING || "mongodb://127.0.0.1:27017/kambaz";
await mongoose.connect(CONNECTION_STRING);

const app = express();

// 1) CORS first: allow cookies, and only from the React app's origin.
//    CLIENT_URL may list several origins separated by commas
//    (e.g. the Vercel production URL and the a6 branch preview URL).
const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""));
app.use(
  cors({
    credentials: true,
    origin: allowedOrigins,
  }),
);

// 2) Sessions, after CORS and before express.json() and the routes.
const sessionOptions: SessionOptions = {
  secret: process.env.SESSION_SECRET || "kambaz",
  resave: false,
  saveUninitialized: false,
};
if (process.env.SERVER_ENV !== "development") {
  // Render sits behind a proxy; the Vercel origin needs a cross-site, secure cookie.
  sessionOptions.proxy = true;
  sessionOptions.cookie = {
    sameSite: "none",
    secure: true,
    domain: process.env.SERVER_URL,
  };
}
app.use(session(sessionOptions));

// 3) Parse JSON request bodies into req.body.
app.use(express.json());

// 4) Routes
UserRoutes(app);
CourseRoutes(app);
ModuleRoutes(app);
AssignmentRoutes(app);
EnrollmentRoutes(app);
QuizRoutes(app);
AttemptRoutes(app);
Lab5(app);
Lab6(app);
Hello(app);

// 5) Express 5 forwards rejected promises from async handlers here.
//    Bad input (validation, a bad id, a duplicate unique username) is a 400, anything else a 500.
app.use((err, req, res, next) => {
  const badRequest =
    err.name === "ValidationError" || err.name === "CastError" || err.code === 11000;
  if (!badRequest) console.error(err);
  res.status(badRequest ? 400 : 500).json({ message: err.message });
});

app.listen(process.env.PORT || 4000);
