import React, { useState, useEffect } from 'react';  
import { useNavigate } from 'react-router-dom';
import './styles/adminSidebar.css';
import { getAllStudentRegistries, registerStudentId, updateStudentRegistry, deleteStudentRegistry } from '../../api/studentRegistryApi';
import { getAllPrograms } from '../../api/programApi';

function AdminSidebar({ isCollapsed, toggleSidebar, activeSection, onClick }) {
  const navigate = useNavigate();
  const [isAccountsOpen, setIsAccountsOpen] = useState(false);
  const [isResearchOpen, setIsResearchOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [selectedRole, setSelectedRole] = useState("");
  const [showStudentRegistryModal, setShowStudentRegistryModal] = useState(false);
  const [showRegisterStudentForm, setShowRegisterStudentForm] = useState(false);
  const [showEditStudentForm, setShowEditStudentForm] = useState(false);
  const [editingRegistry, setEditingRegistry] = useState(null);
  const [studentRegistries, setStudentRegistries] = useState([]);
  const [programOptions, setProgramOptions] = useState([]);
  const [formData, setFormData] = useState({
    studentId: "",
    program: ""
  });

  const handleLogout = async () => {
    const confirmLogout = window.confirm("Are you sure you want to log out?");
    if (!confirmLogout) return;
  
    const userId = localStorage.getItem("adminId"); // make sure you store this at login
  
    try {
      if (userId) {
        await fetch("http://localhost:5000/api/account-logs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            user_id: localStorage.getItem("adminId"),
            action: "logout",
            details: "logged out",
          }),
        });
      }
    } catch (error) {
      console.error("Logout log failed:", error);
    }
  
  
    localStorage.removeItem("token");
    localStorage.removeItem("adminId");
    localStorage.removeItem("adminFullName");
    localStorage.removeItem("adminProfilePic");
    navigate("/");
  };

  // Fetch student registries
  const fetchStudentRegistries = async () => {
    try {
      const res = await getAllStudentRegistries();
      if (res.data && res.data.success) {
        setStudentRegistries(res.data.registries || []);
      }
    } catch (err) {
      console.error("Failed to fetch student registries:", err);
    }
  };

  // Fetch programs
  const fetchPrograms = async () => {
    try {
      const res = await getAllPrograms();
      if (res.data && res.data.success && res.data.programs) {
        const dbPrograms = res.data.programs.map(p => ({
          name: p.program_name,
          description: p.program_description || p.program_name
        }));
        setProgramOptions(dbPrograms);
      }
    } catch (err) {
      console.error("Failed to fetch programs:", err);
    }
  };

  // Load data when student registry modal opens
  useEffect(() => {
    if (showStudentRegistryModal) {
      fetchStudentRegistries();
      fetchPrograms();
    }
  }, [showStudentRegistryModal]);

  // Format student ID input (0000-0000)
  const handleStudentIdChange = (e) => {
    let value = e.target.value.replace(/[^0-9-]/g, ''); // Only allow digits and hyphens
    
    // Auto-format to 0000-0000
    if (value.length <= 4) {
      // First part before hyphen
      setFormData(prev => ({ ...prev, studentId: value }));
    } else if (value.length === 5 && !value.includes('-')) {
      // Add hyphen after 4 digits
      setFormData(prev => ({ ...prev, studentId: value.slice(0, 4) + '-' + value.slice(4) }));
    } else if (value.length <= 9) {
      // After hyphen, limit to 4 more digits
      const parts = value.split('-');
      if (parts.length === 2 && parts[1].length <= 4) {
        setFormData(prev => ({ ...prev, studentId: value }));
      } else if (parts.length === 1 && value.length > 4) {
        setFormData(prev => ({ ...prev, studentId: value.slice(0, 4) + '-' + value.slice(4, 8) }));
      }
    }
  };

  // Handle register student ID submission
  const handleRegisterStudentId = async (e) => {
    e.preventDefault();
    
    // Validate format
    const studentIdPattern = /^\d{4}-\d{4}$/;
    if (!studentIdPattern.test(formData.studentId)) {
      alert("Student ID must be in format 0000-0000 (e.g., 2022-2020)");
      return;
    }

    if (!formData.program) {
      alert("Please select a program");
      return;
    }

    try {
      const res = await registerStudentId(formData.studentId, formData.program);
      if (res.data && res.data.success) {
        alert("Student ID registered successfully!");
        setFormData({ studentId: "", program: "" });
        setShowRegisterStudentForm(false);
        fetchStudentRegistries(); // Refresh the list
      } else {
        // Display the error message from the backend
        const errorMsg = res.data?.error || "Failed to register student ID";
        alert(errorMsg);
      }
    } catch (err) {
      console.error("Error registering student ID:", err);
      // Check if it's a duplicate error from the API response
      const errorMsg = err.response?.data?.error || err.message || "Failed to register student ID";
      alert(errorMsg);
    }
  };

  // Handle edit click
  const handleEditClick = (registry) => {
    setEditingRegistry(registry);
    setFormData({
      studentId: registry.studentId,
      program: registry.program || ""
    });
    setShowEditStudentForm(true);
  };

  // Handle update student ID submission
  const handleUpdateStudentId = async (e) => {
    e.preventDefault();
    
    if (!editingRegistry) return;
    
    // Validate format
    const studentIdPattern = /^\d{4}-\d{4}$/;
    if (!studentIdPattern.test(formData.studentId)) {
      alert("Student ID must be in format 0000-0000 (e.g., 2022-2020)");
      return;
    }

    if (!formData.program) {
      alert("Please select a program");
      return;
    }

    try {
      const res = await updateStudentRegistry(editingRegistry.id, formData.studentId, formData.program);
      if (res.data && res.data.success) {
        alert("Student ID updated successfully!");
        setFormData({ studentId: "", program: "" });
        setShowEditStudentForm(false);
        setEditingRegistry(null);
        fetchStudentRegistries(); // Refresh the list
      } else {
        const errorMsg = res.data?.error || "Failed to update student ID";
        alert(errorMsg);
      }
    } catch (err) {
      console.error("Error updating student ID:", err);
      const errorMsg = err.response?.data?.error || err.message || "Failed to update student ID";
      alert(errorMsg);
    }
  };

  // Handle delete
  const handleDeleteClick = async (registry) => {
    if (!window.confirm(`Are you sure you want to delete student ID ${registry.studentId}?`)) {
      return;
    }

    try {
      const res = await deleteStudentRegistry(registry.id);
      if (res.data && res.data.success) {
        alert("Student ID deleted successfully!");
        fetchStudentRegistries(); // Refresh the list
      } else {
        const errorMsg = res.data?.error || "Failed to delete student ID";
        alert(errorMsg);
      }
    } catch (err) {
      console.error("Error deleting student ID:", err);
      const errorMsg = err.response?.data?.error || err.message || "Failed to delete student ID";
      alert(errorMsg);
    }
  };

  return (
    <>
      <aside className={`admin-sidebar ${isCollapsed ? 'collapsed' : ''}`}>
        {/* Branding (toggle) */}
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

        <nav className="admin-sidebar-nav">
          <ul>
            {/* Dashboard */}
            <li className={activeSection === "Dashboard" ? "active" : ""}>
            <button onClick={() => onClick({ section: "Dashboard", role: null })}>
                <i className="fas fa-tachometer-alt"></i>
                {!isCollapsed && <span>Dashboard</span>}
              </button>
            </li>

            {/* Accounts */}
            <li className={`has-children ${isAccountsOpen ? 'open' : ''}`}>
              <button onClick={() => setIsAccountsOpen(v => !v)}>
                <i className="fas fa-users-cog"></i>
                {!isCollapsed && <span>Accounts</span>}
                {!isCollapsed && (
                  <i className={`fas fa-chevron-${isAccountsOpen ? 'down' : 'right'} caret`}></i>
                )}
              </button>
              {isAccountsOpen && !isCollapsed && (
                <ul className="submenu">
                  <li>
                    <button
                      className={
                        activeSection === 'Register' || activeSection === 'Add Account'
                          ? 'active-sub'
                          : ''
                      }
                      onClick={() => setShowRegisterModal(true)}
                    >
                      <i className="fas fa-user-plus"></i>
                      <span>Register</span>
                    </button>
                  </li>
                  <li>
                    <button 
                    className={activeSection === 'Manage Users' ? 'active-sub' : ''}
                    onClick={() => onClick({ section: 'Manage Users', role: null })}>
                      <i className="fas fa-user-cog"></i>
                      <span>Manage User</span>
                    </button>
                  </li>
                  <li>
                    <button
                      className={activeSection === 'Account Logs' ? 'active-sub' : ''}
                      onClick={() => onClick({ section: "Account Logs", role: null })}
                    >
                      <i className="fas fa-clipboard-list"></i>
                      <span>Account Logs</span>
                    </button>
                  </li>
                </ul>
              )}
            </li>

            {/* Research List */}
            <li className={`has-children ${isResearchOpen ? 'open' : ''}`}>
              <button onClick={() => setIsResearchOpen(v => !v)}>
                <i className="fas fa-book"></i>
                {!isCollapsed && <span>Research List</span>}
                {!isCollapsed && (
                  <i className={`fas fa-chevron-${isResearchOpen ? 'down' : 'right'} caret`}></i>
                )}
              </button>
              {isResearchOpen && !isCollapsed && (
                <ul className="submenu">
                  <li>
                    <button
                      className={activeSection === 'Capstone' ? 'active-sub' : ''}
                      onClick={() => onClick({ section: 'Research List', role: 'capstone' })}
                    >
                      <i className="fas fa-laptop-code"></i>
                      <span>Capstone</span>
                    </button>
                  </li>
                  <li>
                    <button
                      className={activeSection === 'Thesis' ? 'active-sub' : ''}
                      onClick={() => onClick({ section: 'Research List', role: 'thesis' })}
                    >
                      <i className="fas fa-file-alt"></i>
                      <span>Thesis</span>
                    </button>
                  </li>
                </ul>
              )}
            </li>

            {/* Settings */}
            <li className={`has-children ${isSettingsOpen ? 'open' : ''}`}>
              <button onClick={() => setIsSettingsOpen(v => !v)}>
                <i className="fas fa-cog"></i>
                {!isCollapsed && <span>Settings</span>}
                {!isCollapsed && (
                  <i className={`fas fa-chevron-${isSettingsOpen ? 'down' : 'right'} caret`}></i>
                )}
              </button>
              {isSettingsOpen && !isCollapsed && (
                <ul className="submenu">
                  <li>
                    <button onClick={handleLogout}>
                      <i className="fas fa-sign-out-alt"></i>
                      <span>Log out</span>
                    </button>
                  </li>
                </ul>
              )}
            </li>
          </ul>
        </nav>
      </aside>

    
      {(showRegisterModal || activeSection.section === "Register") && (
        <div className="modal-overlay">
          <div className="modal-content">
          <button 
          className="close-btn"
          onClick={() => {
            setShowRegisterModal(false);
            onClick({ section: "Dashboard", role: null });
          }}
          >×</button>

            
           
            
            <div className="role-options-vertical">
              <input
                type="radio"
                id="student"
                name="role"
                value="Student"
                checked={selectedRole === "Student"}
                onChange={() => setSelectedRole("Student")}
              />
              <label htmlFor="student" className="role-label">
                Student
              </label>

              <input
                type="radio"
                id="faculty"
                name="role"
                value="Faculty"
                checked={selectedRole === "Faculty"}
                onChange={() => setSelectedRole("Faculty")}
              />
              <label htmlFor="faculty" className="role-label">
                Faculty
              </label>

              <input
                type="radio"
                id="encoder"
                name="role"
                value="Encoder"
                checked={selectedRole === "Encoder"}
                onChange={() => setSelectedRole("Encoder")}
              />
              <label htmlFor="encoder" className="role-label">
                Encoder
              </label>
            </div>

            <div className="modal-actions">
              <button
                onClick={() => {
                  if (selectedRole) {
                    if (selectedRole === "Student") {
                      // Show student registry modal instead of AddAccount
                      setShowStudentRegistryModal(true);
                      setShowRegisterModal(false);
                    } else {
                      // For Faculty and Encoder, go to AddAccount as before
                      onClick({ section: "Add Account", role: selectedRole.toLowerCase() });
                      setShowRegisterModal(false);
                    }
                  }
                }}
                disabled={!selectedRole}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Student Registry Modal */}
      {showStudentRegistryModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ width: "600px", maxWidth: "90vw", maxHeight: "90vh", overflow: "visible" }}>
            <button 
              className="close-btn"
              onClick={() => {
                setShowStudentRegistryModal(false);
                setShowRegisterStudentForm(false);
                setShowEditStudentForm(false);
                setEditingRegistry(null);
                setFormData({ studentId: "", program: "" });
              }}
            >×</button>

            <h2 style={{ marginBottom: "1.5rem", color: "#1e3a8a" }}>Student ID Registration</h2>

            <div style={{ marginBottom: "1.5rem", width: "100%" }}>
              <button
                onClick={() => setShowRegisterStudentForm(true)}
                style={{
                  padding: "0.75rem 1.5rem",
                  backgroundColor: "#3b82f6",
                  color: "white",
                  border: "none",
                  borderRadius: "50px",
                  fontSize: "1rem",
                  fontWeight: "600",
                  cursor: "pointer",
                  transition: "background 0.2s ease"
                }}
                onMouseEnter={(e) => e.target.style.backgroundColor = "#2563eb"}
                onMouseLeave={(e) => e.target.style.backgroundColor = "#3b82f6"}
              >
                Register Student ID Number
              </button>
            </div>

            <div style={{ width: "100%" }}>
              <h3 style={{ marginBottom: "1rem", color: "#1e3a8a", fontSize: "1.1rem" }}>List of Student ID Numbers</h3>
              {studentRegistries.length === 0 ? (
                <p style={{ color: "#64748b", textAlign: "center", padding: "2rem" }}>No student IDs registered yet</p>
              ) : (
                <div 
                  className="student-registry-list"
                  style={{ 
                    maxHeight: "500px", 
                    overflowY: "auto",
                    overflowX: "hidden",
                    border: "1px solid #e2e8f0",
                    borderRadius: "8px",
                    padding: "0",
                    position: "relative"
                  }}
                >
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead style={{ 
                      position: "sticky", 
                      top: 0, 
                      backgroundColor: "#ffffff",
                      zIndex: 10,
                      boxShadow: "0 2px 4px rgba(0,0,0,0.05)"
                    }}>
                      <tr style={{ borderBottom: "2px solid #e2e8f0" }}>
                        <th style={{ padding: "0.75rem 1rem", textAlign: "center", color: "#1e3a8a", fontWeight: "600", backgroundColor: "#ffffff" }}>Student ID</th>
                        <th style={{ padding: "0.75rem 1rem", textAlign: "center", color: "#1e3a8a", fontWeight: "600", backgroundColor: "#ffffff" }}>Program</th>
                        <th style={{ padding: "0.75rem 1rem", textAlign: "center", color: "#1e3a8a", fontWeight: "600", backgroundColor: "#ffffff" }}>Registered At</th>
                        <th style={{ padding: "0.75rem 1rem", textAlign: "center", color: "#1e3a8a", fontWeight: "600", backgroundColor: "#ffffff" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {studentRegistries.map((registry) => (
                        <tr key={registry.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "0.75rem 1rem", color: "#334155", textAlign: "center" }}>{registry.studentId}</td>
                          <td style={{ padding: "0.75rem 1rem", color: "#334155", textAlign: "center" }}>{registry.program || "-"}</td>
                          <td style={{ padding: "0.75rem 1rem", color: "#64748b", fontSize: "0.9rem", textAlign: "center" }}>
                            {new Date(registry.registered_at).toLocaleDateString()}
                          </td>
                          <td style={{ padding: "0.75rem 1rem", textAlign: "center" }}>
                            <div style={{ display: "flex", gap: "0.5rem", justifyContent: "center" }}>
                              <button
                                onClick={() => handleEditClick(registry)}
                                style={{
                                  padding: "0.5rem 1rem",
                                  backgroundColor: "#f59e0b",
                                  color: "white",
                                  border: "none",
                                  borderRadius: "50px",
                                  fontSize: "0.85rem",
                                  fontWeight: "600",
                                  cursor: "pointer",
                                  transition: "background 0.2s ease"
                                }}
                                onMouseEnter={(e) => e.target.style.backgroundColor = "#d97706"}
                                onMouseLeave={(e) => e.target.style.backgroundColor = "#f59e0b"}
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => handleDeleteClick(registry)}
                                style={{
                                  padding: "0.5rem 1rem",
                                  backgroundColor: "#ef4444",
                                  color: "white",
                                  border: "none",
                                  borderRadius: "50px",
                                  fontSize: "0.85rem",
                                  fontWeight: "600",
                                  cursor: "pointer",
                                  transition: "background 0.2s ease"
                                }}
                                onMouseEnter={(e) => e.target.style.backgroundColor = "#dc2626"}
                                onMouseLeave={(e) => e.target.style.backgroundColor = "#ef4444"}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Register Student ID Form Modal */}
      {showRegisterStudentForm && (
        <div className="modal-overlay" style={{ zIndex: 3000 }}>
          <div className="modal-content" style={{ width: "450px", maxWidth: "90vw" }}>
            <button 
              className="close-btn"
              onClick={() => {
                setShowRegisterStudentForm(false);
                setFormData({ studentId: "", program: "" });
              }}
            >×</button>

            <h2 style={{ marginBottom: "1.5rem", color: "#1e3a8a" }}>Register Student ID Number</h2>

            <form onSubmit={handleRegisterStudentId}>
              <div style={{ marginBottom: "1.5rem", width: "100%", display: "flex", gap: "1rem", alignItems: "flex-end" }}>
                <div style={{ flex: 1 }}>
                  <label style={{ 
                    display: "block", 
                    marginBottom: "0.5rem", 
                    fontWeight: "600", 
                    color: "#334155" 
                  }}>
                    Student ID Number
                  </label>
                  <input
                    type="text"
                    value={formData.studentId}
                    onChange={handleStudentIdChange}
                    placeholder="0000-0000"
                    maxLength={9}
                    required
                    style={{
                      width: "100%",
                      padding: "0.75rem",
                      fontSize: "1rem",
                      border: "2px solid #e2e8f0",
                      borderRadius: "50px",
                      boxSizing: "border-box",
                      outline: "none",
                      transition: "border 0.3s ease"
                    }}
                    onFocus={(e) => e.target.style.borderColor = "#60a5fa"}
                    onBlur={(e) => e.target.style.borderColor = "#e2e8f0"}
                  />
                </div>

                <div style={{ flex: 1 }}>
                  <label style={{ 
                    display: "block", 
                    marginBottom: "0.5rem", 
                    fontWeight: "600", 
                    color: "#334155" 
                  }}>
                    Program
                  </label>
                  <select
                    value={formData.program}
                    onChange={(e) => setFormData(prev => ({ ...prev, program: e.target.value }))}
                    required
                    style={{
                      width: "100%",
                      padding: "0.75rem",
                      fontSize: "1rem",
                      border: "2px solid #e2e8f0",
                      borderRadius: "50px",
                      boxSizing: "border-box",
                      outline: "none",
                      cursor: "pointer",
                      transition: "border 0.3s ease"
                    }}
                    onFocus={(e) => e.target.style.borderColor = "#60a5fa"}
                    onBlur={(e) => e.target.style.borderColor = "#e2e8f0"}
                  >
                    <option value="">Select Program</option>
                    {programOptions.map((prog) => (
                      <option key={prog.name} value={prog.name}>
                        {prog.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: "flex", gap: "0.75rem", justifyContent: "flex-end", marginLeft: "auto", width: "fit-content" }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowRegisterStudentForm(false);
                    setFormData({ studentId: "", program: "" });
                  }}
                  style={{
                    padding: "0.75rem 1.5rem",
                    fontSize: "1rem",
                    fontWeight: "600",
                    color: "#64748b",
                    background: "#f1f5f9",
                    border: "none",
                    borderRadius: "8px",
                    cursor: "pointer",
                    transition: "background 0.2s ease"
                  }}
                  onMouseEnter={(e) => e.target.style.background = "#e2e8f0"}
                  onMouseLeave={(e) => e.target.style.background = "#f1f5f9"}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "0.75rem 1.5rem",
                    fontSize: "1rem",
                    fontWeight: "600",
                    color: "white",
                    background: "#3b82f6",
                    border: "none",
                    borderRadius: "8px",
                    cursor: "pointer",
                    transition: "background 0.2s ease"
                  }}
                  onMouseEnter={(e) => e.target.style.background = "#2563eb"}
                  onMouseLeave={(e) => e.target.style.background = "#3b82f6"}
                >
                  Register
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Student ID Form Modal */}
      {showEditStudentForm && editingRegistry && (
        <div className="modal-overlay" style={{ zIndex: 3000 }}>
          <div className="modal-content" style={{ width: "450px", maxWidth: "90vw" }}>
            <button 
              className="close-btn"
              onClick={() => {
                setShowEditStudentForm(false);
                setEditingRegistry(null);
                setFormData({ studentId: "", program: "" });
              }}
            >×</button>

            <h2 style={{ marginBottom: "1.5rem", color: "#1e3a8a" }}>Edit Student ID Number</h2>

            <form onSubmit={handleUpdateStudentId}>
              <div style={{ marginBottom: "1.5rem", width: "100%" }}>
                <label style={{ 
                  display: "block", 
                  marginBottom: "0.5rem", 
                  fontWeight: "600", 
                  color: "#334155" 
                }}>
                  Student ID Number
                </label>
                <input
                  type="text"
                  value={formData.studentId}
                  onChange={handleStudentIdChange}
                  placeholder="0000-0000"
                  maxLength={9}
                  required
                  style={{
                    width: "100%",
                    padding: "0.75rem",
                    fontSize: "1rem",
                    border: "2px solid #e2e8f0",
                    borderRadius: "8px",
                    boxSizing: "border-box",
                    outline: "none",
                    transition: "border 0.3s ease"
                  }}
                  onFocus={(e) => e.target.style.borderColor = "#60a5fa"}
                  onBlur={(e) => e.target.style.borderColor = "#e2e8f0"}
                />
              </div>

              <div style={{ marginBottom: "1.5rem", width: "100%" }}>
                <label style={{ 
                  display: "block", 
                  marginBottom: "0.5rem", 
                  fontWeight: "600", 
                  color: "#334155" 
                }}>
                  Program
                </label>
                <select
                  value={formData.program}
                  onChange={(e) => setFormData(prev => ({ ...prev, program: e.target.value }))}
                  required
                  style={{
                    width: "100%",
                    padding: "0.75rem",
                    fontSize: "1rem",
                    border: "2px solid #e2e8f0",
                    borderRadius: "8px",
                    boxSizing: "border-box",
                    outline: "none",
                    cursor: "pointer",
                    transition: "border 0.3s ease"
                  }}
                  onFocus={(e) => e.target.style.borderColor = "#60a5fa"}
                  onBlur={(e) => e.target.style.borderColor = "#e2e8f0"}
                >
                  <option value="">Select Program</option>
                  {programOptions.map((prog) => (
                    <option key={prog.name} value={prog.name}>
                      {prog.name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: "flex", gap: "0.75rem", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowEditStudentForm(false);
                    setEditingRegistry(null);
                    setFormData({ studentId: "", program: "" });
                  }}
                  style={{
                    padding: "0.75rem 1.5rem",
                    fontSize: "1rem",
                    fontWeight: "600",
                    color: "#64748b",
                    background: "#f1f5f9",
                    border: "none",
                    borderRadius: "8px",
                    cursor: "pointer",
                    transition: "background 0.2s ease"
                  }}
                  onMouseEnter={(e) => e.target.style.background = "#e2e8f0"}
                  onMouseLeave={(e) => e.target.style.background = "#f1f5f9"}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "0.75rem 1.5rem",
                    fontSize: "1rem",
                    fontWeight: "600",
                    color: "white",
                    background: "#3b82f6",
                    border: "none",
                    borderRadius: "8px",
                    cursor: "pointer",
                    transition: "background 0.2s ease"
                  }}
                  onMouseEnter={(e) => e.target.style.background = "#2563eb"}
                  onMouseLeave={(e) => e.target.style.background = "#3b82f6"}
                >
                  Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export default AdminSidebar;
