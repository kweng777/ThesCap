import db from "../db.js";

/**
 * Log a search term to the database
 * @param {number} userId - The user ID
 * @param {string} searchTerm - The search term (normalized)
 * @returns {Promise<Object>} - Result object with success status
 */
export async function logSearch(userId, searchTerm) {
  try {
    // Normalize search term: lowercase, trim, filter empty
    const normalized = searchTerm.trim().toLowerCase();
    
    // Filter out empty searches
    if (!normalized || normalized.length === 0) {
      return { success: false, error: "Empty search term" };
    }

    // Insert into search_logs table
    const [result] = await db.query(
      `INSERT INTO search_logs (user_id, search_term, timestamp) 
       VALUES (?, ?, NOW())`,
      [userId, normalized]
    );

    return { 
      success: true, 
      id: result.insertId 
    };
  } catch (err) {
    console.error("Error logging search:", err);
    return { 
      success: false, 
      error: err.message 
    };
  }
}

/**
 * Categorize a search term into a research topic
 * Uses keyword mapping to group related terms, with NLP fallback
 * @param {string} searchTerm - The search term to categorize
 * @returns {Promise<string>} - The categorized topic name
 */
async function categorizeSearchTerm(searchTerm) {
  if (!searchTerm || typeof searchTerm !== 'string') {
    return 'Other';
  }

  const term = searchTerm.toLowerCase().trim();

  // Topic mapping - groups related search terms
  // IMPORTANT: Order matters! More specific topics should be checked first
  const topicMappings = {
    // Hospitality Management - Check FIRST to avoid false matches with "services" in Cloud Computing
    'Hospitality Management': [
      'managing hotel services', 'hotel services', 'hotel service', 'managing hotel',
      'hotel services in global economy', 'global economy hotel', 'hospitality services',
      'hospitality management', 'hotel management', 'hotel', 'hotels', 'hospitality',
      'tourism', 'tourism management', 'restaurant management', 'food service',
      'event management', 'catering', 'lodging', 'resort management',
      'hospitality industry', 'guest services', 'hospitality operations',
      'tourism planning', 'destination management', 'hospitality marketing',
      'hotel operations', 'hotel administration', 'hospitality business',
      'hotel industry', 'hospitality sector', 'tourism industry', 'hospitality sector',
      'accommodation management', 'hotel revenue', 'hospitality economics'
    ],
    'Artificial Intelligence': [
      'ai', 'artificial intelligence', 'machine learning', 'ml', 'deep learning',
      'neural network', 'neural networks', 'neural net', 'neural nets',
      'computer vision', 'natural language processing', 'nlp', 'chatbot',
      'chatbots', 'intelligent system', 'intelligent systems', 'ai-enhanced',
      'ai based', 'ai-powered', 'ai-driven', 'artificial intelligence system',
      'translation system', 'language translation', 'translation systems'
    ],
    'Internet of Things': [
      'iot', 'internet of things', 'smart devices', 'smart device',
      'connected devices', 'connected device', 'sensor network', 'sensor networks',
      'smart home', 'smart homes', 'smart city', 'smart cities'
    ],
    'Cybersecurity': [
      'cybersecurity', 'cyber security', 'information security', 'network security',
      'data protection', 'data privacy', 'encryption', 'hacking', 'penetration testing',
      'vulnerability', 'vulnerabilities', 'firewall', 'firewalls', 'malware', 'antivirus'
    ],
    'Web Development': [
      'web development', 'web app', 'web application', 'website', 'websites',
      'frontend', 'front end', 'backend', 'back end', 'full stack', 'fullstack',
      'responsive design', 'ui', 'ux', 'user interface', 'user experience'
    ],
    'Mobile Development': [
      'mobile app', 'mobile application', 'android', 'ios', 'react native',
      'flutter', 'mobile development', 'smartphone app', 'smartphone application'
    ],
    'Biology': [
      'cellular structure', 'cell structure', 'cellular function', 'cell function',
      'living organisms', 'organism', 'organisms', 'cellular biology', 'cell biology',
      'biology', 'biological', 'molecular biology',
      'evolution', 'biotechnology', 'bioinformatics', 'biomedical',
      'conservation', 'biodiversity',
      'cellular processes', 'biological systems', 'biological structure',
      'biological function', 'cellular organization', 'organism structure'
    ],
    'Anatomy': [
      'anatomy', 'anatomical', 'human anatomy', 'animal anatomy', 'comparative anatomy',
      'gross anatomy', 'microscopic anatomy', 'anatomical structure', 'body structure',
      'organ systems', 'skeletal system', 'muscular system', 'nervous system',
      'circulatory system', 'respiratory system', 'digestive system', 'anatomical study'
    ],
    'Zoology': [
      'zoology', 'zoological', 'animal science', 'animal biology', 'animal behavior',
      'wildlife biology', 'vertebrate zoology', 'invertebrate zoology', 'mammalogy',
      'ornithology', 'herpetology', 'ichthyology', 'entomology', 'animal ecology',
      'animal physiology', 'animal taxonomy', 'animal classification'
    ],
    'Immunology': [
      'immunology', 'immunological', 'immune system', 'immune response', 'immunity',
      'antibodies', 'antigens', 'vaccination', 'immunization', 'autoimmune',
      'immunodeficiency', 'allergy', 'allergic reactions', 'immune cells',
      'lymphocytes', 'macrophages', 'immune defense', 'host defense'
    ],
    'Neuroscience': [
      'neuroscience', 'neuroscientific', 'brain science', 'neural science', 'neurology',
      'brain research', 'brain function', 'neural networks', 'neural pathways',
      'cognitive neuroscience', 'behavioral neuroscience', 'molecular neuroscience',
      'neurobiology', 'neurochemistry', 'neurophysiology', 'brain anatomy'
    ],
    'Physiology': [
      'physiology', 'physiological', 'human physiology', 'animal physiology',
      'plant physiology', 'cellular physiology', 'organ physiology', 'physiological processes',
      'metabolism', 'homeostasis', 'physiological function', 'body function',
      'cardiovascular physiology', 'respiratory physiology', 'endocrine physiology'
    ],
    'Genomics': [
      'genomics', 'genomic', 'genome', 'genome analysis', 'genome sequencing',
      'genomic research', 'genomic data', 'genomic medicine', 'genomic technology',
      'whole genome', 'genomic variation', 'genomic structure', 'functional genomics',
      'comparative genomics', 'genomic evolution'
    ],
    'Microbiology': [
      'microbiology', 'microbiological', 'microorganisms', 'microbes', 'bacteria',
      'viruses', 'fungi', 'microbial', 'bacteriology', 'virology', 'mycology',
      'microbial ecology', 'microbial genetics', 'microbial physiology',
      'pathogenic microorganisms', 'microbial diversity'
    ],
    'Ecology': [
      'ecology', 'ecological', 'ecosystem', 'ecosystems', 'ecological systems',
      'population ecology', 'community ecology', 'ecosystem ecology', 'landscape ecology',
      'ecological balance', 'ecological interactions', 'species interactions',
      'ecological research', 'ecological conservation', 'ecological restoration'
    ],
    'Botany': [
      'botany', 'botanical', 'plant science', 'plant biology', 'plant research',
      'plant physiology', 'plant anatomy', 'plant taxonomy', 'plant classification',
      'plant ecology', 'plant genetics', 'plant pathology', 'phytology',
      'flora', 'plant diversity', 'plant evolution'
    ],
    'Marine Biology': [
      'marine biology', 'marine biological', 'marine science', 'ocean biology',
      'marine organisms', 'marine life', 'marine ecology', 'marine ecosystem',
      'aquatic biology', 'oceanography', 'marine research', 'marine conservation',
      'coral reef', 'marine biodiversity', 'marine species'
    ],
    'Biochemistry': [
      'biochemistry', 'biochemical', 'biochemical processes', 'biochemical reactions',
      'molecular biochemistry', 'protein biochemistry', 'enzyme biochemistry',
      'metabolic biochemistry', 'biochemical pathways', 'biochemical analysis',
      'biochemical research', 'biochemical mechanisms', 'cellular biochemistry'
    ],
    'Genetics': [
      'genetics', 'genetic', 'genetic research', 'genetic analysis', 'genetic variation',
      'molecular genetics', 'population genetics', 'medical genetics', 'genetic inheritance',
      'genetic disorders', 'genetic engineering', 'gene expression', 'genetic code',
      'heredity', 'genetic traits', 'genetic diversity'
    ],
    'Environmental Biology': [
      'environmental biology', 'environmental biological', 'environmental organism',
      'organism environment', 'biological environment', 'environmental adaptation',
      'environmental impact biology', 'biological conservation', 'environmental organismal biology',
      'organismal biology', 'environmental organism research'
    ],
    'Data Science': [
      'data science', 'data analysis', 'data analytics', 'big data', 'data mining',
      'data visualization', 'business intelligence', 'bi', 'predictive analytics',
      'statistical analysis', 'data processing', 'data modeling', 'data engineering'
    ],
    'Database Management': [
      'database', 'databases', 'sql', 'nosql', 'mysql', 'mongodb', 'postgresql',
      'database design', 'database management', 'data storage', 'data retrieval'
    ],
    'Cloud Computing': [
      'cloud computing', 'cloud storage', 'aws', 'azure', 'google cloud',
      'cloud services', 'saas', 'paas', 'iaas', 'serverless', 'cloud infrastructure',
      'cloud platform', 'cloud deployment', 'cloud architecture'
    ],
    'Blockchain': [
      'blockchain', 'cryptocurrency', 'bitcoin', 'ethereum', 'smart contracts',
      'distributed ledger', 'crypto', 'defi', 'decentralized'
    ],
    'Software Engineering': [
      'software development', 'software engineering', 'programming', 'coding',
      'software design', 'software architecture', 'agile', 'scrum', 'devops'
    ],
    'E-Commerce': [
      'ecommerce', 'e-commerce', 'online shopping', 'online store', 'payment system',
      'payment gateway', 'shopping cart', 'online payment'
    ],
    'Healthcare Technology': [
      'healthcare technology', 'health tech', 'medical system', 'hospital management',
      'telemedicine', 'electronic health record', 'ehr', 'patient management'
    ],
    'Business Management': [
      'business management', 'enterprise system', 'enterprise resource planning', 'erp',
      'customer relationship management', 'crm', 'inventory management', 'inventory',
      'supply chain', 'supply chain management', 'procurement', 'logistics',
      'warehouse', 'warehouse management', 'stock management', 'stock',
      'asset management', 'assets', 'resource planning', 'business system',
      'enterprise management', 'operations management', 'operations'
    ],
    'Criminology': [
      'criminology', 'criminal justice', 'law enforcement', 'police', 'policing',
      'crime prevention', 'criminal investigation', 'forensic', 'forensics',
      'criminal law', 'penology', 'corrections', 'juvenile delinquency',
      'criminal behavior', 'victimology', 'criminal psychology', 'security',
      'crime analysis', 'criminal procedure', 'evidence', 'criminalistics'
    ],
    'Mathematics and Statistics': [
      'mathematics', 'math', 'statistics', 'statistical', 'statistical analysis',
      'research with statistics', 'applied mathematics', 'pure mathematics',
      'probability', 'calculus', 'algebra', 'geometry', 'data analysis',
      'statistical modeling', 'regression', 'hypothesis testing', 'sampling',
      'mathematical modeling', 'numerical analysis', 'optimization', 'discrete mathematics'
    ],
    'Business Administration': [
      'business administration', 'business strategy', 'management', 'organizational management',
      'strategic management', 'business planning', 'corporate governance', 'leadership',
      'business ethics', 'marketing', 'financial management', 'accounting',
      'human resources', 'hr', 'business communication', 'entrepreneurship',
      'business development', 'project management', 'quality management'
    ],
    'Nursing': [
      'nursing', 'nurse', 'healthcare', 'patient care', 'clinical nursing',
      'nursing practice', 'nursing education', 'public health nursing',
      'community health', 'nursing care', 'patient safety', 'nursing intervention',
      'health promotion', 'disease prevention', 'nursing research', 'evidence-based practice',
      'nursing management', 'health assessment', 'medication administration'
    ],
    'Human Resource Management': [
      'human resource', 'human resources', 'hr', 'hr management', 'hrm',
      'personnel management', 'talent management', 'recruitment', 'employee relations',
      'compensation', 'benefits', 'training and development', 'performance management',
      'organizational behavior', 'workforce planning', 'employee engagement',
      'labor relations', 'hiring', 'staffing', 'payroll management'
    ],
    'Agribusiness Management': [
      'agribusiness', 'agribusiness management', 'agricultural business',
      'farm management', 'agricultural economics', 'agricultural marketing',
      'crop management', 'livestock management', 'agricultural finance',
      'agricultural supply chain', 'agricultural policy', 'rural development',
      'agricultural entrepreneurship', 'food security', 'agricultural trade'
    ],
    'Agriculture': [
      'agriculture', 'agricultural', 'farming', 'crop production', 'livestock',
      'agricultural science', 'soil science', 'plant science', 'animal science',
      'agricultural technology', 'sustainable agriculture', 'organic farming',
      'agricultural engineering', 'irrigation', 'agricultural extension',
      'crop science', 'animal husbandry', 'agricultural research'
    ],
    'Home Economics': [
      'home economics', 'home economics education', 'family and consumer sciences',
      'household management', 'home management', 'domestic science', 'family economics',
      'consumer education', 'nutrition education', 'food preparation', 'meal planning',
      'textiles', 'clothing', 'sewing', 'interior design', 'home design',
      'child development', 'family studies', 'consumer science', 'life skills'
    ],
    'Economics': [
      'economics', 'economic', 'microeconomics', 'macroeconomics', 'economic theory',
      'economic analysis', 'economic policy', 'economic development', 'economic growth',
      'economic systems', 'market economics', 'behavioral economics', 'labor economics',
      'financial economics', 'international economics', 'public economics',
      'economic research', 'economic modeling', 'economic forecasting'
    ],
    'Industrial Arts': [
      'industrial arts', 'industrial technology', 'technical education', 'vocational education',
      'woodworking', 'metalworking', 'machining', 'welding', 'carpentry',
      'automotive technology', 'automotive repair', 'mechanical technology',
      'drafting', 'technical drawing', 'engineering technology', 'manufacturing',
      'industrial design', 'product design', 'technical skills', 'trade skills'
    ],
    'Agri-Fishery Arts': [
      'agri-fishery arts', 'agri fishery', 'fishery', 'fisheries', 'aquaculture',
      'fish farming', 'marine fisheries', 'fishery management', 'fishery science',
      'fishing technology', 'fishery resources', 'fishery economics', 'fishery policy',
      'aquatic resources', 'fishery conservation', 'fishery development',
      'commercial fishing', 'fishery biology', 'fishery engineering'
    ],
    'Social Science': [
      'social science', 'social sciences', 'sociology', 'social research',
      'social studies', 'social analysis', 'social behavior', 'social psychology',
      'social policy', 'social work', 'social development', 'social issues',
      'social change', 'social systems', 'social structure', 'social interaction',
      'anthropology', 'social anthropology', 'cultural anthropology'
    ],
    'Media and Communication': [
      'media and communication', 'media', 'communication', 'mass communication',
      'journalism', 'broadcasting', 'media studies', 'communication studies',
      'public relations', 'advertising', 'media production', 'digital media',
      'social media', 'media literacy', 'communication theory', 'media analysis',
      'news media', 'media technology', 'communication technology'
    ],
    'Culture and Humanities': [
      'culture and humanities', 'humanities', 'cultural studies', 'culture',
      'literature', 'philosophy', 'history', 'art history', 'cultural history',
      'language', 'linguistics', 'religious studies', 'ethics', 'aesthetics',
      'cultural heritage', 'cultural identity', 'cultural diversity', 'folklore',
      'cultural anthropology', 'humanistic studies', 'liberal arts'
    ],
    'Political Science': [
      'political science', 'politics', 'political', 'government', 'governance',
      'political theory', 'political analysis', 'political systems', 'political economy',
      'public administration', 'public policy', 'international relations',
      'political behavior', 'political institutions', 'democracy', 'political parties',
      'electoral systems', 'political philosophy', 'comparative politics'
    ],
    'Environmental Science': [
      'environmental science', 'environmental', 'environment', 'ecology',
      'environmental management', 'environmental protection', 'sustainability',
      'climate change', 'pollution', 'environmental monitoring', 'conservation',
      'environmental policy', 'environmental impact', 'renewable energy',
      'waste management', 'water quality', 'air quality', 'biodiversity',
      'environmental assessment', 'environmental health', 'environmental research'
    ],
    'Civil Engineering': [
      'civil engineering', 'civil', 'structural engineering', 'construction',
      'infrastructure', 'construction management', 'structural design',
      'geotechnical engineering', 'transportation engineering', 'water resources',
      'environmental engineering', 'construction materials', 'surveying',
      'building design', 'road construction', 'bridge design', 'concrete',
      'steel structures', 'construction planning', 'project management'
    ]
  };

  // Extract individual words from the search term for better matching
  const searchWords = term.split(/[\s\-_]+/).filter(w => w.length > 0);
  
  // Common generic words that should NOT match alone (only as part of phrases)
  const genericWords = new Set(['services', 'service', 'management', 'managing', 'system', 'systems', 
    'application', 'applications', 'global', 'economy', 'economic', 'business', 'enterprise',
    'operations', 'operation', 'planning', 'development', 'design', 'implementation',
    'structure', 'structures', 'function', 'functions', 'analysis', 'analytics', 'data']);
  
  // Check if search term matches any topic category
  // Process topics in order - first match wins
  for (const [topic, keywords] of Object.entries(topicMappings)) {
    // Sort keywords by length (longest first) to prioritize more specific matches
    // Also prioritize multi-word keywords over single-word keywords
    const sortedKeywords = [...keywords].sort((a, b) => {
      const aIsMultiWord = a.includes(' ');
      const bIsMultiWord = b.includes(' ');
      // Multi-word keywords first
      if (aIsMultiWord && !bIsMultiWord) return -1;
      if (!aIsMultiWord && bIsMultiWord) return 1;
      // Then by length
      return b.length - a.length;
    });
    
    for (const keyword of sortedKeywords) {
      // Normalize keyword for comparison
      const normalizedKeyword = keyword.toLowerCase().trim();
      
      // 1. Exact match - highest priority (e.g., "ai" === "ai")
      if (term === normalizedKeyword) {
        return topic;
      }
      
      // 2. Multi-word phrase match - high priority (check before single-word matches)
      if (normalizedKeyword.includes(' ')) {
        // Check if the entire multi-word phrase appears in the search term
        if (term.includes(normalizedKeyword)) {
          return topic;
        }
        // Also check if all words from the keyword appear in order in the search term
        const keywordWords = normalizedKeyword.split(/[\s\-_]+/).filter(w => w.length > 0);
        const allWordsPresent = keywordWords.every(kw => {
          const escapedKw = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const pattern = new RegExp(`(^|[^a-z0-9])${escapedKw}([^a-z0-9]|$)`, 'i');
          return pattern.test(term);
        });
        if (allWordsPresent && keywordWords.length >= 2) {
          return topic;
        }
      }
      
      // 3. For short keywords (1-3 chars), check word boundaries
      // This handles: "ai", "ai-enhanced", "using ai", etc.
      if (normalizedKeyword.length <= 3) {
        // Escape special regex characters
        const escapedKeyword = normalizedKeyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        // Match at word boundaries: start of string, after non-word char, before non-word char, end of string
        const wordBoundaryPattern = new RegExp(`(^|[^a-z0-9])${escapedKeyword}([^a-z0-9]|$)`, 'i');
        if (wordBoundaryPattern.test(term)) {
          return topic;
        }
      } 
      // 4. For longer single-word keywords, check word boundaries
      else if (!normalizedKeyword.includes(' ')) {
          // Single word: check word boundaries to avoid partial matches
          // e.g., "database" should match "database system" but not "databases" (unless exact)
          const escapedKeyword = normalizedKeyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const wordPattern = new RegExp(`(^|[^a-z0-9])${escapedKeyword}([^a-z0-9]|$)`, 'i');
          if (wordPattern.test(term)) {
          // Skip if it's a generic word that might cause false matches
          // Only match if it's a specific domain term (not in genericWords set)
          if (!genericWords.has(normalizedKeyword)) {
            return topic;
          }
        }
      }
      
      // 5. Check if any word from the search term matches the keyword
      // This handles cases like "inventory" matching "inventory management"
      // Extract keyword words (for multi-word keywords)
      const keywordWords = normalizedKeyword.split(/[\s\-_]+/).filter(w => w.length > 0);
      
      // Check if any search word matches any keyword word (exact match)
      for (const searchWord of searchWords) {
        for (const keywordWord of keywordWords) {
          // Skip generic words unless they're part of a multi-word match
          if (genericWords.has(keywordWord) && keywordWords.length === 1) {
            continue;
          }
          
          // Exact word match (handles "inventory" matching "inventory management")
          if (searchWord === keywordWord && searchWord.length >= 3) {
            // Only return if it's not a generic word or if it's part of a specific context
            if (!genericWords.has(keywordWord) || keywordWords.length > 1) {
            return topic;
            }
          }
          
          // Word stem matching (handles plurals and common variations)
          // e.g., "inventories" matches "inventory", "databases" matches "database"
          if (searchWord.length >= 4 && keywordWord.length >= 4) {
            // Check if one word is a stem of the other (simple heuristic)
            const shorter = searchWord.length < keywordWord.length ? searchWord : keywordWord;
            const longer = searchWord.length >= keywordWord.length ? searchWord : keywordWord;
            
            // If shorter word is at least 80% of longer word and starts with it, consider it a match
            if (longer.startsWith(shorter) && shorter.length >= Math.floor(longer.length * 0.8)) {
              // Skip generic words unless they're part of a multi-word match
              if (!genericWords.has(keywordWord) || keywordWords.length > 1) {
              return topic;
              }
            }
          }
        }
      }
    }
  }

  // If no match found, try semantic similarity via Python backend as fallback
  // This uses NLP to find semantically similar topics
  try {
    const http = await import('http');
    
    // Call Python Flask endpoint for semantic categorization
    return new Promise((resolve) => {
      const options = {
        hostname: 'localhost',
        port: 8000, // Python Flask backend port
        path: `/categorize-search-term`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        timeout: 2000 // 2 second timeout
      };
      
      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const result = JSON.parse(data);
            if (result.topic && result.confidence >= 0.4) {
              resolve(result.topic);
            } else {
              resolve('Other');
            }
          } catch (err) {
            console.error('Error parsing semantic categorization response:', err);
            resolve('Other');
          }
        });
      });
      
      req.on('error', (err) => {
        // Silently fallback to 'Other' if Python service unavailable
        resolve('Other');
      });
      
      req.on('timeout', () => {
        req.destroy();
        resolve('Other'); // Fallback to 'Other' on timeout
      });
      
      req.write(JSON.stringify({ search_term: searchTerm }));
      req.end();
    });
  } catch (err) {
    // Fallback to 'Other' if any error occurs
    return 'Other';
  }
}

/**
 * Extract meaningful keywords from a search term
 * Removes stop words and extracts important research terms
 * @param {string} searchTerm - The search term to extract keywords from
 * @returns {Array<string>} - Array of extracted keywords
 */
function extractKeywordsFromSearchTerm(searchTerm) {
  if (!searchTerm || typeof searchTerm !== 'string') {
    return [];
  }

  const term = searchTerm.toLowerCase().trim();
  
  // Stop words to remove
  const stopWords = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
    'of', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'be',
    'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will',
    'would', 'could', 'should', 'may', 'might', 'must', 'can', 'this',
    'that', 'these', 'those', 'using', 'based', 'about', 'into', 'onto',
    'through', 'during', 'including', 'concerning', 'regarding', 'according',
    'per', 'via', 'within', 'without', 'against', 'among', 'throughout',
    'toward', 'towards', 'upon', 'concerning', 'considering', 'despite'
  ]);

  // Extract words and phrases
  const words = term.split(/[\s\-_.,;:!?()\[\]{}'"]+/).filter(w => w.length > 0);
  
  // Filter out stop words and very short words
  const meaningfulWords = words.filter(w => 
    w.length >= 3 && !stopWords.has(w) && !/^\d+$/.test(w)
  );

  // Extract meaningful phrases (2-3 word combinations)
  const phrases = [];
  for (let i = 0; i < meaningfulWords.length - 1; i++) {
    // 2-word phrases
    const twoWord = `${meaningfulWords[i]} ${meaningfulWords[i + 1]}`;
    if (meaningfulWords[i].length >= 3 && meaningfulWords[i + 1].length >= 3) {
      phrases.push(twoWord);
    }
    
    // 3-word phrases (if available)
    if (i < meaningfulWords.length - 2) {
      const threeWord = `${meaningfulWords[i]} ${meaningfulWords[i + 1]} ${meaningfulWords[i + 2]}`;
      if (meaningfulWords[i + 2].length >= 3) {
        phrases.push(threeWord);
      }
    }
  }

  // Combine single words and phrases, prioritizing longer phrases
  const keywords = [...phrases, ...meaningfulWords];
  
  // Remove duplicates and sort by length (longer first)
  const uniqueKeywords = Array.from(new Set(keywords))
    .sort((a, b) => {
      const aWords = a.split(' ').length;
      const bWords = b.split(' ').length;
      if (aWords !== bWords) return bWords - aWords; // Multi-word first
      return b.length - a.length; // Then by length
    });

  return uniqueKeywords.slice(0, 10); // Limit to top 10 keywords per search
}

/**
 * Normalize keyword variations (plural/singular, similar terms)
 * @param {string} keyword - The keyword to normalize
 * @returns {string} - Normalized keyword
 */
function normalizeKeyword(keyword) {
  if (!keyword) return '';
  
  let normalized = keyword.toLowerCase().trim();
  
  // Remove common plural endings for normalization (but keep original for display)
  // This is just for grouping, we'll use the most common form for display
  
  // Common word variations mapping
  const variations = {
    'managing': 'management',
    'manages': 'management',
    'managed': 'management',
    'services': 'service',
    'systems': 'system',
    'applications': 'application',
    'technologies': 'technology',
    'analyses': 'analysis',
    'analytics': 'analysis',
    'researches': 'research',
    'studies': 'study',
    'developments': 'development',
    'designs': 'design',
    'implementations': 'implementation'
  };
  
  // Check if keyword matches a variation
  for (const [variant, base] of Object.entries(variations)) {
    if (normalized === variant || normalized.endsWith(` ${variant}`) || normalized.startsWith(`${variant} `)) {
      return normalized.replace(new RegExp(`\\b${variant}\\b`, 'g'), base);
    }
  }
  
  return normalized;
}

/**
 * Group similar keywords together
 * @param {Array<{keyword: string, frequency: number}>} keywords - Array of keywords with frequencies
 * @returns {Map<string, {keyword: string, frequency: number}>} - Grouped keywords
 */
function groupSimilarKeywords(keywords) {
  const grouped = new Map();
  
  for (const item of keywords) {
    const normalized = normalizeKeyword(item.keyword);
    const existing = grouped.get(normalized);
    
    if (existing) {
      // If this keyword is longer/more specific, prefer it
      if (item.keyword.length > existing.keyword.length || 
          item.keyword.split(' ').length > existing.keyword.split(' ').length) {
        grouped.set(normalized, {
          keyword: item.keyword,
          frequency: existing.frequency + item.frequency
        });
      } else {
        // Keep existing keyword but add frequency
        grouped.set(normalized, {
          keyword: existing.keyword,
          frequency: existing.frequency + item.frequency
        });
      }
    } else {
      grouped.set(normalized, {
        keyword: item.keyword,
        frequency: item.frequency
      });
    }
  }
  
  return grouped;
}

/**
 * Get top popular search keywords (dynamically clustered from search_logs)
 * Calls Python backend endpoint that uses SentenceTransformer and KMeans clustering
 * Only considers search queries with 1 or 2 words
 * @param {number} limit - Maximum number of results (default: 10)
 * @returns {Promise<Array>} - Array of { search_term, frequency }
 */
export async function getPopularKeywords(limit = 10) {
  try {
    // Call Python Flask backend endpoint for dynamic keyword clustering
    const http = await import('http');
    
    return new Promise((resolve) => {
      const options = {
        hostname: 'localhost',
        port: 8000, // Python Flask backend port
        path: `/popular-keywords?limit=${limit}`,
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        timeout: 10000 // 10 second timeout
      };
      
      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const result = JSON.parse(data);
            if (result.success && Array.isArray(result.keywords)) {
              resolve(result.keywords);
            } else {
              console.error('Invalid response from Python backend:', result);
              resolve([]);
            }
          } catch (err) {
            console.error('Error parsing popular keywords response:', err);
            resolve([]);
          }
        });
      });
      
      req.on('error', (err) => {
        console.error('Error calling Python backend for popular keywords:', err);
        resolve([]); // Return empty array on error
      });
      
      req.on('timeout', () => {
        req.destroy();
        console.error('Timeout calling Python backend for popular keywords');
        resolve([]); // Return empty array on timeout
      });
      
      req.end();
    });
  } catch (err) {
    console.error("Error fetching popular keywords:", err);
    return [];
  }
}

/**
 * Get top popular research topics (dynamically clustered from search_logs)
 * Calls Python backend endpoint that uses SentenceTransformer and KMeans clustering
 * @param {number} limit - Maximum number of results (default: 10)
 * @returns {Promise<Array>} - Array of { topic, frequency }
 */
export async function getPopularResearchTopics(limit = 10) {
  try {
    // Call Python Flask backend endpoint for dynamic topic clustering
    const http = await import('http');
    
    return new Promise((resolve) => {
      const options = {
        hostname: 'localhost',
        port: 8000, // Python Flask backend port
        path: `/popular-research-topics?limit=${limit}`,
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        timeout: 10000 // 10 second timeout
      };
      
      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const result = JSON.parse(data);
            if (result.success && Array.isArray(result.topics)) {
              resolve(result.topics);
            } else {
              console.error('Invalid response from Python backend:', result);
              resolve([]);
            }
          } catch (err) {
            console.error('Error parsing popular research topics response:', err);
            resolve([]);
          }
        });
      });
      
      req.on('error', (err) => {
        console.error('Error calling Python backend for popular research topics:', err);
        resolve([]); // Return empty array on error
      });
      
      req.on('timeout', () => {
        req.destroy();
        console.error('Timeout calling Python backend for popular research topics');
        resolve([]); // Return empty array on timeout
      });
      
      req.end();
    });
  } catch (err) {
    console.error("Error fetching popular research topics:", err);
    return [];
  }
}

/**
 * Extract topics from keywords field (primary source)
 * If keywords are missing, optionally use title or abstract
 * @param {string} keywords - Keywords field from database
 * @param {string} title - Title field (fallback)
 * @param {string} abstract - Abstract field (fallback)
 * @returns {Array<string>} - Array of normalized topics
 */
function extractTopics(keywords, title = '', abstract = '') {
  const topics = [];
  
  // Primary source: keywords field
  if (keywords && typeof keywords === 'string' && keywords.trim()) {
    // Split by common delimiters: comma, semicolon, pipe, newline, tab, or multiple spaces
    const keywordList = keywords
      .split(/[,;|\n\t]+|[\s]{2,}/)
      .map(k => normalizeKeyword(k))
      .filter(k => k.length > 0 && k.length <= 50); // Filter out empty and very long strings
    
    topics.push(...keywordList);
  }
  
  // Fallback: if no keywords found, use title or abstract
  if (topics.length === 0) {
    const fallbackText = title || abstract;
    if (fallbackText && typeof fallbackText === 'string' && fallbackText.trim()) {
      // Extract meaningful words (length > 3, not common stop words)
      const stopWords = new Set([
        'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
        'of', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'be',
        'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will',
        'would', 'could', 'should', 'may', 'might', 'must', 'can', 'this',
        'that', 'these', 'those', 'system', 'systems', 'application', 'applications',
        'using', 'based', 'management', 'development', 'design', 'implementation'
      ]);
      
      const words = fallbackText
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter(word => word.length > 3 && !stopWords.has(word))
        .slice(0, 10); // Increase limit to 10 words from fallback
      
      topics.push(...words);
    }
  }
  
  return topics;
}

/**
 * Get common research topics grouped by program
 * Calls Python backend endpoint that uses SentenceTransformer and KMeans clustering
 * Combines title + keywords + abstract for each project and clusters them
 * @param {string} program - Program filter (e.g., 'BSIT', 'BSBA')
 * @param {string} year - Optional year filter (e.g., '2024')
 * @param {number} limit - Maximum number of topics to return (default: 10)
 * @returns {Promise<Object>} - Object with topics array and counts array, grouped by program
 */
export async function getCommonTopicsByProgram(program = '', year = '', limit = 10) {
  try {
    if (!program || !program.trim()) {
      return {
        topics: [],
        counts: [],
        programs: []
      };
    }
    
    // Call Python Flask backend endpoint for dynamic topic clustering
    const http = await import('http');
    
    return new Promise((resolve) => {
      const params = new URLSearchParams();
      params.append('program', program.trim());
      if (year && year.trim()) {
        params.append('year', year.trim());
      }
      params.append('limit', limit.toString());
      
      const options = {
        hostname: 'localhost',
        port: 8000, // Python Flask backend port
        path: `/common-topics-by-program?${params.toString()}`,
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        timeout: 15000 // 15 second timeout (clustering can take longer)
      };
      
      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const result = JSON.parse(data);
            if (result.success) {
              resolve({
                topics: result.topics || [],
                counts: result.counts || [],
                programs: result.programs || [program.trim()]
              });
            } else {
              console.error('Invalid response from Python backend:', result);
              resolve({
                topics: [],
                counts: [],
                programs: [program.trim()]
              });
            }
          } catch (err) {
            console.error('Error parsing common topics by program response:', err);
            resolve({
              topics: [],
              counts: [],
              programs: [program.trim()]
            });
          }
        });
      });
      
      req.on('error', (err) => {
        console.error('Error calling Python backend for common topics by program:', err);
        resolve({
          topics: [],
          counts: [],
          programs: [program.trim()]
        }); // Return empty arrays on error
      });
      
      req.on('timeout', () => {
        req.destroy();
        console.error('Timeout calling Python backend for common topics by program');
        resolve({
          topics: [],
          counts: [],
          programs: [program.trim()]
        }); // Return empty arrays on timeout
      });
      
      req.end();
    });
  } catch (err) {
    console.error("Error fetching common topics by program:", err);
    return {
      topics: [],
      counts: [],
      programs: program ? [program] : []
    };
  }
}
