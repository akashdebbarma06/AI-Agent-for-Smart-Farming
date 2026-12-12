/**
 * KrishiMitra AI — Minimal Dark Farmer-First Frontend Controller
 *
 * Responsibilities:
 *  - Collapsible desktop sidebar + mobile drawer (New question, History, District, Language, User)
 *  - Centered welcome state with personalized Namaste greeting, pill composer, and 4 quick suggestions
 *  - Chat state with dark green user bubble, plain-background AI answers, Listen/Copy icon bar
 *  - Bilingual UI (English / हिंदी) synced with backend en/hi support
 *  - Real chat history in localStorage (save, reload, delete one or all)
 *  - 8-second Render cold-start notice, quiet status dot on slow/offline /api/v1/health
 *  - XSS-safe markdown parsing with small muted labels, soft amber caution, and readable sources
 */

const PRODUCTION_API_URL = "https://krishimitra-api-g5d8.onrender.com";

const API_BASE_URL =
  window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? window.location.port === "8000"
      ? ""
      : "http://localhost:8000"
    : PRODUCTION_API_URL;

const CHAT_ENDPOINT = `${API_BASE_URL}/api/v1/chat`;
const HEALTH_ENDPOINT = `${API_BASE_URL}/api/v1/health`;

const LANGUAGE_STORAGE_KEY = "km_language";
const HISTORY_STORAGE_KEY = "km_chat_history";
const MAX_HISTORY_ITEMS = 40;
const COLD_START_DELAY_MS = 8000;
const HEALTH_SLOW_DELAY_MS = 1800;

let currentLanguage = "en"; // "en" | "hi"
let isWaiting = false;
let activeAbortController = null;
let coldStartTimer = null;
let recognition = null;
let isRecordingVoice = false;
let activeSpeakButton = null;

// ── Bilingual Strings (English & Hindi) ──────────────────────────────────────
const I18N = {
  en: {
    newQuestion: "New question",
    history: "History",
    setDistrict: "Set district",
    signIn: "Sign In",
    signOut: "Sign Out",
    completeProfileBtn: "Profile",
    authBannerText: "Sign in to ask questions and save your farm district.",
    askHeading: "Ask your farming question",
    placeholder: "Type your farming question…",
    speak: "Speak",
    listeningBtn: "Listening…",
    listeningStatus: "Listening — speak clearly now. Tap mic to stop.",
    voiceUnsupported: "Voice typing is not supported in this browser. Please type your question.",
    voiceMicDenied: "Microphone permission blocked. Allow mic access or type your question.",
    voiceNoSpeech: "No voice heard. Tap mic and try again.",
    speechOutUnsupported: "Audio playback is not supported on this device.",
    topicDisease: "Crop Disease",
    topicFertiliser: "Fertiliser",
    topicWeather: "Weather",
    topicMandi: "Mandi Price",
    sugDisease: "Yellow spots on tomato leaves — what to do?",
    sugFertiliser: "How much urea for one bigha of paddy?",
    sugMandi: "Today's paddy price near me?",
    footerNote: "IBM Granite (granite-4-h-small) via watsonx.ai · Verify chemical dosages with your local KVK",
    historyEmpty: "No saved questions yet.",
    clearHistory: "Delete all history",
    deleteItem: "Delete",
    close: "Close",
    locationModalTitle: "Set Your District",
    locationModalDesc: "Your district is sent with weather questions for local India forecasts.",
    stateLabel: "State",
    districtLabel: "District",
    customLocationLabel: "Or type your town / district name",
    customLocationPlaceholder: "e.g. Agartala, Tripura",
    saveDistrict: "Save District",
    clear: "Clear",
    authSignInTitle: "Sign In to KrishiMitra",
    createAccount: "Create Account",
    continueGoogle: "Continue with Google",
    orEmail: "or continue with email",
    emailLabel: "Email address",
    passwordLabel: "Password",
    showPassword: "Show Password",
    hidePassword: "Hide Password",
    forgotPassword: "Forgot Password",
    noAccountPrompt: "Don't have an account?",
    haveAccountPrompt: "Already have an account?",
    signUp: "Sign Up",
    completeProfileTitle: "Complete Your Profile",
    completeProfileDesc: "Save your district so weather forecasts match your farm.",
    fullNameLabel: "Full Name *",
    ageLabel: "Age *",
    preferredLanguageLabel: "Preferred Language",
    termsLabel: "I understand that chemical and fertiliser advice must be verified with my local KVK or agriculture officer before field use.",
    saveProfile: "Save & Continue",
    modelBadge: "IBM Granite (granite-4-h-small) via watsonx.ai",
    loadingInitial: "Thinking…",
    loadingColdStart: "Server is waking up — up to a minute…",
    cancelBtn: "Cancel",
    retryBtn: "Retry",
    listenBtn: "Listen",
    stopBtn: "Stop",
    copyBtn: "Copy",
    copiedBtn: "Copied",
    secAnswer: "Direct Answer",
    secWhatToDo: "Recommended Action",
    secCaution: "Important Caution",
    secSources: "Sources",
    kvkCautionNote: "Verify chemical and fertiliser dosages with your local Krishi Vigyan Kendra (KVK) or agriculture officer before use.",
    scoreLabel: "Match",
    questionTooShort: "Please type at least 3 characters before sending.",
    err401: "Please sign in again.",
    err429: (sec) =>
      sec
        ? `Too many questions right now. Please wait ${sec} seconds and retry.`
        : "Too many questions right now. Please wait a few minutes and retry.",
    err413: "Your question is too long. Shorten it and try again.",
    err503: "Sign-in service is unavailable right now. Please retry shortly.",
    errOffline: "You are offline. Check your connection and retry.",
    errCancelled: "Cancelled. Edit your question or tap Retry.",
    errGeneric: "Could not get an answer right now. Tap Retry.",
    statusWaking: "Waking up…",
    statusOffline: "Offline",
  },
  hi: {
    newQuestion: "नया सवाल",
    history: "इतिहास",
    setDistrict: "जिला चुनें",
    signIn: "साइन इन",
    signOut: "साइन आउट",
    completeProfileBtn: "प्रोफ़ाइल",
    authBannerText: "सवाल पूछने और अपना जिला सहेजने के लिए साइन इन करें।",
    askHeading: "अपना खेती से जुड़ा सवाल पूछें",
    placeholder: "अपना खेती का सवाल यहाँ लिखें…",
    speak: "बोलें",
    listeningBtn: "सुन रहे हैं…",
    listeningStatus: "सुन रहे हैं — अब साफ़ बोलें। रोकने के लिए फिर दबाएँ।",
    voiceUnsupported: "इस ब्राउज़र में बोलकर लिखने की सुविधा नहीं है। कृपया टाइप करें।",
    voiceMicDenied: "माइक्रोफ़ोन अनुमति नहीं मिली। सेटिंग्स से अनुमति दें या टाइप करें।",
    voiceNoSpeech: "आवाज़ सुनाई नहीं दी। माइक दबाकर फिर कोशिश करें।",
    speechOutUnsupported: "इस डिवाइस पर बोलकर सुनने की सुविधा उपलब्ध नहीं है।",
    topicDisease: "फसल रोग",
    topicFertiliser: "खाद",
    topicWeather: "मौसम",
    topicMandi: "मंडी भाव",
    sugDisease: "टमाटर की पत्तियों पर पीले धब्बे हैं — क्या करें?",
    sugFertiliser: "एक बीघा धान में कितना यूरिया डालें?",
    sugMandi: "मेरे पास आज धान का मंडी भाव क्या है?",
    footerNote: "IBM Granite (granite-4-h-small) via watsonx.ai · दवा या खाद की मात्रा नजदीकी KVK से जांचें",
    historyEmpty: "अभी कोई सहेजा गया सवाल नहीं है।",
    clearHistory: "पूरा इतिहास हटाएँ",
    deleteItem: "हटाएँ",
    close: "बंद करें",
    locationModalTitle: "अपना जिला चुनें",
    locationModalDesc: "मौसम के सही पूर्वानुमान के लिए आपका जिला मौसम सवालों के साथ भेजा जाता है।",
    stateLabel: "राज्य",
    districtLabel: "जिला",
    customLocationLabel: "या अपने शहर / जिले का नाम लिखें",
    customLocationPlaceholder: "जैसे: अगरतला, त्रिपुरा",
    saveDistrict: "जिला सहेजें",
    clear: "साफ़ करें",
    authSignInTitle: "KrishiMitra में साइन इन करें",
    createAccount: "खाता बनाएँ",
    continueGoogle: "Google से आगे बढ़ें",
    orEmail: "या ईमेल से आगे बढ़ें",
    emailLabel: "ईमेल पता",
    passwordLabel: "पासवर्ड",
    showPassword: "पासवर्ड दिखाएँ",
    hidePassword: "पासवर्ड छिपाएँ",
    forgotPassword: "पासवर्ड भूल गए",
    noAccountPrompt: "क्या आपका खाता नहीं है?",
    haveAccountPrompt: "पहले से खाता है?",
    signUp: "नया खाता",
    completeProfileTitle: "अपनी प्रोफ़ाइल पूरी करें",
    completeProfileDesc: "अपने खेत के मौसम के लिए अपना जिला सहेजें।",
    fullNameLabel: "पूरा नाम *",
    ageLabel: "उम्र *",
    preferredLanguageLabel: "पसंदीदा भाषा",
    termsLabel: "मैं समझता हूँ कि दवा या खाद के उपयोग से पहले नजदीकी KVK या कृषि अधिकारी से सलाह लेना जरूरी है।",
    saveProfile: "सहेजें और आगे बढ़ें",
    modelBadge: "IBM Granite (granite-4-h-small) via watsonx.ai",
    loadingInitial: "सोच रहे हैं…",
    loadingColdStart: "सर्वर चालू हो रहा है — एक मिनट तक लग सकता है…",
    cancelBtn: "रद्द करें",
    retryBtn: "फिर कोशिश करें",
    listenBtn: "सुनें",
    stopBtn: "रोकें",
    copyBtn: "कॉपी करें",
    copiedBtn: "कॉपी हुआ",
    secAnswer: "सीधा जवाब",
    secWhatToDo: "क्या करें",
    secCaution: "सावधानी",
    secSources: "स्रोत",
    kvkCautionNote: "दवा या खाद डालने से पहले अपने नजदीकी कृषि विज्ञान केंद्र (KVK) या कृषि अधिकारी से सही मात्रा की पुष्टि जरूर करें।",
    scoreLabel: "मिलान",
    questionTooShort: "कृपया भेजने से पहले कम से कम 3 अक्षर लिखें।",
    err401: "कृपया फिर से साइन इन करें।",
    err429: (sec) =>
      sec
        ? `अभी बहुत अधिक सवाल पूछे गए हैं। कृपया ${sec} सेकंड रुककर फिर कोशिश करें।`
        : "अभी बहुत अधिक सवाल पूछे गए हैं। कृपया कुछ मिनट बाद फिर कोशिश करें।",
    err413: "आपका सवाल बहुत लंबा है। कृपया छोटा करके भेजें।",
    err503: "साइन-इन सेवा अभी तैयार नहीं है। कृपया थोड़ी देर बाद कोशिश करें।",
    errOffline: "आप ऑफ़लाइन हैं। इंटरनेट जांचें और फिर कोशिश करें।",
    errCancelled: "अनुरोध रद्द किया गया। सवाल बदलें या फिर कोशिश करें।",
    errGeneric: "अभी जवाब नहीं मिल सका। फिर कोशिश करें।",
    statusWaking: "सर्वर चालू हो रहा है…",
    statusOffline: "ऑफ़लाइन",
  },
};

function t(key) {
  const dict = I18N[currentLanguage] || I18N.en;
  return dict[key] !== undefined ? dict[key] : I18N.en[key] || key;
}

// ── Initialization ───────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  initLanguage();
  bindAppEvents();
  initVoiceRecognition();
  syncLocationUI();
  updateWelcomeGreeting();
  renderHistoryBadge();
  updateSendButtonState();
  checkBackendHealth();
});

function initLanguage() {
  let saved = "en";
  try {
    const raw = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (raw === "hi" || raw === "en") saved = raw;
  } catch (_) {}
  changeLanguage(saved);
}

function bindAppEvents() {
  document.getElementById("lang-btn-en")?.addEventListener("click", () => changeLanguage("en"));
  document.getElementById("lang-btn-hi")?.addEventListener("click", () => changeLanguage("hi"));

  const input = document.getElementById("agroQueryInput");
  if (input) {
    input.addEventListener("input", () => {
      updateCharCount();
      updateSendButtonState();
      resizeComposerInput(input);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        submitUserQuery();
      }
    });
    input.addEventListener("focus", () => {
      setTimeout(() => {
        document.getElementById("composer-dock")?.scrollIntoView({ block: "nearest" });
      }, 120);
    });
  }

  if (window.visualViewport && typeof window.visualViewport.addEventListener === "function") {
    const syncViewportHeight = () => {
      const vh = window.visualViewport.height;
      if (vh > 0 && document.documentElement && document.documentElement.style) {
        document.documentElement.style.setProperty("--app-height", `${vh}px`);
      }
      const area = document.getElementById("stream-scroll-area");
      if (area && document.getElementById("app-shell")?.classList.contains("has-messages")) {
        area.scrollTop = area.scrollHeight;
      }
    };
    window.visualViewport.addEventListener("resize", syncViewportHeight);
  }

  document.getElementById("askBtn")?.addEventListener("click", submitUserQuery);
  document.getElementById("micBtn")?.addEventListener("click", toggleVoiceInput);
  document.getElementById("newConsultationBtn")?.addEventListener("click", () => {
    startNewConsultation();
    closeMobileDrawer();
  });

  // Sidebar collapse (desktop) & drawer (mobile)
  document.getElementById("btn-collapse-sidebar")?.addEventListener("click", () => {
    document.getElementById("app-shell")?.classList.add("sidebar-collapsed");
  });
  document.getElementById("btn-expand-sidebar")?.addEventListener("click", () => {
    document.getElementById("app-shell")?.classList.remove("sidebar-collapsed");
  });
  document.getElementById("btn-mobile-menu")?.addEventListener("click", () => toggleMobileDrawer());
  document.getElementById("sidebar-backdrop")?.addEventListener("click", () => closeMobileDrawer());

  // "+" topics menu
  document.getElementById("btn-topics-menu")?.addEventListener("click", (e) => {
    e?.stopPropagation?.();
    toggleTopicsMenu();
  });
  document.querySelectorAll(".topic-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      fillQuickTopic(btn.getAttribute("data-topic") || "disease");
      closeTopicsMenu();
    });
  });

  // 4 Suggestion rows (tap submits immediately)
  document.querySelectorAll(".suggestion-row").forEach((btn) => {
    btn.addEventListener("click", () => {
      const type = btn.getAttribute("data-suggestion") || "disease";
      const text = getSuggestionQuestion(type);
      submitDirectQuestion(text);
    });
  });

  // Dismiss menus/drawer on outside click or Escape
  document.addEventListener("click", (e) => {
    const dock = document.getElementById("composer-dock");
    if (dock && e?.target && typeof dock.contains === "function" && !dock.contains(e.target)) {
      closeTopicsMenu();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeTopicsMenu();
      closeMobileDrawer();
      closeLocationModal();
      if (typeof closeAuthModal === "function") closeAuthModal();
    }
  });

  // Inline History Drawer in Sidebar
  document.getElementById("btn-open-history")?.addEventListener("click", toggleHistoryDrawer);
  document.getElementById("btn-clear-history")?.addEventListener("click", clearAllChatHistory);

  // District / location modal
  document.getElementById("btn-open-location")?.addEventListener("click", () => {
    closeMobileDrawer();
    openLocationModal();
  });
  document.getElementById("btn-close-location")?.addEventListener("click", closeLocationModal);
  document.getElementById("loc-state")?.addEventListener("change", () => {
    if (typeof populateDistrictSelect === "function") {
      populateDistrictSelect("loc-state", "loc-district");
    }
  });
  document.getElementById("btn-save-location")?.addEventListener("click", saveLocationFromModal);
  document.getElementById("btn-clear-location")?.addEventListener("click", clearLocationFromModal);
}

function resizeComposerInput(input) {
  if (!input || !input.style) return;
  if (!input.value) {
    input.style.height = "";
    input.style.overflowY = "hidden";
    return;
  }
  input.style.height = "auto";
  const nextHeight = Math.min(input.scrollHeight || 40, 140);
  input.style.height = nextHeight + "px";
  input.style.overflowY = (input.scrollHeight || 40) > 140 ? "auto" : "hidden";
}

function updateSendButtonState() {
  const inp = document.getElementById("agroQueryInput");
  const askBtn = document.getElementById("askBtn");
  if (!askBtn) return;
  const hasText = Boolean(inp && inp.value.trim().length > 0);
  askBtn.disabled = isWaiting || !hasText;
}

// ── Drawer & Topics Menu Helpers ─────────────────────────────────────────────
function toggleMobileDrawer(force) {
  const shell = document.getElementById("app-shell");
  const btn = document.getElementById("btn-mobile-menu");
  if (!shell) return;
  const open = force !== undefined ? force : !shell.classList.contains("sidebar-open");
  shell.classList.toggle("sidebar-open", open);
  if (btn) btn.setAttribute("aria-expanded", String(open));
}

function closeMobileDrawer() {
  toggleMobileDrawer(false);
}

function toggleTopicsMenu(force) {
  const menu = document.getElementById("topics-menu");
  const btn = document.getElementById("btn-topics-menu");
  if (!menu) return;
  const open = force !== undefined ? force : menu.classList.contains("hidden");
  menu.classList.toggle("hidden", !open);
  if (btn) btn.setAttribute("aria-expanded", String(open));
}

function closeTopicsMenu() {
  toggleTopicsMenu(false);
}

// ── Language Switching ───────────────────────────────────────────────────────
function changeLanguage(lang) {
  currentLanguage = lang === "hi" ? "hi" : "en";
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, currentLanguage);
  } catch (_) {}

  if (document.documentElement) {
    document.documentElement.lang = currentLanguage;
  }

  const enBtn = document.getElementById("lang-btn-en");
  const hiBtn = document.getElementById("lang-btn-hi");
  if (enBtn) {
    enBtn.classList.toggle("is-active", currentLanguage === "en");
    enBtn.setAttribute("aria-pressed", String(currentLanguage === "en"));
  }
  if (hiBtn) {
    hiBtn.classList.toggle("is-active", currentLanguage === "hi");
    hiBtn.setAttribute("aria-pressed", String(currentLanguage === "hi"));
  }

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key && typeof t(key) === "string") {
      el.textContent = t(key);
    }
  });

  const inp = document.getElementById("agroQueryInput");
  if (inp) inp.placeholder = t("placeholder");

  const locCustom = document.getElementById("loc-custom");
  if (locCustom) locCustom.placeholder = t("customLocationPlaceholder");

  syncLocationUI();
  updateWelcomeGreeting();
  if (typeof updateAuthUI === "function") updateAuthUI();
}

function getFarmerFirstName() {
  if (typeof currentUserProfile !== "undefined" && currentUserProfile && currentUserProfile.name) {
    const first = String(currentUserProfile.name).trim().split(/\s+/)[0];
    if (first) return first;
  }
  if (typeof currentUser !== "undefined" && currentUser && currentUser.displayName) {
    const first = String(currentUser.displayName).trim().split(/\s+/)[0];
    if (first) return first;
  }
  if (typeof getCachedFirstName === "function") {
    const cached = getCachedFirstName();
    if (cached) return cached;
  }
  return currentLanguage === "hi" ? "किसान जी" : "Farmer";
}

function updateWelcomeGreeting() {
  const el = document.getElementById("welcome-greeting-heading");
  if (!el) return;
  const firstName = getFarmerFirstName();
  el.textContent =
    currentLanguage === "hi"
      ? `नमस्ते, ${firstName}। कुछ भी पूछिए।`
      : `Namaste, ${firstName}. Ask anything.`;
}

function getShortDistrictLabel() {
  const full = typeof getFarmerLocation === "function" ? getFarmerLocation() : "";
  if (!full) return "";
  return full.split(",")[0].trim() || full;
}

function updateWeatherSuggestion() {
  const el = document.getElementById("sug-weather-text");
  if (!el) return;
  const dist = getShortDistrictLabel();
  if (currentLanguage === "hi") {
    el.textContent = dist
      ? `क्या इस हफ्ते ${dist} में बारिश होगी?`
      : "क्या इस हफ्ते मेरे जिले में बारिश होगी?";
  } else {
    el.textContent = dist
      ? `Will it rain in ${dist} this week?`
      : "Will it rain in my district this week?";
  }
}

function getSuggestionQuestion(type) {
  const dist = getShortDistrictLabel();
  if (type === "weather") {
    if (currentLanguage === "hi") {
      return dist
        ? `क्या इस हफ्ते ${dist} में बारिश होगी?`
        : "क्या इस हफ्ते मेरे जिले में बारिश होगी?";
    }
    return dist
      ? `Will it rain in ${dist} this week?`
      : "Will it rain in my district this week?";
  }
  if (type === "fertilizer") return t("sugFertiliser");
  if (type === "mandi") return t("sugMandi");
  return t("sugDisease");
}

function updateCharCount() {
  const inp = document.getElementById("agroQueryInput");
  const counter = document.getElementById("charCount");
  if (inp && counter) {
    counter.textContent = `${inp.value.length} / 500`;
  }
}

// ── Quick Topic Filler ("+" Menu) ────────────────────────────────────────────
function fillQuickTopic(topic) {
  const loc = typeof getFarmerLocation === "function" ? getFarmerLocation() : "";
  const templates = {
    en: {
      disease: "Yellow spots on tomato leaves — what disease could this be and what should I do?",
      fertilizer: "What is the recommended fertiliser dose for paddy?",
      weather: loc
        ? `What is the weather forecast for ${loc} and will it rain this week?`
        : "What is the weather forecast and rain outlook for my district this week?",
      mandi: "Where can I check today's live mandi price for paddy?",
    },
    hi: {
      disease: "टमाटर की पत्तियों पर पीले धब्बे हैं — यह कौन सा रोग है और क्या करें?",
      fertilizer: "धान की फसल के लिए खाद की सही मात्रा क्या है?",
      weather: loc
        ? `${loc} में आज का मौसम कैसा रहेगा और क्या इस हफ्ते बारिश होगी?`
        : "मेरे जिले में आज मौसम और बारिश की संभावना कैसी है?",
      mandi: "आज धान का ताजा मंडी भाव कहाँ देखें?",
    },
  };

  const text = (templates[currentLanguage] || templates.en)[topic] || "";
  const inp = document.getElementById("agroQueryInput");
  if (inp) {
    inp.value = text;
    updateCharCount();
    updateSendButtonState();
    resizeComposerInput(inp);
    inp.focus();
  }
}

// ── District / Location Controls ─────────────────────────────────────────────
function syncLocationUI() {
  const loc = typeof getFarmerLocation === "function" ? getFarmerLocation() : "";
  const label = document.getElementById("location-btn-label");
  if (label) {
    label.textContent = loc ? loc : t("setDistrict");
  }
  updateWeatherSuggestion();
}

function openLocationModal() {
  const modal = document.getElementById("location-modal");
  const stateSel = document.getElementById("loc-state");
  const distSel = document.getElementById("loc-district");
  const customInput = document.getElementById("loc-custom");
  const fullLoc = typeof getFarmerLocation === "function" ? getFarmerLocation() : "";

  let savedState = "";
  let savedDistrict = "";
  if (typeof currentUserProfile !== "undefined" && currentUserProfile) {
    savedState = String(currentUserProfile.state || "").trim();
    savedDistrict = String(currentUserProfile.district || "").trim();
  }
  if ((!savedState || !savedDistrict) && fullLoc && fullLoc.includes(",")) {
    const parts = fullLoc.split(",");
    if (!savedDistrict) savedDistrict = parts[0].trim();
    if (!savedState) savedState = parts.slice(1).join(",").trim();
  }

  if (stateSel && savedState) {
    const hasState =
      typeof INDIAN_STATES_DISTRICTS !== "undefined" &&
      Object.prototype.hasOwnProperty.call(INDIAN_STATES_DISTRICTS, savedState);
    if (hasState) {
      stateSel.value = savedState;
      if (typeof populateDistrictSelect === "function") {
        populateDistrictSelect("loc-state", "loc-district");
      }
      if (distSel && savedDistrict) {
        distSel.disabled = false;
        distSel.value = savedDistrict;
      }
    }
  }

  if (customInput) {
    customInput.value = fullLoc;
  }
  modal?.classList.remove("hidden");
  document.getElementById("loc-state")?.focus();
}

function closeLocationModal() {
  document.getElementById("location-modal")?.classList.add("hidden");
}

function saveLocationFromModal() {
  const state = document.getElementById("loc-state")?.value || "";
  const district = document.getElementById("loc-district")?.value || "";
  const custom = document.getElementById("loc-custom")?.value.trim() || "";

  let chosen = "";
  if (district && state) {
    chosen = `${district}, ${state}`;
  } else if (custom) {
    chosen = custom;
  } else if (state) {
    chosen = state;
  }

  chosen = chosen.slice(0, 100);
  if (typeof saveGuestLocation === "function") saveGuestLocation(chosen);

  if (typeof currentUserProfile !== "undefined" && currentUserProfile && district && state) {
    currentUserProfile.state = state;
    currentUserProfile.district = district;
  }
  syncLocationUI();
  closeLocationModal();
}

function clearLocationFromModal() {
  if (typeof saveGuestLocation === "function") saveGuestLocation("");
  const customInput = document.getElementById("loc-custom");
  if (customInput) customInput.value = "";
  syncLocationUI();
  closeLocationModal();
}

// ── Quiet Backend Health Check (On Load + Retry Only) ────────────────────────
function setConnectionStatus(state) {
  const pill = document.getElementById("backend-status-pill");
  const dot = document.getElementById("backend-status-dot");
  const text = document.getElementById("backend-status-text");

  if (state === "connected") {
    pill?.classList.add("hidden");
    dot?.classList.remove("is-offline");
    return;
  }

  pill?.classList.remove("hidden");
  if (state === "waking") {
    dot?.classList.remove("is-offline");
    if (text) text.textContent = t("statusWaking");
  } else {
    dot?.classList.add("is-offline");
    if (text) text.textContent = t("statusOffline");
  }
}

async function checkBackendHealth() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setConnectionStatus("offline");
    return;
  }

  let slowTimer = null;
  if (typeof setTimeout === "function") {
    slowTimer = setTimeout(() => setConnectionStatus("waking"), HEALTH_SLOW_DELAY_MS);
  }

  try {
    const res = await fetch(HEALTH_ENDPOINT);
    if (slowTimer !== null) clearTimeout(slowTimer);
    if (res && res.ok) {
      setConnectionStatus("connected");
      return;
    }
    if (res && (res.status === 502 || res.status === 503)) {
      setConnectionStatus("waking");
      return;
    }
    setConnectionStatus("offline");
  } catch (_) {
    if (slowTimer !== null) clearTimeout(slowTimer);
    setConnectionStatus("offline");
  }
}

// ── Voice Input (Web Speech API) ─────────────────────────────────────────────
function initVoiceRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) return;

  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = false;

  recognition.onstart = () => {
    isRecordingVoice = true;
    updateMicUI(true);
    showVoiceStatus(t("listeningStatus"));
  };

  recognition.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript || "";
    const inp = document.getElementById("agroQueryInput");
    if (inp && transcript) {
      inp.value = (inp.value ? inp.value + " " : "") + transcript;
      updateCharCount();
      updateSendButtonState();
      resizeComposerInput(inp);
    }
  };

  recognition.onerror = (event) => {
    isRecordingVoice = false;
    updateMicUI(false);
    const code = event?.error || "";
    if (code === "not-allowed" || code === "service-not-allowed") {
      showVoiceStatus(t("voiceMicDenied"));
    } else if (code === "no-speech") {
      showVoiceStatus(t("voiceNoSpeech"));
    } else {
      hideVoiceStatus();
    }
  };

  recognition.onend = () => {
    isRecordingVoice = false;
    updateMicUI(false);
  };
}

function toggleVoiceInput() {
  if (!recognition) {
    showVoiceStatus(t("voiceUnsupported"));
    return;
  }
  if (isRecordingVoice) {
    recognition.stop();
    hideVoiceStatus();
    return;
  }
  hideVoiceStatus();
  recognition.lang = currentLanguage === "hi" ? "hi-IN" : "en-IN";
  try {
    recognition.start();
  } catch (_) {
    isRecordingVoice = false;
    updateMicUI(false);
  }
}

function updateMicUI(recording) {
  const btn = document.getElementById("micBtn");
  const label = document.getElementById("micBtnLabel");
  if (btn) {
    btn.classList.toggle("is-recording", recording);
    btn.setAttribute("aria-pressed", String(recording));
  }
  if (label) {
    label.textContent = recording ? t("listeningBtn") : t("speak");
  }
}

function showVoiceStatus(message) {
  const el = document.getElementById("voiceStatus");
  if (!el) return;
  el.textContent = message;
  el.classList.remove("hidden");
}

function hideVoiceStatus() {
  const el = document.getElementById("voiceStatus");
  if (!el) return;
  el.textContent = "";
  el.classList.add("hidden");
}

// ── Query Submission & Cold-Start / Error Handling ───────────────────────────
function enterChatMode() {
  document.getElementById("app-shell")?.classList.add("has-messages");
  document.getElementById("welcome-state")?.classList.add("hidden");
  document.getElementById("chat-stream")?.classList.remove("hidden");
  closeTopicsMenu();
  const inp = document.getElementById("agroQueryInput");
  if (inp) {
    inp.rows = 2;
    inp.style.height = "";
  }
}

function startNewConsultation() {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  const stream = document.getElementById("chat-stream");
  if (stream) {
    stream.innerHTML = "";
    stream.classList.add("hidden");
  }
  document.getElementById("app-shell")?.classList.remove("has-messages");
  document.getElementById("welcome-state")?.classList.remove("hidden");
  const area = document.getElementById("stream-scroll-area");
  if (area) area.scrollTop = 0;

  const inp = document.getElementById("agroQueryInput");
  if (inp) {
    inp.rows = 3;
    inp.value = "";
    updateCharCount();
    inp.style.height = "";
    inp.focus();
  }
  updateSendButtonState();
}

function scrollStreamToBottom() {
  const area = document.getElementById("stream-scroll-area");
  if (area) {
    area.scrollTop = area.scrollHeight;
  }
}

function scrollCardTopIntoView(card) {
  const doScroll = () => {
    if (card && typeof card.scrollIntoView === "function") {
      card.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(doScroll);
  } else {
    doScroll();
  }
}

function submitDirectQuestion(questionText) {
  const query = String(questionText || "").trim();
  if (query.length < 3 || isWaiting) return;
  hideVoiceStatus();

  if (window.__REQUIRE_AUTH__ && typeof getAuthToken === "function") {
    if (typeof currentUser !== "undefined" && !currentUser) {
      if (typeof showLoginStep === "function") showLoginStep();
      return;
    }
  }

  enterChatMode();
  appendUserMessage(query);
  const inp = document.getElementById("agroQueryInput");
  if (inp) {
    inp.value = "";
    updateCharCount();
    inp.style.height = "";
  }
  updateSendButtonState();
  processAIQuery(query);
}

function submitUserQuery() {
  const inp = document.getElementById("agroQueryInput");
  const query = inp ? inp.value.trim() : "";
  if (query.length < 3) {
    showVoiceStatus(t("questionTooShort"));
    inp?.focus();
    return;
  }
  submitDirectQuestion(query);
}

function ensureStreamVisible() {
  enterChatMode();
}

function detectEffectiveLanguage(question, fallbackLang) {
  if (/[\u0900-\u097F]/.test(String(question || ""))) {
    return "hi";
  }
  return fallbackLang === "hi" ? "hi" : "en";
}

async function processAIQuery(query, replaceTarget = null) {
  if (isWaiting) return;
  isWaiting = true;
  setAskControlsDisabled(true);
  enterChatMode();

  const stream = document.getElementById("chat-stream");
  const loadingCard = document.createElement("div");
  loadingCard.className = "loading-card";
  loadingCard.innerHTML = `
    <div class="loading-row">
      <div style="display:flex;align-items:center;gap:10px;">
        <div class="loading-dots" aria-hidden="true">
          <span class="typing-dot"></span>
          <span class="typing-dot"></span>
          <span class="typing-dot"></span>
        </div>
        <p class="loading-status-text">${escapeHtml(t("loadingInitial"))}</p>
      </div>
      <button type="button" class="text-action-btn cancel-req-btn">${escapeHtml(t("cancelBtn"))}</button>
    </div>
  `;

  activeAbortController = new AbortController();
  const cancelBtn = loadingCard.querySelector(".cancel-req-btn");
  if (cancelBtn) {
    cancelBtn.addEventListener("click", () => {
      if (activeAbortController) {
        activeAbortController.abort();
      }
    });
  }

  if (replaceTarget && typeof replaceTarget.replaceWith === "function") {
    replaceTarget.replaceWith(loadingCard);
  } else {
    stream.appendChild(loadingCard);
  }
  scrollStreamToBottom();

  coldStartTimer = setTimeout(() => {
    const statusText = loadingCard.querySelector(".loading-status-text");
    if (statusText) {
      statusText.textContent = t("loadingColdStart");
    }
    setConnectionStatus("waking");
  }, COLD_START_DELAY_MS);

  try {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw new Error("OFFLINE");
    }

    const headers = { "Content-Type": "application/json" };
    if (typeof getAuthToken === "function") {
      const token = await getAuthToken();
      if (token) headers["Authorization"] = "Bearer " + token;
    }

    const requestLanguage = detectEffectiveLanguage(query, currentLanguage);
    const payload = { question: query, language: requestLanguage };
    const farmerLoc = typeof getFarmerLocation === "function" ? getFarmerLocation() : "";
    if (farmerLoc) {
      payload.location = farmerLoc.slice(0, 100);
    }

    const res = await fetch(CHAT_ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: activeAbortController.signal,
    });

    if (!res.ok) {
      const errInfo = { status: res.status, retryAfter: res.headers.get("Retry-After") };
      throw errInfo;
    }

    const data = await res.json();
    clearColdStartTimer();
    setConnectionStatus("connected");

    const sources = data.sources || [];
    appendParsedAIMessage(data.answer, sources, loadingCard);
    saveChatHistoryItem({
      id: "h_" + Date.now(),
      question: query,
      answer: data.answer,
      sources,
      language: data.language || requestLanguage,
      location: farmerLoc,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    clearColdStartTimer();
    if (err && (err.message === "OFFLINE" || err.name === "TypeError" || err instanceof TypeError)) {
      setConnectionStatus("offline");
    }
    appendErrorCard(err, query, loadingCard);
  } finally {
    clearColdStartTimer();
    activeAbortController = null;
    isWaiting = false;
    setAskControlsDisabled(false);
  }
}

function clearColdStartTimer() {
  if (coldStartTimer !== null) {
    clearTimeout(coldStartTimer);
    coldStartTimer = null;
  }
}

function setAskControlsDisabled(disabled) {
  const askBtn = document.getElementById("askBtn");
  if (!askBtn) return;
  if (disabled) {
    askBtn.disabled = true;
  } else {
    updateSendButtonState();
  }
}

// ── Quiet Muted Error Line ───────────────────────────────────────────────────
function appendErrorCard(err, originalQuery, replaceTarget = null) {
  const stream = document.getElementById("chat-stream");
  if (!stream) return;

  let message = t("errGeneric");
  let showSignIn = false;
  let showRetry = true;

  if (err && err.name === "AbortError") {
    message = t("errCancelled");
  } else if (err && (err.message === "OFFLINE" || err.name === "TypeError" || err instanceof TypeError)) {
    message = t("errOffline");
  } else if (err && err.status === 401) {
    message = t("err401");
    showSignIn = true;
  } else if (err && err.status === 429) {
    const sec = err.retryAfter ? parseInt(err.retryAfter, 10) : null;
    message = typeof t("err429") === "function" ? t("err429")(sec) : String(t("err429"));
  } else if (err && err.status === 413) {
    message = t("err413");
    showRetry = false;
  } else if (err && err.status === 503) {
    message = t("err503");
  }

  const card = document.createElement("div");
  card.className = "error-card";
  card.setAttribute("role", "alert");
  card.innerHTML = `
    <span>${escapeHtml(message)}</span>
    <span class="error-actions">
      ${showSignIn ? `<button type="button" class="text-action-btn err-signin-btn">${escapeHtml(t("signIn"))}</button>` : ""}
      ${showRetry ? `<button type="button" class="text-action-btn err-retry-btn">${escapeHtml(t("retryBtn"))}</button>` : ""}
    </span>
  `;

  card.querySelector(".err-signin-btn")?.addEventListener("click", () => {
    if (typeof showLoginStep === "function") showLoginStep();
  });
  card.querySelector(".err-retry-btn")?.addEventListener("click", () => {
    checkBackendHealth();
    processAIQuery(originalQuery, card);
  });

  if (replaceTarget && typeof replaceTarget.replaceWith === "function") {
    replaceTarget.replaceWith(card);
  } else {
    stream.appendChild(card);
  }
  scrollCardTopIntoView(card);
}

// ── DOM Message Builders ─────────────────────────────────────────────────────
function appendUserMessage(text) {
  const stream = document.getElementById("chat-stream");
  if (!stream) return;
  const bubble = document.createElement("div");
  bubble.className = "user-bubble";
  bubble.textContent = text;
  stream.appendChild(bubble);
}

function appendParsedAIMessage(markdownText, sources, replaceTarget = null) {
  const stream = document.getElementById("chat-stream");
  if (!stream) return;

  const card = document.createElement("article");
  card.className = "answer-card";

  const uniqueSources = dedupeSources(sources);
  const hasSources = uniqueSources.length > 0;
  const formattedHtml = parseMarkdownAgronomy(markdownText, uniqueSources);
  const sourcesHtml = buildSourcesHtml(uniqueSources);
  const sourcesBtnHtml = hasSources
    ? `<button type="button" class="action-icon-btn sources-toggle-btn" aria-expanded="false">
        <span aria-hidden="true">📄</span>
        <span>${escapeHtml(t("secSources"))} (${uniqueSources.length})</span>
      </button>`
    : "";

  card.innerHTML = `
    <div class="answer-body">
      ${formattedHtml}
    </div>
    <div class="answer-actions">
      <button type="button" class="action-icon-btn speak-btn">
        <span aria-hidden="true">🔊</span>
        <span class="speak-btn-label">${escapeHtml(t("listenBtn"))}</span>
      </button>
      <button type="button" class="action-icon-btn copy-btn">
        <span aria-hidden="true">⧉</span>
        <span class="copy-btn-label">${escapeHtml(t("copyBtn"))}</span>
      </button>
      ${sourcesBtnHtml}
    </div>
    ${sourcesHtml}
  `;

  const speakBtn = card.querySelector(".speak-btn");
  if (speakBtn) {
    speakBtn.addEventListener("click", () => speakText(cleanRawForSpeech(markdownText), speakBtn));
  }
  const copyBtn = card.querySelector(".copy-btn");
  if (copyBtn) {
    copyBtn.addEventListener("click", () => copyResponseText(copyBtn));
  }
  const sourcesToggleBtn = card.querySelector(".sources-toggle-btn");
  const sourcesBox = card.querySelector(".sources-box");
  if (sourcesToggleBtn && sourcesBox) {
    sourcesToggleBtn.addEventListener("click", () => {
      const isHidden = sourcesBox.classList.contains("hidden");
      sourcesBox.classList.toggle("hidden", !isHidden);
      sourcesToggleBtn.setAttribute("aria-expanded", String(isHidden));
    });
  }

  if (replaceTarget && typeof replaceTarget.replaceWith === "function") {
    replaceTarget.replaceWith(card);
  } else {
    stream.appendChild(card);
  }
  scrollCardTopIntoView(card);
}

function dedupeSources(sources) {
  if (!Array.isArray(sources) || sources.length === 0) return [];
  const byKey = new Map();
  for (const s of sources) {
    const rawName = typeof s === "string" ? s : s && s.source ? s.source : "";
    if (!rawName) continue;
    const key = formatSourceName(rawName).toLowerCase();
    const score = s && typeof s === "object" && typeof s.score === "number" ? s.score : null;
    const existing = byKey.get(key);
    const existingScore =
      existing && typeof existing === "object" && typeof existing.score === "number"
        ? existing.score
        : null;
    if (!existing || (score !== null && (existingScore === null || score > existingScore))) {
      byKey.set(key, typeof s === "string" ? rawName : { ...s, source: rawName });
    }
  }
  return Array.from(byKey.values());
}

function buildSourcesHtml(sources) {
  const uniqueSources = dedupeSources(sources);
  if (uniqueSources.length === 0) return "";
  const chips = uniqueSources
    .map((s) => {
      const rawName = typeof s === "string" ? s : s.source || "Unknown";
      const readable = formatSourceName(rawName);
      const scoreNum =
        s && typeof s === "object" && typeof s.score === "number" ? s.score.toFixed(2) : null;
      const scorePart = scoreNum !== null ? ` (${escapeHtml(t("scoreLabel"))}: ${escapeHtml(scoreNum)})` : "";
      return `<span class="source-chip">${escapeHtml(readable)}${scorePart}</span>`;
    })
    .join("");

  return `
    <div class="sources-box hidden">
      <div class="source-list">${chips}</div>
    </div>
  `;
}

function formatSourceName(rawPath) {
  if (!rawPath) return "Knowledge Base";
  const cleaned = String(rawPath).replace(/\.(md|txt|pdf)$/i, "");
  return cleaned
    .split(/[\\/]/)
    .map((segment) =>
      segment
        .replace(/_/g, " ")
        .replace(/\b\w/g, (ch) => ch.toUpperCase())
    )
    .join(" · ");
}

function hasChemicalAdvice(text) {
  if (!text) return false;
  return /\b(pesticide|insecticide|fungicide|herbicide|spray|chemical|urea|dap|npk|potash|dosage|dose|ml\/l|kg\/acre)\b|कीटनाशक|दवा|फफूंदनाशक|यूरिया|खाद|छिड़काव/i.test(
    text
  );
}

function formatInlineSafeMarkdown(escapedText) {
  return escapedText
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
}

function parsePipeTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isPipeTableSeparator(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line || "");
}

function matchSectionHeading(line) {
  const trimmed = (line || "").trim();
  const defs = [
    { kind: "answer", re: /^(?:###\s+|\*\*)\s*(?:Direct Answer|Immediate Action|Answer|सीधा जवाब)\s*\*{0,2}:?\*{0,2}\s*(.*)$/i, reColon: /^(?:Direct Answer|Immediate Action|Answer|सीधा जवाब)\s*:\s*(.*)$/i, label: () => t("secAnswer") },
    { kind: "action", re: /^(?:###\s+|\*\*)\s*(?:Recommended Action|What To Do|Protocol Steps|Action Protocol|Steps|क्या करें)\s*\*{0,2}:?\*{0,2}\s*(.*)$/i, reColon: /^(?:Recommended Action|What To Do|Protocol Steps|Action Protocol|Steps|क्या करें)\s*:\s*(.*)$/i, label: () => t("secWhatToDo") },
    { kind: "why", re: /^(?:###\s+|\*\*)\s*(?:Why This Matters|Agro Reasoning|Reasoning|Scientific Context)\s*\*{0,2}:?\*{0,2}\s*(.*)$/i, reColon: /^(?:Why This Matters|Agro Reasoning|Reasoning|Scientific Context)\s*:\s*(.*)$/i, label: () => "Why This Matters" },
    { kind: "dose_table", re: /^(?:###\s+|\*\*)\s*(?:Dose Table)\s*\*{0,2}:?\*{0,2}\s*(.*)$/i, reColon: /^Dose Table\s*:\s*(.*)$/i, label: () => "Dose Table" },
    { kind: "calc", re: /^(?:###\s+|\*\*)\s*(Calculation(?:\s*(?:&amp;|&)\s*Schedule)?|Schedule)\s*\*{0,2}:?\*{0,2}\s*(.*)$/i, reColon: /^(Calculation(?:\s*(?:&amp;|&)\s*Schedule)?|Schedule)\s*:\s*(.*)$/i, label: (m) => m[1].replace(/&amp;/g, "&") },
    { kind: "followup", re: /^(?:###\s+|\*\*)\s*(?:Follow-up Questions)\s*\*{0,2}:?\*{0,2}\s*(.*)$/i, reColon: /^Follow-up Questions\s*:\s*(.*)$/i, label: () => "Follow-up Questions" },
    { kind: "cause", re: /^(?:###\s+|\*\*)\s*(?:Cause)\s*\*{0,2}:?\*{0,2}\s*(.*)$/i, reColon: /^Cause\s*:\s*(.*)$/i, label: () => "Cause" },
    { kind: "confirm", re: /^(?:###\s+|\*\*)\s*(?:How to Confirm)\s*\*{0,2}:?\*{0,2}\s*(.*)$/i, reColon: /^How to Confirm\s*:\s*(.*)$/i, label: () => "How to Confirm" },
    { kind: "steps", re: /^(?:###\s+|\*\*)\s*(?:Recommended Steps)\s*\*{0,2}:?\*{0,2}\s*(.*)$/i, reColon: /^Recommended Steps\s*:\s*(.*)$/i, label: () => "Recommended Steps" },
    { kind: "prevention", re: /^(?:###\s+|\*\*)\s*(?:Prevention)\s*\*{0,2}:?\*{0,2}\s*(.*)$/i, reColon: /^Prevention\s*:\s*(.*)$/i, label: () => "Prevention" },
    { kind: "caution", re: /^(?:###\s+|\*\*)\s*(?:Important Caution|Caution|Precaution|Safety\s+(?:&amp;|&)\s+Compliance|सावधानी)\s*\*{0,2}:?\*{0,2}\s*(.*)$/i, reColon: /^(?:Important Caution|Caution|Precaution|Safety\s+(?:&amp;|&)\s+Compliance|सावधानी)\s*:\s*(.*)$/i, label: () => t("secCaution") },
    { kind: "sources", re: /^(?:###\s+|\*\*)\s*(?:Sources Used|Sources|स्रोत)\s*\*{0,2}:?\*{0,2}\s*(.*)$/i, reColon: /^(?:Sources Used|Sources|स्रोत)\s*:\s*(.*)$/i, label: () => t("secSources") },
  ];

  for (const def of defs) {
    const m = trimmed.match(def.re) || trimmed.match(def.reColon);
    if (m) {
      const rest = m.length > 2 ? m[2] : m[1];
      return { kind: def.kind, label: def.label(m), rest: (rest || "").trim() };
    }
  }
  return null;
}

// ── XSS-Safe Markdown, Table & Section Parser ────────────────────────────────
function parseMarkdownAgronomy(md) {
  if (!md) return "";

  // Escape HTML first to prevent XSS before inserting any formatting markup
  const escaped = escapeHtml(md).replace(/\r\n/g, "\n");
  const stripModelCaution = hasChemicalAdvice(md);
  const lines = escaped.split("\n");
  const blocks = [];
  let skipSection = false;
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    const heading = matchSectionHeading(trimmed);
    if (heading) {
      if (heading.kind === "sources" || (heading.kind === "caution" && stripModelCaution)) {
        skipSection = true;
        i += 1;
        continue;
      }
      skipSection = false;
      const extraClass = heading.kind === "caution" ? ' caution-heading" style="color:#fbbf24;' : "";
      blocks.push(`<div class="section-heading${extraClass}">${escapeHtml(heading.label)}</div>`);
      if (heading.rest) {
        blocks.push(`<div class="section-body">${formatInlineSafeMarkdown(heading.rest)}</div>`);
      }
      i += 1;
      continue;
    }

    if (skipSection) {
      i += 1;
      continue;
    }

    // Markdown pipe table: header row + separator row (| --- | --- |)
    if (trimmed.includes("|") && i + 1 < lines.length && isPipeTableSeparator(lines[i + 1])) {
      const headers = parsePipeTableRow(trimmed);
      const rows = [];
      let j = i + 2;
      while (j < lines.length) {
        const rowLine = lines[j].trim();
        if (!rowLine || !rowLine.includes("|") || matchSectionHeading(rowLine)) break;
        rows.push(parsePipeTableRow(rowLine));
        j += 1;
      }
      const theadHtml = headers.map((h) => `<th>${formatInlineSafeMarkdown(h)}</th>`).join("");
      const tbodyHtml = rows
        .map((cells) => {
          const tds = headers
            .map((_, idx) => `<td>${formatInlineSafeMarkdown(cells[idx] || "")}</td>`)
            .join("");
          return `<tr>${tds}</tr>`;
        })
        .join("");
      blocks.push(
        `<div class="table-wrap"><table class="md-table"><thead><tr>${theadHtml}</tr></thead><tbody>${tbodyHtml}</tbody></table></div>`
      );
      i = j;
      continue;
    }

    if (/^\s*---+\s*$/.test(trimmed)) {
      // Avoid trailing divider right before stripped Caution/Sources sections
      const restHasContent = lines
        .slice(i + 1)
        .some((l) => {
          const tLine = l.trim();
          if (!tLine) return false;
          const nextH = matchSectionHeading(tLine);
          if (nextH && (nextH.kind === "sources" || (nextH.kind === "caution" && stripModelCaution))) {
            return false;
          }
          return true;
        });
      if (restHasContent) {
        blocks.push('<hr class="section-rule" />');
      }
      i += 1;
      continue;
    }

    if (!trimmed) {
      blocks.push('<div style="height:8px"></div>');
      i += 1;
      continue;
    }

    const bulletMatch = trimmed.match(/^(?:-|•)\s+(.*)$/);
    if (bulletMatch) {
      blocks.push(`<div class="section-body">• ${formatInlineSafeMarkdown(bulletMatch[1])}</div>`);
      i += 1;
      continue;
    }

    const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (numMatch) {
      blocks.push(
        `<div class="section-body"><strong>${numMatch[1]}.</strong> ${formatInlineSafeMarkdown(numMatch[2])}</div>`
      );
      i += 1;
      continue;
    }

    blocks.push(`<div class="section-body">${formatInlineSafeMarkdown(trimmed)}</div>`);
    i += 1;
  }

  let kvkBox = "";
  if (stripModelCaution) {
    kvkBox = `
      <div class="caution-box">
        <div class="section-heading">${escapeHtml(t("secCaution"))}</div>
        <div class="section-body">${escapeHtml(t("kvkCautionNote"))}</div>
      </div>
    `;
  }

  return `<div class="section-body">${blocks.join("")}</div>${kvkBox}`;
}

// ── Real Chat History in localStorage (Sidebar Accordion) ────────────────────
function loadChatHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function saveChatHistoryList(items) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS)));
  } catch (_) {}
  renderHistoryBadge();
  const drawer = document.getElementById("history-modal");
  if (drawer && !drawer.classList.contains("hidden")) {
    renderHistoryModal();
  }
}

function saveChatHistoryItem(entry) {
  const items = loadChatHistory();
  items.unshift(entry);
  saveChatHistoryList(items);
}

function deleteChatHistoryItem(id) {
  const items = loadChatHistory().filter((item) => item.id !== id);
  saveChatHistoryList(items);
  renderHistoryModal();
}

function clearAllChatHistory() {
  saveChatHistoryList([]);
  renderHistoryModal();
}

function renderHistoryBadge() {
  const badge = document.getElementById("history-count");
  if (!badge) return;
  const count = loadChatHistory().length;
  badge.textContent = count > 0 ? `(${count})` : "";
}

function toggleHistoryDrawer() {
  const drawer = document.getElementById("history-modal");
  const btn = document.getElementById("btn-open-history");
  if (!drawer) return;
  const opening = drawer.classList.contains("hidden");
  if (opening) {
    renderHistoryModal();
    drawer.classList.remove("hidden");
  } else {
    drawer.classList.add("hidden");
  }
  if (btn) btn.setAttribute("aria-expanded", String(opening));
}

function openHistoryModal() {
  renderHistoryModal();
  document.getElementById("history-modal")?.classList.remove("hidden");
  document.getElementById("btn-open-history")?.setAttribute("aria-expanded", "true");
}

function closeHistoryModal() {
  document.getElementById("history-modal")?.classList.add("hidden");
  document.getElementById("btn-open-history")?.setAttribute("aria-expanded", "false");
}

function renderHistoryModal() {
  const listEl = document.getElementById("history-list");
  const actionsBar = document.getElementById("history-actions-bar");
  if (!listEl) return;

  const items = loadChatHistory();
  listEl.innerHTML = "";

  if (items.length === 0) {
    actionsBar?.classList.add("hidden");
    const emptyMsg = document.createElement("p");
    emptyMsg.className = "history-empty-note";
    emptyMsg.textContent = t("historyEmpty");
    listEl.appendChild(emptyMsg);
    return;
  }

  actionsBar?.classList.remove("hidden");

  items.forEach((item) => {
    const card = document.createElement("div");
    card.className = "history-card";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "history-open-btn";
    openBtn.textContent = item.question || "";
    const dateLabel = formatHistoryDate(item.timestamp);
    if (dateLabel) openBtn.title = `${item.question || ""} (${dateLabel})`;
    openBtn.addEventListener("click", () => {
      closeMobileDrawer();
      ensureStreamVisible();
      const stream = document.getElementById("chat-stream");
      if (stream) stream.innerHTML = "";
      appendUserMessage(item.question || "");
      appendParsedAIMessage(item.answer || "", item.sources || []);
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "history-del-btn";
    delBtn.setAttribute("aria-label", `${t("deleteItem")}: ${item.question || ""}`);
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", () => deleteChatHistoryItem(item.id));

    card.appendChild(openBtn);
    card.appendChild(delBtn);
    listEl.appendChild(card);
  });
}

function formatHistoryDate(isoStr) {
  if (!isoStr) return "";
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString(currentLanguage === "hi" ? "hi-IN" : "en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch (_) {
    return "";
  }
}

// ── Speech Synthesis & Helpers ───────────────────────────────────────────────
function speakText(text, btnElement) {
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
    showVoiceStatus(t("speechOutUnsupported"));
    return;
  }

  if (activeSpeakButton && activeSpeakButton === btnElement && window.speechSynthesis.speaking) {
    window.speechSynthesis.cancel();
    resetSpeakButton(activeSpeakButton);
    activeSpeakButton = null;
    return;
  }

  window.speechSynthesis.cancel();
  if (activeSpeakButton) resetSpeakButton(activeSpeakButton);

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 0.95;
  const containsDevanagari = /[\u0900-\u097F]/.test(text);
  utterance.lang = currentLanguage === "hi" || containsDevanagari ? "hi-IN" : "en-IN";

  if (btnElement) {
    activeSpeakButton = btnElement;
    const lbl = btnElement.querySelector(".speak-btn-label");
    if (lbl) lbl.textContent = t("stopBtn");
    btnElement.setAttribute("aria-pressed", "true");
  }

  utterance.onend = () => {
    if (btnElement) resetSpeakButton(btnElement);
    if (activeSpeakButton === btnElement) activeSpeakButton = null;
  };
  utterance.onerror = () => {
    if (btnElement) resetSpeakButton(btnElement);
    if (activeSpeakButton === btnElement) activeSpeakButton = null;
  };

  window.speechSynthesis.speak(utterance);
}

function resetSpeakButton(btn) {
  const lbl = btn.querySelector(".speak-btn-label");
  if (lbl) lbl.textContent = t("listenBtn");
  btn.setAttribute("aria-pressed", "false");
}

function cleanRawForSpeech(md) {
  if (!md) return "";
  return String(md).replace(/###/g, "").replace(/\*\*/g, "").replace(/[-*#]/g, "").slice(0, 600);
}

function copyResponseText(btn) {
  const card = btn.closest(".answer-card");
  if (!card || !navigator.clipboard) return;
  const body = card.querySelector(".answer-body");
  const text = body ? body.innerText || body.textContent || "" : card.innerText || "";
  navigator.clipboard.writeText(text).then(() => {
    const lbl = btn.querySelector(".copy-btn-label");
    if (lbl) {
      lbl.textContent = t("copiedBtn");
      setTimeout(() => {
        lbl.textContent = t("copyBtn");
      }, 2000);
    }
  }).catch(() => {});
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
