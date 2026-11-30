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
  // Dashboard for FACULTY: the courses they created.
  function findCoursesByAuthor(userId) {
    return model.find({ author: { $eq: userId } });
  }
  // The client's "new course" template carries _id "0"; always replace it.
  // author comes from the session (the caller passes it), never from the body.
  function createCourse(course, authorId) {
    const { _id, author, ...rest } = course;
    return model.create({ ...rest, _id: uuidv4(), author: authorId });
  }
  function deleteCourse(courseId) {
    return model.deleteOne({ _id: courseId });
  }
  // Neither the id nor the author can be changed through an update.
  function updateCourse(courseId, courseUpdates) {
    const { _id, author, ...updates } = courseUpdates;
    return model.updateOne({ _id: courseId }, { $set: updates });
  }
  return {
    findAllCourses,
    findCourseById,
    findCoursesByAuthor,
    createCourse,
    deleteCourse,
    updateCourse,
  };
}
