import Leave from "../models/Leave.js";
import LeaveBalance from "../models/LeaveBalance.js";
import User from "../models/User.js";
import fs from "fs";
import path from "path";
import { uploadDirectory } from "../middleware/upload.js";
import { calculateBusinessDays, isValidLeavePeriod, parseBoolean } from "../utils/leaveHelper.js";
import { canManagerAccessRequest, getReviewTransition, leaveBalanceReviewDelta } from "../utils/approvalWorkflow.js";
import { parsePagination, sendControllerError } from "../utils/http.js";

// ============ EMPLOYEE CONTROLLERS ============

// @desc    Apply for leave
// @route   POST /api/leaves
export const applyLeave = async (req, res) => {
  try {
    const {
      leaveType,
      startDate,
      endDate,
      reason,
      isHalfDay,
      halfDayType,
      emergencyContact,
    } = req.body;

    // Validate required fields
    if (!leaveType || !startDate || typeof reason !== "string" || !reason.trim()) {
      return res.status(400).json({
        success: false,
        message: "Leave type, start date, and reason are required",
      });
    }

    // Check for overlapping leaves
    const halfDay = parseBoolean(isHalfDay);
    const actualEndDate = halfDay ? startDate : endDate;
    if (!actualEndDate || !isValidLeavePeriod(startDate, actualEndDate)) {
      return res.status(400).json({ success: false, message: "Leave dates must be valid, ordered, and within the same calendar year" });
    }
    if (!Leave.schema.path("leaveType").enumValues.includes(leaveType)) {
      return res.status(400).json({ success: false, message: "Invalid leave type" });
    }
    if (halfDay && !["first_half", "second_half"].includes(halfDayType)) {
      return res.status(400).json({ success: false, message: "Select which half of the day you need off" });
    }
    const overlapping = await Leave.findOne({
      employee: req.user._id,
      status: { $in: ["pending", "pending_manager", "pending_admin", "approved"] },
      $or: [
        {
          startDate: { $lte: new Date(actualEndDate) },
          endDate: { $gte: new Date(startDate) },
        },
      ],
    });

    if (overlapping) {
      return res.status(400).json({
        success: false,
        message: "You already have a leave request for these dates",
      });
    }

    // Check leave balance
    const currentYear = new Date(startDate).getUTCFullYear();
    let balance = await LeaveBalance.findOne({
      employee: req.user._id,
      year: currentYear,
    });

    if (!balance) {
      // Create default balance if not exists
      balance = await LeaveBalance.create({
        employee: req.user._id,
        year: currentYear,
      });
    }

    // Calculate days
    const totalDays = halfDay ? 0.5 : calculateBusinessDays(startDate, actualEndDate);
    if (totalDays === 0) return res.status(400).json({ success: false, message: "Leave dates must include at least one working day" });

    // Check available balance
    const available = balance.getAvailable(leaveType);
    if (totalDays > available) {
      return res.status(400).json({
        success: false,
        message: `Insufficient ${leaveType} leave balance. Available: ${available} days, Requested: ${totalDays} days`,
      });
    }

    // Create leave
    const leave = await Leave.create({
      employee: req.user._id,
      managerId: req.user.managerId || null,
      status: req.user.managerId ? "pending_manager" : "pending",
      attachments: req.file ? req.file.filename : "",
      leaveType,
      startDate,
      endDate: halfDay ? startDate : endDate,
      reason: reason.trim(),
      isHalfDay: halfDay,
      halfDayType: halfDay ? halfDayType : null,
      emergencyContact,
      totalDays,
    });

    // Update pending count in balance
    balance[leaveType].pending += totalDays;
    await balance.save();

    await leave.populate(
      "employee",
      "name email employeeId department",
    );

    res.status(201).json({
      success: true,
      message: "Leave application submitted successfully",
      data: leave,
    });
  } catch (error) {
    if (req.file) await fs.promises.unlink(path.join(uploadDirectory, path.basename(req.file.filename))).catch(() => {});
    console.error("Apply leave error:", error);
    sendControllerError(res, error, "Could not apply for leave");
  }
};

// @desc    Get my leaves
// @route   GET /api/leaves/my
export const getMyLeaves = async (req, res) => {
  try {
    const { status, leaveType } = req.query;
    const pagination = parsePagination(req.query.page, req.query.limit);

    let query = { employee: req.user._id };
    if (status) query.status = status;
    if (leaveType) query.leaveType = leaveType;

    const total = await Leave.countDocuments(query);
    const leaves = await Leave.find(query)
      .populate("reviewedBy", "name")
      .populate("managerReviewedBy", "name")
      .sort({ createdAt: -1 })
      .skip((pagination.page - 1) * pagination.limit)
      .limit(pagination.limit);

    res.json({
      success: true,
      data: leaves,
      pagination: {
        total,
        page: pagination.page,
        pages: Math.ceil(total / pagination.limit),
      },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load leave requests");
  }
};

// @desc    Get my leave balance
// @route   GET /api/leaves/my-balance
export const getMyLeaveBalance = async (req, res) => {
  try {
    const currentYear = new Date().getFullYear();
    let balance = await LeaveBalance.findOne({
      employee: req.user._id,
      year: currentYear,
    });

    if (!balance) {
      balance = await LeaveBalance.create({
        employee: req.user._id,
        year: currentYear,
      });
    }

    const summary = balance.getSummary();

    res.json({
      success: true,
      data: {
        balance,
        summary,
        year: currentYear,
      },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load leave balance");
  }
};

// @desc    Cancel my leave
// @route   PUT /api/leaves/:id/cancel
export const cancelLeave = async (req, res) => {
  try {
    const leave = await Leave.findById(req.params.id);

    if (!leave) {
      return res.status(404).json({
        success: false,
        message: "Leave not found",
      });
    }

    if (leave.employee.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: "Not authorized",
      });
    }

    if (!["pending", "pending_manager", "pending_admin", "approved"].includes(leave.status)) {
      return res.status(400).json({
        success: false,
        message: "Can only cancel pending or approved leaves",
      });
    }

    const previousStatus = leave.status;
    leave.status = "cancelled";
    await leave.save();

    // Update leave balance
    const currentYear = new Date(leave.startDate).getUTCFullYear();
    const balance = await LeaveBalance.findOne({
      employee: req.user._id,
      year: currentYear,
    });

    if (balance) {
      if (["pending", "pending_manager", "pending_admin"].includes(previousStatus)) {
        balance[leave.leaveType].pending = Math.max(
          0,
          balance[leave.leaveType].pending - leave.totalDays,
        );
      } else if (previousStatus === "approved") {
        balance[leave.leaveType].used = Math.max(
          0,
          balance[leave.leaveType].used - leave.totalDays,
        );
      }
      await balance.save();
    }

    res.json({
      success: true,
      message: "Leave cancelled successfully",
      data: leave,
    });
  } catch (error) {
    sendControllerError(res, error, "Could not cancel leave");
  }
};

// @desc    Get leave stats for employee
// @route   GET /api/leaves/my-stats
export const getMyLeaveStats = async (req, res) => {
  try {
    const currentYear = new Date().getFullYear();

    // Leave counts by status
    const statusStats = await Leave.aggregate([
      {
        $match: {
          employee: req.user._id,
          createdAt: {
            $gte: new Date(`${currentYear}-01-01`),
            $lte: new Date(`${currentYear}-12-31`),
          },
        },
      },
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          totalDays: { $sum: "$totalDays" },
        },
      },
    ]);

    // Leave counts by type
    const typeStats = await Leave.aggregate([
      {
        $match: {
          employee: req.user._id,
          status: { $in: ["approved", "pending", "pending_manager", "pending_admin"] },
          createdAt: {
            $gte: new Date(`${currentYear}-01-01`),
            $lte: new Date(`${currentYear}-12-31`),
          },
        },
      },
      {
        $group: {
          _id: "$leaveType",
          count: { $sum: 1 },
          totalDays: { $sum: "$totalDays" },
        },
      },
    ]);

    // Upcoming leaves
    const upcomingLeaves = await Leave.find({
      employee: req.user._id,
      status: "approved",
      startDate: { $gte: new Date() },
    })
      .sort({ startDate: 1 })
      .limit(5);

    // Get balance
    let balance = await LeaveBalance.findOne({
      employee: req.user._id,
      year: currentYear,
    });

    if (!balance) {
      balance = await LeaveBalance.create({
        employee: req.user._id,
        year: currentYear,
      });
    }

    res.json({
      success: true,
      data: {
        statusStats,
        typeStats,
        upcomingLeaves,
        balance: balance.getSummary(),
      },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load leave statistics");
  }
};

// ============ ADMIN CONTROLLERS ============

// @desc    Get all leaves (admin)
// @route   GET /api/leaves/all
export const getAllLeaves = async (req, res) => {
  try {
    const {
      status,
      leaveType,
      employee,
      department,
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
    if (leaveType) query.leaveType = leaveType;
    if (employee && req.user.role === "admin") query.employee = employee;

    // If department filter, find employees first
    if (department) {
      const employeeIds = await User.find({ department }).distinct("_id");
      query.employee = req.user.role === "manager"
        ? { $in: employeeIds.filter((id) => query.employee.$in.some((teamId) => teamId.equals(id))) }
        : { $in: employeeIds };
    }

    const pagination = parsePagination(req.query.page, req.query.limit);
    const safeSortBy = ["createdAt", "startDate", "endDate", "status"].includes(sortBy) ? sortBy : "createdAt";
    const total = await Leave.countDocuments(query);
    const leaves = await Leave.find(query)
      .populate(
        "employee",
        "name email employeeId department designation",
      )
      .populate("reviewedBy", "name")
      .populate("managerReviewedBy", "name")
      .sort({ [safeSortBy]: order === "asc" ? 1 : -1 })
      .skip((pagination.page - 1) * pagination.limit)
      .limit(pagination.limit);

    res.json({
      success: true,
      data: leaves,
      pagination: {
        total,
        page: pagination.page,
        pages: Math.ceil(total / pagination.limit),
      },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load leave requests");
  }
};

// @desc    Review leave (approve/reject)
// @route   PUT /api/leaves/:id/review
export const reviewLeave = async (req, res) => {
  try {
    const { status, adminRemarks, managerRemarks, remarks } = req.body;

    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be approved or rejected",
      });
    }

    const leave = await Leave.findById(req.params.id);

    if (!leave) {
      return res.status(404).json({
        success: false,
        message: "Leave not found",
      });
    }

    const isManager = req.user.role === "manager";
    const transition = getReviewTransition({ status: leave.status, role: req.user.role, decision: status });
    if (!transition.ok) return res.status(400).json({ success: false, message: transition.message });
    if (isManager) {
      const employee = await User.findById(leave.employee).select("managerId");
      if (!canManagerAccessRequest({ actorId: req.user._id, assignedManagerId: employee?.managerId, requestManagerId: leave.managerId })) {
        return res.status(403).json({ success: false, message: "Request is outside your assigned team" });
      }
    }

    const reviewRemarks = String(isManager ? (managerRemarks ?? remarks ?? "") : (adminRemarks ?? remarks ?? "")).trim();
    if (reviewRemarks.length > 500) return res.status(400).json({ success: false, message: "Remarks must be 500 characters or fewer" });

    if (isManager) {
      leave.managerId = req.user._id;
      leave.managerRemarks = reviewRemarks;
      leave.managerReviewedBy = req.user._id;
      leave.managerReviewedAt = new Date();
      leave.approvalHistory.push({ reviewer: req.user._id, role: "manager", action: status, remarks: reviewRemarks });
      leave.status = transition.status;
      if (status === "rejected") {
        const balance = await LeaveBalance.findOne({ employee: leave.employee, year: new Date(leave.startDate).getUTCFullYear() });
        if (balance) {
          const delta = leaveBalanceReviewDelta(status, leave.totalDays);
          balance[leave.leaveType].pending = Math.max(0, balance[leave.leaveType].pending + delta.pending);
          await balance.save();
        }
      }
      await leave.save();
      return res.json({ success: true, message: status === "approved" ? "Leave forwarded to Admin" : "Leave rejected", data: leave });
    }

    // Update leave balance
    const leaveYear = new Date(leave.startDate).getUTCFullYear();
    const balance = await LeaveBalance.findOne({
      employee: leave.employee,
      year: leaveYear,
    });

    if (balance) {
      const delta = leaveBalanceReviewDelta(status, leave.totalDays);
      // Remove from pending
      balance[leave.leaveType].pending = Math.max(
        0,
        balance[leave.leaveType].pending + delta.pending,
      );

      if (delta.used > 0) {
        // Add to used
        balance[leave.leaveType].used += delta.used;
      }
      await balance.save();
    }

    // Update leave
    leave.status = transition.status;
    leave.adminRemarks = reviewRemarks;
    leave.approvalHistory.push({ reviewer: req.user._id, role: "admin", action: status, remarks: reviewRemarks });
    leave.reviewedBy = req.user._id;
    leave.reviewedAt = new Date();
    await leave.save();

    await leave.populate(
      "employee",
      "name email employeeId department",
    );
    await leave.populate("reviewedBy", "name");

    res.json({
      success: true,
      message: `Leave ${status} successfully`,
      data: leave,
    });
  } catch (error) {
    sendControllerError(res, error, "Could not review leave");
  }
};

// @desc    Get leave dashboard stats (admin)
// @route   GET /api/leaves/dashboard-stats
export const getLeaveDashboardStats = async (req, res) => {
  try {
    const currentYear = new Date().getFullYear();

    const totalLeaves = await Leave.countDocuments({
      createdAt: {
        $gte: new Date(`${currentYear}-01-01`),
        $lte: new Date(`${currentYear}-12-31`),
      },
    });

    const pendingLeaves = await Leave.countDocuments({ status: { $in: ["pending", "pending_manager", "pending_admin"] } });
    const approvedLeaves = await Leave.countDocuments({
      status: "approved",
      createdAt: {
        $gte: new Date(`${currentYear}-01-01`),
        $lte: new Date(`${currentYear}-12-31`),
      },
    });
    const rejectedLeaves = await Leave.countDocuments({
      status: "rejected",
      createdAt: {
        $gte: new Date(`${currentYear}-01-01`),
        $lte: new Date(`${currentYear}-12-31`),
      },
    });

    // By leave type
    const byType = await Leave.aggregate([
      {
        $match: {
          createdAt: {
            $gte: new Date(`${currentYear}-01-01`),
            $lte: new Date(`${currentYear}-12-31`),
          },
        },
      },
      {
        $group: {
          _id: "$leaveType",
          count: { $sum: 1 },
          totalDays: { $sum: "$totalDays" },
        },
      },
      { $sort: { count: -1 } },
    ]);

    // By department
    const byDepartment = await Leave.aggregate([
      {
        $match: {
          status: "approved",
          createdAt: {
            $gte: new Date(`${currentYear}-01-01`),
            $lte: new Date(`${currentYear}-12-31`),
          },
        },
      },
      {
        $lookup: {
          from: "users",
          localField: "employee",
          foreignField: "_id",
          as: "emp",
        },
      },
      { $unwind: "$emp" },
      {
        $group: {
          _id: "$emp.department",
          count: { $sum: 1 },
          totalDays: { $sum: "$totalDays" },
        },
      },
      { $sort: { totalDays: -1 } },
    ]);

    // Employees on leave today
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayEnd = new Date(today);
    todayEnd.setHours(23, 59, 59, 999);

    const onLeaveToday = await Leave.find({
      status: "approved",
      startDate: { $lte: todayEnd },
      endDate: { $gte: today },
    }).populate(
      "employee",
      "name employeeId department designation",
    );

    // Recent leave requests
    const recentLeaves = await Leave.find()
      .populate("employee", "name employeeId department")
      .sort({ createdAt: -1 })
      .limit(10);

    // Monthly trend
    const monthlyTrend = await Leave.aggregate([
      {
        $match: {
          createdAt: {
            $gte: new Date(`${currentYear}-01-01`),
            $lte: new Date(`${currentYear}-12-31`),
          },
        },
      },
      {
        $group: {
          _id: { month: { $month: "$createdAt" } },
          count: { $sum: 1 },
          totalDays: { $sum: "$totalDays" },
        },
      },
      { $sort: { "_id.month": 1 } },
    ]);

    res.json({
      success: true,
      data: {
        totalLeaves,
        pendingLeaves,
        approvedLeaves,
        rejectedLeaves,
        byType,
        byDepartment,
        onLeaveToday,
        recentLeaves,
        monthlyTrend,
        year: currentYear,
      },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load leave dashboard statistics");
  }
};

// @desc    Get single leave detail
// @route   GET /api/leaves/:id
export const getLeaveById = async (req, res) => {
  try {
    const leave = await Leave.findById(req.params.id)
      .populate(
        "employee",
        "name email employeeId department designation phone",
      )
      .populate("reviewedBy", "name email");

    if (!leave) {
      return res.status(404).json({
        success: false,
        message: "Leave not found",
      });
    }

    // Employee can only view own leaves
    if (
      req.user.role === "employee" &&
      leave.employee._id.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({
        success: false,
        message: "Not authorized to view this leave",
      });
    }

    if (req.user.role === "manager") {
      const employee = await User.findById(leave.employee._id).select("managerId");
      if (!canManagerAccessRequest({ actorId: req.user._id, assignedManagerId: employee?.managerId, requestManagerId: leave.managerId })) {
        return res.status(403).json({ success: false, message: "Employee is no longer assigned to your team" });
      }
    }

    res.json({ success: true, data: leave });
  } catch (error) {
    sendControllerError(res, error, "Could not load leave request");
  }
};
