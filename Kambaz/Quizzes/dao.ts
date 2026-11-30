import { v4 as uuidv4 } from "uuid";
import model from "./model";

const isId = (value) => typeof value === "string" && value.length > 0;

// Gives every choice an _id (keeping the client's when it is a non-empty, unique string,
// so the ids attempts point at stay stable) and coerces the answer fields to their types.
function normalizeChoices(choices) {
  const seen = new Set();
  return (Array.isArray(choices) ? choices : []).map((choice) => {
    const _id = isId(choice?._id) && !seen.has(choice._id) ? choice._id : uuidv4();
    seen.add(_id);
    return { _id, text: String(choice?.text ?? ""), correct: choice?.correct === true };
  });
}

function normalizeQuestion(question, _id) {
  const normalized = { ...question, _id };
  if ("choices" in normalized) normalized.choices = normalizeChoices(normalized.choices);
  if ("possibleAnswers" in normalized) {
    normalized.possibleAnswers = (
      Array.isArray(normalized.possibleAnswers) ? normalized.possibleAnswers : []
    ).map((answer) => String(answer));
  }
  return normalized;
}

// For a whole questions array (create / PUT quiz): keep unique client ids, fill in the rest.
function normalizeQuestions(questions) {
  const seen = new Set();
  return (Array.isArray(questions) ? questions : []).map((question) => {
    const _id = isId(question?._id) && !seen.has(question._id) ? question._id : uuidv4();
    seen.add(_id);
    return normalizeQuestion(question, _id);
  });
}

// What a client may never set on a quiz: its id, its course, and points (computed, rule 9).
// __v is dropped too, since clients often send back the document they received.
function quizFieldsFromBody(body) {
  const { _id, __v, course, points, questions, ...fields } = body ?? {};
  return questions === undefined ? fields : { ...fields, questions: normalizeQuestions(questions) };
}

// Plain objects (lean) — the routes project them before responding.
export default function QuizzesDao() {
  const findQuizzesForCourse = (courseId, { publishedOnly = false } = {}) =>
    model.find(publishedOnly ? { course: courseId, published: true } : { course: courseId }).lean();

  const findQuizById = (quizId) => model.findById(quizId).lean();

  // Schema defaults fill in every setting the body does not send.
  const createQuiz = async (courseId, quiz) => {
    const created = await model.create({
      ...quizFieldsFromBody(quiz),
      _id: uuidv4(),
      course: courseId,
    });
    return created.toObject();
  };

  const updateQuiz = (quizId, updates) =>
    model.updateOne({ _id: quizId }, { $set: quizFieldsFromBody(updates) }, { runValidators: true });

  const setPublished = (quizId, published) =>
    model.updateOne({ _id: quizId }, { $set: { published } });

  const deleteQuiz = (quizId) => model.deleteOne({ _id: quizId });
  const deleteQuizzesForCourse = (courseId) => model.deleteMany({ course: courseId });

  // ---------- questions (embedded) ----------
  // Appends to the end. Returns the new question, or null if the quiz does not exist.
  const addQuestion = async (quizId, question) => {
    const { _id, ...fields } = question ?? {};
    const newQuestion = normalizeQuestion(fields, uuidv4());
    const status = await model.updateOne(
      { _id: quizId },
      { $push: { questions: newQuestion } },
      { runValidators: true },
    );
    if (status.matchedCount === 0) return null;
    return findQuestion(quizId, newQuestion._id);
  };

  const findQuestion = async (quizId, questionId) => {
    const quiz = await model
      .findOne({ _id: quizId, "questions._id": questionId }, { "questions.$": 1 })
      .lean();
    return quiz?.questions?.[0] ?? null;
  };

  // Merges the body into the stored question (a partial body keeps the other fields).
  // Returns the saved question, or null if the quiz or the question does not exist.
  const updateQuestion = async (quizId, questionId, updates) => {
    const existing = await findQuestion(quizId, questionId);
    if (!existing) return null;
    const { _id, ...fields } = updates ?? {};
    const merged = normalizeQuestion({ ...existing, ...fields }, questionId);
    const status = await model.updateOne(
      { _id: quizId, "questions._id": questionId },
      { $set: { "questions.$": merged } },
      { runValidators: true },
    );
    if (status.matchedCount === 0) return null;
    return findQuestion(quizId, questionId);
  };

  // modifiedCount 0 = the quiz or the question was not there.
  const deleteQuestion = (quizId, questionId) =>
    model.updateOne({ _id: quizId }, { $pull: { questions: { _id: questionId } } });

  return {
    findQuizzesForCourse,
    findQuizById,
    createQuiz,
    updateQuiz,
    setPublished,
    deleteQuiz,
    deleteQuizzesForCourse,
    addQuestion,
    findQuestion,
    updateQuestion,
    deleteQuestion,
  };
}
