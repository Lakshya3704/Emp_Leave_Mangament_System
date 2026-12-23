import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, "..", "uploads"));
fs.mkdirSync(uploadDirectory, { recursive: true });

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDirectory);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, `receipt-${uniqueSuffix}${path.extname(file.originalname)}`);
  },
});

export const fileFilter = (req, file, cb) => {
  const allowedTypes = new Map([
    [".jpeg", ["image/jpeg"]], [".jpg", ["image/jpeg"]],
    [".png", ["image/png"]], [".pdf", ["application/pdf"]],
  ]);
  const extension = path.extname(file.originalname).toLowerCase();
  const mimeTypes = allowedTypes.get(extension) || [];
  const extname = mimeTypes.length > 0;
  const mimetype = mimeTypes.includes(file.mimetype);

  if (extname && mimetype) {
    return cb(null, true);
  }
  const error = new Error("Only JPEG, PNG, and PDF files are allowed");
  error.statusCode = 400;
  cb(error);
};

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter,
});

export default upload;
