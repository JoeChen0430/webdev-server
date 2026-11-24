import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    // String (not ObjectId) so the ids from the JSON files ("123") keep matching enrollments.
    _id: String,
    username: { type: String, required: true, unique: true },
    // select: false — find/findOne leave it out of the result, but a filter can still match on it.
    password: { type: String, required: true, select: false },
    firstName: String,
    email: String,
    lastName: String,
    dob: Date,
    role: {
      type: String,
      enum: ["STUDENT", "FACULTY", "ADMIN", "USER", "TA"],
      default: "USER",
    },
    loginId: String,
    section: String,
    lastActivity: Date,
    totalActivity: String,
  },
  { collection: "users" },
);
export default userSchema;
