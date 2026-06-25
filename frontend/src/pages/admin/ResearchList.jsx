import React, { useEffect, useState } from "react"; 
import axios from "axios";
import "./styles/researchList.css";
import { io } from "socket.io-client";
import API from "../../api/api";

function ResearchList({ activeSection }) {
  const [projects, setProjects] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const [showArticle, setShowArticle] = useState(null);
  const [showSuggestionPopup, setShowSuggestionPopup] = useState(false);
  const [suggestionText, setSuggestionText] = useState("");
  const [selectedProject, setSelectedProject] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOption, setSortOption] = useState("ascending");

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";
  
  // Get program options from localStorage (same as encoder panel)
  const [programOptions] = useState(() => {
    const stored = localStorage.getItem("programOptions");
    if (!stored) {
      const defaultPrograms = [
        { name: "BSMATH", description: "Bachelor of Science in Mathematics" },
        { name: "BSMRS", description: "Bachelor of Science in Mathematics with Research Specialization" },
        { name: "BSCRIM", description: "Bachelor of Science in Criminology" },
        { name: "BSBA", description: "Bachelor of Science in Business Administration" },
        { name: "BSBIO", description: "Bachelor of Science in Biology" },
        { name: "BSAM", description: "Bachelor of Science in Applied Mathematics" },
        { name: "BSIT", description: "Bachelor of Science in Information and Technology" }
      ];
      return defaultPrograms;
    }
    const parsed = JSON.parse(stored);
    if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'string') {
      const migrated = parsed.map(name => {
        const descriptions = {
          "BSMATH": "Bachelor of Science in Mathematics",
          "BSMRS": "Bachelor of Science in Mathematics with Research Specialization",
          "BSCRIM": "Bachelor of Science in Criminology",
          "BSBA": "Bachelor of Science in Business Administration",
          "BSBIO": "Bachelor of Science in Biology",
          "BSAM": "Bachelor of Science in Applied Mathematics",
          "BSIT": "Bachelor of Science in Information and Technology"
        };
        return { name: name, description: descriptions[name] || name };
      });
      return migrated;
    }
    return parsed;
  });

  useEffect(() => {
    const fetchAllProjects = async () => {
      try {
        const res = await API.get(`/projects/all`);
        let data = Array.isArray(res.data) ? res.data : [];

        if (activeSection?.toLowerCase() === "capstone") {
          data = data.filter((p) => p.project_type?.toLowerCase() === "capstone");
        } else if (activeSection?.toLowerCase() === "thesis") {
          data = data.filter((p) => p.project_type?.toLowerCase() === "thesis");
        }

        setProjects(data);
      } catch (err) {
        console.error("Failed to fetch all projects:", err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchAllProjects();
  }, [activeSection]);

  const handleView = (item) => setShowArticle(item);

  const getCurrentUser = () => {
    try {
      let user = null;
      const sessionUser = sessionStorage.getItem("currentUser");
      if (sessionUser) user = JSON.parse(sessionUser);
      if (!user) {
        const localUser = localStorage.getItem("currentUser");
        if (localUser) user = JSON.parse(localUser);
      }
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
  const { user_id, role } = getCurrentUser();

  useEffect(() => {
    const socket = io(`${API_URL}`, {
      query: { user_id, role },
    });
    socket.on("newNotification", (data) => {
      if (
        data.recipient_id === user_id ||
        data.recipient_type === role ||
        (["student", "faculty", "encoder"].includes(data.recipient_type) &&
          data.recipient_type === role)
      ) {
        setNotifications((prev) => [data, ...prev]);
        console.log("📢 New Notification:", data);
      }
    });
    return () => socket.disconnect();
  }, [user_id, role]);

  const handleSuggest = (project) => {
    setSelectedProject(project);
    setSuggestionText("");
    setShowSuggestionPopup(true);
  };

  const handleSendSuggestion = async () => {
    if (!suggestionText.trim()) {
      alert("Please enter a suggestion before sending.");
      return;
    }

    try {
      await API.post(`/notifications/suggestion`, {
        user_id,
        title: `Admin suggested a correction for "${selectedProject.title}"`,
        suggestion: suggestionText,
        project_id: selectedProject.id,
        type: "suggestion",
        recipient_type: "encoder",
      });

      alert("Suggestion sent successfully to the encoder!");
      setShowSuggestionPopup(false);
      setSuggestionText("");
    } catch (err) {
      console.error("Failed to send suggestion:", err);
      alert("Failed to send suggestion.");
    }
  };

  // Filter and sort projects
  const filteredAndSortedProjects = React.useMemo(() => {
    let filtered = projects.filter((item) => {
      const matchesSearch = item.title
        ?.toLowerCase()
        .includes(searchQuery.toLowerCase());
      return matchesSearch;
    });

    // Sort projects
    filtered.sort((a, b) => {
      switch (sortOption) {
        case "ascending":
          const getYearA = (dateStr) => {
            if (!dateStr) return 0;
            const str = String(dateStr).trim();
            if (/^\d{4}$/.test(str)) return parseInt(str, 10);
            const yearMatch = str.match(/^\d{4}/);
            if (yearMatch) return parseInt(yearMatch[0], 10);
            try {
              const dateObj = new Date(str);
              if (!isNaN(dateObj.getTime())) return dateObj.getFullYear();
            } catch (e) {}
            return 0;
          };
          return getYearA(a.published_date) - getYearA(b.published_date);
        case "descending":
          const getYearB = (dateStr) => {
            if (!dateStr) return 0;
            const str = String(dateStr).trim();
            if (/^\d{4}$/.test(str)) return parseInt(str, 10);
            const yearMatch = str.match(/^\d{4}/);
            if (yearMatch) return parseInt(yearMatch[0], 10);
            try {
              const dateObj = new Date(str);
              if (!isNaN(dateObj.getTime())) return dateObj.getFullYear();
            } catch (e) {}
            return 0;
          };
          return getYearB(b.published_date) - getYearB(a.published_date);
        case "a-z":
          return (a.title || "").localeCompare(b.title || "");
        case "z-a":
          return (b.title || "").localeCompare(a.title || "");
        default:
          return 0;
      }
    });

    return filtered;
  }, [projects, searchQuery, sortOption]);

  return (
    <div className="admin-research-container">
      <h2 className="research-title">
        {activeSection?.toLowerCase() === "capstone"
          ? "Capstone List"
          : activeSection?.toLowerCase() === "thesis"
          ? "Thesis List"
          : "Research List"}
      </h2>

      {/* Search and Sort Controls */}
      <div className="research-controls">
        <div className="search-container">
          <input
            type="text"
            className="research-search"
            placeholder="Search by title..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <i className="fa fa-search search-icon"></i>
        </div>
        <div className="sort-container">
          <select
            className="research-sort"
            value={sortOption}
            onChange={(e) => setSortOption(e.target.value)}
          >
            <option value="ascending">Ascending (Published Date)</option>
            <option value="descending">Descending (Published Date)</option>
            <option value="a-z">A-Z</option>
            <option value="z-a">Z-A</option>
          </select>
        </div>
      </div>

      {isLoading ? (
        <p className="loading-text">Loading projects...</p>
      ) : filteredAndSortedProjects.length === 0 ? (
        <p className="no-projects-text">No projects found.</p>
      ) : (
        <ul className="research-list">
          {filteredAndSortedProjects.map((item, index) => (
            <li key={index} className="research-item">
              <div className="research-text">
                <p className="title" onClick={() => handleView(item)} style={{ cursor: 'pointer' }}>
                  {item.title}
                </p>
                <p className="published-date">
                  Published: {item.published_date
                    ? (() => {
                        const dateStr = String(item.published_date).trim();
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
                        return dateStr;
                      })()
                    : "N/A"}
                </p>
              </div>
              <div className="button-group">
                <button
                  className="suggestion-btn"
                  title="Suggest Correction"
                  onClick={() => handleSuggest(item)}
                >
                  <i className="far fa-comments"></i>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Suggestion Popup */}
      {showSuggestionPopup && (
        <div className="popup-overlay suggestion-popup">
          <div className="popup-content suggestion-modal">
            <button className="close-btn suggestion-close-btn" onClick={() => setShowSuggestionPopup(false)}>
              ✖
            </button>
            <h2 className="suggestion-modal-title">Suggest Correction</h2>
            <div className="suggestion-project-info">
              <p className="suggestion-label">Project Title:</p>
              <p className="suggestion-project-title">
                {selectedProject?.title}
              </p>
            </div>
            <div className="suggestion-textarea-container">
              <label className="suggestion-textarea-label">Your Suggestion:</label>
              <textarea
                value={suggestionText}
                onChange={(e) => setSuggestionText(e.target.value)}
                placeholder="Type your suggested correction here..."
                className="suggestion-textarea"
              ></textarea>
            </div>
            <button className="suggestion-send-btn" onClick={handleSendSuggestion}>
              <i className="far fa-paper-plane"></i>
              Send Suggestion
            </button>
          </div>
        </div>
      )}

      {/* VIEW ARTICLE POPUP - Matching Encoder Panel Design */}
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

            {/* Abstract */}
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
    </div>
  );
}

export default ResearchList;
