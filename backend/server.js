import "dotenv/config";
import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import connectDB from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import employeeRoutes from "./routes/employeeRoutes.js";
import reimbursementRoutes from "./routes/reimbursementRoutes.js";
import leaveRoutes from "./routes/leaveRoutes.js";
import leaveBalanceRoutes from "./routes/leaveBalanceRoutes.js";
import managerRoutes from "./routes/managerRoutes.js";

export const createApp = () => {
  const app = express();
  const allowedOrigins = new Set([
    ...(process.env.CLIENT_ORIGIN || "http://localhost:5173")
      .split(",").map((origin) => origin.trim()).filter(Boolean),
    process.env.RENDER_EXTERNAL_URL,
  ].filter(Boolean));

  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      const error = new Error("Origin is not allowed by CORS");
      error.statusCode = 403;
      return callback(error);
    },
    credentials: true,
  }));
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  app.use("/api/auth", authRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/employee", employeeRoutes);
  app.use("/api/reimbursements", reimbursementRoutes);
  app.use("/api/leaves", leaveRoutes);
  app.use("/api/leave-balances", leaveBalanceRoutes);
  app.use("/api/manager", managerRoutes);

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", database: mongoose.connection.readyState === 1 ? "connected" : "disconnected" });
  });

  const frontendDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../frontend/dist");
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get(/^\/(?!(?:api|uploads)(?:\/|$)).*/, (_req, res, next) => {
      res.sendFile(path.join(frontendDist, "index.html"), (error) => error && next(error));
    });
  }

  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.statusCode || (err.type === "entity.too.large" || err.code === "LIMIT_FILE_SIZE" ? 413 : err.name === "MulterError" || err.type === "entity.parse.failed" ? 400 : err.name === "ValidationError" || err.name === "CastError" ? 400 : err.code === 11000 ? 409 : err.status === 400 || err.status === 413 ? err.status : 500);
    const message = status >= 500 && process.env.NODE_ENV === "production" ? "Internal server error" : err.message || "Internal server error";
    if (status >= 500) console.error("Request failed:", err.message);
    res.status(status).json({ success: false, message });
  });

  return app;
};

export const startServer = async () => {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is required");
  await connectDB();
  const port = Number(process.env.PORT) || 5000;
  const app = createApp();
  return app.listen(port, () => console.log(`Server listening on port ${port}`));
};

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  startServer().catch((error) => {
    console.error(`Server startup failed: ${error.message}`);
    process.exitCode = 1;
  });
}
