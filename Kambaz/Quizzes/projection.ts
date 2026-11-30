import { isFaculty } from "../auth";

// Contract §5 — the same questions in three shapes:
//   FACULTY (edit / preview)   full questions, every answer field
//   STUDENT, before submitting  answers stripped (rule 3)
//   STUDENT, after submitting   full questions + their own attempt's correct / pointsEarned
//                               (see Attempts/projection.ts)

// Rule 9: points is never stored or taken from the client; it is summed on every response.
export const totalPoints = (questions = []) =>
  questions.reduce((sum, question) => sum + (Number(question.points) || 0), 0);

// Rule 3. A whitelist, not a blacklist: only these fields leave the server, so
// choices[].correct, trueFalseAnswer and possibleAnswers (or any answer field added
// later) can never slip into a student's response.
export const stripQuestion = (question) => ({
  _id: question._id,
  type: question.type,
  title: question.title,
  points: question.points,
  question: question.question,
  choices: (question.choices ?? []).map((choice) => ({ _id: choice._id, text: choice.text })),
});

export const fullQuiz = (quiz) => ({ ...quiz, points: totalPoints(quiz.questions) });

// The student view also hides accessCode — sending it would make rule 6 pointless.
export const studentQuiz = (quiz) => {
  const { accessCode, ...visible } = quiz;
  return {
    ...visible,
    questions: (quiz.questions ?? []).map(stripQuestion),
    points: totalPoints(quiz.questions),
  };
};

// FACULTY get the full quiz; everyone else (STUDENT, TA, ADMIN, USER) the student view.
export const quizFor = (user, quiz) => (isFaculty(user) ? fullQuiz(quiz) : studentQuiz(quiz));

export const questionsFor = (user, quiz) =>
  isFaculty(user) ? (quiz.questions ?? []) : (quiz.questions ?? []).map(stripQuestion);

// Rule 2: a quiz that is not published does not exist for anyone but FACULTY.
export const canSeeQuiz = (user, quiz) => !!quiz && (isFaculty(user) || quiz.published === true);
