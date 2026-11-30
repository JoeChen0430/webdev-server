import ModulesDao from "./dao";
import { requireFaculty } from "../auth";

// Nested in the UI, flat on the server (same URLs as Chapter 5):
//   GET/POST   /api/courses/:courseId/modules
//   PUT/DELETE /api/modules/:moduleId
export default function ModuleRoutes(app) {
  const dao = ModulesDao();

  const findModulesForCourse = async (req, res) => {
    const { courseId } = req.params;
    const modules = await dao.findModulesForCourse(courseId);
    res.json(modules);
  };
  const createModuleForCourse = async (req, res) => {
    const { courseId } = req.params;
    const created = await dao.createModule({ ...req.body, course: courseId });
    res.json(created);
  };
  const deleteModule = async (req, res) => {
    const status = await dao.deleteModule(req.params.moduleId);
    res.send(status);
  };
  // Responds with the saved module so the client can swap it into its store.
  const updateModule = async (req, res) => {
    const { moduleId } = req.params;
    const status = await dao.updateModule(moduleId, req.body);
    if (status.matchedCount === 0) {
      res.status(404).json({ message: `Unable to update Module with ID ${moduleId}` });
      return;
    }
    res.json(await dao.findModuleById(moduleId));
  };

  // Students read course content; only FACULTY edit it (contract §6).
  app.get("/api/courses/:courseId/modules", findModulesForCourse);
  app.post("/api/courses/:courseId/modules", requireFaculty, createModuleForCourse);
  app.delete("/api/modules/:moduleId", requireFaculty, deleteModule);
  app.put("/api/modules/:moduleId", requireFaculty, updateModule);
}
