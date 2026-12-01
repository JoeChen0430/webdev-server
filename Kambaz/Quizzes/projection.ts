import { isFaculty } from "../auth";

// Contract §5 — the same questions in three shapes:
//   FACULTY (edit / preview)   full questions, every answer field
//   STUDENT, before submitting  answers stripped (rule 3)
//   STUDENT, after submitting   their own attempt's correct / pointsEarned, plus the full
//                               questions only when allowed (see attemptQuestions below)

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

// Rule 5: how many attempts a student gets. Without Multiple Attempts the limit is 1.
export const attemptLimit = (quiz) =>
  quiz.multipleAttempts ? Math.max(1, Number(quiz.howManyAttempts) || 1) : 1;

// Rule 7: past untilDate no attempt can be started.
export const quizClosed = (quiz, now = new Date()) =>
  !!quiz.untilDate && now > new Date(quiz.untilDate);

// Contract §5: can this student still answer the quiz? `attempts` = all of their attempts
// for it (the same (quiz, user) set countAttempts counts), not one attempt's attemptNumber,
// so once the last one is in, every earlier attempt opens up too.
//   an attempt in progress        → yes: it can still be submitted (submit checks neither
//                                   untilDate nor the limit), so the answers of the earlier
//                                   attempts could be copied into it
//   quiz closed (untilDate past)  → no: the attempts left can never be used
//   attempts used >= limit        → no
export function canStillAnswer(quiz, attempts, now = new Date()) {
  if (attempts.some((attempt) => !attempt.submittedAt)) return true;
  if (quizClosed(quiz, now)) return false;
  return attempts.length < attemptLimit(quiz);
}

// The Show Correct Answers setting on its own. Decided on every response, so
// "After Due Date" opens up by itself once the date passes.
//   "Immediately" (or unset)  → yes
//   "After Due Date"          → only once dueDate has passed; no dueDate = not yet
//   "Never" / anything else   → no
export function settingShowsAnswers(quiz, now = new Date()) {
  switch (quiz.showCorrectAnswers || "Immediately") {
    case "Immediately":
      return true;
    case "After Due Date":
      return !!quiz.dueDate && now > new Date(quiz.dueDate);
    default:
      return false;
  }
}

// May a submitted attempt come back with the correct answers? Only when the setting allows
// it AND the student cannot answer again: the second condition sits on top of the setting,
// it never replaces it (closed + "After Due Date" with dueDate ahead → still no).
// Whatever this says, the attempt's own answers[].correct / pointsEarned and its score are
// always returned: students always see what they got right and wrong, only not what the
// right answer was.
export const revealsCorrectAnswers = (quiz, canAnswerAgain, now = new Date()) =>
  !canAnswerAgain && settingShowsAnswers(quiz, now);

// The questions that go with an attempt (contract §5): stripped while in progress, and
// after submitting unless revealsCorrectAnswers allows them.
export const attemptQuestions = (attempt, quiz, canAnswerAgain) =>
  attempt.submittedAt && revealsCorrectAnswers(quiz, canAnswerAgain)
    ? (quiz.questions ?? [])
    : (quiz.questions ?? []).map(stripQuestion);
