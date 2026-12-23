import { useAuth } from "../../context/AuthContext";

export default function ManagerProfile() {
  const { user } = useAuth();
  return <div className="max-w-2xl"><h1 className="text-2xl font-bold text-gray-800 mb-6">My Profile</h1><div className="card space-y-4">{[["Name", user?.name], ["Email", user?.email], ["Employee ID", user?.employeeId], ["Department", user?.department], ["Designation", user?.designation || "—"], ["Role", "Manager"]].map(([label, value]) => <div key={label} className="flex justify-between border-b pb-3"><span className="text-gray-500">{label}</span><span className="font-medium">{value}</span></div>)}</div></div>;
}
