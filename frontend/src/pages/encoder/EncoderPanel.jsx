import React, { useState, useEffect, useRef, useMemo } from "react";
import EncoderSidebar from "./EncoderSidebar";
import EncoderHeader from "./EncoderHeader";
import "./styles/encoderPanel.css";
import axios from "axios";
import { getAllUsers } from "../../api/authApi";
import { getAllPrograms, addProgram, updateProgram, deleteProgram } from "../../api/programApi";
import { getAllResearchTypes, addResearchType, updateResearchType, deleteResearchType } from "../../api/researchTypeApi";
import { submitFeedback } from "../../api/feedbackApi";

function EncoderPanel() {
  const encoderHeaderRef = useRef(null);
  const [encoderId, setEncoderId] = useState("");
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(true);
  const [showDetails, setShowDetails] = useState(false);
  const [showArticle, setShowArticle] = useState(null);
  const [projectList, setProjectList] = useState([]);
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState(null);
  const [showProgramModal, setShowProgramModal] = useState(false);
  const [showDeleteProgramModal, setShowDeleteProgramModal] = useState(false);
  const [selectedProgramToDelete, setSelectedProgramToDelete] = useState("");
  const [newProgramName, setNewProgramName] = useState("");
  const [newProgramDescription, setNewProgramDescription] = useState("");
  const [newProgramResearchTypeIds, setNewProgramResearchTypeIds] = useState([]);
  const [programOptions, setProgramOptions] = useState([]);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showFeedbackSuggestionModal, setShowFeedbackSuggestionModal] = useState(false);
  const [feedbackForm, setFeedbackForm] = useState({ title: "", message: "" });
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [sortOption, setSortOption] = useState("default"); // "default", "program", "research_type", "a-z", "z-a"
  const [showProgramFilterModal, setShowProgramFilterModal] = useState(false);
  const [selectedProgramFilter, setSelectedProgramFilter] = useState(null); // null means no filter, or program name
  const [showResearchTypeFilterModal, setShowResearchTypeFilterModal] = useState(false);
  const [selectedResearchTypeFilter, setSelectedResearchTypeFilter] = useState(null); // null means no filter, or research type name
  const selectRef = useRef(null);
  const [showEditProgramModal, setShowEditProgramModal] = useState(false);
  const [selectedProgramToEdit, setSelectedProgramToEdit] = useState("");
  const [editProgramName, setEditProgramName] = useState("");
  const [editProgramDescription, setEditProgramDescription] = useState("");
  const [editProgramResearchTypeIds, setEditProgramResearchTypeIds] = useState([]);
  const [showSelectProgramModal, setShowSelectProgramModal] = useState(false);
  const [allProgramsFromDB, setAllProgramsFromDB] = useState([]);
  const [selectedProgram, setSelectedProgram] = useState(""); // Store selected program from modal
  const [researchTypeOptions, setResearchTypeOptions] = useState([]);
  const [showResearchTypeModal, setShowResearchTypeModal] = useState(false);
  const [showAddResearchTypeModal, setShowAddResearchTypeModal] = useState(false);
  const [showEditResearchTypeModal, setShowEditResearchTypeModal] = useState(false);
  const [showDeleteResearchTypeModal, setShowDeleteResearchTypeModal] = useState(false);
  const [newResearchTypeName, setNewResearchTypeName] = useState("");
  const [selectedResearchTypeToEdit, setSelectedResearchTypeToEdit] = useState("");
  const [editResearchTypeName, setEditResearchTypeName] = useState("");
  const [selectedResearchTypeToDelete, setSelectedResearchTypeToDelete] = useState("");
  const [showResearchTypeOptionsMenu, setShowResearchTypeOptionsMenu] = useState(false);

  const [formData, setFormData] = useState({
    title: "",
    author: "",
    published_date: "",
    program: "",
    research_type: "",
    keywords: "",
    abstract: "",
    rationale: "",
    objectives: "",
    scope: "",
    limitations: "",
  });

  const normalizeProgramFromDB = (program) => ({
    id: program.id,
    name: program.program_name || program.name,
    description: program.program_description || program.description || program.program_name || program.name,
    research_type_ids: Array.isArray(program.research_type_ids)
      ? program.research_type_ids.map((id) => Number(id)).filter(Boolean)
      : [],
    research_types: Array.isArray(program.research_types) ? program.research_types : []
  });

  const getResearchTypeNameById = (researchTypeId) => {
    const match = researchTypeOptions.find((rt) =>
      typeof rt !== 'string' && Number(rt.id) === Number(researchTypeId)
    );
    return match?.name || "";
  };

  const normalizeTitleForDuplicateCheck = (title) =>
    String(title || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/[''`"]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const getCurrentUser = () => {
    try {
      let user = null;
      // Prefer sessionStorage first
      const sessionUser = sessionStorage.getItem("currentUser");
      if (sessionUser) user = JSON.parse(sessionUser);
      // Fallback to localStorage
      if (!user) {
        const localUser = localStorage.getItem("currentUser");
        if (localUser) user = JSON.parse(localUser);
      }
      // Final fallback
      if (!user) {
        const user_id = Number(localStorage.getItem("userId")) || 34;
        const role = localStorage.getItem("role")?.toLowerCase() === "admin" ? "admin" : "encoder";
        return { user_id, role };
      }
      return {
        user_id: Number(user.id || user.user_id || 34),
        role: (user.role || "encoder").toLowerCase() === "admin" ? "admin" : "encoder",
      };
    } catch (err) {
      console.error("Error reading user info:", err);
      return { user_id: 34, role: "encoder" };
    }
  };

  // Function to get border color based on program
  const getProgramBorderColor = (program) => {
    const programUpper = program?.toUpperCase() || '';
    switch (programUpper) {
      case 'BSIT':
        return '#3b82f6'; // blue
      case 'BSCE':
        return '#FFB84D'; // orange
      case 'BSMATH':
        return '#7ED957'; // green
      case 'BSMRS':
        return '#7ED957'; // green
      case 'BSCRIM':
        return '#FF6B7A'; // red
      case 'BSAM':
        return '#f472b6'; // pink
      case 'BSBIO':
        return '#86efac'; // light green
      case 'BSED-TLE':
      case 'BSED TLE':
        return '#fbbf24'; // yellow
      case 'BITM':
        return '#9ca3af'; // gray
      case 'BSSW':
        return '#a16207'; // brown
      case 'BSBA':
        return '#800020'; // maroon
      default:
        return 'transparent'; // default transparent
    }
  };

  useEffect(() => {
    const fetchCurrentEncoder = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) return;
      try {
        const res = await getAllUsers();
        const user = res.data.find(
          (u) => parseInt(u.userId) === parseInt(userId)
        );
        if (!user) return;
        setEncoderId(user.encoderId || "");
      } catch (err) {
        console.error("Failed to fetch encoder info:", err);
      }
    };
    fetchCurrentEncoder();
  }, []);

  // Fetch programs from database on component mount
  useEffect(() => {
    const fetchProgramsFromDB = async () => {
      try {
        const res = await getAllPrograms();
        if (res.data && res.data.success && res.data.programs) {
          // Convert database format to frontend format
          const dbPrograms = res.data.programs.map(normalizeProgramFromDB);
          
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

  // Fetch research types from database
  useEffect(() => {
    const fetchResearchTypesFromDB = async () => {
      try {
        const res = await getAllResearchTypes();
        if (res.data && res.data.success && res.data.researchTypes) {
          const dbResearchTypes = res.data.researchTypes.map(rt => ({
            name: rt.type_name,
            id: rt.id
          }));
          setResearchTypeOptions(dbResearchTypes);
        } else {
          setResearchTypeOptions([]);
        }
      } catch (err) {
        console.error("Failed to fetch research types from database:", err);
        setResearchTypeOptions([]);
      }
    };

    // Always fetch research types (not just when program is selected)
    fetchResearchTypesFromDB();
  }, []);

  useEffect(() => {
    if (!showProgramModal) return;

    const fetchResearchTypesForProgramModal = async () => {
      try {
        const res = await getAllResearchTypes();
        if (res.data && res.data.success && res.data.researchTypes) {
          const dbResearchTypes = res.data.researchTypes.map(rt => ({
            name: rt.type_name,
            id: rt.id
          }));
          setResearchTypeOptions(dbResearchTypes);
        }
      } catch (err) {
        console.error("Failed to refresh research types for program modal:", err);
      }
    };

    fetchResearchTypesForProgramModal();
    const refreshInterval = setInterval(fetchResearchTypesForProgramModal, 5000);

    return () => clearInterval(refreshInterval);
  }, [showProgramModal]);

  useEffect(() => {
    if (!showEditProgramModal) return;

    const fetchResearchTypesForEditProgramModal = async () => {
      try {
        const res = await getAllResearchTypes();
        if (res.data && res.data.success && res.data.researchTypes) {
          const dbResearchTypes = res.data.researchTypes.map(rt => ({
            name: rt.type_name,
            id: rt.id
          }));
          setResearchTypeOptions(dbResearchTypes);
        }
      } catch (err) {
        console.error("Failed to refresh research types for edit program modal:", err);
      }
    };

    fetchResearchTypesForEditProgramModal();
    const refreshInterval = setInterval(fetchResearchTypesForEditProgramModal, 5000);

    return () => clearInterval(refreshInterval);
  }, [showEditProgramModal]);

  const selectedProgramDetails = useMemo(() => {
    if (!selectedProgram) return null;

    const fromOptions = programOptions.find((program) => {
      const programName = typeof program === 'string' ? program : program.name;
      return programName === selectedProgram;
    });

    if (fromOptions) {
      return typeof fromOptions === 'string' ? null : fromOptions;
    }

    const fromDB = allProgramsFromDB.find((program) => program.program_name === selectedProgram);
    return fromDB ? normalizeProgramFromDB(fromDB) : null;
  }, [selectedProgram, programOptions, allProgramsFromDB]);

  // Filter research types based on selected program
  const filteredResearchTypeOptions = useMemo(() => {
    if (!selectedProgram) {
      return [];
    }

    if (selectedProgramDetails?.research_type_ids?.length > 0) {
      const allowedIds = selectedProgramDetails.research_type_ids.map((id) => Number(id));
      return researchTypeOptions.filter(rt => {
        const rtId = typeof rt === 'string' ? null : Number(rt.id);
        return allowedIds.includes(rtId);
      });
    }

    const programUpper = selectedProgram.toUpperCase();
    const allowedTypes = [];

    // BSIT: only Capstone
    if (programUpper === 'BSIT') {
      allowedTypes.push('Capstone');
    }
    // BSBA: Thesis and Feasibility Study
    else if (programUpper === 'BSBA') {
      allowedTypes.push('Thesis', 'Feasibility Study');
    }
    // BSCE: Capstone, Thesis, and Feasibility Study
    else if (programUpper === 'BSCE') {
      allowedTypes.push('Capstone', 'Thesis', 'Feasibility Study');
    }
    // Other programs: Thesis and Feasibility Study
    else {
      allowedTypes.push('Thesis', 'Feasibility Study');
    }

    // Filter researchTypeOptions to only include allowed types
    return researchTypeOptions.filter(rt => {
      const rtName = typeof rt === 'string' ? rt : rt.name;
      return allowedTypes.some(allowed => 
        rtName.toLowerCase().trim() === allowed.toLowerCase().trim()
      );
    });
  }, [selectedProgram, selectedProgramDetails, researchTypeOptions]);

  // Clear research_type when program changes if it's not valid for the new program
  useEffect(() => {
    if (!selectedProgram) {
      // Clear research type when program is cleared
      if (formData.research_type) {
        setFormData((prev) => ({ ...prev, research_type: "" }));
      }
    } else if (formData.research_type) {
      // Check if current research type is valid for the selected program
      const currentResearchType = formData.research_type;
      const isValid = filteredResearchTypeOptions.some(rt => {
        const rtName = typeof rt === 'string' ? rt : rt.name;
        return rtName.toLowerCase().trim() === currentResearchType.toLowerCase().trim();
      });

      if (!isValid) {
        setFormData((prev) => ({ ...prev, research_type: "" }));
      }
    }
  }, [selectedProgram, filteredResearchTypeOptions]);

  // Close options menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (showResearchTypeOptionsMenu && !event.target.closest('.research-type-options-container')) {
        setShowResearchTypeOptionsMenu(false);
      }
    };

    if (showResearchTypeOptionsMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }
  }, [showResearchTypeOptionsMenu]);

  // Sync programOptions to localStorage whenever they change
  useEffect(() => {
    if (programOptions && programOptions.length > 0) {
      try {
        // Validate before saving
        const validPrograms = programOptions.filter(p => 
          p && typeof p === 'object' && p.name && typeof p.name === 'string'
        );
        if (validPrograms.length > 0) {
          localStorage.setItem("programOptions", JSON.stringify(validPrograms));
        }
      } catch (err) {
        console.error("Error saving programOptions to localStorage:", err);
      }
    }
  }, [programOptions]);

  useEffect(() => {
    const fetchProjects = async () => {
      try {
        if (showAnalytics) {
          // Fetch all projects for analytics
          const res = await axios.get("http://localhost:5000/api/projects/all");
          const projects = Array.isArray(res.data) ? res.data : [];
          console.log('📊 Fetched projects for analytics:', projects.length);
          if (projects.length > 0) {
            console.log('📊 Sample project:', {
              id: projects[0].id,
              title: projects[0].title,
              research_type_id: projects[0].research_type_id,
              research_type: projects[0].research_type,
              program: projects[0].program
            });
          }
          setProjectList(projects);
        } else if (selectedProgram) {
          // Fetch projects filtered by selected program
          const res = await axios.get("http://localhost:5000/api/projects/all");
          const allProjects = Array.isArray(res.data) ? res.data : [];
          const filteredProjects = allProjects.filter(p => 
            p.program && p.program.toLowerCase() === selectedProgram.toLowerCase()
          );
          setProjectList(filteredProjects);
        } else if (formData.research_type) {
          // Fetch projects filtered by research type
          const res = await axios.get("http://localhost:5000/api/projects", {
            params: { type: formData.research_type.toLowerCase() },
          });
          setProjectList(Array.isArray(res.data) ? res.data : []);
        } else {
          // Fetch all projects if no research type selected
          const res = await axios.get("http://localhost:5000/api/projects/all");
          const projects = Array.isArray(res.data) ? res.data : [];
          console.log('📊 Fetched all projects:', projects.length);
          if (projects.length > 0) {
            console.log('📊 Sample project:', {
              id: projects[0].id,
              title: projects[0].title,
              research_type_id: projects[0].research_type_id,
              research_type: projects[0].research_type,
              program: projects[0].program
            });
          }
          setProjectList(projects);
        }
      } catch (err) {
        console.error("Failed to fetch projects:", err);
        try {
          const resAlt = await axios.get("http://localhost:5000/api/projects/all");
          setProjectList(Array.isArray(resAlt.data) ? resAlt.data : []);
        } catch (err2) {
          console.error("Fallback fetch also failed:", err2);
        }
      }
    };
    fetchProjects();
  }, [showAnalytics, formData.research_type, selectedProgram]);

  const toggleSidebar = () => setIsCollapsed(!isCollapsed);

  const requiredLeftFields = ["research_type", "title", "author", "published_date", "keywords", "program"];
  const requiredDetailFields = ["abstract", "rationale", "objectives", "scope", "limitations"];

  const validateFields = (fields) => {
    const missing = fields.filter((field) => !String(formData[field] || "").trim());
    if (missing.length > 0) {
      const humanized = missing
        .map((field) =>
          field
            .replace(/_/g, " ")
            .replace(/\b\w/g, (c) => c.toUpperCase())
        )
        .join(", ");
      alert(`Please fill out the following required fields: ${humanized}.`);
      return false;
    }
    return true;
  };

  const handleSectionClick = (section) => {
    if (section === "Analytics") {
      setShowAnalytics(true);
      setSelectedProgram("");
      setFormData((prev) => ({ ...prev, program: "", research_type: "" }));
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    
    // Special handling for published_date to allow year-only input
    if (name === "published_date") {
      // Allow any combination of digits and hyphens while typing
      // Remove any non-digit characters except hyphens
      let cleanedValue = value.replace(/[^\d-]/g, '');
      
      // Prevent multiple consecutive hyphens
      cleanedValue = cleanedValue.replace(/--+/g, '-');
      
      // Prevent hyphen at the start
      if (cleanedValue.startsWith('-')) {
        cleanedValue = cleanedValue.substring(1);
      }
      
      // Limit length to prevent overly long inputs (max 10 for YYYY-MM-DD)
      if (cleanedValue.length > 10) {
        cleanedValue = cleanedValue.substring(0, 10);
      }
      
      // Always allow the cleaned value to be set (user can type freely)
      setFormData({ ...formData, [name]: cleanedValue });
      return;
    }
    
    // Default behavior for other fields
    setFormData({ ...formData, [name]: value });
  };

  const handleInsert = async () => {
    try {
      if (!validateFields(requiredLeftFields) || !validateFields(requiredDetailFields)) {
        return;
      }

      const { user_id, role } = getCurrentUser();
      const payload = { ...formData, research_type: formData.research_type, user_id, role };
      if (isEditing && editId) {
        // fetch the old project for comparison
        const oldProject = projectList.find((p) => p.id === editId);
        // update project
        const res = await axios.put(`http://localhost:5000/api/projects/${editId}`, payload);
        alert(res.data.message || "Project updated successfully!");
        // update list locally
        setProjectList((prev) =>
          prev.map((p) => (p.id === editId ? { ...p, ...payload } : p))
        );
        // ---------- 🛎️ Notification Logic ----------
        let notifTitle = "";
        if (oldProject.title !== payload.title) {
          notifTitle = `Changes applied to "${oldProject.title}" to "${payload.title}" by the encoder.`;
        } else if (oldProject.published_date !== payload.published_date) {
          notifTitle = `Changes applied to published date of "${oldProject.title}" by the encoder.`;
        } else if (oldProject.program !== payload.program) {
          notifTitle = `Changes applied to program of "${oldProject.title}" by the encoder.`;
        } else if (oldProject.keywords !== payload.keywords) {
          notifTitle = `Changes applied to keyword of "${oldProject.title}" by the encoder.`;
        } else if (oldProject.abstract !== payload.abstract) {
          notifTitle = `Abstract of "${oldProject.title}" was updated by the encoder.`;
        } else if (oldProject.objectives !== payload.objectives) {
          notifTitle = `Objectives of "${oldProject.title}" were updated by the encoder.`;
        } else if (oldProject.scope !== payload.scope) {
          notifTitle = `Scope of "${oldProject.title}" was updated by the encoder.`;
        } else if (oldProject.limitations !== payload.limitations) {
          notifTitle = `Limitations of "${oldProject.title}" were updated by the encoder.`;
        } else {
          notifTitle = `"${payload.title}" was updated by the encoder.`; 
        }
        try {
          // notify admin (with "by the encoder")
          await axios.post("http://localhost:5000/api/notifications", {
            user_id: payload.user_id,
            title: notifTitle,
            details: `${payload.title} - ${payload.project_type}`,
            project_id: editId,
            type: "edit",
            recipient_type: "admin",
          });
          // notify students and faculty (without "by the encoder")
          const cleanTitle = notifTitle.replace(" by the encoder.", ".");
          await axios.post("http://localhost:5000/api/notifications", {
            user_id: payload.user_id,
            title: cleanTitle,
            details: `${payload.title} - ${payload.project_type}`,
            project_id: editId,
            type: "edit",
            recipient_type: "student,faculty",
          });
        } catch (notifErr) {
          console.error("Failed to send notification:", notifErr);
        }
        // ---------- 🛎️ End Notification ----------
      } else {
        // insert new project
        const res = await axios.post("http://localhost:5000/api/projects", payload);
        const newProjectId = res.data.id;
        alert(res.data.message || "Project added successfully!");
        setProjectList((prev) => [...prev, { ...formData, research_type: formData.research_type }]);
        
        // Show feedback modal after 20 seconds
        setTimeout(() => {
          setShowFeedbackModal(true);
        }, 20000);
        
        // ---------- 🛎️ Notification Logic for New Title ----------
        try {
          // Notification for Student and Faculty
          await axios.post("http://localhost:5000/api/notifications", {
            title: `New title has been added: "${payload.title}". Check this out!`,
            type: payload.research_type?.toLowerCase() || "research",
            recipient_type: "student,faculty",
            user_id: user_id,
            project_id: newProjectId,
          });
          
          // Notification for Admin (different message)
          await axios.post("http://localhost:5000/api/notifications", {
            title: `Encoder has added a new title: "${payload.title}"`,
            type: payload.research_type?.toLowerCase() || "research",
            recipient_type: "admin",
            user_id: user_id,
            project_id: newProjectId,
          });
        } catch (notifErr) {
          console.error("Failed to create notification:", notifErr);
        }
        // ---------- 🛎️ End Notification ----------
      }
      // reset form
      setFormData((prev) => ({
        title: "",
        author: "",
        published_date: "",
        // Keep the previously selected program so encoders don't have to reselect
        program: prev.program,
        research_type: "",
        keywords: "",
        abstract: "",
        rationale: "",
        objectives: "",
        scope: "",
        limitations: "",
      }));
      setShowDetails(false);
      setIsEditing(false);
      setEditId(null);
    } catch (err) {
      console.error(err);
      // Handle duplicate title error specifically
      if (err.response && err.response.status === 400 && err.response.data?.error) {
        alert(err.response.data.error);
      } else {
        alert(err.response?.data?.error || "Failed to save project.");
      }
    }
  };

  const handleEdit = (project) => {
    setShowArticle(null);
    setFormData({
      title: project.title || "",
      author: project.author || "",
      published_date: project.published_date || "",
      program: project.program || "",
      keywords: project.keywords || "",
      abstract: project.abstract || "",
      rationale: project.rationale || "",
      objectives: project.objectives || "",
      scope: project.scope || "",
      limitations: project.limitations || "",
    });
    setIsEditing(true);
    setEditId(project.id);
    setShowDetails(false);
  };

  const handleDelete = async (id) => {
    const project = projectList.find((p) => p.id === id);
    if (!project) return alert("Project not found!");
    if (!window.confirm("Are you sure you want to delete this project?")) return;
    try {
      const { user_id, role } = getCurrentUser();
      await axios.delete(`http://localhost:5000/api/projects/${id}`, {
        data: { user_id, role },
      });
      setProjectList((prev) => prev.filter((p) => p.id !== id));
      alert("Project deleted successfully!");
    } catch (err) {
      console.error("Failed to delete project:", err);
      alert(err.response?.data?.error || "Failed to delete project.");
    }
  };

  const handleProgramAction = async (action) => {
    switch (action) {
      case "select":
        // Fetch all programs from database and display them
        try {
          const res = await getAllPrograms();
          if (res.data && res.data.success && res.data.programs) {
            setAllProgramsFromDB(res.data.programs);
            const dbPrograms = res.data.programs.map(normalizeProgramFromDB);
            setProgramOptions(dbPrograms);
            localStorage.setItem("programOptions", JSON.stringify(dbPrograms));
            setShowSelectProgramModal(true);
          } else {
            alert("Failed to fetch programs from database");
          }
        } catch (err) {
          console.error("Error fetching programs:", err);
          alert("Failed to fetch programs from database");
        }
        break;
      case "add":
        setShowProgramModal(true);
        break;
      case "edit":
        // Fetch programs from database to populate the dropdown
        try {
          const res = await getAllPrograms();
          if (res.data && res.data.success && res.data.programs) {
            const dbPrograms = res.data.programs.map(normalizeProgramFromDB);
            setProgramOptions(dbPrograms);
            localStorage.setItem("programOptions", JSON.stringify(dbPrograms));
          }
        } catch (err) {
          console.error("Error fetching programs for edit:", err);
        }
        setShowEditProgramModal(true);
        break;
      case "delete":
        // Fetch programs from database to populate the dropdown
        try {
          const res = await getAllPrograms();
          if (res.data && res.data.success && res.data.programs) {
            const dbPrograms = res.data.programs.map(normalizeProgramFromDB);
            setProgramOptions(dbPrograms);
            localStorage.setItem("programOptions", JSON.stringify(dbPrograms));
          }
        } catch (err) {
          console.error("Error fetching programs for delete:", err);
        }
        setShowDeleteProgramModal(true);
        break;
      default:
        break;
    }
  };

  const handleResearchTypeAction = async (action) => {
    switch (action) {
      case "select":
        // Fetch all research types from database and display them
        try {
          const res = await getAllResearchTypes();
          if (res.data && res.data.success && res.data.researchTypes) {
            setShowResearchTypeModal(true);
          } else {
            alert("Failed to fetch research types from database");
          }
        } catch (err) {
          console.error("Error fetching research types:", err);
          alert("Failed to fetch research types from database");
        }
        break;
      case "add":
        setShowAddResearchTypeModal(true);
        break;
      case "edit":
        setShowEditResearchTypeModal(true);
        break;
      case "delete":
        setShowDeleteResearchTypeModal(true);
        break;
      default:
        break;
    }
  };

  return (
    <div className={`encoder-panel ${showArticle ? "blurred-bg" : ""}`}>
      <EncoderSidebar
        isCollapsed={isCollapsed}
        toggleSidebar={toggleSidebar}
        activeSection={showAnalytics ? "Analytics" : ""}
        onClick={handleSectionClick}
        onProgramAction={handleProgramAction}
      />
      <EncoderHeader ref={encoderHeaderRef} isCollapsed={isCollapsed} />
      <main className={`encoder-content ${isCollapsed ? "collapsed" : ""}`}>
        <div className="center-container">
          {showAnalytics ? (
            <div style={{ display: 'flex', width: '100%', padding: '20px', paddingLeft: '200px', gap: '30px' }}>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '9px' }}>
                <div style={{ display: 'flex', gap: '50px', justifyContent: 'flex-start', marginLeft: '70px', marginTop: '40px'}}>
                  {/* Capstone Card */}
                  <div style={{ 
                    backgroundColor: '#e8dff5', 
                    borderRadius: '12px', 
                    padding: '30px', 
                    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                    textAlign: 'center',
                    width: '440px',
                    height: '150px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    alignItems: 'center'
                  }}>
                    <h3 style={{ fontSize: '20px', fontWeight: 'bold', marginBottom: '15px', color: '#5B4A6B' }}>
                      Capstone
                    </h3>
                    <div style={{ fontSize: '48px', fontWeight: 'bold', color: '#7B5A9B' }}>
                      {projectList.filter(p => {
                        const researchType = p.research_type || p.project_type || '';
                        return researchType.toLowerCase().trim() === 'capstone';
                      }).length}
                    </div>
                  </div>
                  {/* Thesis Card */}
                  <div style={{ 
                    backgroundColor: '#ffc09f', 
                    borderRadius: '12px', 
                    padding: '30px', 
                    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                    textAlign: 'center',
                    width: '440px',
                    height: '150px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    alignItems: 'center'
                  }}>
                    <h3 style={{ fontSize: '20px', fontWeight: 'bold', marginBottom: '20px', color: '#8B5A4A' }}>
                      Thesis
                    </h3>
                    <div style={{ fontSize: '48px', fontWeight: 'bold', color: '#C97A5F' }}>
                      {projectList.filter(p => {
                        const researchType = p.research_type || p.project_type || '';
                        return researchType.toLowerCase().trim() === 'thesis';
                      }).length}
                    </div>
                  </div>
                </div>
                {/* Bottom - Bar Graph */}
                <div style={{ backgroundColor: '#fff9e6', borderRadius: '12px', padding: '30px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)', width: '90%', marginLeft: '70px', marginTop: '26px', height: '325px', display: 'flex', flexDirection: 'column' }}>
                  <h3 style={{ marginBottom: '30px', fontSize: '18px', fontWeight: 'bold', textAlign: 'center' }}>
                    Number of Research Studies Across Programs
                  </h3>
                  <div style={{ position: 'relative', height: '150px', padding: '20px 40px 80px 40px' }}>
                    {/* Bar Graph Container */}
                    <div style={{ 
                      position: 'absolute', 
                      bottom: '0px',
                      left: '5px',
                      right: '40px',
                      top: '50px',
                      display: 'flex', 
                      alignItems: 'flex-end', 
                      justifyContent: 'flex-start', 
                      gap: '8px'
                    }}>
                      {(() => {
                        // Calculate program counts
                        const programCounts = {};
                        projectList.forEach(project => {
                          const program = project.program || 'Unknown';
                          programCounts[program] = (programCounts[program] || 0) + 1;
                        });
                        const programs = Object.keys(programCounts).sort();
                        const maxCount = Math.max(...Object.values(programCounts), 1);
                        // Y-axis scale fixed at 1000
                        const scaleMax = 1000;
                        // Color palette matching the reference
                        const colors = [
                          { gradient: 'linear-gradient(180deg, #7ed957 0%, #5cb83a 100%)', solid: '#7ed957' }, // Lime green
                          { gradient: 'linear-gradient(180deg, #2dd4bf 0%, #14b8a6 100%)', solid: '#2dd4bf' }, // Teal green
                          { gradient: 'linear-gradient(180deg, #60a5fa 0%, #3b82f6 100%)', solid: '#60a5fa' }, // Light blue
                          { gradient: 'linear-gradient(180deg, #4a90e2 0%, #2563eb 100%)', solid: '#4a90e2' }, // Medium blue
                          { gradient: 'linear-gradient(180deg, #3b82f6 0%, #1e40af 100%)', solid: '#3b82f6' }, // Darker blue
                          { gradient: 'linear-gradient(180deg, #a78bfa 0%, #8b5cf6 100%)', solid: '#a78bfa' }, // Purple
                          { gradient: 'linear-gradient(180deg, #f472b6 0%, #ec4899 100%)', solid: '#f472b6' }, // Pink
                          { gradient: 'linear-gradient(180deg, #fb923c 0%, #f97316 100%)', solid: '#fb923c' }, // Orange
                        ];
                        return (
                          <>
                            {/* Bars */}
                            {programs.map((program, index) => {
                              const count = programCounts[program];
                              const heightPercent = (count / scaleMax) * 100;
                              const colorIndex = index % colors.length;
                              const color = colors[colorIndex];
                        return (
                          <div key={program} style={{ 
                            flex: '0 0 auto',
                            width: '60px',
                            display: 'flex', 
                            flexDirection: 'column', 
                            alignItems: 'center', 
                            gap: '12px',
                            position: 'relative',
                            height: '100%',
                            justifyContent: 'flex-end'
                          }}>
                            {/* Circular value label at top */}
                            <div style={{
                              position: 'absolute',
                              top: `calc(${100 - heightPercent}% - 30px)`,
                              width: '50px',
                              height: '50px',
                              borderRadius: '50%',
                              backgroundColor: color.solid,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#fff',
                              fontSize: '14px',
                              fontWeight: 'bold',
                              boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                              zIndex: 10
                            }}>
                              {count}
                            </div>
                            {/* Bar */}
                            <div style={{ 
                              width: '100%', 
                              background: color.gradient,
                              height: `${heightPercent}%`,
                              minHeight: '30px',
                              borderRadius: '8px 8px 0 0',
                              transition: 'all 0.3s ease',
                              boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                              marginTop: '0px'
                            }}></div>
                            <div style={{ 
                              position: 'absolute',
                              bottom: '-30px',
                              left: '50%',
                              transform: 'translateX(-50%)',
                              fontSize: '15px', 
                              textAlign: 'center', 
                              wordBreak: 'break-word', 
                              fontWeight: '600',
                              color: color.solid,
                              lineHeight: '1.3',
                              width: '100%',
                              whiteSpace: 'nowrap'
                            }}>
                              {program}
                            </div>
                          </div>
                        );
                      })}
                        </>
                      );
                    })()}
                    </div>
                  </div>
                </div>
              </div>
              {/* Right Sidebar */}
              <div style={{ width: '300px', display: 'flex', flexDirection: 'column', gap: '20px', marginLeft: '20px' }}>
                {/* My Profile Section */}
                <div style={{ 
                  backgroundColor: '#D4E8FF', 
                  borderRadius: '12px', 
                  padding: '20px', 
                  boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                  marginTop: '30px'
                }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                    {/* Profile Picture */}
                    <div style={{ 
                      width: '80px', 
                      height: '80px', 
                      borderRadius: '50%', 
                      backgroundColor: '#e5e7eb',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden'
                    }}>
                      <img 
                        src={
                          localStorage.getItem("encoderProfilePic")
                            ? localStorage.getItem("encoderProfilePic").startsWith("http") || localStorage.getItem("encoderProfilePic").startsWith("blob:")
                              ? localStorage.getItem("encoderProfilePic")
                              : `http://localhost:5000${localStorage.getItem("encoderProfilePic")}`
                            : "/user.png"
                        }
                        alt="Profile"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    </div>
                    {/* Name */}
                    <p style={{ fontSize: '16px', fontWeight: '600', color: '#333', margin: 0 }}>
                      {localStorage.getItem("encoderFullName") || "Encoder"}
                    </p>
                    {/* Encoder ID */}
                    <p style={{ fontSize: '14px', color: '#666', margin: 0 }}>
                      ID: {encoderId || "N/A"}
                    </p>
                    {/* Edit Profile button */}
                    <div style={{ display: 'flex', justifyContent: 'center', width: '100%', marginTop: '10px' }}>
                      <button 
                        onClick={() => encoderHeaderRef.current?.openProfilePanel()}
                        style={{ 
                          background: 'linear-gradient(145deg, #7dd3fc 0%, #60a5fa 100%)',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '16px',
                          padding: '14px 42px',
                          fontSize: '1.1rem',
                          fontWeight: '500',
                          cursor: 'pointer',
                          transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                          boxShadow: '6px 6px 12px rgba(163, 177, 198, 0.5), -4px -4px 8px rgba(255, 255, 255, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.2)',
                          letterSpacing: '0.5px',
                          textShadow: '0 1px 2px rgba(0, 0, 0, 0.2)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px'
                        }}
                        onMouseEnter={(e) => {
                          e.target.style.background = 'linear-gradient(145deg, #60a5fa 0%, #3b82f6 100%)';
                          e.target.style.boxShadow = '4px 4px 8px rgba(163, 177, 198, 0.4), -2px -2px 4px rgba(255, 255, 255, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.3)';
                          e.target.style.transform = 'translateY(-1px)';
                        }}
                        onMouseLeave={(e) => {
                          e.target.style.background = 'linear-gradient(145deg, #7dd3fc 0%, #60a5fa 100%)';
                          e.target.style.boxShadow = '6px 6px 12px rgba(163, 177, 198, 0.5), -4px -4px 8px rgba(255, 255, 255, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.2)';
                          e.target.style.transform = 'translateY(0)';
                        }}
                        onMouseDown={(e) => {
                          e.target.style.boxShadow = 'inset 4px 4px 8px rgba(0, 0, 0, 0.2), inset -2px -2px 4px rgba(255, 255, 255, 0.1)';
                          e.target.style.transform = 'translateY(0)';
                        }}
                        onMouseUp={(e) => {
                          e.target.style.boxShadow = '4px 4px 8px rgba(163, 177, 198, 0.4), -2px -2px 4px rgba(255, 255, 255, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.3)';
                          e.target.style.transform = 'translateY(-1px)';
                        }}>
                        <i className="far fa-edit"></i>
                        Edit Profile
                      </button>
                    </div>
                  </div>
                </div>
                {/* Calendar Section */}
                <div style={{ 
                  backgroundColor: '#fce1e4', 
                  borderRadius: '12px', 
                  padding: '20px', 
                  boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                  height: '345px',
                  display: 'flex',
                  flexDirection: 'column',
                }}>
                  {(() => {
                    const today = new Date();
                    const currentMonth = today.getMonth();
                    const currentYear = today.getFullYear();
                    const currentDate = today.getDate();
                    // Get first day of month and number of days
                    const firstDay = new Date(currentYear, currentMonth, 1);
                    const lastDay = new Date(currentYear, currentMonth + 1, 0);
                    const daysInMonth = lastDay.getDate();
                    const startingDayOfWeek = firstDay.getDay();
                    // Get previous month's last days
                    const prevMonthLastDay = new Date(currentYear, currentMonth, 0).getDate();
                    const prevMonthDays = [];
                    for (let i = startingDayOfWeek - 1; i >= 0; i--) {
                      prevMonthDays.push(prevMonthLastDay - i);
                    }
                    // Get current month's days
                    const currentMonthDays = [];
                    for (let i = 1; i <= daysInMonth; i++) {
                      currentMonthDays.push(i);
                    }
                    // Get next month's first days
                    const totalCells = prevMonthDays.length + currentMonthDays.length;
                    const remainingCells = 42 - totalCells; // 6 rows * 7 days
                    const nextMonthDays = [];
                    for (let i = 1; i <= remainingCells; i++) {
                      nextMonthDays.push(i);
                    }
                    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
                    const dayLabels = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
                    return (
                      <>
                        {/* Month Header */}
                        <div style={{ textAlign: 'center', marginBottom: '20px', fontSize: '18px', fontWeight: '600', color: '#333' }}>
                          {monthNames[currentMonth]}
                        </div>
                        {/* Day Labels */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '8px', marginBottom: '12px' }}>
                          {dayLabels.map((day, idx) => (
                            <div key={idx} style={{ textAlign: 'center', fontSize: '12px', color: '#9ca3af', fontWeight: '500' }}>
                              {day}
                            </div>
                          ))}
                        </div>
                        {/* Calendar Grid */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '8px', flex: 1 }}>
                          {/* Previous Month Days */}
                          {prevMonthDays.map((day, idx) => (
                            <div key={`prev-${idx}`} style={{ 
                              textAlign: 'center', 
                              fontSize: '14px', 
                              color: '#d1d5db',
                              padding: '8px 0',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}>
                              {day}
                            </div>
                          ))}
                          {/* Current Month Days */}
                          {currentMonthDays.map((day) => {
                            const dayOfWeek = new Date(currentYear, currentMonth, day).getDay();
                            const isSunday = dayOfWeek === 0;
                            const isSelected = day === currentDate;
                            return (
                              <div key={day} style={{ 
                                textAlign: 'center', 
                                fontSize: '14px', 
                                color: isSunday ? '#ef4444' : (isSelected ? '#1f2937' : '#1f2937'),
                                padding: '8px 0',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: isSelected ? '#ffffff' : 'transparent',
                                borderRadius: isSelected ? '8px' : '0',
                                fontWeight: isSelected ? '600' : '400'
                              }}>
                                {day}
                              </div>
                            );
                          })}
                          {/* Next Month Days */}
                          {nextMonthDays.map((day, idx) => (
                            <div key={`next-${idx}`} style={{ 
                              textAlign: 'center', 
                              fontSize: '14px', 
                              color: '#d1d5db',
                              padding: '8px 0',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}>
                              {day}
                            </div>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          ) : (
          <div className="create-layout">
            <div className="left-box">
              {!showDetails ? (
                <>
                  <h2>RESEARCH DETAILS</h2>
                  {selectedProgram && (
                    <div style={{ 
                      padding: '0.75rem 1rem', 
                      marginBottom: '1rem',
                      background: 'linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%)',
                      borderRadius: '8px',
                      border: '2px solid #60a5fa',
                      fontSize: '1rem',
                      fontWeight: '600',
                      color: '#1e40af'
                    }}>
                      Program: {selectedProgram}
                    </div>
                  )}
                  <form className="left-form">
                      <div className="input-group">
                        <label>Research Type</label>
                            <div className="research-type-options-container" style={{ position: 'relative' }}>
                              <select
                              name="research_type"
                              value={formData.research_type}
                              onChange={(e) => {
                                if (e.target.value === "__options__") {
                                  setShowResearchTypeOptionsMenu(!showResearchTypeOptionsMenu);
                                  setFormData((prev) => ({ ...prev, research_type: "" }));
                                } else {
                                  setShowResearchTypeOptionsMenu(false);
                                  handleChange(e);
                                }
                              }}
                              className="program-dropdown enhanced-dropdown"
                              disabled={!selectedProgram}
                              >
                                <option value="">Select research type</option>
                                {filteredResearchTypeOptions.map((rt, idx) => (
                                  <option key={idx} value={typeof rt === 'string' ? rt : rt.name}>
                                    {typeof rt === 'string' ? rt : rt.name}
                                  </option>
                                ))}
                                <option value="__options__" style={{ fontWeight: '600', color: '#6b7280' }}>Options</option>
                              </select>
                              {showResearchTypeOptionsMenu && (
                                <div style={{
                                  position: 'absolute',
                                  top: '100%',
                                  left: 0,
                                  right: 0,
                                  marginTop: '4px',
                                  backgroundColor: '#fff',
                                  border: '1px solid #e5e7eb',
                                  borderRadius: '8px',
                                  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
                                  zIndex: 1000,
                                  overflow: 'hidden'
                                }}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleResearchTypeAction("add");
                                      setShowResearchTypeOptionsMenu(false);
                                      setFormData((prev) => ({ ...prev, research_type: "" }));
                                    }}
                                    style={{
                                      width: '100%',
                                      padding: '12px 16px',
                                      border: 'none',
                                      borderBottom: '1px solid #e5e7eb',
                                      backgroundColor: '#fff',
                                      textAlign: 'left',
                                      cursor: 'pointer',
                                      fontWeight: '600',
                                      color: '#2563eb',
                                      fontSize: '14px',
                                      transition: 'background-color 0.2s'
                                    }}
                                    onMouseEnter={(e) => e.target.style.backgroundColor = '#eff6ff'}
                                    onMouseLeave={(e) => e.target.style.backgroundColor = '#fff'}
                                  >
                                    Add Research Type
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleResearchTypeAction("edit");
                                      setShowResearchTypeOptionsMenu(false);
                                      setFormData((prev) => ({ ...prev, research_type: "" }));
                                    }}
                                    style={{
                                      width: '100%',
                                      padding: '12px 16px',
                                      border: 'none',
                                      borderBottom: '1px solid #e5e7eb',
                                      backgroundColor: '#fff',
                                      textAlign: 'left',
                                      cursor: 'pointer',
                                      fontWeight: '600',
                                      color: '#f59e0b',
                                      fontSize: '14px',
                                      transition: 'background-color 0.2s'
                                    }}
                                    onMouseEnter={(e) => e.target.style.backgroundColor = '#fffbeb'}
                                    onMouseLeave={(e) => e.target.style.backgroundColor = '#fff'}
                                  >
                                    Edit Research Type
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleResearchTypeAction("delete");
                                      setShowResearchTypeOptionsMenu(false);
                                      setFormData((prev) => ({ ...prev, research_type: "" }));
                                    }}
                                    style={{
                                      width: '100%',
                                      padding: '12px 16px',
                                      border: 'none',
                                      backgroundColor: '#fff',
                                      textAlign: 'left',
                                      cursor: 'pointer',
                                      fontWeight: '600',
                                      color: '#dc2626',
                                      fontSize: '14px',
                                      transition: 'background-color 0.2s'
                                    }}
                                    onMouseEnter={(e) => e.target.style.backgroundColor = '#fef2f2'}
                                    onMouseLeave={(e) => e.target.style.backgroundColor = '#fff'}
                                  >
                                    Delete Research Type
                                  </button>
                                </div>
                              )}
                            </div>
                      </div>
                    <div className="input-group">
                        <label>Title</label>
                        <input
                          type="text"
                          name="title"
                          placeholder="Enter title"
                          value={formData.title}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="input-group">
                        <label>Author</label>
                        <input
                          type="text"
                          name="author"
                          placeholder="Enter author"
                          value={formData.author}
                          onChange={handleChange}
                        />
                      </div>
                      <div className="input-group">
                        <label>
                        <span>Completed</span><br />
                        <span>Date</span>
                        </label>
                        <input
                          type="text"
                          name="published_date"
                          value={formData.published_date}
                          onChange={handleChange}
                          placeholder="YYYY or YYYY-MM-DD"
                          pattern="^(\\d{4}|\\d{4}-\\d{2}-\\d{2})$"
                          title="Enter year only (YYYY) or full date (YYYY-MM-DD)"
                        />
                      </div>
                    <div className="input-group">
                      <label>Keyword</label>
                      <input
                        type="text"
                        name="keywords"
                        placeholder="Enter keyword"
                        value={formData.keywords}
                        onChange={handleChange}
                      />
                    </div>
                    <button
                      type="button"
                      className="next-btn"
                      onClick={async () => {
                        if (validateFields(requiredLeftFields)) {
                          // Check for duplicate title
                          try {
                            const res = await axios.get("http://localhost:5000/api/projects/all");
                            const allProjects = Array.isArray(res.data) ? res.data : [];
                            const normalizedTitle = normalizeTitleForDuplicateCheck(formData.title);
                            const duplicateTitle = allProjects.find(p => 
                              p.title && normalizeTitleForDuplicateCheck(p.title) === normalizedTitle
                            );
                            
                            if (duplicateTitle) {
                              const duplicateProgram = duplicateTitle.program ? ` under ${duplicateTitle.program}` : "";
                              alert(`Title "${formData.title}" already exists${duplicateProgram} in the database. Please use a different title.`);
                              return;
                            }
                            
                            setShowDetails(true);
                          } catch (err) {
                            console.error("Error checking for duplicate title:", err);
                            // Allow proceeding if check fails
                            setShowDetails(true);
                          }
                        }
                      }}
                    >
                      Next
                    </button>
                  </form>
                </>
              ) : (
                <>
                <div className="details-header" style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                  <button className="close-btn left-close-btn" onClick={() => setShowDetails(false)}>✖</button>
                </div>
                <div className="details-grid merged-details-grid">
                  {["abstract", "rationale", "objectives", "scope", "limitations"].map((field) => (
                    <div className="detail-box" key={field}>
                      <label>{field.replace("_", " ").charAt(0).toUpperCase() + field.replace("_", " ").slice(1)}</label>
                      <textarea
                        name={field}
                        placeholder={`Enter ${field.replace("_", " ")}...`}
                        value={formData[field]}
                        onChange={handleChange}
                      ></textarea>
                    </div>
                  ))}
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "1.8rem" }}>
                 <button type="button" className="insert-btn" onClick={handleInsert}>
                  {isEditing ? "Save" : "Insert"}
                </button>
                </div>
              </>
            )}
              </div>
            <div className="right-side">
              <div className="list-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                  <h3 style={{ margin: 0 }}>Research List</h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label style={{ fontSize: '14px', color: '#666', fontWeight: '500' }}>Sort:</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <select
                        ref={selectRef}
                        value={sortOption}
                        onChange={(e) => {
                          const value = e.target.value;
                          setSortOption(value);
                          if (value === "program") {
                            // Always open modal immediately when "By Program" is selected
                            setShowProgramFilterModal(true);
                            setShowResearchTypeFilterModal(false); // Close research type modal if open
                            setSelectedResearchTypeFilter(null); // Clear research type filter
                          } else if (value === "research_type") {
                            // Always open modal immediately when "By Research Type" is selected
                            setShowResearchTypeFilterModal(true);
                            setShowProgramFilterModal(false); // Close program modal if open
                            setSelectedProgramFilter(null); // Clear program filter
                          } else {
                            // Clear both filters when switching to other sort options
                            setSelectedProgramFilter(null);
                            setSelectedResearchTypeFilter(null);
                            // Close both modals
                            setShowProgramFilterModal(false);
                            setShowResearchTypeFilterModal(false);
                          }
                        }}
                        onMouseDown={(e) => {
                          // When "program" or "research_type" is already selected, force onChange to fire
                          // by temporarily changing the value
                          if ((sortOption === "program" || sortOption === "research_type") && selectRef.current) {
                            // Store original value
                            const originalValue = selectRef.current.value;
                            
                            // Temporarily change to a different value to allow onChange to fire
                            selectRef.current.value = "default";
                            
                            // Change it back to original value which will trigger onChange
                            setTimeout(() => {
                              if (selectRef.current) {
                                selectRef.current.value = originalValue;
                                // Manually trigger onChange event
                                const changeEvent = new Event('change', { bubbles: true });
                                selectRef.current.dispatchEvent(changeEvent);
                              }
                            }, 0);
                          }
                        }}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '8px',
                          border: '1px solid #ddd',
                          fontSize: '14px',
                          backgroundColor: '#fff',
                          cursor: 'pointer',
                          outline: 'none',
                          minWidth: '120px'
                        }}
                        onFocus={(e) => e.target.style.borderColor = '#60a5fa'}
                        onBlur={(e) => e.target.style.borderColor = '#ddd'}
                      >
                        <option value="default">Default</option>
                        <option value="program">By Program{selectedProgramFilter ? ` (${selectedProgramFilter})` : ''}</option>
                        <option value="research_type">By Research Type{selectedResearchTypeFilter ? ` (${selectedResearchTypeFilter})` : ''}</option>
                        <option value="a-z">A-Z</option>
                        <option value="z-a">Z-A</option>
                      </select>
                    </div>
                  </div>
                </div>
                <ul>
                  {(() => {
                    const filteredList = projectList.filter(
                      (item) => {
                        // Filter by selected research type if research type filter is active
                        let matchesResearchType = true;
                        if (selectedResearchTypeFilter) {
                          // Check if item has research_type or project_type field
                          // Handle both string and object types
                          let itemResearchType = "";
                          if (item.research_type !== null && item.research_type !== undefined) {
                            itemResearchType = String(item.research_type).trim();
                          } else if (item.project_type !== null && item.project_type !== undefined) {
                            itemResearchType = String(item.project_type).trim();
                          }
                          
                          const filterType = String(selectedResearchTypeFilter).trim();
                          
                          // Debug: Log ALL items when filtering to see what's happening
                          console.log('🔍 Filter Debug:', {
                            title: item.title?.substring(0, 30) + '...',
                            itemResearchType: itemResearchType || 'NULL/EMPTY',
                            filterType,
                            raw_research_type: item.research_type,
                            raw_project_type: item.project_type,
                            research_type_id: item.research_type_id,
                            normalizedItem: itemResearchType ? itemResearchType.toLowerCase().trim() : 'EMPTY',
                            normalizedFilter: filterType.toLowerCase().trim(),
                            match: itemResearchType && itemResearchType.toLowerCase().trim() === filterType.toLowerCase().trim()
                          });
                          
                          if (!itemResearchType || itemResearchType === "" || itemResearchType === "null" || itemResearchType === "undefined") {
                            matchesResearchType = false;
                          } else {
                            // Case-insensitive comparison with trimmed values
                            const normalizedItemType = itemResearchType.toLowerCase().trim();
                            const normalizedFilterType = filterType.toLowerCase().trim();
                            matchesResearchType = normalizedItemType === normalizedFilterType;
                          }
                        }
                        
                        // Filter by selected program if program filter is active
                        if (selectedProgramFilter) {
                          const matchesProgram = item.program === selectedProgramFilter;
                          return matchesResearchType && matchesProgram;
                        }
                        
                        return matchesResearchType;
                      }
                    );
                    
                    if (filteredList.length === 0) {
                      return (
                        <li style={{ 
                          padding: '2rem', 
                          textAlign: 'center', 
                          color: '#666',
                          fontStyle: 'italic'
                        }}>
                          {selectedResearchTypeFilter 
                            ? `No research found for "${selectedResearchTypeFilter}"`
                            : selectedProgramFilter
                            ? `No research found for program "${selectedProgramFilter}"`
                            : "No research found"}
                        </li>
                      );
                    }
                    
                    return filteredList
                    .sort((a, b) => {
                      if (sortOption === "program") {
                        // Sort by program name (when program filter is active, they're all the same, but still sort)
                        const programA = (a.program || "").toUpperCase();
                        const programB = (b.program || "").toUpperCase();
                        return programA.localeCompare(programB);
                      } else if (sortOption === "a-z") {
                        // Sort by title A-Z
                        const titleA = (a.title || "").toUpperCase();
                        const titleB = (b.title || "").toUpperCase();
                        return titleA.localeCompare(titleB);
                      } else if (sortOption === "z-a") {
                        // Sort by title Z-A
                        const titleA = (a.title || "").toUpperCase();
                        const titleB = (b.title || "").toUpperCase();
                        return titleB.localeCompare(titleA);
                      } else if (sortOption === "research_type") {
                        // Sort by research type name
                        const researchTypeA = (a.research_type || a.project_type || "").toUpperCase();
                        const researchTypeB = (b.research_type || b.project_type || "").toUpperCase();
                        return researchTypeA.localeCompare(researchTypeB);
                      }
                      // Default: no sorting (original order)
                      return 0;
                    })
                    .map((item, index) => (
                      <li 
                        key={index} 
                        className="list-item" 
                        style={{ 
                          border: `2px solid ${getProgramBorderColor(item.program)}`
                        }}>
                        <div className="list-text">
                          <p className="title" onClick={() => setShowArticle(item)} style={{ cursor: 'pointer' }}>{item.title}</p>
                          <p className="program">{item.program}</p>
                        </div>
                        <div className="button-group" style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                          <button className="edit-btn" onClick={() => handleEdit(item)} style={{ marginLeft: '-10px', marginRight: '35px', marginTop: '-10px' }}>
                            <i className="far fa-edit"></i>
                          </button>
                          <button className="delete-btn" onClick={() => handleDelete(item.id)} >
                            <i className="fa fa-trash"></i>
                          </button>
                        </div>
                      </li>
                    ));
                  })()}
                </ul>
              </div>
            </div>
          </div>
          )}
        </div>
        {showArticle && (
          <div className="popup-overlay">
            <div className="popup-content" style={{ fontFamily: 'Arial, sans-serif', padding: '10px 40px 40px 40px', maxWidth: '8.5in', width: '95%', position: 'relative' }}>
              <button className="close-btn article-close-btn" onClick={() => setShowArticle(null)}>
                ✖
              </button>
              {/* Main Title - Arial 20pt, bold, centered */}
              <h1 style={{ 
                fontFamily: 'Arial, sans-serif', 
                fontSize: '20pt', 
                fontWeight: 'bold', 
                textAlign: 'center', 
                marginTop: '10px',
                marginBottom: '12px',
                lineHeight: '1.2'
              }}>
                {showArticle.title}
              </h1>
              {/* Author - Same font size as published date */}
              {showArticle.author && (
                <p style={{ 
                  fontFamily: 'Arial, sans-serif', 
                  fontSize: '12pt', 
                  fontWeight: 'normal',
                  textAlign: 'center',
                  margin: '0 0 8px 0'
                }}>
                  {showArticle.author}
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
                    const programName = showArticle.program;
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
                      const dateStr = showArticle.published_date ? String(showArticle.published_date).trim() : "";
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
                  {showArticle.abstract}
                </p>
              </div>
              {/* Two blank lines spacing */}
              <div style={{ height: '24px' }}></div>
              {/* Two-column layout for main content */}
              <div style={{ 
                display: 'grid', 
                gridTemplateColumns: '1fr 1fr', 
                gap: '20px',
                columnGap: '30px',
                marginTop: '20px'
              }}>
                {/* Left Column */}
                <div style={{ fontSize: '12pt', lineHeight: '1.5', fontFamily: 'Arial, sans-serif' }}>
                  <div style={{ marginBottom: '16px' }}>
                    <p style={{ margin: '0 0 8px 0', fontFamily: 'Arial, sans-serif', fontSize: '12pt' }}>
                      <strong>Keywords:</strong> {showArticle.keywords}
                    </p>
              </div>
                  {/* Rationale Section */}
                  {showArticle.rationale && (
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
                        {showArticle.rationale}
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
                      if (!showArticle.objectives) return null;
                      const text = showArticle.objectives;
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
                {/* Right Column */}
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
                      {showArticle.scope}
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
                      {showArticle.limitations}
                    </p>
              </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Program Filter Modal */}
        {showProgramFilterModal && (
          <div className="popup-overlay" onClick={() => {
            setShowProgramFilterModal(false);
            // Reset to default if no program is selected
            if (!selectedProgramFilter) {
              setSortOption("default");
            }
          }}>
            <div className="popup-content" style={{ width: "400px", padding: "2rem", position: "relative" }} onClick={(e) => e.stopPropagation()}>
              <button 
                className="close-btn modal-close-btn" 
                onClick={() => {
                  setShowProgramFilterModal(false);
                  // Reset to default if no program is selected
                  if (!selectedProgramFilter) {
                    setSortOption("default");
                  }
                }}
                style={{
                  position: 'absolute',
                  top: '18px',
                  right: '18px',
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  border: 'none',
                  backgroundColor: '#f3f4f6',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                  color: '#666',
                  transition: 'all 0.2s'
                }}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = '#e5e7eb';
                  e.target.style.color = '#333';
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = '#f3f4f6';
                  e.target.style.color = '#666';
                }}
              >
                ✖
              </button>
              <h2 style={{ marginTop: '0', marginBottom: '1.5rem', color: '#333', fontSize: '1.5rem' }}>
                Select Program
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '400px', overflowY: 'auto' }}>
                {/* All Programs Option */}
                <button
                  onClick={() => {
                    setSelectedProgramFilter(null);
                    setShowProgramFilterModal(false);
                  }}
                  style={{
                    padding: '12px 16px',
                    borderRadius: '8px',
                    border: selectedProgramFilter === null ? '2px solid #60a5fa' : '1px solid #ddd',
                    backgroundColor: selectedProgramFilter === null ? '#eff6ff' : '#fff',
                    cursor: 'pointer',
                    textAlign: 'left',
                    fontSize: '14px',
                    fontWeight: selectedProgramFilter === null ? '600' : '400',
                    color: selectedProgramFilter === null ? '#2563eb' : '#333',
                    transition: 'all 0.2s'
                  }}
                  onMouseEnter={(e) => {
                    if (selectedProgramFilter !== null) {
                      e.target.style.backgroundColor = '#f9fafb';
                      e.target.style.borderColor = '#60a5fa';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (selectedProgramFilter !== null) {
                      e.target.style.backgroundColor = '#fff';
                      e.target.style.borderColor = '#ddd';
                    }
                  }}
                >
                  All Programs
                </button>
                {/* Program Options */}
                {programOptions.length > 0 ? (
                  programOptions.map((prog, idx) => {
                    const programName = typeof prog === 'string' ? prog : prog.name;
                    const isSelected = selectedProgramFilter === programName;
                    return (
                      <button
                        key={idx}
                        onClick={() => {
                          setSelectedProgramFilter(programName);
                          setShowProgramFilterModal(false);
                        }}
                        style={{
                          padding: '12px 16px',
                          borderRadius: '8px',
                          border: isSelected ? '2px solid #60a5fa' : '1px solid #ddd',
                          backgroundColor: isSelected ? '#eff6ff' : '#fff',
                          cursor: 'pointer',
                          textAlign: 'left',
                          fontSize: '14px',
                          fontWeight: isSelected ? '600' : '400',
                          color: isSelected ? '#2563eb' : '#333',
                          transition: 'all 0.2s'
                        }}
                        onMouseEnter={(e) => {
                          if (!isSelected) {
                            e.target.style.backgroundColor = '#f9fafb';
                            e.target.style.borderColor = '#60a5fa';
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (!isSelected) {
                            e.target.style.backgroundColor = '#fff';
                            e.target.style.borderColor = '#ddd';
                          }
                        }}
                      >
                        {programName}
                      </button>
                    );
                  })
                ) : (
                  <p style={{ textAlign: 'center', color: '#666', padding: '20px' }}>
                    No programs available
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

{/* Research Type Filter Modal */}
{showResearchTypeFilterModal && (
      <div className="popup-overlay" onClick={() => {
        setShowResearchTypeFilterModal(false);
        setShowProgramFilterModal(false); // Close program modal if open
        // If no research type is selected, reset to default
        if (!selectedResearchTypeFilter) {
          setSortOption("default");
        }
      }}>
        <div className="popup-content" style={{ width: "400px", padding: "2rem", position: "relative" }} onClick={(e) => e.stopPropagation()}>
          <button 
            className="close-btn modal-close-btn" 
            onClick={() => {
              setShowResearchTypeFilterModal(false);
              setShowProgramFilterModal(false); // Close program modal if open
              // If no research type is selected, reset to default
              if (!selectedResearchTypeFilter) {
                setSortOption("default");
              }
            }}
        style={{
          position: 'absolute',
          top: '18px',
          right: '18px',
          width: '32px',
          height: '32px',
          borderRadius: '50%',
          border: 'none',
          backgroundColor: '#f3f4f6',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '18px',
          color: '#666',
          transition: 'all 0.2s'
        }}
        onMouseEnter={(e) => {
          e.target.style.backgroundColor = '#e5e7eb';
          e.target.style.color = '#333';
        }}
        onMouseLeave={(e) => {
          e.target.style.backgroundColor = '#f3f4f6';
          e.target.style.color = '#666';
        }}
      >
        ✖
      </button>
      <h2 style={{ marginTop: '0', marginBottom: '1.5rem', color: '#333', fontSize: '1.5rem' }}>
        Select Research Type
      </h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '400px', overflowY: 'auto' }}>
        {/* All Research Types Option */}
        <button
          onClick={() => {
            setSelectedResearchTypeFilter(null);
            setShowResearchTypeFilterModal(false);
            // Reset to default if no filter is selected
            setSortOption("default");
          }}
          style={{
            padding: '12px 16px',
            borderRadius: '8px',
            border: selectedResearchTypeFilter === null ? '2px solid #60a5fa' : '1px solid #ddd',
            backgroundColor: selectedResearchTypeFilter === null ? '#eff6ff' : '#fff',
            cursor: 'pointer',
            textAlign: 'left',
            fontSize: '14px',
            fontWeight: selectedResearchTypeFilter === null ? '600' : '400',
            color: selectedResearchTypeFilter === null ? '#2563eb' : '#333',
            transition: 'all 0.2s'
          }}
          onMouseEnter={(e) => {
            if (selectedResearchTypeFilter !== null) {
              e.target.style.backgroundColor = '#f9fafb';
              e.target.style.borderColor = '#60a5fa';
            }
          }}
          onMouseLeave={(e) => {
            if (selectedResearchTypeFilter !== null) {
              e.target.style.backgroundColor = '#fff';
              e.target.style.borderColor = '#ddd';
            }
          }}
        >
          All Research Types
        </button>
        {/* Research Type Options */}
        {researchTypeOptions.length > 0 ? (
          researchTypeOptions.map((rt, idx) => {
            const researchTypeName = typeof rt === 'string' ? rt : rt.name;
            const isSelected = selectedResearchTypeFilter === researchTypeName;
            return (
              <button
                key={idx}
                onClick={() => {
                  console.log('🎯 Selected Research Type Filter:', researchTypeName);
                  console.log('🎯 Current projectList length:', projectList.length);
                  if (projectList.length > 0) {
                    console.log('🎯 First project research_type:', projectList[0].research_type);
                    console.log('🎯 First project research_type_id:', projectList[0].research_type_id);
                  }
                  setSelectedResearchTypeFilter(researchTypeName);
                  setShowResearchTypeFilterModal(false);
                }}
                style={{
                  padding: '12px 16px',
                  borderRadius: '8px',
                  border: isSelected ? '2px solid #60a5fa' : '1px solid #ddd',
                  backgroundColor: isSelected ? '#eff6ff' : '#fff',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontSize: '14px',
                  fontWeight: isSelected ? '600' : '400',
                  color: isSelected ? '#2563eb' : '#333',
                  transition: 'all 0.2s'
                }}
                onMouseEnter={(e) => {
                  if (!isSelected) {
                    e.target.style.backgroundColor = '#f9fafb';
                    e.target.style.borderColor = '#60a5fa';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) {
                    e.target.style.backgroundColor = '#fff';
                    e.target.style.borderColor = '#ddd';
                  }
                }}
              >
                {researchTypeName}
              </button>
            );
          })
        ) : (
          <p style={{ textAlign: 'center', color: '#666', padding: '20px' }}>
            No research types available
          </p>
        )}
      </div>
    </div>
  </div>
)}

{/* Select Program Modal - Display all programs from database */}
{showSelectProgramModal && (
  <div className="program-modal-overlay" onClick={() => setShowSelectProgramModal(false)}>
    <div className="program-modal-content" style={{ height: "450px", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
      <button 
        className="program-modal-close" 
        onClick={() => setShowSelectProgramModal(false)}
      >✕</button>
      <h3 style={{ 
        fontSize: '1.5rem', 
        fontWeight: '600', 
        color: '#1e293b', 
        marginBottom: '1.5rem',
        textAlign: 'center'
      }}>Select Program</h3>
      {allProgramsFromDB.length > 0 ? (
        <div className="program-modal-options" style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem', alignItems: 'center' }}>
          {allProgramsFromDB.map((program, idx) => (
            <button
              key={program.id || idx}
              onClick={() => {
                setSelectedProgram(program.program_name);
                setFormData((prev) => ({ ...prev, program: program.program_name }));
                setShowSelectProgramModal(false);
                // Navigate to create layout
                setShowAnalytics(false);
              }}
              className="program-option-btn select"
              style={{
                width: '70%',
                padding: '1.3rem 1.5rem',
                fontSize: '1.3rem',
                fontWeight: '600'
              }}
            >
              {program.program_name}
            </button>
          ))}
        </div>
      ) : (
        <div style={{ 
          textAlign: 'center', 
          padding: '2rem',
          color: '#64748b'
        }}>
          No programs found in the database.
        </div>
      )}
    </div>
  </div>
)}

{showProgramModal && (
  <div className="popup-overlay">
    <div className="popup-content enhanced-modal" style={{ width: "450px", padding: "2rem", position: "relative" }}>
      <button 
        className="close-btn modal-close-btn" 
        onClick={() => {
          setShowProgramModal(false);
          setNewProgramName("");
          setNewProgramDescription("");
          setNewProgramResearchTypeIds([]);
        }}
        style={{
          position: 'absolute',
          top: '18px',
          right: '18px',
          width: '32px',
          height: '32px',
          fontSize: '1.1rem'
        }}
      >✖</button>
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
            background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
            boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)'
          }}
          onFocus={(e) => {
            e.target.style.borderColor = '#60a5fa';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9), 0 0 0 3px rgba(96, 165, 250, 0.2)';
          }}
          onBlur={(e) => {
            e.target.style.borderColor = '#e2e8f0';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)';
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
            fontFamily: 'Arial, sans-serif',
            lineHeight: '1.5',
            background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
            boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)'
          }}
          onFocus={(e) => {
            e.target.style.borderColor = '#60a5fa';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9), 0 0 0 3px rgba(96, 165, 250, 0.2)';
          }}
          onBlur={(e) => {
            e.target.style.borderColor = '#e2e8f0';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)';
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
          Research Type
        </label>
        <div
          style={{
            width: '100%',
            minHeight: '50px',
            padding: '0.55rem',
            border: '2px solid #e2e8f0',
            borderRadius: '12px',
            boxSizing: 'border-box',
            transition: 'all 0.3s ease',
            background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
            boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.5rem',
            alignItems: 'center'
          }}
        >
          {researchTypeOptions.length > 0 ? (
            researchTypeOptions.map((rt, idx) => {
              const rtName = typeof rt === 'string' ? rt : rt.name;
              const rtId = typeof rt === 'string' ? null : Number(rt.id);
              const isSelected = newProgramResearchTypeIds.includes(rtId);
              return (
                <button
                  key={(typeof rt === 'string' ? rt : rt.id) || idx}
                  type="button"
                  onClick={() => {
                    if (!rtId) return;
                    setNewProgramResearchTypeIds((prev) =>
                      prev.includes(rtId)
                        ? prev.filter((id) => id !== rtId)
                        : [...prev, rtId]
                    );
                  }}
                  style={{
                    padding: '0.55rem 1rem',
                    borderRadius: '999px',
                    border: isSelected ? '2px solid #2563eb' : '2px solid #cbd5e1',
                    background: isSelected ? 'linear-gradient(145deg, #3b82f6, #2563eb)' : '#ffffff',
                    color: isSelected ? '#ffffff' : '#475569',
                    fontSize: '0.9rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    boxShadow: isSelected ? '0 4px 12px rgba(37, 99, 235, 0.22)' : '0 2px 6px rgba(15, 23, 42, 0.08)'
                  }}
                >
                  {rtName}
                </button>
              );
            })
          ) : (
            <span style={{ color: '#64748b', fontSize: '0.95rem', padding: '0.35rem 0.45rem' }}>
              No research types available
            </span>
          )}
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', width: '100%' }}>
      <button
        type="button"
        className="create-btn next-btn"
        onClick={async () => {
          const trimmed = newProgramName.trim();
          const trimmedDesc = newProgramDescription.trim();
          if (!trimmed) return alert("Please enter program name!");
          
          // Check if token exists before making the request
          const token = localStorage.getItem("token");
          if (!token) {
            alert("Your session has expired. Please log in again.");
            window.location.href = "/";
            return;
          }
          
          try {
            // Add program to database via API
            const res = await addProgram(
              trimmed,
              trimmedDesc,
              newProgramResearchTypeIds
            );
            
            if (res.data && res.data.success) {
              // Refresh programs from database
              const programsRes = await getAllPrograms();
              if (programsRes.data && programsRes.data.success && programsRes.data.programs) {
                const dbPrograms = programsRes.data.programs.map(normalizeProgramFromDB);
                setProgramOptions(dbPrograms);
                localStorage.setItem("programOptions", JSON.stringify(dbPrograms));
              }
              
              setFormData((prev) => ({
                ...prev,
                program: trimmed,
                research_type: newProgramResearchTypeIds.length === 1 ? getResearchTypeNameById(newProgramResearchTypeIds[0]) : prev.research_type
              }));
              setSelectedProgram(trimmed);
              setNewProgramName("");
              setNewProgramDescription("");
              setNewProgramResearchTypeIds([]);
              setShowProgramModal(false);
              alert(`Program "${trimmed}" has been successfully created!`);
            } else {
              alert(res.data?.error || "Failed to create program");
            }
          } catch (err) {
            console.error("Error adding program:", err);
            const errorMsg = err.response?.data?.error || err.message || "Failed to create program";
            
            // Handle token expiration specifically
            if (errorMsg.includes("token") || errorMsg.includes("expired") || errorMsg.includes("Invalid")) {
              alert("Your session has expired. Please log in again.");
              window.location.href = "/";
            } else {
              alert(errorMsg);
            }
          }
        }}
      >
        Create
      </button>
      </div>
    </div>
  </div>
)}
{showDeleteProgramModal && (
  <div className="popup-overlay">
    <div className="popup-content enhanced-modal" style={{ width: "450px", padding: "2rem", position: "relative" }}>
      <button 
        className="close-btn modal-close-btn" 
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
      >✖</button>
      <h3 style={{ 
        fontSize: '1.5rem', 
        fontWeight: '600', 
        color: '#1e293b', 
        marginBottom: '1.5rem',
        textAlign: 'center'
      }}>Delete Program</h3>
      <div style={{ marginBottom: '1.5rem' }}>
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
            fontFamily: 'Arial, sans-serif',
            background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
            boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)',
            cursor: 'pointer'
          }}
          onFocus={(e) => {
            e.target.style.borderColor = '#dc2626';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9), 0 0 0 3px rgba(220, 38, 38, 0.2)';
          }}
          onBlur={(e) => {
            e.target.style.borderColor = '#e2e8f0';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)';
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
          className="create-btn next-btn"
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
              // Delete program from database via API
              const res = await deleteProgram(selectedProgramToDelete);
              
              if (res.data && res.data.success) {
                // Refresh programs from database
                const programsRes = await getAllPrograms();
                if (programsRes.data && programsRes.data.success && programsRes.data.programs) {
                  const dbPrograms = programsRes.data.programs.map(normalizeProgramFromDB);
                  setProgramOptions(dbPrograms);
                  localStorage.setItem("programOptions", JSON.stringify(dbPrograms));
                }
                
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
          Delete
        </button>
      </div>
    </div>
  </div>
)}

{/* Edit Program Modal */}
{showEditProgramModal && (
  <div className="popup-overlay">
    <div className="popup-content enhanced-modal" style={{ width: "450px", padding: "2rem", position: "relative" }}>
      <button 
        className="close-btn modal-close-btn" 
        onClick={() => {
          setShowEditProgramModal(false);
          setSelectedProgramToEdit("");
          setEditProgramName("");
          setEditProgramDescription("");
          setEditProgramResearchTypeIds([]);
        }}
        style={{
          position: 'absolute',
          top: '18px',
          right: '18px',
          width: '32px',
          height: '32px',
          fontSize: '1.1rem'
        }}
      >✖</button>
      <h3 style={{ 
        fontSize: '1.5rem', 
        fontWeight: '600', 
        color: '#1e293b', 
        marginBottom: '1.5rem',
        textAlign: 'center'
      }}>Edit Program</h3>
      <div style={{ marginBottom: '1.5rem' }}>
        <select
          value={selectedProgramToEdit}
          onChange={(e) => {
            const selected = e.target.value;
            setSelectedProgramToEdit(selected);
            setEditProgramResearchTypeIds([]);
            // Find the program and populate edit fields
            const program = programOptions.find(p => {
              const pName = typeof p === 'string' ? p : p.name;
              return pName === selected;
            });
            if (program) {
              setEditProgramName(typeof program === 'string' ? program : program.name || "");
              setEditProgramDescription(typeof program === 'string' ? "" : program.description || "");
              if (typeof program !== 'string' && Array.isArray(program.research_types)) {
                setEditProgramResearchTypeIds(
                  program.research_types
                    .map((rt) => Number(rt.id))
                    .filter(Boolean)
                );
              }
            }
          }}
          style={{
            width: '100%',
            padding: '0.75rem 1rem',
            fontSize: '1rem',
            border: '2px solid #e2e8f0',
            borderRadius: '12px',
            boxSizing: 'border-box',
            outline: 'none',
            transition: 'all 0.3s ease',
            fontFamily: 'Arial, sans-serif',
            background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
            boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)',
            cursor: 'pointer'
          }}
          onFocus={(e) => {
            e.target.style.borderColor = '#60a5fa';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9), 0 0 0 3px rgba(96, 165, 250, 0.2)';
          }}
          onBlur={(e) => {
            e.target.style.borderColor = '#e2e8f0';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)';
          }}
        >
          <option value="">Select a program to edit</option>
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
      {selectedProgramToEdit && (
        <>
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
              value={editProgramName}
              onChange={(e) => setEditProgramName(e.target.value)}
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
                background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
                boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)'
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#60a5fa';
                e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9), 0 0 0 3px rgba(96, 165, 250, 0.2)';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = '#e2e8f0';
                e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)';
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
              placeholder="Enter full program description"
              value={editProgramDescription}
              onChange={(e) => setEditProgramDescription(e.target.value)}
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
                fontFamily: 'Arial, sans-serif',
                lineHeight: '1.5',
                background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
                boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)'
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#60a5fa';
                e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9), 0 0 0 3px rgba(96, 165, 250, 0.2)';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = '#e2e8f0';
                e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)';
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
              Research Type
            </label>
            <div
              style={{
                width: '100%',
                minHeight: '50px',
                padding: '0.55rem',
                border: '2px solid #e2e8f0',
                borderRadius: '12px',
                boxSizing: 'border-box',
                transition: 'all 0.3s ease',
                background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
                boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.5rem',
                alignItems: 'center'
              }}
            >
              {researchTypeOptions.length > 0 ? (
                researchTypeOptions.map((rt, idx) => {
                  const rtName = typeof rt === 'string' ? rt : rt.name;
                  const rtId = typeof rt === 'string' ? null : Number(rt.id);
                  const isSelected = editProgramResearchTypeIds.includes(rtId);
                  return (
                    <button
                      key={(typeof rt === 'string' ? rt : rt.id) || idx}
                      type="button"
                      onClick={() => {
                        if (!rtId) return;
                        setEditProgramResearchTypeIds((prev) =>
                          prev.includes(rtId)
                            ? prev.filter((id) => id !== rtId)
                            : [...prev, rtId]
                        );
                      }}
                      style={{
                        padding: '0.55rem 1rem',
                        borderRadius: '999px',
                        border: isSelected ? '2px solid #2563eb' : '2px solid #cbd5e1',
                        background: isSelected ? 'linear-gradient(145deg, #3b82f6, #2563eb)' : '#ffffff',
                        color: isSelected ? '#ffffff' : '#475569',
                        fontSize: '0.9rem',
                        fontWeight: '600',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        boxShadow: isSelected ? '0 4px 12px rgba(37, 99, 235, 0.22)' : '0 2px 6px rgba(15, 23, 42, 0.08)'
                      }}
                    >
                      {rtName}
                    </button>
                  );
                })
              ) : (
                <span style={{ color: '#64748b', fontSize: '0.95rem', padding: '0.35rem 0.45rem' }}>
                  No research types available
                </span>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', width: '100%' }}>
            <button
              type="button"
              className="create-btn next-btn"
              onClick={() => {
                setShowEditProgramModal(false);
                setSelectedProgramToEdit("");
                setEditProgramName("");
                setEditProgramDescription("");
                setEditProgramResearchTypeIds([]);
              }}
              style={{
                background: 'linear-gradient(145deg, #64748b, #475569)',
                color: '#ffffff'
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="create-btn next-btn"
              onClick={async () => {
                if (!selectedProgramToEdit || !editProgramName.trim()) {
                  return alert("Please select a program and enter a program name!");
                }
                
                try {
                  const token = localStorage.getItem("token");
                  if (!token) {
                    alert("Your session has expired. Please log in again.");
                    window.location.href = "/";
                    return;
                  }

                  const res = await updateProgram(
                    selectedProgramToEdit,
                    editProgramName.trim(),
                    editProgramDescription.trim(),
                    editProgramResearchTypeIds
                  );
                  
                  if (res.data && res.data.success) {
                    // Refresh programs from database
                    const programsRes = await getAllPrograms();
                    if (programsRes.data && programsRes.data.success && programsRes.data.programs) {
                      const dbPrograms = programsRes.data.programs.map(normalizeProgramFromDB);
                      setProgramOptions(dbPrograms);
                      localStorage.setItem("programOptions", JSON.stringify(dbPrograms));
                    }
                    
                    // Update form data if the edited program was selected
                    if (formData.program === selectedProgramToEdit) {
                      setFormData((prev) => ({ ...prev, program: editProgramName.trim() }));
                    }
                    if (selectedProgram === selectedProgramToEdit) {
                      setSelectedProgram(editProgramName.trim());
                    }
                    
                    setShowEditProgramModal(false);
                    setSelectedProgramToEdit("");
                    setEditProgramName("");
                    setEditProgramDescription("");
                    setEditProgramResearchTypeIds([]);
                    alert(`Program has been successfully updated!`);
                  } else {
                    alert(res.data?.error || "Failed to update program");
                  }
                } catch (err) {
                  console.error("Error updating program:", err);
                  const errorMsg = err.response?.data?.error || err.message || "Failed to update program";
                  
                  // Handle token expiration specifically
                  if (errorMsg.includes("token") || errorMsg.includes("expired") || errorMsg.includes("Invalid")) {
                    alert("Your session has expired. Please log in again.");
                    window.location.href = "/";
                  } else {
                    alert(errorMsg);
                  }
                }
              }}
              style={{
                background: 'linear-gradient(145deg, #3b82f6, #2563eb)',
                color: '#ffffff'
              }}
            >
              Update
            </button>
          </div>
        </>
      )}
    </div>
  </div>
)}

{/* Research Type Modals */}
{/* Select Research Type Modal */}
{showResearchTypeModal && (
  <div className="popup-overlay" onClick={() => setShowResearchTypeModal(false)}>
    <div className="popup-content enhanced-modal" style={{ width: "500px", padding: "2rem", position: "relative", maxHeight: "80vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
      <button 
        className="close-btn modal-close-btn" 
        onClick={() => setShowResearchTypeModal(false)}
        style={{
          position: 'absolute',
          top: '18px',
          right: '18px',
          width: '32px',
          height: '32px',
          fontSize: '1.1rem'
        }}
      >✖</button>
      <h3 style={{ 
        fontSize: '1.5rem', 
        fontWeight: '600', 
        color: '#1e293b', 
        marginBottom: '1.5rem',
        textAlign: 'center'
      }}>Select Research Type</h3>
      {filteredResearchTypeOptions.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {filteredResearchTypeOptions.map((rt, idx) => (
            <button
              key={rt.id || idx}
              onClick={() => {
                const rtName = typeof rt === 'string' ? rt : rt.name;
                setFormData((prev) => ({ ...prev, research_type: rtName }));
                setShowResearchTypeModal(false);
              }}
              style={{
                padding: '1rem 1.25rem',
                background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
                border: '2px solid #e2e8f0',
                borderRadius: '12px',
                boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)',
                transition: 'all 0.2s ease',
                cursor: 'pointer',
                textAlign: 'left',
                fontSize: '1.1rem',
                fontWeight: '600',
                color: '#1e40af'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = '#60a5fa';
                e.currentTarget.style.boxShadow = '0 4px 12px rgba(96, 165, 250, 0.15)';
                e.currentTarget.style.transform = 'translateY(-2px)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = '#e2e8f0';
                e.currentTarget.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.05)';
                e.currentTarget.style.transform = 'translateY(0)';
              }}
            >
              {typeof rt === 'string' ? rt : rt.name}
            </button>
          ))}
        </div>
      ) : (
        <div style={{ 
          textAlign: 'center', 
          padding: '2rem',
          color: '#64748b'
        }}>
          {selectedProgram ? 'No research types available for this program.' : 'Please select a program first.'}
        </div>
      )}
    </div>
  </div>
)}

{/* Add Research Type Modal */}
{showAddResearchTypeModal && (
  <div className="popup-overlay">
    <div className="popup-content enhanced-modal" style={{ width: "450px", padding: "2rem", position: "relative" }}>
      <button 
        className="close-btn modal-close-btn" 
        onClick={() => {
          setShowAddResearchTypeModal(false);
          setNewResearchTypeName("");
        }}
        style={{
          position: 'absolute',
          top: '18px',
          right: '18px',
          width: '32px',
          height: '32px',
          fontSize: '1.1rem'
        }}
      >✖</button>
      <h3 style={{ 
        fontSize: '1.5rem', 
        fontWeight: '600', 
        color: '#1e293b', 
        marginBottom: '1.5rem',
        textAlign: 'center'
      }}>Add Research Type</h3>
      <div style={{ width: '100%', marginBottom: '1.5rem' }}>
        <label style={{ 
          display: 'block', 
          marginBottom: '0.5rem', 
          fontSize: '0.95rem', 
          fontWeight: '600', 
          color: '#475569' 
        }}>
          Research Type Name
        </label>
        <input
          type="text"
          placeholder="Enter research type name (e.g., Capstone, Thesis)"
          value={newResearchTypeName}
          onChange={(e) => setNewResearchTypeName(e.target.value)}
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
            background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
            boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)'
          }}
          onFocus={(e) => {
            e.target.style.borderColor = '#60a5fa';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9), 0 0 0 3px rgba(96, 165, 250, 0.2)';
          }}
          onBlur={(e) => {
            e.target.style.borderColor = '#e2e8f0';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)';
          }}
        />
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', width: '100%' }}>
        <button
          type="button"
          className="create-btn next-btn"
          onClick={async () => {
            const trimmed = newResearchTypeName.trim();
            if (!trimmed) return alert("Please enter research type name!");
            
            const token = localStorage.getItem("token");
            if (!token) {
              alert("Your session has expired. Please log in again.");
              window.location.href = "/";
              return;
            }
            
            try {
              const encoderId = localStorage.getItem("encoderId") || null;
              const res = await addResearchType(trimmed, encoderId ? parseInt(encoderId) : null);
              
              if (res.data && res.data.success) {
                // Refresh research types from database
                const rtRes = await getAllResearchTypes();
                if (rtRes.data && rtRes.data.success && rtRes.data.researchTypes) {
                  const dbResearchTypes = rtRes.data.researchTypes.map(rt => ({
                    name: rt.type_name,
                    id: rt.id
                  }));
                  setResearchTypeOptions(dbResearchTypes);
                }
                
                setFormData((prev) => ({ ...prev, research_type: trimmed }));
                setNewResearchTypeName("");
                setShowAddResearchTypeModal(false);
                alert(`Research type "${trimmed}" has been successfully created!`);
              } else {
                alert(res.data?.error || "Failed to create research type");
              }
            } catch (err) {
              console.error("Error adding research type:", err);
              const errorMsg = err.response?.data?.error || err.message || "Failed to create research type";
              
              if (errorMsg.includes("token") || errorMsg.includes("expired") || errorMsg.includes("Invalid")) {
                alert("Your session has expired. Please log in again.");
                window.location.href = "/";
              } else {
                // Show user-friendly error message
                alert(errorMsg);
              }
            }
          }}
        >
          Create
        </button>
      </div>
    </div>
  </div>
)}

{/* Edit Research Type Modal */}
{showEditResearchTypeModal && (
  <div className="popup-overlay">
    <div className="popup-content enhanced-modal" style={{ width: "450px", padding: "2rem", position: "relative" }}>
      <button 
        className="close-btn modal-close-btn" 
        onClick={() => {
          setShowEditResearchTypeModal(false);
          setSelectedResearchTypeToEdit("");
          setEditResearchTypeName("");
        }}
        style={{
          position: 'absolute',
          top: '18px',
          right: '18px',
          width: '32px',
          height: '32px',
          fontSize: '1.1rem'
        }}
      >✖</button>
      <h3 style={{ 
        fontSize: '1.5rem', 
        fontWeight: '600', 
        color: '#1e293b', 
        marginBottom: '1.5rem',
        textAlign: 'center'
      }}>Edit Research Type</h3>
      <div style={{ marginBottom: '1.5rem' }}>
        <select
          value={selectedResearchTypeToEdit}
          onChange={(e) => {
            const selected = e.target.value;
            setSelectedResearchTypeToEdit(selected);
            setEditResearchTypeName(selected);
          }}
          style={{
            width: '100%',
            padding: '0.75rem 1rem',
            fontSize: '1rem',
            border: '2px solid #e2e8f0',
            borderRadius: '12px',
            boxSizing: 'border-box',
            outline: 'none',
            transition: 'all 0.3s ease',
            fontFamily: 'Arial, sans-serif',
            background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
            boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)',
            cursor: 'pointer'
          }}
          onFocus={(e) => {
            e.target.style.borderColor = '#60a5fa';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9), 0 0 0 3px rgba(96, 165, 250, 0.2)';
          }}
          onBlur={(e) => {
            e.target.style.borderColor = '#e2e8f0';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)';
          }}
        >
          <option value="">Select a research type to edit</option>
          {researchTypeOptions.map((rt, idx) => {
            const rtName = typeof rt === 'string' ? rt : rt.name;
            return (
              <option key={idx} value={rtName}>
                {rtName}
              </option>
            );
          })}
        </select>
      </div>
      {selectedResearchTypeToEdit && (
        <>
          <div style={{ width: '100%', marginBottom: '1.5rem' }}>
            <label style={{ 
              display: 'block', 
              marginBottom: '0.5rem', 
              fontSize: '0.95rem', 
              fontWeight: '600', 
              color: '#475569' 
            }}>
              Research Type Name
            </label>
            <input
              type="text"
              placeholder="Enter research type name"
              value={editResearchTypeName}
              onChange={(e) => setEditResearchTypeName(e.target.value)}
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
                background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
                boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)'
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#60a5fa';
                e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9), 0 0 0 3px rgba(96, 165, 250, 0.2)';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = '#e2e8f0';
                e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)';
              }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', width: '100%' }}>
            <button
              type="button"
              className="create-btn next-btn"
              onClick={() => {
                setShowEditResearchTypeModal(false);
                setSelectedResearchTypeToEdit("");
                setEditResearchTypeName("");
              }}
              style={{
                background: 'linear-gradient(145deg, #64748b, #475569)',
                color: '#ffffff'
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="create-btn next-btn"
              onClick={async () => {
                if (!selectedResearchTypeToEdit || !editResearchTypeName.trim()) {
                  return alert("Please select a research type and enter a name!");
                }
                
                try {
                  const token = localStorage.getItem("token");
                  if (!token) {
                    alert("Your session has expired. Please log in again.");
                    window.location.href = "/";
                    return;
                  }

                  const res = await updateResearchType(
                    selectedResearchTypeToEdit,
                    editResearchTypeName.trim()
                  );
                  
                  if (res.data && res.data.success) {
                    // Refresh research types from database
                    const rtRes = await getAllResearchTypes();
                    if (rtRes.data && rtRes.data.success && rtRes.data.researchTypes) {
                      const dbResearchTypes = rtRes.data.researchTypes.map(rt => ({
                        name: rt.type_name,
                        id: rt.id
                      }));
                      setResearchTypeOptions(dbResearchTypes);
                    }
                    
                    // Update form data if the edited research type was selected
                    if (formData.research_type === selectedResearchTypeToEdit) {
                      setFormData((prev) => ({ ...prev, research_type: editResearchTypeName.trim() }));
                    }
                    
                    setShowEditResearchTypeModal(false);
                    setSelectedResearchTypeToEdit("");
                    setEditResearchTypeName("");
                    alert(`Research type has been successfully updated!`);
                  } else {
                    alert(res.data?.error || "Failed to update research type");
                  }
                } catch (err) {
                  console.error("Error updating research type:", err);
                  const errorMsg = err.response?.data?.error || err.message || "Failed to update research type";
                  
                  if (errorMsg.includes("token") || errorMsg.includes("expired") || errorMsg.includes("Invalid")) {
                    alert("Your session has expired. Please log in again.");
                    window.location.href = "/";
                  } else {
                    alert(errorMsg);
                  }
                }
              }}
              style={{
                background: 'linear-gradient(145deg, #3b82f6, #2563eb)',
                color: '#ffffff'
              }}
            >
              Update
            </button>
          </div>
        </>
      )}
    </div>
  </div>
)}

{/* Delete Research Type Modal */}
{showDeleteResearchTypeModal && (
  <div className="popup-overlay">
    <div className="popup-content enhanced-modal" style={{ width: "450px", padding: "2rem", position: "relative" }}>
      <button 
        className="close-btn modal-close-btn" 
        onClick={() => {
          setShowDeleteResearchTypeModal(false);
          setSelectedResearchTypeToDelete("");
        }}
        style={{
          position: 'absolute',
          top: '18px',
          right: '18px',
          width: '32px',
          height: '32px',
          fontSize: '1.1rem'
        }}
      >✖</button>
      <h3 style={{ 
        fontSize: '1.5rem', 
        fontWeight: '600', 
        color: '#1e293b', 
        marginBottom: '1.5rem',
        textAlign: 'center'
      }}>Delete Research Type</h3>
      <div style={{ marginBottom: '1.5rem' }}>
        <select
          value={selectedResearchTypeToDelete}
          onChange={(e) => setSelectedResearchTypeToDelete(e.target.value)}
          style={{
            width: '100%',
            padding: '0.75rem 1rem',
            fontSize: '1rem',
            border: '2px solid #e2e8f0',
            borderRadius: '12px',
            boxSizing: 'border-box',
            outline: 'none',
            transition: 'all 0.3s ease',
            fontFamily: 'Arial, sans-serif',
            background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
            boxShadow: 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)',
            cursor: 'pointer'
          }}
          onFocus={(e) => {
            e.target.style.borderColor = '#dc2626';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9), 0 0 0 3px rgba(220, 38, 38, 0.2)';
          }}
          onBlur={(e) => {
            e.target.style.borderColor = '#e2e8f0';
            e.target.style.boxShadow = 'inset 2px 2px 4px rgba(163, 177, 198, 0.1), inset -2px -2px 4px rgba(255, 255, 255, 0.9)';
          }}
        >
          <option value="">Select a research type to delete</option>
          {researchTypeOptions.map((rt, idx) => {
            const rtName = typeof rt === 'string' ? rt : rt.name;
            return (
              <option key={idx} value={rtName}>
                {rtName}
              </option>
            );
          })}
        </select>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', width: '100%' }}>
        <button
          type="button"
          className="create-btn next-btn"
          onClick={async () => {
            if (!selectedResearchTypeToDelete) {
              return alert("Please select a research type to delete!");
            }
            // Confirm deletion
            if (!window.confirm(`Are you sure you want to delete "${selectedResearchTypeToDelete}"? This action cannot be undone.`)) {
              return;
            }
            
            try {
              const res = await deleteResearchType(selectedResearchTypeToDelete);
              
              if (res.data && res.data.success) {
                // Refresh research types from database
                const rtRes = await getAllResearchTypes();
                if (rtRes.data && rtRes.data.success && rtRes.data.researchTypes) {
                  const dbResearchTypes = rtRes.data.researchTypes.map(rt => ({
                    name: rt.type_name,
                    id: rt.id
                  }));
                  setResearchTypeOptions(dbResearchTypes);
                }
                
                // Clear form if the deleted research type was selected
                if (formData.research_type === selectedResearchTypeToDelete) {
                  setFormData((prev) => ({ ...prev, research_type: "" }));
                }
                setSelectedResearchTypeToDelete("");
                setShowDeleteResearchTypeModal(false);
                alert(`Research type "${selectedResearchTypeToDelete}" has been successfully deleted!`);
              } else {
                alert(res.data?.error || "Failed to delete research type");
              }
            } catch (err) {
              console.error("Error deleting research type:", err);
              const errorMsg = err.response?.data?.error || err.message || "Failed to delete research type";
              alert(errorMsg);
            }
          }}
          style={{
            background: 'linear-gradient(145deg, #dc2626, #b91c1c)',
            color: '#ffffff'
          }}
        >
          Delete
        </button>
      </div>
    </div>
  </div>
)}

        {/* Feedback Modal - appears 20 seconds after inserting research */}
        {showFeedbackModal && (
          <div className="popup-overlay" style={{ zIndex: 10001 }}>
            <div style={{
              background: 'linear-gradient(135deg, #ffffff 0%, #f0f9ff 100%)',
              borderRadius: '20px',
              padding: '2.5rem',
              maxWidth: '550px',
              width: '90%',
              position: 'relative',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25), 0 0 0 1px rgba(59, 130, 246, 0.1)',
              animation: 'fadeIn 0.3s ease-out',
              border: '2px solid #dbeafe'
            }}>
              <button 
                onClick={() => setShowFeedbackModal(false)}
                style={{
                  position: 'absolute',
                  top: '1rem',
                  right: '1rem',
                  background: '#f1f5f9',
                  border: 'none',
                  fontSize: '1.25rem',
                  cursor: 'pointer',
                  color: '#64748b',
                  padding: '0.5rem',
                  lineHeight: 1,
                  borderRadius: '50%',
                  width: '36px',
                  height: '36px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.2s'
                }}
                onMouseOver={(e) => {
                  e.target.style.background = '#e2e8f0';
                  e.target.style.color = '#334155';
                }}
                onMouseOut={(e) => {
                  e.target.style.background = '#f1f5f9';
                  e.target.style.color = '#64748b';
                }}
              >
                ✕
              </button>
              <h3 style={{
                fontSize: '1.65rem',
                fontWeight: '700',
                color: '#1e40af',
                marginBottom: '1.25rem',
                paddingRight: '2rem',
                textAlign: 'center'
              }}>
                We'd love to hear from you!
              </h3>
              <p style={{
                fontSize: '1.15rem',
                color: '#334155',
                lineHeight: '1.8',
                marginBottom: '1.75rem',
                textAlign: 'center',
                fontWeight: '500'
              }}>
                How was your experience using the system? Did you encounter any issues or challenges? Feel free to share any suggestions for new features or improvements you'd like to see. Your feedback is highly appreciated and helps us continuously enhance the system for a better user experience.
              </p>
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <button
                  onClick={() => {
                    setShowFeedbackModal(false);
                    setShowFeedbackSuggestionModal(true);
                  }}
                  style={{
                    background: 'linear-gradient(135deg, #3b82f6 0%, #60a5fa 100%)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '12px',
                    padding: '1rem 2.5rem',
                    fontSize: '1.1rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'all 0.3s ease',
                    boxShadow: '0 4px 20px rgba(59, 130, 246, 0.35)',
                    letterSpacing: '0.025em'
                  }}
                  onMouseOver={(e) => {
                    e.target.style.transform = 'translateY(-3px)';
                    e.target.style.boxShadow = '0 8px 28px rgba(59, 130, 246, 0.45)';
                    e.target.style.background = 'linear-gradient(135deg, #2563eb 0%, #3b82f6 100%)';
                  }}
                  onMouseOut={(e) => {
                    e.target.style.transform = 'translateY(0)';
                    e.target.style.boxShadow = '0 4px 20px rgba(59, 130, 246, 0.35)';
                    e.target.style.background = 'linear-gradient(135deg, #3b82f6 0%, #60a5fa 100%)';
                  }}
                >
                  Submit Feedback
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Feedback & Suggestions Modal */}
        {showFeedbackSuggestionModal && (
          <div
            className="popup-overlay"
            onClick={() => setShowFeedbackSuggestionModal(false)}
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
              zIndex: 10002,
              backdropFilter: "blur(4px)",
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                maxWidth: "600px",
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
              {/* Header */}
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
                  onClick={() => setShowFeedbackSuggestionModal(false)}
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
                >
                  ×
                </button>
              </div>

              {/* Content */}
              <div style={{ padding: "28px", overflowY: "auto", flex: 1, backgroundColor: "#f0f9ff" }}>
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  if (!feedbackForm.message.trim()) {
                    alert("Please enter a message");
                    return;
                  }
                  const token = localStorage.getItem("token");
                  const userId = localStorage.getItem("userId");
                  if (!token || !userId) {
                    alert("Please log in to submit feedback");
                    return;
                  }
                  setSubmittingFeedback(true);
                  try {
                    await submitFeedback({
                      category: "encoder",
                      title: feedbackForm.title || null,
                      message: feedbackForm.message
                    });
                    alert("✅ Feedback submitted successfully! Admin will review it soon.");
                    setFeedbackForm({ title: "", message: "" });
                    setShowFeedbackSuggestionModal(false);
                  } catch (err) {
                    console.error("Failed to submit feedback:", err);
                    alert(err.response?.data?.error || "Failed to submit feedback");
                  } finally {
                    setSubmittingFeedback(false);
                  }
                }}>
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
                      onChange={(e) => setFeedbackForm({ ...feedbackForm, title: e.target.value })}
                      placeholder="Brief title for your feedback"
                      style={{
                        width: "100%",
                        padding: "14px 18px",
                        borderRadius: "10px",
                        border: "2px solid #e5e7eb",
                        fontSize: "15px",
                        transition: "all 0.2s",
                        backgroundColor: "#ffffff",
                        boxSizing: "border-box",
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
                      onChange={(e) => setFeedbackForm({ ...feedbackForm, message: e.target.value })}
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
                        boxSizing: "border-box",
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
                    >
                      {submittingFeedback ? "⏳ Submitting..." : "✓ Submit Feedback"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowFeedbackSuggestionModal(false);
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
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default EncoderPanel;
