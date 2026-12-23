import User from "../models/User.js";
import Reimbursement from "../models/Reimbursement.js";
import Leave from "../models/Leave.js";
import { escapeRegex, parsePagination, sendControllerError } from "../utils/http.js";


export const getDashboardStats = async (req, res) => {
  try {
    const totalEmployees = await User.countDocuments({ role: "employee" });
    const activeEmployees = await User.countDocuments({
      role: "employee",
      isActive: true,
    });
    const totalAdmins = await User.countDocuments({ role: "admin" });
    const totalManagers = await User.countDocuments({ role: "manager" });

    const totalReimbursements = await Reimbursement.countDocuments();
    const pendingReimbursements = await Reimbursement.countDocuments({
      status: { $in: ["pending", "pending_manager", "pending_admin", "under_review"] },
    });
    const approvedReimbursements = await Reimbursement.countDocuments({
      status: "approved",
    });
    const rejectedReimbursements = await Reimbursement.countDocuments({
      status: "rejected",
    });

    const totalAmountResult = await Reimbursement.aggregate([
      { $match: { status: "approved" } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]);
    const totalApprovedAmount = totalAmountResult[0]?.total || 0;

    const pendingAmountResult = await Reimbursement.aggregate([
      { $match: { status: { $in: ["pending", "pending_manager", "pending_admin", "under_review"] } } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]);
    const totalPendingAmount = pendingAmountResult[0]?.total || 0;

    const categoryBreakdown = await Reimbursement.aggregate([
      { $match: { status: "approved" } },
      {
        $group: {
          _id: "$category",
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { total: -1 } },
    ]);

    const recentReimbursements = await Reimbursement.find()
      .populate("employee", "name email employeeId department")
      .sort({ createdAt: -1 })
      .limit(10);

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const monthlyTrend = await Reimbursement.aggregate([
      { $match: { createdAt: { $gte: sixMonthsAgo } } },
      {
        $group: {
          _id: {
            year: { $year: "$createdAt" },
            month: { $month: "$createdAt" },
          },
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { "_id.year": 1, "_id.month": 1 } },
    ]);

    res.json({
      success: true,
      data: {
        totalEmployees,
        activeEmployees,
        totalAdmins,
        totalManagers,
        totalReimbursements,
        pendingReimbursements,
        approvedReimbursements,
        rejectedReimbursements,
        totalApprovedAmount,
        totalPendingAmount,
        categoryBreakdown,
        recentReimbursements,
        monthlyTrend,
      },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load Admin dashboard");
  }
};

// @desc    Get all employees
// @route   GET /api/admin/employees
export const getAllEmployees = async (req, res) => {
  try {
    const { search, department, status } = req.query;
    const pagination = parsePagination(req.query.page, req.query.limit);

    let query = { role: "employee" };

    if (search) {
      query.$or = [
        { name: { $regex: escapeRegex(search), $options: "i" } },
        { email: { $regex: escapeRegex(search), $options: "i" } },
        { employeeId: { $regex: escapeRegex(search), $options: "i" } },
      ];
    }

    if (department) query.department = department;
    if (status) query.isActive = status === "active";

    const total = await User.countDocuments(query);
    const employees = await User.find(query)
      .populate("managerId", "name email")
      .sort({ createdAt: -1 })
      .skip((pagination.page - 1) * pagination.limit)
      .limit(pagination.limit);

    res.json({
      success: true,
      data: employees,
      pagination: {
        total,
        page: pagination.page,
        pages: Math.ceil(total / pagination.limit),
      },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load employees");
  }
};

// @desc    Get all admins
// @route   GET /api/admin/admins
export const getAllAdmins = async (req, res) => {
  try {
    const admins = await User.find({ role: "admin" }).sort({
      createdAt: -1,
    });

    res.json({
      success: true,
      data: admins,
      total: admins.length,
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load Admin accounts");
  }
};

// @desc    Create employee
// @route   POST /api/admin/employees
export const createEmployee = async (req, res) => {
  try {
    const { name, email, password, department, designation, phone, managerId } = req.body;

    if (typeof name !== "string" || !name.trim() || typeof email !== "string" || !email.trim() || typeof password !== "string" || !password) return res.status(400).json({ success: false, message: "Name, email, and password are required" });
    if (password.length < 6) return res.status(400).json({ success: false, message: "Password must be at least 6 characters" });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return res.status(400).json({ success: false, message: "Please provide a valid email" });

    const existingUser = await User.findOne({
      email: email.toLowerCase(),
    });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "Email already in use",
      });
    }

    const employee = await User.create({
      name,
      email: email.toLowerCase(),
      password,
      role: "employee",
      department,
      designation,
      phone,
      managerId: managerId || null,
    });

    res.status(201).json({
      success: true,
      data: employee,
    });
  } catch (error) {
    sendControllerError(res, error, "Could not create employee");
  }
};

// @desc    Update employee
// @route   PUT /api/admin/employees/:id
export const updateEmployee = async (req, res) => {
  try {
    const { name, email, department, designation, phone, isActive, managerId } = req.body;
    const updates = { name, email, department, designation, phone, isActive };
    if (Object.prototype.hasOwnProperty.call(req.body, "managerId")) updates.managerId = managerId || null;

    const employee = await User.findOneAndUpdate(
      { _id: req.params.id, role: "employee" },
      updates,
      { new: true, runValidators: true },
    );

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    await Promise.all([
      Leave.updateMany({ employee: employee._id, status: "pending_manager" }, employee.managerId
        ? { $set: { managerId: employee.managerId } }
        : { $set: { managerId: null, status: "pending" } }),
      Reimbursement.updateMany({ employee: employee._id, status: "pending_manager" }, employee.managerId
        ? { $set: { managerId: employee.managerId } }
        : { $set: { managerId: null, status: "pending" } }),
    ]);

    res.json({ success: true, data: employee });
  } catch (error) {
    sendControllerError(res, error, "Could not update employee");
  }
};

// @desc    Delete employee (soft)
// @route   DELETE /api/admin/employees/:id
export const deleteEmployee = async (req, res) => {
  try {
    const employee = await User.findOne({ _id: req.params.id, role: "employee" });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    employee.isActive = false;
    await employee.save();

    res.json({
      success: true,
      message: "Employee deactivated successfully",
    });
  } catch (error) {
    sendControllerError(res, error, "Could not deactivate employee");
  }
};

export const getManagers = async (req, res) => {
  try {
    const managers = await User.find({ role: "manager" }).select("-password").sort({ name: 1 });
    res.json({ success: true, data: managers });
  } catch (error) {
    sendControllerError(res, error, "Could not load managers");
  }
};

export const createManager = async (req, res) => {
  try {
    const { name, email, password, department, designation, phone } = req.body;
    if (typeof name !== "string" || !name.trim() || typeof email !== "string" || !email.trim() || typeof password !== "string" || !password) return res.status(400).json({ success: false, message: "Name, email, and password are required" });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return res.status(400).json({ success: false, message: "Please provide a valid email" });
    if (password.length < 6) return res.status(400).json({ success: false, message: "Password must be at least 6 characters" });
    const normalizedEmail = email.trim().toLowerCase();
    if (await User.exists({ email: normalizedEmail })) return res.status(409).json({ success: false, message: "Email already in use" });
    const manager = await User.create({ name: name.trim(), email: normalizedEmail, password, role: "manager", department, designation, phone });
    res.status(201).json({ success: true, data: manager });
  } catch (error) {
    sendControllerError(res, error, "Could not create manager");
  }
};

export const updateManager = async (req, res) => {
  try {
    const { name, email, department, designation, phone, isActive } = req.body;
    if (isActive === false) return res.status(400).json({ success: false, message: "Use the deactivate action to safely unassign this manager's team" });
    if (email !== undefined && (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) return res.status(400).json({ success: false, message: "Please provide a valid email" });
    const manager = await User.findOneAndUpdate(
      { _id: req.params.id, role: "manager" },
      { name, email: email?.trim().toLowerCase(), department, designation, phone, isActive },
      { new: true, runValidators: true },
    );
    if (!manager) return res.status(404).json({ success: false, message: "Manager not found" });
    res.json({ success: true, data: manager });
  } catch (error) {
    sendControllerError(res, error, "Could not update manager");
  }
};

export const deactivateManager = async (req, res) => {
  try {
    const manager = await User.findOneAndUpdate({ _id: req.params.id, role: "manager" }, { isActive: false }, { new: true });
    if (!manager) return res.status(404).json({ success: false, message: "Manager not found" });
    await User.updateMany({ role: "employee", managerId: manager._id }, { $set: { managerId: null } });
    await Leave.updateMany({ managerId: manager._id, status: "pending_manager" }, { $set: { managerId: null, status: "pending" } });
    await Reimbursement.updateMany({ managerId: manager._id, status: "pending_manager" }, { $set: { managerId: null, status: "pending" } });
    res.json({ success: true, message: "Manager deactivated successfully" });
  } catch (error) {
    sendControllerError(res, error, "Could not deactivate manager");
  }
};
