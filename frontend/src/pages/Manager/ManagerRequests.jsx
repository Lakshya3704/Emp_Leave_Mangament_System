import { useCallback, useEffect, useState } from "react";
import {
  getAllLeavesAPI,
  getAllReimbursementsAPI,
  reviewLeaveAPI,
  reviewReimbursementAPI,
} from "../../services/api";
import ReceiptDownloadButton from "../../components/Common/ReceiptDownloadButton";
import toast from "react-hot-toast";

export default function ManagerRequests({ type }) {
  const isLeave = type === "leave";
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });

  const fetchRows = useCallback(async () => {
    setLoading(true);
    try {
      const api = isLeave ? getAllLeavesAPI : getAllReimbursementsAPI;
      const response = await api({ status, page: pagination.page, limit: 25 });
      setRows(response.data.data);
      setPagination(response.data.pagination);
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not load team requests");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [isLeave, status, pagination.page]);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const review = async (row, decision) => {
    const remarks = window.prompt(`${decision === "approved" ? "Approval" : "Rejection"} remarks (optional):`, "");
    if (remarks === null) return;
    try {
      const api = isLeave ? reviewLeaveAPI : reviewReimbursementAPI;
      await api(row._id, { status: decision, managerRemarks: remarks });
      toast.success(decision === "approved" ? "Forwarded to Admin for final review" : "Request rejected");
      await fetchRows();
    } catch (error) {
      toast.error(error.response?.data?.message || "Review failed");
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Team {isLeave ? "Leave Requests" : "Reimbursements"}</h1>
          <p className="text-gray-500 mt-1">Only requests from employees assigned to you are shown.</p>
        </div>
        <select aria-label="Filter by status" className="input-field sm:max-w-xs" value={status} onChange={(event) => { setStatus(event.target.value); setPagination((current) => ({ ...current, page: 1 })); }}>
          <option value="">All statuses</option>
          <option value="pending_manager">Awaiting my review</option>
          <option value="pending_admin">Pending Admin</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-gray-500 border-b"><th className="p-3">Employee</th><th className="p-3">Request</th><th className="p-3">Details</th><th className="p-3">Status</th><th className="p-3">Remarks / receipt</th><th className="p-3 text-right">Actions</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan="6" className="p-8 text-center">Loading…</td></tr> : rows.length ? rows.map((row) => (
              <tr key={row._id} className="border-b align-top">
                <td className="p-3">{row.employee?.name || "Employee"}<div className="text-xs text-gray-500">{row.employee?.employeeId}</div></td>
                <td className="p-3">{isLeave ? row.leaveType : row.title}</td>
                <td className="p-3">{isLeave ? `${new Date(row.startDate).toLocaleDateString()} – ${new Date(row.endDate).toLocaleDateString()}` : `₹${Number(row.amount).toLocaleString()}`}</td>
                <td className="p-3 capitalize">{row.status.replaceAll("_", " ")}</td>
                <td className="p-3 max-w-56">
                  {row.managerRemarks && <p><span className="text-gray-500">Manager:</span> {row.managerRemarks}</p>}
                  {row.adminRemarks && <p><span className="text-gray-500">Admin:</span> {row.adminRemarks}</p>}
                  {!row.managerRemarks && !row.adminRemarks && <span>—</span>}
                  {!isLeave && row.receipt && <div className="mt-2"><ReceiptDownloadButton reimbursementId={row._id} /></div>}
                </td>
                <td className="p-3"><div className="flex gap-2 justify-end">{row.status === "pending_manager" && <><button onClick={() => review(row, "approved")} className="btn-success text-xs">Approve</button><button onClick={() => review(row, "rejected")} className="btn-danger text-xs">Reject</button></>}</div></td>
              </tr>
            )) : <tr><td colSpan="6" className="p-8 text-center text-gray-500">No matching requests.</td></tr>}
          </tbody>
        </table>
      </div>
      {pagination.pages > 1 && <div className="flex items-center justify-between mt-4"><p className="text-sm text-gray-500">Page {pagination.page} of {pagination.pages} · {pagination.total} requests</p><div className="flex gap-2"><button className="btn-secondary text-sm disabled:opacity-50" disabled={pagination.page <= 1} onClick={() => setPagination((current) => ({ ...current, page: current.page - 1 }))}>Previous</button><button className="btn-secondary text-sm disabled:opacity-50" disabled={pagination.page >= pagination.pages} onClick={() => setPagination((current) => ({ ...current, page: current.page + 1 }))}>Next</button></div></div>}
    </div>
  );
}
