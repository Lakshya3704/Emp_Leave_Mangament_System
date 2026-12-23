import { useEffect, useState } from "react";
import { getManagerEmployeesAPI } from "../../services/api";
import toast from "react-hot-toast";

export default function ManagerTeam() {
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { getManagerEmployeesAPI().then((res) => setEmployees(res.data.data)).catch(() => toast.error("Failed to load team members")).finally(() => setLoading(false)); }, []);
  return <div><h1 className="text-2xl font-bold text-gray-800 mb-1">My Team</h1><p className="text-gray-500 mb-6">Employees assigned to you by an Admin.</p><div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-gray-500 border-b"><th className="p-3">Employee</th><th className="p-3">Employee ID</th><th className="p-3">Department</th><th className="p-3">Designation</th><th className="p-3">Status</th></tr></thead><tbody>{loading ? <tr><td colSpan="5" className="p-8 text-center">Loading…</td></tr> : employees.length ? employees.map((person) => <tr key={person._id} className="border-b"><td className="p-3"><div className="font-medium">{person.name}</div><div className="text-gray-500">{person.email}</div></td><td className="p-3">{person.employeeId}</td><td className="p-3">{person.department}</td><td className="p-3">{person.designation || "—"}</td><td className="p-3">{person.isActive ? "Active" : "Inactive"}</td></tr>) : <tr><td colSpan="5" className="p-8 text-center text-gray-500">No employees have been assigned to you yet.</td></tr>}</tbody></table></div></div>;
}
