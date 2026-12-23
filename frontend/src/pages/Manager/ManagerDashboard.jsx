import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getManagerDashboardAPI } from "../../services/api";
import toast from "react-hot-toast";

const count = (rows, status) => rows.find((row) => row._id === status)?.count || 0;

export default function ManagerDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { getManagerDashboardAPI().then((res) => setData(res.data.data)).catch(() => toast.error("Failed to load team dashboard")).finally(() => setLoading(false)); }, []);
  if (loading) return <div className="card">Loading team dashboard…</div>;
  if (!data) return <div className="card">Team information is unavailable.</div>;
  return <div className="space-y-6">
    <div><h1 className="text-2xl font-bold text-gray-800">Manager Dashboard</h1><p className="text-gray-500 mt-1">Requests and activity for your assigned team.</p></div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="card"><p className="text-sm text-gray-500">Active team members</p><p className="text-3xl font-bold mt-2">{data.employees}</p></div>
      <div className="card"><p className="text-sm text-gray-500">Leaves awaiting review</p><p className="text-3xl font-bold mt-2">{count(data.leaveStats, "pending_manager")}</p><Link className="text-primary-600 text-sm" to="/manager/leaves">Review leaves</Link></div>
      <div className="card"><p className="text-sm text-gray-500">Claims awaiting review</p><p className="text-3xl font-bold mt-2">{count(data.reimbursementStats, "pending_manager")}</p><Link className="text-primary-600 text-sm" to="/manager/reimbursements">Review claims</Link></div>
      <div className="card"><p className="text-sm text-gray-500">Forwarded to Admin</p><p className="text-3xl font-bold mt-2">{count(data.leaveStats, "pending_admin") + count(data.reimbursementStats, "pending_admin")}</p></div>
    </div>
    <div className="grid gap-6 lg:grid-cols-2">
      {[["Recent leave requests", data.recentLeaves, "/manager/leaves"], ["Recent reimbursement requests", data.recentReimbursements, "/manager/reimbursements"]].map(([title, rows, href]) => <section className="card" key={title}><div className="flex justify-between items-center mb-4"><h2 className="font-semibold text-gray-800">{title}</h2><Link className="text-sm text-primary-600" to={href}>View all</Link></div>{rows.length ? <ul className="divide-y">{rows.map((row) => <li key={row._id} className="py-3 flex justify-between gap-3"><span>{row.employee?.name || "Employee"} · {row.title || row.leaveType}</span><span className="text-sm text-gray-500">{row.status.replaceAll("_", " ")}</span></li>)}</ul> : <p className="text-sm text-gray-500 py-5">No requests for your team yet.</p>}</section>)}
    </div>
  </div>;
}
