import React, { useState, useEffect } from "react";

// Soft pastel color palette for clean design
const COLOR_PALETTE = [
  { gradient: "linear-gradient(180deg, #60a5fa 0%, #93c5fd 100%)", solid: "#60a5fa" }, // Soft Blue
  { gradient: "linear-gradient(180deg, #34d399 0%, #6ee7b7 100%)", solid: "#34d399" }, // Soft Green
  { gradient: "linear-gradient(180deg, #f87171 0%, #fca5a5 100%)", solid: "#f87171" }, // Soft Red
  { gradient: "linear-gradient(180deg, #fbbf24 0%, #fcd34d 100%)", solid: "#fbbf24" }, // Soft Yellow
  { gradient: "linear-gradient(180deg, #a78bfa 0%, #c4b5fd 100%)", solid: "#a78bfa" }, // Soft Purple
  { gradient: "linear-gradient(180deg, #f472b6 0%, #f9a8d4 100%)", solid: "#f472b6" }, // Soft Pink
  { gradient: "linear-gradient(180deg, #fb923c 0%, #fdba74 100%)", solid: "#fb923c" }, // Soft Orange
  { gradient: "linear-gradient(180deg, #a3e635 0%, #bef264 100%)", solid: "#a3e635" }, // Soft Lime
];

const DEFAULT_CONTAINER_STYLE = {
  backgroundColor: "#ffffff",
  borderRadius: "24px",
  padding: "2rem",
  boxShadow: "0 4px 20px rgba(0, 0, 0, 0.05)",
  border: "1px solid #f1f5f9",
  width: "100%",
  height: "420px",
  maxHeight: "420px",
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
};

function ProgramBarChartStudentFaculty({ 
  data = [], 
  loading = false, 
  containerStyle = {},
  selectedProgram = null,
  onProgramChange = null,
  showProgramFilter = false,
  selectedYear = null,
  onYearChange = null,
  showYearFilter = false
}) {
  const [programOptions, setProgramOptions] = useState([]);
  const [selectedIndex, setSelectedIndex] = useState(null);

  // Generate year options (last 10 years)
  const yearOptions = Array.from({ length: 10 }, (_, i) => (new Date().getFullYear() - i).toString());

  // Load programs from localStorage (populated by encoder/admin)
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

  // Always generate all 10 years - years should always remain visible on x-axis
  const allYears = Array.from({ length: 10 }, (_, i) => {
    const year = new Date().getFullYear() - 9 + i;
    return year.toString();
  });

  // Process incoming data into a map for easy lookup
  const bars = Array.isArray(data) ? data : [];
  const dataMap = {};
  bars.forEach(item => {
    const yearKey = item?.year?.toString() || '';
    if (yearKey) {
      dataMap[yearKey] = {
        count: Number(item?.count ?? 0),
        theme: item?.theme || null,
        subThemes: item?.subThemes || [],
      };
    }
  });

  // Always show all 10 years, merge with any data that exists for each year
  const yearData = allYears.map((year, idx) => ({
    label: year,
    count: dataMap[year]?.count || 0,
    theme: dataMap[year]?.theme || null,
    subThemes: dataMap[year]?.subThemes || [],
    color: COLOR_PALETTE[idx % COLOR_PALETTE.length],
  }));

  const mergedContainerStyle = { ...DEFAULT_CONTAINER_STYLE, ...containerStyle };
  
  // Fixed Y-axis scale: 0 to 350
  const scaleMax = 350;

  return (
    <div style={mergedContainerStyle}>
      {/* Backdrop when dialogue is selected */}
      {selectedIndex !== null && (
        <div
          onClick={() => setSelectedIndex(null)}
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0, 0, 0, 0.3)",
            zIndex: 9998,
          }}
        />
      )}
      
      {/* Header with title and filter */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem", position: "relative" }}>
        <h3
          style={{
            fontSize: "1.3rem",
            fontWeight: "bold",
            color: "#0f172a",
            margin: 0,
            flex: 1,
            textAlign: "center",
          }}
        >
          Research Themes Changed Over Time
        </h3>
        {/* Program Filter - for StudentPanel */}
        {showProgramFilter && onProgramChange && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", position: "absolute", right: 0, top: "50%", transform: "translateY(-50%)" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: "600", color: "#475569" }}>Program</span>
            <select
              value={selectedProgram || ""}
              onChange={(e) => onProgramChange(e.target.value)}
              style={{
                padding: "0.5rem 0.8rem",
                borderRadius: "10px",
                border: "1.5px solid #cbd5e1",
                fontSize: "0.9rem",
                fontWeight: "600",
                backgroundColor: "#ffffff",
                color: "#1e293b",
                cursor: "pointer",
                minWidth: "100px",
                boxShadow: "0 2px 6px rgba(0, 0, 0, 0.08)",
                outline: "none",
                transition: "all 0.2s ease",
                textAlign: "center",
                textAlignLast: "center",
                appearance: "none",
                backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 10 10'%3E%3Cpath fill='%23475569' d='M5 7L1 3h8z'/%3E%3C/svg%3E\")",
                backgroundRepeat: "no-repeat",
                backgroundPosition: "right 10px center",
                paddingRight: "26px",
              }}
            >
              <option value="" disabled>Select</option>
              {programOptions.map((prog) => (
                <option key={prog.name} value={prog.name}>
                  {prog.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {/* Year Filter - for FacultyPanel */}
        {showYearFilter && onYearChange && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", position: "absolute", right: 0, top: "50%", transform: "translateY(-50%)" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: "600", color: "#475569" }}>Year</span>
          <select
              value={selectedYear || new Date().getFullYear().toString()}
            onChange={(e) => onYearChange(e.target.value)}
            style={{
                padding: "0.5rem 0.8rem",
                borderRadius: "10px",
              border: "1.5px solid #cbd5e1",
                fontSize: "0.9rem",
              fontWeight: "600",
              backgroundColor: "#ffffff",
              color: "#1e293b",
              cursor: "pointer",
                minWidth: "90px",
              boxShadow: "0 2px 6px rgba(0, 0, 0, 0.08)",
              outline: "none",
              transition: "all 0.2s ease",
              textAlign: "center",
              textAlignLast: "center",
              appearance: "none",
              backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 10 10'%3E%3Cpath fill='%23475569' d='M5 7L1 3h8z'/%3E%3C/svg%3E\")",
              backgroundRepeat: "no-repeat",
                backgroundPosition: "right 10px center",
                paddingRight: "26px",
            }}
          >
            {yearOptions.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
          </div>
        )}
      </div>

      {/* Chart area - vertical bar chart */}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          position: "relative",
          paddingTop: "60px", // Space for dialogue bubbles at top
        }}
      >
        {yearData.length === 0 ? (
          <p style={{ textAlign: "center", color: "#94a3b8", marginTop: "2rem" }}>
            No data available. Select a program to view research themes.
          </p>
        ) : (
          <>
            {/* Bars container */}
        <div
          style={{
                flex: 1,
            display: "flex",
                alignItems: "flex-end",
                justifyContent: "space-evenly",
                gap: "20px",
                paddingBottom: "40px", // Space for x-axis labels
                paddingLeft: "20px",
                paddingRight: "20px",
                position: "relative",
              }}
            >
              {yearData.map((item, index) => {
                const count = Math.max(item.count, 0);
                // Height based on count - dynamic scaling based on max count in data
                const maxCount = Math.max(...yearData.map(d => d.count), 1);
                const dynamicScale = Math.max(maxCount * 1.2, 50); // Add 20% headroom, minimum scale of 50
                const heightPercent = Math.min(Math.max((count / dynamicScale) * 100, count > 0 ? 5 : 0), 100);
                const color = item.color;
                const barWidth = "45px";

            return (
              <div
                    key={`${item.label}-${index}`}
                style={{
                  display: "flex",
                  flexDirection: "column",
                      alignItems: "center",
                    position: "relative",
                      height: "100%",
                    }}
                  >
                    {/* Bar and dialogue wrapper */}
                  <div
                    style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "flex-end",
                      height: "100%",
                        position: "relative",
                      }}
                    >
                      {/* Dialogue bubble above bar - always visible */}
                      {item.theme && (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedIndex(selectedIndex === index ? null : index);
                      }}
                      style={{
                        position: selectedIndex === index ? "fixed" : "absolute",
                            bottom: selectedIndex === index ? "auto" : `calc(${heightPercent}% + 10px)`,
                            top: selectedIndex === index ? "50%" : "auto",
                            left: selectedIndex === index ? "50%" : "50%",
                            transform: selectedIndex === index 
                              ? "translate(-50%, -50%) scale(1.15)" 
                              : "translateX(-50%)",
                        zIndex: selectedIndex === index ? 9999 : 10,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        cursor: "pointer",
                        transition: "all 0.2s ease",
                      }}
                    >
                      {/* Dialogue box */}
                      <div
                        style={{
                          backgroundColor: color.solid,
                          color: "#ffffff",
                              padding: selectedIndex === index ? "0.8rem 1rem" : "0.5rem 0.7rem",
                              borderRadius: "8px",
                              boxShadow: selectedIndex === index 
                                ? "0 8px 24px rgba(0, 0, 0, 0.35)" 
                                : "0 2px 8px rgba(0, 0, 0, 0.2)",
                              minWidth: selectedIndex === index ? "160px" : "90px",
                              maxWidth: selectedIndex === index ? "280px" : "130px",
                          textAlign: "center",
                          whiteSpace: selectedIndex === index ? "normal" : "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          border: selectedIndex === index ? "2px solid #ffffff" : "none",
                        }}
                      >
                        <div style={{ 
                           fontSize: selectedIndex === index ? "0.95rem" : "0.75rem", 
                          fontWeight: "600", 
                          lineHeight: "1.3",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: selectedIndex === index ? "normal" : "nowrap",
                        }}>
                              {item.theme}
                              {item.subThemes && item.subThemes.length > 0 && selectedIndex === index && (
                                 <ul style={{ marginTop: "0.5rem", paddingLeft: "1rem", fontSize: "0.8rem", fontWeight: "500", textAlign: "left", listStyle: "disc", marginBottom: "0.5rem" }}>
                                  {item.subThemes.map((sub, idx) => (
                                    <li key={idx} style={{ marginBottom: "0.25rem" }}>
                                      {sub.name}: {sub.count} {sub.count === 1 ? "Study" : "Studies"}
                                    </li>
                                  ))}
                                 </ul>
                              )}
                        </div>
                            {selectedIndex === index && (
                              <div style={{ 
                                fontSize: "0.85rem", 
                                fontWeight: "600", 
                                opacity: 0.95, 
                                marginTop: "0.5rem",
                                paddingTop: "0.5rem",
                                borderTop: "1px solid rgba(255, 255, 255, 0.3)"
                              }}>
                                Total: {count} {count === 1 ? "Study" : "Studies"}
                              </div>
                            )}
                            {selectedIndex !== index && (
                              <div style={{ 
                                fontSize: "0.7rem", 
                                fontWeight: "500", 
                                opacity: 0.9, 
                                marginTop: "4px" 
                              }}>
                                {count} {count === 1 ? "Study" : "Studies"}
                              </div>
                            )}
                      </div>
                      {/* Arrow pointing down */}
                      <div
                        style={{
                          width: 0,
                          height: 0,
                          borderLeft: "8px solid transparent",
                          borderRight: "8px solid transparent",
                          borderTop: `8px solid ${color.solid}`,
                          marginTop: "-1px",
                        }}
                      />
                    </div>
                  )}
                      
                      {/* Show dialogue even when no theme - just show count */}
                      {!item.theme && count > 0 && (
                        <div
                          style={{
                            position: "absolute",
                            bottom: `calc(${heightPercent}% + 10px)`,
                            left: "50%",
                            transform: "translateX(-50%)",
                            zIndex: 10,
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                          }}
                        >
                          <div
                            style={{
                              backgroundColor: color.solid,
                              color: "#ffffff",
                              padding: "0.4rem 0.6rem",
                              borderRadius: "8px",
                              boxShadow: "0 2px 8px rgba(0, 0, 0, 0.2)",
                              minWidth: "60px",
                              textAlign: "center",
                            }}
                          >
                            <div style={{ 
                              fontSize: "0.7rem", 
                              fontWeight: "500", 
                            }}>
                              {count} {count === 1 ? "Study" : "Studies"}
                            </div>
                          </div>
                          <div
                            style={{
                              width: 0,
                              height: 0,
                              borderLeft: "6px solid transparent",
                              borderRight: "6px solid transparent",
                              borderTop: `6px solid ${color.solid}`,
                              marginTop: "-1px",
                            }}
                          />
                        </div>
                      )}
                      
                      {/* Vertical bar */}
                      <div
                        style={{
                          width: barWidth,
                          height: count > 0 ? `${heightPercent}%` : "6px",
                          minHeight: count > 0 ? "12px" : "6px",
                          background: count > 0 ? color.gradient : "#e2e8f0",
                          borderRadius: "6px 6px 3px 3px",
                          transition: "all 0.5s cubic-bezier(0.4, 0, 0.2, 1)",
                          cursor: item.theme ? "pointer" : "default",
                          position: "relative",
                          opacity: count > 0 ? 1 : 0.6,
                        }}
                        onClick={(e) => {
                          if (item.theme) {
                            e.stopPropagation();
                            setSelectedIndex(selectedIndex === index ? null : index);
                          }
                        }}
                      />
                    </div>
                    
                    {/* X-axis label (year or program) */}
                    <div
                      style={{
                        position: "absolute",
                        bottom: "-30px",
                        fontSize: "0.85rem",
                        fontWeight: "600",
                        color: "#475569",
                        textAlign: "center",
                      }}
                    >
                      {item.label}
                </div>
              </div>
            );
          })}
        </div>
          </>
        )}
      </div>
      
      {loading && (
        <p style={{ textAlign: "center", marginTop: "1rem", fontSize: "0.85rem", color: "#94a3b8" }}>
          Loading data…
        </p>
      )}
    </div>
  );
}

export default ProgramBarChartStudentFaculty;
