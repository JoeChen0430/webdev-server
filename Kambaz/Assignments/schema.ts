import mongoose from "mongoose";

// 6.4.4 On your own — same one-to-many shape as modules: a `course` foreign key.
// Dates stay strings ("2024-05-13") because the Assignment Editor binds them to
// <input type="date">, which needs yyyy-mm-dd rather than a full ISO timestamp.
const schema = new mongoose.Schema(
  {
    _id: String,
    title: String,
    course: String,
    points: Number,
    due: String,
    available: String,
    until: String,
    description: String,
  },
  { collection: "assignments" },
);
export default schema;
