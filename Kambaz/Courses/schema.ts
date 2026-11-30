import mongoose from "mongoose";

// Modules live in their own collection with a `course` foreign key (not embedded here).
// Besides the book's fields, this keeps the ones the Dashboard and course cards use
// (dates, department, term, image) — Mongoose drops any field that is not in the schema.
const courseSchema = new mongoose.Schema(
  {
    _id: String,
    name: String,
    number: String,
    credits: Number,
    description: String,
    startDate: String,
    endDate: String,
    department: String,
    term: String,
    image: String,
    // user._id of the FACULTY who created the course (contract §2). Set by the server from
    // the session, never from the body. The seed courses have none.
    author: String,
  },
  { collection: "courses" },
);
export default courseSchema;
