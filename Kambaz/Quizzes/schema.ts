import mongoose from "mongoose";
import { v4 as uuidv4 } from "uuid";

// Contract §1. Questions are embedded in the quiz (one document = one atomic save,
// deleting a quiz leaves no orphans). `points` is NOT stored: the server sums it from
// the questions on every response (rule 9), and strict mode drops it from any body.

export const QUESTION_TYPES = ["MULTIPLE_CHOICE", "TRUE_FALSE", "FILL_IN_BLANK"];
export const QUIZ_TYPES = ["GRADED_QUIZ", "PRACTICE_QUIZ", "GRADED_SURVEY", "UNGRADED_SURVEY"];
export const ASSIGNMENT_GROUPS = ["QUIZZES", "EXAMS", "ASSIGNMENTS", "PROJECT"];
// The values the client's Details editor offers. Enforced in Quizzes/projection.ts.
export const SHOW_CORRECT_ANSWERS = ["Immediately", "After Due Date", "Never"];

// Every choice has its own _id: answers are matched by choice _id, never by array index,
// because Shuffle Answers shows the choices in a different order than they are stored (rule 8).
const choiceSchema = new mongoose.Schema({
  _id: { type: String, default: () => uuidv4() },
  text: { type: String, default: "" },
  correct: { type: Boolean, default: false },
});

// One schema for all three types; each type only uses its own fields.
const questionSchema = new mongoose.Schema({
  _id: { type: String, default: () => uuidv4() },
  type: { type: String, enum: QUESTION_TYPES, default: "MULTIPLE_CHOICE" },
  title: { type: String, default: "" },
  points: { type: Number, default: 1, min: 0 },
  question: { type: String, default: "" }, // HTML
  choices: { type: [choiceSchema], default: [] }, // MULTIPLE_CHOICE
  trueFalseAnswer: Boolean, // TRUE_FALSE
  possibleAnswers: { type: [String], default: [] }, // FILL_IN_BLANK
});

const quizSchema = new mongoose.Schema(
  {
    _id: String,
    course: { type: String, required: true },
    title: { type: String, default: "Unnamed Quiz" },
    description: { type: String, default: "" }, // HTML

    quizType: { type: String, enum: QUIZ_TYPES, default: "GRADED_QUIZ" },
    assignmentGroup: { type: String, enum: ASSIGNMENT_GROUPS, default: "QUIZZES" },

    shuffleAnswers: { type: Boolean, default: true },
    timeLimit: { type: Number, default: 20, min: 0 }, // minutes, 0 = no limit
    multipleAttempts: { type: Boolean, default: false },
    howManyAttempts: { type: Number, default: 1, min: 1 },
    showCorrectAnswers: { type: String, enum: SHOW_CORRECT_ANSWERS, default: "Immediately" },
    accessCode: { type: String, default: "" },
    oneQuestionAtATime: { type: Boolean, default: true },
    webcamRequired: { type: Boolean, default: false }, // stored and shown only (§7)
    lockQuestionsAfterAnswering: { type: Boolean, default: false },

    dueDate: Date,
    availableDate: Date,
    untilDate: Date,

    published: { type: Boolean, default: false },
    questions: { type: [questionSchema], default: [] },
  },
  { collection: "quizzes" },
);
export default quizSchema;
