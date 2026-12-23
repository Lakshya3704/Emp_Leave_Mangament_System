import express from "express";
import { protect, authorize } from "../middleware/auth.js";
import { getManagerDashboard, getTeamEmployees } from "../controllers/managerController.js";

const router = express.Router();
router.use(protect, authorize("manager"));
router.get("/dashboard", getManagerDashboard);
router.get("/employees", getTeamEmployees);
export default router;
