import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import "./styles/encoderSidebar.css";

function EncoderSidebar({ isCollapsed, toggleSidebar, activeSection, onClick, onProgramAction }) {
  const navigate = useNavigate();
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showProgramModal, setShowProgramModal] = useState(false);

  const handleLogoutConfirm = async () => {
    const userId = localStorage.getItem("encoderId");
  
    // Log the logout action
    try {
      if (userId) {
        await fetch("http://localhost:5000/api/account-logs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_id: localStorage.getItem("encoderId"),
            action: "logout",
            details: "logged out",
          }),
        });
      }
    } catch (error) {
      console.error("Failed to log encoder logout:", error);
    }
  
    // Clear localStorage and redirect
    localStorage.removeItem("token");
    localStorage.removeItem("encoderId");
    localStorage.removeItem("encoderFullName");
    localStorage.removeItem("encoderProfilePic");
    navigate("/");
  };
  



  return (
    <>
      <aside className={`encoder-sidebar ${isCollapsed ? "collapsed" : ""}`}>
        {/* Branding */}
        <div className="sidebar-brand" onClick={toggleSidebar} style={{ cursor: "pointer" }}>
          <img src="/thescap.png" alt="Logo" className="brand-logo" />
          {!isCollapsed && (
            <div className="brand-text">
               <span className="brand-name" style={{ position: 'relative', left: '-5px' }} >ThesCap</span>
              <span className="brand-sub">DBMS</span>
            </div>
          )}
        </div>
        <div className="sidebar-separator" />

        {/* Navigation */}
        <nav className="encoder-sidebar-nav">
          <ul>
          <li>
                <button 
                  className={activeSection === "Analytics" ? "active" : ""}
                  onClick={() => onClick("Analytics")}>
                <i className="fas fa-chart-line"></i>
                {!isCollapsed && <span>Analytics</span>}
                </button>
                </li>
            {/* Upload */}
            <li className={`has-children ${isUploadOpen ? "open" : ""}`}>
              <button onClick={() => setIsUploadOpen((v) => !v)}>
                <li className={`has-children ${isUploadOpen ? "open" : ""}`}></li>

                <i className="fas fa-upload"></i>
                {!isCollapsed && <span>Upload</span>}
                {!isCollapsed && (
                  <i className={`fas fa-chevron-${isUploadOpen ? "down" : "right"} caret`}></i>
                )}
              </button>
              {isUploadOpen && !isCollapsed && (
                <ul className="submenu">
                  <li>
                    <button
                      className={activeSection === "Program" ? "active-sub" : ""}
                      onClick={() => setShowProgramModal(true)}
                    >
                      <i className="fas fa-graduation-cap"></i>
                      <span>Program</span>
                    </button>
                  </li>
                </ul>
              )}
            </li>

            {/* Settings */}
            <li className={`has-children ${isSettingsOpen ? "open" : ""}`}>
              <button onClick={() => setIsSettingsOpen((v) => !v)}>
                <i className="fas fa-cog"></i>
                {!isCollapsed && <span>Settings</span>}
                {!isCollapsed && (
                  <i className={`fas fa-chevron-${isSettingsOpen ? "down" : "right"} caret`}></i>
                )}
              </button>
              {isSettingsOpen && !isCollapsed && (
                <ul className="submenu">
                  <li>
                    <button onClick={() => setShowLogoutModal(true)}>
                      <i className="fas fa-sign-out-alt"></i>
                      <span>Logout</span>
                    </button>
                  </li>
                </ul>
              )}
            </li>
          </ul>
        </nav>
      </aside>

      {/* ✅ Logout Modal */}
      {showLogoutModal && (
        <div className="logout-modal-overlay">
          <div className="logout-modal">
            <h3>Are you sure you want to log out?</h3>
            <div className="logout-buttons">
              <button className="logout-confirm" onClick={handleLogoutConfirm}>
                Yes, Log Out
              </button>
              <button className="logout-cancel" onClick={() => setShowLogoutModal(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ✅ Program Modal */}
      {showProgramModal && (
        <div className="program-modal-overlay" onClick={() => setShowProgramModal(false)}>
          <div className="program-modal-content" onClick={(e) => e.stopPropagation()}>
            <button 
              className="program-modal-close" 
              onClick={() => setShowProgramModal(false)}
            >
              ✕
            </button>
            <div className="program-modal-options">
              <button 
                className="program-option-btn select"
                onClick={() => {
                  setShowProgramModal(false);
                  if (onProgramAction) onProgramAction("select");
                }}
              >
                <i className="fas fa-check-circle"></i>
                <span>Select Program</span>
              </button>
              <button 
                className="program-option-btn add"
                onClick={() => {
                  setShowProgramModal(false);
                  if (onProgramAction) onProgramAction("add");
                }}
              >
                <i className="fas fa-plus-circle"></i>
                <span>Add Program</span>
              </button>
              <button 
                className="program-option-btn edit"
                onClick={() => {
                  setShowProgramModal(false);
                  if (onProgramAction) onProgramAction("edit");
                }}
              >
                <i className="fas fa-edit"></i>
                <span>Edit Program</span>
              </button>
              <button 
                className="program-option-btn delete"
                onClick={() => {
                  setShowProgramModal(false);
                  if (onProgramAction) onProgramAction("delete");
                }}
              >
                <i className="fas fa-trash-alt"></i>
                <span>Delete Program</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default EncoderSidebar;
