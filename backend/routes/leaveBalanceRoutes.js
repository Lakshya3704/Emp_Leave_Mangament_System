import express from "express";
import {
  getAllLeaveBalances,
  updateLeaveBalance,
  resetLeaveBalances,
  getEmployeeBalance,
} from "../controllers/leaveBalanceController.js";
import { protect, authorize, validateObjectId } from "../middleware/auth.js";

const router = express.Router();

router.use(protect);
router.use(authorize("admin"));

router.get("/", getAllLeaveBalances);
router.post("/reset", resetLeaveBalances);
router.get("/:employeeId", validateObjectId("employeeId"), getEmployeeBalance);
router.put("/:employeeId", validateObjectId("employeeId"), updateLeaveBalance);

export default router;
