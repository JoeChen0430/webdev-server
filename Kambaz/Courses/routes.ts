import CoursesDao from "./dao";
import EnrollmentsDao from "../Enrollments/dao";
import QuizzesDao from "../Quizzes/dao";
import AttemptsDao from "../Attempts/dao";
import { currentUserOf, isFaculty, requireFaculty } from "../auth";

// Reading courses is open; creating, editing and deleting them is FACULTY only (contract §6).
export default function CourseRoutes(app) {
  const dao = CoursesDao();
  const enrollmentsDao = EnrollmentsDao();
  const quizzesDao = QuizzesDao();
  const attemptsDao = AttemptsDao();

  // All courses — students browse this list to enroll themselves.
  const findAllCourses = async (req, res) => {
    const courses = await dao.findAllCourses();
    res.send(courses);
  };
  const findCourseById = async (req, res) => {
    const course = await dao.findCourseById(req.params.courseId);
    if (!course) {
      res.status(404).json({ message: `Unable to find Course with ID ${req.params.courseId}` });
      return;
    }
    res.json(course);
  };
  // Dashboard. "current" (contract §2):
  //   FACULTY → the courses they created, plus any they are enrolled in
  //             (the seed courses have no author; faculty reach them through enrollments.json)
  //   others  → the courses they are enrolled in
  // Any other :userId keeps the a6 behavior (that user's enrollments).
  const findCoursesForEnrolledUser = async (req, res) => {
    let { userId } = req.params;
    const currentUser = currentUserOf(req);
    if (userId === "current") {
      if (!currentUser) {
        res.sendStatus(401);
        return;
      }
      userId = currentUser._id;
    }
    const enrolled = await enrollmentsDao.findCoursesForUser(userId);
    if (!(isFaculty(currentUser) && currentUser._id === userId)) {
      res.json(enrolled);
      return;
    }
    const authored = await dao.findCoursesByAuthor(userId);
    const byId = new Map();
    for (const course of [...authored, ...enrolled] as any[]) byId.set(course._id, course);
    res.json([...byId.values()]);
  };
  // POST /api/users/current/courses — create a course and enroll its creator.
  const createCourseForCurrentUser = async (req, res) => {
    const currentUser = currentUserOf(req);
    const newCourse = await dao.createCourse(req.body, currentUser._id);
    await enrollmentsDao.enrollUserInCourse(currentUser._id, newCourse._id);
    res.json(newCourse);
  };
  // POST /api/courses — the book's Dashboard posts here; same as above.
  const createCourse = async (req, res) => {
    const currentUser = currentUserOf(req);
    const newCourse = await dao.createCourse(req.body, currentUser._id);
    await enrollmentsDao.enrollUserInCourse(currentUser._id, newCourse._id);
    res.json(newCourse);
  };
  // Remove everything that points at the course first so nothing is left dangling.
  const deleteCourse = async (req, res) => {
    const { courseId } = req.params;
    await enrollmentsDao.unenrollAllUsersFromCourse(courseId);
    await attemptsDao.deleteAttemptsForCourse(courseId);
    await quizzesDao.deleteQuizzesForCourse(courseId);
    const status = await dao.deleteCourse(courseId);
    res.send(status);
  };
  // Responds with the saved course (not just the status) so the client can put it in its store.
  const updateCourse = async (req, res) => {
    const { courseId } = req.params;
    const status = await dao.updateCourse(courseId, req.body);
    if (status.matchedCount === 0) {
      res.status(404).json({ message: `Unable to update Course with ID ${courseId}` });
      return;
    }
    res.json(await dao.findCourseById(courseId));
  };

  app.get("/api/courses", findAllCourses);
  app.post("/api/courses", requireFaculty, createCourse);
  app.get("/api/courses/:courseId", findCourseById);
  app.put("/api/courses/:courseId", requireFaculty, updateCourse);
  app.delete("/api/courses/:courseId", requireFaculty, deleteCourse);
  app.get("/api/users/:userId/courses", findCoursesForEnrolledUser);
  app.post("/api/users/current/courses", requireFaculty, createCourseForCurrentUser);
}
