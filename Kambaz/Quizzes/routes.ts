import QuizzesDao from "./dao";
import CoursesDao from "../Courses/dao";
import AttemptsDao from "../Attempts/dao";
import { currentUserOf, isFaculty, requireFaculty, requireSignedIn } from "../auth";
import { canSeeQuiz, fullQuiz, questionsFor, quizFor } from "./projection";

// Contract §2 — Quizzes and Questions.
// Every route needs a signed-in user (what you get depends on your role);
// every write is FACULTY only, with the role read from the session (rule 1).
export default function QuizRoutes(app) {
  const dao = QuizzesDao();
  const coursesDao = CoursesDao();
  const attemptsDao = AttemptsDao();

  const notFound = (res, quizId) =>
    res.status(404).json({ message: `Unable to find Quiz with ID ${quizId}` });

  // Loads a quiz the current user may see. An unpublished quiz answers a student with the
  // same 404 as a missing one, so its existence does not leak (rule 2).
  const loadVisibleQuiz = async (req, res) => {
    const quiz = await dao.findQuizById(req.params.qid);
    if (!canSeeQuiz(currentUserOf(req), quiz)) {
      notFound(res, req.params.qid);
      return null;
    }
    return quiz;
  };

  // ---------- quizzes ----------
  const findQuizzesForCourse = async (req, res) => {
    const user = currentUserOf(req);
    const quizzes = await dao.findQuizzesForCourse(req.params.cid, {
      publishedOnly: !isFaculty(user), // rule 2
    });
    res.json(quizzes.map((quiz) => quizFor(user, quiz)));
  };

  const createQuiz = async (req, res) => {
    const { cid } = req.params;
    if (!(await coursesDao.findCourseById(cid))) {
      res.status(404).json({ message: `Unable to find Course with ID ${cid}` });
      return;
    }
    const quiz = await dao.createQuiz(cid, req.body);
    res.json(fullQuiz(quiz));
  };

  const findQuizById = async (req, res) => {
    const quiz = await loadVisibleQuiz(req, res);
    if (!quiz) return;
    res.json(quizFor(currentUserOf(req), quiz));
  };

  const updateQuiz = async (req, res) => {
    const { qid } = req.params;
    const status = await dao.updateQuiz(qid, req.body);
    if (status.matchedCount === 0) {
      notFound(res, qid);
      return;
    }
    res.json(fullQuiz(await dao.findQuizById(qid)));
  };

  // Attempts go with their quiz.
  const deleteQuiz = async (req, res) => {
    const { qid } = req.params;
    await attemptsDao.deleteAttemptsForQuiz(qid);
    const status = await dao.deleteQuiz(qid);
    if (status.deletedCount === 0) {
      notFound(res, qid);
      return;
    }
    res.json(status);
  };

  const publishQuiz = async (req, res) => {
    const { qid } = req.params;
    const { published } = req.body ?? {};
    if (typeof published !== "boolean") {
      res.status(400).json({ message: "Body must be { published: true | false }" });
      return;
    }
    const status = await dao.setPublished(qid, published);
    if (status.matchedCount === 0) {
      notFound(res, qid);
      return;
    }
    res.json(fullQuiz(await dao.findQuizById(qid)));
  };

  // ---------- questions ----------
  const findQuestions = async (req, res) => {
    const quiz = await loadVisibleQuiz(req, res);
    if (!quiz) return;
    res.json(questionsFor(currentUserOf(req), quiz));
  };

  const addQuestion = async (req, res) => {
    const question = await dao.addQuestion(req.params.qid, req.body);
    if (!question) {
      notFound(res, req.params.qid);
      return;
    }
    res.json(question);
  };

  const updateQuestion = async (req, res) => {
    const { qid, questionId } = req.params;
    const question = await dao.updateQuestion(qid, questionId, req.body);
    if (!question) {
      res.status(404).json({ message: `Unable to find Question ${questionId} in Quiz ${qid}` });
      return;
    }
    res.json(question);
  };

  const deleteQuestion = async (req, res) => {
    const { qid, questionId } = req.params;
    const status = await dao.deleteQuestion(qid, questionId);
    if (status.modifiedCount === 0) {
      res.status(404).json({ message: `Unable to find Question ${questionId} in Quiz ${qid}` });
      return;
    }
    res.json(status);
  };

  app.get("/api/courses/:cid/quizzes", requireSignedIn, findQuizzesForCourse);
  app.post("/api/courses/:cid/quizzes", requireFaculty, createQuiz);
  app.get("/api/quizzes/:qid", requireSignedIn, findQuizById);
  app.put("/api/quizzes/:qid", requireFaculty, updateQuiz);
  app.delete("/api/quizzes/:qid", requireFaculty, deleteQuiz);
  app.put("/api/quizzes/:qid/publish", requireFaculty, publishQuiz);

  app.get("/api/quizzes/:qid/questions", requireSignedIn, findQuestions);
  app.post("/api/quizzes/:qid/questions", requireFaculty, addQuestion);
  app.put("/api/quizzes/:qid/questions/:questionId", requireFaculty, updateQuestion);
  app.delete("/api/quizzes/:qid/questions/:questionId", requireFaculty, deleteQuestion);
}
