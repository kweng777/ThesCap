import React, { useState, useEffect } from "react";
import { getResearchThemesTable } from "../api/searchApi";

const DEFAULT_CONTAINER_STYLE = {
  backgroundColor: "#ffffff",
  borderRadius: "24px",
  padding: "2rem",
  boxShadow: "0 4px 20px rgba(0, 0, 0, 0.05)",
  border: "1px solid #f1f5f9",
  width: "100%",
  maxHeight: "420px",
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
};

const TREND_COLORS = {
  Emerging: { bg: "#dcfce7", text: "#166534", border: "#86efac" },
  Stable: { bg: "#fef3c7", text: "#854d0e", border: "#fde047" },
  Declining: { bg: "#fee2e2", text: "#991b1b", border: "#fca5a5" },
};

// Simple text-based sparkline
const Sparkline = ({ values, years }) => {
  if (!values || values.length === 0) return <span style={{ color: "#94a3b8" }}>No data</span>;
  
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  
  // Unicode block characters for sparkline
  const blocks = ["▁", "▂", "▃", "▄", "▅", "▆", "▇", "█"];
  
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
      <span style={{ fontSize: "0.85rem", fontFamily: "monospace", color: "#475569" }}>
        {values.map((val, idx) => {
          const normalized = (val - min) / range;
          const blockIndex = Math.floor(normalized * (blocks.length - 1));
          return blocks[blockIndex] || blocks[0];
        }).join("")}
      </span>
      <span style={{ fontSize: "0.75rem", color: "#94a3b8", marginLeft: "8px" }}>
        {years[0]}-{years[years.length - 1]}
      </span>
    </div>
  );
};

function ResearchThemesTable({ 
  containerStyle = {},
  selectedProgram = null,
  onProgramChange = null,
  showProgramFilter = false
}) {
  const [themes, setThemes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [programOptions, setProgramOptions] = useState([]);

  // Load programs from localStorage
  useEffect(() => {
    const loadPrograms = () => {
      try {
        const stored = localStorage.getItem("programOptions");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            const programs = parsed.map((item) => {
              if (typeof item === "string") {
                return { name: item, description: item };
              }
              return { name: item.name, description: item.description || item.name };
            });
            setProgramOptions(programs);
            return;
          }
        }
        setProgramOptions([]);
      } catch (err) {
        console.error("Error loading programOptions:", err);
        setProgramOptions([]);
      }
    };

    loadPrograms();
    const interval = setInterval(loadPrograms, 500);
    return () => clearInterval(interval);
  }, []);

  // Fetch themes data
  useEffect(() => {
    const fetchThemes = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await getResearchThemesTable(selectedProgram || "");
        if (res.data && res.data.success) {
          setThemes(res.data.themes || []);
          setError(null);
        } else {
          setThemes([]);
          setError(res.data?.error || "Failed to load research themes");
        }
      } catch (err) {
        console.error("Failed to fetch research themes:", err);
        setThemes([]);
        setError(err.message || "Failed to fetch research themes. Please check if the server is running.");
      } finally {
        setLoading(false);
      }
    };

    fetchThemes();
  }, [selectedProgram]);

  const mergedContainerStyle = { ...DEFAULT_CONTAINER_STYLE, ...containerStyle };

  return (
    <div style={mergedContainerStyle}>
      {/* Header with title and filter */}
      <div style={{ 
        display: "flex", 
        justifyContent: "space-between", 
        alignItems: "center", 
        marginBottom: "1.5rem", 
        position: "relative", 
        width: "100%",
        flexWrap: "wrap",
        gap: "1rem"
      }}>
        <h3
          style={{
            fontSize: "1.3rem",
            fontWeight: "bold",
            color: "#0f172a",
            margin: 0,
            flex: showProgramFilter ? "0 1 auto" : 1,
            textAlign: "center",
            minWidth: showProgramFilter ? "200px" : "auto"
          }}
        >
          Research Themes
        </h3>
        {/* Program Filter - Always visible when showProgramFilter is true */}
        {showProgramFilter && (
          <div style={{ 
            display: "flex", 
            alignItems: "center", 
            gap: "8px",
            flex: "0 0 auto",
            marginLeft: "auto"
          }}>
            <label style={{ 
              fontSize: "0.9rem", 
              fontWeight: "600", 
              color: "#475569", 
              whiteSpace: "nowrap",
              userSelect: "none"
            }}>
              Filter by Program:
            </label>
            <select
              value={selectedProgram || ""}
              onChange={(e) => {
                if (onProgramChange) {
                  onProgramChange(e.target.value);
                }
              }}
              style={{
                padding: "0.6rem 1rem",
                paddingRight: "2.5rem",
                borderRadius: "10px",
                border: "1.5px solid #cbd5e1",
                fontSize: "0.9rem",
                fontWeight: "600",
                backgroundColor: "#ffffff",
                color: "#1e293b",
                cursor: "pointer",
                minWidth: "160px",
                boxShadow: "0 2px 6px rgba(0, 0, 0, 0.08)",
                outline: "none",
                transition: "all 0.2s ease",
                textAlign: "left",
                textAlignLast: "left",
                appearance: "none",
                backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 10 10'%3E%3Cpath fill='%23475569' d='M5 7L1 3h8z'/%3E%3C/svg%3E\")",
                backgroundRepeat: "no-repeat",
                backgroundPosition: "right 12px center",
              }}
              onFocus={(e) => {
                e.target.style.borderColor = "#3b82f6";
                e.target.style.boxShadow = "0 2px 8px rgba(59, 130, 246, 0.2)";
              }}
              onBlur={(e) => {
                e.target.style.borderColor = "#cbd5e1";
                e.target.style.boxShadow = "0 2px 6px rgba(0, 0, 0, 0.08)";
              }}
              onMouseEnter={(e) => {
                e.target.style.borderColor = "#94a3b8";
              }}
              onMouseLeave={(e) => {
                if (document.activeElement !== e.target) {
                  e.target.style.borderColor = "#cbd5e1";
                }
              }}
            >
              <option value="">All Programs</option>
              {programOptions.length > 0 ? (
                programOptions.map((prog) => (
                  <option key={prog.name} value={prog.name}>
                    {prog.name}
                  </option>
                ))
              ) : (
                <option value="" disabled>Loading programs...</option>
              )}
            </select>
          </div>
        )}
      </div>

      {/* Table */}
      <div style={{ flex: 1, overflow: "auto" }}>
        {loading ? (
          <p style={{ textAlign: "center", marginTop: "2rem", fontSize: "0.85rem", color: "#94a3b8" }}>
            Loading themes...
          </p>
        ) : error ? (
          <div style={{ textAlign: "center", marginTop: "2rem", padding: "1rem" }}>
            <p style={{ fontSize: "0.9rem", color: "#dc2626", marginBottom: "0.5rem", fontWeight: "600" }}>
              Error loading research themes
            </p>
            <p style={{ fontSize: "0.85rem", color: "#94a3b8" }}>
              {error}
            </p>
            <p style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "0.5rem" }}>
              Please check the browser console for more details or ensure the backend server is running on port 8000.
            </p>
          </div>
        ) : themes.length === 0 ? (
          <p style={{ textAlign: "center", marginTop: "2rem", fontSize: "0.85rem", color: "#94a3b8" }}>
            {selectedProgram ? "No themes found for selected program." : "No themes available. Select a program to view themes."}
          </p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "2px solid #e2e8f0" }}>
                <th style={{ padding: "0.75rem", textAlign: "left", fontSize: "0.85rem", fontWeight: "600", color: "#475569" }}>
                  Research Theme
                </th>
                <th style={{ padding: "0.75rem", textAlign: "center", fontSize: "0.85rem", fontWeight: "600", color: "#475569" }}>
                  Trend
                </th>
                <th style={{ padding: "0.75rem", textAlign: "left", fontSize: "0.85rem", fontWeight: "600", color: "#475569" }}>
                  Publication Trend
                </th>
                <th style={{ padding: "0.75rem", textAlign: "left", fontSize: "0.85rem", fontWeight: "600", color: "#475569" }}>
                  Top Keywords
                </th>
                <th style={{ padding: "0.75rem", textAlign: "left", fontSize: "0.85rem", fontWeight: "600", color: "#475569" }}>
                  Notes
                </th>
              </tr>
            </thead>
            <tbody>
              {themes.map((theme, idx) => (
                <tr
                  key={idx}
                  style={{
                    borderBottom: "1px solid #f1f5f9",
                    transition: "background-color 0.2s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = "#f8fafc";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = "transparent";
                  }}
                >
                  <td style={{ padding: "1rem 0.75rem" }}>
                    <div style={{ fontWeight: "600", color: "#0f172a", fontSize: "0.9rem" }}>
                      {theme.theme}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "#64748b", marginTop: "4px" }}>
                      {theme.total_count} {theme.total_count === 1 ? "project" : "projects"}
                    </div>
                  </td>
                  <td style={{ padding: "1rem 0.75rem", textAlign: "center" }}>
                    <span
                      style={{
                        padding: "0.4rem 0.8rem",
                        borderRadius: "8px",
                        fontSize: "0.8rem",
                        fontWeight: "600",
                        backgroundColor: TREND_COLORS[theme.trend]?.bg || "#f1f5f9",
                        color: TREND_COLORS[theme.trend]?.text || "#475569",
                        border: `1px solid ${TREND_COLORS[theme.trend]?.border || "#cbd5e1"}`,
                        display: "inline-block",
                      }}
                    >
                      {theme.trend}
                    </span>
                  </td>
                  <td style={{ padding: "1rem 0.75rem" }}>
                    {theme.sparkline && (
                      <Sparkline values={theme.sparkline.values} years={theme.sparkline.years} />
                    )}
                  </td>
                  <td style={{ padding: "1rem 0.75rem" }}>
                    {theme.top_keywords && theme.top_keywords.length > 0 ? (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                        {theme.top_keywords.map((kw, kwIdx) => (
                          <span
                            key={kwIdx}
                            style={{
                              padding: "0.25rem 0.5rem",
                              backgroundColor: "#f1f5f9",
                              borderRadius: "6px",
                              fontSize: "0.75rem",
                              color: "#475569",
                              fontWeight: "500",
                            }}
                          >
                            {kw}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span style={{ color: "#94a3b8", fontSize: "0.8rem" }}>No keywords</span>
                    )}
                  </td>
                  <td style={{ padding: "1rem 0.75rem" }}>
                    {theme.notes ? (
                      <span style={{ fontSize: "0.8rem", color: "#64748b", fontStyle: "italic" }}>
                        {theme.notes}
                      </span>
                    ) : (
                      <span style={{ color: "#94a3b8", fontSize: "0.8rem" }}>-</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default ResearchThemesTable;



