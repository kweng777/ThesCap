// AdminHeader.jsx
import React from "react";
import "./styles/adminHeader.css";

function AdminHeader({ isCollapsed }) {
  const fullName = localStorage.getItem("adminFullName") || "Admin";
  const profileSrc = localStorage.getItem("adminProfilePic") || "/thescap.png";
  const dateStr = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "2-digit",
  });
  return (
    <header className={`admin-header ${isCollapsed ? "collapsed" : ""}`}>
      <div className="header-left">
        <h2 className="greeting">Hello, {fullName}!</h2>
      </div>
      <div className="header-center" />
      <div className="header-right">
        <button className="icon-btn" aria-label="Notifications">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
            <path d="M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2Zm6-6V11a6 6 0 1 0-12 0v5l-2 2v1h16v-1l-2-2Z"/>
          </svg>
        </button>
        <button className="icon-btn" aria-label="Feedback Messages">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
            <path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-4 4V6a2 2 0 0 1 2-2Zm2 4v2h12V8H6Zm0 4v2h8v-2H6Z"/>
          </svg>
        </button>
        <div className="header-profile">
          <div className="header-profile-top">
            <span className="header-profile-title">Profile</span>
            <button className="edit-btn" aria-label="Edit profile">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1.003 1.003 0 0 0 0-1.42l-2.34-2.34a1.003 1.003 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82Z"/>
              </svg>
            </button>
          </div>
          <img src={profileSrc} alt="Profile" />
          <span className="header-date">{dateStr}</span>
        </div>
      </div>
    </header>
  );
}

export default AdminHeader;