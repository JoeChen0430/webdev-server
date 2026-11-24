import mongoose from "mongoose";
import schema from "./schema";

// "CourseModel" is the name enrollments use in ref: "CourseModel".
const model = mongoose.model("CourseModel", schema);
export default model;
