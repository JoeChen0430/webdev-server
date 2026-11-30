import UsersDao from "./dao";
import EnrollmentsDao from "../Enrollments/dao";
import AttemptsDao from "../Attempts/dao";
import { ROLES, SIGNUP_ROLES, currentUserOf, requireAdmin, requireSignedIn } from "../auth";

// Every handler is async and awaits the DAO, so Express never answers before MongoDB does.
export default function UserRoutes(app) {
  const dao = UsersDao();
  const enrollmentsDao = EnrollmentsDao();
  const attemptsDao = AttemptsDao();

  // ---------- account ----------
  const signup = async (req, res) => {
    const user = await dao.findUserByUsername(req.body.username);
    if (user) {
      res.status(400).json({ message: "Username already taken" });
      return;
    }
    // People pick FACULTY or STUDENT themselves; anything else (ADMIN, missing) becomes STUDENT.
    const role = SIGNUP_ROLES.includes(req.body.role) ? req.body.role : ROLES.STUDENT;
    const currentUser = await dao.createUser({ ...req.body, role });
    req.session["currentUser"] = currentUser;
    res.json(currentUser);
  };
  const signin = async (req, res) => {
    const { username, password } = req.body;
    const currentUser = await dao.findUserByCredentials(username, password);
    if (currentUser) {
      req.session["currentUser"] = currentUser;
      res.json(currentUser);
    } else {
      res.status(401).json({ message: "Unable to login. Try again later." });
    }
  };
  const signout = async (req, res) => {
    req.session.destroy();
    res.sendStatus(200);
  };
  const profile = async (req, res) => {
    const currentUser = req.session["currentUser"];
    if (!currentUser) {
      res.sendStatus(401);
      return;
    }
    res.json(currentUser);
  };

  // ---------- Users screen / People ----------
  // One URL, three answers: ?role=FACULTY, ?name=thor, or everyone.
  const findAllUsers = async (req, res) => {
    const { role, name } = req.query;
    if (role) {
      res.json(await dao.findUsersByRole(role));
      return;
    }
    if (name) {
      res.json(await dao.findUsersByPartialName(name));
      return;
    }
    res.json(await dao.findAllUsers());
  };
  const findUserById = async (req, res) => {
    const user = await dao.findUserById(req.params.userId);
    if (!user) {
      res.status(404).json({ message: `Unable to find User with ID ${req.params.userId}` });
      return;
    }
    res.json(user);
  };
  const createUser = async (req, res) => {
    const user = await dao.createUser(req.body);
    res.json(user);
  };
  // You may edit yourself (Profile); only ADMIN may edit others or change anyone's role.
  // Otherwise a student could PUT { role: "FACULTY" } on themselves and the session would follow.
  const updateUser = async (req, res) => {
    const { userId } = req.params;
    const me = currentUserOf(req);
    const isAdmin = me.role === ROLES.ADMIN;
    if (!isAdmin && me._id !== userId) {
      res.status(403).json({ message: "You can only edit your own profile" });
      return;
    }
    const { role, ...rest } = req.body;
    const updates = isAdmin ? req.body : rest;
    const status = await dao.updateUser(userId, updates);
    if (status.matchedCount === 0) {
      res.status(404).json({ message: `Unable to update User with ID ${userId}` });
      return;
    }
    const updatedUser = await dao.findUserById(userId);
    // The session holds a copy of the signed-in user: refresh it only when you edit yourself.
    const currentUser = req.session["currentUser"];
    if (currentUser && currentUser._id === userId) {
      req.session["currentUser"] = updatedUser;
    }
    // Respond with the saved user so Profile can call setCurrentUser with it.
    res.json(updatedUser);
  };
  const deleteUser = async (req, res) => {
    const { userId } = req.params;
    // Remove the user's enrollments and quiz attempts too, so nothing points at a missing user.
    await enrollmentsDao.unenrollUserFromAllCourses(userId);
    await attemptsDao.deleteAttemptsForUser(userId);
    const status = await dao.deleteUser(userId);
    res.json(status);
  };

  app.post("/api/users/signup", signup);
  app.post("/api/users/signin", signin);
  app.post("/api/users/signout", signout);
  app.post("/api/users/profile", profile);
  app.get("/api/users", findAllUsers);
  app.post("/api/users", requireAdmin, createUser);
  app.get("/api/users/:userId", findUserById);
  app.put("/api/users/:userId", requireSignedIn, updateUser);
  app.delete("/api/users/:userId", requireAdmin, deleteUser);
}
