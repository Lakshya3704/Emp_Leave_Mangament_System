import LeaveBalance from "../models/LeaveBalance.js";
import User from "../models/User.js";
import { escapeRegex, parsePagination, sendControllerError } from "../utils/http.js";

const getYear = (value) => value === undefined || value === "" ? new Date().getFullYear() : Number(value);
const validYear = (year) => Number.isInteger(year) && year >= 2000 && year <= 2200;

// @desc    Get all employee leave balances (admin)
// @route   GET /api/leave-balances
export const getAllLeaveBalances = async (req, res) => {
  try {
    const { year, department, search, page = 1, limit = 10 } = req.query;

    const currentYear = getYear(year);
    if (!validYear(currentYear)) return res.status(400).json({ success: false, message: "Invalid balance year" });
    const pagination = parsePagination(page, limit);

    // Find matching employees
    let employeeQuery = { role: "employee", isActive: true };

    if (department) employeeQuery.department = department;
    if (search) {
      employeeQuery.$or = [
        { name: { $regex: escapeRegex(search), $options: "i" } },
        { email: { $regex: escapeRegex(search), $options: "i" } },
        { employeeId: { $regex: escapeRegex(search), $options: "i" } },
      ];
    }

    const employees = await User.find(employeeQuery)
      .sort({ name: 1 })
      .skip((pagination.page - 1) * pagination.limit)
      .limit(pagination.limit);

    const total = await User.countDocuments(employeeQuery);

    // Get balances for these employees
    const balances = await Promise.all(
      employees.map(async (emp) => {
        let balance = await LeaveBalance.findOne({
          employee: emp._id,
          year: currentYear,
        });

        if (!balance) {
          balance = await LeaveBalance.create({
            employee: emp._id,
            year: currentYear,
          });
        }

        return {
          employee: {
            _id: emp._id,
            name: emp.name,
            email: emp.email,
            employeeId: emp.employeeId,
            department: emp.department,
            designation: emp.designation,
          },
          balance: balance.getSummary(),
          balanceId: balance._id,
          year: currentYear,
        };
      }),
    );

    res.json({
      success: true,
      data: balances,
      pagination: {
        total,
        page: pagination.page,
        pages: Math.ceil(total / pagination.limit),
      },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load leave balances");
  }
};

// @desc    Update employee leave balance (admin)
// @route   PUT /api/leave-balances/:employeeId
export const updateLeaveBalance = async (req, res) => {
  try {
    const { year, leaveType, total } = req.body;
    const currentYear = getYear(year);
    if (!validYear(currentYear)) return res.status(400).json({ success: false, message: "Invalid balance year" });
    const employee = await User.findOne({ _id: req.params.employeeId, role: "employee" });
    if (!employee) return res.status(404).json({ success: false, message: "Employee not found" });

    let balance = await LeaveBalance.findOne({
      employee: req.params.employeeId,
      year: currentYear,
    });

    if (!balance) {
      balance = await LeaveBalance.create({
        employee: req.params.employeeId,
        year: currentYear,
      });
    }

    if (leaveType && total !== undefined) {
      if (!balance[leaveType]) {
        return res.status(400).json({
          success: false,
          message: "Invalid leave type",
        });
      }
      const numericTotal = Number(total);
      if (!Number.isFinite(numericTotal) || numericTotal < balance[leaveType].used + balance[leaveType].pending) {
        return res.status(400).json({ success: false, message: "Total must be a valid number and cannot be below used plus pending days" });
      }
      balance[leaveType].total = numericTotal;
    }

    // Bulk update if multiple types sent
    if (req.body.balances) {
      if (!Array.isArray(req.body.balances)) return res.status(400).json({ success: false, message: "balances must be an array" });
      for (const item of req.body.balances) {
        if (!item || !balance[item.type]) return res.status(400).json({ success: false, message: "Invalid leave type in balances" });
        const numericTotal = Number(item.total);
        if (!Number.isFinite(numericTotal) || numericTotal < balance[item.type].used + balance[item.type].pending) {
          return res.status(400).json({ success: false, message: `Invalid total for ${item.type}` });
        }
        balance[item.type].total = numericTotal;
      }
    }

    await balance.save();

    res.json({
      success: true,
      message: "Leave balance updated successfully",
      data: {
        balance: balance.getSummary(),
        balanceId: balance._id,
      },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not update leave balance");
  }
};

// @desc    Reset all leave balances for new year (admin)
// @route   POST /api/leave-balances/reset
export const resetLeaveBalances = async (req, res) => {
  try {
    const { year } = req.body;
    const targetYear = getYear(year);
    if (!validYear(targetYear)) return res.status(400).json({ success: false, message: "Invalid balance year" });

    const employees = await User.find({
      role: "employee",
      isActive: true,
    });

    let created = 0;
    let skipped = 0;

    for (const emp of employees) {
      const existing = await LeaveBalance.findOne({
        employee: emp._id,
        year: targetYear,
      });

      if (!existing) {
        await LeaveBalance.create({
          employee: emp._id,
          year: targetYear,
        });
        created++;
      } else {
        skipped++;
      }
    }

    res.json({
      success: true,
      message: `Leave balances reset for ${targetYear}. Created: ${created}, Already existed: ${skipped}`,
    });
  } catch (error) {
    sendControllerError(res, error, "Could not reset leave balances");
  }
};

// @desc    Get single employee balance (admin)
// @route   GET /api/leave-balances/:employeeId
export const getEmployeeBalance = async (req, res) => {
  try {
    const { year } = req.query;
    const currentYear = getYear(year);
    if (!validYear(currentYear)) return res.status(400).json({ success: false, message: "Invalid balance year" });

    const employee = await User.findOne({ _id: req.params.employeeId, role: "employee" });
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    let balance = await LeaveBalance.findOne({
      employee: req.params.employeeId,
      year: currentYear,
    });

    if (!balance) {
      balance = await LeaveBalance.create({
        employee: req.params.employeeId,
        year: currentYear,
      });
    }

    res.json({
      success: true,
      data: {
        employee: {
          _id: employee._id,
          name: employee.name,
          email: employee.email,
          employeeId: employee.employeeId,
          department: employee.department,
        },
        balance: balance.getSummary(),
        balanceId: balance._id,
        year: currentYear,
      },
    });
  } catch (error) {
    sendControllerError(res, error, "Could not load employee leave balance");
  }
};
