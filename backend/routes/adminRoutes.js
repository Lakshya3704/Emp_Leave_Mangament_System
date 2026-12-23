import express from "express";
import {
  getDashboardStats,
  getAllEmployees,
  getAllAdmins,
  createEmployee,
  updateEmployee,
  deleteEmployee,
  getManagers,
  createManager,
  updateManager,
  deactivateManager,
} from "../controllers/adminController.js";
import { protect, authorize, validateObjectId } from "../middleware/auth.js";

const router = express.Router();

router.use(protect);
router.use(authorize("admin"));

router.get("/dashboard", getDashboardStats);
router.get("/employees", getAllEmployees);
router.get("/admins", getAllAdmins);
router.post("/employees", createEmployee);
router.put("/employees/:id", validateObjectId(), updateEmployee);
router.delete("/employees/:id", validateObjectId(), deleteEmployee);
router.get("/managers", getManagers);
router.post("/managers", createManager);
router.put("/managers/:id", validateObjectId(), updateManager);
router.delete("/managers/:id", validateObjectId(), deactivateManager);

export default router;
