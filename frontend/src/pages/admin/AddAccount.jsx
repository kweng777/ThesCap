import React, { useState, useEffect } from "react";
import { unifiedSignup, updateUser, changePassword } from "../../api/authApi";
import { getAllPrograms, addProgram, deleteProgram } from "../../api/programApi";
import { FaEye, FaEyeSlash } from "react-icons/fa";
import "./styles/AddAccount.css";

export default function AddAccount({ roleFromSidebar = "encoder", onClose, user = null, onPasswordChanged = null }) {
  const isEditing = !!user;

  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    encoderId: "",
    userid: "",
    password: "",
    email: "",
    studentEmail: "",
    studentId: "",
    role: roleFromSidebar,
    program: "",
  });

  useEffect(() => {
    if (isEditing && user) {
      setFormData({
        firstName: user.firstName || "",
        lastName: user.lastName || "",
        encoderId: user.encoderId || "",
        userid: user.username || "",
        // Show hashed password for student/faculty when editing
        password: user.password || "",
        email: user.email || "",
        studentEmail: user.studentEmail || "",
        studentId: user.studentId || "",
        role: user.role || roleFromSidebar,
        program: user.program || "",
      });
    } else {
      setFormData({
        firstName: "",
        lastName: "",
        encoderId: "",
        userid: "",
        password: "",
        email: "",
        studentEmail: "",
        studentId: "",
        role: roleFromSidebar,
        program: "",
      });
    }
  }, [isEditing, user, roleFromSidebar]);

  const generateEncoderId = () => {
    const encoderId = "E" + Math.floor(100000 + Math.random() * 900000);
    setFormData((prev) => ({ ...prev, encoderId }));
  };

  const generateUsername = (roleType, idOrEmail = "") => {
    const { firstName, lastName } = formData;
    if (!firstName || !lastName) return "";
    const firstParts = firstName.trim().split(" ");
    const initials = firstParts.map((name) => name[0].toUpperCase()).join("");
    return `${initials}${lastName.toLowerCase()}@${idOrEmail}`;
  };


  // Only auto-generate username/password for new accounts (not when editing student/faculty)
  useEffect(() => {
    // Skip auto-generation if editing student or faculty - use values from database instead
    if (isEditing && (formData.role === "student" || formData.role === "faculty")) {
      return;
    }

    let idOrEmail = "";
    if (formData.role === "student") idOrEmail = formData.studentId;
    else if (formData.role === "faculty") idOrEmail = formData.email;
    else if (formData.role === "encoder") idOrEmail = formData.encoderId;
  
    if ((formData.firstName && formData.lastName) && idOrEmail) {
      const username = generateUsername(formData.role, idOrEmail);
      if (username) {
        setFormData((prev) => ({ ...prev, userid: username, password: username }));
      }
    }
  }, [
    isEditing,
    formData.firstName,
    formData.lastName,
    formData.studentId,
    formData.email,
    formData.encoderId,
    formData.role,
  ]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      // Validate student ID format when creating/updating student accounts
      if (formData.role === "student" && formData.studentId) {
        const studentIdPattern = /^\d{4}-\d{4}$/;
        if (!studentIdPattern.test(formData.studentId.trim())) {
          alert("Student ID must be in format 0000-0000 (e.g., 2022-2020)");
          return;
        }
      }

      if (isEditing) {

        const storedUser = localStorage.getItem("currentUser");
        const currentUser = storedUser ? JSON.parse(storedUser) : null; 

        if (!currentUser) {
          alert("Error: Logged-in user not found. Please log in again.");
          return;
        }

        // Don't update password here - password is changed via the modal
        await updateUser(user.userId, {
          firstName: formData.firstName,
          lastName: formData.lastName,
          username: formData.userid,
          password: null, // Password is changed separately via modal
          email: formData.email || null,
          studentId: formData.studentId || null,
          studentEmail: formData.studentEmail || null,
          encoderId: formData.encoderId || null,
          program: formData.program || null,
          profile_pic: null,
          role: formData.role,
          updatedBy: currentUser.userId
        });

        alert(`${formData.role} account updated successfully!`);
      } else {
        await unifiedSignup({
          role: formData.role,
          username: formData.userid,
          firstName: formData.firstName,
          lastName: formData.lastName,
          password: formData.password,
          email: formData.email || null,
          studentId: formData.studentId || null,
          studentEmail: formData.studentEmail || null,
          encoderId: formData.encoderId || null,
          program: formData.program || null,
          profile_pic: null,
        });
        alert(`${formData.role} account created successfully!`);
      }
      if (onClose) onClose();
    } catch (err) {
      console.error(err);
      const errorMessage = err?.response?.data?.error || "";
      if (errorMessage.includes("Duplicate entry") && errorMessage.includes("studentId")) {
        alert("Failed to update account. The Student ID is already in use.");
      } else if (errorMessage.includes("Duplicate entry") && errorMessage.includes("email")) {
        alert("Failed to update account. The Email address is already in use.");
      } else {
        alert(isEditing ? "Failed to update account." : "Failed to create account.");
      }
    }
  };

  const handleClose = () => {
    if (onClose) onClose();
  };

  // Handle password change from modal
  const handleAdminChangePassword = async () => {
    if (!user || !user.userId) return;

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
      await changePassword(user.userId, { newPassword: passwordData.newPassword });
      alert("Password changed successfully!");
      
      // Close modal and reset password data
      setPasswordData({
        newPassword: "",
        confirmPassword: "",
      });
      setShowChangePassword(false);
      setShowPasswordModal(false);
      
      // Notify parent to refresh user data
      if (onPasswordChanged) {
        onPasswordChanged();
      }
    } catch (err) {
      console.error("Error changing password:", err);
      alert(err.response?.data?.error || "Failed to change password.");
    }
  };

  const [programOptions, setProgramOptions] = useState([]);
  const [showProgramModal, setShowProgramModal] = useState(false);
  const [showDeleteProgramModal, setShowDeleteProgramModal] = useState(false);
  const [selectedProgramToDelete, setSelectedProgramToDelete] = useState("");
  const [newProgramName, setNewProgramName] = useState("");
  const [newProgramDescription, setNewProgramDescription] = useState("");
  
  // Password change modal state
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [passwordData, setPasswordData] = useState({
    newPassword: "",
    confirmPassword: "",
  });
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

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

  // Listen for localStorage changes to update program options when encoder adds programs
  useEffect(() => {
    const handleStorageChange = (e) => {
      if (e.key === "programOptions" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setProgramOptions(parsed);
        } catch (err) {
          console.error("Error parsing programOptions:", err);
        }
      }
    };
    
    window.addEventListener("storage", handleStorageChange);
    
    // Also check periodically for changes (since storage event only fires in other tabs)
    const interval = setInterval(() => {
      const stored = localStorage.getItem("programOptions");
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          setProgramOptions(prev => {
            const prevStr = JSON.stringify(prev);
            const newStr = JSON.stringify(parsed);
            if (prevStr !== newStr) {
              return parsed;
            }
            return prev;
          });
        } catch (err) {
          console.error("Failed to parse programOptions:", err);
        }
      }
    }, 1000);
    
    return () => {
      window.removeEventListener("storage", handleStorageChange);
      clearInterval(interval);
    };
  }, []);

  return (
    <div className="modal-overlay">
      <div className="add-account-form modal-content">
        <button className="close-btn" onClick={handleClose}>×</button>

        <h2>
          {isEditing
            ? `Edit ${formData.role.charAt(0).toUpperCase() + formData.role.slice(1)} Account`
            : `Create ${formData.role.charAt(0).toUpperCase() + formData.role.slice(1)} Account`}
        </h2>

        <form onSubmit={handleSubmit}>
          <div className="form-three-column">
            {/* LEFT COLUMN */}
            <div className="form-column">
              <label>First Name</label>
              <input type="text" name="firstName" value={formData.firstName} onChange={handleChange} required />

              {formData.role === "student" && (
                <>
                  <label>Student ID</label>
                  <input type="text" name="studentId" value={formData.studentId} onChange={handleChange} required />
                </>
              )}

              {formData.role === "faculty" && (
                <>
                  <label>Email</label>
                  <input type="email" name="email" value={formData.email} onChange={handleChange} required />
                </>
              )}

              {formData.role === "encoder" && (
                <>
                  <label>Encoder ID</label>
                  <input type="text" name="encoderId" value={formData.encoderId} readOnly />
                </>
              )}

              <label>Username</label>
              <input 
                type="text" 
                name="userid" 
                value={formData.userid || ""} 
                readOnly={formData.role === "encoder" || (!isEditing && (formData.role === "student" || formData.role === "faculty"))}
                onChange={handleChange}
              />
            </div>

            {/* MIDDLE COLUMN */}
            <div className="form-column">
              <label>Last Name</label>
              <input type="text" name="lastName" value={formData.lastName} onChange={handleChange} required />

              {formData.role === "student" && (
                <>
                  {isEditing && (
                    <>
                      <label>Student Email</label>
                      <input type="email" name="studentEmail" value={formData.studentEmail || ""} onChange={handleChange} required />
                      <label>Password</label>
                      <input
                        type="text"
                        name="password"
                        value={formData.password || ""}
                        readOnly
                        onClick={() => setShowPasswordModal(true)}
                        style={{ cursor: 'pointer' }}
                      />
                    </>
                  )}
                  {!isEditing && (
                    <>
                      <label>Student Email</label>
                      <input type="email" name="studentEmail" value={formData.studentEmail || ""} onChange={handleChange} required />
                    </>
                  )}
                </>
              )}

              {formData.role === "faculty" && isEditing && (
                <>
                  <label>Password</label>
                  <input
                    type="text"
                    name="password"
                    value={formData.password || ""}
                    readOnly
                    onClick={() => setShowPasswordModal(true)}
                    style={{ cursor: 'pointer' }}
                  />
                </>
              )}

              {formData.role === "encoder" && (
                <>
                  {!isEditing && (
                    <div className="with-button">
                      <button type="button" onClick={generateEncoderId}>Generate Encoder ID</button>
                    </div>
                  )}
                  <label>Password</label>
                  <input type="text" name="password" value={formData.password} onChange={handleChange} readOnly />
                </>
              )}

              {formData.role === "faculty" && isEditing && (
                <>
                  <label>Password</label>
                  <input
                    type="text"
                    name="password"
                    value={formData.password || ""}
                    readOnly
                    onClick={() => setShowPasswordModal(true)}
                    style={{ cursor: 'pointer' }}
                  />
                </>
              )}
            </div>

            {/* RIGHT COLUMN */}
            <div className="form-column profile-column">
              {(formData.role === "student" || formData.role === "faculty") && (
                <>
                  <label>Program</label>
                  <select 
                    name="program" 
                    value={formData.program || ""} 
                    onChange={(e) => {
                      if (e.target.value === "__add_program__") {
                        setShowProgramModal(true);
                        setFormData((prev) => ({ ...prev, program: "" }));
                      } else if (e.target.value === "__delete_program__") {
                        setShowDeleteProgramModal(true);
                        setFormData((prev) => ({ ...prev, program: "" }));
                      } else {
                        handleChange(e);
                      }
                    }} 
                    required
                  >
                    <option value="">Select Program</option>
                    <option value="__add_program__" style={{ fontWeight: '600', color: '#2563eb' }}>+ Add Program</option>
                    <option value="__delete_program__" style={{ fontWeight: '600', color: '#dc2626' }}>− Delete Program</option>
                    {programOptions.map((prog) => {
                      const programName = typeof prog === 'string' ? prog : prog.name;
                      return (
                        <option key={programName} value={programName}>{programName}</option>
                      );
                    })}
                  </select>
                </>
              )}
              <div className="profile-pic-placeholder" style={{ marginTop: '2rem' }}>
                <img src="/user.png" alt="Profile" />
              </div>
              <label style={{ marginTop: '1rem' }}>Role</label>
              <input type="text" name="role" value={formData.role} readOnly />
            </div>
          </div>

          <div className="create-btn-wrapper">
            <button type="submit" className="create-btn">
              {isEditing ? "Save Changes" : "Create Account"}
            </button>
          </div>
        </form>
      </div>

      {/* Add Program Modal */}
      {showProgramModal && (
        <div className="modal-overlay" style={{ zIndex: 1001 }}>
          <div className="modal-content" style={{ width: "450px", padding: "2rem", position: "relative", maxWidth: "90vw" }}>
            <button 
              className="close-btn" 
              onClick={() => {
                setShowProgramModal(false);
                setNewProgramName("");
                setNewProgramDescription("");
              }}
              style={{
                position: 'absolute',
                top: '18px',
                right: '18px',
                width: '32px',
                height: '32px',
                fontSize: '1.1rem'
              }}
            >×</button>
            <h3 style={{ 
              fontSize: '1.5rem', 
              fontWeight: '600', 
              color: '#1e293b', 
              marginBottom: '1.5rem',
              textAlign: 'center'
            }}>Create New Program</h3>
            <div style={{ width: '100%', marginBottom: '1rem' }}>
              <label style={{ 
                display: 'block', 
                marginBottom: '0.5rem', 
                fontSize: '0.95rem', 
                fontWeight: '600', 
                color: '#475569' 
              }}>
                Program Name
              </label>
              <input
                type="text"
                placeholder="Enter program name (e.g., BSIT)"
                value={newProgramName}
                onChange={(e) => setNewProgramName(e.target.value)}
                style={{
                  width: '100%',
                  height: '50px',
                  padding: '0.75rem 1rem',
                  fontSize: '1rem',
                  border: '2px solid #e2e8f0',
                  borderRadius: '12px',
                  boxSizing: 'border-box',
                  outline: 'none',
                  transition: 'all 0.3s ease',
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = '#60a5fa';
                  e.target.style.boxShadow = '0 0 0 3px rgba(96, 165, 250, 0.2)';
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = '#e2e8f0';
                  e.target.style.boxShadow = 'none';
                }}
              />
            </div>
            <div style={{ width: '100%', marginBottom: '1.5rem' }}>
              <label style={{ 
                display: 'block', 
                marginBottom: '0.5rem', 
                fontSize: '0.95rem', 
                fontWeight: '600', 
                color: '#475569' 
              }}>
                Program Description
              </label>
              <textarea
                placeholder="Enter full program description (e.g., Bachelor of Science in Information and Technology)"
                value={newProgramDescription}
                onChange={(e) => setNewProgramDescription(e.target.value)}
                rows={3}
                style={{
                  width: '100%',
                  padding: '0.75rem 1rem',
                  fontSize: '1rem',
                  border: '2px solid #e2e8f0',
                  borderRadius: '12px',
                  boxSizing: 'border-box',
                  outline: 'none',
                  resize: 'vertical',
                  transition: 'all 0.3s ease',
                  fontFamily: 'inherit',
                  lineHeight: '1.5',
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = '#60a5fa';
                  e.target.style.boxShadow = '0 0 0 3px rgba(96, 165, 250, 0.2)';
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = '#e2e8f0';
                  e.target.style.boxShadow = 'none';
                }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', width: '100%' }}>
              <button
                type="button"
                onClick={() => {
                  setShowProgramModal(false);
                  setNewProgramName("");
                  setNewProgramDescription("");
                }}
                style={{
                  padding: '0.75rem 1.5rem',
                  fontSize: '1rem',
                  fontWeight: '600',
                  color: '#64748b',
                  background: '#f1f5f9',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="create-btn"
                onClick={async () => {
                  const trimmed = newProgramName.trim();
                  const trimmedDesc = newProgramDescription.trim();
                  if (!trimmed) return alert("Please enter program name!");
                  
                  const token = localStorage.getItem("token");
                  if (!token) {
                    alert("Your session has expired. Please log in again.");
                    window.location.href = "/";
                    return;
                  }
                  
                  try {
                    const res = await addProgram(trimmed, trimmedDesc);
                    
                    if (res.data && res.data.success) {
                      const newProgram = {
                        name: res.data.program.program_name,
                        description: res.data.program.program_description
                      };
                      
                      const updatedPrograms = [...programOptions, newProgram];
                      setProgramOptions(updatedPrograms);
                      localStorage.setItem("programOptions", JSON.stringify(updatedPrograms));
                      
                      setFormData((prev) => ({ ...prev, program: trimmed }));
                      setNewProgramName("");
                      setNewProgramDescription("");
                      setShowProgramModal(false);
                      alert(`Program "${trimmed}" has been successfully created!`);
                    } else {
                      alert(res.data?.error || "Failed to create program");
                    }
                  } catch (err) {
                    console.error("Error adding program:", err);
                    const errorMsg = err.response?.data?.error || err.message || "Failed to create program";
                    alert(errorMsg);
                  }
                }}
              >
                Create Program
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Program Modal */}
      {showDeleteProgramModal && (
        <div className="modal-overlay" style={{ zIndex: 1001 }}>
          <div className="modal-content" style={{ width: "450px", padding: "2rem", position: "relative", maxWidth: "90vw" }}>
            <button 
              className="close-btn" 
              onClick={() => {
                setShowDeleteProgramModal(false);
                setSelectedProgramToDelete("");
              }}
              style={{
                position: 'absolute',
                top: '18px',
                right: '18px',
                width: '32px',
                height: '32px',
                fontSize: '1.1rem'
              }}
            >×</button>
            <h3 style={{ 
              fontSize: '1.5rem', 
              fontWeight: '600', 
              color: '#1e293b', 
              marginBottom: '1.5rem',
              textAlign: 'center'
            }}>Delete Program</h3>
            <div style={{ marginBottom: '1.5rem' }}>
              <label style={{ 
                display: 'block', 
                marginBottom: '0.5rem', 
                fontWeight: '500', 
                color: '#334155',
                fontSize: '0.95rem'
              }}>
                Select Program to Delete
              </label>
              <select
                value={selectedProgramToDelete}
                onChange={(e) => setSelectedProgramToDelete(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.75rem 1rem',
                  fontSize: '1rem',
                  border: '2px solid #e2e8f0',
                  borderRadius: '12px',
                  boxSizing: 'border-box',
                  outline: 'none',
                  transition: 'all 0.3s ease',
                  fontFamily: 'inherit',
                  cursor: 'pointer'
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = '#dc2626';
                  e.target.style.boxShadow = '0 0 0 3px rgba(220, 38, 38, 0.2)';
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = '#e2e8f0';
                  e.target.style.boxShadow = 'none';
                }}
              >
                <option value="">Select a program to delete</option>
                {programOptions.map((prog, idx) => {
                  const progName = typeof prog === 'string' ? prog : prog.name;
                  return (
                    <option key={idx} value={progName}>
                      {progName}
                    </option>
                  );
                })}
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', width: '100%' }}>
              <button
                type="button"
                onClick={() => {
                  setShowDeleteProgramModal(false);
                  setSelectedProgramToDelete("");
                }}
                style={{
                  padding: '0.75rem 1.5rem',
                  fontSize: '1rem',
                  fontWeight: '600',
                  color: '#64748b',
                  background: '#f1f5f9',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="create-btn"
                onClick={async () => {
                  if (!selectedProgramToDelete) {
                    return alert("Please select a program to delete!");
                  }
                  // Confirm deletion
                  if (!window.confirm(`Are you sure you want to delete "${selectedProgramToDelete}"? This action cannot be undone.`)) {
                    return;
                  }
                  
                  // Prevent deleting all programs
                  if (programOptions.length <= 1) {
                    alert("Cannot delete all programs! At least one program must remain.");
                    return;
                  }
                  
                  try {
                    const res = await deleteProgram(selectedProgramToDelete);
                    
                    if (res.data && res.data.success) {
                      // Remove the program from the list
                      const updatedPrograms = programOptions.filter(p => {
                        const pName = typeof p === 'string' ? p : p.name;
                        return pName !== selectedProgramToDelete;
                      });
                      
                      setProgramOptions(updatedPrograms);
                      localStorage.setItem("programOptions", JSON.stringify(updatedPrograms));
                      
                      // Clear form if the deleted program was selected
                      if (formData.program === selectedProgramToDelete) {
                        setFormData((prev) => ({ ...prev, program: "" }));
                      }
                      setSelectedProgramToDelete("");
                      setShowDeleteProgramModal(false);
                      alert(`Program "${selectedProgramToDelete}" has been successfully deleted!`);
                    } else {
                      alert(res.data?.error || "Failed to delete program");
                    }
                  } catch (err) {
                    console.error("Error deleting program:", err);
                    const errorMsg = err.response?.data?.error || err.message || "Failed to delete program";
                    alert(errorMsg);
                  }
                }}
                style={{
                  background: 'linear-gradient(145deg, #dc2626, #b91c1c)',
                  color: '#ffffff'
                }}
              >
                Delete Program
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Password Change Modal for Admin */}
      {showPasswordModal && isEditing && (formData.role === "student" || formData.role === "faculty") && (
        <div
          className="modal-overlay"
          style={{ zIndex: 1002 }}
          onClick={() => {
            setShowPasswordModal(false);
            setShowChangePassword(false);
            setPasswordData({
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
                  Update Password
                </button>
                <button
                  className="create-btn"
                  onClick={() => {
                    setShowPasswordModal(false);
                    setShowChangePassword(false);
                    setPasswordData({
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
                    onClick={handleAdminChangePassword}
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
    </div>
  );
}
