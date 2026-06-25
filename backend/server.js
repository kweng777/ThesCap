import express from "express";
import cors from "cors";
import db from "./db.js"; 

import usersRoutes from "./routes/users.js";
import notificationsRoutes from "./routes/notifications.js";
import notificationStatusRoutes from "./routes/notificationStatus.js";
import projectRoutes from "./routes/projectRoutes.js";
import authRoutes from "./routes/authRoutes.js"; 
import accountLogsRoutes from "./routes/accountLogs.js";
import { verifyToken, requireRole } from "./middleware/authMiddleware.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";
import analyticsRoutes from "./routes/analyticsRoutes.js";
import searchLogRoutes from "./routes/searchLogRoutes.js";
import programRoutes from "./routes/programRoutes.js";
import feedbackRoutes from "./routes/feedbackRoutes.js";
import researchTypeRoutes from "./routes/researchTypeRoutes.js";
import studentRegistryRoutes from "./routes/studentRegistryRoutes.js";
import path from "path";
import { fileURLToPath } from "url";


import { Server } from "socket.io";
import http from "http";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app); 
const io = new Server(server, {
  cors: { origin: "*" },
});

io.on("connection", (socket) => {
  const { userId, role } = socket.handshake.query;

  if (userId && role) {
    const room = `${role}_${userId}`;
    socket.join(room);
    console.log(`✅ ${role} joined room: ${room}`);
  }

  socket.join("system_broadcast");
  socket.on("disconnect", () => {
    console.log("❌ User disconnected: ", socket.id);
  });
});

app.set("io", io);

// API Routes
app.use("/api/users", usersRoutes);
app.use("/api/notifications", notificationsRoutes);
app.use("/api/status", notificationStatusRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/account-logs", accountLogsRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/search-logs", searchLogRoutes);
app.use("/api/programs", programRoutes);
app.use("/api/feedback", feedbackRoutes);
app.use("/api/research-types", researchTypeRoutes);
app.use("/api/student-registry", studentRegistryRoutes);




app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.use("/api/auth", authRoutes);


app.get("/api/admin/dashboard", verifyToken, requireRole("admin"), (req, res) => {
  res.json({ message: "Welcome to the Admin Dashboard!" });
});

app.get("/api/encoder/dashboard", verifyToken, requireRole("encoder"), (req, res) => {
  res.json({ message: "Welcome to the Encoder Dashboard!" });
});

app.get("/api/test-db", async (req, res) => {
  try {
    const [rows] = await db.query("SELECT 1 + 1 AS result");
    res.json({ success: true, result: rows[0].result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: "Database connection failed" });
  }
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, "0.0.0.0", () => console.log(`Backend running on port ${PORT}`));



