import { v4 as uuidv4 } from "uuid";
import model from "./model";

// Mirrors the Modules DAO.
export default function AssignmentsDao() {
  function findAssignmentsForCourse(courseId) {
    return model.find({ course: courseId });
  }
  function findAssignmentById(assignmentId) {
    return model.findById(assignmentId);
  }
  function createAssignment(assignment) {
    const newAssignment = { ...assignment, _id: uuidv4() };
    return model.create(newAssignment);
  }
  function deleteAssignment(assignmentId) {
    return model.deleteOne({ _id: assignmentId });
  }
  function updateAssignment(assignmentId, assignmentUpdates) {
    const { _id, ...updates } = assignmentUpdates;
    return model.updateOne({ _id: assignmentId }, { $set: updates });
  }
  return {
    findAssignmentsForCourse,
    findAssignmentById,
    createAssignment,
    deleteAssignment,
    updateAssignment,
  };
}
