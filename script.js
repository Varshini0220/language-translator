// Supported languages (14 languages with standard ISO/BCP-47 codes)
const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "te", name: "Telugu" },
  { code: "hi", name: "Hindi" },
  { code: "ta", name: "Tamil" },
  { code: "es", name: "Spanish" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "ja", name: "Japanese" },
  { code: "zh-CN", name: "Chinese (Simplified)" },
  { code: "ko", name: "Korean" },
  { code: "ar", name: "Arabic" },
  { code: "pt", name: "Portuguese" },
  { code: "it", name: "Italian" },
  { code: "ru", name: "Russian" }
];

// Translation API endpoints (no paid API key required)
const PRIMARY_API_URL = "https://translate.googleapis.com/translate_a/single";
const FALLBACK_API_URL = "https://api.mymemory.translated.net/get";

const MAX_CHAR_LIMIT = 2000;
const MYMEMORY_CHAR_LIMIT = 500;
const REQUEST_TIMEOUT_MS = 15000;

// Unicode ranges used to verify non-Latin target scripts during fallback checks
const SCRIPT_PATTERNS = {
  te: /[\u0C00-\u0C7F]/, // Telugu
  ta: /[\u0B80-\u0BFF]/, // Tamil
  hi: /[\u0900-\u097F]/, // Devanagari (Hindi)
  ja: /[\u3040-\u30FF\u4E00-\u9FFF]/, // Japanese
  "zh-CN": /[\u4E00-\u9FFF]/, // Chinese
  ko: /[\uAC00-\uD7AF\u1100-\u11FF]/, // Korean
  ar: /[\u0600-\u06FF]/, // Arabic
  ru: /[\u0400-\u04FF]/ // Cyrillic (Russian)
};

// DOM elements
const sourceLangSelect = document.getElementById("source-lang");
const targetLangSelect = document.getElementById("target-lang");
const swapBtn = document.getElementById("swap-btn");
const inputTextArea = document.getElementById("input-text");
const outputTextArea = document.getElementById("output-text");
const charCountEl = document.getElementById("char-count");
const targetBadgeEl = document.getElementById("target-badge");
const statusMessageEl = document.getElementById("status-message");
const translateBtn = document.getElementById("translate-btn");
const translateBtnText = translateBtn.querySelector(".btn-text");
const copyBtn = document.getElementById("copy-btn");
const copyBtnText = copyBtn.querySelector("span");
const clearBtn = document.getElementById("clear-btn");

let copyResetTimer = null;

/**
 * Populate both source and target language dropdowns and set defaults.
 */
function populateLanguageDropdowns() {
  LANGUAGES.forEach((language) => {
    const sourceOption = document.createElement("option");
    sourceOption.value = language.code;
    sourceOption.textContent = language.name;
    sourceLangSelect.appendChild(sourceOption);

    const targetOption = document.createElement("option");
    targetOption.value = language.code;
    targetOption.textContent = language.name;
    targetLangSelect.appendChild(targetOption);
  });

  // Default: English -> Hindi
  sourceLangSelect.value = "en";
  targetLangSelect.value = "hi";
  updateTargetBadge();
}

/**
 * Update the target language badge shown above the output textarea.
 */
function updateTargetBadge() {
  const selectedOption = targetLangSelect.options[targetLangSelect.selectedIndex];
  if (selectedOption) {
    targetBadgeEl.textContent = selectedOption.textContent;
  }
}

/**
 * Update the live character counter and highlight if text exceeds the max limit.
 */
function updateCharCount() {
  const length = inputTextArea.value.length;
  charCountEl.textContent = `${length} / ${MAX_CHAR_LIMIT}`;
  charCountEl.classList.toggle("over-limit", length > MAX_CHAR_LIMIT);
}

/**
 * Display a status message banner to the user.
 * @param {string} message - Message text to display.
 * @param {"info" | "success" | "error"} type - Visual style of the banner.
 */
function showStatus(message, type = "info") {
  statusMessageEl.textContent = message;
  statusMessageEl.className = `status-message visible ${type}`;
}

/**
 * Hide the status message banner.
 */
function clearStatus() {
  statusMessageEl.textContent = "";
  statusMessageEl.className = "status-message";
}

/**
 * Toggle the loading state on the Translate button while an API call is in flight.
 * @param {boolean} isLoading
 */
function setLoadingState(isLoading) {
  translateBtn.disabled = isLoading;
  translateBtn.classList.toggle("loading", isLoading);
  translateBtnText.textContent = isLoading ? "Translating..." : "Translate";
}

/**
 * Decode common HTML entities that translation services occasionally return.
 * @param {string} text
 * @returns {string}
 */
function decodeHtmlEntities(text) {
  const entityMap = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&#x27;": "'",
    "&apos;": "'"
  };

  return text
    .replace(/&(amp|lt|gt|quot|apos);|&#39;|&#x27;/g, (match) => entityMap[match] || match)
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

/**
 * Verify that the translated text contains characters from the expected script
 * when translating into non-Latin languages (prevents corrupted English responses).
 * @param {string} text
 * @param {string} targetCode
 * @returns {boolean}
 */
function hasExpectedScript(text, targetCode) {
  const pattern = SCRIPT_PATTERNS[targetCode];
  if (!pattern) return true;
  return pattern.test(text);
}

/**
 * Translate text using Google Translate's public free endpoint (primary service).
 * Returns accurate neural machine translations across single words and full sentences.
 * @param {string} text
 * @param {string} sourceCode
 * @param {string} targetCode
 * @param {AbortSignal} signal
 * @returns {Promise<string>}
 */
async function translateWithGoogle(text, sourceCode, targetCode, signal) {
  const params = new URLSearchParams({
    client: "gtx",
    sl: sourceCode,
    tl: targetCode,
    dt: "t",
    q: text
  });

  const response = await fetch(`${PRIMARY_API_URL}?${params.toString()}`, {
    method: "GET",
    signal
  });

  if (!response.ok) {
    throw new Error(`Primary translation service returned HTTP ${response.status}.`);
  }

  const data = await response.json();
  const segments = Array.isArray(data?.[0]) ? data[0] : [];
  const translated = segments
    .map((segment) => (Array.isArray(segment) && typeof segment[0] === "string" ? segment[0] : ""))
    .join("")
    .trim();

  if (!translated) {
    throw new Error("Primary translation service returned an empty response.");
  }

  return decodeHtmlEntities(translated);
}

/**
 * Select the cleanest translation from MyMemory's `matches` array.
 * Deprioritizes noisy crowd-sourced "Public Web" entries and rejects
 * entries that do not match the expected target script.
 * @param {object} data
 * @param {string} sourceText
 * @param {string} targetCode
 * @returns {string}
 */
function selectBestMyMemoryMatch(data, sourceText, targetCode) {
  const normalizedInput = sourceText.trim().toLowerCase();
  const matches = Array.isArray(data?.matches) ? data.matches : [];

  const validMatches = matches.filter(
    (item) =>
      item &&
      typeof item.translation === "string" &&
      item.translation.trim() !== "" &&
      !item.translation.startsWith("MYMEMORY WARNING:") &&
      hasExpectedScript(item.translation, targetCode)
  );

  if (validMatches.length === 0) {
    const fallbackText = data?.responseData?.translatedText || "";
    return hasExpectedScript(fallbackText, targetCode) ? fallbackText : "";
  }

  let bestItem = null;
  let bestScore = -Infinity;

  for (const item of validMatches) {
    const matchRatio = Number(item.match) || 0;
    const quality = Number(item.quality) || 0;
    const createdBy = String(item["created-by"] || "").trim();
    const segment = String(item.segment || "").trim().toLowerCase();

    const isPublicWeb = createdBy.toLowerCase() === "public web";
    const isMT = createdBy.toUpperCase().startsWith("MT");
    const isExactSegment = segment === normalizedInput;

    let score = matchRatio * 100 + quality * 0.25;
    if (isExactSegment) score += 10;
    if (isMT) score += 20;
    if (isPublicWeb) score -= 30;

    if (score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }

  return bestItem ? bestItem.translation : "";
}

/**
 * Translate text using MyMemory Translation API (fallback service).
 * Supports up to 500 characters per request.
 * @param {string} text
 * @param {string} sourceCode
 * @param {string} targetCode
 * @param {AbortSignal} signal
 * @returns {Promise<string>}
 */
async function translateWithMyMemory(text, sourceCode, targetCode, signal) {
  if (text.length > MYMEMORY_CHAR_LIMIT) {
    throw new Error(
      `Fallback service supports up to ${MYMEMORY_CHAR_LIMIT} characters per request.`
    );
  }

  const langPair = `${sourceCode}|${targetCode}`;
  const requestUrl = `${FALLBACK_API_URL}?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(langPair)}`;

  const response = await fetch(requestUrl, { method: "GET", signal });

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error("Daily free translation quota reached on MyMemory API.");
    }
    throw new Error(`Fallback translation service returned HTTP ${response.status}.`);
  }

  const data = await response.json();

  if (Number(data.responseStatus) !== 200) {
    throw new Error(data.responseDetails || "MyMemory could not translate this text.");
  }

  const translated = selectBestMyMemoryMatch(data, text, targetCode);
  if (!translated || translated.startsWith("MYMEMORY WARNING:")) {
    throw new Error("MyMemory did not return a valid translation in the target language.");
  }

  return decodeHtmlEntities(translated);
}

/**
 * Validate input and run translation (primary neural API with MyMemory fallback).
 */
async function translateText() {
  const trimmedText = inputTextArea.value.trim();
  const sourceCode = sourceLangSelect.value;
  const targetCode = targetLangSelect.value;

  if (!trimmedText) {
    outputTextArea.value = "";
    showStatus("Please enter or paste some text to translate.", "error");
    inputTextArea.focus();
    return;
  }

  if (trimmedText.length > MAX_CHAR_LIMIT) {
    showStatus(
      `Your text is ${trimmedText.length} characters. Please keep it within ${MAX_CHAR_LIMIT} characters per request.`,
      "error"
    );
    return;
  }

  if (sourceCode === targetCode) {
    showStatus(
      "Source and target languages are the same. Please select a different target language.",
      "info"
    );
    return;
  }

  clearStatus();
  setLoadingState(true);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    let translatedText = "";

    try {
      translatedText = await translateWithGoogle(
        trimmedText,
        sourceCode,
        targetCode,
        controller.signal
      );
    } catch (primaryError) {
      // Do not retry if the request was aborted due to timeout
      if (primaryError.name === "AbortError") {
        throw primaryError;
      }

      // Fall back to MyMemory API if the primary service fails
      translatedText = await translateWithMyMemory(
        trimmedText,
        sourceCode,
        targetCode,
        controller.signal
      );
    }

    outputTextArea.value = translatedText;
    showStatus("Translation complete.", "success");
  } catch (error) {
    outputTextArea.value = "";

    if (error.name === "AbortError") {
      showStatus(
        "The translation request timed out. Please check your connection and try again.",
        "error"
      );
    } else if (error instanceof TypeError) {
      showStatus(
        "Network error: Could not reach the translation service. Please check your internet connection.",
        "error"
      );
    } else {
      showStatus(
        error.message || "An unexpected error occurred while translating.",
        "error"
      );
    }
  } finally {
    clearTimeout(timeoutId);
    setLoadingState(false);
  }
}

/**
 * Swap the selected source and target languages.
 * If a translation is currently shown, swap the input and output text as well.
 */
function swapLanguages() {
  const previousSource = sourceLangSelect.value;
  sourceLangSelect.value = targetLangSelect.value;
  targetLangSelect.value = previousSource;

  updateTargetBadge();

  if (outputTextArea.value.trim()) {
    const previousInput = inputTextArea.value;
    inputTextArea.value = outputTextArea.value;
    outputTextArea.value = previousInput;
    updateCharCount();
  }

  clearStatus();
}

/**
 * Copy the translated text to the user's clipboard with a fallback for older browsers.
 */
async function copyTranslation() {
  const translatedText = outputTextArea.value;

  if (!translatedText.trim()) {
    showStatus("Nothing to copy yet. Translate some text first.", "info");
    return;
  }

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(translatedText);
    } else {
      outputTextArea.select();
      outputTextArea.setSelectionRange(0, translatedText.length);
      const copied = document.execCommand("copy");
      window.getSelection()?.removeAllRanges();
      if (!copied) {
        throw new Error("Copy command was unsuccessful.");
      }
    }

    copyBtnText.textContent = "Copied!";
    showStatus("Translation copied to clipboard!", "success");

    clearTimeout(copyResetTimer);
    copyResetTimer = setTimeout(() => {
      copyBtnText.textContent = "Copy Translation";
    }, 2000);
  } catch {
    showStatus(
      "Could not copy automatically. Please select the translated text and copy it manually.",
      "error"
    );
  }
}

/**
 * Clear both text areas, reset counters, and clear status messages.
 */
function clearAll() {
  inputTextArea.value = "";
  outputTextArea.value = "";
  updateCharCount();
  clearStatus();
  inputTextArea.focus();
}

// Event Listeners
document.addEventListener("DOMContentLoaded", () => {
  populateLanguageDropdowns();
  updateCharCount();
});

inputTextArea.addEventListener("input", () => {
  updateCharCount();
  if (statusMessageEl.classList.contains("visible")) {
    clearStatus();
  }
});

// Allow Ctrl+Enter (or Cmd+Enter on Mac) to trigger translation
inputTextArea.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    translateText();
  }
});

targetLangSelect.addEventListener("change", updateTargetBadge);
translateBtn.addEventListener("click", translateText);
swapBtn.addEventListener("click", swapLanguages);
copyBtn.addEventListener("click", copyTranslation);
clearBtn.addEventListener("click", clearAll);
