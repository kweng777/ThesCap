import React, { useState, useEffect, useMemo } from "react"; 
import { useNavigate } from "react-router-dom";
import { FaArrowLeft } from "react-icons/fa";
import StudentHeader from "./StudentHeader";
import StudentSidebar from "./StudentSidebar";
import "./styles/studentPanel.css";
import ResearchThemesTable from "../../components/ResearchThemesTable";
import UnderexploredKeywordsBarList from "../../components/UnderexploredKeywordsBarList";
import { logSearch, getPopularKeywords, getPopularResearchTopics} from "../../api/searchApi.js";
import { getAllPrograms } from "../../api/programApi";
import { submitFeedback } from "../../api/feedbackApi";
import { Bar, Line, Scatter } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  PointElement,
  Title,
  Tooltip,
  Legend,
} from "chart.js";

ChartJS.register(CategoryScale, LinearScale, BarElement, LineElement, PointElement, Title, Tooltip, Legend);

// Plugin to show value bubbles on top of bars (matching admin dashboard monthly visits)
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

ChartJS.register(barValueBubblePlugin);

const PROGRAM_COLOR_PALETTE = [
  "#FCD34D",
  "#60A5FA",
  "#34D399",
  "#A78BFA",
  "#F472B6",
  "#FB7185",
  "#2DD4BF",
  "#F87171",
  "#1D4ED8",
  "#F97316",
];

const FALLBACK_TITLES = [
  { title: "Mobile POS for Local SMEs", count: 42 },
  { title: "AR-enhanced Lab Manuals", count: 37 },
  { title: "Predictive Policing Toolkit", count: 31 },
  { title: "Green Hospitality Tracker", count: 28 },
  { title: "Smart Attendance System", count: 24 },
];

const FALLBACK_PROGRAM_USAGE = [
  { program: "BSIT", count: 240 },
  { program: "BSCRIM", count: 180 },
  { program: "BSMRS", count: 150 },
  { program: "BSMATH", count: 120 },
  { program: "BSHM", count: 210 },
  { program: "BSBA", count: 160 },
  { program: "BSBIO", count: 130 },
  { program: "BSAM", count: 90 },
];

export default function StudentPanel() {
  const [darkMode, setDarkMode] = useState(false);
  const [title, setTitle] = useState("");
  const [loading, setLoading] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [activeSection, setActiveSection] = useState("home");
  const [analytics, setAnalytics] = useState({
    totalSearches: 0,
    mostSearched: [],
    recentSearches: [],
  });
  const [popularKeywords, setPopularKeywords] = useState([]);
  const [popularKeywordsLoading, setPopularKeywordsLoading] = useState(false);
  const [popularResearchTopics, setPopularResearchTopics] = useState([]);
  const [popularResearchTopicsLoading, setPopularResearchTopicsLoading] = useState(false);
  const [programUsageData, setProgramUsageData] = useState([]);
  const [programUsageLoading, setProgramUsageLoading] = useState(true);
  const [selectedProgramForChart, setSelectedProgramForChart] = useState("");
  const [searchMode, setSearchMode] = useState("title"); // 'title' or 'keyword'
  const [filterSelected, setFilterSelected] = useState(false); // Track if filter has been selected
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [showNotKeywordModal, setShowNotKeywordModal] = useState(false);
  const [notKeywordMessage, setNotKeywordMessage] = useState("");
  const [showNotTitleModal, setShowNotTitleModal] = useState(false);
  const [notTitleMessage, setNotTitleMessage] = useState("");
  const [thresholds, setThresholds] = useState([0.20, 0.40, 0.60, 0.80, 1.0]);
  const [category, setCategory] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [prescription, setPrescription] = useState("");
  const [recommendedTitles, setRecommendedTitles] = useState([]);
  const [maxSimilarityFromBackend, setMaxSimilarityFromBackend] = useState(0);
  const [totalTitlesInDb, setTotalTitlesInDb] = useState(0);

  // Calculate max similarity percentage for status determination
  const maxSimilarityPercentage = useMemo(() => {
    if (maxSimilarityFromBackend > 0) return maxSimilarityFromBackend;
    if (!searchResults.length) return 0;
    return Math.max(...searchResults.map((r) => r.similarity));
  }, [searchResults, maxSimilarityFromBackend]);

  // Gauge percentage based on the first related title's similarity
  const overallPercentage = useMemo(() => {
    if (!searchResults.length) return 0;
    // Use similarity of the first result (list is already sorted by similarity from backend)
    const first = searchResults[0];
    const value = typeof first.similarity === "number" ? first.similarity : 0;
    return Math.max(0, Math.min(100, Math.round(value)));
  }, [searchResults]);

  // Calculate active category index using cosine similarity thresholds
  // Uses 3-tier system based on NLP cosine similarity formula:
  // 0.00 – 0.50 (0-50%): Low similarity → No Similar
  // 0.51 – 0.75 (51-75%): Moderate similarity → Partially Similar
  // 0.76 – 1.00 (76-100%): High similarity → Highly Similar
  const getActiveCategoryIndex = useMemo(() => {
    // Use overall percentage (average of displayed titles) for status determination
    const statusPercentage = overallPercentage;
    // 3-tier cosine similarity thresholds
    if (statusPercentage >= 76) return 0; // Highly Similar (76-100%)
    if (statusPercentage >= 51) return 1; // Partially Similar (51-75%)
    return 2; // No Similar (0-50%)
  }, [overallPercentage]);

  // Update titleStatus based on active category index
  const titleStatus = useMemo(() => {
    // 3-tier categories based on cosine similarity
    const categories = [
      { status: "HIGHLY SIMILAR", color: "#ef4444" },    // 76-100%
      { status: "PARTIALLY SIMILAR", color: "#f59e0b" }, // 51-75%
      { status: "NO SIMILAR", color: "#10b981" }        // 0-50%
    ];
    
    const activeIdx = getActiveCategoryIndex;
    return categories[activeIdx] || categories[2]; // Default to No Similar if index out of range
  }, [getActiveCategoryIndex]);

  const [searchWordCount, setSearchWordCount] = useState(0);
  const [keywordSearchType, setKeywordSearchType] = useState(""); // "gibberish", "no_results", "exact", "synonym", "fuzzy"
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());
  const [selectedProgram, setSelectedProgram] = useState("BSIT");
  const [selectedYearForResults, setSelectedYearForResults] = useState(new Date().getFullYear().toString());
  const [showFindings, setShowFindings] = useState(false);
  const [showArticle, setShowArticle] = useState(null);
  const [zoomedGraph, setZoomedGraph] = useState(null);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [showFeedbackSuggestionModal, setShowFeedbackSuggestionModal] = useState(false);
  const [feedbackForm, setFeedbackForm] = useState({ title: "", message: "" });
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [keywordCountsData, setKeywordCountsData] = useState({
    labels: [],
    datasets: [{
      label: "Keyword Matches",
      data: [],
      backgroundColor: "#4F46E5",
    }],
    keywords: [], // Store program-specific keywords from API
    allKeywords: [], // Store all extracted keywords from input title
  });

  // Get all programs from encoder panel dropdown
  const [programOptions, setProgramOptions] = useState([]);

  // Get all program names from encoder dropdown
  const allPrograms = useMemo(() => {
    return programOptions.map(p => typeof p === 'string' ? p : p.name).sort();
  }, [programOptions]);

  // Initialize keywordCountsData with all programs when allPrograms changes
  useEffect(() => {
    if (allPrograms.length > 0) {
      setKeywordCountsData(prev => {
        // Only update if labels don't match or are empty
        if (prev.labels.length === 0 || JSON.stringify(prev.labels.sort()) !== JSON.stringify(allPrograms.sort())) {
          return {
            labels: allPrograms,
            datasets: [{
              label: "Keyword Matches",
              data: allPrograms.map(() => 0),
              backgroundColor: "#4F46E5",
            }],
          };
        }
        return prev;
      });
    }
  }, [allPrograms]);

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

  const years = Array.from({ length: 10 }, (_, i) => (new Date().getFullYear() - i).toString());

  const navigate = useNavigate();

  // Fetch popular keywords (exact search terms) on component mount and periodically
  useEffect(() => {
    const fetchPopularKeywords = async () => {
      setPopularKeywordsLoading(true);
      try {
        const res = await getPopularKeywords(10);
        if (res.data && res.data.success) {
          setPopularKeywords(res.data.keywords || []);
        }
      } catch (err) {
        console.error("Failed to fetch popular keywords:", err);
        setPopularKeywords([]);
      } finally {
        setPopularKeywordsLoading(false);
      }
    };

    fetchPopularKeywords();
    // Refresh every 30 seconds
    const interval = setInterval(fetchPopularKeywords, 30000);
    return () => clearInterval(interval);
  }, []);

  // Fetch popular research topics (categorized) on component mount and periodically
  useEffect(() => {
    const fetchPopularResearchTopics = async () => {
      setPopularResearchTopicsLoading(true);
      try {
        const res = await getPopularResearchTopics(10);
        console.log("Popular research topics response:", res);
        if (res && res.data) {
          if (res.data.success && res.data.topics) {
          setPopularResearchTopics(res.data.topics || []);
          } else {
            console.warn("Popular research topics API returned success=false:", res.data.error);
            setPopularResearchTopics([]);
          }
        } else {
          setPopularResearchTopics([]);
        }
      } catch (err) {
        console.error("Failed to fetch popular research topics:", err);
        setPopularResearchTopics([]);
      } finally {
        setPopularResearchTopicsLoading(false);
      }
    };

    fetchPopularResearchTopics();
    // Refresh every 30 seconds
    const interval = setInterval(fetchPopularResearchTopics, 30000);
    return () => clearInterval(interval);
  }, []);

  const toggleSidebar = () => setIsCollapsed((prev) => !prev);
  const handleSidebarClick = (section) => setActiveSection(section);
  const handleToggleDarkMode = (enabled) => setDarkMode(enabled);

  const keywordSuggestions = useMemo(() => {
    const source = (title || "").toLowerCase();
    const tokens = source.split(/[^a-z0-9]+/).filter(Boolean);
    const stop = new Set(["the","a","an","and","or","of","on","in","to","for","with","by","about","into","from","is","are","be","as","at","this","that","these","those","during"]);
    const filtered = tokens.filter(t => t.length > 3 && !stop.has(t));
    return Array.from(new Set(filtered)).slice(0, 12);
  }, [title]);

  const popularTitles = useMemo(() => {
    if (analytics.mostSearched && analytics.mostSearched.length) {
      return analytics.mostSearched;
    }
    return FALLBACK_TITLES;
  }, [analytics.mostSearched]);

  const programBarData = useMemo(() => {
    const source = programUsageData.length ? programUsageData : FALLBACK_PROGRAM_USAGE;
    const maxScale = 300;
    return source.map((item, idx) => {
      const count = item.count ?? 0;
      const safeCount = Math.min(Math.max(count, 0), maxScale);
      const height = Math.max((safeCount / maxScale) * 100, 4);
      return {
        code: item.program || item.code,
        count,
        height,
        color: PROGRAM_COLOR_PALETTE[idx % PROGRAM_COLOR_PALETTE.length],
      };
    });
  }, [programUsageData]);

  useEffect(() => {
    setAnalytics({
      totalSearches: 128,
      mostSearched: [
        { title: "Social Media and Students", count: 32 },
        { title: "Online Learning Effectiveness", count: 25 },
        { title: "Cybersecurity Awareness", count: 18 },
      ],
      recentSearches: ["AI in Healthcare","Smart City Development","Green Energy Technologies"],
    });
  }, []);

  useEffect(() => {
    let isMounted = true;
    const fetchProgramUsage = async () => {
      if (!selectedProgramForChart) {
        setProgramUsageData([]);
        setProgramUsageLoading(false);
        return;
      }
      
      setProgramUsageLoading(true);
      try {
        // Fetch research themes by year for selected program (same as StudentPanel)
        const res = await fetch(`http://localhost:8000/research-themes-by-program?program=${encodeURIComponent(selectedProgramForChart)}`);
        const data = await res.json();
        
        if (data.error) {
          throw new Error(data.error);
        }
        
        if (isMounted) {
          // Convert to array format expected by the chart component
          const yearUsageArray = (data.years || []).map(item => ({
            year: item.year,
            count: item.count,
            theme: item.theme,
            subThemes: item.subThemes || []
          }));
          
          setProgramUsageData(yearUsageArray);
        }
      } catch (err) {
        console.error("Failed to load research themes by program:", err);
        if (isMounted) setProgramUsageData([]);
      } finally {
        if (isMounted) setProgramUsageLoading(false);
      }
    };

    fetchProgramUsage();
    return () => {
      isMounted = false;
    };
  }, [selectedProgramForChart]);

  // Fetch keyword counts when title changes
  useEffect(() => {
    const fetchKeywordCounts = async () => {
      if (!title) {
        // Set empty data with all programs when no title
        setKeywordCountsData({
          labels: allPrograms,
          datasets: [{
            label: "Keyword Matches",
            data: allPrograms.map(() => 0),
            backgroundColor: "#4F46E5",
          }],
          keywords: [],
          allKeywords: [],
        });
        return;
      }

      try {
        const res = await fetch("http://localhost:8000/keyword-counts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title }),
        });
        const data = await res.json();

        if (data.error) {
          console.error(data.error);
          setKeywordCountsData({
            labels: allPrograms,
            datasets: [{
              label: "Keyword Matches",
              data: allPrograms.map(() => 0),
              backgroundColor: "#4F46E5",
            }],
            keywords: [],
            allKeywords: [],
          });
          return;
        }

        // Merge API data with all programs from encoder dropdown
        const apiPrograms = data.programs || [];
        const apiCounts = data.counts || [];
        const apiKeywords = data.keywords || []; // Program-specific keywords from API
        const allKeywords = data.all_keywords || []; // All extracted keywords from input title
        const programMap = new Map();
        const programKeywordsMap = new Map();
        
        apiPrograms.forEach((program, index) => {
          programMap.set(program, apiCounts[index] || 0);
          programKeywordsMap.set(program, apiKeywords[index] || []);
        });

        // Create data array for all programs, using 0 if not in API response
        const mergedData = allPrograms.map(program => programMap.get(program) || 0);
        const mergedKeywords = allPrograms.map(program => programKeywordsMap.get(program) || []);

        setKeywordCountsData({
          labels: allPrograms,
          datasets: [{
            label: "Keyword Matches",
            data: mergedData,
            backgroundColor: "#4F46E5",
          }],
          keywords: mergedKeywords, // Store program-specific keywords
          allKeywords: allKeywords, // Store all extracted keywords from input
        });
      } catch (err) {
        console.error("Failed to fetch keyword counts:", err);
        setKeywordCountsData({
          labels: allPrograms,
          datasets: [{
            label: "Keyword Matches",
            data: allPrograms.map(() => 0),
            backgroundColor: "#4F46E5",
          }],
          keywords: [],
          allKeywords: [],
        });
      }
    };

    fetchKeywordCounts();
  }, [title, allPrograms]);

  const [underexploredData, setUnderexploredData] = useState({
    labels: [],
    datasets: [{
      label: "Similarity",
      data: [],
      backgroundColor: "#3B82F6",
    }],
  });
  const [underexploredTopicsList, setUnderexploredTopicsList] = useState([]);

  // Fetch titles with no similar concepts when program or year changes
  useEffect(() => {
    const fetchTitlesNoSimilarConcepts = async () => {
      if (!selectedProgram) return;

      try {
        const res = await fetch("http://localhost:8000/titles-no-similar-concepts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            program: selectedProgram,
            year: selectedYearForResults,
            top_n: 7,
            similarity_threshold: 0.5
          }),
        });
        const data = await res.json();

        if (data.error) {
          console.error(data.error);
          setUnderexploredData({
            labels: [],
            datasets: [{
              label: "Similarity",
              data: [],
              backgroundColor: "#3B82F6",
            }],
          });
          setUnderexploredTopicsList([]);
          return;
        }

        console.log("Titles with no similar concepts response:", data);
        
        // Extract titles and similarity scores
        const enrichedTitles = (data.titles || []).map(item => ({
          title: item.title || "",
          max_similarity: item.max_similarity || 0,
          id: item.id
        }));
        const titles = enrichedTitles.map(item => item.title.length > 40 ? item.title.substring(0, 40) + "..." : item.title);
        const similarities = enrichedTitles.map(item => Math.round(item.max_similarity * 100));

        console.log("Processed titles:", titles);
        console.log("Processed similarities:", similarities);
        setUnderexploredTopicsList(enrichedTitles);

        setUnderexploredData({
          labels: titles,
          datasets: [{
            label: "Similarity %",
            data: similarities,
            backgroundColor: "#3B82F6",
          }],
        });
      } catch (err) {
        console.error("Failed to fetch titles with no similar concepts:", err);
        setUnderexploredData({
          labels: [],
          datasets: [{
            label: "Similarity",
            data: [],
            backgroundColor: "#3B82F6",
          }],
        });
        setUnderexploredTopicsList([]);
      }
    };

    fetchTitlesNoSimilarConcepts();
  }, [selectedProgram, selectedYearForResults]);

 
  // Program descriptions mapping
  const programDescriptions = {
    "BSIT": "Bachelor of Science in Information and Technology",
    "BSMATH": "Bachelor of Science in Mathematics",
    "BSMRS": "Bachelor of Science in Mathematics with Research and Statistics",
    "BSCRIM": "Bachelor of Science in Criminology",
    "BSBA": "Bachelor of Science in Business Administration",
    "BSBIO": "Bachelor of Science in Biology",
    "BSAM": "Bachelor of Science in Agribusiness Management",
    "BSHM": "Bachelor of Science in Hospitality Management"
  };

  const handleView = async (item) => {
    try {
      const res = await fetch(`http://localhost:5000/api/projects/${item.id}`);
      const data = await res.json();
      // Ensure title is always populated - use item title as fallback if API doesn't return it
      if (!data.title && item.title) {
        data.title = item.title;
      }
      // Ensure all required fields are present
      setShowArticle({
        ...data,
        title: data.title || item.title || "N/A",
        published_date: data.published_date || item.published_date || "",
        keywords: data.keywords || item.keywords || "",
        abstract: data.abstract || item.abstract || "",
        objectives: data.objectives || item.objectives || "",
        scope: data.scope || item.scope || "",
        limitations: data.limitations || item.limitations || "",
        program: data.program || item.program || "",
      });
    } catch (err) {
      console.error("Failed to fetch project:", err);
      // If fetch fails, use item data directly
      setShowArticle({
        ...item,
        title: item.title || "N/A",
      });
    }
  };

  const handleUnderexploredTitleClick = async (titleItem) => {
    if (!titleItem?.id) {
      alert("No project data available for this title.");
      return;
    }
    await handleView({ id: titleItem.id });
  };

  const renderUnderexploredZoomContent = () => (
    <div style={{ padding: '1rem', maxHeight: '70vh', overflowY: 'auto' }}>
      {underexploredTopicsList.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {underexploredTopicsList.map((titleItem, index) => {
            return (
              <div
                key={`${titleItem.id}-${index}`}
                onClick={() => handleUnderexploredTitleClick(titleItem)}
                style={{
                  padding: '1.5rem',
                  background: 'rgba(16, 185, 129, 0.1)',
                  borderRadius: '12px',
                  border: '1px solid rgba(16, 185, 129, 0.2)',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease'
                }}
                onMouseOver={(e) => {
                  e.currentTarget.style.background = 'rgba(16, 185, 129, 0.2)';
                  e.currentTarget.style.transform = 'translateY(-2px)';
                }}
                onMouseOut={(e) => {
                  e.currentTarget.style.background = 'rgba(16, 185, 129, 0.1)';
                  e.currentTarget.style.transform = 'translateY(0)';
                }}
              >
                <div style={{
                  fontSize: '1.1rem',
                  fontWeight: '600',
                  color: '#1e293b',
                  marginBottom: '0.75rem'
                }}>
                  {titleItem.title}
                </div>
                <div style={{
                  fontSize: '0.9rem',
                  color: '#64748b',
                  fontWeight: '500',
                  marginBottom: '0.5rem'
                }}>
                  Max similarity: {Math.round(titleItem.max_similarity * 100)}%
                </div>
                <div style={{
                  fontSize: '0.8rem',
                  color: '#10b981',
                  fontWeight: '500'
                }}>
                  This title has unique concepts not found in other research
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '2rem' }}>
          <p>No unique titles found - all titles share similar concepts</p>
        </div>
      )}
    </div>
  );

  // Simple stemmer to handle plural/singular forms
  const simpleStem = (word) => {
    const w = word.toLowerCase();
    // Remove common suffixes
    if (w.endsWith('ications')) return w.slice(0, -5); // applications -> applic
    if (w.endsWith('ation')) return w.slice(0, -5) + 'ation'; // application -> application
    if (w.endsWith('ations')) return w.slice(0, -6) + 'ation'; // applications -> application
    if (w.endsWith('ies')) return w.slice(0, -3) + 'y'; // studies -> study
    if (w.endsWith('es') && w.length > 3) return w.slice(0, -2); // processes -> process
    if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1); // apps -> app
    if (w.endsWith('ing') && w.length > 4) return w.slice(0, -3); // running -> runn
    if (w.endsWith('ed') && w.length > 3) return w.slice(0, -2); // processed -> process
    return w;
  };

  // Check if two words match (considering stemming)
  const wordsMatch = (word1, word2) => {
    const w1 = word1.toLowerCase();
    const w2 = word2.toLowerCase();
    // Exact match
    if (w1 === w2) return true;
    // Stem match
    const stem1 = simpleStem(w1);
    const stem2 = simpleStem(w2);
    if (stem1 === stem2) return true;
    // One contains the other (for partial matches like "app" matching "application")
    if (w1.length >= 3 && w2.length >= 3) {
      if (w1.startsWith(stem2) || w2.startsWith(stem1)) return true;
      if (stem1.startsWith(stem2) || stem2.startsWith(stem1)) return true;
    }
    return false;
  };

  // Function to highlight matched words in titles
  const highlightMatches = (text, searchWords) => {
    if (!text || !searchWords || searchWords.length === 0) return text;
    
    // Split text into words while preserving spaces and punctuation
    const parts = text.split(/(\s+|[^\w]+)/);
    
    return parts.map((part, index) => {
      // Check if this part matches any search word (using stemming)
      const isMatch = searchWords.some(searchWord => wordsMatch(part, searchWord));
      if (isMatch && part.trim().length > 0) {
        return <span key={index} style={{ backgroundColor: '#ffff00', fontWeight: 'bold', color: '#000' }}>{part}</span>;
      }
      return part;
    });
  };

  // Boolean keyword search function - separate function for keyword searches only
  const performBooleanKeywordSearch = async (searchQuery) => {
    try {
      // Check if query contains boolean operators
      const hasBooleanOperators = /\b(AND|OR|NOT)\b/i.test(searchQuery);
      
      if (!hasBooleanOperators) {
        // No boolean operators, use regular keyword search
        return null;
      }

      // Parse boolean query
      const operators = ['AND', 'OR', 'NOT'];
      const queryParts = searchQuery.split(/\b(AND|OR|NOT)\b/i).map(part => part.trim()).filter(part => part.length > 0);
      
      // Extract terms and operators
      const terms = [];
      const ops = [];
      
      for (let i = 0; i < queryParts.length; i++) {
        const part = queryParts[i].toUpperCase();
        if (operators.includes(part)) {
          ops.push(part);
        } else {
          terms.push(queryParts[i].toLowerCase());
        }
      }

      if (terms.length === 0) {
        return { results: [], max_similarity: 0, note: "No valid search terms found" };
      }

      // Perform keyword search for each term separately
      const termResults = [];
      for (const term of terms) {
        const res = await fetch(`http://127.0.0.1:8000/keyword-search`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: term }),
        });
        const data = await res.json();
        // Always include results if they exist, even if backend says "gibberish"
        // This handles technical terms that may not be in dictionary but exist in database
        // Backend already searches in both title AND keywords fields
        if (data.results && data.results.length > 0) {
          termResults.push({
            term: term,
            results: data.results.map(r => ({ ...r, term: term }))
          });
        } else {
          // Even if no results, store empty array to maintain term order
          termResults.push({
            term: term,
            results: []
          });
        }
      }
      
      // If no results found for any term, return empty
      if (termResults.every(tr => tr.results.length === 0)) {
        return { results: [], max_similarity: 0, search_type: "boolean", note: "No results found for the search terms." };
      }

      // Apply boolean logic
      let finalResults = [];
      
      if (ops.length === 0 && terms.length === 1) {
        // Single term
        finalResults = termResults[0]?.results || [];
      } else {
        // Multiple terms with operators
        // Start with results from first term
        let currentResults = termResults[0]?.results || [];
        
        for (let i = 0; i < ops.length; i++) {
          const op = ops[i];
          const nextTermResults = termResults[i + 1]?.results || [];
          
          if (op === 'AND') {
            // AND: Results that appear in BOTH current and next term result sets
            // This means the result must contain both terms (in title or keywords)
            const currentIds = new Set(currentResults.map(r => r.id));
            // Keep only results that exist in both sets
            currentResults = currentResults.filter(r => {
              // Check if this result also appears in next term results
              return nextTermResults.some(nr => nr.id === r.id);
            });
          } else if (op === 'OR') {
            // OR: Union - combine results from both sets, remove duplicates
            const allIds = new Set();
            const combined = [...currentResults];
            currentResults.forEach(r => allIds.add(r.id));
            nextTermResults.forEach(r => {
              if (!allIds.has(r.id)) {
                combined.push(r);
                allIds.add(r.id);
              }
            });
            currentResults = combined;
          } else if (op === 'NOT') {
            // NOT: Remove results that appear in next term results
            const excludeIds = new Set(nextTermResults.map(r => r.id));
            currentResults = currentResults.filter(r => !excludeIds.has(r.id));
          }
        }
        
        finalResults = currentResults;
      }

      // Calculate max similarity
      const maxSimilarity = finalResults.length > 0 
        ? Math.max(...finalResults.map(r => r.similarity || 0))
        : 0;

      // Extract all search terms for highlighting (remove operators)
      const allSearchTerms = terms.map(t => t.trim()).filter(t => t.length > 0);

      return {
        results: finalResults,
        max_similarity: maxSimilarity,
        search_type: "boolean",
        search_terms: allSearchTerms, // Store terms for highlighting
        note: `Found ${finalResults.length} title(s) using boolean search.`
      };
    } catch (err) {
      console.error("Boolean keyword search failed:", err);
      return null; // Fall back to regular search
    }
  };

  const handleSearch = async () => {
    if (!title)
      return alert(searchMode === "keyword" ? "Please enter a keyword" : "Please enter a research title");

    setLoading(true);
    // Reset prescription at the start of each search to ensure it updates
    setPrescription("");
    setSearchResults([]); // Clear previous results to force recalculation
    try {
      // Prepare query pieces
      const rawWords = title.trim().split(/\s+/).filter(w => w.length > 0);
      const commaKeywords = searchMode === "keyword"
        ? title.split(",").map(k => k.trim()).filter(Boolean)
        : [];
      // Store a meaningful count (for badge display) even when using comma keywords
      setSearchWordCount(searchMode === "keyword"
        ? (commaKeywords.length > 0 ? commaKeywords.length : rawWords.length)
        : rawWords.length);
      
      // Decide search path based on filter selection
      let data = null;
      let searchWords = null;
      let keywordSummaryMessage = "";
      const isKeywordSearch = searchMode === "keyword";
      
      if (isKeywordSearch) {
        // If comma-separated keywords, send original query with commas to backend
        // Backend will handle comma-separated keywords as OR search
        const keywordQuery = commaKeywords.length > 0 
          ? title.trim() // Send original with commas
          : rawWords.join(" ");
        
        // Check if it has boolean operators (AND/OR/NOT) - not commas
        const hasBooleanOperators = /\b(AND|OR|NOT)\b/i.test(keywordQuery);
        
        if (hasBooleanOperators) {
          // Try boolean keyword search for AND/OR/NOT operators
          const booleanResult = await performBooleanKeywordSearch(keywordQuery);
          if (booleanResult) {
            data = booleanResult;
          } else {
            // Fallback to regular keyword search
            searchWords = rawWords;
            const res = await fetch(`http://127.0.0.1:8000/keyword-search`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ 
                title: keywordQuery, 
                program: selectedProgram,
                is_keyword_mode: true  // Flag to indicate this is keyword search mode
              }),
            });
            data = await res.json();
            
            // Check if backend detected it's not a keyword (full title entered)
            if (data.search_type === "not_keyword") {
              setNotKeywordMessage(data.note || "This appears to be a full title, not keywords. Please try filtering and choosing 'Title' if you want to search a title.");
              setShowNotKeywordModal(true);
              setSearchResults([]);
              setPrescription("");
              setLoading(false);
              return;
            }
          }
        } else {
          // For comma-separated or regular keywords, send directly to backend
          // Backend will handle comma-separated keywords automatically
          searchWords = commaKeywords.length > 0 ? commaKeywords : rawWords;
          const res = await fetch(`http://127.0.0.1:8000/keyword-search`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ 
              title: keywordQuery, 
              program: selectedProgram,
              is_keyword_mode: true  // Flag to indicate this is keyword search mode
            }),
          });
          data = await res.json();
          
          // Check if backend detected it's not a keyword (full title entered)
          if (data.search_type === "not_keyword") {
            setNotKeywordMessage(data.note || "This appears to be a full title, not keywords. Please try filtering and choosing 'Title' if you want to search a title.");
            setShowNotKeywordModal(true);
            setSearchResults([]);
            setPrescription("");
            setLoading(false);
            return;
          }
          
          // Always use results if they exist, even if backend says "gibberish"
          // This handles technical terms that may not be in dictionary but exist in database
          if (data.results && data.results.length > 0) {
            // Clear gibberish flag if we have results - it's a valid search
            data.search_type = data.search_type === "gibberish" ? "" : data.search_type;
          }
        }
      } else {
        // Semantic search (title mode)
        const res = await fetch(`http://127.0.0.1:8000/semantic-search`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ 
            title,
            program: selectedProgram,
            is_title_mode: true  // Flag to indicate this is title search mode
          }),
        });
        
        // Check if response is OK
        if (!res.ok) {
          // Try to parse error response
          try {
            const errorData = await res.json();
            data = {
              results: errorData.results || [],
              max_similarity: errorData.max_similarity || 0,
              category: errorData.category || "Not Saturated",
              note: errorData.note || errorData.error || "[AI Analysis] An error occurred while searching. Please try again.",
              error: errorData.error || "Search failed"
            };
          } catch (parseErr) {
            // If JSON parsing fails, create default error response
            data = {
              results: [],
              max_similarity: 0,
              category: "Not Saturated",
              note: `[AI Analysis] Search failed with status ${res.status}. Please try again.`,
              error: "Failed to perform search"
            };
          }
        } else {
          data = await res.json();
        }
        
        // Check if backend detected it's not a title (keyword entered)
        if (data.search_type === "not_title") {
          setNotTitleMessage(data.note || "This appears to be a keyword, not a title. Please try filtering and choosing 'Keywords' if you want to search a keyword.");
          setShowNotTitleModal(true);
          setSearchResults([]);
          setPrescription("");
          setLoading(false);
          return;
        }
      }
      
      // For keyword search, add search_words to each result for highlighting
      if (isKeywordSearch) {
        // Store the search type for gauge display (but don't show "not a word" if we have results)
        const searchType = data.search_type || "";
        // Only show "gibberish" if it's actually gibberish AND we have no results
        if (searchType === "gibberish" && data.results && data.results.length > 0) {
          // If we have results, it's not really gibberish - might be a technical term
          setKeywordSearchType("");
        } else {
          setKeywordSearchType(searchType);
        }
        
        const resultsCount = (data.results && data.results.length) || 0;
        if (resultsCount > 0) {
          // Extract search words for highlighting (handle boolean queries)
          let searchWordsForHighlight = [];
          if (data.search_type === "boolean") {
            // Use the search terms stored in the boolean result
            if (data.search_terms && data.search_terms.length > 0) {
              searchWordsForHighlight = data.search_terms;
            } else {
              // Fallback: extract terms from query
              const queryParts = title.trim().split(/\b(AND|OR|NOT)\b/i);
              searchWordsForHighlight = queryParts
                .map(w => w.trim())
                .filter(w => {
                  const lower = w.toLowerCase();
                  return w.length > 0 && lower !== 'and' && lower !== 'or' && lower !== 'not';
                });
            }
          } else {
            // For regular keyword search, use the search words
            searchWordsForHighlight = searchWords || title.trim().split(/\s+/).filter(w => w.length > 0);
          }
          
          // Apply highlighting to all results with yellow background
          data.results = data.results.map(result => ({
            ...result,
            search_words: searchWordsForHighlight,
            highlighted_title: highlightMatches(result.title, searchWordsForHighlight)
          }));

          keywordSummaryMessage = `Found matching keyword(s) in ${resultsCount} title${resultsCount === 1 ? "" : "s"} that exist in the database.`;
        } else {
          keywordSummaryMessage = "No titles were found matching those keywords in the database.";
        }
      } else {
        // Semantic search
        setKeywordSearchType(""); // Reset for semantic search
        // For semantic search, keep existing behavior
        if (data.dynamic_thresholds) {
          setThresholds(data.dynamic_thresholds);
        }
        if (data.category) {
          setCategory(data.category);
        }
        if (data.recommendations) {
          setRecommendedTitles(data.recommendations);
        } else {
          setRecommendedTitles([]);
        }
      }

      // Store total titles count from backend
      if (data.total_titles_in_db !== undefined) {
        setTotalTitlesInDb(data.total_titles_in_db);
      }

      // Handle result text
      if (isKeywordSearch) {
        // For keyword mode, show summary of how many titles matched
        setPrescription(keywordSummaryMessage);
      } else {
        // Handle special cases (typo) - these need to be set immediately
        if (data.is_typo) {
          const match = data.typo_match_title || "an existing title";
          const score = data.typo_score ?? "";
          setPrescription(`⚠️ Possible typo: Your title closely matches "${match}" (${score}%).`);
        } else if (data.note) {
          // Use the backend's AI-generated prescription message directly
          // This contains dynamic, actionable advice based on similarity analysis
          setPrescription(data.note);
        } else if (data.error) {
          // If there's an error but no note, show the error message
          setPrescription(data.error);
        } else {
          // Fallback to empty - will show "No prescription available."
          setPrescription("");
        }
      }

      // Log the search to the database
      try {
        await logSearch(title);
        // Refresh popular keywords and topics after logging
        const keywordsRes = await getPopularKeywords(10);
        if (keywordsRes.data && keywordsRes.data.success) {
          setPopularKeywords(keywordsRes.data.keywords || []);
        }
        const topicsRes = await getPopularResearchTopics(10);
        if (topicsRes.data && topicsRes.data.success) {
          setPopularResearchTopics(topicsRes.data.topics || []);
        }
      } catch (err) {
        console.error("Failed to log search:", err);
        // Don't block the search if logging fails
      }

      // Always create a new array reference to ensure useMemo recalculates
      setSearchResults(data.results ? [...data.results] : []);
      // Prescription is set above from data.note (or typo message if applicable)
      
      // Store max similarity from backend for status determination
      setMaxSimilarityFromBackend(data.max_similarity || 0);
      setActiveSection("results");
      
      // Show feedback modal after 10 seconds
      setTimeout(() => {
        setShowFeedbackModal(true);
      }, 10000);
    } catch (err) {
      console.error("Search failed:", err);
      alert("Failed to perform search.");
    } finally {
      setLoading(false);
    }
  };

  // Function to get progress bar color based on saturation level
  // Red = Highly Saturated (76-100%)
  // Yellow = Partially Saturated (51-75%)
  // Green = Not Saturated (0-50%)
  const getProgressBarColor = (percentage) => {
    if (percentage >= 76) {
      // Red for Highly Saturated
      return "#EF4444";
    } else if (percentage >= 51) {
      // Yellow for Partially Saturated
      return "#FBBF24";
    } else {
      // Green for Not Saturated
      return "#22C55E";
    }
  };

  return (
    <div className={`student-container ${darkMode ? "dark-mode" : ""}`}>
      <StudentHeader isCollapsed={isCollapsed} />
      <StudentSidebar
        isCollapsed={isCollapsed}
        toggleSidebar={toggleSidebar}
        activeSection={activeSection}
        onClick={handleSidebarClick}
        onToggleDarkMode={handleToggleDarkMode}
      />

      <main className={`student-panel-content ${isCollapsed ? "collapsed" : ""}`}>
        <div className={`panel-wrapper ${isCollapsed ? "collapsed" : ""}`}>
          {activeSection === "home" && (
            <section className="title-checker">
              <div className="search-dashboard">
                <div className="dashboard-main">
                  <div className="search-pill-card" style={{ marginTop: "2.5rem" }}>
                    <div className="pill-input-wrapper">
                    
                      <input
                        type="text"
                        placeholder={
                          searchMode === "keyword"
                            ? "Enter keyword, or multiple keywords using comma without space e.g. application,mobile"
                            : "Enter your title to check..."
                        }
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && !loading && handleSearch()}
                        className="pill-input-field"
                      />
                      <button
                        onClick={handleSearch}
                        className="pill-search-btn"
                        disabled={loading}
                      >
                        {loading ? "Searching..." : "Search"}
                      </button>
                      <button
                        onClick={() => setShowFilterModal(true)}
                        className="pill-search-btn filter-trigger-btn"
                        style={{ marginLeft: "0.05rem" }}
                        disabled={loading}
                      >
                        {filterSelected ? (searchMode === "keyword" ? "Keyword" : "Title") : "Filter"}
                      </button>
                    </div>
                  </div>

                  {showFilterModal && (
                    <div
                      className="filter-modal-overlay"
                      onClick={() => setShowFilterModal(false)}
                      style={{
                        position: "fixed",
                        inset: 0,
                        background: "rgba(0,0,0,0.4)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        zIndex: 4000,
                      }}
                    >
                      <div
                        className="filter-modal"
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          background: "#fff",
                          padding: "1.25rem",
                          borderRadius: "12px",
                          width: "320px",
                          boxShadow: "0 10px 30px rgba(0,0,0,0.15)",
                        }}
                      >
                        <h4 style={{ marginTop: 0, marginBottom: "0.75rem" }}>Filter search by</h4>
                        <button
                          className={`pill-search-btn filter-option-btn keyword${searchMode === "keyword" ? " active" : ""}`}
                          style={{ width: "100%", marginBottom: "0.5rem" }}
                          onClick={() => {
                            setSearchMode("keyword");
                            setFilterSelected(true);
                            setShowFilterModal(false);
                            setPrescription("");
                          }}
                        >
                          Keyword
                        </button>
                        <button
                          className={`pill-search-btn filter-option-btn title${searchMode === "title" ? " active" : ""}`}
                          style={{ width: "100%" }}
                          onClick={() => {
                            setSearchMode("title");
                            setFilterSelected(true);
                            setShowFilterModal(false);
                            setPrescription("");
                          }}
                        >
                          Title
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Not Keyword Modal */}
                  {showNotKeywordModal && (
                    <div
                      className="filter-modal-overlay"
                      onClick={() => setShowNotKeywordModal(false)}
                      style={{
                        position: "fixed",
                        inset: 0,
                        background: "rgba(0,0,0,0.4)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        zIndex: 4000,
                      }}
                    >
                      <div
                        className="filter-modal"
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          background: "#fff",
                          padding: "1.25rem",
                          borderRadius: "12px",
                          width: "400px",
                          boxShadow: "0 10px 30px rgba(0,0,0,0.15)",
                        }}
                      >
                        <h4 style={{ marginTop: 0, marginBottom: "1rem", color: "#ef4444" }}>
                          ⚠️ Not a Keyword Search
                        </h4>
                        <p style={{ marginBottom: "1.5rem", color: "#475569", lineHeight: "1.6" }}>
                          {notKeywordMessage}
                        </p>
                        <button
                          className="pill-search-btn"
                          style={{ width: "100%", background: "#3b82f6", color: "#fff" }}
                          onClick={() => {
                            setShowNotKeywordModal(false);
                            setNotKeywordMessage("");
                          }}
                        >
                          OK
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Not Title Modal */}
                  {showNotTitleModal && (
                    <div
                      className="filter-modal-overlay"
                      onClick={() => setShowNotTitleModal(false)}
                      style={{
                        position: "fixed",
                        inset: 0,
                        background: "rgba(0,0,0,0.4)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        zIndex: 4000,
                      }}
                    >
                      <div
                        className="filter-modal"
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          background: "#fff",
                          padding: "1.25rem",
                          borderRadius: "12px",
                          width: "400px",
                          boxShadow: "0 10px 30px rgba(0,0,0,0.15)",
                        }}
                      >
                        <h4 style={{ marginTop: 0, marginBottom: "1rem", color: "#ef4444" }}>
                          ⚠️ Not a Title Search
                        </h4>
                        <p style={{ marginBottom: "1.5rem", color: "#475569", lineHeight: "1.6" }}>
                          {notTitleMessage}
                        </p>
                        <button
                          className="pill-search-btn"
                          style={{ width: "100%", background: "#3b82f6", color: "#fff" }}
                          onClick={() => {
                            setShowNotTitleModal(false);
                            setNotTitleMessage("");
                          }}
                        >
                          OK
                        </button>
                      </div>
                    </div>
                  )}

                  <ResearchThemesTable
                    containerStyle={{ width: "90%", alignSelf: "center", marginTop: "0.75rem" }}
                    selectedProgram={selectedProgramForChart}
                    onProgramChange={setSelectedProgramForChart}
                    showProgramFilter={true}
                  />
                </div>

                <aside className="dashboard-sidebar">
                  <div className="sidebar-card" style={{ marginTop: "2.5rem" }}>
                    <h4 style={{ textAlign: "center" }}>Popular Search Keywords</h4>
                    <div className="sidebar-list">
                      {popularKeywordsLoading ? (
                        <p className="muted" style={{ padding: "1rem", textAlign: "center", color: "#94a3b8" }}>
                          Loading...
                        </p>
                      ) : popularKeywords.length === 0 ? (
                        <p className="muted" style={{ padding: "1rem", textAlign: "center", color: "#94a3b8" }}>
                          No popular keywords yet. Start searching to see trends!
                        </p>
                      ) : (
                        popularKeywords.map((keyword, idx) => {
                          // Capitalize first letter of each word
                          const capitalizeFirst = (str) => {
                            return str
                              .split(' ')
                              .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                              .join(' ');
                          };
                          const displayTerm = capitalizeFirst(keyword.search_term);
                          
                          return (
                          <button
                              key={`${keyword.search_term}-${idx}`}
                            className="sidebar-list-item"
                              onClick={() => setTitle(keyword.search_term)}
                          >
                            <span className="sidebar-rank">{(idx + 1).toString().padStart(2, "0")}</span>
                            <div className="sidebar-text">
                                <p>{displayTerm}</p>
                                <small>{keyword.frequency} {keyword.frequency === 1 ? 'search' : 'searches'}</small>
                            </div>
                          </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  <div className="sidebar-card" style={{ marginTop: "1rem" }}>
                    <h4 style={{ textAlign: "center" }}>Popular Research Topics</h4>
                    <div className="sidebar-list">
                      {popularResearchTopicsLoading ? (
                        <p className="muted" style={{ padding: "1rem", textAlign: "center", color: "#94a3b8" }}>
                          Loading...
                        </p>
                      ) : popularResearchTopics.length === 0 ? (
                        <p className="muted" style={{ padding: "1rem", textAlign: "center", color: "#94a3b8" }}>
                          No popular topics yet. Start searching to see trends!
                        </p>
                      ) : (
                        popularResearchTopics.map((topic, idx) => {
                          const capitalizeFirst = (str) => {
                            return str
                              .split(' ')
                              .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                              .join(' ');
                          };
                          const displayTopic = capitalizeFirst(topic.topic);
                          
                          return (
                          <button
                              key={`${topic.topic}-${idx}`}
                            className="sidebar-list-item"
                              onClick={() => setTitle(topic.topic)}
                          >
                            <span className="sidebar-rank">{(idx + 1).toString().padStart(2, "0")}</span>
                            <div className="sidebar-text">
                                <p>{displayTopic}</p>
                                <small>{topic.count || topic.total_count || topic.frequency || 0} {(topic.count || topic.total_count || topic.frequency || 0) === 1 ? 'search' : 'searches'}</small>
                            </div>
                          </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                </aside>
                </div>
              </section>
          )}


          {activeSection === "results" && (
            <section className="semantic-results-page">
              <div className="results-header">
                <button
                  className="back-btn"
                  onClick={() => setActiveSection("home")}
                  title="Go Back"
                >
                  <FaArrowLeft />
                </button>
              </div>

              <div className="results-wireframe-layout">
                {/* Left Panel */}
                <div className="results-left-panel">
                  {/* Top: Modern Gauge Chart (semantic/title mode only) */}
                  {searchMode === "title" && (
                  <div className="saturated-gauge-section" style={{ background: '#ffffff', borderRadius: '20px', padding: '1.5rem' }}>
                    <div className="gauge-container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <div className="gauge-wrapper" style={{ position: 'relative', width: '100%', maxWidth: '380px', marginTop: '-10px' }}>
                        {/* Modern Semi-circular Gauge */}
                        <svg viewBox="0 0 400 280" style={{ width: '100%', overflow: 'visible' }}>
                          <defs>
                            {/* Shadow filter */}
                            <filter id="gaugeShadowFaculty" x="-20%" y="-20%" width="140%" height="140%">
                              <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#000" floodOpacity="0.15"/>
                            </filter>
                          </defs>
                          
                          {/* Seamless arc sections - no gaps */}
                          {/* Red Section - Highly Saturated (left, 76-100%) */}
                          <path
                            d="M 50 220 A 150 150 0 0 1 110 104"
                            fill="none"
                            stroke="#ef4444"
                            strokeWidth="68"
                            strokeLinecap="butt"
                          />
                          
                          {/* Orange Section - Partially Saturated (middle, 51-75%) */}
                          <path
                            d="M 107 107 A 150 150 0 0 1 203 70"
                            fill="none"
                            stroke="#f97316"
                            strokeWidth="68"
                            strokeLinecap="butt"
                          />
                          
                          {/* Green Section - Not Saturated (right, 0-50%) */}
                          <path
                            d="M 200 70 A 150 150 0 0 1 350 220"
                            fill="none"
                            stroke="#22c55e"
                            strokeWidth="68"
                            strokeLinecap="butt"
                          />
                          
                          {/* Emoji faces - white border circles with white features */}
                          {/* Sad face - Red section (Highly Saturated) */}
                          <g transform="translate(55, 190)">
                            <circle cx="0" cy="0" r="20" fill="none" stroke="#ffffff" strokeWidth="3"/>
                            <circle cx="-6" cy="-4" r="2.5" fill="#ffffff"/>
                            <circle cx="6" cy="-4" r="2.5" fill="#ffffff"/>
                            <path d="M -8 7 Q 0 2, 8 7" stroke="#ffffff" strokeWidth="2.5" fill="none" strokeLinecap="round"/>
                          </g>
                          
                          {/* Neutral face (straight mouth) - Orange section (Partially Saturated) */}
                          <g transform="translate(145, 85)">
                            <circle cx="0" cy="0" r="20" fill="none" stroke="#ffffff" strokeWidth="3"/>
                            <circle cx="-6" cy="-4" r="2.5" fill="#ffffff"/>
                            <circle cx="6" cy="-4" r="2.5" fill="#ffffff"/>
                            <line x1="-7" y1="6" x2="7" y2="6" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round"/>
                          </g>
                          
                          {/* Happy face - Green section (Not Saturated) */}
                          <g transform="translate(348, 190)">
                            <circle cx="0" cy="0" r="20" fill="none" stroke="#ffffff" strokeWidth="3"/>
                            <circle cx="-6" cy="-4" r="2.5" fill="#ffffff"/>
                            <circle cx="6" cy="-4" r="2.5" fill="#ffffff"/>
                            <path d="M -8 4 Q 0 12, 8 4" stroke="#ffffff" strokeWidth="2.5" fill="none" strokeLinecap="round"/>
                          </g>
                          
                          {/* Dark blue needle - pointing correct direction */}
                          <g transform={`rotate(${(90 - (Math.min(Math.max(overallPercentage, 0), 100) / 100) * 180)}, 200, 210)`} filter="url(#gaugeShadowFaculty)">
                            {/* Needle body */}
                            <path 
                              d="M 200 210 L 196 200 L 200 110 L 204 200 Z"
                              fill="#1e3a5f"
                            />
                            {/* Needle tip */}
                            <circle cx="200" cy="110" r="4" fill="#1e3a5f"/>
                          </g>
                          
                          {/* Center hub */}
                          <circle cx="200" cy="210" r="16" fill="#1e3a5f" filter="url(#gaugeShadowFaculty)"/>
                          <circle cx="200" cy="210" r="10" fill="#2d4a6f"/>
                          <circle cx="197" cy="207" r="4" fill="#4a6a8f" opacity="0.5"/>
                        </svg>
                        
                        {/* Center percentage display */}
                        <div style={{
                          position: 'absolute',
                          bottom: '-15px',
                          left: '50%',
                          transform: 'translateX(-50%)',
                          textAlign: 'center'
                        }}>
                          {searchWordCount <= 2 ? (
                            keywordSearchType === "gibberish" && (!searchResults || searchResults.length === 0) ? (
                              <div style={{ color: '#ef4444', fontSize: '0.85rem', fontWeight: '600' }}>
                                Not a word
                              </div>
                            ) : keywordSearchType === "no_results" ? (
                              <div style={{ color: '#f97316', fontSize: '0.85rem', fontWeight: '600' }}>
                                No Results
                              </div>
                            ) : null
                          ) : (
                            <>
                              <div style={{ 
                                fontSize: '1.8rem', 
                                fontWeight: '700', 
                                color: '#1e3a5f',
                                lineHeight: '1'
                              }}>
                                {overallPercentage}%
                              </div>
                              <div style={{ 
                                fontSize: '1rem', 
                                fontWeight: '700', 
                                color: titleStatus.color || '#1e3a5f',
                                marginTop: '4px',
                                textTransform: 'uppercase',
                                letterSpacing: '0.5px'
                              }}>
                                {titleStatus.status}
                              </div>
                              <div style={{ color: '#1e3a5f', fontSize: '0.85rem', fontWeight: '300' }}>
                                Overall Similarity Percentage
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                  )}

                  {/* Middle: Related Titles */}
                  <div className="related-titles-section-new">
                    <div className="related-titles-header">
                      <h3 className="results-subtitle">Related titles</h3>
                    </div>
                    <div className="related-titles-list-scrollable">
                      {(() => {
                        // Filter titles based on overall category
                        // For NO SIMILAR: show all titles
                        // For PARTIALLY/HIGHLY SIMILAR: filter out titles with similarity <= 25
                        const filteredResults = titleStatus.status === "NO SIMILAR" 
                          ? searchResults 
                          : searchResults.filter(item => item.similarity > 25);
                        
                        if (filteredResults.length === 0) {
                          return <div className="no-results">No similar titles found.</div>;
                        }
                        
                        return filteredResults.map((item, idx) => (
                          <div key={idx} className="related-title-item" onClick={() => handleView(item)}>
                            <div className="title-text-new">
                              {item.highlighted_title || item.title}
                            </div>
                            <div className="title-progress-container">
                            <div className="title-progress-bar">
                              <div 
                                className="progress-fill" 
                                  style={{ 
                                    width: `${item.similarity}%`,
                                    background: searchWordCount <= 2 ? 'transparent' : getProgressBarColor(item.similarity)
                                  }}
                              ></div>
                            </div>
                              <div className="title-badges">
                              <span className="title-year-badge">{item.published_date ? (() => {
                                const dateStr = String(item.published_date).trim();
                                // If year-only format (YYYY), return as-is
                                if (/^\d{4}$/.test(dateStr)) {
                                  return dateStr;
                                }
                                // Try to extract year from date string
                                try {
                                  const dateObj = new Date(dateStr);
                                  if (!isNaN(dateObj.getTime())) {
                                    return dateObj.getFullYear();
                                  }
                                } catch (e) {}
                                // Fallback: try to extract first 4 digits
                                const yearMatch = dateStr.match(/^\d{4}/);
                                return yearMatch ? yearMatch[0] : "N/A";
                              })() : "N/A"}</span>
                              {searchWordCount > 2 && <span className="title-similarity">{item.similarity}%</span>}
                              </div>
                            </div>
                          </div>
                        ));
                      })()}
                    </div>
                  </div>

                  

                  {/* Prescription/Result Container */}
                  <div className="prescription-section">
                    <h4>{searchMode === "keyword" ? "Result" : "Prescription"}</h4>
                    <div className="prescription-content">
                      {prescription || "No prescription available."}
                    </div>
                    <div className="prescription-disclaimer">
                      <small><em>
                        {totalTitlesInDb > 0 ? (
                          <>
                            Out of {totalTitlesInDb} title{totalTitlesInDb === 1 ? "" : "s"} in the database, there {searchResults.length === 1 ? "is" : "are"} {searchResults.length} related title{searchResults.length === 1 ? "" : "s"} found. {prescription && searchMode !== "keyword" ? "This prescription was generated by Gemma AI and is provided for guidance purposes only. Please verify all information independently and consult with your adviser before making any decisions." : "Please verify all information independently and consult with your adviser before making any decisions."}
                          </>
                        ) : (
                          "This prescription is AI-generated and provided for guidance purposes only. Please verify all information independently and consult with your adviser before making any decisions."
                        )}
                      </em></small>
                    </div>
                </div>
              </div>

                {/* Right Panel: FINDINGS Container */}
                <div className="results-right-panel">
                    <div className="findings-container" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                      {/* Dropdowns for Year and Program */}
                      <div className="findings-filters-container">
                        <div className="findings-filters">
                          <div className="findings-filter-group">
                            <label className="findings-filter-label">Year</label>
                            <select 
                              className="findings-year-dropdown"
                              value={selectedYearForResults}
                              onChange={(e) => setSelectedYearForResults(e.target.value)}
                            >
                              {years.map(year => (
                                <option key={year} value={year}>{year}</option>
                              ))}
                            </select>
                          </div>
                          <div className="findings-filter-group">
                            <label className="findings-filter-label">Program</label>
                            <select 
                              className="findings-program-dropdown"
                              value={selectedProgram}
                              onChange={(e) => setSelectedProgram(e.target.value)}
                            >
                              {allPrograms.map(prog => (
                                <option key={prog} value={prog}>{prog}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>

                      {/* Graph: Titles with Least Similar Concepts */}
                      <div className="findings-graph-container" onClick={() => setZoomedGraph('underexplored')} style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%' }}>
                        <h3 className="findings-graph-title">Titles with Least Similar Concepts</h3>
                        <div className="findings-chart-wrapper underexp-wrapper" style={{ flex: 1, height: '100%', overflow: 'auto' }}>
                          <UnderexploredKeywordsBarList
                            keywords={underexploredData.labels}
                            counts={underexploredData.datasets?.[0]?.data}
                            maxValue={300}
                            variant="compact"
                          />
                        </div>
                    </div>
                </div>
              </div>

      {/* Graph Zoom Modal */}
      {zoomedGraph && (
        <div className="graph-zoom-overlay" onClick={() => setZoomedGraph(null)}>
          <div className="graph-zoom-container" onClick={(e) => e.stopPropagation()}>
            <button className="graph-zoom-close" onClick={() => setZoomedGraph(null)}>✖</button>
            {zoomedGraph !== 'underexplored' && (
              <h2 className="graph-zoom-title">
                {zoomedGraph === 'common' && 'Common Topics'}
              </h2>
            )}
            <div className="graph-zoom-content">
              {zoomedGraph === 'underexplored' && (
                  <div className="findings-graph-container" style={{ margin: 0, width: '100%', maxWidth: '100%', cursor: 'default' }}>
                    <h3 className="findings-graph-title">Titles with No Similar Concepts</h3>
                    {renderUnderexploredZoomContent()}
                  </div>
              )}
              {zoomedGraph === 'common' && (
                  <div style={{ padding: '1rem', maxHeight: '70vh', overflowY: 'auto' }}>
                    {commonTopicsLoading ? (
                      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '2rem' }}>
                        <p>Loading...</p>
                      </div>
                    ) : commonTopicsList.length === 0 ? (
                      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '2rem' }}>
                        <p>No data available</p>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                        {commonTopicsList.map((topicItem, index) => (
                          <div 
                            key={index} 
                            style={{
                              padding: '1.5rem',
                              background: 'rgba(139, 92, 246, 0.1)',
                              borderRadius: '12px',
                              border: '1px solid rgba(139, 92, 246, 0.2)'
                            }}
                          >
                            <div style={{ 
                              fontSize: '1.1rem', 
                              fontWeight: '600', 
                              color: '#1e293b',
                              marginBottom: '0.75rem'
                            }}>
                              {topicItem.topic}
                            </div>
                            <div style={{ 
                              fontSize: '0.9rem', 
                              color: '#64748b',
                              fontWeight: '500'
                            }}>
                              {topicItem.count} {topicItem.count === 1 ? 'project' : 'projects'}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
              )}
                    </div>
                  </div>
                </div>
              )}
              </div>

              {/* Feedback Modal */}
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
                            category: "faculty",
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

              {/* Article Popup */}
              {showArticle && (
                <div className="popup-overlay" style={{ zIndex: 10000 }}>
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
                      {showArticle.title || "N/A"}
                    </h1>
                    {/* Author - Same font size as completed date */}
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
                            const label = isYearOnly ? "Completed in" : "Completed on";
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
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
