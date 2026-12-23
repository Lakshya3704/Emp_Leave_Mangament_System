export const getDashboardPath = (role) => {
  if (role === "admin") return "/admin/dashboard";
  if (role === "manager") return "/manager/dashboard";
  if (role === "employee") return "/employee/dashboard";
  return "/login";
};
