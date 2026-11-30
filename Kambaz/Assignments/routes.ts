import AssignmentsDao from "./dao";
import { requireFaculty } from "../auth";

// Same URLs as Chapter 5 — the handlers now await the model:
//   GET/POST       /api/courses/:courseId/assignments
//   GET/PUT/DELETE /api/assignments/:assignmentId
export default function AssignmentRoutes(app) {
  const dao = AssignmentsDao();

  const findAssignmentsForCourse = async (req, res) => {
    const { courseId } = req.params;
    res.json(await dao.findAssignmentsForCourse(courseId));
  };
  const createAssignmentForCourse = async (req, res) => {
    const { courseId } = req.params;
    const created = await dao.createAssignment({ ...req.body, course: courseId });
    res.json(created);
  };
  // The Assignment Editor loads one assignment by its ID.
  const findAssignmentById = async (req, res) => {
    const { assignmentId } = req.params;
    const assignment = await dao.findAssignmentById(assignmentId);
    if (!assignment) {
      res.status(404).json({ message: `Unable to find Assignment with ID ${assignmentId}` });
      return;
    }
    res.json(assignment);
  };
  const deleteAssignment = async (req, res) => {
    const status = await dao.deleteAssignment(req.params.assignmentId);
    res.send(status);
  };
  const updateAssignment = async (req, res) => {
    const { assignmentId } = req.params;
    const status = await dao.updateAssignment(assignmentId, req.body);
    if (status.matchedCount === 0) {
      res.status(404).json({ message: `Unable to update Assignment with ID ${assignmentId}` });
      return;
    }
    res.json(await dao.findAssignmentById(assignmentId));
  };

  // Students read course content; only FACULTY edit it (contract §6).
  app.get("/api/courses/:courseId/assignments", findAssignmentsForCourse);
  app.post("/api/courses/:courseId/assignments", requireFaculty, createAssignmentForCourse);
  app.get("/api/assignments/:assignmentId", findAssignmentById);
  app.put("/api/assignments/:assignmentId", requireFaculty, updateAssignment);
  app.delete("/api/assignments/:assignmentId", requireFaculty, deleteAssignment);
}
