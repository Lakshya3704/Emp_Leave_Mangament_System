const matchesId = (left, right) => Boolean(left && right && String(left) === String(right));

export const canManagerAccessRequest = ({ actorId, assignedManagerId, requestManagerId }) =>
  matchesId(actorId, assignedManagerId) && matchesId(actorId, requestManagerId);

export const getReviewTransition = ({ status, role, decision, allowUnderReview = false }) => {
  if (!["approved", "rejected", ...(allowUnderReview ? ["under_review"] : [])].includes(decision)) {
    return { ok: false, message: "Invalid review decision" };
  }
  if (role === "manager") {
    if (decision === "under_review") return { ok: false, message: "Managers can only approve or reject requests" };
    if (status !== "pending_manager") return { ok: false, message: "Request is not awaiting manager review" };
    return { ok: true, status: decision === "approved" ? "pending_admin" : "rejected" };
  }
  if (role === "admin") {
    const allowedStatuses = allowUnderReview ? ["pending", "pending_admin", "under_review"] : ["pending", "pending_admin"];
    if (!allowedStatuses.includes(status)) return { ok: false, message: "Request is not awaiting Admin review" };
    return { ok: true, status: decision };
  }
  return { ok: false, message: "Role cannot review requests" };
};

export const leaveBalanceReviewDelta = (decision, days) => ({
  pending: -days,
  used: decision === "approved" ? days : 0,
});
