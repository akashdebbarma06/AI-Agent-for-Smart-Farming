/**
 * KrishiMitra AI — Farmer-First Frontend Controller
 *
 * Responsibilities:
 *  - Bilingual UI (English / हिंदी) synced with backend en/hi support
 *  - Question box + 4 quick topic fillers (Crop Disease, Fertiliser, Weather, Mandi Price)
 *  - Real chat history in localStorage (save, reload, delete individual or all)
 *  - Profile/guest district sent as `location` on POST /api/v1/chat
 *  - 8-second Render cold-start notice with Cancel / Retry
 *  - Plain-language 401, 429, 413, 503, and offline error handling
 *  - Web Speech API voice input & speechSynthesis output
 *  - XSS-safe markdown parsing with plain sections + readable sources + KVK caution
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
    setDistrict: "Set District",
    history: "History",
    signIn: "Sign In",
    signOut: "Sign Out",
    completeProfileBtn: "Profile",
    authBannerText: "Sign in with Google or email to ask questions and save your farm location.",
    askHeading: "Ask your farming question",
    welcomeSub: "Get practical help on crop diseases, fertilisers, soil care, and local India weather.",
    placeholder: "Type your farming question here...",
    speak: "Speak",
    listeningBtn: "Listening...",
    listeningStatus: "Listening — speak clearly now. Tap Speak again to stop.",
    voiceUnsupported: "Voice typing is not supported in this browser. Please type your question.",
    voiceMicDenied: "Microphone access was blocked. Allow mic permission in browser settings or type your question.",
    voiceNoSpeech: "No voice heard. Please tap Speak and try again.",
    speechOutUnsupported: "Audio playback is not supported on this device.",
    keyboardHint: "Press Enter to send · Shift+Enter for new line",
    askButton: "Ask KrishiMitra",
    topicDisease: "Crop Disease",
    topicFertiliser: "Fertiliser",
    topicWeather: "Weather",
    topicMandi: "Mandi Price",
    conversationHeading: "Answer",
    newQuestion: "New Question",
    footerNote: "IBM Granite (granite-4-h-small) via watsonx.ai · Verify chemical or fertiliser dosages with your local KVK.",
    historyTitle: "Saved Questions",
    historyEmpty: "No saved questions yet. Your questions and answers will appear here.",
    clearHistory: "Delete All History",
    deleteItem: "Delete",
    close: "Close",
    locationModalTitle: "Set Your District",
    locationModalDesc: "Your district is sent with weather questions to fetch real local forecasts for India.",
    stateLabel: "State",
    districtLabel: "District",
    customLocationLabel: "Or type your town / district name",
    customLocationPlaceholder: "e.g. Chittoor, Andhra Pradesh",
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
    loadingInitial: "Getting your answer...",
    loadingColdStart: "Server is waking up, this can take up to a minute",
    cancelBtn: "Cancel",
    retryBtn: "Retry",
    listenBtn: "Listen",
    stopBtn: "Stop",
    copyBtn: "Copy",
    copiedBtn: "Copied",
    secAnswer: "Answer",
    secWhatToDo: "What to do",
    secCaution: "Caution",
    secSources: "Sources",
    kvkCautionNote: "Verify chemical and fertiliser dosages with your local Krishi Vigyan Kendra (KVK) or agriculture officer before field application.",
    scoreLabel: "Match",
    questionTooShort: "Please type at least 3 characters before sending.",
    err401: "Sign in required or your session expired. Please sign in and try again.",
    err429: (sec) =>
      sec
        ? `You have asked too many questions right now. Please wait ${sec} seconds and try again.`
        : "You have asked too many questions right now. Please wait a few minutes and try again.",
    err413: "Your question is too long. Please shorten it and try again.",
    err503: "Sign-in service is not ready on the server right now. Please try again shortly.",
    errOffline: "You appear to be offline or the server cannot be reached. Check your internet connection and tap Retry.",
    errCancelled: "Request cancelled. You can edit your question or tap Retry.",
    errGeneric: "Could not get an answer right now. Please tap Retry in a moment.",
    backendConnected: "IBM Granite (granite-4-h-small) via watsonx.ai",
    backendOffline: "Server unreachable right now (check connection)",
  },
  hi: {
    setDistrict: "जिला चुनें",
    history: "इतिहास",
    signIn: "साइन इन",
    signOut: "साइन आउट",
    completeProfileBtn: "प्रोफ़ाइल",
    authBannerText: "सवाल पूछने और अपना जिला सहेजने के लिए Google या ईमेल से साइन इन करें।",
    askHeading: "अपना खेती से जुड़ा सवाल पूछें",
    welcomeSub: "फसल रोग, खाद, मिट्टी और अपने जिले के मौसम की सही जानकारी पाएँ।",
    placeholder: "यहाँ अपना खेती का सवाल लिखें...",
    speak: "बोलें",
    listeningBtn: "सुन रहे हैं...",
    listeningStatus: "सुन रहे हैं — अब साफ़ बोलें। रोकने के लिए फिर दबाएँ।",
    voiceUnsupported: "इस ब्राउज़र में बोलकर लिखने की सुविधा उपलब्ध नहीं है। कृपया टाइप करें।",
    voiceMicDenied: "माइक्रोफ़ोन की अनुमति नहीं मिली। ब्राउज़र सेटिंग से अनुमति दें या सवाल टाइप करें।",
    voiceNoSpeech: "आवाज़ सुनाई नहीं दी। कृपया फिर से बोलें दबाकर प्रयास करें।",
    speechOutUnsupported: "इस डिवाइस पर बोलकर सुनने की सुविधा उपलब्ध नहीं है।",
    keyboardHint: "भेजने के लिए Enter दबाएँ · नई लाइन के लिए Shift+Enter",
    askButton: "सवाल पूछें",
    topicDisease: "फसल रोग",
    topicFertiliser: "खाद",
    topicWeather: "मौसम",
    topicMandi: "मंडी भाव",
    conversationHeading: "जवाब",
    newQuestion: "नया सवाल",
    footerNote: "IBM Granite (granite-4-h-small) via watsonx.ai · दवा या खाद की मात्रा नजदीकी KVK से जांचें।",
    historyTitle: "सहेजे गए सवाल",
    historyEmpty: "अभी कोई पुराना सवाल नहीं है। आपके सवाल और जवाब यहाँ दिखेंगे।",
    clearHistory: "पूरा इतिहास हटाएँ",
    deleteItem: "हटाएँ",
    close: "बंद करें",
    locationModalTitle: "अपना जिला चुनें",
    locationModalDesc: "मौसम का सही पूर्वानुमान पाने के लिए आपका जिला मौसम सवालों के साथ भेजा जाता है।",
    stateLabel: "राज्य",
    districtLabel: "जिला",
    customLocationLabel: "या अपने शहर / जिले का नाम लिखें",
    customLocationPlaceholder: "जैसे: चित्तूर, आंध्र प्रदेश",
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
    completeProfileDesc: "अपने खेत के मौसम की जानकारी पाने के लिए जिला चुनें।",
    fullNameLabel: "पूरा नाम *",
    ageLabel: "उम्र *",
    preferredLanguageLabel: "पसंदीदा भाषा",
    termsLabel: "मैं समझता हूँ कि किसी भी रासायनिक दवा या खाद का उपयोग करने से पहले नजदीकी KVK या कृषि अधिकारी से सलाह लेना आवश्यक है।",
    saveProfile: "सहेजें और आगे बढ़ें",
    modelBadge: "IBM Granite (granite-4-h-small) via watsonx.ai",
    loadingInitial: "आपका जवाब तैयार हो रहा है...",
    loadingColdStart: "सर्वर चालू हो रहा है, इसमें एक मिनट तक लग सकता है",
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
    err401: "कृपया पहले साइन इन करें या आपका सत्र समाप्त हो गया है। साइन इन करके फिर प्रयास करें।",
    err429: (sec) =>
      sec
        ? `अभी बहुत अधिक सवाल पूछे गए हैं। कृपया ${sec} सेकंड रुककर फिर प्रयास करें।`
        : "अभी बहुत अधिक सवाल पूछे गए हैं। कृपया कुछ मिनट बाद फिर प्रयास करें।",
    err413: "आपका सवाल बहुत लंबा है। कृपया इसे थोड़ा छोटा करके भेजें।",
    err503: "सर्वर पर साइन-इन सेवा अभी तैयार नहीं है। कृपया थोड़ी देर बाद प्रयास करें।",
    errOffline: "इंटरनेट बंद है या सर्वर से संपर्क नहीं हो पा रहा है। नेटवर्क जांचें और फिर कोशिश करें दबाएँ।",
    errCancelled: "अनुरोध रद्द कर दिया गया। आप सवाल बदल सकते हैं या फिर कोशिश करें दबा सकते हैं।",
    errGeneric: "अभी जवाब नहीं मिल सका। कृपया थोड़ी देर में फिर कोशिश करें दबाएँ।",
    backendConnected: "IBM Granite (granite-4-h-small) via watsonx.ai",
    backendOffline: "सर्वर से संपर्क नहीं हो पा रहा है (कनेक्शन जांचें)",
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
  renderHistoryBadge();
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
      input.style.height = "auto";
      const maxH = document.getElementById("app-shell")?.classList.contains("has-messages") ? 110 : 150;
      input.style.height = Math.min(input.scrollHeight, maxH) + "px";
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        submitUserQuery();
      }
    });
    input.addEventListener("focus", () => {
      setTimeout(() => {
        document.getElementById("askBtn")?.scrollIntoView({ block: "nearest" });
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
      if (area) area.scrollTop = area.scrollHeight;
    };
    window.visualViewport.addEventListener("resize", syncViewportHeight);
  }

  document.getElementById("askBtn")?.addEventListener("click", submitUserQuery);
  document.getElementById("micBtn")?.addEventListener("click", toggleVoiceInput);
  document.getElementById("newConsultationBtn")?.addEventListener("click", startNewConsultation);

  document.querySelectorAll(".topic-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      fillQuickTopic(btn.getAttribute("data-topic") || "disease");
    });
  });

  // History modal
  document.getElementById("btn-open-history")?.addEventListener("click", openHistoryModal);
  document.getElementById("btn-close-history")?.addEventListener("click", closeHistoryModal);
  document.getElementById("btn-clear-history")?.addEventListener("click", clearAllChatHistory);

  // District / location modal
  document.getElementById("btn-open-location")?.addEventListener("click", openLocationModal);
  document.getElementById("btn-close-location")?.addEventListener("click", closeLocationModal);
  document.getElementById("loc-state")?.addEventListener("change", () => {
    if (typeof populateDistrictSelect === "function") {
      populateDistrictSelect("loc-state", "loc-district");
    }
  });
  document.getElementById("btn-save-location")?.addEventListener("click", saveLocationFromModal);
  document.getElementById("btn-clear-location")?.addEventListener("click", clearLocationFromModal);
}

// ── Language Switching (Translates All Main UI Labels) ───────────────────────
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
  if (typeof updateAuthUI === "function") updateAuthUI();
}

function updateCharCount() {
  const inp = document.getElementById("agroQueryInput");
  const counter = document.getElementById("charCount");
  if (inp && counter) {
    counter.textContent = `${inp.value.length} / 500`;
  }
}

// ── Quick Topic Buttons ──────────────────────────────────────────────────────
function fillQuickTopic(topic) {
  const loc = typeof getFarmerLocation === "function" ? getFarmerLocation() : "";
  const templates = {
    en: {
      disease: "My wheat crop leaves are turning yellow with spots. What disease could this be and what should I do?",
      fertilizer: "What is the right split dose of Urea, DAP, and Potash for paddy per acre?",
      weather: loc
        ? `What is the weather forecast for ${loc} and is it safe to spray today?`
        : "What is the weather forecast and rain outlook for my district today?",
      mandi: "How can I check today's mandi prices for tomato and wheat?",
    },
    hi: {
      disease: "मेरी फसल की पत्तियाँ पीली पड़ रही हैं और धब्बे दिख रहे हैं। यह कौन सा रोग है और मुझे क्या करना चाहिए?",
      fertilizer: "धान की फसल के लिए प्रति एकड़ यूरिया, डीएपी और पोटाश की सही मात्रा क्या है?",
      weather: loc
        ? `${loc} में आज का मौसम कैसा रहेगा और क्या आज छिड़काव करना सुरक्षित है?`
        : "मेरे जिले में आज मौसम और बारिश की संभावना कैसी है?",
      mandi: "टमाटर और गेहूँ का आज का मंडी भाव कैसे पता करें?",
    },
  };

  const text = (templates[currentLanguage] || templates.en)[topic] || "";
  const inp = document.getElementById("agroQueryInput");
  if (inp) {
    inp.value = text;
    updateCharCount();
    inp.style.height = "auto";
    inp.style.height = Math.min(inp.scrollHeight, 220) + "px";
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
}

function openLocationModal() {
  const modal = document.getElementById("location-modal");
  const customInput = document.getElementById("loc-custom");
  if (customInput && typeof getFarmerLocation === "function") {
    customInput.value = getFarmerLocation();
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

// ── Backend Health Check ─────────────────────────────────────────────────────
async function checkBackendHealth() {
  const dot = document.getElementById("backend-status-dot");
  const text = document.getElementById("backend-status-text");
  try {
    const res = await fetch(HEALTH_ENDPOINT);
    if (res.ok) {
      if (dot) dot.classList.remove("is-offline");
      if (text) text.textContent = t("backendConnected");
      return;
    }
  } catch (_) {}
  if (dot) dot.classList.add("is-offline");
  if (text) text.textContent = t("backendOffline");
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
      inp.style.height = "auto";
      inp.style.height = Math.min(inp.scrollHeight, 220) + "px";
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
  const inp = document.getElementById("agroQueryInput");
  if (inp) {
    inp.rows = 2;
    inp.style.height = "auto";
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

function submitUserQuery() {
  const inp = document.getElementById("agroQueryInput");
  const query = inp ? inp.value.trim() : "";
  if (query.length < 3) {
    showVoiceStatus(t("questionTooShort"));
    inp?.focus();
    return;
  }
  hideVoiceStatus();

  if (window.__REQUIRE_AUTH__ && typeof getAuthToken === "function") {
    if (typeof currentUser !== "undefined" && !currentUser) {
      if (typeof showLoginStep === "function") showLoginStep();
      return;
    }
  }

  enterChatMode();
  appendUserMessage(query);
  if (inp) {
    inp.value = "";
    updateCharCount();
    inp.style.height = "";
  }
  processAIQuery(query);
}

function ensureStreamVisible() {
  enterChatMode();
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
      <div>
        <div class="loading-dots" aria-hidden="true">
          <span class="typing-dot"></span>
          <span class="typing-dot"></span>
          <span class="typing-dot"></span>
        </div>
        <p class="loading-status-text" style="margin:8px 0 0;font-weight:600;">${escapeHtml(t("loadingInitial"))}</p>
      </div>
      <button type="button" class="btn cancel-req-btn">${escapeHtml(t("cancelBtn"))}</button>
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

    const payload = { question: query, language: currentLanguage };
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

    const sources = data.sources || [];
    appendParsedAIMessage(data.answer, sources, loadingCard);
    saveChatHistoryItem({
      id: "h_" + Date.now(),
      question: query,
      answer: data.answer,
      sources,
      language: currentLanguage,
      location: farmerLoc,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    clearColdStartTimer();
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
  if (askBtn) askBtn.disabled = disabled;
}

// ── Error Card Renderer ──────────────────────────────────────────────────────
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
    <div>${escapeHtml(message)}</div>
    <div class="error-actions">
      ${showSignIn ? `<button type="button" class="btn btn-primary err-signin-btn">${escapeHtml(t("signIn"))}</button>` : ""}
      ${showRetry ? `<button type="button" class="btn err-retry-btn">${escapeHtml(t("retryBtn"))}</button>` : ""}
    </div>
  `;

  card.querySelector(".err-signin-btn")?.addEventListener("click", () => {
    if (typeof showLoginStep === "function") showLoginStep();
  });
  card.querySelector(".err-retry-btn")?.addEventListener("click", () => {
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

  const formattedHtml = parseMarkdownAgronomy(markdownText, sources);
  const sourcesHtml = buildSourcesHtml(sources);

  card.innerHTML = `
    <div class="answer-card-header">
      <span class="model-badge">${escapeHtml(t("modelBadge"))}</span>
      <div class="answer-actions">
        <button type="button" class="btn speak-btn">
          <svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </svg>
          <span class="speak-btn-label">${escapeHtml(t("listenBtn"))}</span>
        </button>
        <button type="button" class="btn copy-btn">
          <svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
          </svg>
          <span class="copy-btn-label">${escapeHtml(t("copyBtn"))}</span>
        </button>
      </div>
    </div>

    <div class="answer-body">
      ${formattedHtml}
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

  if (replaceTarget && typeof replaceTarget.replaceWith === "function") {
    replaceTarget.replaceWith(card);
  } else {
    stream.appendChild(card);
  }
  scrollCardTopIntoView(card);
}

function buildSourcesHtml(sources) {
  if (!sources || sources.length === 0) return "";
  const chips = sources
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
    <div class="sources-box">
      <div class="section-heading">
        <svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
        </svg>
        <span>${escapeHtml(t("secSources"))}</span>
      </div>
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

// ── XSS-Safe Markdown & Plain-Section Parser ─────────────────────────────────
function parseMarkdownAgronomy(md) {
  if (!md) return "";

  // Escape HTML first to prevent XSS before inserting trusted section markup
  let out = escapeHtml(md);

  const iconCheck =
    '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
  const iconSteps =
    '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>';
  const iconWarn =
    '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
  const iconBook =
    '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>';

  // Match both ### headings and **Section:** headers emitted by prompt_builder.py
  out = out.replace(
    /(?:###\s*|\*\*)(Direct Answer|Immediate Action|Answer|सीधा जवाब):?\*{0,2}/gi,
    `<div class="section-heading">${iconCheck}<span>${escapeHtml(t("secAnswer"))}</span></div>`
  );

  out = out.replace(
    /(?:###\s*|\*\*)(Recommended Action|What To Do|Protocol Steps|Action Protocol|Steps|क्या करें):?\*{0,2}/gi,
    `<div class="section-heading">${iconSteps}<span>${escapeHtml(t("secWhatToDo"))}</span></div>`
  );

  out = out.replace(
    /(?:###\s*|\*\*)(Why This Matters|Agro Reasoning|Reasoning|Scientific Context):?\*{0,2}/gi,
    `<div class="section-heading">${iconSteps}<span>Why This Matters</span></div>`
  );

  out = out.replace(
    /(?:###\s*|\*\*)(Important Caution|Caution|Precaution|Safety\s+(?:&amp;|&)\s+Compliance|सावधानी):?\*{0,2}/gi,
    `<div class="section-heading">${iconWarn}<span>${escapeHtml(t("secCaution"))}</span></div>`
  );

  out = out.replace(
    /(?:###\s*|\*\*)(Sources Used|Sources|स्रोत):?\*{0,2}/gi,
    `<div class="section-heading">${iconBook}<span>${escapeHtml(t("secSources"))}</span></div>`
  );

  // Bold inline text
  out = out.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");

  // Bullet and numbered lines wrapped safely
  out = out.replace(/^\s*-\s+(.*)$/gim, '<div class="section-body">• $1</div>');
  out = out.replace(/^\s*(\d+)\.\s+(.*)$/gim, '<div class="section-body"><strong>$1.</strong> $2</div>');

  // Paragraph spacing
  out = out.replace(/\n\n+/g, '<div style="height:8px"></div>');
  out = out.replace(/\n/g, "<br/>");

  // Always show a clear KVK verification caution box when chemical/fertiliser advice appears
  let kvkBox = "";
  if (hasChemicalAdvice(md)) {
    kvkBox = `
      <div class="caution-box">
        <div class="section-heading">${iconWarn}<span>${escapeHtml(t("secCaution"))}</span></div>
        <div class="section-body">${escapeHtml(t("kvkCautionNote"))}</div>
      </div>
    `;
  }

  return `<div class="section-body">${out}</div>${kvkBox}`;
}

// ── Real Chat History in localStorage ────────────────────────────────────────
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

function openHistoryModal() {
  renderHistoryModal();
  document.getElementById("history-modal")?.classList.remove("hidden");
  document.getElementById("btn-close-history")?.focus();
}

function closeHistoryModal() {
  document.getElementById("history-modal")?.classList.add("hidden");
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
    openBtn.addEventListener("click", () => {
      closeHistoryModal();
      ensureStreamVisible();
      const stream = document.getElementById("chat-stream");
      if (stream) stream.innerHTML = "";
      appendUserMessage(item.question || "");
      appendParsedAIMessage(item.answer || "", item.sources || []);
    });

    const metaRow = document.createElement("div");
    metaRow.className = "history-meta-row";

    const dateSpan = document.createElement("span");
    dateSpan.textContent = formatHistoryDate(item.timestamp);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger";
    delBtn.setAttribute("aria-label", `${t("deleteItem")}: ${item.question || ""}`);
    delBtn.textContent = t("deleteItem");
    delBtn.addEventListener("click", () => deleteChatHistoryItem(item.id));

    metaRow.appendChild(dateSpan);
    metaRow.appendChild(delBtn);

    card.appendChild(openBtn);
    card.appendChild(metaRow);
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

  // Stop if tapping the already-active Listen button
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
