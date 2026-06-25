import React, { useMemo } from "react";

const PASTEL_COLORS = [
  { bg: "#fef3c7", text: "#92400e", border: "#fde68a" }, 
  { bg: "#dbeafe", text: "#1e40af", border: "#bfdbfe" }, 
  { bg: "#e9d5ff", text: "#6b21a8", border: "#d8b4fe" }, 
  { bg: "#fce7f3", text: "#9f1239", border: "#fbcfe8" }, 
  { bg: "#d1fae5", text: "#065f46", border: "#a7f3d0" }, 
  { bg: "#fed7aa", text: "#9a3412", border: "#fdba74" }, 
  { bg: "#e0e7ff", text: "#3730a3", border: "#c7d2fe" }, 
];

const MAX_ITEMS = 7;

export default function UnderexploredKeywordsBarList({
  keywords = [],
  counts = [],
  maxValue = 300,
  variant = "default",
  emptyMessage = "No underexplored keywords yet.",
  style = {},
}) {
  const dataset = useMemo(() => {
    const paired = (Array.isArray(keywords) ? keywords : []).map((keyword, idx) => ({
      keyword: keyword?.trim() || `Keyword ${idx + 1}`,
      count: Number(Array.isArray(counts) ? counts[idx] ?? 0 : 0) || 0,
    }));

    return paired
      .filter((item) => item.keyword)
      .sort((a, b) => b.count - a.count)
      .slice(0, MAX_ITEMS);
  }, [keywords, counts]);

  return (
    <div
      className={`underexp-bar-list ${variant === "compact" ? "underexp-compact" : ""}`}
      style={style}
    >
      {dataset.length === 0 ? (
        <div className="underexp-empty">{emptyMessage}</div>
      ) : (
        dataset.map((item, idx) => {
          const colorScheme = PASTEL_COLORS[idx % PASTEL_COLORS.length];

          return (
            <div
              className="underexp-list-item"
              key={`${item.keyword}-${idx}`}
              style={{
                backgroundColor: colorScheme.bg,
                borderColor: colorScheme.border,
                color: colorScheme.text,
              }}
            >
              <div className="underexp-item-content">
                <span className="underexp-item-rank">{(idx + 1).toString().padStart(2, "0")}</span>
                <span className="underexp-item-label">{item.keyword}</span>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
