// routes/users.js
import express from "express";
import db from "../db.js";
import {
  getAllUsers,
  getUserProfile,
  addUser,
  updateUserProfile,
  changePassword
} from "../controllers/userController.js";
import { upload } from "../controllers/userController.js";
import { deleteUser } from "../controllers/userController.js";

const router = express.Router();

// Existing routes
router.get("/", getAllUsers); // For admin manage users (returns hash_password)
router.get("/:id/profile", getUserProfile); // For my profile pages (returns plaintext_password)
router.post("/", addUser);
router.put("/:id", updateUserProfile);
router.put("/:id/password", changePassword);
router.delete("/:id", deleteUser);

/** ✅ Log out route */
router.post("/logout", async (req, res) => {
  const { userId } = req.body;

  try {
    // Find user details
    const [rows] = await db.query(
      `SELECT firstName, lastName, role FROM users WHERE userId = ?`,
      [userId]
    );
    if (rows.length === 0)
      return res.status(404).json({ message: "User not found" });

    const user = rows[0];

    // Record logout in account_logs
    await db.query(
      `INSERT INTO account_logs (user_id, action, details)
       VALUES (?, ?, ?)`,
       [userId, "logout", "logged out"]
    );

    res.json({ message: "Logout recorded successfully." });
  } catch (err) {
    console.error("Error logging out:", err);
    res.status(500).json({ error: err.message });
  }
});

router.post("/upload-profile/:id", upload.single("profile_pic"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    // Save the uploaded file path to the database
    const profilePicPath = `/uploads/profile-pics/${req.file.filename}`;
    await db.query("UPDATE users SET profile_pic=? WHERE userId=?", [profilePicPath, req.params.id]);

    res.json({ message: "Profile uploaded successfully", profile_pic: profilePicPath });
  } catch (err) {
    console.error("Error uploading profile picture:", err);
    res.status(500).json({ error: err.message });
  }
});

router.delete("/:id/profile-photo", async (req, res) => {
  try {
    const { id } = req.params;

    // 1️⃣ Get current profile pic path from DB
    const [rows] = await db.query("SELECT profile_pic FROM users WHERE userId=?", [id]);
    if (rows.length === 0) return res.status(404).json({ error: "User not found" });

    const profilePicPath = rows[0].profile_pic;
    if (!profilePicPath) return res.status(400).json({ error: "No profile photo to delete" });

    // 2️⃣ Delete file from server
    const fullPath = path.join(process.cwd(), profilePicPath);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }

    // 3️⃣ Remove from DB
    await db.query("UPDATE users SET profile_pic=NULL WHERE userId=?", [id]);

    // 4️⃣ Respond
    res.json({ message: "Profile photo deleted successfully" });
  } catch (err) {
    console.error("Error deleting profile photo:", err);
    res.status(500).json({ error: err.message });
  }
});


export default router;
