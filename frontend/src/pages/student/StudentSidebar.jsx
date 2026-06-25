import React, { useState, useEffect } from "react"; 
import { useNavigate } from "react-router-dom";
import "./styles/studentSidebar.css";

function StudentSidebar({ isCollapsed, toggleSidebar, activeSection, onClick, onToggleDarkMode }) {
  const navigate = useNavigate();
  const [darkMode, setDarkMode] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  useEffect(() => {
    if (darkMode) {
      document.body.classList.add("dark-mode");
    } else {
      document.body.classList.remove("dark-mode");
    }
    if (onToggleDarkMode) onToggleDarkMode(darkMode);
  }, [darkMode, onToggleDarkMode]);

  const handleLogoutConfirm = async () => {
    const studentId = localStorage.getItem("studentId");
    
    // Log the logout in your account logs
    try {
      if (studentId) {
        await fetch("http://localhost:5000/api/account-logs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            user_id: localStorage.getItem("studentId"),
            action: "logout",
            details: "logged out",
          }),
        });
      }
    } catch (error) {
      console.error("Failed to log student logout:", error);
    }
  
    // Clear localStorage and redirect
    localStorage.removeItem("studentId");
    navigate("/");
  };


  return (
    <>
      <aside className={`student-sidebar ${isCollapsed ? "collapsed" : ""}`}>
        {/* Branding — matches Admin style */}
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
        <nav className="student-sidebar-nav">
          <ul>
            {/* Home */}
            <li className={activeSection === "home" ? "active" : ""}>
              <button onClick={() => onClick("home")}>
                <i className="fas fa-home"></i>
                {!isCollapsed && <span>Home</span>}
              </button>
            </li>

            

            {/* Settings */}
            <li className={`has-children ${isSettingsOpen ? "open" : ""}`}>
              <button onClick={() => setIsSettingsOpen(v => !v)}>
                <i className="fas fa-cog"></i>
                {!isCollapsed && <span>Settings</span>}
                {!isCollapsed && (
                  <i className={`fas fa-chevron-${isSettingsOpen ? "down" : "right"} caret`}></i>
                )}
              </button>

              {isSettingsOpen && !isCollapsed && (
                <ul className="submenu">
                  {/* Logout */}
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

      {/* Logout Modal */}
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
    </>
  );
}

export default StudentSidebar;
