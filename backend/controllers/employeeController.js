import User from "../models/User.js";
import { sendControllerError } from "../utils/http.js";

// @desc    Get employee profile
// @route   GET /api/employee/profile
export const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    res.json({ success: true, data: user });
  } catch (error) {
    sendControllerError(res, error, "Could not load employee profile");
  }
};

// @desc    Update employee profile
// @route   PUT /api/employee/profile
export const updateProfile = async (req, res) => {
  try {
    const allowedFields = ["name", "phone"];
    const updates = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    const user = await User.findByIdAndUpdate(req.user._id, updates, {
      new: true,
      runValidators: true,
    });

    res.json({ success: true, data: user });
  } catch (error) {
    sendControllerError(res, error, "Could not update employee profile");
  }
};
