import EnrollmentsDao from "./dao";

// 6.4.3.4 / 6.4.3.5 On your own — enroll, unenroll, and the users of one course.
// uid may be "current" = the signed-in user in the session.
export default function EnrollmentRoutes(app) {
  const dao = EnrollmentsDao();

  // Turns "current" into the session user's _id; responds 401 and returns null if nobody is signed in.
  const resolveUserId = (req, res) => {
    const { uid } = req.params;
    if (uid !== "current") return uid;
    const currentUser = req.session["currentUser"];
    if (!currentUser) {
      res.sendStatus(401);
      return null;
    }
    return currentUser._id;
  };

  const enrollUserInCourse = async (req, res) => {
    const userId = resolveUserId(req, res);
    if (!userId) return;
    const enrollment = await dao.enrollUserInCourse(userId, req.params.cid);
    res.send(enrollment);
  };
  const unenrollUserFromCourse = async (req, res) => {
    const userId = resolveUserId(req, res);
    if (!userId) return;
    const status = await dao.unenrollUserFromCourse(userId, req.params.cid);
    res.send(status);
  };
  const findUsersForCourse = async (req, res) => {
    const users = await dao.findUsersForCourse(req.params.cid);
    res.json(users);
  };

  app.post("/api/users/:uid/courses/:cid", enrollUserInCourse);
  app.delete("/api/users/:uid/courses/:cid", unenrollUserFromCourse);
  app.get("/api/courses/:cid/users", findUsersForCourse);
}
