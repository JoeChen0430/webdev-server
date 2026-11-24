import mongoose from "mongoose";

// Mapping collection: turns users *—* courses into two one-to-many relations.
// ref stores only the id; populate("course") / populate("user") loads the document.
const enrollmentSchema = new mongoose.Schema(
  {
    _id: String,
    course: { type: String, ref: "CourseModel" },
    user: { type: String, ref: "UserModel" },
    grade: Number,
    letterGrade: String,
    enrollmentDate: Date,
    status: {
      type: String,
      enum: ["ENROLLED", "DROPPED", "COMPLETED"],
      default: "ENROLLED",
    },
  },
  { collection: "enrollments" },
);
export default enrollmentSchema;
