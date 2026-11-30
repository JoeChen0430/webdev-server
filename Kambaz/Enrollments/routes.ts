import EnrollmentsDao from "./dao";
import CoursesDao from "../Courses/dao";
import { ROLES, currentUserOf } from "../auth";

// 6.4.3.4 / 6.4.3.5 On your own — enroll, unenroll, and the users of one course.
// uid may be "current" = the signed-in user in the session.
// Students enroll / unenroll only themselves (contract §6); FACULTY and ADMIN may do it for others.
export default function EnrollmentRoutes(app) {
  const dao = EnrollmentsDao();
  const coursesDao = CoursesDao();

  // Turns "current" into the session user's _id and checks who may touch whose enrollments.
  // Responds 401 / 403 and returns null when the request must stop.
  const resolveUserId = (req, res) => {
    const currentUser = currentUserOf(req);
    if (!currentUser) {
      res.sendStatus(401);
      return null;
    }
    const { uid } = req.params;
    const userId = uid === "current" ? currentUser._id : uid;
    const mayManageOthers = [ROLES.FACULTY, ROLES.ADMIN].includes(currentUser.role);
    if (userId !== currentUser._id && !mayManageOthers) {
      res.status(403).json({ message: "You can only enroll or unenroll yourself" });
      return null;
    }
    return userId;
  };

  const enrollUserInCourse = async (req, res) => {
    const userId = resolveUserId(req, res);
    if (!userId) return;
    if (!(await coursesDao.findCourseById(req.params.cid))) {
      res.status(404).json({ message: `Unable to find Course with ID ${req.params.cid}` });
      return;
    }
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
