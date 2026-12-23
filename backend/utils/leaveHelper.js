// Calculate business days between two dates (excluding weekends)
export const calculateBusinessDays = (startDate, endDate) => {
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;
  start.setUTCHours(0, 0, 0, 0);
  end.setUTCHours(0, 0, 0, 0);
  let count = 0;
  const current = new Date(start);

  while (current <= end) {
    const dayOfWeek = current.getUTCDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      count++;
    }
    current.setUTCDate(current.getUTCDate() + 1);
  }

  return count;
};

// Calculate total leave days based on dayType
export const calculateLeaveDays = (startDate, endDate, dayType) => {
  if ([true, "true", "first_half", "second_half"].includes(dayType)) return 0.5;
  const businessDays = calculateBusinessDays(startDate, endDate);
  return businessDays;
};

export const parseBoolean = (value) => value === true || value === "true" || value === 1 || value === "1";

export const isValidLeavePeriod = (startDate, endDate) => {
  const start = new Date(startDate);
  const end = new Date(endDate);
  return !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end >= start && start.getUTCFullYear() === end.getUTCFullYear();
};

// Check for overlapping leaves
export const checkOverlap = (existingLeaves, startDate, endDate) => {
  const start = new Date(startDate);
  const end = new Date(endDate);

  return existingLeaves.some((leave) => {
    const leaveStart = new Date(leave.startDate);
    const leaveEnd = new Date(leave.endDate);
    return start <= leaveEnd && end >= leaveStart;
  });
};

// Get leave type display name
export const getLeaveTypeLabel = (type) => {
  const labels = {
    casual: "Casual Leave",
    sick: "Sick Leave",
    annual: "Annual Leave",
    maternity: "Maternity Leave",
    paternity: "Paternity Leave",
    unpaid: "Unpaid Leave",
    compensatory: "Compensatory Off",
    bereavement: "Bereavement Leave",
    marriage: "Marriage Leave",
    study: "Study Leave",
  };
  return labels[type] || type;
};
