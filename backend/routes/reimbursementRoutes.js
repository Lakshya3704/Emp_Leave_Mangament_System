import express from "express";
import {
  createReimbursement,
  getMyReimbursements,
  getReimbursement,
  downloadReceipt,
  updateReimbursement,
  deleteReimbursement,
  getAllReimbursements,
  reviewReimbursement,
  getMyStats,
} from "../controllers/reimbursementController.js";
import { protect, authorize, validateObjectId } from "../middleware/auth.js";
import upload from "../middleware/upload.js";

const router = express.Router();

router.use(protect);

// Employee routes
router.post(
  "/",
  authorize("employee"),
  upload.single("receipt"),
  createReimbursement,
);
router.get("/my", authorize("employee"), getMyReimbursements);
router.get("/my-stats", authorize("employee"), getMyStats);
router.put(
  "/:id",
  validateObjectId(),
  authorize("employee"),
  upload.single("receipt"),
  updateReimbursement,
);
router.delete("/:id", validateObjectId(), authorize("employee"), deleteReimbursement);

// Admin routes
router.get("/all", authorize("admin", "manager"), getAllReimbursements);
router.get("/:id/receipt", validateObjectId(), authorize("admin", "manager", "employee"), downloadReceipt);
router.put("/:id/review", validateObjectId(), authorize("admin", "manager"), reviewReimbursement);

// Shared
router.get("/:id", validateObjectId(), getReimbursement);

export default router;
