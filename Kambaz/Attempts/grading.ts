import { totalPoints } from "../Quizzes/projection";

// Contract §4. Grading happens here and nowhere else (rule 4): the client sends only
// { question, answer } pairs; any score / correct / pointsEarned it sends is ignored.

const isBlank = (answer) =>
  answer === null || answer === undefined || (typeof answer === "string" && answer.trim() === "");

const normalizeText = (text) => String(text).trim().toLowerCase();

export function isCorrect(question, answer) {
  if (isBlank(answer)) return false; // not answered = wrong
  switch (question.type) {
    case "MULTIPLE_CHOICE": {
      // Rule 8: compare choice _ids, never array positions (Shuffle Answers reorders them).
      const correctChoice = (question.choices ?? []).find((choice) => choice.correct);
      return !!correctChoice && answer === correctChoice._id;
    }
    case "TRUE_FALSE":
      return typeof question.trueFalseAnswer === "boolean" && answer === question.trueFalseAnswer;
    case "FILL_IN_BLANK": {
      // Case-insensitive, surrounding spaces ignored (the spec asks for case-insensitive).
      const given = normalizeText(answer);
      return (question.possibleAnswers ?? []).some(
        (possible) => String(possible).trim() !== "" && normalizeText(possible) === given,
      );
    }
    default:
      return false;
  }
}

// Keep only what an answer can be (choice _id / Boolean / text), so a client cannot
// store arbitrary objects in the attempt.
const cleanAnswer = (answer) =>
  ["string", "boolean", "number"].includes(typeof answer) ? answer : null;

// One entry per question of the quiz, in quiz order. Unknown question ids are ignored;
// if a question appears twice, the first answer counts.
export function gradeAnswers(questions, submitted) {
  const given = new Map();
  for (const entry of Array.isArray(submitted) ? submitted : []) {
    if (typeof entry?.question === "string" && !given.has(entry.question)) {
      given.set(entry.question, cleanAnswer(entry.answer));
    }
  }
  const answers = questions.map((question) => {
    const answer = given.has(question._id) ? given.get(question._id) : null;
    const correct = isCorrect(question, answer);
    return {
      question: question._id,
      answer,
      correct,
      // All or nothing, no partial credit.
      pointsEarned: correct ? Number(question.points) || 0 : 0,
    };
  });
  return {
    answers,
    score: answers.reduce((sum, answer) => sum + answer.pointsEarned, 0),
    maxScore: totalPoints(questions),
  };
}
