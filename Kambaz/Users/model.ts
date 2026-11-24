import mongoose from "mongoose";
import schema from "./schema";

// "UserModel" is the name enrollments use in ref: "UserModel".
const model = mongoose.model("UserModel", schema);
export default model;
