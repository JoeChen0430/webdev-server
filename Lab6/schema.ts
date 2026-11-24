import mongoose from "mongoose";

// 6.2.5 practice collection: every CRUD verb on something small before touching Kambaz users.
const todoSchema = new mongoose.Schema(
  {
    _id: String,
    title: { type: String, required: true },
    completed: { type: Boolean, default: false },
  },
  { collection: "todos" },
);
export default todoSchema;
