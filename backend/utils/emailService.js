// utils/emailService.js
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load environment variables from .env file in backend directory
dotenv.config({ path: resolve(__dirname, '../.env') });

// Create SMTP transporter
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: process.env.SMTP_PORT,
  secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

// Verify SMTP configuration
if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
  transporter.verify((error, success) => {
    if (error) {
      console.warn('⚠️ WARNING: SMTP configuration error:', error);
      console.warn('Email sending may fail.');
    } else {
      console.log('✅ SMTP server is ready to send emails');
    }
  });
} else {
  console.warn('⚠️ WARNING: SMTP configuration not found in environment variables.');
  console.warn('Please add SMTP_HOST, SMTP_USER, and SMTP_PASS to your .env file.');
  console.warn('Email sending will fail until SMTP is configured.');
}

/**
 * Send welcome email to student when account is auto-approved
 */
export const sendWelcomeEmail = async (to, firstName, lastName, studentId, username) => {
  // Check if SMTP is configured
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.error('❌ SMTP not configured. Cannot send email.');
    console.error('Please check your .env file in the backend directory.');
    return { success: false, error: 'Email service not configured' };
  }

  try {
    const fromName = process.env.MAIL_FROM_NAME || 'ThesCap';
    const fromAddress = process.env.MAIL_FROM_ADDRESS || 'info@rypaci.com';
    const msg = {
      from: `"${fromName}" <${fromAddress}>`,
      to: to,
      subject: 'Welcome to ThesCap!',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #1e3a8a;">Welcome to ThesCap!</h2>
          <p>Dear ${firstName} ${lastName},</p>
          <p>Welcome! Thank you for signing up with ThesCap.</p>
          <p>You can now log in to your account.</p>
          <div style="background-color: #f1f5f9; padding: 15px; border-radius: 8px; margin: 20px 0;">
            <p><strong>Student ID:</strong> ${studentId}</p>
            <p><strong>Username:</strong> ${username}</p>
          </div>
          <p>You can now access the platform and explore research opportunities.</p>
          <p>Best regards,<br>ThesCap Team</p>
        </div>
      `
    };

    await transporter.sendMail(msg);
    console.log(`✅ Welcome email sent successfully to: ${to}`);
    return { success: true };
  } catch (error) {
    console.error('❌ Error sending welcome email:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Send review email to student when account is pending admin approval
 */
export const sendReviewEmail = async (to, firstName, lastName, studentId) => {
  // Check if SMTP is configured
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.error('❌ SMTP not configured. Cannot send email.');
    console.error('Please check your .env file in the backend directory.');
    return { success: false, error: 'Email service not configured' };
  }

  try {
    const msg = {
      from: process.env.MAIL_FROM_ADDRESS || 'info@rypaci.com',
      to: to,
      subject: 'Account Registration - Under Review',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #1e3a8a;">Account Registration Under Review</h2>
          <p>Dear ${firstName} ${lastName},</p>
          <p>Thank you for signing up with ThesCap.</p>
          <p>Your account registration is currently under review by our administrators. We will review your request and notify you once your account status has been updated.</p>
          <div style="background-color: #f1f5f9; padding: 15px; border-radius: 8px; margin: 20px 0;">
            <p><strong>Student ID:</strong> ${studentId}</p>
          </div>
          <p>Please wait for further notification. We appreciate your patience.</p>
          <p>Best regards,<br>ThesCap Team</p>
        </div>
      `
    };

    await transporter.sendMail(msg);
    console.log(`✅ Review email sent successfully to: ${to}`);
    return { success: true };
  } catch (error) {
    console.error('❌ Error sending review email:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Send welcome email to faculty when account is auto-approved (dorsu.edu.ph domain)
 */
export const sendFacultyWelcomeEmail = async (to, firstName, lastName, username) => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.error('❌ SMTP not configured. Cannot send email.');
    return { success: false, error: 'Email service not configured' };
  }

  try {
    const fromName = process.env.MAIL_FROM_NAME || 'ThesCap';
    const fromAddress = process.env.MAIL_FROM_ADDRESS || 'info@rypaci.com';
    const msg = {
      from: `"${fromName}" <${fromAddress}>`,
      to: to,
      subject: 'Welcome to ThesCap!',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #1e3a8a;">Welcome to ThesCap!</h2>
          <p>Dear ${firstName} ${lastName},</p>
          <p>Welcome! Your account has been successfully created.</p>
          <p>You can now log in to your account.</p>
          <div style="background-color: #f1f5f9; padding: 15px; border-radius: 8px; margin: 20px 0;">
            <p><strong>Username:</strong> ${username}</p>
          </div>
          <p>You can now access the platform and explore research opportunities.</p>
          <p>Best regards,<br>ThesCap Team</p>
        </div>
      `
    };

    await transporter.sendMail(msg);
    console.log(`✅ Faculty welcome email sent successfully to: ${to}`);
    return { success: true };
  } catch (error) {
    console.error('❌ Error sending faculty welcome email:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Send review email to faculty when account is pending admin approval (non-dorsu.edu.ph domain)
 */
export const sendFacultyReviewEmail = async (to, firstName, lastName) => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.error('❌ SMTP not configured. Cannot send email.');
    return { success: false, error: 'Email service not configured' };
  }

  try {
    const msg = {
      from: process.env.MAIL_FROM_ADDRESS || 'info@rypaci.com',
      to: to,
      subject: 'Account Registration - Under Review',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #1e3a8a;">Account Registration Under Review</h2>
          <p>Dear ${firstName} ${lastName},</p>
          <p>Thank you for signing up with ThesCap.</p>
          <p>Your account registration is currently under review by our administrators. We will review your request and notify you once your account status has been updated.</p>
          <p>Please wait for further notification. We appreciate your patience.</p>
          <p>Best regards,<br>ThesCap Team</p>
        </div>
      `
    };

    await transporter.sendMail(msg);
    console.log(`✅ Faculty review email sent successfully to: ${to}`);
    return { success: true };
  } catch (error) {
    console.error('❌ Error sending faculty review email:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Send approval email to student when admin approves their account
 */
export const sendStudentApprovalEmail = async (to, firstName, lastName, studentId, username) => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.error('❌ SMTP not configured. Cannot send email.');
    return { success: false, error: 'Email service not configured' };
  }

  try {
    const msg = {
      from: process.env.MAIL_FROM_ADDRESS || 'info@rypaci.com',
      to: to,
      subject: 'Your Account Has Been Approved - ThesCap',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #1e3a8a;">Account Approved!</h2>
          <p>Dear ${firstName} ${lastName},</p>
          <p>Great news! Your account has been approved by our administrator.</p>
          <p>You can now log in to your account and start using ThesCap.</p>
          <div style="background-color: #f1f5f9; padding: 15px; border-radius: 8px; margin: 20px 0;">
            <p><strong>Student ID:</strong> ${studentId}</p>
            <p><strong>Username:</strong> ${username}</p>
          </div>
          <p>Welcome to ThesCap! We're excited to have you on board.</p>
          <p>Best regards,<br>ThesCap Team</p>
        </div>
      `
    };

    await transporter.sendMail(msg);
    console.log(`✅ Student approval email sent successfully to: ${to}`);
    return { success: true };
  } catch (error) {
    console.error('❌ Error sending student approval email:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Send approval email to faculty when admin approves their account
 */
export const sendFacultyApprovalEmail = async (to, firstName, lastName, username) => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.error('❌ SMTP not configured. Cannot send email.');
    return { success: false, error: 'Email service not configured' };
  }

  try {
    const msg = {
      from: process.env.MAIL_FROM_ADDRESS || 'info@rypaci.com',
      to: to,
      subject: 'Your Account Has Been Approved - ThesCap',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #1e3a8a;">Account Approved!</h2>
          <p>Dear ${firstName} ${lastName},</p>
          <p>Great news! Your account has been approved by our administrator.</p>
          <p>You can now log in to your account and start using ThesCap.</p>
          <div style="background-color: #f1f5f9; padding: 15px; border-radius: 8px; margin: 20px 0;">
            <p><strong>Username:</strong> ${username}</p>
          </div>
          <p>Welcome to ThesCap! We're excited to have you on board.</p>
          <p>Best regards,<br>ThesCap Team</p>
        </div>
      `
    };

    await transporter.sendMail(msg);
    console.log(`✅ Faculty approval email sent successfully to: ${to}`);
    return { success: true };
  } catch (error) {
    console.error('❌ Error sending faculty approval email:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Send decline email to student when admin declines their account
 */
export const sendStudentDeclineEmail = async (to, firstName, lastName, studentId) => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.error('❌ SMTP not configured. Cannot send email.');
    return { success: false, error: 'Email service not configured' };
  }

  try {
    const msg = {
      from: process.env.MAIL_FROM_ADDRESS || 'info@rypaci.com',
      to: to,
      subject: 'Account Registration - ThesCap',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #1e3a8a;">Account Registration Update</h2>
          <p>Dear ${firstName} ${lastName},</p>
          <p>We hope this message finds you well.</p>
          <p>Upon reviewing your request to create an account with ThesCap, we regret to inform you that your account registration has been declined by our administrator.</p>
          <div style="background-color: #f1f5f9; padding: 15px; border-radius: 8px; margin: 20px 0;">
            <p><strong>Student ID:</strong> ${studentId}</p>
          </div>
          <p>If you believe this is an error or if you have any questions regarding this decision, please contact our administrator for further assistance.</p>
          <p>We appreciate your interest in ThesCap and thank you for your understanding.</p>
          <p>Best regards,<br>ThesCap Team</p>
        </div>
      `
    };

    await transporter.sendMail(msg);
    console.log(`✅ Student decline email sent successfully to: ${to}`);
    return { success: true };
  } catch (error) {
    console.error('❌ Error sending student decline email:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Send decline email to faculty when admin declines their account
 */
export const sendFacultyDeclineEmail = async (to, firstName, lastName) => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.error('❌ SMTP not configured. Cannot send email.');
    return { success: false, error: 'Email service not configured' };
  }

  try {
    const msg = {
      from: process.env.MAIL_FROM_ADDRESS || 'info@rypaci.com',
      to: to,
      subject: 'Account Registration - ThesCap',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #1e3a8a;">Account Registration Update</h2>
          <p>Dear ${firstName} ${lastName},</p>
          <p>We hope this message finds you well.</p>
          <p>Upon reviewing your request to create an account with ThesCap, we regret to inform you that your account registration has been declined by our administrator.</p>
          <p>If you believe this is an error or if you have any questions regarding this decision, please contact our administrator for further assistance.</p>
          <p>We appreciate your interest in ThesCap and thank you for your understanding.</p>
          <p>Best regards,<br>ThesCap Team</p>
        </div>
      `
    };

    await transporter.sendMail(msg);
    console.log(`✅ Faculty decline email sent successfully to: ${to}`);
    return { success: true };
  } catch (error) {
    console.error('❌ Error sending faculty decline email:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Send password reset email
 */
export const sendPasswordResetEmail = async (to, firstName, lastName, resetToken) => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.error('❌ SMTP not configured. Cannot send email.');
    return { success: false, error: 'Email service not configured' };
  }

  try {
    // Create reset link - adjust the URL based on your frontend URL
    const frontendUrl = process.env.FRONTEND_URL || 'http://192.168.254.125:5173';
    const resetLink = `${frontendUrl}/reset-password?token=${resetToken}`;

    console.log(`📧 Attempting to send password reset email to: ${to}`);
    console.log(`🔗 Reset link: ${resetLink}`);

    const msg = {
      from: process.env.MAIL_FROM_ADDRESS || 'info@rypaci.com',
      to: to,
      subject: 'Password Reset Request - ThesCap',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #1e3a8a;">Password Reset Request</h2>
          <p>Dear ${firstName} ${lastName},</p>
          <p>We received a request to reset your password for your ThesCap account.</p>
          <p>Click the button below to reset your password:</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${resetLink}" 
               style="background-color: #ff4b2b; color: white; padding: 14px 40px; 
                      text-decoration: none; border-radius: 25px; font-weight: bold; 
                      display: inline-block;">
              Reset Password
            </a>
          </div>
          <p>Or copy and paste this link into your browser:</p>
          <div style="background-color: #f1f5f9; padding: 15px; border-radius: 8px; margin: 20px 0; word-break: break-all;">
            <p style="margin: 0; color: #1e3a8a;">${resetLink}</p>
          </div>
          <p><strong>This link will expire in 1 hour.</strong></p>
          <p>If you did not request a password reset, please ignore this email. Your password will remain unchanged.</p>
          <p>Best regards,<br>ThesCap Team</p>
        </div>
      `
    };

    await transporter.sendMail(msg);
    console.log(`✅ Password reset email sent successfully to: ${to}`);
    return { success: true };
  } catch (error) {
    console.error('❌ Error sending password reset email:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Test email service configuration
 */
export const testEmailService = async () => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.error('❌ SMTP not configured');
    return false;
  }
  console.log('✅ SMTP email service is configured');
  return true;
};
