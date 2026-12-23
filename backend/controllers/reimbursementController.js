import Reimbursement from "../models/Reimbursement.js";
import User from "../models/User.js";
import fs from "fs";
import path from "path";
import { uploadDirectory } from "../middleware/upload.js";
import { canManagerAccessRequest, getReviewTransition } from "../utils/approvalWorkflow.js";
import { sendControllerError, parsePagination } from "../utils/http.js";

// ============ EMPLOYEE CONTROLLERS ============

// @desc    Create reimbursement request
// @route   POST /api/reimbursements
export const createReimbursement = async (req, res) => {
  try {
    const { title, description, amount, category, expenseDate } = req.body;

    const reimbursement = await Reimbursement.create({
      employee: req.user._id,
      managerId: req.user.managerId || null,
      status: req.user.managerId ? "pending_manager" : "pending",
      title,
      description,
      amount,
      category,
      expenseDate,
      receipt: req.file ? req.file.filename : "",
    });

    await reimbursement.populate(
      "employee",
      "name email employeeId department",
    );

    res.status(201).json({
      success: true,
      data: reimbursement,
    });
  } catch (error) {
    if (req.file) await fs.promises.unlink(path.join(uploadDirectory, path.basename(req.file.filename))).catch(() => {});
    sendControllerError(res, error, "Could not create reimbursement");
  }
};

// @desc    Get my reimbursements (employee)
// @route   GET /api/reimbursements/my
export const getMyReimbursements = async (req, res) => {
  try {
    const { status, category } = req.query;
    const pagination = parsePagination(req.query.page, req.query.limit);

    let query = { employee: req.user._id };

    if (status) query.status = status;
    if (category) query.category = category;

    const total = await Reimbursement.countDocuments(query);
    const reimbursements = await Reimbursement.find(query)
      .populate("reviewedBy", "name")
      .populate("managerReviewedBy", "name")
      .sort({ createdAt: -1 })
      .skip((pagination.page - 1) * pagination.limit)
      .limit(pagination.limit);

    // Stats for employee dashboard
    const stats = await Reimbursement.aggregate([
      { $match: { employee: req.user._id } },
      {
        $group: {
          _id: "$status",
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]);

    res.json({
      success: true,
      data: reimbursements,
      stats,
      pagination: {
        total,
        page: pagination.page,
        pages: Math.ceil(total / pagination.limit),
      },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load reimbursements");
  }
};

// @desc    Get single reimbursement
// @route   GET /api/reimbursements/:id
export const getReimbursement = async (req, res) => {
  try {
    const reimbursement = await Reimbursement.findById(req.params.id)
      .populate("employee", "name email employeeId department designation")
      .populate("reviewedBy", "name email");

    if (!reimbursement) {
      return res.status(404).json({
        success: false,
        message: "Reimbursement not found",
      });
    }

    // Check ownership if employee
    if (
      req.user.role === "employee" &&
      reimbursement.employee._id.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({
        success: false,
        message: "Not authorized to view this reimbursement",
      });
    }

    if (req.user.role === "manager") {
      const employee = await User.findById(reimbursement.employee._id).select("managerId");
      if (!canManagerAccessRequest({ actorId: req.user._id, assignedManagerId: employee?.managerId, requestManagerId: reimbursement.managerId })) {
        return res.status(403).json({ success: false, message: "Employee is no longer assigned to your team" });
      }
    }

    res.json({ success: true, data: reimbursement });
  } catch (error) {
    sendControllerError(res, error, "Could not load reimbursement");
  }
};

export const downloadReceipt = async (req, res, next) => {
  try {
    const reimbursement = await Reimbursement.findById(req.params.id);
    if (!reimbursement) return res.status(404).json({ success: false, message: "Reimbursement not found" });
    if (!reimbursement.receipt) return res.status(404).json({ success: false, message: "Receipt not found" });

    if (req.user.role === "employee" && !reimbursement.employee.equals(req.user._id)) {
      return res.status(403).json({ success: false, message: "Not authorized to access this receipt" });
    }
    if (req.user.role === "manager") {
      const employee = await User.findById(reimbursement.employee).select("managerId");
      if (!canManagerAccessRequest({ actorId: req.user._id, assignedManagerId: employee?.managerId, requestManagerId: reimbursement.managerId })) {
        return res.status(403).json({ success: false, message: "Not authorized to access this receipt" });
      }
    }

    const filename = path.basename(reimbursement.receipt);
    const filePath = path.resolve(uploadDirectory, filename);
    if (!filePath.startsWith(`${uploadDirectory}${path.sep}`) || !fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: "Receipt file not found" });
    }
    return res.download(filePath, filename, (error) => {
      if (error && !res.headersSent) next(error);
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update reimbursement (employee, only if pending)
// @route   PUT /api/reimbursements/:id
export const updateReimbursement = async (req, res) => {
  try {
    let reimbursement = await Reimbursement.findById(req.params.id);

    if (!reimbursement) {
      return res.status(404).json({
        success: false,
        message: "Reimbursement not found",
      });
    }

    if (reimbursement.employee.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Not authorized",
      });
    }

    if (!["pending", "pending_manager"].includes(reimbursement.status)) {
      return res.status(400).json({
        success: false,
        message: "Can only edit pending reimbursements",
      });
    }

    const { title, description, amount, category, expenseDate } = req.body;

    reimbursement = await Reimbursement.findByIdAndUpdate(
      req.params.id,
      {
        title,
        description,
        amount,
        category,
        expenseDate,
        receipt: req.file ? req.file.filename : reimbursement.receipt,
      },
      { new: true, runValidators: true },
    ).populate("employee", "name email employeeId department");

    res.json({ success: true, data: reimbursement });
  } catch (error) {
    if (req.file) await fs.promises.unlink(path.join(uploadDirectory, path.basename(req.file.filename))).catch(() => {});
    sendControllerError(res, error, "Could not update reimbursement");
  }
};

// @desc    Delete reimbursement (employee, only if pending)
// @route   DELETE /api/reimbursements/:id
export const deleteReimbursement = async (req, res) => {
  try {
    const reimbursement = await Reimbursement.findById(req.params.id);

    if (!reimbursement) {
      return res.status(404).json({
        success: false,
        message: "Reimbursement not found",
      });
    }

    if (reimbursement.employee.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Not authorized",
      });
    }

    if (!["pending", "pending_manager"].includes(reimbursement.status)) {
      return res.status(400).json({
        success: false,
        message: "Can only delete pending reimbursements",
      });
    }

    await Reimbursement.findByIdAndDelete(req.params.id);

    res.json({ success: true, message: "Reimbursement deleted" });
  } catch (error) {
    sendControllerError(res, error, "Could not delete reimbursement");
  }
};

// ============ ADMIN CONTROLLERS ============

// @desc    Get all reimbursements (admin)
// @route   GET /api/reimbursements/all
export const getAllReimbursements = async (req, res) => {
  try {
    const {
      status,
      category,
      employee,
      sortBy = "createdAt",
      order = "desc",
    } = req.query;

    let query = {};
    if (req.user.role === "manager") {
      const teamIds = await User.find({ role: "employee", managerId: req.user._id }).distinct("_id");
      query.employee = { $in: teamIds };
      query.managerId = req.user._id;
    }

    if (status) query.status = status;
    if (category) query.category = category;
    if (employee && req.user.role === "admin") query.employee = employee;

    const pagination = parsePagination(req.query.page, req.query.limit);
    const safeSortBy = ["createdAt", "expenseDate", "amount", "status"].includes(sortBy) ? sortBy : "createdAt";
    const total = await Reimbursement.countDocuments(query);
    const reimbursements = await Reimbursement.find(query)
      .populate("employee", "name email employeeId department designation")
      .populate("reviewedBy", "name")
      .populate("managerReviewedBy", "name")
      .sort({ [safeSortBy]: order === "asc" ? 1 : -1 })
      .skip((pagination.page - 1) * pagination.limit)
      .limit(pagination.limit);

    res.json({
      success: true,
      data: reimbursements,
      pagination: {
        total,
        page: pagination.page,
        pages: Math.ceil(total / pagination.limit),
      },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load reimbursements");
  }
};

// @desc    Review reimbursement (approve/reject)
// @route   PUT /api/reimbursements/:id/review
export const reviewReimbursement = async (req, res) => {
  try {
    const { status, adminRemarks, managerRemarks, remarks, paymentStatus } = req.body;

    if (!["approved", "rejected", "under_review"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status",
      });
    }

    const reimbursement = await Reimbursement.findById(req.params.id);

    if (!reimbursement) {
      return res.status(404).json({
        success: false,
        message: "Reimbursement not found",
      });
    }

    const isManager = req.user.role === "manager";
    const transition = getReviewTransition({ status: reimbursement.status, role: req.user.role, decision: status, allowUnderReview: !isManager });
    if (!transition.ok) return res.status(400).json({ success: false, message: transition.message });
    if (isManager) {
      const employee = await User.findById(reimbursement.employee).select("managerId");
      if (!canManagerAccessRequest({ actorId: req.user._id, assignedManagerId: employee?.managerId, requestManagerId: reimbursement.managerId })) {
        return res.status(403).json({ success: false, message: "Request is outside your assigned team" });
      }
      const note = String(managerRemarks ?? remarks ?? "").trim();
      if (note.length > 500) return res.status(400).json({ success: false, message: "Remarks must be 500 characters or fewer" });
      reimbursement.managerId = req.user._id;
      reimbursement.managerRemarks = note;
      reimbursement.managerReviewedBy = req.user._id;
      reimbursement.managerReviewedAt = new Date();
      reimbursement.approvalHistory.push({ reviewer: req.user._id, role: "manager", action: status, remarks: note });
      reimbursement.status = transition.status;
    } else {
      const note = String(adminRemarks ?? remarks ?? "").trim();
      if (note.length > 500) return res.status(400).json({ success: false, message: "Remarks must be 500 characters or fewer" });
      reimbursement.status = transition.status;
      reimbursement.adminRemarks = note;
      reimbursement.paymentStatus = paymentStatus || (status === "approved" ? "processing" : "unpaid");
      reimbursement.reviewedBy = req.user._id;
      reimbursement.reviewedAt = new Date();
      if (status !== "under_review") reimbursement.approvalHistory.push({ reviewer: req.user._id, role: "admin", action: status, remarks: note });
    }
    await reimbursement.save();
    await reimbursement.populate("employee", "name email employeeId department");
    await reimbursement.populate("reviewedBy", "name");
    await reimbursement.populate("managerReviewedBy", "name");

    res.json({ success: true, data: reimbursement });
  } catch (error) {
    sendControllerError(res, error, "Could not review reimbursement");
  }
};

// @desc    Get employee dashboard stats
// @route   GET /api/reimbursements/my-stats
export const getMyStats = async (req, res) => {
  try {
    const stats = await Reimbursement.aggregate([
      { $match: { employee: req.user._id } },
      {
        $group: {
          _id: "$status",
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]);

    const recentClaims = await Reimbursement.find({ employee: req.user._id })
      .sort({ createdAt: -1 })
      .limit(5);

    const categorySpending = await Reimbursement.aggregate([
      { $match: { employee: req.user._id, status: "approved" } },
      {
        $group: {
          _id: "$category",
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { total: -1 } },
    ]);

    res.json({
      success: true,
      data: { stats, recentClaims, categorySpending },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load reimbursement statistics");
  }
};
