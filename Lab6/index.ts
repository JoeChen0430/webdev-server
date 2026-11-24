import mongoose from "mongoose";
import { v4 as uuidv4 } from "uuid";
import model from "./model";

// Routes the Lab 6 demos call when NEXT_PUBLIC_USE_EXPRESS_LAB6=1
// (the Users demo uses /api/users from Kambaz/Users/routes.ts).
const STATES = ["disconnected", "connected", "connecting", "disconnecting"];

export default function Lab6(app) {
  // 6.2.2 — "Read connection status". Never echo the connection string (it holds the password).
  const getStatus = (req, res) => {
    const { readyState, name, host } = mongoose.connection;
    res.json({
      connected: readyState === 1,
      state: STATES[readyState] ?? "unknown",
      database: name,
      host,
    });
  };

  // 6.2.5 — todos CRUD with Mongoose
  const findTodos = async (req, res) => {
    const { completed } = req.query;
    const filter = completed === undefined ? {} : { completed: completed === "true" };
    res.json(await model.find(filter));
  };
  const findTodoById = async (req, res) => {
    const todo = await model.findById(req.params.id);
    if (!todo) {
      res.status(404).json({ message: `Unable to find Todo with ID ${req.params.id}` });
      return;
    }
    res.json(todo);
  };
  const createTodo = async (req, res) => {
    const { _id, ...todo } = req.body;
    res.json(await model.create({ ...todo, _id: uuidv4() }));
  };
  const updateTodo = async (req, res) => {
    const { _id, ...updates } = req.body;
    const status = await model.updateOne({ _id: req.params.id }, { $set: updates });
    if (status.matchedCount === 0) {
      res.status(404).json({ message: `Unable to update Todo with ID ${req.params.id}` });
      return;
    }
    res.json(await model.findById(req.params.id));
  };
  const deleteTodo = async (req, res) => {
    const status = await model.deleteOne({ _id: req.params.id });
    if (status.deletedCount === 0) {
      res.status(404).json({ message: `Unable to delete Todo with ID ${req.params.id}` });
      return;
    }
    res.json(status);
  };

  app.get("/lab6/status", getStatus);
  app.get("/lab6/todos", findTodos);
  app.post("/lab6/todos", createTodo);
  app.get("/lab6/todos/:id", findTodoById);
  app.put("/lab6/todos/:id", updateTodo);
  app.delete("/lab6/todos/:id", deleteTodo);
}
