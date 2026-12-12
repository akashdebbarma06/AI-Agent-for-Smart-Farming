/**
 * KrishiMitra AI — Authentication & Profile Controller
 *
 * Handles:
 *  - Google Sign-In & Email/Password Sign-In via Firebase Auth
 *  - Profile storage (district, state, preferred language) in localStorage + Firestore
 *  - Exposing getAuthToken() and getFarmerLocation() for chat requests
 *  - Non-blocking UX: never blocks asking a question when REQUIRE_AUTH is false
 */

let currentUser = null;
let currentUserProfile = null;
let authMode = "login"; // "login" | "signup"

const INDIAN_STATES_DISTRICTS = {
  "Andhra Pradesh": ["Anantapur", "Chittoor", "East Godavari", "Guntur", "Krishna", "Kurnool", "Nellore", "Prakasam", "Srikakulam", "Visakhapatnam", "Vizianagaram", "West Godavari", "YSR Kadapa"],
  "Assam": ["Baksa", "Barpeta", "Cachar", "Darrang", "Dhubri", "Dibrugarh", "Goalpara", "Golaghat", "Jorhat", "Kamrup", "Karbi Anglong", "Karimganj", "Kokrajhar", "Lakhimpur", "Nagaon", "Nalbari", "Sivasagar", "Sonitpur", "Tinsukia"],
  "Bihar": ["Araria", "Aurangabad", "Begusarai", "Bhagalpur", "Bhojpur", "Buxar", "Darbhanga", "Gaya", "Gopalganj", "Jamui", "Jehanabad", "Kaimur", "Katihar", "Khagaria", "Kishanganj", "Madhepura", "Madhubani", "Munger", "Muzaffarpur", "Nalanda", "Nawada", "Patna", "Purnia", "Rohtas", "Saharsa", "Samastipur", "Saran", "Sheikhpura", "Sitamarhi", "Siwan", "Supaul", "Vaishali"],
  "Chhattisgarh": ["Bastar", "Bilaspur", "Dhamtari", "Durg", "Janjgir-Champa", "Jashpur", "Korba", "Koriya", "Mahasamund", "Raigarh", "Raipur", "Rajnandgaon", "Surguja"],
  "Gujarat": ["Ahmedabad", "Amreli", "Anand", "Banaskantha", "Bharuch", "Bhavnagar", "Dahod", "Gandhinagar", "Jamnagar", "Junagadh", "Kutch", "Mehsana", "Narmada", "Navsari", "Panchmahal", "Patan", "Porbandar", "Rajkot", "Sabarkantha", "Surat", "Surendranagar", "Vadodara", "Valsad"],
  "Haryana": ["Ambala", "Bhiwani", "Faridabad", "Fatehabad", "Gurugram", "Hisar", "Jhajjar", "Jind", "Kaithal", "Karnal", "Kurukshetra", "Mahendragarh", "Nuh", "Palwal", "Panchkula", "Panipat", "Rewari", "Rohtak", "Sirsa", "Sonipat", "Yamunanagar"],
  "Himachal Pradesh": ["Bilaspur", "Chamba", "Hamirpur", "Kangra", "Kinnaur", "Kullu", "Lahaul and Spiti", "Mandi", "Shimla", "Sirmaur", "Solan", "Una"],
  "Jharkhand": ["Bokaro", "Chatra", "Deoghar", "Dhanbad", "Dumka", "East Singhbhum", "Garhwa", "Giridih", "Godda", "Gumla", "Hazaribagh", "Jamtara", "Koderma", "Latehar", "Lohardaga", "Pakur", "Palamu", "Ramgarh", "Ranchi", "Sahebganj", "Seraikela-Kharsawan", "Simdega", "West Singhbhum"],
  "Karnataka": ["Bagalkot", "Bangalore Rural", "Bangalore Urban", "Belgaum", "Bellary", "Bidar", "Chamarajanagar", "Chikballapur", "Chikmagalur", "Chitradurga", "Dakshina Kannada", "Davangere", "Dharwad", "Gadag", "Gulbarga", "Hassan", "Haveri", "Kodagu", "Kolar", "Koppal", "Mandya", "Mysore", "Raichur", "Ramanagara", "Shimoga", "Tumkur", "Udupi", "Uttara Kannada", "Yadgir"],
  "Kerala": ["Alappuzha", "Ernakulam", "Idukki", "Kannur", "Kasaragod", "Kollam", "Kottayam", "Kozhikode", "Malappuram", "Palakkad", "Pathanamthitta", "Thiruvananthapuram", "Thrissur", "Wayanad"],
  "Madhya Pradesh": ["Agar Malwa", "Alirajpur", "Anuppur", "Ashoknagar", "Balaghat", "Barwani", "Betul", "Bhind", "Bhopal", "Burhanpur", "Chhatarpur", "Chhindwara", "Damoh", "Datia", "Dewas", "Dhar", "Dindori", "Guna", "Gwalior", "Harda", "Hoshangabad", "Indore", "Jabalpur", "Jhabua", "Katni", "Khandwa", "Khargone", "Mandla", "Mandsaur", "Morena", "Narsinghpur", "Neemuch", "Panna", "Raisen", "Rajgarh", "Ratlam", "Rewa", "Sagar", "Satna", "Sehore", "Seoni", "Shahdol", "Shajapur", "Sheopur", "Shivpuri", "Sidhi", "Singrauli", "Tikamgarh", "Ujjain", "Umaria", "Vidisha"],
  "Maharashtra": ["Ahmednagar", "Akola", "Amravati", "Aurangabad", "Beed", "Bhandara", "Buldhana", "Chandrapur", "Dhule", "Gadchiroli", "Gondia", "Hingoli", "Jalgaon", "Jalna", "Kolhapur", "Latur", "Mumbai City", "Mumbai Suburban", "Nagpur", "Nanded", "Nandurbar", "Nashik", "Osmanabad", "Palghar", "Parbhani", "Pune", "Raigad", "Ratnagiri", "Sangli", "Satara", "Sindhudurg", "Solapur", "Thane", "Wardha", "Washim", "Yavatmal"],
  "Odisha": ["Angul", "Balangir", "Balasore", "Bargarh", "Bhadrak", "Boudh", "Cuttack", "Deogarh", "Dhenkanal", "Gajapati", "Ganjam", "Jagatsinghpur", "Jajpur", "Jharsuguda", "Kalahandi", "Kandhamal", "Kendrapara", "Kendujhar", "Khordha", "Koraput", "Malkangiri", "Mayurbhanj", "Nabarangpur", "Nayagarh", "Nuapada", "Puri", "Rayagada", "Sambalpur", "Sonepur", "Sundargarh"],
  "Punjab": ["Amritsar", "Barnala", "Bathinda", "Faridkot", "Fatehgarh Sahib", "Fazilka", "Ferozepur", "Gurdaspur", "Hoshiarpur", "Jalandhar", "Kapurthala", "Ludhiana", "Mansa", "Moga", "Mohali", "Muktsar", "Nawanshahr", "Pathankot", "Patiala", "Rupnagar", "Sangrur", "Tarn Taran"],
  "Rajasthan": ["Ajmer", "Alwar", "Banswara", "Baran", "Barmer", "Bharatpur", "Bhilwara", "Bikaner", "Bundi", "Chittorgarh", "Churu", "Dausa", "Dholpur", "Dungarpur", "Hanumangarh", "Jaipur", "Jaisalmer", "Jalore", "Jhalawar", "Jhunjhunu", "Jodhpur", "Karauli", "Kota", "Nagaur", "Pali", "Pratapgarh", "Rajsamand", "Sawai Madhopur", "Sikar", "Sirohi", "Sri Ganganagar", "Tonk", "Udaipur"],
  "Tamil Nadu": ["Ariyalur", "Chennai", "Coimbatore", "Cuddalore", "Dharmapuri", "Dindigul", "Erode", "Kanchipuram", "Kanyakumari", "Karur", "Krishnagiri", "Madurai", "Nagapattinam", "Namakkal", "Nilgiris", "Perambalur", "Pudukkottai", "Ramanathapuram", "Salem", "Sivaganga", "Thanjavur", "Theni", "Thoothukudi", "Tiruchirappalli", "Tirunelveli", "Tirupur", "Tiruvallur", "Tiruvannamalai", "Tiruvarur", "Vellore", "Viluppuram", "Virudhunagar"],
  "Telangana": ["Adilabad", "Hyderabad", "Karimnagar", "Khammam", "Mahbubnagar", "Medak", "Nalgonda", "Nizamabad", "Rangareddy", "Warangal"],
  "Tripura": ["Dhalai", "Gomati", "Khowai", "North Tripura", "Sepahijala", "South Tripura", "Unakoti", "West Tripura"],
  "Uttar Pradesh": ["Agra", "Aligarh", "Allahabad", "Ambedkar Nagar", "Amethi", "Amroha", "Auraiya", "Azamgarh", "Baghpat", "Bahraich", "Ballia", "Balrampur", "Banda", "Barabanki", "Bareilly", "Basti", "Bijnor", "Budaun", "Bulandshahr", "Chandauli", "Chitrakoot", "Deoria", "Etah", "Etawah", "Faizabad", "Farrukhabad", "Fatehpur", "Firozabad", "Gautam Buddha Nagar", "Ghaziabad", "Ghazipur", "Gonda", "Gorakhpur", "Hamirpur", "Hapur", "Hardoi", "Hathras", "Jalaun", "Jaunpur", "Jhansi", "Kannauj", "Kanpur Dehat", "Kanpur Nagar", "Kasganj", "Kaushambi", "Kushinagar", "Lakhimpur Kheri", "Lalitpur", "Lucknow", "Maharajganj", "Mahoba", "Mainpuri", "Mathura", "Mau", "Meerut", "Mirzapur", "Moradabad", "Muzaffarnagar", "Pilibhit", "Pratapgarh", "Rae Bareli", "Rampur", "Saharanpur", "Sambhal", "Sant Kabir Nagar", "Shahjahanpur", "Shamli", "Shravasti", "Siddharthnagar", "Sitapur", "Sonbhadra", "Sultanpur", "Unnao", "Varanasi"],
  "Uttarakhand": ["Almora", "Bageshwar", "Chamoli", "Champawat", "Dehradun", "Haridwar", "Nainital", "Pauri Garhwal", "Pithoragarh", "Rudraprayag", "Tehri Garhwal", "Udham Singh Nagar", "Uttarkashi"],
  "West Bengal": ["Bankura", "Birbhum", "Burdwan", "Cooch Behar", "Dakshin Dinajpur", "Darjeeling", "Hooghly", "Howrah", "Jalpaiguri", "Kolkata", "Malda", "Murshidabad", "Nadia", "North 24 Parganas", "Paschim Medinipur", "Purba Medinipur", "Purulia", "South 24 Parganas", "Uttar Dinajpur"]
};

const GUEST_LOCATION_KEY = "km_guest_location";
const LAST_USER_HINT_KEY = "km_last_first_name";

function saveLastUserHint(name) {
  try {
    const first = String(name || "").trim().split(/\s+/)[0];
    if (first) {
      localStorage.setItem(LAST_USER_HINT_KEY, first);
    }
  } catch (_) {}
}

function getCachedFirstName() {
  try {
    return localStorage.getItem(LAST_USER_HINT_KEY) || "";
  } catch (_) {
    return "";
  }
}

function clearLastUserHint() {
  try {
    localStorage.removeItem(LAST_USER_HINT_KEY);
  } catch (_) {}
}

document.addEventListener("DOMContentLoaded", async () => {
  populateStateSelect("onboard-state");
  populateStateSelect("loc-state");
  bindAuthEventHandlers();
  updateAuthUI();

  window.addEventListener("krishimitra:config-ready", () => {
    updateAuthUI();
  });

  if (typeof ensureFirebaseInitialized === "function") {
    const ready = await ensureFirebaseInitialized();
    if (ready && firebaseAuth) {
      setupAuthStateListener();
    }
  }
});

function bindAuthEventHandlers() {
  document.getElementById("btn-auth-action")?.addEventListener("click", () => {
    if (currentUser && !currentUserProfile) {
      showOnboardingStep();
    } else if (currentUser && currentUserProfile) {
      if (typeof openLocationModal === "function") openLocationModal();
    } else {
      showLoginStep();
    }
  });

  document.getElementById("btn-banner-signin")?.addEventListener("click", showLoginStep);
  document.getElementById("btn-signout")?.addEventListener("click", handleLogout);
  document.getElementById("btn-close-auth")?.addEventListener("click", closeAuthModal);
  document.getElementById("btn-google-auth")?.addEventListener("click", handleGoogleAuth);
  document.getElementById("auth-email-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    handleEmailPasswordAuth();
  });
  document.getElementById("btn-toggle-password")?.addEventListener("click", togglePasswordVisibility);
  document.getElementById("auth-forgot-link")?.addEventListener("click", handleForgotPassword);
  document.getElementById("auth-toggle-btn")?.addEventListener("click", toggleAuthMode);
  document.getElementById("onboard-state")?.addEventListener("change", () => {
    populateDistrictSelect("onboard-state", "onboard-district");
  });
  document.getElementById("btn-complete-onboarding")?.addEventListener("click", handleOnboardingSubmit);
}

/**
 * Returns the Firebase ID token for the currently signed-in user, or null.
 */
async function getAuthToken() {
  if (currentUser && typeof currentUser.getIdToken === "function") {
    try {
      return await currentUser.getIdToken();
    } catch (err) {
      console.warn("[Auth] Failed to retrieve ID token:", err);
      return null;
    }
  }
  return null;
}

/**
 * Returns the farmer's saved district/state string (from profile or guest picker).
 */
function getFarmerLocation() {
  if (currentUserProfile && currentUserProfile.district) {
    return currentUserProfile.state
      ? `${currentUserProfile.district}, ${currentUserProfile.state}`
      : String(currentUserProfile.district);
  }
  try {
    return localStorage.getItem(GUEST_LOCATION_KEY) || "";
  } catch (_) {
    return "";
  }
}

function saveGuestLocation(locationStr) {
  try {
    if (locationStr) {
      localStorage.setItem(GUEST_LOCATION_KEY, locationStr);
    } else {
      localStorage.removeItem(GUEST_LOCATION_KEY);
    }
  } catch (_) {}
}

function setupAuthStateListener() {
  firebaseAuth.onAuthStateChanged(async (user) => {
    if (!user) {
      currentUser = null;
      currentUserProfile = null;
      clearLastUserHint();
      updateAuthUI();
      if (typeof syncLocationUI === "function") syncLocationUI();
      return;
    }

    currentUser = user;
    if (user.displayName) {
      saveLastUserHint(user.displayName);
    }
    const cached = localStorage.getItem(`km_profile_${user.uid}`);
    if (cached) {
      try {
        currentUserProfile = JSON.parse(cached);
        if (currentUserProfile && currentUserProfile.name) {
          saveLastUserHint(currentUserProfile.name);
        }
        applyUserProfileToUI();
        updateAuthUI();
        return;
      } catch (_) {}
    }

    if (firebaseDB) {
      try {
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Timeout")), 3000)
        );
        const profilePromise = firebaseDB.collection("users").doc(user.uid).get();
        const profileDoc = await Promise.race([profilePromise, timeoutPromise]);
        if (profileDoc && profileDoc.exists) {
          currentUserProfile = profileDoc.data();
          localStorage.setItem(`km_profile_${user.uid}`, JSON.stringify(currentUserProfile));
          if (currentUserProfile && currentUserProfile.name) {
            saveLastUserHint(currentUserProfile.name);
          }
          applyUserProfileToUI();
          updateAuthUI();
          return;
        }
      } catch (err) {
        console.warn("[Auth] Firestore profile lookup:", err);
      }
    }

    updateAuthUI();
    showOnboardingStep();
  });
}

function updateAuthUI() {
  const authBtnLabel = document.getElementById("auth-btn-label");
  const avatarEl = document.getElementById("user-avatar");
  const signoutBtn = document.getElementById("btn-signout");
  const banner = document.getElementById("auth-required-banner");
  const requireAuth = Boolean(window.__REQUIRE_AUTH__);
  const cachedFirst = getCachedFirstName();

  if (currentUser && currentUserProfile) {
    const firstName = (currentUserProfile.name || "Farmer").split(" ")[0];
    saveLastUserHint(firstName);
    if (authBtnLabel) authBtnLabel.textContent = firstName;
    if (avatarEl) avatarEl.textContent = firstName.charAt(0).toUpperCase() || "F";
    if (signoutBtn) signoutBtn.classList.remove("hidden");
    if (banner) banner.classList.add("hidden");
  } else if (currentUser) {
    if (authBtnLabel) {
      authBtnLabel.textContent = typeof t === "function" ? t("completeProfileBtn") : "Profile";
    }
    if (avatarEl) {
      const hintName = (currentUser.displayName || currentUser.email || "U").trim();
      avatarEl.textContent = hintName.charAt(0).toUpperCase() || "U";
    }
    if (signoutBtn) signoutBtn.classList.remove("hidden");
    if (banner) banner.classList.add("hidden");
  } else if (cachedFirst) {
    // Avoid signed-out flash while Firebase restores the session on initial load
    if (authBtnLabel) authBtnLabel.textContent = cachedFirst;
    if (avatarEl) avatarEl.textContent = cachedFirst.charAt(0).toUpperCase() || "F";
    if (signoutBtn) signoutBtn.classList.add("hidden");
    if (banner) banner.classList.add("hidden");
  } else {
    if (authBtnLabel) {
      authBtnLabel.textContent = typeof t === "function" ? t("signIn") : "Sign In";
    }
    if (avatarEl) avatarEl.textContent = "F";
    if (signoutBtn) signoutBtn.classList.add("hidden");
    if (banner) {
      banner.classList.toggle("hidden", !requireAuth);
    }
  }

  if (typeof updateWelcomeGreeting === "function") {
    updateWelcomeGreeting();
  }
}

function showLoginStep() {
  const modal = document.getElementById("auth-modal");
  const creds = document.getElementById("auth-step-credentials");
  const onboard = document.getElementById("auth-step-onboarding");
  if (modal) modal.classList.remove("hidden");
  if (creds) creds.classList.remove("hidden");
  if (onboard) onboard.classList.add("hidden");
  clearAuthError();
  document.getElementById("auth-email")?.focus();
}

function closeAuthModal() {
  document.getElementById("auth-modal")?.classList.add("hidden");
}

function showOnboardingStep() {
  const modal = document.getElementById("auth-modal");
  const creds = document.getElementById("auth-step-credentials");
  const onboard = document.getElementById("auth-step-onboarding");
  if (modal) modal.classList.remove("hidden");
  if (creds) creds.classList.add("hidden");
  if (onboard) onboard.classList.remove("hidden");
  clearAuthError();

  const nameInput = document.getElementById("onboard-name");
  if (nameInput && !nameInput.value && currentUser) {
    if (currentUser.displayName) {
      nameInput.value = currentUser.displayName;
    } else if (currentUser.email) {
      const prefix = currentUser.email.split("@")[0].replace(/[._-]/g, " ");
      nameInput.value = prefix.replace(/\b\w/g, (l) => l.toUpperCase());
    }
  }
}

async function handleGoogleAuth() {
  clearAuthError();
  const btn = document.getElementById("btn-google-auth");
  setAuthBtnLoading(btn, true);

  const isReady = typeof ensureFirebaseInitialized === "function" && (await ensureFirebaseInitialized());
  if (!isReady || !firebaseAuth) {
    showAuthError("Firebase sign-in is not configured on this server.");
    setAuthBtnLoading(btn, false);
    return;
  }

  try {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.addScope("email");
    provider.addScope("profile");
    await firebaseAuth.signInWithPopup(provider);
  } catch (err) {
    let msg = "Google Sign-In failed: " + (err.message || "Please try again.");
    if (err.code === "auth/popup-blocked") {
      msg = "Popup was blocked by your browser. Please allow popups or use email sign-in.";
    } else if (err.code === "auth/popup-closed-by-user") {
      msg = "Sign-in was cancelled. Please try again.";
    }
    showAuthError(msg);
  } finally {
    setAuthBtnLoading(btn, false);
  }
}

function toggleAuthMode() {
  clearAuthError();
  authMode = authMode === "login" ? "signup" : "login";

  const titleEl = document.getElementById("auth-modal-title");
  const submitTextEl = document.getElementById("btn-email-auth-text");
  const promptEl = document.getElementById("auth-toggle-prompt");
  const toggleBtnEl = document.getElementById("auth-toggle-btn");
  const forgotBtn = document.getElementById("auth-forgot-link");

  if (authMode === "signup") {
    if (titleEl) titleEl.textContent = typeof t === "function" ? t("createAccount") : "Create Account";
    if (submitTextEl) submitTextEl.textContent = typeof t === "function" ? t("createAccount") : "Create Account";
    if (promptEl) promptEl.textContent = typeof t === "function" ? t("haveAccountPrompt") : "Already have an account?";
    if (toggleBtnEl) toggleBtnEl.textContent = typeof t === "function" ? t("signIn") : "Sign In";
    if (forgotBtn) forgotBtn.classList.add("hidden");
  } else {
    if (titleEl) titleEl.textContent = typeof t === "function" ? t("authSignInTitle") : "Sign In to KrishiMitra";
    if (submitTextEl) submitTextEl.textContent = typeof t === "function" ? t("signIn") : "Sign In";
    if (promptEl) promptEl.textContent = typeof t === "function" ? t("noAccountPrompt") : "Don't have an account?";
    if (toggleBtnEl) toggleBtnEl.textContent = typeof t === "function" ? t("signUp") : "Sign Up";
    if (forgotBtn) forgotBtn.classList.remove("hidden");
  }
}

function togglePasswordVisibility() {
  const pwdInput = document.getElementById("auth-password");
  const label = document.getElementById("password-toggle-label");
  if (!pwdInput) return;

  if (pwdInput.type === "password") {
    pwdInput.type = "text";
    if (label) label.textContent = typeof t === "function" ? t("hidePassword") : "Hide Password";
  } else {
    pwdInput.type = "password";
    if (label) label.textContent = typeof t === "function" ? t("showPassword") : "Show Password";
  }
}

async function handleEmailPasswordAuth() {
  clearAuthError();
  const emailInput = document.getElementById("auth-email");
  const pwdInput = document.getElementById("auth-password");
  const email = emailInput ? emailInput.value.trim() : "";
  const password = pwdInput ? pwdInput.value : "";

  if (!email || !email.includes("@") || !email.includes(".")) {
    showAuthError("Please enter a valid email address.");
    emailInput?.focus();
    return;
  }
  if (!password || password.length < 6) {
    showAuthError("Password must be at least 6 characters long.");
    pwdInput?.focus();
    return;
  }

  const btn = document.getElementById("btn-email-auth");
  setAuthBtnLoading(btn, true);

  const isReady = typeof ensureFirebaseInitialized === "function" && (await ensureFirebaseInitialized());
  if (!isReady || !firebaseAuth) {
    showAuthError("Firebase authentication is not configured on this server.");
    setAuthBtnLoading(btn, false);
    return;
  }

  try {
    if (authMode === "signup") {
      await firebaseAuth.createUserWithEmailAndPassword(email, password);
    } else {
      await firebaseAuth.signInWithEmailAndPassword(email, password);
    }
  } catch (err) {
    let msg = err.message || "Authentication failed. Please try again.";
    if (err.code === "auth/invalid-email") msg = "Invalid email address.";
    if (err.code === "auth/user-not-found" || err.code === "auth/wrong-password" || err.code === "auth/invalid-credential") {
      msg = "Incorrect email or password.";
    }
    if (err.code === "auth/email-already-in-use") {
      msg = "An account with this email already exists. Please Sign In instead.";
    }
    showAuthError(msg);
  } finally {
    setAuthBtnLoading(btn, false);
  }
}

async function handleForgotPassword() {
  clearAuthError();
  const emailInput = document.getElementById("auth-email");
  const email = emailInput ? emailInput.value.trim() : "";

  if (!email || !email.includes("@")) {
    showAuthError("Enter your email address above first.");
    emailInput?.focus();
    return;
  }

  const isReady = typeof ensureFirebaseInitialized === "function" && (await ensureFirebaseInitialized());
  if (!isReady || !firebaseAuth) {
    showAuthError("Firebase authentication is not configured yet.");
    return;
  }

  try {
    await firebaseAuth.sendPasswordResetEmail(email);
    showAuthSuccess(`Password reset email sent to ${email}.`);
  } catch (err) {
    showAuthError(err.message || "Could not send password reset email.");
  }
}

function populateStateSelect(selectId) {
  const stateSelect = document.getElementById(selectId);
  if (!stateSelect) return;

  stateSelect.innerHTML = '<option value="">Select your state</option>';
  Object.keys(INDIAN_STATES_DISTRICTS)
    .sort()
    .forEach((state) => {
      const opt = document.createElement("option");
      opt.value = state;
      opt.textContent = state;
      stateSelect.appendChild(opt);
    });
}

function populateDistrictSelect(stateSelectId, districtSelectId) {
  const stateSelect = document.getElementById(stateSelectId);
  const districtSelect = document.getElementById(districtSelectId);
  if (!stateSelect || !districtSelect) return;

  const selectedState = stateSelect.value;
  districtSelect.innerHTML = '<option value="">Select your district</option>';

  if (selectedState && INDIAN_STATES_DISTRICTS[selectedState]) {
    districtSelect.disabled = false;
    INDIAN_STATES_DISTRICTS[selectedState].forEach((dist) => {
      const opt = document.createElement("option");
      opt.value = dist;
      opt.textContent = dist;
      districtSelect.appendChild(opt);
    });
  } else {
    districtSelect.disabled = true;
  }
}

async function handleOnboardingSubmit() {
  clearAuthError();

  const name = document.getElementById("onboard-name")?.value.trim() || "";
  const ageStr = document.getElementById("onboard-age")?.value.trim() || "";
  const state = document.getElementById("onboard-state")?.value || "";
  const district = document.getElementById("onboard-district")?.value || "";
  const language = document.getElementById("onboard-language")?.value === "hi" ? "hi" : "en";
  const termsChecked = Boolean(document.getElementById("onboard-terms")?.checked);

  if (name.length < 2) {
    showOnboardError("Please enter your full name (at least 2 characters).");
    return;
  }
  const age = parseInt(ageStr, 10);
  if (isNaN(age) || age < 13 || age > 120) {
    showOnboardError("Please enter a valid age between 13 and 120.");
    return;
  }
  if (!state) {
    showOnboardError("Please select your state.");
    return;
  }
  if (!district) {
    showOnboardError("Please select your district.");
    return;
  }
  if (!termsChecked) {
    showOnboardError("Please accept the KVK verification safety confirmation.");
    return;
  }

  const profileData = {
    name,
    age,
    state,
    district,
    language,
    email: currentUser?.email || "",
    updatedAt: new Date().toISOString(),
  };

  if (currentUser && currentUser.uid) {
    try {
      localStorage.setItem(`km_profile_${currentUser.uid}`, JSON.stringify(profileData));
    } catch (_) {}
    if (firebaseDB) {
      try {
        firebaseDB.collection("users").doc(currentUser.uid).set(profileData).catch(() => {});
      } catch (_) {}
    }
  }

  currentUserProfile = profileData;
  saveLastUserHint(profileData.name);
  applyUserProfileToUI();
  updateAuthUI();
  closeAuthModal();
}

async function handleLogout() {
  try {
    if (firebaseAuth) {
      await firebaseAuth.signOut();
    }
  } catch (err) {
    console.warn("[Auth] Sign out note:", err);
  }
  currentUser = null;
  currentUserProfile = null;
  clearLastUserHint();
  updateAuthUI();
  if (typeof syncLocationUI === "function") syncLocationUI();
}

function applyUserProfileToUI() {
  if (!currentUserProfile) return;
  if (currentUserProfile.language && typeof changeLanguage === "function") {
    const safeLang = currentUserProfile.language === "hi" ? "hi" : "en";
    changeLanguage(safeLang);
  }
  if (typeof syncLocationUI === "function") {
    syncLocationUI();
  }
}

function showAuthError(message) {
  const errBox = document.getElementById("auth-error-message");
  if (!errBox) return;
  errBox.textContent = message;
  errBox.classList.remove("hidden");
  document.getElementById("auth-success-message")?.classList.add("hidden");
}

function showOnboardError(message) {
  const box = document.getElementById("onboard-error-message");
  if (!box) return;
  box.textContent = message;
  box.classList.remove("hidden");
}

function clearAuthError() {
  ["auth-error-message", "onboard-error-message", "auth-success-message"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.textContent = "";
      el.classList.add("hidden");
    }
  });
}

function showAuthSuccess(message) {
  const box = document.getElementById("auth-success-message");
  if (!box) return;
  box.textContent = message;
  box.classList.remove("hidden");
  document.getElementById("auth-error-message")?.classList.add("hidden");
}

function setAuthBtnLoading(btn, loading) {
  if (!btn) return;
  btn.disabled = loading;
}
