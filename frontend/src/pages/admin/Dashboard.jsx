import React, { useEffect, useState, useMemo } from "react"; 
import "./styles/Dashboard.css";
import {
  FaBell,
  FaEnvelope,
  FaEdit,
  FaEye,
  FaEyeSlash,
} from "react-icons/fa";
import axios from "axios";
import { getAllPrograms } from "../../api/programApi";
import { getUserProfile, changePassword } from "../../api/authApi";
import { getAllFeedback, markFeedbackAsRead, replyToFeedback, getUnreadFeedbackCount } from "../../api/feedbackApi";

// ✅ Chart.js imports
import { Bar, Line } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  PointElement,
  LineElement,
} from "chart.js";
import { io } from "socket.io-client";
import API from "../../api/api";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

const barValueBubblePlugin = {
  id: "barValueBubble",
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    chart.data.datasets.forEach((dataset, dataSetIndex) => {
      const meta = chart.getDatasetMeta(dataSetIndex);
      meta.data.forEach((element, index) => {
        const value = dataset.data[index];
        if (value === null || value === undefined || value <= 0) return;
        const x = element.x;
        const y = element.y - 8;
        ctx.save();
        ctx.beginPath();
        ctx.fillStyle = "#ffffff";
        ctx.arc(x, y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2;
        const border = dataset.circleColor || dataset.backgroundColor || "#4b5563";
        ctx.strokeStyle = border;
        ctx.stroke();
        ctx.fillStyle = border;
        ctx.font = "600 11px 'Inter', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(value, x, y);
        ctx.restore();
      });
    });
  },
};

const lineValueBubblePlugin = {
  id: "lineValueBubble",
  beforeDraw(chart) {
    // Reset the drawn flag at the start of each draw cycle
    chart._bubblesDrawn = false;
  },
  afterDatasetsDraw(chart) {
    // Prevent duplicate rendering in the same draw cycle
    if (chart._bubblesDrawn) return;
    chart._bubblesDrawn = true;
    
    const { ctx, chartArea } = chart;
    if (!chartArea) return;
    
    ctx.save();
    
    // Track drawn positions to prevent duplicates
    const drawnPositions = new Set();
    
    chart.data.datasets.forEach((dataset, dataSetIndex) => {
      const meta = chart.getDatasetMeta(dataSetIndex);
      if (meta.type !== "line") return;
      meta.data.forEach((element, index) => {
        const value = dataset.data[index];
        if (value === null || value === undefined || value <= 0) return;
        
        const x = element.x;
        const circleRadius = 12;
        const desiredY = element.y - (circleRadius + 6);
        const minY = chartArea.top + circleRadius + 4;
        const y = Math.max(desiredY, minY);
        
        // Create unique key for this position (using x coordinate and dataset index)
        const positionKey = `${Math.round(x * 10)}_${dataSetIndex}_${index}`;
        
        // Skip if already drawn at this position
        if (drawnPositions.has(positionKey)) return;
        drawnPositions.add(positionKey);
        
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.beginPath();
        ctx.fillStyle = "#ffffff";
        ctx.arc(x, y, circleRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = dataset.borderColor || "#475569";
        ctx.stroke();
        ctx.fillStyle = dataset.borderColor || "#0f172a";
        ctx.font = "600 11px 'Inter', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(value), x, y);
        ctx.restore();
      });
    });
    
    ctx.restore();
  },
};

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
  PointElement,
  LineElement,
  barValueBubblePlugin
);

const YEAR_LABELS = [2025, 2026, 2027, 2028, 2029, 2030];

const DEFAULT_YEARLY_VISITS = {
  labels: YEAR_LABELS,
  student: [62, 98, 134, 170, 208, 236],
  faculty: [48, 82, 112, 146, 178, 205],
  encoder: [35, 60, 88, 114, 140, 168],
};

const alignToYearLabels = (series = []) =>
  YEAR_LABELS.map((_, idx) => {
    const value = Array.isArray(series) ? series[idx] : undefined;
    const numeric = typeof value === "number" ? value : Number(value);
    return Number.isFinite(numeric) ? numeric : 0;
  });

const hasSeriesValues = (series) =>
  Array.isArray(series) && series.some((value) => value !== null && value !== undefined);

const extractSeries = (...sources) => {
  for (const source of sources) {
    if (hasSeriesValues(source)) {
      return alignToYearLabels(source);
    }
  }
  return null;
};

const normalizeYearlyResponse = (payload) => {
  if (!payload) {
    return DEFAULT_YEARLY_VISITS;
  }

  const datasetMap = {};
  if (Array.isArray(payload.datasets)) {
    payload.datasets.forEach((dataset) => {
      const label = dataset?.label?.toLowerCase?.() || "";
      if (label.includes("student")) datasetMap.student = dataset.data;
      if (label.includes("faculty")) datasetMap.faculty = dataset.data;
      if (label.includes("encoder")) datasetMap.encoder = dataset.data;
    });
  }

  const fallbackSeries = extractSeries(payload.data);

  const studentSeries =
    extractSeries(
      payload.student,
      payload.students,
      payload.byRole?.student,
      datasetMap.student
    ) ||
    fallbackSeries ||
    DEFAULT_YEARLY_VISITS.student;

  const facultySeries =
    extractSeries(
      payload.faculty,
      payload.faculties,
      payload.byRole?.faculty,
      datasetMap.faculty
    ) ||
    fallbackSeries ||
    DEFAULT_YEARLY_VISITS.faculty;

  const encoderSeries =
    extractSeries(
      payload.encoder,
      payload.encoders,
      payload.byRole?.encoder,
      datasetMap.encoder
    ) ||
    fallbackSeries ||
    DEFAULT_YEARLY_VISITS.encoder;

  return {
    labels: YEAR_LABELS,
    student: studentSeries,
    faculty: facultySeries,
    encoder: encoderSeries,
  };
};

function Dashboard() {
  const [adminFullName, setAdminFullName] = useState("Admin User");
  const [adminProfilePic, setAdminProfilePic] = useState("");
  const [initials, setInitials] = useState("AU");
  const [showProfilePanel, setShowProfilePanel] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [showNotificationPanel, setShowNotificationPanel] = useState(false);
  const [showNotificationArticle, setShowNotificationArticle] = useState(null);
  const [showArticle, setShowArticle] = useState(null);
  const [socket, setSocket] = useState(null);
  const [showFeedbackPanel, setShowFeedbackPanel] = useState(false);
  const [feedbackList, setFeedbackList] = useState([]);
  const [unreadFeedbackCount, setUnreadFeedbackCount] = useState(0);
  const [selectedFeedback, setSelectedFeedback] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [filterStatus, setFilterStatus] = useState(null);

  const [isEditing, setIsEditing] = useState(false);
  const [showEditOptions, setShowEditOptions] = useState(false);
  const [newProfileFile, setNewProfileFile] = useState(null);
  const [adminInfo, setAdminInfo] = useState({
    firstName: "",
    lastName: "",
    username: "",
    email: "",
    password: "",
  });
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [passwordData, setPasswordData] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Profile picture handling
  const handleProfileFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setNewProfileFile(file);
      setAdminProfilePic(URL.createObjectURL(file)); 
      setShowEditOptions(false); 
      setIsEditing(true);
    }
  };
  const handleDeletePhoto = async () => {
    const userId = localStorage.getItem("userId");
    if (!userId) return;
  
    try {
      const payload = {
        ...adminInfo,
        profile_pic: null,
        role: "admin",
        updatedBy: userId
      };
  
      await axios.put(`${API_URL}/api/users/${userId}`, payload);
  
      setAdminProfilePic(null);
      setNewProfileFile(null);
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
      let profilePicUrl = adminProfilePic;
  
      // Upload new photo if selected
      if (newProfileFile) {
        const formData = new FormData();
        formData.append("profile_pic", newProfileFile);
  
        const uploadRes = await axios.post(
          `${API_URL}/api/users/upload-profile/${userId}`,
          formData,
          { headers: { "Content-Type": "multipart/form-data" } }
        );
  
        
        profilePicUrl = uploadRes.data.profile_pic;
      }
  
      const payload = {
        firstName: adminInfo.firstName,
        lastName: adminInfo.lastName,
        username: adminInfo.username,
        email: adminInfo.email,
        password: adminInfo.password,
        role: "admin",
        profile_pic: profilePicUrl || null,
        updatedBy: userId
      };
  
      await axios.put(`${API_URL}/api/users/${userId}`, payload);
  
      setAdminProfilePic(profilePicUrl || null);
      setNewProfileFile(null);
      alert("Profile updated successfully!");
      setIsEditing(false);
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
      setAdminInfo(prev => ({
        ...prev,
        password: user.password || prev.password
      }));
    } catch (err) {
      console.error("Error changing password:", err);
      alert(err.response?.data?.error || "Failed to change password.");
    }
  };

  const handleMonthChange = (event) => {
    setSelectedMonth(Number(event.target.value));
  };

  const handleYearChange = (event) => {
    setSelectedYear(Number(event.target.value));
  };

  useEffect(() => {
    const fetchNotifications = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) return;
      try {
        const res = await axios.get(`${API_URL}/api/status/${userId}`);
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
  
    const newSocket = io(`${API_URL}`, {
      query: { userId, role: "admin" },
    });
    setSocket(newSocket);
  
    newSocket.on("newNotification", (data) => {
      axios
        .get(`${API_URL}/api/status/${userId}`)
        .then((res) => setNotifications(res.data))
        .catch((err) => console.error("Socket update failed:", err));
    });
  
    return () => newSocket.disconnect();
  }, []);
  const handleMarkAsRead = async (id) => {
    try {
      const token = localStorage.getItem("token");
      await axios.put(`${API_URL}/api/status/${id}/read`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      // Update local state instantly so badge count updates
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      );
    } catch (err) {
      console.error("Failed to mark notification as read:", err);
    }
  };
  
  
  
  

  useEffect(() => {
    const fetchAdminInfo = async () => {
      const userId = localStorage.getItem("userId");
      if (!userId) return;
  
      try {
        const res = await axios.get(`${API_URL}/api/users/${userId}/profile`);
        const admin = res.data;
  
        if (!admin) return;
  
        setAdminInfo({
          firstName: admin.firstName,
          lastName: admin.lastName,
          username: admin.username,
          email: admin.email,
          password: admin.password, // This will be plaintext_password
        });
  
        setAdminFullName(`${admin.firstName} ${admin.lastName}`);
        setAdminProfilePic(admin.profile_pic);
        const initials = admin.firstName[0] + (admin.lastName ? admin.lastName[0] : "");
        setInitials(initials);
      } catch (err) {
        console.error("Failed to fetch admin info:", err);
      }
    };
  
    fetchAdminInfo();
  }, []);

  // Fetch feedback and unread count
  const fetchFeedback = async (status = null) => {
    try {
      const res = await getAllFeedback(status);
      if (res.data && res.data.success) {
        setFeedbackList(res.data.feedback || []);
      }
    } catch (err) {
      console.error("Failed to fetch feedback:", err);
    }
  };

  const fetchUnreadCount = async () => {
    try {
      const res = await getUnreadFeedbackCount();
      if (res.data && res.data.success) {
        setUnreadFeedbackCount(res.data.count || 0);
      }
    } catch (err) {
      console.error("Failed to fetch unread feedback count:", err);
    }
  };

  useEffect(() => {
    fetchUnreadCount();
    if (showFeedbackPanel) {
      fetchFeedback(filterStatus);
    }
  }, [showFeedbackPanel, filterStatus]);

  // Listen for new feedback via socket
  useEffect(() => {
    const userId = localStorage.getItem("userId");
    if (!userId || !socket) return;

    socket.on("newFeedback", (data) => {
      console.log("New feedback received:", data);
      fetchUnreadCount();
      if (showFeedbackPanel) {
        fetchFeedback(filterStatus);
      }
    });

    return () => {
      socket.off("newFeedback");
    };
  }, [socket, showFeedbackPanel, filterStatus]);

  const handleMarkFeedbackAsRead = async (feedbackId) => {
    try {
      await markFeedbackAsRead(feedbackId);
      fetchFeedback(filterStatus);
      fetchUnreadCount();
    } catch (err) {
      console.error("Failed to mark feedback as read:", err);
      alert("Failed to mark feedback as read");
    }
  };

  const handleReply = async (feedbackId) => {
    if (!replyText.trim()) {
      alert("Please enter a reply message");
      return;
    }

    try {
      await replyToFeedback(feedbackId, replyText);
      alert("Reply sent successfully!");
      setReplyText("");
      setSelectedFeedback(null);
      fetchFeedback(filterStatus);
      fetchUnreadCount();
    } catch (err) {
      console.error("Failed to send reply:", err);
      alert(err.response?.data?.error || "Failed to send reply");
    }
  };

  // ✅ CONNECTED TO DATABASE
  const [totalStudents, setTotalStudents] = useState(0);
  const [totalFaculty, setTotalFaculty] = useState(0);
  const [totalEncoders, setTotalEncoders] = useState(0);

  const monthNames = [
    "January","February","March","April","May","June",
    "July","August","September","October","November","December",
  ];
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedRole, setSelectedRole] = useState("all");
  const monthDropdownOrder = ["January","February","March","April","May","June","July","August","September","October", "November", "December"];
  const yearOptions = useMemo(() => {
    return [...YEAR_LABELS];
  }, []);

  const [dailyVisits, setDailyVisits] = useState({
    studentVisits: [],
    facultyVisits: [],
    encoderVisits: [],
    labels: [],
  });

  const [popularTopics, setPopularTopics] = useState([]);
  const [themesSeries, setThemesSeries] = useState({ labels: [], series: [] });
  const [yearlyVisits, setYearlyVisits] = useState(DEFAULT_YEARLY_VISITS);
  const [yearlyTotalsFromMonthly, setYearlyTotalsFromMonthly] = useState({
    student: {},
    faculty: {},
    encoder: {},
  });
  const [monthlyTotalsForYear, setMonthlyTotalsForYear] = useState({
    student: [],
    faculty: [],
    encoder: [],
  });
  const [programUsage, setProgramUsage] = useState([]);
  const [recentTitles, setRecentTitles] = useState([]);
  const [sortOption, setSortOption] = useState("all");
  
  
  const [programOptions, setProgramOptions] = useState([]);
  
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
          console.error("Failed to parse programOptions:", err);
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

  useEffect(() => {
    const fetchTotals = async () => {
      try {
        const res = await API.get("/dashboard/totals");
        const { totalStudents, totalFaculty, totalEncoders } = res.data;
        setTotalStudents(totalStudents);
        setTotalFaculty(totalFaculty);
        setTotalEncoders(totalEncoders);
      } catch (err) {
        console.error("Failed to fetch totals:", err);
      }
    };
    fetchTotals();
  }, []);

  useEffect(() => {
    const fetchYearlyVisits = async () => {
      try {
        const res = await axios.get(`${API_URL}/api/dashboard/yearly-visits`)
        setYearlyVisits(normalizeYearlyResponse(res.data));
      } catch (err) {
        setYearlyVisits(DEFAULT_YEARLY_VISITS);
      }
    };
    fetchYearlyVisits();
  }, []);

  useEffect(() => {
    const fetchProgramUsage = async () => {
      // Skip fetching if encoder is selected (encoders don't have programs)
      if (selectedRole === 'encoder') {
        setProgramUsage([]);
        return;
      }
      
      try {
        const roleParam = selectedRole === 'all' ? '' : `?role=${selectedRole}`;
        const res = await API.get(`/analytics/program-usage${roleParam}`)
        setProgramUsage(res.data || []);
      } catch (err) {
        setProgramUsage([]);
      }
    };
    const fetchTitles = async () => {
      try {
        const res = await API.get("/projects/all");
        setRecentTitles(res.data || []);
      } catch (err) {
        console.error("Failed to fetch titles:", err);
        setRecentTitles([]);
      }
    };
    fetchProgramUsage();
    fetchTitles();
  }, [selectedRole]);


  useEffect(() => {
    const fetchDailyVisits = async () => {
      const year = selectedYear;
      const month = selectedMonth;
      const monthStr = `${year}-${String(month + 1).padStart(2, "0")}`;
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const labels = Array.from({ length: daysInMonth }, (_, i) => String(i + 1));

      try {
        const res = await API.get(`/dashboard/daily-visits?month=${monthStr}`);
        const { studentVisits, facultyVisits, encoderVisits } = res.data;

        setDailyVisits({
          studentVisits,
          facultyVisits,
          encoderVisits,
          labels,
        });
      } catch (err) {
        console.error("Failed to fetch daily visits:", err);
        setDailyVisits({
          studentVisits: Array(daysInMonth).fill(0),
          facultyVisits: Array(daysInMonth).fill(0),
          encoderVisits: Array(daysInMonth).fill(0),
          labels,
        });
      }
    };

    fetchDailyVisits();
  }, [selectedMonth, selectedYear]);

  
  useEffect(() => {
    const fetchYearlyTotalsFromMonthly = async () => {
      const allYears = [...YEAR_LABELS];
      const newTotals = {
        student: {},
        faculty: {},
        encoder: {},
      };

      // Fetch all years, but prioritize the selected year
      const yearPromises = allYears.map(async (year) => {
        // Fetch all 12 months for this year
        const monthPromises = Array.from({ length: 12 }, async (_, monthIndex) => {
          const monthStr = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
          try {
            const res = await API.get(`/dashboard/daily-visits?month=${monthStr}`);
            const { studentVisits = [], facultyVisits = [], encoderVisits = [] } = res.data || {};
            
            // Sum all days in the month for each role
            const studentSum = studentVisits.reduce((sum, val) => sum + (val || 0), 0);
            const facultySum = facultyVisits.reduce((sum, val) => sum + (val || 0), 0);
            const encoderSum = encoderVisits.reduce((sum, val) => sum + (val || 0), 0);

            return {
              month: monthIndex + 1,
              student: studentSum,
              faculty: facultySum,
              encoder: encoderSum,
            };
          } catch (err) {
            return {
              month: monthIndex + 1,
              student: 0,
              faculty: 0,
              encoder: 0,
            };
          }
        });

        const results = await Promise.all(monthPromises);
        

        const studentTotal = results.reduce((sum, r) => sum + r.student, 0);
        const facultyTotal = results.reduce((sum, r) => sum + r.faculty, 0);
        const encoderTotal = results.reduce((sum, r) => sum + r.encoder, 0);

        return {
          year,
          student: studentTotal,
          faculty: facultyTotal,
          encoder: encoderTotal,
        };
      });

      const yearResults = await Promise.all(yearPromises);
      
      // Populate totals for all years
      yearResults.forEach((result) => {
        newTotals.student[result.year] = result.student;
        newTotals.faculty[result.year] = result.faculty;
        newTotals.encoder[result.year] = result.encoder;
      });

      setYearlyTotalsFromMonthly(newTotals);
    };

    fetchYearlyTotalsFromMonthly();
  }, []);

  // Fetch monthly totals for the selected year (for yearly visits chart)
  useEffect(() => {
    const fetchMonthlyTotalsForYear = async () => {
      const year = selectedYear;
      const monthlyData = {
        student: [],
        faculty: [],
        encoder: [],
      };

      // Fetch all 12 months for the selected year
      const monthPromises = Array.from({ length: 12 }, async (_, monthIndex) => {
        const monthStr = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
        try {
          const res = await API.get(`/dashboard/daily-visits?month=${monthStr}`);
          const { studentVisits = [], facultyVisits = [], encoderVisits = [] } = res.data || {};
          
          // Sum all days in the month for each role
          const studentSum = studentVisits.reduce((sum, val) => sum + (val || 0), 0);
          const facultySum = facultyVisits.reduce((sum, val) => sum + (val || 0), 0);
          const encoderSum = encoderVisits.reduce((sum, val) => sum + (val || 0), 0);

          return {
            month: monthIndex,
            student: studentSum,
            faculty: facultySum,
            encoder: encoderSum,
          };
        } catch (err) {
          return {
            month: monthIndex,
            student: 0,
            faculty: 0,
            encoder: 0,
          };
        }
      });

      const results = await Promise.all(monthPromises);
      
      // Sort by month index and extract data for each role
      results.sort((a, b) => a.month - b.month);
      monthlyData.student = results.map((r) => r.student);
      monthlyData.faculty = results.map((r) => r.faculty);
      monthlyData.encoder = results.map((r) => r.encoder);

      setMonthlyTotalsForYear(monthlyData);
    };

    fetchMonthlyTotalsForYear();
  }, [selectedYear]);

  const roleConfig = {
    student: { label: "Students", barColor: "#7c3aed", circle: "#6d28d9" },
    faculty: { label: "Faculty", barColor: "#ec4899", circle: "#db2777" },
    encoder: { label: "Encoders", barColor: "#f59e0b", circle: "#d97706" },
  };

  const roleDataMap = {
        student: dailyVisits.studentVisits,
        faculty: dailyVisits.facultyVisits,
        encoder: dailyVisits.encoderVisits,
      };

  const getChartData = () => {
    const rolesToRender =
      selectedRole === "all" ? ["student", "faculty", "encoder"] : [selectedRole];

      return {
        labels: dailyVisits.labels,
      datasets: rolesToRender.map((role) => {
        const config = roleConfig[role];
        const values = (roleDataMap[role] || []).map((val) => (val && val > 0 ? val : null));

      return {
          label: config.label,
          data: values,
          backgroundColor: config.barColor,
          borderRadius: 999,
          borderSkipped: false,
          barThickness: 10,
          circleColor: config.circle,
        };
      }),
    };
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    layout: {
      padding: {
        top: 0,
        left: 0,
        right: 0,
        bottom: 0
      }
    },
    plugins: {
      legend: { display: false },
      title: { display: false },
    },
    scales: {
      y: { display: false, suggestedMin: 0, suggestedMax: 100 },
      x: {
        type: "category",
        grid: { display: false },
        title: {
          display: true,
          text: "Days",
          color: "#475569",
          font: {
            size: 13,
            weight: "500",
            family: "Inter, sans-serif"
          },
          padding: { top: 10, bottom: 0 }
        },
        ticks: {
          autoSkip: false,
          maxRotation: 0,
          minRotation: 0,
          padding: 0,
          callback: function (value, index) {
            return this.chart.data.labels[index];
          },
        },
      },
    }
  };

  
  const monthLabels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const yearlyLineData = useMemo(() => {
    const roles =
      selectedRole === "all" ? ["student", "faculty", "encoder"] : [selectedRole];

    return {
      labels: monthLabels,
      datasets: roles.map((role) => {
        const config = roleConfig[role] || { label: role, barColor: "#475569" };
        const color = config.barColor;

        // Get monthly data for the selected year
        const data = monthlyTotalsForYear[role] || Array(12).fill(0);

        return {
          label: config.label,
          data,
          borderColor: color,
          backgroundColor: `${color}33`,
          fill: false,
          tension: 0.35,
          borderWidth: 2.5,
          pointRadius: 8,
          pointHoverRadius: 10,
          pointBackgroundColor: color,
          pointBorderColor: "#ffffff",
          pointBorderWidth: 3,
        };
      }),
    };
  }, [monthlyTotalsForYear, selectedRole]);

  const yearlyLineOptions = useMemo(
    () => {
      const monthLabels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      return {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 25, left: 0, right: 0, bottom: 0 } },
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#0f172a",
            titleFont: { family: "Inter", weight: "600" },
            bodyFont: { family: "Inter" },
          },
        },
        scales: {
          y: {
            display: false,
            grid: { display: false, drawBorder: false },
            ticks: { display: false },
          },
          x: {
            grid: { display: false, drawBorder: false },
            ticks: {
              color: "#475569",
              font: { size: 15, family: "Arial", weight: "500" },
              callback: (value, index) =>
                monthLabels[index] !== undefined ? monthLabels[index] : value,
            },
          },
        },
      };
    },
    [selectedRole]
  );

  const themesLineData = {
    labels: themesSeries.labels,
    datasets: themesSeries.series.map((s, i) => ({
      label: s.label,
      data: s.data,
      fill: false,
      borderColor: ["#4F46E5", "#10B981", "#EF4444", "#F59E0B"][i % 4],
      tension: 0.25,
    })),
  };

  // Get unique programs from programOptions (encoder panel programs)
  const uniquePrograms = useMemo(() => {
    return programOptions.map(p => typeof p === 'string' ? p : p.name).sort();
  }, [programOptions]);

  // Filter and sort titles based on selected program
  const sortedTitles = useMemo(() => {
    let filtered = [...recentTitles];
    
    // Filter by selected program if not "all"
    if (sortOption !== "all") {
      filtered = filtered.filter((title) => title.program === sortOption);
    }
    
    // Sort by program name, then by published date
    return filtered.sort((a, b) => {
      const programCompare = (a.program || "").localeCompare(b.program || "");
      if (programCompare !== 0) return programCompare;
      // Handle VARCHAR published_date - extract year for sorting
      const getYear = (dateStr) => {
        if (!dateStr) return 0;
        const str = String(dateStr).trim();
        // If year-only format (YYYY), return as number
        if (/^\d{4}$/.test(str)) {
          return parseInt(str, 10);
        }
        // Try to extract year from date string
        const yearMatch = str.match(/^\d{4}/);
        if (yearMatch) {
          return parseInt(yearMatch[0], 10);
        }
        // Try to parse as date
        try {
          const dateObj = new Date(str);
          if (!isNaN(dateObj.getTime())) {
            return dateObj.getFullYear();
          }
        } catch (e) {}
        return 0;
      };
      return getYear(b.published_date || b.published) - getYear(a.published_date || a.published);
    });
  }, [recentTitles, sortOption]);

  // Get all programs from encoder panel dropdown
  const allPrograms = useMemo(() => {
    return programOptions.map(p => typeof p === 'string' ? p : p.name);
  }, [programOptions]);

  // Process program usage data based on selected role
  // Show all programs from encoder dropdown, even if they have 0 logins
  const processedProgramUsage = useMemo(() => {
    if (selectedRole === 'all') {
      // Group by program with separate student and faculty counts
      const programMap = new Map();
      
      programUsage.forEach(item => {
        const key = item.program;
        if (!programMap.has(key)) {
          programMap.set(key, { program: key, student: 0, faculty: 0 });
        }
        const programData = programMap.get(key);
        if (item.role === 'student') {
          programData.student = item.count;
        } else if (item.role === 'faculty') {
          programData.faculty = item.count;
        }
      });
      
      // Merge with all programs from encoder dropdown
      return allPrograms.map(program => {
        const data = programMap.get(program) || { program, student: 0, faculty: 0 };
        return {
          program,
          student: data.student || 0,
          faculty: data.faculty || 0,
          total: (data.student || 0) + (data.faculty || 0)
        };
      });
    } else {
      // Single role selected - show all programs, with 0 if no logins
      const loginMap = new Map();
      programUsage.forEach(item => {
        loginMap.set(item.program, item.count);
      });
      
      return allPrograms.map(program => ({
        program,
        count: loginMap.get(program) || 0
      }));
    }
  }, [programUsage, allPrograms, selectedRole]);

  // Calculate total for percentage calculation
  const totalLogins = useMemo(() => {
    if (selectedRole === 'all') {
      return processedProgramUsage.reduce((sum, p) => sum + p.total, 0);
    } else {
      return processedProgramUsage.reduce((sum, p) => sum + p.count, 0);
    }
  }, [processedProgramUsage, selectedRole]);
  
  // Color palette for progress bars
  const studentColor = '#7c3aed'; // Purple for students
  const facultyColor = '#ec4899'; // Pink for faculty
  const programColors = [
    '#ef4444', // red/pink
    '#10b981', // green
    '#8b5cf6', // purple
    '#f59e0b', // orange/yellow
    '#3b82f6', // blue
    '#ec4899', // pink
    '#06b6d4', // cyan
    '#84cc16', // lime
  ];

  const [totalCapstone, setTotalCapstone] = useState(0);
  const [totalThesis, setTotalThesis] = useState(0);

  useEffect(() => {
    const fetchProjectTotals = async () => {
      try {
        const [capRes, thesisRes] = await Promise.all([
          API.get("/projects", { params: { type: "capstone" } }),
          API.get("/projects", { params: { type: "thesis" } }),
        ]);
        setTotalCapstone(capRes.data.length);
        setTotalThesis(thesisRes.data.length);
      } catch (err) {
        console.error("Failed to fetch project totals:", err);
      }
    };
    fetchProjectTotals();
  }, []);

  return (
    <div className="dashboard-content">
      <header className="dashboard-header">
        <div className="header-left">
          <h2>Hello Admin !</h2>
          <p>Let’s manage the system today!</p>
        </div>
        <div className="header-right">
        <div
        className="icon-container"
        onClick={() => {
          setShowNotificationPanel(!showNotificationPanel);
      setShowProfilePanel(false);
    }}
  >
    <FaBell className="header-icon" title="Notifications" />
    <span className="badge">{notifications.filter(n => !n.is_read).length}</span>
  </div>
          <div
            className="icon-container"
            onClick={() => {
              setShowFeedbackPanel(!showFeedbackPanel);
              setShowNotificationPanel(false);
              setShowProfilePanel(false);
              if (!showFeedbackPanel) {
                setUnreadFeedbackCount(0); // Reset badge count to 0 when opening panel
                fetchFeedback(filterStatus);
              }
            }}
            style={{ cursor: "pointer", position: "relative" }}
          >
            <FaEnvelope className="header-icon" title="Feedback" />
            {unreadFeedbackCount > 0 && <span className="badge">{unreadFeedbackCount}</span>}
          </div>
          <div
            className="profile-mini"
            onClick={() => setShowProfilePanel(true)}
          >
            {adminProfilePic ? (
              <img 
              src={
                adminProfilePic.startsWith("http") || adminProfilePic.startsWith("blob:")
                ? adminProfilePic
                : `${API_URL}${adminProfilePic}`
              }
              alt="Profile"
              className="profile-avatar-mini"
              />
            ) : (
              <img src="/user.png" alt="Profile" className="profile-avatar-mini" />
            )}
          </div>

          {/* ✅ Profile Panel with Add-Account-Form like StudentHeader */}
          {showProfilePanel && (
            <div
              className="profile-panel-overlay"
              onClick={() => setShowProfilePanel(false)}
            >
              <div className="add-account-form" onClick={(e) => e.stopPropagation()}>
                <button className="close-btn" onClick={() => setShowProfilePanel(false)}>×</button>
                <h2>My Profile</h2>
                
                <div className="form-three-column">
                  <div className="form-column">
                    <label>First Name</label>
                    <input
                      type="text"
                      name="firstName"
                      value={adminInfo.firstName}
                      onChange={(e) => setAdminInfo(prev => ({...prev, firstName: e.target.value}))}
                      readOnly={!isEditing}
                    />
                    <label>Username</label>
                    <input
                    type="text"
                    value={adminInfo.username}
                    onChange={(e) =>
                      setAdminInfo((prev) => ({ ...prev, username: e.target.value }))
                    }
                    readOnly={!isEditing}
                    />

                    <label>Email</label>
                    <input
                    type="email"
                    value={adminInfo.email}
                    onChange={(e) => setAdminInfo(prev => ({ ...prev, email: e.target.value }))}
                    readOnly={!isEditing}
                    />
                  </div>
                  <div className="form-column">
                    <label>Last Name</label>
                    <input
                      type="text"
                      name="lastName"
                      value={adminInfo.lastName}
                      onChange={(e) => setAdminInfo(prev => ({...prev, lastName: e.target.value}))}
                      readOnly={!isEditing}
                    />
                    <label>Password</label>
                    <input 
                    type="text" 
                    value={adminInfo.password}
                    onChange={(e) =>
                      setAdminInfo((prev) => ({ ...prev, password: e.target.value }))
                    }
                    readOnly
                    onClick={() => setShowPasswordModal(true)}
                    style={{ cursor: 'pointer' }}
                    />
                  </div>
                  <div className="form-column profile-column">
                    <div className="profile-pic-wrapper">
                      <div className="profile-pic-placeholder">
                        <img
                          src={
                            adminProfilePic
                            ? adminProfilePic.startsWith("http") || adminProfilePic.startsWith("blob:")
                            ? adminProfilePic
                            : `${API_URL}${adminProfilePic}`
                            : "/user.png"
                          }
                          alt="Profile"
                          className="profile-avatar-preview"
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
                                <input type="file" accept="image/*" onChange={handleProfileFileChange} style={{ display: "none" }} />
                              </label>
                              <button className="popup-option delete" onClick={handleDeletePhoto}>Delete Photo</button>
                              <button className="popup-option cancel" onClick={() => setShowEditOptions(false)}>Cancel</button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <label>Role</label>
                    <input type="text" value="Admin" readOnly />
                  </div>
                </div>

                <div className="create-btn-wrapper">
                  {!isEditing && (
                    <button className="create-btn" onClick={() => setIsEditing(true)}>Edit</button>
                  )}
                  {isEditing && (
                    <button className="create-btn" onClick={handleSave}>Save Changes</button>
                  )}
                </div>

              </div>
            </div>
          )}
        </div>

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
    <div className="notification-panel" onClick={(e) => e.stopPropagation()}>
      <button className="close-btn" onClick={() => setShowNotificationPanel(false)}>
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
              onClick={async () => {
                handleMarkAsRead(n.id);
                if (n.project_id) {
                  try {
                    const res = await axios.get(
                      `${API_URL}/api/projects/${n.project_id}`
                    );
                    setShowNotificationArticle(res.data);
                    setShowNotificationPanel(false); // Close notification panel when viewing article
                  } catch (err) {
                    console.error("Failed to fetch project:", err);
                    alert("Failed to load article details.");
                  }
                }
              }}
              style={{ cursor: n.project_id ? 'pointer' : 'default' }}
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
                      await axios.delete(`${API_URL}/api/status/${n.id}`, {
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


      </header>

      <section className="stats-row">
        {[
          {
            value: totalStudents ?? 0,
            label: "Students",
            className: "stat-student",
          },
          {
            value: totalFaculty ?? 0,
            label: "Faculty",
            className: "stat-faculty",
          },
          {
            value: totalEncoders ?? 0,
            label: "Encoders",
            className: "stat-encoder",
          },
          {
            value: totalCapstone ?? 0,
            label: "Capstones",
            className: "stat-capstone",
          },
          {
            value: totalThesis ?? 0,
            label: "Thesis",
            className: "stat-thesis",
          },
        ].map((card) => (
          <div className={`stat-card bubble-card ${card.className}`} key={card.label}>
            <div className="stat-center-content">
              <div className="stat-value">{card.value}</div>
              <p className="stat-label">{card.label}</p>
            </div>
            </div>
        ))}
      </section>

      <section className="analytics-grid">
        <div className="data-card monthly-card">
          <div className="month-header">
            <h3 className="monthly-title">Monthly Visits</h3>
            </div>
          <div className="chart-container graph-short">
            <div className="filter-row vertical-filters filters-inside">
              <select className="month-dropdown" value={selectedMonth} onChange={handleMonthChange}>
                {monthDropdownOrder.map((name) => (
                  <option key={name} value={monthNames.indexOf(name)}>
                    {name}
                  </option>
                ))}
              </select>
              <select className="month-dropdown" value={selectedYear} onChange={handleYearChange}>
                {yearOptions.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
              <select
                className={`month-dropdown role-dropdown role-${selectedRole}`}
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
              >
                <option value="all">All</option>
                <option value="student">Students</option>
                <option value="faculty">Faculty</option>
                <option value="encoder">Encoders</option>
              </select>
          </div>
            <Bar key={`${selectedMonth}-${selectedYear}-${selectedRole}-${dailyVisits.labels.join(",")}`} data={getChartData()} options={chartOptions} />
            </div>
            </div>

        <div className="data-card yearly-card">
          <div className="month-header">
            <h3 className="monthly-title">Yearly Visits</h3>
            </div>
          <div className="chart-container graph-short">
            <Line data={yearlyLineData} options={yearlyLineOptions} plugins={[lineValueBubblePlugin]} />
          </div>
        </div>
      </section>

      <section className="lower-grid">
        <div className="data-card program-usage-card">
          <h3>Programs Commonly Using the System</h3>
          <div className="program-bars-horizontal">
            {selectedRole === 'encoder' ? (
              <div style={{ padding: '20px', textAlign: 'center', color: '#64748b' }}>
                Encoders do not have programs assigned.
              </div>
            ) : processedProgramUsage && processedProgramUsage.length > 0 ? (
              processedProgramUsage.map((programData, index) => {
                if (selectedRole === 'all') {
                  // Show 2 separate progress bars for student and faculty
                  // Use fixed scale: 0-10 for better visualization
                  const fixedMax = 10;
                  const studentPercentage = Math.min(Math.round((programData.student / fixedMax) * 100), 100);
                  const facultyPercentage = Math.min(Math.round((programData.faculty / fixedMax) * 100), 100);
                  const totalCount = programData.total;
                  
                  return (
                    <div key={programData.program || index} className="program-row-horizontal">
                      <div className="program-info">
                        <span className="program-name">{programData.program || 'Unknown'}</span>
                        <span className="program-count">{totalCount}</span>
                      </div>
                      <div className="bars-container">
                        {/* Student progress bar - always shown */}
                        <div className="bar-track-horizontal">
                          <div
                            className="bar-fill-horizontal"
                            style={{ 
                              width: `${studentPercentage}%`,
                              backgroundColor: studentColor
                            }}
                  ></div>
            </div>
                        {/* Faculty progress bar - always shown */}
                        <div className="bar-track-horizontal">
                          <div
                            className="bar-fill-horizontal"
                            style={{ 
                              width: `${facultyPercentage}%`,
                              backgroundColor: facultyColor
                            }}
                          ></div>
            </div>
                      </div>
                    </div>
                  );
                } else {
                  // Single role selected - show one progress bar
                  // Use fixed scale: 0-10 for better visualization
                  const fixedMax = 10;
                  const percentage = Math.min(Math.round((programData.count / fixedMax) * 100), 100);
                  const color = selectedRole === 'student' ? studentColor : facultyColor;
                  
                  return (
                    <div key={programData.program || index} className="program-row-horizontal">
                      <div className="program-info">
                        <span className="program-name">{programData.program || 'Unknown'}</span>
                        <span className="program-count">{programData.count}</span>
                      </div>
                      <div className="bars-container">
                        <div className="bar-track-horizontal">
                          <div
                            className="bar-fill-horizontal"
                            style={{ 
                              width: `${percentage}%`,
                              backgroundColor: color
                            }}
                          ></div>
                        </div>
                      </div>
                    </div>
                  );
                }
              })
            ) : (
              <div style={{ padding: '20px', textAlign: 'center', color: '#64748b' }}>
                No programs available. Please add programs in the encoder panel.
              </div>
            )}
          </div>
        </div>

        <div className="data-card titles-card">
          <div className="titles-header">
            <h3>List of Titles</h3>
            <div className="sort-controls">
              <select
                className="program-sort-dropdown"
                value={sortOption}
                onChange={(e) => setSortOption(e.target.value)}
              >
                <option value="all">All Programs</option>
                {uniquePrograms.map((program) => (
                  <option key={program} value={program}>
                    {program}
                  </option>
                ))}
              </select>
              </div>
              </div>
          <div className="titles-list">
            {sortedTitles.map((t, index) => (
              <div 
                key={index} 
                className="title-row"
                onClick={() => setShowArticle(t)}
                style={{ cursor: 'pointer' }}
              >
                <div>
                  <p className="title-name">{t.title}</p>
                  <p className="title-program">{t.program || "N/A"}</p>
            </div>
                <span className="title-date">
                  {t.published_date || t.published
                    ? (() => {
                        const dateStr = String(t.published_date || t.published || "").trim();
                        // Check if it's year-only format (YYYY)
                        if (/^\d{4}$/.test(dateStr)) {
                          return dateStr;
                        }
                        // Try to parse as a date
                        const dateObj = new Date(dateStr);
                        // Check if date is valid
                        if (!isNaN(dateObj.getTime())) {
                          return dateObj.toLocaleDateString();
                        }
                        // If date parsing fails, just display as-is
                        return dateStr || "N/A";
                      })()
                    : "N/A"}
                </span>
          </div>
            ))}
          </div>
        </div>
      </section>

      {/* Show Article Popup - Similar to Encoder Panel */}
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
                    const dateStr = (showArticle.published_date || showArticle.published) ? String(showArticle.published_date || showArticle.published || "").trim() : "";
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

      {/* Feedback Management Panel - Enhanced Design */}
      {showFeedbackPanel && (
        <div
          className="notification-panel-overlay"
          onClick={() => setShowFeedbackPanel(false)}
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
          }}
        >
          <div
            className="notification-panel"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: "1000px",
              width: "95%",
              maxHeight: "90vh",
              backgroundColor: "#ffffff",
              borderRadius: "12px",
              boxShadow: "0 10px 40px rgba(0, 0, 0, 0.2)",
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* Header */}
            <div style={{
              padding: "20px 24px",
              borderBottom: "2px solid #f0f0f0",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              backgroundColor: "#f8f9fa",
            }}>
              <h2 style={{ margin: 0, fontSize: "24px", fontWeight: "600", color: "#1a1a1a" }}>
                📬 Feedback Management
              </h2>
              <button
                className="close-btn"
                onClick={() => setShowFeedbackPanel(false)}
                style={{
                  background: "none",
                  border: "none",
                  fontSize: "28px",
                  cursor: "pointer",
                  color: "#666",
                  padding: "0",
                  width: "32px",
                  height: "32px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: "50%",
                  transition: "all 0.2s",
                }}
                onMouseEnter={(e) => {
                  e.target.style.backgroundColor = "#e0e0e0";
                  e.target.style.color = "#333";
                }}
                onMouseLeave={(e) => {
                  e.target.style.backgroundColor = "transparent";
                  e.target.style.color = "#666";
                }}
              >
                ×
              </button>
            </div>

            {/* Filter buttons */}
            <div style={{
              padding: "20px 24px",
              borderBottom: "1px solid #f0f0f0",
              display: "flex",
              gap: "12px",
            }}>
              {[
                { label: "All", value: null },
                { label: "Unread", value: "unread" },
                { label: "Read", value: "read" },
                { label: "Replied", value: "replied" }
              ].map((filter) => (
                <button
                  key={filter.label}
                  onClick={() => setFilterStatus(filter.value)}
                  style={{
                    flex: 1,
                    padding: "10px 16px",
                    fontSize: "14px",
                    fontWeight: "600",
                    backgroundColor: filterStatus === filter.value ? "#4F46E5" : "#f3f4f6",
                    color: filterStatus === filter.value ? "white" : "#6b7280",
                    border: "none",
                    borderRadius: "8px",
                    cursor: "pointer",
                    transition: "all 0.2s",
                  }}
                  onMouseEnter={(e) => {
                    if (filterStatus !== filter.value) {
                      e.target.style.backgroundColor = "#e5e7eb";
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (filterStatus !== filter.value) {
                      e.target.style.backgroundColor = "#f3f4f6";
                    }
                  }}
                >
                  {filter.label}
                </button>
              ))}
            </div>

            {/* Content */}
            <div style={{ padding: "24px", overflowY: "auto", flex: 1 }}>
              {feedbackList.length === 0 ? (
                <div style={{
                  textAlign: "center",
                  padding: "60px 20px",
                  color: "#999",
                }}>
                  <div style={{ fontSize: "64px", marginBottom: "16px" }}>📭</div>
                  <p style={{ margin: 0, fontSize: "18px", fontWeight: "500" }}>No feedback found</p>
                  <p style={{ margin: "8px 0 0 0", fontSize: "14px", color: "#bbb" }}>
                    {filterStatus ? `No ${filterStatus} feedback` : "No feedback submitted yet"}
                  </p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
                  {feedbackList.map((feedback) => (
                    <div
                      key={feedback.feedbackId}
                      style={{
                        border: `2px solid ${feedback.status === 'unread' ? '#ef4444' : feedback.status === 'replied' ? '#10b981' : '#3b82f6'}`,
                        borderRadius: "12px",
                        padding: "24px",
                        backgroundColor: feedback.status === 'unread' ? '#fef2f2' : feedback.status === 'replied' ? '#f0fdf4' : '#eff6ff',
                        transition: "all 0.2s",
                        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.05)",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.1)";
                        e.currentTarget.style.transform = "translateY(-2px)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.boxShadow = "0 2px 8px rgba(0, 0, 0, 0.05)";
                        e.currentTarget.style.transform = "translateY(0)";
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", marginBottom: "16px" }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "12px" }}>
                            <div style={{
                              fontSize: "20px",
                              fontWeight: "600",
                              color: "#1a1a1a",
                            }}>
                              {feedback.title || "No Title"}
                            </div>
                            <span style={{
                              padding: "4px 12px",
                              borderRadius: "20px",
                              fontSize: "12px",
                              fontWeight: "600",
                              backgroundColor: feedback.category === "student" ? "#dbeafe" :
                                             feedback.category === "faculty" ? "#f3e5f5" : "#fff3e0",
                              color: feedback.category === "student" ? "#1e40af" :
                                     feedback.category === "faculty" ? "#7c3aed" : "#d97706",
                              textTransform: "capitalize",
                            }}>
                              {feedback.category}
                            </span>
                            <span style={{
                              padding: "4px 12px",
                              borderRadius: "20px",
                              fontSize: "12px",
                              fontWeight: "600",
                              backgroundColor: feedback.status === 'unread' ? '#fee2e2' :
                                             feedback.status === 'replied' ? '#d1fae5' : '#dbeafe',
                              color: feedback.status === 'unread' ? '#dc2626' :
                                     feedback.status === 'replied' ? '#059669' : '#2563eb',
                              textTransform: "uppercase",
                            }}>
                              {feedback.status}
                            </span>
                          </div>
                          <div style={{
                            fontSize: "14px",
                            color: "#666",
                            marginBottom: "12px",
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                          }}>
                            <span style={{ fontWeight: "600", color: "#333" }}>
                              👤 {feedback.firstName} {feedback.lastName}
                            </span>
                            <span style={{ color: "#999" }}>•</span>
                            <span style={{ color: "#999" }}>{feedback.username}</span>
                          </div>
                          <div style={{
                            fontSize: "15px",
                            color: "#333",
                            lineHeight: "1.7",
                            marginBottom: "16px",
                            padding: "16px",
                            backgroundColor: "#ffffff",
                            borderRadius: "8px",
                            border: "1px solid #e5e7eb",
                          }}>
                            {feedback.message}
                          </div>
                          {feedback.reply && (
                            <div style={{
                              marginTop: "16px",
                              padding: "16px",
                              backgroundColor: "#ffffff",
                              borderRadius: "8px",
                              borderLeft: "4px solid #10b981",
                            }}>
                              <div style={{
                                fontSize: "14px",
                                fontWeight: "600",
                                color: "#10b981",
                                marginBottom: "8px",
                                display: "flex",
                                alignItems: "center",
                                gap: "6px",
                              }}>
                                ✓ Your Reply
                              </div>
                              <div style={{
                                fontSize: "14px",
                                color: "#333",
                                lineHeight: "1.6",
                              }}>
                                {feedback.reply}
                              </div>
                            </div>
                          )}
                          <div style={{
                            marginTop: "16px",
                            fontSize: "12px",
                            color: "#999",
                            display: "flex",
                            alignItems: "center",
                            gap: "12px",
                          }}>
                            <span>📅 {new Date(feedback.created_at).toLocaleString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}</span>
                          </div>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginLeft: "16px" }}>
                          {feedback.status === "unread" && (
                            <button
                              onClick={() => handleMarkFeedbackAsRead(feedback.feedbackId)}
                              style={{
                                padding: "8px 16px",
                                fontSize: "13px",
                                fontWeight: "600",
                                backgroundColor: "#3b82f6",
                                color: "white",
                                border: "none",
                                borderRadius: "6px",
                                cursor: "pointer",
                                transition: "all 0.2s",
                                whiteSpace: "nowrap",
                              }}
                              onMouseEnter={(e) => {
                                e.target.style.backgroundColor = "#2563eb";
                                e.target.style.transform = "translateY(-1px)";
                              }}
                              onMouseLeave={(e) => {
                                e.target.style.backgroundColor = "#3b82f6";
                                e.target.style.transform = "translateY(0)";
                              }}
                            >
                              ✓ Mark Read
                            </button>
                          )}
                          {!feedback.reply && (
                            <button
                              onClick={() => {
                                setSelectedFeedback(selectedFeedback === feedback.feedbackId ? null : feedback.feedbackId);
                                if (selectedFeedback !== feedback.feedbackId) {
                                  setReplyText("");
                                }
                              }}
                              style={{
                                padding: "8px 16px",
                                fontSize: "13px",
                                fontWeight: "600",
                                backgroundColor: selectedFeedback === feedback.feedbackId ? "#6c757d" : "#10b981",
                                color: "white",
                                border: "none",
                                borderRadius: "6px",
                                cursor: "pointer",
                                transition: "all 0.2s",
                                whiteSpace: "nowrap",
                              }}
                              onMouseEnter={(e) => {
                                if (selectedFeedback !== feedback.feedbackId) {
                                  e.target.style.backgroundColor = "#059669";
                                }
                              }}
                              onMouseLeave={(e) => {
                                if (selectedFeedback !== feedback.feedbackId) {
                                  e.target.style.backgroundColor = "#10b981";
                                }
                              }}
                            >
                              {selectedFeedback === feedback.feedbackId ? "✕ Cancel" : "💬 Reply"}
                            </button>
                          )}
                        </div>
                      </div>
                      {selectedFeedback === feedback.feedbackId && !feedback.reply && (
                        <div style={{
                          marginTop: "20px",
                          padding: "20px",
                          backgroundColor: "#f9fafb",
                          borderRadius: "8px",
                          border: "2px solid #e5e7eb",
                        }}>
                          <label style={{
                            display: "block",
                            marginBottom: "8px",
                            fontWeight: "600",
                            color: "#1a1a1a",
                            fontSize: "14px",
                          }}>
                            Your Reply:
                          </label>
                          <textarea
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder="Enter your reply to this feedback..."
                            rows="4"
                            style={{
                              width: "100%",
                              padding: "12px 16px",
                              borderRadius: "8px",
                              border: "2px solid #e5e7eb",
                              resize: "vertical",
                              fontSize: "14px",
                              fontFamily: "inherit",
                              marginBottom: "12px",
                              transition: "all 0.2s",
                            }}
                            onFocus={(e) => {
                              e.target.style.borderColor = "#4F46E5";
                              e.target.style.outline = "none";
                            }}
                            onBlur={(e) => {
                              e.target.style.borderColor = "#e5e7eb";
                            }}
                          />
                          <button
                            onClick={() => handleReply(feedback.feedbackId)}
                            disabled={!replyText.trim()}
                            style={{
                              width: "100%",
                              padding: "12px 24px",
                              fontSize: "15px",
                              fontWeight: "600",
                              backgroundColor: replyText.trim() ? "#10b981" : "#9ca3af",
                              color: "white",
                              border: "none",
                              borderRadius: "8px",
                              cursor: replyText.trim() ? "pointer" : "not-allowed",
                              transition: "all 0.2s",
                            }}
                            onMouseEnter={(e) => {
                              if (replyText.trim()) {
                                e.target.style.backgroundColor = "#059669";
                                e.target.style.transform = "translateY(-1px)";
                              }
                            }}
                            onMouseLeave={(e) => {
                              if (replyText.trim()) {
                                e.target.style.backgroundColor = "#10b981";
                                e.target.style.transform = "translateY(0)";
                              }
                            }}
                          >
                            ✓ Send Reply
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


export default Dashboard;
