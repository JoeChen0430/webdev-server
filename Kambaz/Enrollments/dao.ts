import model from "./model";
// populate() looks these models up by name, so make sure they are registered.
import "../Courses/model";
import "../Users/model";

export default function EnrollmentsDao() {
  // populate replaces each course id with the course document; drop enrollments
  // whose course no longer exists (populate gives null for those).
  async function findCoursesForUser(userId) {
    const enrollments = await model.find({ user: userId }).populate("course");
    return enrollments.map((e) => e.course).filter(Boolean);
  }
  // Mirror of findCoursesForUser, for the course People page.
  async function findUsersForCourse(courseId) {
    const enrollments = await model.find({ course: courseId }).populate("user");
    return enrollments.map((e) => e.user).filter(Boolean);
  }
  // _id = userId-courseId keeps the pair unique. The imported seed enrollments use
  // other ids ("1", "2", ...), so look the pair up first instead of inserting a duplicate.
  async function enrollUserInCourse(userId, courseId) {
    const existing = await model.findOne({ user: userId, course: courseId });
    if (existing) return existing;
    return model.create({
      _id: `${userId}-${courseId}`,
      user: userId,
      course: courseId,
      enrollmentDate: new Date(),
    });
  }
  function unenrollUserFromCourse(user, course) {
    return model.deleteMany({ user, course });
  }
  function unenrollAllUsersFromCourse(courseId) {
    return model.deleteMany({ course: courseId });
  }
  function unenrollUserFromAllCourses(userId) {
    return model.deleteMany({ user: userId });
  }
  return {
    findCoursesForUser,
    findUsersForCourse,
    enrollUserInCourse,
    unenrollUserFromCourse,
    unenrollAllUsersFromCourse,
    unenrollUserFromAllCourses,
  };
}
