import React, { useState } from "react";
import AdminSidebar from "./AdminSidebar";
import AdminFooter from "./AdminFooter";
import Dashboard from "./Dashboard";
import ManageUser from "./ManageUser";
import AddAccount from "./AddAccount";
import ResearchList from "./ResearchList";
import Notifications from "./Notifications";
import ViewFeedback from "./ViewFeedback";
import AccountLogs from "./AccountLogs";


import "./styles/adminPanel.css";

function AdminPanel() {
  const [activeSection, setActiveSection] = useState({ section: "Dashboard", role: null });
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const toggleSidebar = () => {
    setIsSidebarCollapsed(!isSidebarCollapsed);
  };

  // Function to handle closing AddAccount modal
  const handleCloseAddAccount = () => {
    setActiveSection({ section: "Register", role: null }); // Go back to dashboard
  };

  return (
    <div className="admin-panel-container">
      {/* Sidebar always visible */}
      <div className={`admin-sidebar ${isSidebarCollapsed ? "collapsed" : ""}`}>
        <AdminSidebar
          isCollapsed={isSidebarCollapsed}
          toggleSidebar={toggleSidebar}
          activeSection={activeSection}   
          onClick={setActiveSection}      // Sidebar can control active section
        />
      </div>

      {/* Content area beside sidebar */}
      <div className={`admin-content-wrapper ${isSidebarCollapsed ? "collapsed" : ""}`}>
        <main className={`admin-main ${isSidebarCollapsed ? "collapsed" : ""}`}>
          {activeSection.section === "Dashboard" && <Dashboard />}
          {activeSection.section === "Manage Users" && <ManageUser />}
          {activeSection.section === "Add Account" && (
            <AddAccount
              roleFromSidebar={activeSection.role || "encoder"}
              onClose={handleCloseAddAccount} // ✅ pass onClose to AddAccount
            />
          )}
          {activeSection.section === "Research List" && <ResearchList activeSection={activeSection.role} />}
          {activeSection.section === "Notifications" && <Notifications />}
          {activeSection.section === "View Feedback" && <ViewFeedback />}
          {activeSection.section === "Account Logs" && <AccountLogs />}
        </main>
      </div>
    </div>
  );
}

export default AdminPanel;
