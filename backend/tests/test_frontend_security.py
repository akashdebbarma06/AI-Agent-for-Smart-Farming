"""
Tests for frontend honesty, minimal CSS build, app-shell layout, accessibility,
XSS escaping, bilingual UI, localStorage history, cold-start, errors, and voice.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
INDEX_HTML_PATH = REPO_ROOT / "frontend" / "index.html"
APP_JS_PATH = REPO_ROOT / "frontend" / "js" / "app.js"
AUTH_JS_PATH = REPO_ROOT / "frontend" / "js" / "auth.js"
STYLE_CSS_PATH = REPO_ROOT / "frontend" / "css" / "style.css"
STYLE_MIN_CSS_PATH = REPO_ROOT / "frontend" / "css" / "style.min.css"


def test_frontend_removes_fake_claims_and_external_bloat():
    html = INDEX_HTML_PATH.read_text(encoding="utf-8")
    app_js = APP_JS_PATH.read_text(encoding="utf-8")
    auth_js = AUTH_JS_PATH.read_text(encoding="utf-8")
    combined = html + "\n" + app_js + "\n" + auth_js

    banned_phrases = [
        "50,000+",
        "96.8%",
        "12 Regional Dialects",
        "CIBRC",
        "ICAR",
        "5 Sec Detection",
        "KrishiMitra 3.2",
        "Granite 3.0",
        "Granite AI 3.2",
        "sampleData",
        "consultationPresets",
        "coming soon",
        "cdn.tailwindcss.com",
        "fonts.googleapis.com",
        "unsplash.com",
        "user-scalable=no",
    ]
    for phrase in banned_phrases:
        assert phrase.lower() not in combined.lower(), f"Banned phrase found: {phrase}"

    assert "IBM Granite (granite-4-h-small) via watsonx.ai" in html
    assert "IBM Granite (granite-4-h-small) via watsonx.ai" in app_js
    assert 'href="css/style.min.css"' in html
    assert 'value="te"' not in html and 'value="bn"' not in html
    assert 'onclick="speakText' not in app_js
    assert "function getAuthToken" in auth_js
    assert "function getFarmerLocation" in auth_js


def test_minified_css_and_app_shell_layout_rules():
    from scripts.build_frontend_css import minify_css

    assert STYLE_MIN_CSS_PATH.is_file()
    raw_css = STYLE_CSS_PATH.read_text(encoding="utf-8")
    expected = minify_css(raw_css)
    actual = STYLE_MIN_CSS_PATH.read_text(encoding="utf-8")
    assert actual == expected
    assert len(actual) < 16384

    # App-shell layout invariants
    assert "height: 100dvh;" in raw_css
    assert "overflow: hidden;" in raw_css
    assert "max-width: 900px;" in raw_css
    assert "env(safe-area-inset-bottom)" in raw_css
    assert ".app-shell.has-messages .quick-topics" in raw_css

    html = INDEX_HTML_PATH.read_text(encoding="utf-8")
    assert 'id="stream-header"' not in html
    assert 'class="app-footer"' not in html
    assert "interactive-widget=resizes-content" in html


def test_app_js_escapes_html_before_markdown_and_uses_add_event_listener():
    source = APP_JS_PATH.read_text(encoding="utf-8")
    assert 'onclick="speakText' not in source
    assert 'addEventListener("click", () => speakText' in source
    assert 'block: "start"' in source
    fn_start = source.index("function parseMarkdownAgronomy")
    fn_body = source[fn_start : fn_start + 2000]
    assert fn_body.index("escapeHtml(md)") < fn_body.index(".replace(")


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js runtime not available")
def test_frontend_runtime_xss_i18n_history_location_errors_and_app_shell():
    js_script = r"""
const fs = require("fs");
const vm = require("vm");

const authCode = fs.readFileSync(process.argv[1], "utf8");
const appCode = fs.readFileSync(process.argv[2], "utf8");

function makeElement(tag, id) {
  const listeners = {};
  const attrs = {};
  const classes = new Set();
  const el = {
    id: id || "",
    tagName: (tag || "div").toUpperCase(),
    className: "",
    _innerHTML: "",
    textContent: "",
    value: "",
    placeholder: "",
    rows: 3,
    disabled: false,
    parentNode: null,
    children: [],
    style: { setProperty() {} },
    classList: {
      add(...cs) { cs.forEach(c => classes.add(c)); },
      remove(...cs) { cs.forEach(c => classes.delete(c)); },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c); else classes.add(c);
        } else if (force) classes.add(c); else classes.delete(c);
      },
      contains(c) { return classes.has(c); }
    },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return attrs[k] || null; },
    addEventListener(type, fn) {
      listeners[type] = listeners[type] || [];
      listeners[type].push(fn);
    },
    click() {
      (listeners["click"] || []).forEach(fn => fn({ currentTarget: el }));
    },
    focus() {},
    scrollIntoView(opts) {
      el._lastScrollIntoView = opts;
      lastScrollCall = { id: el.id, className: el.className, opts };
    },
    closest() { return el; },
    remove() {
      if (el.parentNode) {
        const idx = el.parentNode.children.indexOf(el);
        if (idx !== -1) el.parentNode.children.splice(idx, 1);
      }
    },
    replaceWith(newEl) {
      if (el.parentNode) {
        const idx = el.parentNode.children.indexOf(el);
        if (idx !== -1) {
          el.parentNode.children[idx] = newEl;
          newEl.parentNode = el.parentNode;
          el.parentNode = null;
        }
      }
    },
    querySelector(sel) {
      if (sel === ".speak-btn") return el._speakBtn;
      if (sel === ".copy-btn") return el._copyBtn;
      if (sel === ".sources-toggle-btn") return el._sourcesToggleBtn;
      if (sel === ".sources-box") return el._sourcesBox;
      if (sel === ".speak-btn-label") return el._speakLabel;
      if (sel === ".loading-status-text") return el._loadingStatusText;
      if (sel === ".cancel-req-btn") return el._cancelBtn;
      if (sel === ".err-retry-btn") return el._retryBtn;
      if (sel === ".err-signin-btn") return el._signinBtn;
      return null;
    },
    appendChild(child) {
      child.parentNode = el;
      el.children.push(child);
    },
  };
  Object.defineProperty(el, "innerHTML", {
    get() { return el._innerHTML; },
    set(val) {
      el._innerHTML = val;
      if (!val) { el.children = []; return; }
      if (val.includes("speak-btn")) {
        el._speakBtn = makeElement("button");
        el._speakLabel = makeElement("span");
        el._speakBtn._speakLabel = el._speakLabel;
      }
      if (val.includes("copy-btn")) el._copyBtn = makeElement("button");
      if (val.includes("sources-toggle-btn")) el._sourcesToggleBtn = makeElement("button");
      if (val.includes("sources-box")) {
        el._sourcesBox = makeElement("div");
        el._sourcesBox.classList.add("hidden");
      }
      if (val.includes("loading-status-text")) el._loadingStatusText = makeElement("p");
      if (val.includes("cancel-req-btn")) el._cancelBtn = makeElement("button");
      if (val.includes("err-retry-btn")) el._retryBtn = makeElement("button");
      if (val.includes("err-signin-btn")) el._signinBtn = makeElement("button");
    }
  });
  return el;
}

let lastScrollCall = null;
const byId = {};
[
  "app-shell", "stream-scroll-area", "welcome-state", "composer-dock", "quick-topics",
  "agroQueryInput", "charCount", "micBtn", "micBtnLabel", "voiceStatus",
  "askBtn", "chat-stream", "lang-btn-en", "lang-btn-hi",
  "location-btn-label", "loc-custom", "loc-state", "loc-district",
  "history-list", "history-actions-bar", "history-count", "history-modal",
  "auth-btn-label", "btn-signout", "auth-required-banner", "user-greeting",
  "backend-status-dot", "backend-status-text", "auth-modal", "auth-step-credentials",
  "auth-step-onboarding", "auth-error-message", "onboard-error-message", "auth-success-message"
].forEach(id => { byId[id] = makeElement("div", id); });

byId["stream-scroll-area"].scrollHeight = 500;
const i18nHeading = makeElement("h1", "welcome-heading");
i18nHeading.setAttribute("data-i18n", "askHeading");
byId["welcome-heading"] = i18nHeading;

const storage = {};
const spokenUtterances = [];
const fetchCalls = [];
const scheduledTimeouts = [];
let fetchMode = "ok";

const sandbox = {
  console,
  navigator: { onLine: true, clipboard: { writeText: () => Promise.resolve() } },
  localStorage: {
    getItem(k) { return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null; },
    setItem(k, v) { storage[k] = String(v); },
    removeItem(k) { delete storage[k]; },
  },
  requestAnimationFrame(fn) { fn(); },
  setTimeout(fn, ms) {
    scheduledTimeouts.push({ fn, ms });
    return scheduledTimeouts.length;
  },
  clearTimeout() {},
  AbortController: function() {
    this.signal = {};
    this.abort = () => { this.aborted = true; };
  },
  SpeechSynthesisUtterance: function(text) {
    this.text = text;
    this.lang = "";
  },
  fetch: async (url, opts) => {
    fetchCalls.push({ url, opts });
    if (fetchMode === "offline") {
      throw new TypeError("Failed to fetch");
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => ({
        answer: "**Direct Answer:**\nApply urea carefully.\n\n**Recommended Action:**\nSplit dose.",
        sources: [{ source: "fertilizers/npk_guide.md", score: 0.88 }],
      }),
    };
  },
  window: {
    location: { hostname: "localhost", port: "8000", href: "http://localhost:8000" },
    addEventListener() {},
    dispatchEvent() {},
    speechSynthesis: {
      speaking: false,
      cancel() {},
      speak(u) { spokenUtterances.push({ text: u.text, lang: u.lang }); },
    },
  },
  document: {
    documentElement: { lang: "en", style: { setProperty() {} } },
    addEventListener() {},
    getElementById(id) {
      if (!byId[id]) byId[id] = makeElement("div", id);
      return byId[id];
    },
    createElement(tag) { return makeElement(tag); },
    querySelectorAll(sel) {
      if (sel === "[data-i18n]") return [i18nHeading];
      return [];
    },
  },
};

vm.runInNewContext(authCode + "\n" + appCode, sandbox);

// 1. XSS + structured markdown + KVK caution + readable source chip
const xssHtml = sandbox.parseMarkdownAgronomy(
  "**Direct Answer:**\n<script>alert(1)</script> Use Urea\n<img src=x onerror=alert(2)>"
);
sandbox.appendParsedAIMessage(
  "**Direct Answer:**\n<script>evil()</script> Spray pesticide carefully.",
  [{ source: "pest_disease/tomato_pests.md", score: 0.91 }]
);
const card = byId["chat-stream"].children[0];
card._speakBtn.click();

// 2. Bilingual UI switch
sandbox.changeLanguage("hi");
const hiHeading = i18nHeading.textContent;
const hiPlaceholder = byId["agroQueryInput"].placeholder;
sandbox.fillQuickTopic("weather");
const hiWeatherPrompt = byId["agroQueryInput"].value;
sandbox.speakText("गेहूँ की फसल", card._speakBtn);

// 3. Location saved and sent in /chat payload + localStorage history + app-shell compact + in-place retry
sandbox.changeLanguage("en");
sandbox.saveGuestLocation("Chittoor, Andhra Pradesh");
const savedLoc = sandbox.getFarmerLocation();

async function runAsyncChecks() {
  byId["chat-stream"].children = [];
  await sandbox.processAIQuery("What is the weather today?");
  const hasMessagesAfterSubmit = byId["app-shell"].classList.contains("has-messages");
  const rowsAfterSubmit = byId["agroQueryInput"].rows;
  const scrollOnAnswer = lastScrollCall;
  const historyAfterAdd = sandbox.loadChatHistory();
  sandbox.deleteChatHistoryItem(historyAfterAdd[0].id);
  const historyAfterDelete = sandbox.loadChatHistory();

  // Trigger cold start timer callback manually
  const coldTimer = scheduledTimeouts.find(t => t.ms === 8000);
  if (coldTimer) coldTimer.fn();

  // Test 429
  sandbox.appendErrorCard({ status: 429, retryAfter: "45" }, "test");
  const err429Html = byId["chat-stream"].children[byId["chat-stream"].children.length - 1].innerHTML;

  // Test Retry replaces error card IN PLACE (never stacks errors)
  byId["chat-stream"].children = [];
  fetchMode = "offline";
  await sandbox.processAIQuery("Retry check?");
  const countAfterFail1 = byId["chat-stream"].children.length;
  // Click retry while still offline -> should still be 1 error card
  byId["chat-stream"].children[0]._retryBtn.click();
  await new Promise(r => setTimeout(r, 10));
  const countAfterFail2 = byId["chat-stream"].children.length;
  const errOfflineHtml = byId["chat-stream"].children[0].innerHTML;

  // Click retry when back online -> replaces error card with answer card in place
  fetchMode = "ok";
  byId["chat-stream"].children[0]._retryBtn.click();
  await new Promise(r => setTimeout(r, 10));
  const countAfterRecovery = byId["chat-stream"].children.length;
  const recoveredClass = byId["chat-stream"].children[0].className;

  // New Question resets compact state
  sandbox.startNewConsultation();
  const hasMessagesAfterNew = byId["app-shell"].classList.contains("has-messages");
  const rowsAfterNew = byId["agroQueryInput"].rows;

  // 4. Safe Markdown Table + duplicate Caution/Sources removal + deduped collapsible Sources(n)
  const doseHtml = sandbox.parseMarkdownAgronomy(
    "**Direct Answer:**\nApply Urea carefully.\n\n**Dose Table:**\n| Stage | Urea | Notes |\n| --- | --- | --- |\n| Basal | 10 kg | <script>xss()</script> |\n\n**Important Caution:**\nDuplicate model caution.\n\n**Sources Used:**\n- npk_guide.md"
  );

  byId["chat-stream"].children = [];
  sandbox.appendParsedAIMessage(
    "**Direct Answer:**\nSpray fungicide.\n\n**Important Caution:**\nVerify carefully.",
    [
      { source: "pest_disease/tomato_pests.md", score: 0.78 },
      { source: "pest_disease/tomato_pests.md", score: 0.91 },
    ]
  );
  const dedupCard = byId["chat-stream"].children[0];
  const hiddenBeforeClick = dedupCard._sourcesBox.classList.contains("hidden");
  dedupCard._sourcesToggleBtn.click();
  const hiddenAfterClick = dedupCard._sourcesBox.classList.contains("hidden");

  byId["chat-stream"].children = [];
  sandbox.appendParsedAIMessage("Namaste! How can I help?", []);
  const greetingCard = byId["chat-stream"].children[0];

  // 5. Devanagari question with English UI sends language="hi" without changing UI toggle
  const firstFetchPayload = JSON.parse(fetchCalls[0].opts.body);
  fetchCalls.length = 0;
  sandbox.changeLanguage("en");
  await sandbox.processAIQuery("एक बीघा धान में कितना यूरिया डालें?");
  const hindiAutoPayload = JSON.parse(fetchCalls[0].opts.body);

  // 6. District picker pre-fills State and enables/pre-fills District
  sandbox.saveGuestLocation("Sepahijala, Tripura");
  byId["loc-district"].disabled = true;
  sandbox.openLocationModal();
  const prefilledState = byId["loc-state"].value;
  const prefilledDistrict = byId["loc-district"].value;
  const prefilledDistrictDisabled = byId["loc-district"].disabled;

  // 7. Cached name hint prevents "Namaste, Farmer" flash on reload
  sandbox.saveLastUserHint("Akash");
  const cachedGreeting = sandbox.getFarmerFirstName();

  console.log(JSON.stringify({
    xssHtml,
    cardHtml: card.innerHTML,
    spokenUtterances,
    hiHeading,
    hiPlaceholder,
    hiWeatherPrompt,
    savedLoc,
    fetchPayload: firstFetchPayload,
    hasMessagesAfterSubmit,
    rowsAfterSubmit,
    scrollOnAnswer,
    historyCountAfterAdd: historyAfterAdd.length,
    historyCountAfterDelete: historyAfterDelete.length,
    hasColdStartTimer: Boolean(coldTimer),
    err429Html,
    errOfflineHtml,
    countAfterFail1,
    countAfterFail2,
    countAfterRecovery,
    recoveredClass,
    hasMessagesAfterNew,
    rowsAfterNew,
    doseHtml,
    dedupCardHtml: dedupCard.innerHTML,
    hiddenBeforeClick,
    hiddenAfterClick,
    hasSourcesBtnOnGreeting: Boolean(greetingCard._sourcesToggleBtn),
    hindiAutoPayload,
    uiLanguageAfterHindiQuery: byId["agroQueryInput"].placeholder,
    prefilledState,
    prefilledDistrict,
    prefilledDistrictDisabled,
    cachedGreeting,
  }));
}

runAsyncChecks();
"""
    proc = subprocess.run(
        ["node", "-e", js_script, str(AUTH_JS_PATH), str(APP_JS_PATH)],
        capture_output=True,
        text=True,
        check=True,
        timeout=15,
    )
    data = json.loads(proc.stdout)

    # XSS checks
    assert "<script>" not in data["xssHtml"]
    assert "<img" not in data["xssHtml"]
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in data["xssHtml"]
    assert "caution-box" in data["xssHtml"]
    assert "Krishi Vigyan Kendra" in data["xssHtml"]

    # Readable source + score + no inline onclick
    assert 'onclick="speakText' not in data["cardHtml"]
    assert "Pest Disease · Tomato Pests" in data["cardHtml"]
    assert "0.91" in data["cardHtml"]

    # Language switch & Hindi voice
    assert data["hiHeading"] == "अपना खेती से जुड़ा सवाल पूछें"
    assert "खेती का सवाल" in data["hiPlaceholder"]
    assert "मौसम" in data["hiWeatherPrompt"]
    assert data["spokenUtterances"][0]["lang"] == "en-IN"
    assert data["spokenUtterances"][1]["lang"] == "hi-IN"

    # Location + history + app-shell compact + block:start scroll
    assert data["savedLoc"] == "Chittoor, Andhra Pradesh"
    assert data["fetchPayload"]["location"] == "Chittoor, Andhra Pradesh"
    assert data["hasMessagesAfterSubmit"] is True
    assert data["rowsAfterSubmit"] == 2
    assert data["scrollOnAnswer"]["className"] == "answer-card"
    assert data["scrollOnAnswer"]["opts"]["block"] == "start"
    assert data["historyCountAfterAdd"] == 1
    assert data["historyCountAfterDelete"] == 0

    # Cold-start 8s timer + 429 + in-place retry (no stacked errors)
    assert data["hasColdStartTimer"] is True
    assert "45" in data["err429Html"]
    assert "offline" in data["errOfflineHtml"].lower()
    assert data["countAfterFail1"] == 1
    assert data["countAfterFail2"] == 1
    assert data["countAfterRecovery"] == 1
    assert data["recoveredClass"] == "answer-card"

    # New Question resets app-shell compact state
    assert data["hasMessagesAfterNew"] is False
    assert data["rowsAfterNew"] == 3

    # Safe Markdown table + duplicate Caution/Sources stripped
    assert '<table class="md-table">' in data["doseHtml"]
    assert "<th>Stage</th>" in data["doseHtml"]
    assert "&lt;script&gt;xss()&lt;/script&gt;" in data["doseHtml"]
    assert "Duplicate model caution." not in data["doseHtml"]
    assert "npk_guide.md" not in data["doseHtml"]
    assert data["doseHtml"].count("caution-box") == 1

    # Deduped collapsible Sources (n) button + no button on greetings
    assert "Sources (1)" in data["dedupCardHtml"]
    assert "0.91" in data["dedupCardHtml"]
    assert "0.78" not in data["dedupCardHtml"]
    assert data["hiddenBeforeClick"] is True
    assert data["hiddenAfterClick"] is False
    assert data["hasSourcesBtnOnGreeting"] is False

    # Devanagari auto-detect + district pre-fill + cached greeting
    assert data["hindiAutoPayload"]["language"] == "hi"
    assert "Type your farming question" in data["uiLanguageAfterHindiQuery"]
    assert data["prefilledState"] == "Tripura"
    assert data["prefilledDistrict"] == "Sepahijala"
    assert data["prefilledDistrictDisabled"] is False
    assert data["cachedGreeting"] == "Akash"

    # No stray user-greeting bar
    assert 'id="user-greeting"' not in INDEX_HTML_PATH.read_text(encoding="utf-8")
