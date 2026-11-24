import model from "./model";
import { v4 as uuidv4 } from "uuid";

// Escape regex special characters so typing "(" in the search box does not throw.
const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Same function names as Chapter 5; every function now returns a promise.
export default function UsersDao() {
  const createUser = async (user) => {
    // Drop any leftover _id from the client (e.g. "" or a copied id) before assigning a fresh one.
    const { _id, ...rest } = user;
    const created = await model.create({ ...rest, _id: uuidv4() });
    // create() hands back the full document; read it again so select: false hides the password.
    return model.findById(created._id);
  };
  const findAllUsers = () => model.find();
  const findUserById = (userId) => model.findById(userId);
  // $eq keeps a body like { "username": { "$ne": null } } from matching every user.
  const findUserByUsername = (username) =>
    model.findOne({ username: { $eq: username } });
  const findUserByCredentials = (username, password) =>
    model.findOne({ username: { $eq: username }, password: { $eq: password } });
  const findUsersByRole = (role) => model.find({ role });
  const findUsersByPartialName = (partialName) => {
    const regex = new RegExp(escapeRegex(partialName), "i");
    return model.find({
      $or: [{ firstName: { $regex: regex } }, { lastName: { $regex: regex } }],
    });
  };
  // $set changes only the fields in the payload; _id is never overwritten.
  const updateUser = (userId, user) => {
    const { _id, ...updates } = user;
    return model.updateOne({ _id: userId }, { $set: updates });
  };
  const deleteUser = (userId) => model.findByIdAndDelete(userId);
  return {
    createUser,
    findAllUsers,
    findUserById,
    findUserByUsername,
    findUserByCredentials,
    findUsersByRole,
    findUsersByPartialName,
    updateUser,
    deleteUser,
  };
}
