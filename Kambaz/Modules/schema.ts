import mongoose from "mongoose";

// One-to-many: each module stores the _id of its course (foreign key on the child).
// Lessons are tiny, so they are declared inline and embedded in the module.
const schema = new mongoose.Schema(
  {
    _id: String,
    name: String,
    description: String,
    course: String,
    lessons: [
      { _id: String, name: String, description: String, module: String },
    ],
  },
  { collection: "modules" },
);
export default schema;
