import React, { useEffect, useState } from "react";
import "./styles/AccountLogs.css";
import API from "../../api/api"; // use your configured API instance

export default function AccountLogs() {
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    const fetchLogs = async () => {
      try {
        const res = await API.get("/account-logs"); // uses LAN baseURL from API
        setLogs(
          Array.isArray(res.data)
            ? res.data.map((log) => ({
                id: log.log_id,
                timestamp: formatTimestamp(log.timestamp),
                userFullName: log.full_name,
                profilePic: "/user.png",
                role: log.role,
                action:
                  log.details && log.details.trim() !== ""
                    ? log.details
                    : log.action
                        .replace(/encoder\s*\(.*?\)\s*/i, "")
                        .replace(/admin\s*\(.*?\)\s*/i, "")
                        .trim(),
              }))
            : []
        );
      } catch (err) {
        console.error("Failed to fetch account logs:", err);
        setLogs([]);
      }
    };

    fetchLogs();
  }, []);

  const formatTimestamp = (ts) => {
    const date = new Date(ts);
    const options = {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    };
    return date.toLocaleString("en-US", options);
  };

  const getActionInfo = (action) => {
    const actionLower = action.toLowerCase().trim();
    if (actionLower.includes("login") || actionLower.includes("logged in") || actionLower === "login") {
      return { type: "login", display: "logged in" };
    }
    if (actionLower.includes("logout") || actionLower.includes("logged out") || actionLower === "logout") {
      return { type: "logout", display: "logged out" };
    }
    return { type: "other", display: action };
  };

  return (
    <div className="account-logs-container">
      <h2>Account Logs</h2>
      <div className="logs-table-wrapper">
        <table className="logs-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              <th>Action</th>
              <th>Timestamp</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 ? (
              <tr>
                <td colSpan="4" className="no-data">
                  No logs available
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id}>
                  <td>
                    <div className="user-info">
                      <img
                        src={log.profilePic || "/user.png"}
                        alt="Profile"
                        className="user-pic"
                      />
                      <span className="user-name">{log.userFullName}</span>
                    </div>
                  </td>
                  <td>
                    <span className="role-badge">{log.role}</span>
                  </td>
                  <td>
                    {(() => {
                      const actionInfo = getActionInfo(log.action);
                      return (
                        <span className={`action-tag ${actionInfo.type}`}>
                          {actionInfo.display}
                        </span>
                      );
                    })()}
                  </td>
                  <td>{log.timestamp}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
