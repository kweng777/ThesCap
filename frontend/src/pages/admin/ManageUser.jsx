import React, { useEffect, useState } from "react";
import { getAllUsers, deleteUser, updateUser } from "../../api/authApi";
import AddAccount from "../admin/AddAccount"; 
import API from "../../api/api";
import "./styles/ManageUsers.css";

export default function ManageUsers() {
  const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

  const [users, setUsers] = useState([]);
  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [sortConfig, setSortConfig] = useState({});
  const [showModal, setShowModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [showActionModal, setShowActionModal] = useState(false);
  const [actionUser, setActionUser] = useState(null);

  const fetchUsers = async () => {
    try {
      const res = await getAllUsers();
      setUsers(res.data);
    } catch (err) {
      console.error("Failed to fetch users", err);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleDelete = async (userId) => {
    if (!window.confirm("Are you sure you want to delete this user?")) return;
    try {
      await deleteUser(userId);
      fetchUsers();
      alert("User deleted successfully!");
    } catch (err) {
      console.error("Delete failed", err);
      alert("Failed to delete user.");
    }
  };

  const togglePasswordVisibility = (userId) => {
    setVisiblePasswords((prev) => ({
      ...prev,
      [userId]: !prev[userId],
    }));
  };

  const handleSort = (role, key) => {
    setSortConfig((prev) => {
      const current = prev[role] || {};
      const newDirection =
        current.key === key && current.direction === "asc" ? "desc" : "asc";
      return { ...prev, [role]: { key, direction: newDirection } };
    });
  };

  const sortData = (data, role) => {
    const config = sortConfig[role];
    if (!config || !config.key) return data;

    return [...data].sort((a, b) => {
      let aVal = a[config.key];
      let bVal = b[config.key];
      if (config.key === "fullName") {
        aVal = `${a.firstName} ${a.lastName}`.toLowerCase();
        bVal = `${b.firstName} ${b.lastName}`.toLowerCase();
      }
      if (aVal < bVal) return config.direction === "asc" ? -1 : 1;
      if (aVal > bVal) return config.direction === "asc" ? 1 : -1;
      return 0;
    });
  };

  // ✅ Open modal for edit
  const handleEditClick = (user) => {
    setSelectedUser(user);
    setShowModal(true);
  };

  // Open action modal for student
  const handleActionClick = (user) => {
    setActionUser(user);
    setShowActionModal(true);
  };

  // Handle approve
  const handleApprove = async () => {
    if (!actionUser) return;
    const roleLabel = actionUser.role === "student" ? "Student" : "Faculty";
    try {
      await API.put(`/auth/${actionUser.userId}`, {
        status: "approved"
      });
      alert(`${roleLabel} account approved successfully!`);
      setShowActionModal(false);
      setActionUser(null);
      fetchUsers();
    } catch (err) {
      console.error("Approve failed", err);
      const errorMsg = err.response?.data?.error || err.message || "Unknown error";
      alert(`Failed to approve ${roleLabel.toLowerCase()} account: ${errorMsg}`);
    }
  };

  // Handle decline
  const handleDecline = async () => {
    if (!actionUser) return;
    const roleLabel = actionUser.role === "student" ? "student" : "faculty";
    if (!window.confirm(`Are you sure you want to decline this ${roleLabel} account?`)) return;
    try {
      await API.put(`/auth/${actionUser.userId}`, {
        status: "rejected"
      });
      const capitalizedRole = roleLabel.charAt(0).toUpperCase() + roleLabel.slice(1);
      alert(`${capitalizedRole} account declined successfully!`);
      setShowActionModal(false);
      setActionUser(null);
      fetchUsers();
    } catch (err) {
      console.error("Decline failed", err);
      const errorMsg = err.response?.data?.error || err.message || "Unknown error";
      alert(`Failed to decline ${roleLabel} account: ${errorMsg}`);
    }
  };

  // Handle edit from action modal
  const handleEditFromAction = () => {
    setSelectedUser(actionUser);
    setShowActionModal(false);
    setActionUser(null);
    setShowModal(true);
  };

  // Handle edit completion - update status to show "Changes Applied"
  const handleEditComplete = async (updatedUser) => {
    // After edit, the status will remain as is, but we can track it in account logs
    // The status display will show the current status
    fetchUsers();
  };

  // Handle delete from action modal
  const handleDeleteFromAction = async () => {
    if (!actionUser) return;
    const roleLabel = actionUser.role === "student" ? "student" : "faculty";
    if (!window.confirm(`Are you sure you want to delete this ${roleLabel} account?`)) return;
    try {
      await deleteUser(actionUser.userId);
      fetchUsers();
      const capitalizedRole = roleLabel.charAt(0).toUpperCase() + roleLabel.slice(1);
      alert(`${capitalizedRole} account deleted successfully!`);
      setShowActionModal(false);
      setActionUser(null);
    } catch (err) {
      console.error("Delete failed", err);
      console.error("Error response:", err.response?.data);
      const errorMessage = err.response?.data?.error || err.response?.data?.details || err.message || `Failed to delete ${roleLabel} account.`;
      alert(`Failed to delete ${roleLabel} account: ${errorMessage}`);
    }
  };

  // Get status badge color
  const getStatusColor = (status) => {
    switch (status) {
      case "approved":
        return "#16a34a"; // green
      case "pending":
        return "#f59e0b"; // yellow/amber
      case "rejected":
        return "#ef4444"; // red
      default:
        return "#64748b"; // gray
    }
  };

  const renderTable = (role, data, columns) => {
    const sortedData = sortData(data, role);
    const config = sortConfig[role];

    return (
      <div className="table-wrapper">
        <table className="user-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  onClick={
                    col.key === "fullName"
                      ? () => handleSort(role, col.key)
                      : undefined
                  }
                  className={col.key === "fullName" ? "sortable" : ""}
                  style={{ textAlign: "center" }}
                >
                  {col.label}
                  {col.key === "fullName" &&
                    config?.key === "fullName" && (
                      <span className="sort-arrow">
                        {config.direction === "asc" ? " ▲" : " ▼"}
                      </span>
                    )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedData.map((user) => (
              <tr key={user.userId}>
                {columns.map((col) => (
                  <td key={col.key} style={{ textAlign: "center" }}>
                    {col.key === "fullName" ? (
                      <div className="fullname-cell" style={{ display: "flex", justifyContent: "center" }}>
                        <div className="fullname-badge">
                          {user.profile_pic ? (
                            <img
                            src={user.profile_pic ? `${BASE_URL}${user.profile_pic}` : "/user.png"}
                              alt="Profile"
                              className="profile-pic"
                            />
                          ) : (
                            <div className="profile-placeholder">
                              {user.firstName?.charAt(0)}
                              {user.lastName?.charAt(0)}
                            </div>
                          )}
                          <button
                            className="fullname-btn"
                            onClick={() =>
                              alert(
                                `Profile of ${user.firstName} ${user.lastName}`
                              )
                            }
                          >
                            {`${user.firstName || ""} ${user.lastName || ""}`}
                          </button>
                        </div>
                      </div>
                    ) : col.key === "password" ? (
                      <div className="password-cell" style={{ display: "flex", justifyContent: "center", alignItems: "center" }}>
                        <input
                          id={`id_password_${user.userId}`}
                          type={
                            visiblePasswords[user.userId] ? "text" : "password"
                          }
                          value={user.password}
                          readOnly
                          className="password-box"
                        />
                        <i
                          className={`far ${
                            visiblePasswords[user.userId]
                              ? "fa-eye-slash"
                              : "fa-eye"
                          }`}
                          id={`togglePassword_${user.userId}`}
                          style={{ marginLeft: "-30px", cursor: "pointer" }}
                          onClick={() =>
                            togglePasswordVisibility(user.userId)
                          }
                        ></i>
                      </div>
                    ) : col.key === "action" ? (
                      role === "encoder" ? (
                        <div className="action-buttons" style={{ display: "flex", justifyContent: "center" }}>
                          <button
                            className="icon-btn edit-icon"
                            title="Edit"
                            onClick={() => handleEditClick(user)}
                          >
                            <i className="far fa-edit"></i>
                          </button>
                          <button
                            className="icon-btn delete-icon"
                            title="Delete"
                            onClick={() => handleDelete(user.userId)}
                          >
                            <i className="far fa-trash-alt"></i>
                          </button>
                        </div>
                      ) : (
                        <button
                          className="action-btn"
                          onClick={() => handleActionClick(user)}
                          style={{
                            padding: "6px 16px",
                            backgroundColor: "#3b82f6",
                            color: "white",
                            border: "none",
                            borderRadius: "6px",
                            cursor: "pointer",
                            fontWeight: "600",
                            fontSize: "0.9rem"
                          }}
                        >
                          Action
                        </button>
                      )
                    ) : col.key === "status" ? (
                      <span
                        style={{
                          padding: "4px 12px",
                          borderRadius: "12px",
                          backgroundColor: getStatusColor(user.status) + "20",
                          color: getStatusColor(user.status),
                          fontWeight: "600",
                          fontSize: "0.85rem"
                        }}
                      >
                        {user.status === "approved" ? "Approved" : 
                         user.status === "rejected" ? "Declined" : 
                         user.status === "pending" ? "Pending" : 
                         "Pending"}
                      </span>
                    ) : (
                      user[col.key] || "-"
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="manage-users-container">
      <h2>Manage Users</h2>

      {/* STUDENTS */}
      <div className="table-section">
        <h3>Students</h3>
        {renderTable(
          "student",
          users.filter((u) => u.role === "student"),
          [
            { key: "studentId", label: "Student ID" },
            { key: "fullName", label: "Full Name" },
            { key: "studentEmail", label: "Student Email" },
            { key: "program", label: "Program" },
            { key: "username", label: "Username" },
            { key: "password", label: "Password" },
            { key: "action", label: "Action" },
            { key: "status", label: "Status" },
          ]
        )}
      </div>

      {/* FACULTY */}
      <div className="table-section">
        <h3>Faculty</h3>
        {renderTable(
          "faculty",
          users.filter((u) => u.role === "faculty"),
          [
            { key: "fullName", label: "Full Name" },
            { key: "email", label: "Email" },
            { key: "program", label: "Program" },
            { key: "username", label: "Username" },
            { key: "password", label: "Password" },
            { key: "action", label: "Action" },
            { key: "status", label: "Status" },
          ]
        )}
      </div>

      {/* ENCODERS */}
      <div className="table-section">
        <h3>Encoders</h3>
        {renderTable(
          "encoder",
          users.filter((u) => u.role === "encoder"),
          [
            { key: "encoderId", label: "Encoder ID" },
            { key: "fullName", label: "Full Name" },
            { key: "username", label: "Username" },
            { key: "password", label: "Password" },
            { key: "action", label: "Action" },
          ]
        )}
      </div>

      {/* ✅ Add/Edit Modal */}
      {showModal && (
        <AddAccount
          user={selectedUser}
          onClose={() => {
            setShowModal(false);
            setSelectedUser(null);
            handleEditComplete();
          }}
          onPasswordChanged={() => {
            fetchUsers();
            // Refresh the selected user data
            if (selectedUser) {
              getAllUsers().then((res) => {
                const updatedUser = res.data.find(u => u.userId === selectedUser.userId);
                if (updatedUser) {
                  setSelectedUser(updatedUser);
                }
              });
            }
          }}
        />
      )}

      {/* Action Modal for Students */}
      {showActionModal && actionUser && (
        <div className="modal-overlay" onClick={() => setShowActionModal(false)}>
          <div className="modal-content-action" onClick={(e) => e.stopPropagation()}>
            <button
              className="close-btn"
              onClick={() => setShowActionModal(false)}
              style={{
                position: "absolute",
                top: "15px",
                right: "15px",
                background: "none",
                border: "none",
                fontSize: "24px",
                cursor: "pointer",
                color: "#64748b"
              }}
            >
              ×
            </button>
            <h3 style={{ marginBottom: "1.5rem", color: "#1e3a8a" }}>
              {actionUser.role === "student" ? "Student" : "Faculty"} Actions
            </h3>
            <p style={{ marginBottom: "1.5rem", color: "#64748b" }}>
              <strong>{actionUser.firstName} {actionUser.lastName}</strong>
              {actionUser.role === "student" && (
                <>
                  <br />
                  Student ID: {actionUser.studentId}
                </>
              )}
              {actionUser.role === "faculty" && (
                <>
                  <br />
                  Email: {actionUser.email}
                </>
              )}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              <button
                onClick={handleApprove}
                style={{
                  padding: "18px 16px",
                  backgroundColor: "#16a34a",
                  color: "white",
                  border: "none",
                  borderRadius: "25px",
                  cursor: "pointer",
                  fontWeight: "600",
                  fontSize: "1rem"
                }}
              >
                Approve
              </button>
              <button
                onClick={handleDecline}
                style={{
                  padding: "18px 16px",
                  backgroundColor: "#f59e0b",
                  color: "white",
                  border: "none",
                  borderRadius: "25px",
                  cursor: "pointer",
                  fontWeight: "600",
                  fontSize: "1rem"
                }}
              >
                Decline
              </button>
              <button
                onClick={handleEditFromAction}
                style={{
                  padding: "18px 16px",
                  backgroundColor: "#3b82f6",
                  color: "white",
                  border: "none",
                  borderRadius: "25px",
                  cursor: "pointer",
                  fontWeight: "600",
                  fontSize: "1rem"
                }}
              >
                Edit
              </button>
              <button
                onClick={handleDeleteFromAction}
                style={{
                  padding: "18px 16px",
                  backgroundColor: "#dc2626",
                  color: "white",
                  border: "none",
                  borderRadius: "25px",
                  cursor: "pointer",
                  fontWeight: "600",
                  fontSize: "1rem"
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
