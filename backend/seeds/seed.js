import mongoose from "mongoose";
import dotenv from "dotenv";
import User from "../models/User.js";
import Leave from "../models/Leave.js";
import LeaveBalance from "../models/LeaveBalance.js";

dotenv.config();

const employeeNames = [
  ["Rahul Sharma", "Engineering", "Software Developer"],
  ["Priya Patel", "Marketing", "Marketing Specialist"],
  ["Amit Kumar", "Sales", "Sales Executive"],
  ["Sneha Gupta", "HR", "HR Specialist"],
];

const requireSeedConfig = () => {
  const employeeEmails = (process.env.SEED_EMPLOYEE_EMAILS || "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
  const values = [process.env.MONGODB_URI, process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD,
    process.env.SEED_MANAGER_EMAIL, process.env.SEED_MANAGER_PASSWORD];
  if (values.some((value) => !value)) {
    throw new Error("Set MONGODB_URI, SEED_ADMIN_EMAIL/PASSWORD, and SEED_MANAGER_EMAIL/PASSWORD before seeding");
  }
  if (employeeEmails.length && (employeeEmails.length !== employeeNames.length || !process.env.SEED_EMPLOYEE_PASSWORD)) {
    throw new Error("To seed sample employees, set SEED_EMPLOYEE_PASSWORD and four comma-separated SEED_EMPLOYEE_EMAILS");
  }
  return employeeEmails;
};

const findOrCreateUser = async (details) => {
  const existing = await User.findOne({ email: details.email });
  if (existing) {
    if (existing.role !== details.role) throw new Error(`Seed email ${details.email} is already used by a different role`);
    return { user: existing, created: false };
  }
  return { user: await User.create(details), created: true };
};

const addDays = (date, amount) => {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + amount);
  return result;
};

const seedDB = async () => {
  try {
    const employeeEmails = requireSeedConfig();
    await mongoose.connect(process.env.MONGODB_URI);

    const { user: admin, created: createdAdmin } = await findOrCreateUser({
      name: "Admin User", email: process.env.SEED_ADMIN_EMAIL.trim().toLowerCase(),
      password: process.env.SEED_ADMIN_PASSWORD, role: "admin", department: "HR", designation: "System Administrator",
    });
    const { user: manager, created: createdManager } = await findOrCreateUser({
      name: "Team Manager", email: process.env.SEED_MANAGER_EMAIL.trim().toLowerCase(),
      password: process.env.SEED_MANAGER_PASSWORD, role: "manager", department: "Engineering", designation: "Manager",
    });

    const employeeResults = await Promise.all(employeeNames.slice(0, employeeEmails.length).map(([name, department, designation], index) => findOrCreateUser({
      name, email: employeeEmails[index], password: process.env.SEED_EMPLOYEE_PASSWORD,
      role: "employee", department, designation, managerId: manager._id,
    })));
    const employees = employeeResults.map(({ user }) => user);
    const currentYear = new Date().getUTCFullYear();
    let createdBalances = 0;
    for (const employee of employees) {
      const existing = await LeaveBalance.exists({ employee: employee._id, year: currentYear });
      if (!existing) {
        await LeaveBalance.create({ employee: employee._id, year: currentYear });
        createdBalances += 1;
      }
    }

    let createdLeaves = 0;
    for (const employee of employees) {
      if (await Leave.exists({ employee: employee._id })) continue;
      const startDate = addDays(new Date(), 7);
      await Leave.create({
        employee: employee._id,
        managerId: employee.managerId || null,
        leaveType: "casual",
        startDate,
        endDate: addDays(startDate, 1),
        reason: "Seeded sample request for workflow verification",
        totalDays: 2,
        status: employee.managerId ? "pending_manager" : "pending",
      });
      createdLeaves += 1;
    }

    console.log(`Seed complete. Created ${Number(createdAdmin) + Number(createdManager)} admin/manager accounts, ${employeeResults.filter((result) => result.created).length} employees, ${createdBalances} balances, and ${createdLeaves} sample leaves. Existing data was preserved.`);
  } catch (error) {
    console.error(`Seed failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }
};

seedDB();
