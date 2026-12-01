import { v4 as uuidv4 } from "uuid";
import AttemptsDao from "./dao";
import QuizzesDao from "../Quizzes/dao";
import { currentUserOf, isFaculty, requireSignedIn } from "../auth";
import {
  attemptLimit,
  attemptQuestions,
  canSeeQuiz,
  canStillAnswer,
  quizClosed,
  stripQuestion,
  totalPoints,
} from "../Quizzes/projection";
import { gradeAnswers } from "./grading";

// Contract §2 — Attempts. You only ever see your own attempts (rule 10): every lookup is
// keyed by the session user, and an attempt that is not yours answers 404, like a missing one.
//
// FACULTY Preview runs the same requests but is NOT written to the attempts collection
// (contract §5): the preview attempt lives in the faculty member's own session.

const PREVIEWS = "quizPreviews"; // req.session key: { [attemptId]: attempt }
const MAX_PREVIEWS = 20;

// POST response: just enough to start answering, with the answers stripped (rule 3).
const startView = (attempt, quiz) => ({
  _id: attempt._id,
  attemptNumber: attempt.attemptNumber,
  startedAt: attempt.startedAt,
  questions: (quiz.questions ?? []).map(stripQuestion),
});

// Contract §5: in progress → stripped questions; submitted → full questions only once the
// user cannot answer the quiz again and Show Correct Answers allows it (see attemptQuestions).
// The attempt's own answers[].correct / pointsEarned and score are always included.
const attemptView = (attempt, quiz, canAnswerAgain) => ({
  ...attempt,
  questions: attemptQuestions(attempt, quiz, canAnswerAgain),
});

// A FACULTY preview is not in the attempts collection, so there is nothing to count: it
// counts as unable to answer again and follows showCorrectAnswers alone (contract §5).
const PREVIEW_CAN_ANSWER_AGAIN = false;

const forbidden = (res, message) => res.status(403).json({ message });

export default function AttemptRoutes(app) {
  const dao = AttemptsDao();
  const quizzesDao = QuizzesDao();

  const loadVisibleQuiz = async (req, res, quizId) => {
    const quiz = await quizzesDao.findQuizById(quizId);
    if (!canSeeQuiz(currentUserOf(req), quiz)) {
      res.status(404).json({ message: `Unable to find Quiz with ID ${quizId}` }); // rule 2
      return null;
    }
    return quiz;
  };

  // ---------- FACULTY preview (session only) ----------
  const previewsOf = (req) => req.session[PREVIEWS] ?? {};
  const previewsForQuiz = (req, quizId) =>
    Object.values(previewsOf(req))
      .filter((attempt: any) => attempt.quiz === quizId)
      .sort((a: any, b: any) => a.attemptNumber - b.attemptNumber);

  const savePreview = (req, attempt) => {
    const previews = { ...previewsOf(req), [attempt._id]: attempt };
    const ids = Object.keys(previews);
    while (ids.length > MAX_PREVIEWS) delete previews[ids.shift()];
    req.session[PREVIEWS] = previews;
  };

  // Rules 5–7 do not apply: faculty preview any quiz, any time, as often as they like.
  const startPreview = (req, res, quiz) => {
    const me = currentUserOf(req);
    const attempt = {
      _id: uuidv4(),
      quiz: quiz._id,
      user: me._id,
      course: quiz.course,
      attemptNumber: previewsForQuiz(req, quiz._id).length + 1,
      startedAt: new Date(),
      submittedAt: null,
      score: null,
      maxScore: totalPoints(quiz.questions),
      answers: [],
    };
    savePreview(req, attempt);
    res.json(startView(attempt, quiz));
  };

  // ---------- POST /api/quizzes/:qid/attempts — start ----------
  const startAttempt = async (req, res) => {
    const quiz = await loadVisibleQuiz(req, res, req.params.qid);
    if (!quiz) return;
    const me = currentUserOf(req);
    if (isFaculty(me)) {
      startPreview(req, res, quiz);
      return;
    }

    // Already started and not submitted (page refresh, second tab): hand back the same attempt
    // with its original startedAt, instead of burning another attempt or restarting the clock.
    const inProgress = await dao.findInProgressAttempt(quiz._id, me._id);
    if (inProgress) {
      res.json(startView(inProgress, quiz));
      return;
    }

    // Rule 6: access code.
    const accessCode = (quiz.accessCode ?? "").trim();
    if (accessCode && String(req.body?.accessCode ?? "").trim() !== accessCode) {
      forbidden(res, "Incorrect access code");
      return;
    }

    // Rule 7: only between availableDate and untilDate (a missing date = no bound).
    const now = new Date();
    if (quiz.availableDate && now < new Date(quiz.availableDate)) {
      forbidden(res, `This quiz is not available until ${new Date(quiz.availableDate).toISOString()}`);
      return;
    }
    if (quizClosed(quiz, now)) {
      forbidden(res, "This quiz is closed");
      return;
    }

    // A start request that raced this one may have just created the attempt: resume it
    // rather than refuse. Otherwise the attempt limit stands.
    const resumeOrRefuse = async (message) => {
      const raced = await dao.findInProgressAttempt(quiz._id, me._id);
      if (raced) res.json(startView(raced, quiz));
      else forbidden(res, message);
    };

    // Rule 5: attempts already made >= allowed → refuse. Without Multiple Attempts the limit is 1.
    const limit = attemptLimit(quiz);
    const count = await dao.countAttempts(quiz._id, me._id);
    if (count >= limit) {
      await resumeOrRefuse(`No attempts left (${count} of ${limit} used)`);
      return;
    }

    try {
      const attempt = await dao.createAttempt({
        quiz: quiz._id,
        user: me._id,
        course: quiz.course,
        attemptNumber: count + 1,
        startedAt: now,
        maxScore: totalPoints(quiz.questions),
      });
      res.json(startView(attempt, quiz));
    } catch (error) {
      // A concurrent start already created this attemptNumber (unique index): use that one.
      if (error.code !== 11000) throw error;
      await resumeOrRefuse(`No attempts left (${limit} of ${limit} used)`);
    }
  };

  // ---------- PUT /api/attempts/:aid — submit ----------
  // Rule 4: only { question, answer } is read from the body; the server grades.
  const submitAttempt = async (req, res) => {
    const { aid } = req.params;
    const me = currentUserOf(req);
    const notFound = () =>
      res.status(404).json({ message: `Unable to find Attempt with ID ${aid}` });

    const preview = previewsOf(req)[aid];
    if (preview) {
      if (preview.submittedAt) {
        forbidden(res, "This attempt was already submitted");
        return;
      }
      const quiz = await quizzesDao.findQuizById(preview.quiz);
      if (!quiz) {
        notFound();
        return;
      }
      const submitted = {
        ...preview,
        ...gradeAnswers(quiz.questions ?? [], req.body?.answers),
        submittedAt: new Date(),
      };
      savePreview(req, submitted);
      res.json(attemptView(submitted, quiz, PREVIEW_CAN_ANSWER_AGAIN));
      return;
    }

    const attempt = await dao.findAttemptForUser(aid, me._id); // rule 10
    if (!attempt) {
      notFound();
      return;
    }
    if (attempt.submittedAt) {
      forbidden(res, "This attempt was already submitted");
      return;
    }
    const quiz = await quizzesDao.findQuizById(attempt.quiz);
    if (!canSeeQuiz(me, quiz)) {
      notFound();
      return;
    }
    const graded = gradeAnswers(quiz.questions ?? [], req.body?.answers);
    const saved = await dao.submitAttempt(aid, me._id, graded);
    if (!saved) {
      forbidden(res, "This attempt was already submitted"); // lost a race with another submit
      return;
    }
    const mine = await dao.findAttemptsForQuizAndUser(quiz._id, me._id); // includes `saved`
    res.json(attemptView(saved, quiz, canStillAnswer(quiz, mine)));
  };

  // ---------- GET — my attempts ----------
  // All of them, oldest first, plus whether the user can still answer the quiz. Even the
  // "latest" route loads all (at most howManyAttempts), since that decision needs them.
  const myAttempts = async (req, quiz) => {
    const me = currentUserOf(req);
    if (isFaculty(me)) {
      return { attempts: previewsForQuiz(req, quiz._id), canAnswerAgain: PREVIEW_CAN_ANSWER_AGAIN };
    }
    const attempts = await dao.findAttemptsForQuizAndUser(quiz._id, me._id); // rule 10
    return { attempts, canAnswerAgain: canStillAnswer(quiz, attempts) };
  };

  const findMyAttempts = async (req, res) => {
    const quiz = await loadVisibleQuiz(req, res, req.params.qid);
    if (!quiz) return;
    const { attempts, canAnswerAgain } = await myAttempts(req, quiz);
    res.json(attempts.map((attempt) => attemptView(attempt, quiz, canAnswerAgain)));
  };

  const findMyLatestAttempt = async (req, res) => {
    const quiz = await loadVisibleQuiz(req, res, req.params.qid);
    if (!quiz) return;
    const { attempts, canAnswerAgain } = await myAttempts(req, quiz);
    const latest = attempts.at(-1);
    if (!latest) {
      res.status(404).json({ message: "No attempts for this quiz yet" });
      return;
    }
    res.json(attemptView(latest, quiz, canAnswerAgain));
  };

  app.post("/api/quizzes/:qid/attempts", requireSignedIn, startAttempt);
  app.put("/api/attempts/:aid", requireSignedIn, submitAttempt);
  app.get("/api/quizzes/:qid/attempts", requireSignedIn, findMyAttempts);
  app.get("/api/quizzes/:qid/attempts/latest", requireSignedIn, findMyLatestAttempt);
}
