import mongoose from "mongoose";

// Contract §1. Its own collection; every attempt is kept (never overwritten) —
// the attempt limit counts them, and the student screen shows the latest one.
const answerSchema = new mongoose.Schema(
  {
    question: String, // question._id
    // MULTIPLE_CHOICE: choice _id (String) · TRUE_FALSE: Boolean · FILL_IN_BLANK: String
    // null = not answered (graded as wrong)
    answer: mongoose.Schema.Types.Mixed,
    correct: Boolean, // set by the server only (rule 4)
    pointsEarned: Number, // set by the server only (rule 4)
  },
  { _id: false },
);

const attemptSchema = new mongoose.Schema(
  {
    _id: String,
    quiz: { type: String, required: true },
    user: { type: String, required: true },
    course: String,

    attemptNumber: { type: Number, required: true, min: 1 }, // 1, 2, 3, ...
    startedAt: { type: Date, default: () => new Date() },
    submittedAt: { type: Date, default: null }, // null = in progress

    score: { type: Number, default: null }, // null until submitted
    maxScore: Number,

    answers: { type: [answerSchema], default: [] },
  },
  { collection: "attempts" },
);

// Two "start" requests racing each other compute the same attemptNumber; this index lets
// only one of them in, so the attempt limit (rule 5) cannot be beaten by double-clicking.
attemptSchema.index({ quiz: 1, user: 1, attemptNumber: 1 }, { unique: true });

export default attemptSchema;
