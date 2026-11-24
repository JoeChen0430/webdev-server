import { v4 as uuidv4 } from "uuid";
import model from "./model";

// Only the course documents — enrollments are handled by the Enrollments DAO.
export default function CoursesDao() {
  function findAllCourses() {
    return model.find();
  }
  function findCourseById(courseId) {
    return model.findById(courseId);
  }
  function createCourse(course) {
    // The client's "new course" template carries _id "0"; always replace it.
    const newCourse = { ...course, _id: uuidv4() };
    return model.create(newCourse);
  }
  function deleteCourse(courseId) {
    return model.deleteOne({ _id: courseId });
  }
  function updateCourse(courseId, courseUpdates) {
    const { _id, ...updates } = courseUpdates;
    return model.updateOne({ _id: courseId }, { $set: updates });
  }
  return {
    findAllCourses,
    findCourseById,
    createCourse,
    deleteCourse,
    updateCourse,
  };
}
