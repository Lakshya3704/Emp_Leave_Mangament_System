import User from "../models/User.js";
import Leave from "../models/Leave.js";
import Reimbursement from "../models/Reimbursement.js";
import { sendControllerError } from "../utils/http.js";

const getTeamIds = (managerId) => User.find({ role: "employee", managerId }).distinct("_id");

export const getTeamEmployees = async (req, res) => {
  try {
    const employees = await User.find({ role: "employee", managerId: req.user._id })
      .select("name email employeeId department designation phone isActive joiningDate")
      .sort({ name: 1 });
    res.json({ success: true, data: employees });
  } catch (error) {
    sendControllerError(res, error, "Could not load team employees");
  }
};

export const getManagerDashboard = async (req, res) => {
  try {
    const teamIds = await getTeamIds(req.user._id);
    const [employees, leaveStats, reimbursementStats, recentLeaves, recentReimbursements] = await Promise.all([
      User.countDocuments({ role: "employee", managerId: req.user._id, isActive: true }),
      Leave.aggregate([
        { $match: { employee: { $in: teamIds }, managerId: req.user._id } },
        { $group: { _id: "$status", count: { $sum: 1 }, days: { $sum: "$totalDays" } } },
      ]),
      Reimbursement.aggregate([
        { $match: { employee: { $in: teamIds }, managerId: req.user._id } },
        { $group: { _id: "$status", count: { $sum: 1 }, amount: { $sum: "$amount" } } },
      ]),
      Leave.find({ employee: { $in: teamIds }, managerId: req.user._id })
        .populate("employee", "name employeeId department")
        .sort({ createdAt: -1 }).limit(5),
      Reimbursement.find({ employee: { $in: teamIds }, managerId: req.user._id })
        .populate("employee", "name employeeId department")
        .sort({ createdAt: -1 }).limit(5),
    ]);

    res.json({ success: true, data: { employees, leaveStats, reimbursementStats, recentLeaves, recentReimbursements } });
  } catch (error) {
    sendControllerError(res, error, "Could not load manager dashboard");
  }
};
