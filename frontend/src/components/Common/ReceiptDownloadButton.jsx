import { downloadReimbursementReceiptAPI } from "../../services/api";
import toast from "react-hot-toast";

export default function ReceiptDownloadButton({ reimbursementId, className = "text-primary-600 hover:underline text-sm" }) {
  const download = async () => {
    try {
      const response = await downloadReimbursementReceiptAPI(reimbursementId);
      const objectUrl = URL.createObjectURL(response.data);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      const disposition = response.headers["content-disposition"] || "";
      const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1];
      anchor.download = filename || `reimbursement-${reimbursementId}-receipt`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (error) {
      toast.error(error.response?.data?.message || "Could not download receipt");
    }
  };
  return <button type="button" onClick={download} className={className}>Download receipt</button>;
}
