// controllers/authSignup.js
import db from "../db.js";
import { hashPassword } from "../utils/passwordUtils.js";
import { 
  sendWelcomeEmail, 
  sendReviewEmail, 
  sendFacultyWelcomeEmail, 
  sendFacultyReviewEmail 
} from "../utils/emailService.js";

export const unifiedSignup = async (req, res) => {
  const {
    role,
    username,
    password,
    firstName,
    lastName,
    email,
    studentId,
    studentEmail,
    encoderId,
    program,
    profile_pic
  } = req.body;

  try {
    // Check if username already exists
    const [existing] = await db.query("SELECT * FROM users WHERE username = ?", [username]);
    if (existing.length > 0) {
      return res.status(400).json({ error: "Username already exists" });
    }

    // For students: Check if student ID exists in student_registry
    // For faculty: Check if email domain is dorsu.edu.ph
    let status = "approved"; // Default for encoder
    let studentRegistryId = null;

    if (role === "student") {
      if (!studentId) {
        return res.status(400).json({ error: "Student ID is required" });
      }

      const studentIdPattern = /^\d{4}-\d{4}$/;
      if (!studentIdPattern.test(studentId)) {
        return res.status(400).json({ error: "Student ID must be in format 0000-0000 (e.g., 2022-2020)" });
      }

      // Check if student ID exists in student_registry
      const [registryCheck] = await db.query(
        "SELECT id FROM student_registry WHERE studentId = ?",
        [studentId]
      );

      if (registryCheck.length > 0) {
        // Student ID exists in registry - auto approve
        status = "approved";
        studentRegistryId = registryCheck[0].id;
      } else {
        // Student ID not in registry - pending approval
        status = "pending";
      }
    } else if (role === "faculty") {
      if (!email) {
        return res.status(400).json({ error: "Email is required for faculty" });
      }

      // Check if email domain is dorsu.edu.ph
      const emailDomain = email.toLowerCase().split("@")[1];
      if (emailDomain === "dorsu.edu.ph") {
        // Faculty with dorsu.edu.ph email - auto approve
        status = "approved";
      } else {
        // Faculty with other email domain - pending approval
        status = "pending";
      }
    }

    // Hash password before storing
    const hashedPassword = await hashPassword(password);

    // Insert user with all fields including status and student_registry_id
    const query = `
      INSERT INTO users 
      (firstName, lastName, username, plaintext_password, hash_password, role, email, studentId, studentEmail, encoderId, program, profile_pic, status, student_registry_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const [result] = await db.query(query, [
      firstName,
      lastName,
      username,
      password, // store plain text
      hashedPassword, // store hashed
      role,
      email || null,
      studentId || null,
      studentEmail || null,
      encoderId || null,
      program || null,
      profile_pic || null,
      status,
      studentRegistryId
    ]);

    // Send emails for students based on status
    if (role === "student") {
      // For students, prioritize studentEmail (the email they input) over the general email field
      const studentEmailAddress = studentEmail || email;
      
      if (!studentEmailAddress) {
        console.warn("⚠️ No email address provided for student signup. Email notification skipped.");
      } else if (status === "approved") {
        // Send welcome email to approved student
        try {
          await sendWelcomeEmail(studentEmailAddress, firstName, lastName, studentId, username);
          console.log(`✅ Welcome email sent to student: ${studentEmailAddress}`);
        } catch (emailErr) {
          console.error("❌ Failed to send welcome email (non-blocking):", emailErr);
          // Don't fail signup if email fails
        }
      } else if (status === "pending") {
        // Send review email to pending student
        try {
          await sendReviewEmail(studentEmailAddress, firstName, lastName, studentId);
          console.log(`✅ Review email sent to student: ${studentEmailAddress}`);
        } catch (emailErr) {
          console.error("❌ Failed to send review email (non-blocking):", emailErr);
          // Don't fail signup if email fails
        }
      }
    }

    // Send emails for faculty based on status
    if (role === "faculty") {
      if (!email) {
        console.warn("⚠️ No email address provided for faculty signup. Email notification skipped.");
      } else if (status === "approved") {
        // Send welcome email to approved faculty (with dorsu.edu.ph domain)
        try {
          await sendFacultyWelcomeEmail(email, firstName, lastName, username);
          console.log(`✅ Welcome email sent to faculty: ${email}`);
        } catch (emailErr) {
          console.error("❌ Failed to send welcome email (non-blocking):", emailErr);
          // Don't fail signup if email fails
        }
      } else if (status === "pending") {
        // Send review email to pending faculty (non-dorsu.edu.ph domain)
        try {
          await sendFacultyReviewEmail(email, firstName, lastName);
          console.log(`✅ Review email sent to faculty: ${email}`);
        } catch (emailErr) {
          console.error("❌ Failed to send review email (non-blocking):", emailErr);
          // Don't fail signup if email fails
        }
      }
    }

    // Customize message based on role and status
    let successMessage = `${role} registered successfully`;
    if (role === "student") {
      if (status === "approved") {
        successMessage = "Welcome! Your account has been automatically approved. You can now log in to your account.";
      } else {
        successMessage = "Thank you for signing up! Your account is pending admin review. Please check your email for further details.";
      }
    } else if (role === "faculty") {
      if (status === "approved") {
        successMessage = "Welcome! Your account has been successfully created. You can now log in to your account.";
      } else {
        successMessage = "Thank you for signing up! Your account registration is currently under review by our administrators. Please check your email for further details. We will notify you once your account status has been updated.";
      }
    }

    res.status(201).json({
      message: successMessage,
      userId: result.insertId,
      username,
      status: status
    });
  } catch (err) {
    console.error("Signup error:", err);
    
    // Handle unique constraint violations
    if (err.code === 'ER_DUP_ENTRY') {
      if (err.message.includes('username')) {
        return res.status(400).json({ error: "Username already exists" });
      } else if (err.message.includes('email')) {
        return res.status(400).json({ error: "Email already exists" });
      } else if (err.message.includes('studentId')) {
        return res.status(400).json({ error: "Student ID already exists" });
      } else if (err.message.includes('studentEmail')) {
        return res.status(400).json({ error: "Student email already exists" });
      }
    }
    
    res.status(500).json({ error: err.message });
  }
};
