import React, { useState, useEffect } from "react";
import "./styles/studentHeader.css";
import { FaBell, FaEnvelope, FaEdit, FaEye, FaEyeSlash } from "react-icons/fa";
import axios from "axios";
import { getUserProfile, changePassword } from "../../api/authApi";
import { getUnreadRepliesCount, submitFeedback, getMyFeedback, markFeedbackReplyAsSeen } from "../../api/feedbackApi";
import { getAllPrograms } from "../../api/programApi";
import { io } from "socket.io-client";

function StudentHeader({ isCollapsed }) {
  const [showProfilePanel, setShowProfilePanel] = useState(false);
  const [showMessagePanel, setShowMessagePanel] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [showEditOptions, setShowEditOptions] = useState(false); 
  const [notifications, setNotifications] = useState([]);
  const [showNotificationPanel, setShowNotificationPanel] = useState(false);
  const [socket, setSocket] = useState(null);
  const [unreadRepliesCount, setUnreadRepliesCount] = useState(0);
  const [myFeedback, setMyFeedback] = useState([]);
  const [showFeedbackForm, setShowFeedbackForm] = useState(false);
  const [feedbackForm, setFeedbackForm] = useState({
    title: "",
    message: ""
  });
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [showNotificationArticle, setShowNotificationArticle] = useState(null);
  const [programOptions, setProgramOptions] = useState(() => {
    try {
      const stored = localStorage.getItem("programOptions");
      if (stored) {
        const parsed = JSON.parse(stored);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch (err) {
      console.error("Error loading programOptions:", err);
    }
    return [];
  });



  const [studentInfo, setStudentInfo] = useState({
    firstName: "",
    lastName: "",
    program: "",
    studentId: "",
    studentEmail: "",
    username: "",
    password: "",
  });

  const [studentName, setStudentName] = useState(
    localStorage.getItem("studentFullName") || "Student"
  );
  const [studentProfile, setStudentProfile] = useState(
    localStorage.getItem("studentProfile") || null
  );
  const [newProfileFile, setNewProfileFile] = useState(null);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [passwordData, setPasswordData] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const getInitials = (name) => {
    const names = name.split(" ");
    const initials = names.map((n) => n[0]?.toUpperCase()).slice(0, 2);
    return initials.join("");
  };

  useEffect(() => {
    const fetchCurrentStudent = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) return;

      try {
        const res = await getUserProfile(userId);
        const user = res.data;
        if (!user) return;

        const fullName = `${user.firstName} ${user.lastName}`;
        setStudentName(fullName);
        localStorage.setItem("studentFullName", fullName);

        setStudentInfo({
          firstName: user.firstName || "",
          lastName: user.lastName || "",
          program: user.program || "",
          studentId: user.studentId || "",
          studentEmail: user.studentEmail || "",
          username: user.username || "",
          password: user.password || "", // This will be plaintext_password
        });

        if (user.profile_pic) {
          setStudentProfile(user.profile_pic);
          localStorage.setItem("studentProfile", user.profile_pic);
        }
      } catch (err) {
        console.error("Failed to fetch student info:", err);
      }
    };

    fetchCurrentStudent();
  }, []);

  // Fetch programs from database on component mount
  useEffect(() => {
    const fetchProgramsFromDB = async () => {
      try {
        const res = await getAllPrograms();
        if (res.data && res.data.success && res.data.programs) {
          // Convert database format to frontend format
          const dbPrograms = res.data.programs.map(p => ({
            name: p.program_name,
            description: p.program_description || p.program_name
          }));
          
          // Always use database programs (even if empty)
          setProgramOptions(dbPrograms);
          localStorage.setItem("programOptions", JSON.stringify(dbPrograms));
        } else {
          // If no programs in database, set empty array
          setProgramOptions([]);
          localStorage.setItem("programOptions", JSON.stringify([]));
        }
      } catch (err) {
        console.error("Failed to fetch programs from database:", err);
        // On error, try to use localStorage as fallback
        try {
          const stored = localStorage.getItem("programOptions");
          if (stored) {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed)) {
              setProgramOptions(parsed);
            } else {
              setProgramOptions([]);
              localStorage.setItem("programOptions", JSON.stringify([]));
            }
          } else {
            setProgramOptions([]);
            localStorage.setItem("programOptions", JSON.stringify([]));
          }
        } catch (parseErr) {
          setProgramOptions([]);
          localStorage.setItem("programOptions", JSON.stringify([]));
        }
      }
    };

    fetchProgramsFromDB();
  }, []);

  useEffect(() => {
    const fetchNotifications = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) return;
      try {
        const res = await axios.get(`http://localhost:5000/api/status/${userId}`);
        setNotifications(res.data);
      } catch (err) {
        console.error("Failed to fetch notifications:", err);
      }
    };
    fetchNotifications();
  }, []);

  useEffect(() => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;

    // Connect to Socket.IO server
    const newSocket = io("http://localhost:5000", { query: { userId, role: "student" } });

    // Listen for new notifications
    newSocket.on("newNotification", (data) => {
      console.log("Received notification:", data);
      // Optionally fetch updated notifications
      axios.get(`http://localhost:5000/api/status/${userId}`)
        .then(res => setNotifications(res.data))
        .catch(err => console.error(err));
    });

    // Listen for feedback replies
    newSocket.on("feedbackReply", (data) => {
      console.log("Received feedback reply:", data);
      fetchUnreadRepliesCount();
      fetchMyFeedback();
    });

    // Listen for feedback read status
    newSocket.on("feedbackRead", (data) => {
      console.log("Feedback marked as read:", data);
      // Show acknowledgment message
      if (data.message) {
        // Use a more elegant notification instead of alert
        const notification = document.createElement("div");
        notification.style.cssText = `
          position: fixed;
          top: 20px;
          right: 20px;
          background: linear-gradient(135deg, #60a5fa 0%, #3b82f6 100%);
          color: white;
          padding: 16px 24px;
          border-radius: 12px;
          box-shadow: 0 8px 24px rgba(59, 130, 246, 0.3);
          z-index: 10000;
          font-size: 14px;
          font-weight: 500;
          max-width: 350px;
          animation: slideIn 0.3s ease-out;
        `;
        notification.textContent = data.message;
        document.body.appendChild(notification);
        setTimeout(() => {
          notification.style.animation = "slideOut 0.3s ease-out";
          setTimeout(() => notification.remove(), 300);
        }, 4000);
      }
      fetchUnreadRepliesCount();
      fetchMyFeedback();
    });

    return () => newSocket.disconnect();
  }, []);

  // Fetch unread replies count
  const fetchUnreadRepliesCount = async () => {
    try {
      const res = await getUnreadRepliesCount();
      if (res.data && res.data.success) {
        setUnreadRepliesCount(res.data.count || 0);
      }
    } catch (err) {
      console.error("Failed to fetch unread replies count:", err);
    }
  };

  // Fetch user's feedback
  const fetchMyFeedback = async () => {
    try {
      const res = await getMyFeedback();
      if (res.data && res.data.success) {
        setMyFeedback(res.data.feedback || []);
      }
    } catch (err) {
      console.error("Failed to fetch my feedback:", err);
    }
  };

  // Mark all feedback with replies as seen in the database
  const markAllFeedbackAsSeen = async (feedbackList) => {
    try {
      // Filter feedback that has replies (status is 'read' or 'replied')
      const feedbackWithReplies = feedbackList.filter(
        f => (f.status === 'read' || f.status === 'replied') && f.reply
      );
      
      // Mark each as seen
      for (const feedback of feedbackWithReplies) {
        await markFeedbackReplyAsSeen(feedback.feedbackId);
      }
    } catch (err) {
      console.error("Failed to mark feedback as seen:", err);
    }
  };

  useEffect(() => {
    fetchUnreadRepliesCount();
    fetchMyFeedback();
  }, []);

  // Handle feedback form submission
  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    if (!feedbackForm.message.trim()) {
      alert("Please enter a message");
      return;
    }

    // Check if user is logged in
    const token = localStorage.getItem("token");
    const userId = localStorage.getItem("userId");
    if (!token || !userId) {
      alert("Please log in to submit feedback");
      return;
    }

    setSubmittingFeedback(true);
    try {
      await submitFeedback({
        category: "student",
        title: feedbackForm.title || null,
        message: feedbackForm.message
      });
      alert("✅ Feedback submitted successfully! Admin will review it soon.");
      setFeedbackForm({ title: "", message: "" });
      setShowFeedbackForm(false);
      fetchMyFeedback();
    } catch (err) {
      console.error("Failed to submit feedback:", err);
      const errorMsg = err.response?.data?.error || err.message || "Failed to submit feedback";
      if (errorMsg.includes("token") || errorMsg.includes("expired")) {
        alert("Session expired. Please log in again.");
        // Optionally redirect to login
      } else {
        alert(errorMsg);
      }
    } finally {
      setSubmittingFeedback(false);
    }
  };  


  const handleOpenProfilePanel = () => {
    setShowProfilePanel(true);
    setShowNotificationPanel(false);
    setShowMessagePanel(false);
  };

  const generateUsernameAndPassword = (firstName, lastName, studentId) => {
    if (!firstName || !lastName || !studentId)
      return { username: "", password: "" };
    const initials = firstName
      .trim()
      .split(" ")
      .map((n) => n[0].toUpperCase())
      .join("");
    const username = `${initials}${lastName.toLowerCase()}@${studentId}`;
    return { username, password: username };
  };

  const handleEditChange = (e) => {
    const { name, value } = e.target;
    setStudentInfo((prev) => {
      const updated = { ...prev, [name]: value };
      if (["firstName", "lastName", "studentId"].includes(name)) {
        const creds = generateUsernameAndPassword(
          updated.firstName,
          updated.lastName,
          updated.studentId
        );
        updated.username = creds.username;
        updated.password = creds.password;
      }
      return updated;
    });
  };

  const handleProfileFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setNewProfileFile(file);
      setStudentProfile(URL.createObjectURL(file)); // Preview immediately
      setShowEditOptions(false); // close popup
    }
  };

  const handleDeletePhoto = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
  
    try {
      await axios.put(`http://localhost:5000/api/users/${userId}`, {
        profile_pic: null,
        role: "student", // 🔹 required!
        firstName: studentInfo.firstName,
        lastName: studentInfo.lastName,
        username: studentInfo.username,
        password: studentInfo.password,
        studentId: studentInfo.studentId,
        program: studentInfo.program,
        updatedBy: userId,
      });
  
      setStudentProfile(null);
      setNewProfileFile(null);
      localStorage.removeItem("studentProfile");
      setShowEditOptions(false);
      alert("Profile photo deleted successfully!");
    } catch (err) {
      console.error("Error deleting photo:", err);
      alert("Failed to delete profile photo.");
    }
  };
  const handleSave = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
  
    try {
      let profilePicUrl = studentProfile;
  
      // If a new file is uploaded
      if (newProfileFile) {
        const formData = new FormData();
        formData.append("profile_pic", newProfileFile);
  
        const uploadRes = await axios.post(
          `http://localhost:5000/api/users/upload-profile/${userId}`,
          formData,
          { headers: { "Content-Type": "multipart/form-data" } }
        );
  
        profilePicUrl = uploadRes.data.profile_pic;
      }
  
      // ✅ If no new file and user deleted photo, keep it null in DB
      const profilePicToSave = profilePicUrl === "/user.png" ? null : profilePicUrl;
  
      await axios.put(`http://localhost:5000/api/users/${userId}`, {
        firstName: studentInfo.firstName,
        lastName: studentInfo.lastName,
        program: studentInfo.program,
        username: studentInfo.username,
        password: studentInfo.password,
        role: "student",
        studentId: studentInfo.studentId,
        studentEmail: studentInfo.studentEmail,
        profile_pic: profilePicToSave,
        updatedBy: userId,
      });
  
      // Always use frontend placeholder if null
      setStudentProfile(profilePicUrl || null);
      localStorage.setItem(
        "studentProfile",
        profilePicUrl || ""
      );
  
      alert("Profile updated successfully!");
      setIsEditing(false);
      const fullName = `${studentInfo.firstName} ${studentInfo.lastName}`;
      setStudentName(fullName);
      localStorage.setItem("studentFullName", fullName);
      setNewProfileFile(null);
    } catch (err) {
      console.error("Error saving profile:", err);
      alert("Failed to save profile changes.");
    }
  };

  const handleChangePassword = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;

    if (!passwordData.newPassword || !passwordData.confirmPassword) {
      alert("Please fill in all password fields.");
      return;
    }

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      alert("New password and confirm password do not match.");
      return;
    }

    if (passwordData.newPassword.length < 6) {
      alert("Password must be at least 6 characters long.");
      return;
    }

    try {
      await changePassword(userId, { newPassword: passwordData.newPassword });
      alert("Password changed successfully!");
      setPasswordData({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });
      setShowChangePassword(false);
      setShowPasswordModal(false);
      
      // Refresh profile to get updated password
      const res = await getUserProfile(userId);
      const user = res.data;
      setStudentInfo(prev => ({
        ...prev,
        password: user.password || prev.password
      }));
    } catch (err) {
      console.error("Error changing password:", err);
      alert(err.response?.data?.error || "Failed to change password.");
    }
  };
  const handleMarkAsRead = async (id) => {
    try {
      const token = localStorage.getItem("token");
      await axios.put(`http://localhost:5000/api/status/${id}/read`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      // ✅ Update local state instantly so badge count updates
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === id ? { ...n, is_read: true } : n
        )
      );
    } catch (err) {
      console.error("Failed to mark notification as read:", err);
    }
  };



  return (
    <header className={`student-header ${isCollapsed ? "collapsed" : ""}`}>
      <div className="header-left">
        <div className="greeting-text">Hello student !</div>
      </div>

      <div className="header-right">
        <div
          className="icon-container"
          onClick={() => {
            setShowNotificationPanel(!showNotificationPanel);
            setShowMessagePanel(false);
            setShowProfilePanel(false);
          }}
        >
          <FaBell className="icon notification-icon" title="Notifications" />
          <span className="badge">{notifications.filter(n => !n.is_read).length}</span>
        </div>

        <div
          className="icon-container"
          onClick={async () => {
            setShowMessagePanel(!showMessagePanel);
            setShowNotificationPanel(false);
            setShowProfilePanel(false);
            if (!showMessagePanel) {
              setUnreadRepliesCount(0); // Reset badge count to 0 when opening panel
              // Fetch feedback and mark all with replies as seen in database
              try {
                const res = await getMyFeedback();
                if (res.data && res.data.success) {
                  const feedbackList = res.data.feedback || [];
                  setMyFeedback(feedbackList);
                  // Mark all feedback with replies as seen in database
                  await markAllFeedbackAsSeen(feedbackList);
                }
              } catch (err) {
                console.error("Failed to fetch/mark feedback:", err);
              }
            }
          }}
        >
          <FaEnvelope className="icon message-icon" title="Feedback" />
          {unreadRepliesCount > 0 && <span className="badge">{unreadRepliesCount}</span>}
        </div>

        <div className="profile-section" onClick={handleOpenProfilePanel}>
          <img
            src={
              studentProfile
              ? studentProfile.startsWith("http") || studentProfile.startsWith("blob:")
                  ? studentProfile
                  : `http://localhost:5000${studentProfile}`
                : "/user.png"
            }
            alt="Profile"
            className="profile-img"
          />
          <span className="profile-name">{studentName}</span>
        </div>
      </div>

      {showProfilePanel && (
        <div
          className="profile-panel-overlay"
          onClick={() => setShowProfilePanel(false)}
        >
          <div className="add-account-form" onClick={(e) => e.stopPropagation()}>
            <button
              className="close-btn"
              onClick={() => setShowProfilePanel(false)}
            >
              ×
            </button>

            <h2>My Profile</h2>

            <div className="form-three-column">
              {/* LEFT COLUMN */}
              <div className="form-column">
                <label>First Name</label>
                <input
                  type="text"
                  name="firstName"
                  value={studentInfo.firstName}
                  onChange={handleEditChange}
                  readOnly={!isEditing}
                />
                <label>Student ID</label>
                <input
                  type="text"
                  name="studentId"
                  value={studentInfo.studentId}
                  onChange={handleEditChange}
                  readOnly={!isEditing}
                />
                <label>Username</label>
                <input
                  type="text"
                  name="username"
                  value={studentInfo.username}
                  readOnly
                />
              </div>

              {/* MIDDLE COLUMN */}
              <div className="form-column">
                <label>Last Name</label>
                <input
                  type="text"
                  name="lastName"
                  value={studentInfo.lastName}
                  onChange={handleEditChange}
                  readOnly={!isEditing}
                />
                <label>Student Email</label>
                <input
                  type="email"
                  name="studentEmail"
                  value={studentInfo.studentEmail}
                  onChange={handleEditChange}
                  readOnly={!isEditing}
                />
                <label>Password</label>
                <input
                  type="text"
                  name="password"
                  value={studentInfo.password}
                  readOnly
                  onClick={() => setShowPasswordModal(true)}
                  style={{ cursor: 'pointer' }}
                />
              </div>

              {/* RIGHT COLUMN */}
              <div className="form-column profile-column">
                <label>Program</label>
                <select
                  name="program"
                  value={studentInfo.program}
                  onChange={handleEditChange}
                  disabled={!isEditing}
                >
                  <option value="">Select Program</option>
                  {programOptions.map((prog) => {
                    const programName = typeof prog === 'string' ? prog : prog.name || prog.program_name;
                    return (
                      <option key={programName} value={programName}>
                        {programName}
                      </option>
                    );
                  })}
                </select>
                <div className="profile-pic-wrapper" style={{ marginTop: '2rem' }}>
                  <div className="profile-pic-placeholder">
                    <img
                      src={
                        studentProfile
                        ? studentProfile.startsWith("http") || studentProfile.startsWith("blob:")
                            ? studentProfile
                            : `http://localhost:5000${studentProfile}`
                          : "/user.png"
                      }
                      alt="Profile"
                    />
                  </div>
                  {isEditing && (
                    <div>
                      <FaEdit
                        className="edit-profile-icon"
                        onClick={() => setShowEditOptions(!showEditOptions)}
                      />
                      {showEditOptions && (
                        <div className="edit-options-popup">
                          <label className="popup-option">
                            Upload Photo
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleProfileFileChange}
                              style={{ display: "none" }}
                            />
                          </label>
                          <button
                            className="popup-option delete"
                            onClick={handleDeletePhoto}
                          >
                            Delete Photo
                          </button>
                          <button
                          className="popup-option cancel"
                          onClick={() => setShowEditOptions(false)}
                          >Cancel</button>

                        </div>
                      )}
                    </div>
                  )}
                </div>
                <label style={{ marginTop: '1rem' }}>Role</label>
                <input type="text" value="Student" readOnly />
              </div>
            </div>

            <div className="create-btn-wrapper">
              {!isEditing && (
                <button
                  className="create-btn"
                  onClick={() => setIsEditing(true)}
                >
                  Edit
                </button>
              )}
              {isEditing && (
                <button className="create-btn" onClick={handleSave}>
                  Save Changes
                </button>
              )}
            </div>

          </div>
        </div>
      )}

      {/* Password Change Modal */}
      {showPasswordModal && (
        <div
          className="profile-panel-overlay"
          onClick={() => {
            setShowPasswordModal(false);
            setShowChangePassword(false);
            setPasswordData({
              currentPassword: "",
              newPassword: "",
              confirmPassword: "",
            });
          }}
        >
          <div className="add-account-form" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '400px' }}>
            <button
              className="close-btn"
              onClick={() => {
                setShowPasswordModal(false);
                setShowChangePassword(false);
                setPasswordData({
                  currentPassword: "",
                  newPassword: "",
                  confirmPassword: "",
                });
              }}
            >
              ×
            </button>

            <h2>Change Password</h2>

            {!showChangePassword ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', marginTop: '20px' }}>
                <button
                  className="create-btn"
                  onClick={() => setShowChangePassword(true)}
                  style={{ width: '100%' }}
                >
                  Change Password
                </button>
                <button
                  className="create-btn"
                  onClick={() => {
                    setShowPasswordModal(false);
                    setShowChangePassword(false);
                    setPasswordData({
                      currentPassword: "",
                      newPassword: "",
                      confirmPassword: "",
                    });
                  }}
                  style={{ width: '100%', backgroundColor: '#6c757d' }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="change-password-form" style={{ marginTop: '20px' }}>
                <div className="password-input-group">
                  <label>New Password</label>
                  <div className="password-input-wrapper">
                    <input
                      type={showNewPassword ? "text" : "password"}
                      value={passwordData.newPassword}
                      onChange={(e) =>
                        setPasswordData((prev) => ({
                          ...prev,
                          newPassword: e.target.value,
                        }))
                      }
                      placeholder="Enter new password"
                      className="password-input"
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                    >
                      {showNewPassword ? <FaEyeSlash /> : <FaEye />}
                    </button>
                  </div>
                </div>
                <div className="password-input-group">
                  <label>Confirm Password</label>
                  <div className="password-input-wrapper">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      value={passwordData.confirmPassword}
                      onChange={(e) =>
                        setPasswordData((prev) => ({
                          ...prev,
                          confirmPassword: e.target.value,
                        }))
                      }
                      placeholder="Confirm new password"
                      className="password-input"
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    >
                      {showConfirmPassword ? <FaEyeSlash /> : <FaEye />}
                    </button>
                  </div>
                </div>
                <div className="password-submit-wrapper">
                  <button
                    className="update-password-btn"
                    onClick={handleChangePassword}
                    style={{ width: '100%' }}
                  >
                    Update Password
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showNotificationPanel && (
        <div
        className="notification-panel-overlay"
        onClick={() => setShowNotificationPanel(false)}
      >
        <div
        className="notification-panel"
        onClick={(e) => e.stopPropagation()}
        >
          <button
          className="close-btn"
          onClick={() => setShowNotificationPanel(false)}
          >
            ×
          </button>
          <h2>Notifications</h2>
          {notifications.length === 0 ? (
             <p className="no-notif">No notifications</p>
            ) : (
              <ul className="notification-list">
                {notifications.map((n) => (
                  <li
                  key={n.id}
                  className={`notification-item ${n.is_read ? "read" : "unread"}`}
                  onClick={async (e) => {
                    if (e.target.closest('.delete-btn')) return;
                    handleMarkAsRead(n.id);
                    
                    if (!n.project_id) {
                      console.error("Notification missing project_id:", n);
                      alert("This notification is not linked to a project.");
                      return;
                    }
                    try {
                      const res = await axios.get(`http://localhost:5000/api/projects/${n.project_id}`);
                      setShowNotificationArticle(res.data);
                      setShowNotificationPanel(false);
                    } catch (err) {
                      console.error("Failed to fetch project:", err);
                      alert("Failed to load article details.");
                    }
                  }}
                >
                  <div className="notif-content">
                    <div className="notif-title">{n.title}</div>
                    <div className="notif-date">
                    {new Date(n.date_created).toLocaleString("en-US", {
                      month: "long",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    </div>
                  </div>
                  <div className="notif-actions">
                  <button
                  className="delete-btn"
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (!window.confirm("Are you sure you want to delete this notification?")) return;
                    try {
                      const token = localStorage.getItem("token");
                      await axios.delete(`http://localhost:5000/api/status/${n.id}`, {
                        headers: { Authorization: `Bearer ${token}` }
                      });
                      setNotifications((prev) => prev.filter((notif) => notif.id !== n.id));
                      alert("Notification deleted successfully!");
                  
                    } catch (err) {
                      console.error("Failed to delete notification:", err);
                      alert(err.response?.data?.error || "Failed to delete notification.");
                    }
                  }}
                >
                  <i className="fa fa-trash"></i>
                  </button>
                </div>
                </li>
                ))}
                </ul>
            )}
            </div>
            </div>
      )}

{showNotificationArticle && (
  <div className="popup-overlay">
    <div className="popup-content" style={{ fontFamily: 'Arial, sans-serif', padding: '10px 40px 40px 40px', maxWidth: '8.5in', width: '95%', position: 'relative' }}>
      <button className="close-btn article-close-btn" onClick={() => setShowNotificationArticle(null)}>
        ✖
      </button>
      <h1 style={{ 
        fontFamily: 'Arial, sans-serif', 
        fontSize: '20pt', 
        fontWeight: 'bold', 
        textAlign: 'center', 
        marginTop: '10px',
        marginBottom: '12px',
        lineHeight: '1.2'
      }}>
        {showNotificationArticle.title}
      </h1>
      {/* Author - Same font size as published date */}
      {showNotificationArticle.author && (
        <p style={{ 
          fontFamily: 'Arial, sans-serif', 
          fontSize: '12pt', 
          fontWeight: 'normal',
          textAlign: 'center',
          margin: '0 0 8px 0'
        }}>
          {showNotificationArticle.author}
        </p>
      )}
      {/* Program/Affiliation - Adjusted placement and size */}
      <div style={{ textAlign: 'center', marginTop: '-8px', marginBottom: '18px' }}>
        <p style={{ 
          fontFamily: 'Arial, sans-serif', 
          fontSize: '12pt', 
          fontWeight: 'normal', 
          fontStyle: 'italic',
          margin: '0'
        }}>
          {(() => {
            const programName = showNotificationArticle.program;
            const program = programOptions.find(p => {
              const pName = typeof p === 'string' ? p : p.name;
              return pName === programName;
            });
            if (program && typeof program === 'object' && program.description) {
              return program.description;
            }
            // Fallback for old format or if description not found
            return programName === 'BSIT' ? 'Bachelor of Science in Information and Technology' : programName;
          })()}
        </p>
        <p style={{ 
          fontFamily: 'Arial, sans-serif', 
          fontSize: '12pt', 
          fontWeight: 'normal',
          margin: '2px 0 0 0'
        }}>
          {(() => {
              const dateStr = showNotificationArticle.published_date ? String(showNotificationArticle.published_date).trim() : "";
              const isYearOnly = /^\d{4}$/.test(dateStr);
              const label = isYearOnly ? "Published in" : "Published on";
              const displayValue = dateStr ? (() => {
                // Check if it's year-only format (YYYY)
                if (isYearOnly) {
                  return dateStr;
                }
                // Try to parse as a date
                const dateObj = new Date(dateStr);
                // Check if date is valid
                if (!isNaN(dateObj.getTime())) {
                  return dateObj.toLocaleDateString();
                }
                // If date parsing fails, just display as-is
                return dateStr;
              })() : "N/A";
              return `${label}: ${displayValue}`;
            })()}
        </p>
      </div>
      <div style={{ height: '24px' }}></div>
      <div style={{ marginBottom: '20px' }}>
        <h3 style={{ 
          fontFamily: 'Arial, sans-serif', 
          fontSize: '14pt', 
          fontWeight: 'bold', 
          textAlign: 'left',
          marginBottom: '8px'
        }}>
          Abstract
        </h3>
        <p style={{ 
          fontFamily: 'Arial, sans-serif', 
          fontSize: '12pt', 
          fontStyle: 'italic',
          lineHeight: '1.6',
          textAlign: 'justify',
          margin: '0'
        }}>
          {showNotificationArticle.abstract}
        </p>
      </div>
      <div style={{ height: '24px' }}></div>
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: '1fr 1fr', 
        gap: '20px',
        columnGap: '30px',
        marginTop: '20px'
      }}>
        <div style={{ fontSize: '12pt', lineHeight: '1.5', fontFamily: 'Arial, sans-serif' }}>
          <div style={{ marginBottom: '16px' }}>
            <p style={{ margin: '0 0 8px 0', fontFamily: 'Arial, sans-serif', fontSize: '12pt' }}>
              <strong>Keywords:</strong> {showNotificationArticle.keywords}
            </p>
          </div>
          {/* Rationale Section */}
          {showNotificationArticle.rationale && (
            <div style={{ marginBottom: '16px' }}>
              <h3 style={{ 
                fontFamily: 'Arial, sans-serif', 
                fontSize: '12pt', 
                fontWeight: 'bold',
                marginBottom: '8px'
              }}>
                Rationale
              </h3>
              <p style={{ 
                fontFamily: 'Arial, sans-serif', 
                fontSize: '12pt',
                textAlign: 'justify',
                margin: '0'
              }}>
                {showNotificationArticle.rationale}
              </p>
            </div>
          )}
          <div style={{ marginBottom: '16px' }}>
            <h3 style={{ 
              fontFamily: 'Arial, sans-serif', 
              fontSize: '12pt', 
              fontWeight: 'bold',
              marginBottom: '8px'
            }}>
              Objectives of the Study
            </h3>
            {(() => {
              if (!showNotificationArticle.objectives) return null;
              const text = showNotificationArticle.objectives;
              // Check if objectives contain numbered items (1., 2., 3., etc.) or lettered items (a., b., c., etc.)
              const hasNumberedItems = /\b\d+\.\s/.test(text) || /\b\d+\.\d+/.test(text);
              const hasLetteredItems = /\b[a-z]\.\s/gi.test(text);
              
              if (hasNumberedItems || hasLetteredItems) {
                // Display as paragraph (not bullet form) with line breaks
                let processed = text;
                // Add line break before numbered items like 1., 2., 3., etc.
                processed = processed.replace(/(\s)(\d+\.\s)/g, '\n$2');
                // Add line break before numbered sub-items like 1.1, 1.2, 2.1, etc.
                processed = processed.replace(/(\s)(\d+\.\d+)/g, '\n$2');
                // Add line break before lettered items like a., b., c., etc.
                processed = processed.replace(/(\s)([a-z]\.\s)/gi, '\n$2');
                // Split by line breaks
                const lines = processed.split('\n').filter(line => line.trim() !== '');
                
                return (
                  <p style={{ 
                    fontFamily: 'Arial, sans-serif', 
                    fontSize: '12pt',
                    textAlign: 'justify',
                    margin: '0',
                    lineHeight: '1.5',
                    whiteSpace: 'pre-line'
                  }}>
                    {lines.join('\n')}
                  </p>
                );
              } else {
                // Display as bullet list (original behavior)
                return (
                  <ul style={{ 
                    fontFamily: 'Arial, sans-serif', 
                    fontSize: '12pt',
                    paddingLeft: '20px',
                    margin: '0',
                    lineHeight: '1.5'
                  }}>
                    {text.split('.').filter((obj) => obj.trim() !== '').map((obj, i) => (
                      <li key={i} style={{ marginBottom: '4px', textAlign: 'justify' }}>{obj.trim()}.</li>
                    ))}
                  </ul>
                );
              }
            })()}
          </div>
        </div>
        <div style={{ fontSize: '12pt', lineHeight: '1.5', fontFamily: 'Arial, sans-serif' }}>
          <div style={{ marginBottom: '16px' }}>
            <h3 style={{ 
              fontFamily: 'Arial, sans-serif', 
              fontSize: '12pt', 
              fontWeight: 'bold',
              marginBottom: '8px'
            }}>
              Scope of the Study
            </h3>
            <p style={{ 
              fontFamily: 'Arial, sans-serif', 
              fontSize: '12pt',
              textAlign: 'justify',
              margin: '0'
            }}>
              {showNotificationArticle.scope}
            </p>
          </div>
          <div style={{ marginBottom: '16px' }}>
            <h3 style={{ 
              fontFamily: 'Arial, sans-serif', 
              fontSize: '12pt', 
              fontWeight: 'bold',
              marginBottom: '8px'
            }}>
              Limitations
            </h3>
            <p style={{ 
              fontFamily: 'Arial, sans-serif', 
              fontSize: '12pt',
              textAlign: 'justify',
              margin: '0'
            }}>
              {showNotificationArticle.limitations}
            </p>
          </div>
          <div style={{ marginBottom: '16px' }}>
          </div>
        </div>
      </div>
    </div>
  </div>
)}

      {/* Feedback Panel - Enhanced Design */}
      {showMessagePanel && (
        <div
          className="notification-panel-overlay"
          onClick={() => setShowMessagePanel(false)}
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            backdropFilter: "blur(4px)",
          }}
        >
          <div
            className="notification-panel"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: "700px",
              width: "90%",
              maxHeight: "85vh",
              backgroundColor: "#ffffff",
              borderRadius: "16px",
              boxShadow: "0 20px 60px rgba(0, 0, 0, 0.3)",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* Header with light blue gradient */}
            <div style={{
              padding: "24px 28px",
              borderBottom: "none",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              background: "#dbeafe",
              color: "#1e40af",
            }}>
              <h2 style={{ margin: 0, fontSize: "24px", fontWeight: "600", display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ fontSize: "28px" }}>💬</span>
                Feedback & Suggestions
              </h2>
              <button
                className="close-btn"
                onClick={() => setShowMessagePanel(false)}
                style={{
                  background: "rgba(255, 255, 255, 0.3)",
                  border: "none",
                  fontSize: "24px",
                  cursor: "pointer",
                  color: "#1e40af",
                  padding: "0",
                  width: "36px",
                  height: "36px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: "50%",
                  transition: "all 0.2s",
                }}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = "rgba(255, 255, 255, 0.5)";
                  e.target.style.transform = "rotate(90deg)";
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = "rgba(255, 255, 255, 0.3)";
                  e.target.style.transform = "rotate(0deg)";
                }}
              >
                ×
              </button>
            </div>

            {/* Content */}
            <div style={{ padding: "28px", overflowY: "auto", flex: 1, backgroundColor: "#f0f9ff" }}>
              {!showFeedbackForm ? (
                <div>
                  <div style={{ display: "flex", justifyContent: "center", marginBottom: "28px" }}>
                    <button
                      onClick={() => setShowFeedbackForm(true)}
                      style={{
                        padding: "14px 50px",
                        fontSize: "16px",
                        fontWeight: "600",
                        background: "linear-gradient(135deg, #60a5fa 0%, #3b82f6 100%)",
                        color: "white",
                        border: "none",
                        borderRadius: "50px",
                        cursor: "pointer",
                        transition: "all 0.3s",
                        boxShadow: "0 4px 15px rgba(59, 130, 246, 0.4)",
                      }}
                      onMouseEnter={(e) => {
                        e.target.style.transform = "translateY(-2px)";
                        e.target.style.boxShadow = "0 6px 20px rgba(59, 130, 246, 0.5)";
                      }}
                      onMouseLeave={(e) => {
                        e.target.style.transform = "translateY(0)";
                        e.target.style.boxShadow = "0 4px 15px rgba(59, 130, 246, 0.4)";
                      }}
                    >
                      Submit New Feedback
                    </button>
                  </div>

                  <h3 style={{
                    marginTop: "28px",
                    marginBottom: "20px",
                    fontSize: "20px",
                    fontWeight: "600",
                    color: "#1a1a1a",
                    borderBottom: "3px solid #dbeafe",
                    paddingBottom: "12px",
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                  }}>
                    <span>📋</span>
                    My Feedback History
                  </h3>
                  {myFeedback.length === 0 ? (
                    <div style={{
                      textAlign: "center",
                      padding: "60px 20px",
                      color: "#999",
                    }}>
                      <div style={{ fontSize: "64px", marginBottom: "16px", opacity: 0.5 }}>📝</div>
                      <p style={{ margin: 0, fontSize: "18px", fontWeight: "500", color: "#666" }}>No feedback submitted yet</p>
                      <p style={{ margin: "8px 0 0 0", fontSize: "14px", color: "#999" }}>Share your thoughts and suggestions with us</p>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                      {myFeedback.map((feedback) => (
                        <div
                          key={feedback.feedbackId}
                          onClick={async () => {
                            // Mark feedback as seen if it has a reply and hasn't been seen
                            if (feedback.reply && (!feedback.user_seen || feedback.user_seen === null)) {
                              try {
                                await markFeedbackReplyAsSeen(feedback.feedbackId);
                                // Update local state to mark as seen
                                setMyFeedback(prev => prev.map(f => 
                                  f.feedbackId === feedback.feedbackId 
                                    ? { ...f, user_seen: new Date().toISOString() }
                                    : f
                                ));
                                // Refresh unread count
                                fetchUnreadRepliesCount();
                              } catch (err) {
                                console.error("Failed to mark feedback as seen:", err);
                              }
                            }
                          }}
                          style={{
                            border: `2px solid ${feedback.status === 'replied' ? '#60a5fa' : feedback.status === 'read' ? '#93c5fd' : '#dbeafe'}`,
                            borderRadius: "14px",
                            padding: "24px",
                            backgroundColor: feedback.status === 'replied' ? '#eff6ff' : feedback.status === 'read' ? '#dbeafe' : '#f0f9ff',
                            position: "relative",
                            overflow: "hidden",
                            transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
                            boxShadow: "0 4px 12px rgba(0, 0, 0, 0.08)",
                            cursor: feedback.reply ? "pointer" : "default",
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.boxShadow = "0 8px 24px rgba(0, 0, 0, 0.12)";
                            e.currentTarget.style.transform = "translateY(-4px)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.08)";
                            e.currentTarget.style.transform = "translateY(0)";
                          }}
                        >
                          {/* Status indicator bar */}
                          <div style={{
                            position: "absolute",
                            top: 0,
                            left: 0,
                            right: 0,
                            height: "4px",
                            background: feedback.status === 'replied' ? 'linear-gradient(90deg, #60a5fa, #3b82f6)' :
                                       feedback.status === 'read' ? 'linear-gradient(90deg, #93c5fd, #60a5fa)' :
                                       'linear-gradient(90deg, #dbeafe, #bfdbfe)',
                          }} />
                          
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", marginBottom: "16px" }}>
                            <div style={{ flex: 1 }}>
                              <div style={{
                                fontSize: "20px",
                                fontWeight: "600",
                                color: "#1a1a1a",
                                marginBottom: "12px",
                                display: "flex",
                                alignItems: "center",
                                gap: "12px",
                              }}>
                                {feedback.title || "No Title"}
                                <span style={{
                                  padding: "4px 12px",
                                  borderRadius: "20px",
                                  fontSize: "11px",
                                  fontWeight: "700",
                                  backgroundColor: feedback.status === 'replied' ? '#dbeafe' :
                                                 feedback.status === 'read' ? '#bfdbfe' : '#e0f2fe',
                                  color: feedback.status === 'replied' ? '#1e40af' :
                                         feedback.status === 'read' ? '#1d4ed8' : '#0369a1',
                                  textTransform: "uppercase",
                                  letterSpacing: "0.5px",
                                }}>
                                  {feedback.status}
                                </span>
                              </div>
                              <div style={{
                                fontSize: "15px",
                                color: "#4b5563",
                                lineHeight: "1.7",
                                marginBottom: "16px",
                                padding: "16px",
                                backgroundColor: "#ffffff",
                                borderRadius: "10px",
                                border: "1px solid #dbeafe",
                              }}>
                                {feedback.message}
                              </div>
                              {feedback.reply && (
                                <div style={{
                                  marginTop: "16px",
                                  padding: "18px",
                                  backgroundColor: "#ffffff",
                                  borderRadius: "12px",
                                  borderLeft: "4px solid #60a5fa",
                                  boxShadow: "0 2px 8px rgba(59, 130, 246, 0.1)",
                                }}>
                                  <div style={{
                                    fontSize: "14px",
                                    fontWeight: "700",
                                    color: "#1e40af",
                                    marginBottom: "10px",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "8px",
                                  }}>
                                    <span style={{ fontSize: "18px" }}>✓</span>
                                    Admin Reply
                                  </div>
                                  <div style={{
                                    fontSize: "14px",
                                    color: "#374151",
                                    lineHeight: "1.7",
                                  }}>
                                    {feedback.reply}
                                  </div>
                                </div>
                              )}
                              <div style={{
                                marginTop: "16px",
                                fontSize: "13px",
                                color: "#9ca3af",
                                display: "flex",
                                alignItems: "center",
                                gap: "12px",
                              }}>
                                <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                  <span>📅</span>
                                  <span>
                                    {new Date(feedback.created_at).toLocaleString("en-US", {
                                      month: "short",
                                      day: "numeric",
                                      year: "numeric",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSubmitFeedback}>
                  <div style={{ marginBottom: "24px" }}>
                    <label style={{
                      display: "block",
                      marginBottom: "10px",
                      fontWeight: "600",
                      color: "#1a1a1a",
                      fontSize: "15px",
                    }}>
                      Title (Optional)
                    </label>
                    <input
                      type="text"
                      value={feedbackForm.title}
                      onChange={(e) =>
                        setFeedbackForm({ ...feedbackForm, title: e.target.value })
                      }
                      placeholder="Brief title for your feedback"
                      style={{
                        width: "100%",
                        padding: "14px 18px",
                        borderRadius: "10px",
                        border: "2px solid #e5e7eb",
                        fontSize: "15px",
                        transition: "all 0.2s",
                        backgroundColor: "#ffffff",
                      }}
                      onFocus={(e) => {
                        e.target.style.borderColor = "#60a5fa";
                        e.target.style.outline = "none";
                        e.target.style.boxShadow = "0 0 0 3px rgba(59, 130, 246, 0.1)";
                      }}
                      onBlur={(e) => {
                        e.target.style.borderColor = "#e5e7eb";
                        e.target.style.boxShadow = "none";
                      }}
                    />
                  </div>
                  <div style={{ marginBottom: "28px" }}>
                    <label style={{
                      display: "block",
                      marginBottom: "10px",
                      fontWeight: "600",
                      color: "#1a1a1a",
                      fontSize: "15px",
                    }}>
                      Message <span style={{ color: "#ef4444" }}>*</span>
                    </label>
                    <textarea
                      value={feedbackForm.message}
                      onChange={(e) =>
                        setFeedbackForm({ ...feedbackForm, message: e.target.value })
                      }
                      placeholder="Describe your feedback, suggestions, or problems encountered..."
                      required
                      rows="7"
                      style={{
                        width: "100%",
                        padding: "14px 18px",
                        borderRadius: "10px",
                        border: "2px solid #e5e7eb",
                        fontSize: "15px",
                        resize: "vertical",
                        fontFamily: "inherit",
                        transition: "all 0.2s",
                        backgroundColor: "#ffffff",
                        lineHeight: "1.6",
                      }}
                      onFocus={(e) => {
                        e.target.style.borderColor = "#60a5fa";
                        e.target.style.outline = "none";
                        e.target.style.boxShadow = "0 0 0 3px rgba(59, 130, 246, 0.1)";
                      }}
                      onBlur={(e) => {
                        e.target.style.borderColor = "#e5e7eb";
                        e.target.style.boxShadow = "none";
                      }}
                    />
                  </div>
                  <div style={{ display: "flex", gap: "12px", justifyContent: "center" }}>
                    <button
                      type="submit"
                      disabled={submittingFeedback}
                      style={{
                        padding: "14px 60px",
                        fontSize: "16px",
                        fontWeight: "600",
                        background: submittingFeedback ? "linear-gradient(135deg, #9ca3af 0%, #6b7280 100%)" : "linear-gradient(135deg, #60a5fa 0%, #3b82f6 100%)",
                        color: "white",
                        border: "none",
                        borderRadius: "50px",
                        cursor: submittingFeedback ? "not-allowed" : "pointer",
                        transition: "all 0.3s",
                        boxShadow: submittingFeedback ? "none" : "0 4px 15px rgba(59, 130, 246, 0.4)",
                      }}
                      onMouseEnter={(e) => {
                        if (!submittingFeedback) {
                          e.target.style.transform = "translateY(-2px)";
                          e.target.style.boxShadow = "0 6px 20px rgba(59, 130, 246, 0.5)";
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!submittingFeedback) {
                          e.target.style.transform = "translateY(0)";
                          e.target.style.boxShadow = "0 4px 15px rgba(59, 130, 246, 0.4)";
                        }
                      }}
                    >
                      {submittingFeedback ? "⏳ Submitting..." : "✓ Submit Feedback"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowFeedbackForm(false);
                        setFeedbackForm({ title: "", message: "" });
                      }}
                      style={{
                        padding: "14px 60px",
                        fontSize: "16px",
                        fontWeight: "600",
                        backgroundColor: "#f3f4f6",
                        color: "#6b7280",
                        border: "2px solid #e5e7eb",
                        borderRadius: "50px",
                        cursor: "pointer",
                        transition: "all 0.3s",
                      }}
                      onMouseEnter={(e) => {
                        e.target.style.backgroundColor = "#e5e7eb";
                        e.target.style.borderColor = "#d1d5db";
                        e.target.style.color = "#374151";
                      }}
                      onMouseLeave={(e) => {
                        e.target.style.backgroundColor = "#f3f4f6";
                        e.target.style.borderColor = "#e5e7eb";
                        e.target.style.color = "#6b7280";
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

    </header>
  );
}

export default StudentHeader;
