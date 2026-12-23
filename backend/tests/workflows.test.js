import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-only-secret-not-for-production";
process.env.JWT_EXPIRE = "1h";
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "leave-reimbursement-test-"));
process.env.RENDER_EXTERNAL_URL = "https://leave-reimbursement-test.onrender.com";

const [{ createApp }, { default: User }, { default: Leave }, { default: LeaveBalance }, { default: Reimbursement }, { getReviewTransition, canManagerAccessRequest }, { calculateBusinessDays, isValidLeavePeriod, parseBoolean }, uploadModule] = await Promise.all([
  import("../server.js"),
  import("../models/User.js"),
  import("../models/Leave.js"),
  import("../models/LeaveBalance.js"),
  import("../models/Reimbursement.js"),
  import("../utils/approvalWorkflow.js"),
  import("../utils/leaveHelper.js"),
  import("../middleware/upload.js"),
]);

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  fs.rmSync(process.env.UPLOAD_DIR, { recursive: true, force: true });
});

const id = () => new mongoose.Types.ObjectId();
const tokenFor = (user) => jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET, { expiresIn: "1h" });
const createUser = (role, extra = {}) => ({ _id: id(), name: `${role} user`, email: `${role}-${crypto.randomUUID()}@example.test`, role, isActive: true, comparePassword: async (password) => password === "correct-password", ...extra });

function replace(t, target, key, value) {
  const original = target[key];
  target[key] = value;
  t.after(() => { target[key] = original; });
}

function installUserLookup(t, users) {
  replace(t, User, "findById", (userId) => {
    const value = users.get(String(userId)) || null;
    return {
      select() { return this; },
      then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
    };
  });
}

async function call(route, { user, method = "GET", body, headers = {}, formData } = {}) {
  const requestHeaders = { ...headers };
  if (user) requestHeaders.Authorization = `Bearer ${tokenFor(user)}`;
  let payload;
  if (formData) payload = formData;
  else if (body !== undefined) {
    requestHeaders["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  return fetch(`${baseUrl}${route}`, { method, headers: requestHeaders, body: payload });
}

test("login issues valid tokens for admin, manager, and employee; bad credentials fail", async (t) => {
  const accounts = [createUser("admin"), createUser("manager"), createUser("employee")];
  replace(t, User, "findOne", (filter) => ({ select: async () => accounts.find((account) => account.email === filter.email) || null }));
  for (const account of accounts) {
    const response = await call("/api/auth/login", { method: "POST", body: { email: account.email, password: "correct-password" } });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.user.role, account.role);
    assert.equal(jwt.verify(result.token, process.env.JWT_SECRET).id, account._id.toString());
  }
  const invalid = await call("/api/auth/login", { method: "POST", body: { email: accounts[0].email, password: "wrong" } });
  assert.equal(invalid.status, 401);
});

test("employee registration cannot select or escalate its role", async (t) => {
  let created;
  replace(t, User, "findOne", () => null);
  replace(t, User, "create", async (input) => { created = { ...input, _id: id(), employeeId: "EMPTEST" }; return created; });
  const response = await call("/api/auth/register", { method: "POST", body: {
    name: "New Employee", email: "new.employee@example.test", password: "secure123", confirmPassword: "secure123", role: "admin", managerId: id().toString(),
  } });
  assert.equal(response.status, 201);
  assert.equal(created.role, "employee");
  assert.equal(created.managerId, undefined);
});

test("role middleware blocks employees from Admin and Manager APIs and managers from Admin APIs", async (t) => {
  const admin = createUser("admin");
  const manager = createUser("manager");
  const employee = createUser("employee");
  installUserLookup(t, new Map([admin, manager, employee].map((user) => [String(user._id), user])));
  replace(t, User, "find", () => ({ select() { return this; }, sort: async () => [] }));

  assert.equal((await call("/api/admin/admins", { user: admin })).status, 200);
  assert.equal((await call("/api/admin/admins", { user: manager })).status, 403);
  assert.equal((await call("/api/admin/admins", { user: employee })).status, 403);
  assert.equal((await call("/api/manager/employees", { user: employee })).status, 403);
  assert.equal((await call("/api/manager/employees", { user: manager })).status, 200);
  assert.equal((await call("/api/admin/admins")).status, 401);
  assert.equal((await call("/api/admin/admins", { headers: { Authorization: "Bearer invalid-token" } })).status, 401);
});

test("leave approval advances through manager then Admin and adjusts balance only at final decision", async (t) => {
  const manager = createUser("manager");
  const admin = createUser("admin");
  const employee = createUser("employee", { managerId: manager._id });
  installUserLookup(t, new Map([[String(manager._id), manager], [String(admin._id), admin], [String(employee._id), employee]]));
  const balance = { casual: { pending: 2, used: 1 }, save: async () => {} };
  replace(t, LeaveBalance, "findOne", async () => balance);
  const leave = {
    _id: id(), employee: employee._id, managerId: manager._id, leaveType: "casual", startDate: new Date("2027-01-04"), totalDays: 2,
    status: "pending_manager", approvalHistory: [], save: async () => {}, populate: async () => leave,
  };
  replace(t, Leave, "findById", () => leave);

  const managerResponse = await call(`/api/leaves/${leave._id}/review`, { user: manager, method: "PUT", body: { status: "approved", managerRemarks: "Coverage confirmed" } });
  assert.equal(managerResponse.status, 200);
  assert.equal(leave.status, "pending_admin");
  assert.equal(balance.casual.pending, 2);

  const adminResponse = await call(`/api/leaves/${leave._id}/review`, { user: admin, method: "PUT", body: { status: "approved", adminRemarks: "Approved" } });
  assert.equal(adminResponse.status, 200);
  assert.equal(leave.status, "approved");
  assert.equal(balance.casual.pending, 0);
  assert.equal(balance.casual.used, 3);
  assert.deepEqual(leave.approvalHistory.map((entry) => entry.role), ["manager", "admin"]);
  replace(t, Leave, "countDocuments", async () => 1);
  replace(t, Leave, "find", () => ({
    populate() { return this; }, sort() { return this; }, skip() { return this; }, limit: async () => [leave],
  }));
  const employeeView = await call("/api/leaves/my", { user: employee });
  assert.equal((await employeeView.json()).data[0].status, "approved");
});

test("manager cannot read or review a leave outside the current assigned team", async (t) => {
  const manager = createUser("manager");
  const otherManager = createUser("manager");
  const employee = createUser("employee", { managerId: otherManager._id });
  installUserLookup(t, new Map([[String(manager._id), manager], [String(employee._id), employee]]));
  const leave = {
    _id: id(), employee: employee._id, managerId: otherManager._id, status: "pending_manager", approvalHistory: [],
    populate: async () => leave, save: async () => {},
  };
  replace(t, Leave, "findById", () => ({ populate() { return this; }, then(resolve, reject) { return Promise.resolve(leave).then(resolve, reject); } }));
  assert.equal(canManagerAccessRequest({ actorId: manager._id, assignedManagerId: employee.managerId, requestManagerId: leave.managerId }), false);
  assert.equal((await call(`/api/leaves/${leave._id}`, { user: manager })).status, 403);
  assert.equal((await call(`/api/leaves/${leave._id}/review`, { user: manager, method: "PUT", body: { status: "approved" } })).status, 403);
});

test("manager rejection records remarks and releases the pending leave balance", async (t) => {
  const manager = createUser("manager");
  const employee = createUser("employee", { managerId: manager._id });
  installUserLookup(t, new Map([[String(manager._id), manager], [String(employee._id), employee]]));
  const balance = { casual: { pending: 2, used: 0 }, save: async () => {} };
  replace(t, LeaveBalance, "findOne", async () => balance);
  const leave = {
    _id: id(), employee: employee._id, managerId: manager._id, status: "pending_manager", leaveType: "casual",
    startDate: new Date("2027-02-01"), totalDays: 2, approvalHistory: [], save: async () => {},
  };
  replace(t, Leave, "findById", () => leave);
  const response = await call(`/api/leaves/${leave._id}/review`, { user: manager, method: "PUT", body: { status: "rejected", managerRemarks: "Insufficient coverage" } });
  assert.equal(response.status, 200);
  assert.equal(leave.status, "rejected");
  assert.equal(leave.managerRemarks, "Insufficient coverage");
  assert.equal(balance.casual.pending, 0);
});

test("employee leave uses the leave year, parses multipart booleans safely, and rejects cross-year dates", async (t) => {
  const manager = createUser("manager");
  const employee = createUser("employee", { managerId: manager._id });
  installUserLookup(t, new Map([[String(employee._id), employee]]));
  let savedLeave;
  let lookedUpYear;
  replace(t, Leave, "findOne", async () => null);
  replace(t, Leave, "create", async (input) => {
    savedLeave = { ...input, _id: id(), populate: async () => savedLeave };
    return savedLeave;
  });
  replace(t, LeaveBalance, "findOne", async (filter) => {
    lookedUpYear = filter.year;
    return { casual: { pending: 0 }, getAvailable: () => 10, save: async () => {} };
  });
  const accepted = await call("/api/leaves", { user: employee, method: "POST", body: { leaveType: "casual", startDate: "2027-01-04", endDate: "2027-01-04", reason: "Appointment", isHalfDay: "false" } });
  assert.equal(accepted.status, 201);
  assert.equal(lookedUpYear, 2027);
  assert.equal(savedLeave.isHalfDay, false);
  assert.equal(savedLeave.totalDays, 1);
  assert.equal(savedLeave.status, "pending_manager");

  const crossYear = await call("/api/leaves", { user: employee, method: "POST", body: { leaveType: "casual", startDate: "2027-12-31", endDate: "2028-01-02", reason: "Travel" } });
  assert.equal(crossYear.status, 400);
});

test("reimbursement receipt upload is saved and only available to authorized users", async (t) => {
  const manager = createUser("manager");
  const employee = createUser("employee", { managerId: manager._id });
  const outsider = createUser("employee");
  const managerOutsider = createUser("manager");
  const admin = createUser("admin");
  installUserLookup(t, new Map([[String(employee._id), employee], [String(outsider._id), outsider], [String(manager._id), manager], [String(managerOutsider._id), managerOutsider], [String(admin._id), admin]]));
  let claim;
  replace(t, Reimbursement, "create", async (input) => {
    claim = { ...input, _id: id(), populate: async () => claim };
    return claim;
  });
  const formData = new FormData();
  formData.append("title", "Taxi");
  formData.append("description", "Airport trip");
  formData.append("amount", "120");
  formData.append("category", "travel");
  formData.append("expenseDate", "2027-01-04");
  formData.append("receipt", new Blob(["test receipt content"], { type: "application/pdf" }), "receipt.pdf");
  const uploadResponse = await call("/api/reimbursements", { user: employee, method: "POST", formData });
  assert.equal(uploadResponse.status, 201);
  const receiptPath = path.join(process.env.UPLOAD_DIR, claim.receipt);
  assert.equal(fs.readFileSync(receiptPath, "utf8"), "test receipt content");
  replace(t, Reimbursement, "findById", async () => claim);

  assert.equal((await call(`/api/reimbursements/${claim._id}/receipt`, { user: employee })).status, 200);
  assert.equal((await call(`/api/reimbursements/${claim._id}/receipt`, { user: outsider })).status, 403);
  assert.equal((await call(`/api/reimbursements/${claim._id}/receipt`, { user: manager })).status, 200);
  assert.equal((await call(`/api/reimbursements/${claim._id}/receipt`, { user: managerOutsider })).status, 403);
  assert.equal((await call(`/api/reimbursements/${claim._id}/receipt`, { user: admin })).status, 200);
  assert.equal((await call(`/uploads/${claim.receipt}`, { user: admin })).status, 404);
});

test("reimbursement manager approval requires Admin final review", async (t) => {
  const manager = createUser("manager");
  const admin = createUser("admin");
  const employee = createUser("employee", { managerId: manager._id });
  installUserLookup(t, new Map([[String(manager._id), manager], [String(admin._id), admin], [String(employee._id), employee]]));
  const claim = {
    _id: id(), employee: employee._id, managerId: manager._id, status: "pending_manager", approvalHistory: [],
    save: async () => {}, populate: async () => claim,
  };
  replace(t, Reimbursement, "findById", async () => claim);
  assert.equal((await call(`/api/reimbursements/${claim._id}/review`, { user: manager, method: "PUT", body: { status: "approved", managerRemarks: "Valid expense" } })).status, 200);
  assert.equal(claim.status, "pending_admin");
  assert.equal((await call(`/api/reimbursements/${claim._id}/review`, { user: admin, method: "PUT", body: { status: "approved", adminRemarks: "Final approval" } })).status, 200);
  assert.equal(claim.status, "approved");
  assert.equal(claim.approvalHistory.length, 2);
  replace(t, Reimbursement, "countDocuments", async () => 1);
  replace(t, Reimbursement, "find", () => ({
    populate() { return this; }, sort() { return this; }, skip() { return this; }, limit: async () => [claim],
  }));
  replace(t, Reimbursement, "aggregate", async () => []);
  const employeeView = await call("/api/reimbursements/my", { user: employee });
  assert.equal((await employeeView.json()).data[0].status, "approved");
});

test("manager can reject a reimbursement with remarks", async (t) => {
  const manager = createUser("manager");
  const employee = createUser("employee", { managerId: manager._id });
  installUserLookup(t, new Map([[String(manager._id), manager], [String(employee._id), employee]]));
  const claim = {
    _id: id(), employee: employee._id, managerId: manager._id, status: "pending_manager", approvalHistory: [],
    save: async () => {}, populate: async () => claim,
  };
  replace(t, Reimbursement, "findById", () => claim);
  const response = await call(`/api/reimbursements/${claim._id}/review`, { user: manager, method: "PUT", body: { status: "rejected", managerRemarks: "Receipt is unreadable" } });
  assert.equal(response.status, 200);
  assert.equal(claim.status, "rejected");
  assert.equal(claim.managerRemarks, "Receipt is unreadable");
});

test("approval and leave-day helpers preserve legacy Admin review and reject invalid transitions", () => {
  assert.deepEqual(getReviewTransition({ status: "pending", role: "admin", decision: "approved" }), { ok: true, status: "approved" });
  assert.deepEqual(getReviewTransition({ status: "pending_manager", role: "manager", decision: "approved" }), { ok: true, status: "pending_admin" });
  assert.equal(getReviewTransition({ status: "pending_admin", role: "manager", decision: "approved" }).ok, false);
  assert.equal(getReviewTransition({ status: "pending", role: "employee", decision: "rejected" }).ok, false);
  assert.equal(parseBoolean("false"), false);
  assert.equal(parseBoolean("true"), true);
  assert.equal(calculateBusinessDays("2027-01-02", "2027-01-04"), 1);
  assert.equal(isValidLeavePeriod("2027-12-31", "2028-01-01"), false);
});

test("upload rejects mismatched extensions and MIME types", async () => {
  const error = await new Promise((resolve) => uploadModule.fileFilter({}, { originalname: "fake.pdf", mimetype: "image/png" }, (err) => resolve(err)));
  assert.ok(error);
  assert.equal(error.statusCode, 400);
});

test("production SPA fallback serves client routes but not API or upload paths", async () => {
  const frontendIndex = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../frontend/dist/index.html");
  if (!fs.existsSync(frontendIndex)) return;

  const clientRoute = await call("/manager/dashboard");
  assert.equal(clientRoute.status, 200);
  assert.match(clientRoute.headers.get("content-type"), /text\/html/);
  assert.match(await clientRoute.text(), /<div id="root">/);
  assert.equal((await call("/api/unknown-route")).status, 404);
  assert.equal((await call("/uploads/private-receipt.pdf")).status, 404);
});

test("CORS allows the deployed Render origin", async () => {
  const response = await call("/api/health", { headers: { Origin: process.env.RENDER_EXTERNAL_URL } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), process.env.RENDER_EXTERNAL_URL);
});
