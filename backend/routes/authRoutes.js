// backend/routes/authRoutes.js
import express from "express";
import { unifiedSignup } from "../controllers/authSignup.js";
import { unifiedLogin } from "../controllers/authLogin.js";
import { forgotPassword, resetPassword } from "../controllers/authForgotPassword.js";
import {
    getAllUsers,
    addUser,
    updateUserProfile,
    changePassword,
    deleteUser
} from "../controllers/userController.js";
import { verifyToken } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/signup", unifiedSignup);
router.post("/login", unifiedLogin);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);
router.get("/", getAllUsers);
router.post("/", addUser);
router.put("/:id", verifyToken, updateUserProfile);
router.put("/:id/password", changePassword);


router.delete("/:id", deleteUser);

export default router;
