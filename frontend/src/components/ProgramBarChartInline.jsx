import React from "react";

const COLOR_PALETTE = [
  { gradient: "linear-gradient(180deg, #7ed957 0%, #5cb83a 100%)", solid: "#7ed957" },
  { gradient: "linear-gradient(180deg, #2dd4bf 0%, #14b8a6 100%)", solid: "#2dd4bf" },
  { gradient: "linear-gradient(180deg, #60a5fa 0%, #3b82f6 100%)", solid: "#60a5fa" },
  { gradient: "linear-gradient(180deg, #4a90e2 0%, #2563eb 100%)", solid: "#4a90e2" },
  { gradient: "linear-gradient(180deg, #3b82f6 0%, #1e40af 100%)", solid: "#3b82f6" },
  { gradient: "linear-gradient(180deg, #a78bfa 0%, #8b5cf6 100%)", solid: "#a78bfa" },
  { gradient: "linear-gradient(180deg, #f472b6 0%, #ec4899 100%)", solid: "#f472b6" },
  { gradient: "linear-gradient(180deg, #fb923c 0%, #f97316 100%)", solid: "#fb923c" },
];

const DEFAULT_CONTAINER_STYLE = {
  backgroundColor: "#fcf4dd",
  borderRadius: "12px",
  padding: "30px",
  boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
  width: "100%",
  minHeight: "325px",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
};

export default function ProgramBarChartInline({ data = [], loading = false, containerStyle = {} }) {
  const bars = Array.isArray(data) ? data : [];
  const programs = bars
    .filter((item) => item && (item.code || item.program))
    .map((item) => ({
      code: item.program || item.code,
      count: Number(item.count ?? 0),
    }));

  const mergedContainerStyle = { ...DEFAULT_CONTAINER_STYLE, ...containerStyle };

  if (!programs.length) {
    return (
      <div style={mergedContainerStyle}>
        <h3 style={{ marginBottom: "30px", fontSize: "18px", fontWeight: "bold", textAlign: "center" }}>
          Number of Research Studies Across Programs
        </h3>
        <p style={{ textAlign: "center", color: "#94a3b8" }}>No program data yet.</p>
      </div>
    );
  }

  const scaleMax = 1000;

  return (
    <div style={mergedContainerStyle}>
      <h3 style={{ marginBottom: "30px", fontSize: "18px", fontWeight: "bold", textAlign: "center" }}>
        Number of Research Studies Across Programs
      </h3>
      <div style={{ position: "relative", height: "180px", width: "100%", padding: "20px 40px 80px 40px" }}>
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 5,
            right: 40,
            top: 50,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "flex-start",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          {programs.map((program, index) => {
            const count = Math.max(program.count, 0);
            const heightPercent = Math.min(Math.max((count / scaleMax) * 100, 5), 100);
            const color = COLOR_PALETTE[index % COLOR_PALETTE.length];

            return (
              <div
                key={`${program.code}-${index}`}
                style={{
                  flex: "0 0 auto",
                  width: "70px",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  position: "relative",
                  height: "100%",
                  justifyContent: "flex-end",
                  marginBottom: "40px",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    top: `calc(${100 - heightPercent}% - 30px)`,
                    width: "48px",
                    height: "48px",
                    borderRadius: "50%",
                    backgroundColor: color.solid,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#fff",
                    fontSize: "14px",
                    fontWeight: "bold",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.2)",
                    zIndex: 5,
                  }}
                >
                  {count}
                </div>
                <div
                  style={{
                    width: "100%",
                    background: color.gradient,
                    height: `${heightPercent}%`,
                    minHeight: "30px",
                    borderRadius: "10px 10px 0 0",
                    transition: "all 0.3s ease",
                    boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    bottom: "-28px",
                    left: "50%",
                    transform: "translateX(-50%)",
                    fontSize: "14px",
                    textAlign: "center",
                    wordBreak: "break-word",
                    fontWeight: 600,
                    color: color.solid,
                    lineHeight: 1.3,
                    whiteSpace: "nowrap",
                  }}
                >
                  {program.code}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {loading ? (
        <p style={{ textAlign: "center", marginTop: "10px", color: "#94a3b8" }}>Syncing latest counts…</p>
      ) : null}
    </div>
  );
}


