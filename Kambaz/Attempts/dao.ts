import { v4 as uuidv4 } from "uuid";
import model from "./model";

// Rule 10: every query that returns attempts is scoped to (quiz, user) or (attempt, user).
// There is deliberately no "find attempt by id" without a user.
export default function AttemptsDao() {
  const countAttempts = (quizId, userId) => model.countDocuments({ quiz: quizId, user: userId });

  const findAttemptsForQuizAndUser = (quizId, userId) =>
    model.find({ quiz: quizId, user: userId }).sort({ attemptNumber: 1 }).lean();

  const findLatestAttempt = (quizId, userId) =>
    model.findOne({ quiz: quizId, user: userId }).sort({ attemptNumber: -1 }).lean();

  const findInProgressAttempt = (quizId, userId) =>
    model.findOne({ quiz: quizId, user: userId, submittedAt: null }).lean();

  const findAttemptForUser = (attemptId, userId) =>
    model.findOne({ _id: attemptId, user: userId }).lean();

  const createAttempt = async (attempt) => {
    const created = await model.create({ ...attempt, _id: uuidv4() });
    return created.toObject();
  };

  // Only an attempt that is still in progress can be submitted, and only once: two submits
  // racing each other both match submittedAt: null, but only the first one updates it.
  // Returns null when there is nothing (left) to submit.
  const submitAttempt = (attemptId, userId, { answers, score, maxScore }) =>
    model
      .findOneAndUpdate(
        { _id: attemptId, user: userId, submittedAt: null },
        { $set: { answers, score, maxScore, submittedAt: new Date() } },
        { returnDocument: "after" },
      )
      .lean();

  const deleteAttemptsForQuiz = (quizId) => model.deleteMany({ quiz: quizId });
  const deleteAttemptsForCourse = (courseId) => model.deleteMany({ course: courseId });
  const deleteAttemptsForUser = (userId) => model.deleteMany({ user: userId });

  return {
    countAttempts,
    findAttemptsForQuizAndUser,
    findLatestAttempt,
    findInProgressAttempt,
    findAttemptForUser,
    createAttempt,
    submitAttempt,
    deleteAttemptsForQuiz,
    deleteAttemptsForCourse,
    deleteAttemptsForUser,
  };
}
