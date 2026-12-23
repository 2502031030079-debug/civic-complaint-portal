/**
 * script.js — Civic Complaint & Grievance Platform v3.1
 * Features:
 *  1. Tab switching with hash routing and browser back/forward
 *  2. Cascade State -> District selector (all Indian States & UTs)
 *  3. Leaflet mini-picker map, location search & GPS geolocation
 *  4. Speech-to-text voice input
 *  5. Keyword-based smart triage (department / priority suggestion)
 *  6. Validated multipart grievance submission with drag & drop photo
 *  7. Live grievance tracker with 5-stage pipeline & SLA timer
 *  8. Citizen feedback & reopen (after resolution)
 *  9. Public GIS map with "Me Too" upvoting
 * 10. Transparency analytics computed from real data
 * 11. Officer desk (password login): filters, summary, CSV export, status updates
 */

"use strict";
/* ── India District Data Map ──────────────────────────────────────────────── */
const DISTRICT_MAP = {
  "Andhra Pradesh":      ["Visakhapatnam","Vijayawada","Guntur","Nellore","Kurnool","Tirupati","Rajahmundry","Kakinada","Anantapur","Chittoor"],
  "Arunachal Pradesh":   ["Itanagar","Naharlagun","Pasighat","Tawang","Ziro"],
  "Assam":               ["Guwahati","Dibrugarh","Jorhat","Silchar","Tinsukia","Nagaon","Bongaigaon"],
  "Bihar":               ["Patna","Gaya","Muzaffarpur","Bhagalpur","Purnia","Darbhanga","Ara","Bihar Sharif","Begusarai"],
  "Chhattisgarh":        ["Raipur","Bhilai","Bilaspur","Korba","Raigarh","Jagdalpur"],
  "Goa":                 ["Panaji","Margao","Vasco da Gama","Mapusa","Ponda"],
  "Gujarat":             ["Ahmedabad","Surat","Vadodara","Rajkot","Gandhinagar","Bhavnagar","Jamnagar","Junagadh","Anand","Mehsana","Nadiad","Morbi"],
  "Haryana":             ["Faridabad","Gurugram","Panipat","Ambala","Yamunanagar","Rohtak","Hisar","Karnal","Sonipat"],
  "Himachal Pradesh":    ["Shimla","Dharamshala","Solan","Mandi","Kullu","Baddi"],
  "Jharkhand":           ["Ranchi","Jamshedpur","Dhanbad","Bokaro","Deoghar","Hazaribagh","Giridih"],
  "Karnataka":           ["Bengaluru","Mysuru","Hubli-Dharwad","Mangaluru","Belagavi","Kalaburagi","Ballari","Vijayapura","Shivamogga","Tumakuru"],
  "Kerala":              ["Thiruvananthapuram","Kochi","Kozhikode","Thrissur","Kollam","Palakkad","Alappuzha","Kannur","Kottayam"],
  "Madhya Pradesh":      ["Indore","Bhopal","Jabalpur","Gwalior","Ujjain","Sagar","Rewa","Satna","Dewas"],
  "Maharashtra":         ["Mumbai","Pune","Nagpur","Nashik","Thane","Aurangabad","Solapur","Kolhapur","Amravati","Navi Mumbai","Pimpri-Chinchwad"],
  "Manipur":             ["Imphal","Churachandpur","Thoubal","Bishnupur"],
  "Meghalaya":           ["Shillong","Tura","Jowai"],
  "Mizoram":             ["Aizawl","Lunglei","Saiha"],
  "Nagaland":            ["Kohima","Dimapur","Mokokchung"],
  "Odisha":              ["Bhubaneswar","Cuttack","Rourkela","Berhampur","Sambalpur","Puri","Balasore"],
  "Punjab":              ["Ludhiana","Amritsar","Jalandhar","Patiala","Bathinda","Mohali","Pathankot"],
  "Rajasthan":           ["Jaipur","Jodhpur","Kota","Ajmer","Bikaner","Udaipur","Bhilwara","Alwar","Sikar"],
  "Sikkim":              ["Gangtok","Namchi","Mangan"],
  "Tamil Nadu":          ["Chennai","Coimbatore","Madurai","Tiruchirappalli","Salem","Tirunelveli","Erode","Vellore","Thanjavur","Tiruppur"],
  "Telangana":           ["Hyderabad","Warangal","Nizamabad","Khammam","Karimnagar","Ramagundam"],
  "Tripura":             ["Agartala","Dharmanagar","Udaipur"],
  "Uttar Pradesh":       ["Lucknow","Kanpur","Ghaziabad","Agra","Meerut","Varanasi","Allahabad","Bareilly","Aligarh","Moradabad","Gorakhpur","Noida"],
  "Uttarakhand":         ["Dehradun","Haridwar","Roorkee","Haldwani","Rudrapur","Kashipur"],
  "West Bengal":         ["Kolkata","Howrah","Durgapur","Asansol","Siliguri","Bardhaman","Malda","Barasat"],
  "Andaman and Nicobar": ["Port Blair","Rangat"],
  "Chandigarh":          ["Chandigarh","Manimajra"],
  "Dadra and Nagar Haveli and Daman and Diu": ["Daman","Diu","Silvassa"],
  "Delhi":               ["New Delhi","North Delhi","South Delhi","East Delhi","West Delhi","Central Delhi","North East Delhi","North West Delhi","South East Delhi","South West Delhi","Shahdara","Dwarka"],
  "Jammu and Kashmir":   ["Srinagar","Jammu","Anantnag","Baramulla","Sopore","Kathua"],
  "Ladakh":              ["Leh","Kargil"],
  "Lakshadweep":         ["Kavaratti","Agatti"],
  "Puducherry":          ["Puducherry","Karaikal","Mahe","Yanam"],
};

/* ── Department metadata (one place for labels & colours) ────────────────── */
const DEPARTMENTS = {
  municipality:        { label: "🏙️ Municipality",          route: "Municipal Corporation",            color: "#f59e0b" },
  police:              { label: "🚔 Police & Traffic",       route: "Police Commissionerate",           color: "#6366f1" },
  health:              { label: "🏥 Health & Sanitation",    route: "Health & Sanitation Dept",         color: "#ef4444" },
  education:           { label: "🎓 Education & Schools",    route: "District Education Office (DEO)",  color: "#a855f7" },
  forest:              { label: "🌳 Forest & Environment",   route: "Divisional Forest Office (DFO)",   color: "#16a34a" },
  electricity:         { label: "⚡ Electricity Board",      route: "Electricity Board / DISCOM Cell",  color: "#eab308" },
  water_resources:     { label: "💧 Water Resources",        route: "Water Resources & Jal Nigam",      color: "#06b6d4" },
  transport:           { label: "🚌 Transport (RTO)",        route: "Regional Transport Office (RTO)",  color: "#f97316" },
  food_civil_supplies: { label: "🌾 Food & Supplies",        route: "District Food & Civil Supplies",   color: "#a16207" },
  women_child:         { label: "👩 Women & Child",          route: "Women & Child Welfare Office",     color: "#ec4899" },
  revenue:             { label: "📜 Revenue & Land",         route: "Collectorate & Revenue Office",    color: "#78716c" },
};
const RESOLVED_COLOR = "#94a3b8";

const STATUS_META = {
  SUBMITTED:    { label: "Submitted",    color: "#3b82f6", badge: "bg-blue-500/20 text-blue-300 border-blue-400/30" },
  ACKNOWLEDGED: { label: "Acknowledged", color: "#8b5cf6", badge: "bg-violet-500/20 text-violet-300 border-violet-400/30" },
  ASSIGNED:     { label: "Assigned",     color: "#06b6d4", badge: "bg-cyan-500/20 text-cyan-300 border-cyan-400/30" },
  IN_PROGRESS:  { label: "In Progress",  color: "#f59e0b", badge: "bg-amber-500/20 text-amber-300 border-amber-400/30" },
  RESOLVED:     { label: "Resolved",     color: "#10b981", badge: "bg-emerald-500/20 text-emerald-300 border-emerald-400/30" },
  REOPENED:     { label: "Reopened",     color: "#f43f5e", badge: "bg-rose-500/20 text-rose-300 border-rose-400/30" },
};

const TABS = ["file", "track", "map", "analytics", "admin"];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

// Global state
let pickerMapInstance = null;
let pickerMarker = null;
let gisMapInstance = null;
let gisMarkersLayer = null;
let currentTrackingComplaint = null;
let speechRecognition = null;
let isRecordingVoice = false;
let publicComplaintsCache = [];
let currentMapFilter = "ALL";
let adminComplaintsCache = [];

/* ═══════════════════════════════════════════════════════════════════════════
   0. SMALL HELPERS
   ═══════════════════════════════════════════════════════════════════════════ */
function $(id) {
  return document.getElementById(id);
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

/** Only allow our own /uploads/ paths to be used as image sources. */
function safeUploadUrl(url) {
  return typeof url === "string" && /^\/uploads\/[\w.\-]+$/.test(url) ? url : null;
}

function deptLabel(m) {
  return (DEPARTMENTS[m] && DEPARTMENTS[m].label) || m || "Unknown";
}

function statusLabel(s) {
  return (STATUS_META[s] && STATUS_META[s].label) || String(s || "").replace(/_/g, " ");
}

function formatDateTime(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

/** Toast instead of alert(): type = success | error | info */
function showToast(message, type = "info", timeoutMs = 5000) {
  const stack = $("toastStack");
  if (!stack) return;
  const icon = type === "success" ? "✅" : type === "error" ? "⚠️" : "ℹ️";
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.setAttribute("role", type === "error" ? "alert" : "status");
  el.innerHTML = `<span>${icon}</span><span>${escapeHtml(message)}</span><button type="button" aria-label="Dismiss">✕</button>`;
  el.querySelector("button").onclick = () => el.remove();
  stack.appendChild(el);
  if (timeoutMs) setTimeout(() => el.remove(), timeoutMs);
}

/** fetch + JSON with a clear error when the server is unreachable. */
async function apiFetch(url, options = {}) {
  let res;
  try {
    res = await fetch(url, options);
  } catch {
    throw new Error("Cannot reach the server. Is it running?");
  }
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = { success: false, message: `Server returned an unexpected response (${res.status}).` };
  }
  data._status = res.status;
  return data;
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

/* ═══════════════════════════════════════════════════════════════════════════
   1. TAB SWITCHING (with browser back/forward support)
   ═══════════════════════════════════════════════════════════════════════════ */
function switchTab(tabId, { updateHash = true } = {}) {
  if (!TABS.includes(tabId)) tabId = "file";

  TABS.forEach((t) => {
    const view = $("view" + capitalize(t));
    const btn = $("tabBtn" + capitalize(t));
    if (!view || !btn) return;
    const active = t === tabId;
    view.classList.toggle("hidden", !active);
    btn.classList.toggle("active", active);
    btn.classList.toggle("text-slate-300", !active);
    btn.setAttribute("aria-current", active ? "page" : "false");
  });

  if (updateHash && location.hash !== "#" + tabId) {
    history.pushState(null, "", "#" + tabId);
  }

  if (tabId === "file") {
    setTimeout(() => {
      initPickerMap();
      if (pickerMapInstance) pickerMapInstance.invalidateSize();
    }, 150);
  } else if (tabId === "map") {
    setTimeout(initGisMap, 150);
  } else if (tabId === "analytics") {
    loadAnalytics();
  } else if (tabId === "admin") {
    showAdminView();
  }
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

window.addEventListener("popstate", () => {
  switchTab(location.hash.replace("#", "") || "file", { updateHash: false });
});

/* ═══════════════════════════════════════════════════════════════════════════
   2. INITIALIZATION ON DOM READY
   ═══════════════════════════════════════════════════════════════════════════ */
document.addEventListener("DOMContentLoaded", function () {
  populateStates();
  setupEventListeners();
  renderMapLegend();
  setStarRating(5);

  const hash = location.hash.replace("#", "");
  if (TABS.includes(hash) && hash !== "file") {
    switchTab(hash, { updateHash: false });
  } else {
    initPickerMap();
  }
});

/* ═══════════════════════════════════════════════════════════════════════════
   3. DROPDOWNS & JURISDICTION SETUP
   ═══════════════════════════════════════════════════════════════════════════ */
function populateStates() {
  const stateSelect = $("state");
  if (!stateSelect) return;
  Object.keys(DISTRICT_MAP)
    .sort()
    .forEach((s) => stateSelect.appendChild(new Option(s, s)));
}

function fillDistricts(state, selected) {
  const districtSelect = $("district");
  districtSelect.innerHTML = '<option value="" disabled selected>Select District</option>';
  (DISTRICT_MAP[state] || []).forEach((d) => districtSelect.appendChild(new Option(d, d)));
  districtSelect.disabled = !state;
  if (selected) districtSelect.value = selected;
}

function setupEventListeners() {
  const stateSelect = $("state");
  const districtSelect = $("district");
  const complaintTA = $("complaintText");
  const photoInput = $("photo");
  const dropZone = $("fileDropZone");

  stateSelect.addEventListener("change", function () {
    fillDistricts(this.value);
    clearFieldError(stateSelect);
    updateRoutingPreview();
  });
  districtSelect.addEventListener("change", () => {
    clearFieldError(districtSelect);
    updateRoutingPreview();
  });
  $("ministry").addEventListener("change", (e) => {
    clearFieldError(e.target);
    updateRoutingPreview();
  });

  ["fullName", "contactEmail", "contactPhone"].forEach((id) =>
    $(id).addEventListener("input", (e) => clearFieldError(e.target))
  );

  complaintTA.addEventListener("input", function () {
    $("charCount").textContent = this.value.length;
    clearFieldError(this);
  });

  // Photo: click, keyboard and drag & drop
  dropZone.setAttribute("tabindex", "0");
  dropZone.setAttribute("role", "button");
  dropZone.setAttribute("aria-label", "Upload photo evidence");
  dropZone.addEventListener("click", (e) => {
    if (!e.target.closest("#removeFileBtn")) photoInput.click();
  });
  dropZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      photoInput.click();
    }
  });
  ["dragenter", "dragover"].forEach((ev) =>
    dropZone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropZone.classList.add("dragover");
    })
  );
  ["dragleave", "drop"].forEach((ev) =>
    dropZone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropZone.classList.remove("dragover");
    })
  );
  dropZone.addEventListener("drop", (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) return;
    if (!validatePhoto(file)) return;
    const dt = new DataTransfer();
    dt.items.add(file);
    photoInput.files = dt.files;
    handleFileSelection(file);
  });

  photoInput.addEventListener("change", function () {
    const file = this.files && this.files[0];
    if (!file) return;
    if (!validatePhoto(file)) {
      this.value = "";
      return;
    }
    handleFileSelection(file);
  });

  $("complaintForm").addEventListener("submit", handleComplaintSubmit);

  // Officer modal: Escape key and click on the backdrop close it
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("officerModal").classList.contains("hidden")) closeOfficerModal();
  });
  $("officerModal").addEventListener("click", (e) => {
    if (e.target.id === "officerModal") closeOfficerModal();
  });
}

function validatePhoto(file) {
  if (!PHOTO_TYPES.includes(file.type)) {
    showToast("Only JPEG, PNG or WebP images can be uploaded.", "error");
    return false;
  }
  if (file.size > MAX_PHOTO_BYTES) {
    showToast(`That image is ${(file.size / 1048576).toFixed(1)} MB. The limit is 5 MB.`, "error");
    return false;
  }
  return true;
}

function updateRoutingPreview() {
  const ministry = $("ministry").value;
  const state = $("state").value;
  const district = $("district").value;
  const box = $("routingPreviewBox");
  const label = $("routePreviewLabel");

  if (ministry && state && district) {
    const route = (DEPARTMENTS[ministry] && DEPARTMENTS[ministry].route) || ministry;
    label.textContent = `${district} ${route} (${state})`;
    box.classList.remove("hidden");
  } else {
    box.classList.add("hidden");
  }
}

function handleFileSelection(file) {
  const reader = new FileReader();
  reader.onload = function (e) {
    $("previewImg").src = e.target.result;
    $("previewName").textContent = file.name;
    $("previewSize").textContent = (file.size / (1024 * 1024)).toFixed(2) + " MB";
    $("fileZoneContent").classList.add("hidden");
    $("filePreview").classList.remove("hidden");
  };
  reader.readAsDataURL(file);
}

function removeSelectedFile() {
  $("photo").value = "";
  $("previewImg").src = "";
  $("filePreview").classList.add("hidden");
  $("fileZoneContent").classList.remove("hidden");
}

/* ═══════════════════════════════════════════════════════════════════════════
   4. LEAFLET MINI-PICKER MAP, LOCATION SEARCH & GPS GEOLOCATION
   ═══════════════════════════════════════════════════════════════════════════ */
function leafletReady() {
  if (typeof L === "undefined") {
    console.warn("Leaflet did not load (offline?). Maps are unavailable.");
    return false;
  }
  return true;
}

function initPickerMap() {
  const mapEl = $("pickerMap");
  if (!mapEl || pickerMapInstance || !leafletReady()) return;

  const defaultLat = 23.0225; // Ahmedabad
  const defaultLng = 72.5714;

  pickerMapInstance = L.map("pickerMap").setView([defaultLat, defaultLng], 12);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "© OpenStreetMap",
  }).addTo(pickerMapInstance);

  pickerMarker = L.marker([defaultLat, defaultLng], { draggable: true }).addTo(pickerMapInstance);

  pickerMarker.on("dragend", function (e) {
    const pos = e.target.getLatLng();
    setCoordinates(pos.lat, pos.lng);
    reverseGeocodeLocation(pos.lat, pos.lng);
  });

  pickerMapInstance.on("click", function (e) {
    pickerMarker.setLatLng(e.latlng);
    setCoordinates(e.latlng.lat, e.latlng.lng);
    reverseGeocodeLocation(e.latlng.lat, e.latlng.lng);
  });
}

function setCoordinates(lat, lng) {
  $("geoLat").value = lat.toFixed(6);
  $("geoLng").value = lng.toFixed(6);
  $("geoCoordsText").innerHTML = `<strong class="text-blue-300">${lat.toFixed(5)}, ${lng.toFixed(5)}</strong>`;
}

function clearCoordinates() {
  $("geoLat").value = "";
  $("geoLng").value = "";
  $("geoCoordsText").textContent = "Click on map or search location above.";
  $("geoAutoMatchedBadge").classList.add("hidden");
}

async function searchLocationOnMap() {
  const query = $("mapSearchInput").value.trim();
  if (!query) {
    showToast("Type a locality, street or city to search on the map.", "info");
    return;
  }

  const badge = $("geoAutoMatchedBadge");
  badge.textContent = "Searching location...";
  badge.classList.remove("hidden");

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=in&limit=1`
    );
    const results = await res.json();

    if (results && results.length > 0) {
      const lat = parseFloat(results[0].lat);
      const lng = parseFloat(results[0].lon);
      if (pickerMapInstance && pickerMarker) {
        pickerMapInstance.setView([lat, lng], 15);
        pickerMarker.setLatLng([lat, lng]);
      }
      setCoordinates(lat, lng);
      await reverseGeocodeLocation(lat, lng, results[0].display_name);
    } else {
      showToast(`Could not find "${query}". Try a city or landmark name.`, "error");
      badge.classList.add("hidden");
    }
  } catch (err) {
    console.warn("Map search error:", err.message);
    showToast("Location search is unavailable right now. You can still click on the map.", "error");
    badge.classList.add("hidden");
  }
}

async function reverseGeocodeLocation(lat, lng, fallbackAddress) {
  const badge = $("geoAutoMatchedBadge");
  const addrInput = $("addressInput");

  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
    const data = await res.json();

    if (!data || !data.address) {
      if (fallbackAddress) addrInput.value = fallbackAddress;
      return;
    }

    const a = data.address;
    addrInput.value = data.display_name || fallbackAddress || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

    const matchedState = matchStateKey(a.state || "");
    if (!matchedState) {
      badge.textContent = "Location is outside the supported states. Pick state & district manually.";
      badge.classList.remove("hidden");
      return;
    }

    const candidates = [a.state_district, a.county, a.city, a.town, a.district, a.city_district, a.suburb];
    const districts = DISTRICT_MAP[matchedState] || [];
    let matchedDistrict = null;
    for (const raw of candidates) {
      matchedDistrict = matchDistrictKey(districts, raw);
      if (matchedDistrict) break;
    }

    $("state").value = matchedState;
    fillDistricts(matchedState, matchedDistrict);
    clearFieldError($("state"));
    updateRoutingPreview();

    badge.textContent = matchedDistrict
      ? `📍 Auto-selected: ${matchedDistrict}, ${matchedState}`
      : `📍 State set to ${matchedState}. Please choose the district.`;
    badge.classList.remove("hidden");
  } catch (err) {
    console.warn("Reverse geocode error:", err.message);
    if (fallbackAddress) addrInput.value = fallbackAddress;
  }
}

function normalizeName(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/\b(district|city|municipal corporation|urban|rural)\b/g, "")
    .replace(/[^a-z]/g, "");
}

function matchStateKey(rawState) {
  const n = normalizeName(rawState);
  if (!n) return null;
  if (n === "nctofdelhi" || n.includes("delhi")) return "Delhi";
  return Object.keys(DISTRICT_MAP).find((s) => normalizeName(s) === n) ||
    Object.keys(DISTRICT_MAP).find((s) => n.includes(normalizeName(s))) ||
    null;
}

function matchDistrictKey(districtList, rawDistrict) {
  const n = normalizeName(rawDistrict);
  if (!n) return null;
  return districtList.find((d) => normalizeName(d) === n) ||
    districtList.find((d) => n.includes(normalizeName(d)) || normalizeName(d).includes(n)) ||
    null;
}

function locateUserGps() {
  if (!navigator.geolocation) {
    showToast("Your browser does not support GPS location.", "error");
    return;
  }
  $("geoCoordsText").textContent = "Acquiring GPS location...";

  navigator.geolocation.getCurrentPosition(
    function (pos) {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      setCoordinates(lat, lng);
      if (pickerMapInstance && pickerMarker) {
        pickerMapInstance.setView([lat, lng], 15);
        pickerMarker.setLatLng([lat, lng]);
      }
      reverseGeocodeLocation(lat, lng);
    },
    function (err) {
      console.warn("GPS lookup error:", err.message);
      $("geoCoordsText").textContent = "Could not get GPS. Click on the map to set the pin.";
      showToast(
        err.code === 1 ? "Location permission was denied. Click on the map instead." : "Could not get your GPS location.",
        "error"
      );
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   5. VOICE-TO-TEXT (SPEECH RECOGNITION)
   ═══════════════════════════════════════════════════════════════════════════ */
function setVoiceUi(recording) {
  $("voiceIcon").textContent = recording ? "🔴" : "🎙️";
  $("voiceLabel").textContent = recording ? "Listening... (click to stop)" : "Voice Input";
  $("voiceBtn").classList.toggle("bg-red-600", recording);
  $("voiceBtn").classList.toggle("text-white", recording);
}

function toggleVoiceInput() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    showToast("Voice input needs Google Chrome or Microsoft Edge.", "error");
    return;
  }

  if (isRecordingVoice && speechRecognition) {
    speechRecognition.stop();
    return;
  }

  const complaintTA = $("complaintText");
  const baseText = complaintTA.value ? complaintTA.value.trimEnd() + " " : "";
  let finalText = "";

  speechRecognition = new SpeechRec();
  speechRecognition.continuous = true;
  speechRecognition.interimResults = true;
  speechRecognition.lang = "en-IN";

  speechRecognition.onstart = function () {
    isRecordingVoice = true;
    setVoiceUi(true);
  };

  // Keep final and in-progress words apart so text is not repeated.
  speechRecognition.onresult = function (event) {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; ++i) {
      const t = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalText += t + " ";
      else interim += t;
    }
    complaintTA.value = (baseText + finalText + interim).slice(0, 3000);
    $("charCount").textContent = complaintTA.value.length;
  };

  speechRecognition.onerror = function (event) {
    console.warn("Speech recognition error:", event.error);
    if (event.error === "not-allowed") showToast("Microphone permission was denied.", "error");
  };

  speechRecognition.onend = function () {
    isRecordingVoice = false;
    setVoiceUi(false);
    complaintTA.value = (baseText + finalText).trimEnd();
    $("charCount").textContent = complaintTA.value.length;
  };

  speechRecognition.start();
}

/* ═══════════════════════════════════════════════════════════════════════════
   6. AI SMART TRIAGE & AUTO-CLASSIFIER
   ═══════════════════════════════════════════════════════════════════════════ */
async function runAiTriage() {
  const text = $("complaintText").value.trim();
  const aiBadge = $("aiClassificationBadge");

  if (!text) {
    showToast("Type or speak your complaint first, then the AI can classify it.", "info");
    $("complaintText").focus();
    return;
  }

  const btn = $("aiTriageBtn");
  btn.disabled = true;
  try {
    const data = await apiFetch("/api/ai/classify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!data.success || !data.classification) throw new Error(data.message || "Classification failed.");

    const { ministry, category, priority, confidence, detectedKeywords } = data.classification;

    if (!detectedKeywords || detectedKeywords.length === 0) {
      aiBadge.textContent = "✨ No clear department keywords found. Please pick the department yourself.";
      aiBadge.classList.remove("hidden");
      return;
    }

    $("ministry").value = ministry;
    $("category").value = category;
    $("priority").value = priority;
    clearFieldError($("ministry"));
    updateRoutingPreview();

    const pct = Math.round((confidence || 0) * 100);
    aiBadge.textContent = `✨ Suggested: ${deptLabel(ministry)} • ${priority} priority • ${pct}% match (${detectedKeywords.slice(0, 4).join(", ")}). You can change these.`;
    aiBadge.classList.remove("hidden");
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   7. FORM SUBMISSION WITH FIELD VALIDATION
   ═══════════════════════════════════════════════════════════════════════════ */
function setFieldError(el, msg) {
  if (!el) return;
  el.classList.add("field-error");
  el.setAttribute("aria-invalid", "true");
  let note = el.parentElement.querySelector(".field-error-msg");
  if (!note) {
    note = document.createElement("p");
    note.className = "field-error-msg";
    el.insertAdjacentElement("afterend", note);
  }
  note.textContent = msg;
}

function clearFieldError(el) {
  if (!el) return;
  el.classList.remove("field-error");
  el.removeAttribute("aria-invalid");
  const note = el.parentElement.querySelector(".field-error-msg");
  if (note) note.remove();
}

function validateComplaintForm() {
  const errors = [];
  const v = (id) => $(id).value.trim();

  if (!v("fullName")) errors.push(["fullName", "Please enter your full name."]);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v("contactEmail")))
    errors.push(["contactEmail", "Please enter a valid email address for your receipt."]);
  const phone = v("contactPhone").replace(/\s/g, "");
  if (phone && !/^(\+91[\s-]?)?[6-9]\d{9}$/.test(phone))
    errors.push(["contactPhone", "Enter a valid 10-digit Indian mobile number, or leave it blank."]);
  if (!v("ministry")) errors.push(["ministry", "Please choose the department."]);
  if (!v("state")) errors.push(["state", "Please choose a state (or search the map to fill it)."]);
  if (!v("district")) errors.push(["district", "Please choose a district."]);
  if (v("complaintText").length < 15)
    errors.push(["complaintText", "Please describe the issue (at least 15 characters)."]);

  ["fullName", "contactEmail", "contactPhone", "ministry", "state", "district", "complaintText"].forEach((id) =>
    clearFieldError($(id))
  );
  errors.forEach(([id, msg]) => setFieldError($(id), msg));
  return errors;
}

async function handleComplaintSubmit(e) {
  e.preventDefault();
  const form = $("complaintForm");
  const submitBtn = $("submitBtn");

  const errors = validateComplaintForm();
  if (errors.length) {
    const first = $(errors[0][0]);
    first.scrollIntoView({ behavior: "smooth", block: "center" });
    first.focus({ preventScroll: true });
    showToast(errors.length === 1 ? errors[0][1] : `Please fix the ${errors.length} highlighted fields.`, "error");
    return;
  }

  submitBtn.disabled = true;
  $("submitBtnSpinner").classList.remove("hidden");
  $("submitBtnText").textContent = "Registering & dispatching...";

  try {
    const data = await apiFetch("/api/submit-complaint", { method: "POST", body: new FormData(form) });
    if (!data.success) throw new Error(data.message || "Failed to submit grievance.");

    const id = data.routing.complaintId;
    form.classList.add("hidden");
    $("successCard").classList.remove("hidden");
    $("successMsg").textContent = data.message;
    $("successComplaintId").textContent = id;
    $("successCard").scrollIntoView({ behavior: "smooth", block: "start" });
    $("btnTrackSuccess").onclick = function () {
      switchTab("track");
      quickTrack(id);
    };
    publicComplaintsCache = []; // refresh the map next time it opens
  } catch (err) {
    showToast(err.message, "error", 8000);
  } finally {
    submitBtn.disabled = false;
    $("submitBtnSpinner").classList.add("hidden");
    $("submitBtnText").textContent = "Submit Grievance & Dispatch Emails";
  }
}

function resetFormForNew() {
  const form = $("complaintForm");
  form.reset();
  form.classList.remove("hidden");
  $("successCard").classList.add("hidden");
  fillDistricts("");
  $("district").innerHTML = '<option value="" disabled selected>Select State first</option>';
  $("routingPreviewBox").classList.add("hidden");
  $("aiClassificationBadge").classList.add("hidden");
  $("charCount").textContent = "0";
  clearCoordinates();
  removeSelectedFile();
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ═══════════════════════════════════════════════════════════════════════════
   8. CITIZEN GRIEVANCE TRACKER
   ═══════════════════════════════════════════════════════════════════════════ */
function quickTrack(id) {
  $("trackInput").value = id;
  fetchAndRenderTracking(id);
}

function handleTrackSearch(e) {
  e.preventDefault();
  const id = $("trackInput").value.trim();
  if (id) fetchAndRenderTracking(id);
}

function setTrackMessage(msg) {
  const el = $("trackStatusMsg");
  el.textContent = msg || "";
  el.classList.toggle("hidden", !msg);
}

async function fetchAndRenderTracking(id) {
  const resultContainer = $("trackResultContainer");
  setTrackMessage("Looking up your grievance...");

  try {
    const data = await apiFetch(`/api/complaints/track/${encodeURIComponent(id)}`);
    if (!data.success || !data.complaint) {
      resultContainer.classList.add("hidden");
      setTrackMessage(data.message || "No grievance found with this reference ID.");
      return;
    }
    setTrackMessage("");
    currentTrackingComplaint = data.complaint;
    renderTrackingDetails(data.complaint, data.others || []);
    resultContainer.classList.remove("hidden");
  } catch (err) {
    resultContainer.classList.add("hidden");
    setTrackMessage(err.message);
  }
}

function renderTrackingDetails(c, others) {
  $("trackComplaintId").textContent = c.complaintId;
  $("trackCategory").textContent = c.category || "General Grievance";
  $("trackDistrictState").textContent = `${c.ward ? c.ward + ", " : ""}${c.district}, ${c.state} • Lodged: ${formatDateTime(c.createdAt)}`;
  $("trackDescription").textContent = c.complaintText || "";
  $("trackBadgeMinistry").textContent = deptLabel(c.ministry);
  $("trackBadgePriority").textContent = `${c.priority || "HIGH"} PRIORITY`;

  // Other complaints from the same email / phone
  const othersBox = $("trackOthersBox");
  if (others.length) {
    othersBox.innerHTML =
      `<span>Your other complaints:</span>` +
      others
        .map(
          (o) =>
            `<button type="button" class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 font-mono text-blue-300" data-id="${escapeHtml(o.complaintId)}">${escapeHtml(o.complaintId)} · ${escapeHtml(statusLabel(o.status))}</button>`
        )
        .join("");
    othersBox.querySelectorAll("button").forEach((b) => (b.onclick = () => quickTrack(b.dataset.id)));
    othersBox.classList.remove("hidden");
  } else {
    othersBox.classList.add("hidden");
  }

  // SLA badge
  const diffHours = Math.round((new Date(c.slaDeadline) - new Date()) / 3600000);
  const slaBadge = $("trackSlaBadge");
  const base = "px-3 py-1 rounded-full text-xs font-bold border flex items-center gap-1.5 ";
  if (c.status === "RESOLVED") {
    slaBadge.className = base + "bg-emerald-500/20 text-emerald-300 border-emerald-400/30";
    slaBadge.textContent = `✓ Resolved${c.resolvedAt ? " on " + formatDateTime(c.resolvedAt) : ""}`;
  } else if (diffHours < 0) {
    slaBadge.className = base + "bg-rose-500/20 text-rose-300 border-rose-400/30";
    slaBadge.textContent = `⚠️ SLA breached (${formatHours(-diffHours)} overdue)`;
  } else {
    slaBadge.className = base + "bg-amber-500/20 text-amber-300 border-amber-400/30";
    slaBadge.textContent = `⏳ ${formatHours(diffHours)} left in SLA`;
  }

  // 5-step pipeline
  const statusLevels = { SUBMITTED: 1, ACKNOWLEDGED: 2, ASSIGNED: 3, IN_PROGRESS: 4, RESOLVED: 5, REOPENED: 4 };
  const currentLvl = statusLevels[c.status] || 1;
  const nodeBase = "step-node w-9 h-9 rounded-full mx-auto flex items-center justify-center font-bold text-sm ";
  const labelBase = "text-[10px] sm:text-xs font-bold uppercase ";
  for (let i = 1; i <= 5; i++) {
    const node = document.querySelector(`#step${i} .step-node`);
    const label = document.querySelector(`#step${i} p`);
    if (i < currentLvl || (i === 5 && c.status === "RESOLVED")) {
      node.className = nodeBase + "completed";
      node.textContent = "✓";
      label.className = labelBase + "text-emerald-400";
    } else if (i === currentLvl) {
      node.className = nodeBase + "active";
      node.textContent = c.status === "REOPENED" ? "↻" : i;
      label.className = labelBase + (c.status === "REOPENED" ? "text-rose-400" : "text-blue-400");
    } else {
      node.className = nodeBase + "pending";
      node.textContent = i;
      label.className = labelBase + "text-slate-500";
    }
  }

  // Timeline (newest first)
  const listEl = $("trackTimelineList");
  const items = (c.timeline || []).slice().reverse();
  listEl.innerHTML = items.length
    ? items
        .map(
          (item) => `
      <div class="p-3 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1">
        <div class="flex items-center justify-between gap-2">
          <span class="font-bold text-blue-300">${escapeHtml(item.title)}</span>
          <span class="text-[10px] text-slate-500 whitespace-nowrap">${escapeHtml(formatDateTime(item.timestamp))}</span>
        </div>
        <p class="text-slate-300 leading-relaxed">${escapeHtml(item.description)}</p>
        ${item.officer ? `<p class="text-[10px] text-slate-500">— ${escapeHtml(item.officer)}</p>` : ""}
      </div>`
        )
        .join("")
    : `<p class="text-slate-500">No activity yet.</p>`;

  // Officer in charge
  const officerEl = $("trackOfficerInfo");
  officerEl.innerHTML = c.assignedOfficer
    ? `<p class="font-bold text-white text-sm">${escapeHtml(c.assignedOfficer.name)}</p>
       <p class="text-blue-300">${escapeHtml(c.assignedOfficer.designation)}</p>
       <p class="text-slate-400">${escapeHtml(c.assignedOfficer.department)}</p>`
    : `<p class="text-slate-500 italic">An officer has not been assigned yet.</p>`;

  // Photos: before & after
  const photoBox = (el, url, alt, emptyText) => {
    const safe = safeUploadUrl(url);
    el.innerHTML = safe
      ? `<a href="${safe}" target="_blank" rel="noopener"><img src="${safe}" alt="${alt}" class="w-full h-full object-cover rounded-xl" /></a>`
      : `<span class="text-xs text-slate-600">${emptyText}</span>`;
  };
  photoBox($("trackPhotoCitizen"), c.photo, "Citizen evidence", "No image attached");
  photoBox(
    $("trackPhotoResolution"),
    c.resolutionPhoto,
    "Resolution proof",
    c.status === "RESOLVED" ? "No proof photo uploaded" : "Pending resolution"
  );

  // Feedback: only possible once resolved
  const canGiveFeedback = c.status === "RESOLVED" && !c.feedback;
  $("feedbackNotReadyNote").classList.toggle("hidden", c.status === "RESOLVED" || !!c.feedback);
  $("feedbackFormContainer").classList.toggle("hidden", !canGiveFeedback);
  const recorded = $("feedbackRecordedBox");
  if (c.feedback) {
    recorded.classList.remove("hidden");
    const r = Math.max(1, Math.min(5, parseInt(c.feedback.rating, 10) || 0));
    recorded.innerHTML = `
      <p class="font-bold text-amber-300 text-sm">Your rating: ${"★".repeat(r)}${"☆".repeat(5 - r)} (${r}/5)</p>
      <p class="text-slate-300 mt-1">"${escapeHtml(c.feedback.comment || "Resolution approved.")}"</p>`;
  } else {
    recorded.classList.add("hidden");
  }
  if (canGiveFeedback) {
    $("feedbackComment").value = "";
    setStarRating(5);
  }
}

function formatHours(h) {
  if (h >= 48) return `${Math.round(h / 24)} days`;
  return `${h}h`;
}

function setStarRating(num) {
  $("feedbackRating").value = num;
  document.querySelectorAll("#starRatingGroup .star-btn").forEach((s, idx) => {
    s.style.opacity = idx < num ? "1" : "0.3";
    s.setAttribute("aria-pressed", idx < num ? "true" : "false");
  });
  const labels = ["1 / 5 Poor", "2 / 5 Fair", "3 / 5 Average", "4 / 5 Good", "5 / 5 Excellent"];
  $("starRatingLabel").textContent = labels[num - 1] || `${num}/5`;
}

async function sendFeedback(body, btn) {
  if (!currentTrackingComplaint) return;
  btn.disabled = true;
  try {
    const data = await apiFetch(`/api/complaints/${encodeURIComponent(currentTrackingComplaint.complaintId)}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!data.success) throw new Error(data.message || "Could not save your response.");
    showToast(data.message, "success");
    currentTrackingComplaint = data.complaint;
    renderTrackingDetails(data.complaint, []);
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

function handleFeedbackSubmit(e) {
  e.preventDefault();
  sendFeedback(
    { rating: parseInt($("feedbackRating").value, 10), comment: $("feedbackComment").value.trim(), reopen: false },
    $("feedbackSubmitBtn")
  );
}

function reopenTicket() {
  const reason = $("feedbackComment").value.trim();
  if (reason.length < 5) {
    setFieldError($("feedbackComment"), "Write what is still wrong in the box above, then click Reopen.");
    $("feedbackComment").focus();
    return;
  }
  clearFieldError($("feedbackComment"));
  sendFeedback({ comment: reason, reopen: true }, $("reopenBtn"));
}

function printReceipt() {
  if (!currentTrackingComplaint) return;
  const c = currentTrackingComplaint;
  $("printId").textContent = c.complaintId;
  $("printName").textContent = c.fullName;
  $("printEmail").textContent = c.contactEmail;
  $("printLocation").textContent = `${c.ward ? c.ward + ", " : ""}${c.district}, ${c.state}`;
  $("printDept").textContent = deptLabel(c.ministry).replace(/^\S+\s/, "");
  $("printStatus").textContent = `${statusLabel(c.status)} (lodged ${formatDateTime(c.createdAt)})`;
  $("printDesc").textContent = c.complaintText;
  window.print();
}

/* ═══════════════════════════════════════════════════════════════════════════
   9. CIVIC GIS MAP & "ME TOO" UPVOTING
   ═══════════════════════════════════════════════════════════════════════════ */
function renderMapLegend() {
  const legend = $("mapLegend");
  if (!legend) return;
  const dot = (color, label) =>
    `<span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-full inline-block border border-white/60" style="background:${color}"></span>${label}</span>`;
  legend.innerHTML =
    Object.values(DEPARTMENTS)
      .map((d) => dot(d.color, d.label.replace(/^\S+\s/, "")))
      .join("") + dot(RESOLVED_COLOR, "Resolved");
}

function initGisMap() {
  if (!leafletReady()) return;
  if (gisMapInstance) {
    gisMapInstance.invalidateSize();
    if (!publicComplaintsCache.length) loadPublicMapComplaints();
    return;
  }

  gisMapInstance = L.map("civicGisMap").setView([22.5, 78.9], 5);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "© OpenStreetMap",
  }).addTo(gisMapInstance);

  gisMarkersLayer = L.layerGroup().addTo(gisMapInstance);
  loadPublicMapComplaints();
}

async function loadPublicMapComplaints() {
  try {
    const data = await apiFetch("/api/complaints/public");
    if (data.success && data.complaints) {
      publicComplaintsCache = data.complaints;
      applyMapFilter();
    }
  } catch (err) {
    showToast("Could not load map data: " + err.message, "error");
  }
}

function renderGisMarkers(complaints) {
  if (!gisMarkersLayer || !gisMapInstance) return;
  gisMarkersLayer.clearLayers();
  let shown = 0;

  complaints.forEach((c) => {
    const lat = c.location && Number(c.location.lat);
    const lng = c.location && Number(c.location.lng);
    if (!lat || !lng) return;
    shown++;

    const resolved = c.status === "RESOLVED";
    const color = resolved ? RESOLVED_COLOR : (DEPARTMENTS[c.ministry] && DEPARTMENTS[c.ministry].color) || "#3b82f6";
    // Bigger dot for issues more people have backed
    const radius = Math.min(16, 7 + Math.log2((c.upvotes || 1) + 1) * 1.5);

    const marker = L.circleMarker([lat, lng], {
      radius,
      fillColor: color,
      color: "#ffffff",
      weight: 2,
      opacity: 1,
      fillOpacity: resolved ? 0.6 : 0.9,
    });

    const popup = document.createElement("div");
    popup.style.cssText = "font-family: Inter, sans-serif; min-width: 210px; color: #1e293b;";
    popup.innerHTML = `
      <div style="font-size: 11px; font-weight: bold; text-transform: uppercase; color: #64748b;">${escapeHtml(c.district)} • ${escapeHtml(deptLabel(c.ministry))}</div>
      <div style="font-size: 13px; font-weight: bold; margin: 4px 0;">${escapeHtml(c.category)}</div>
      <p style="font-size: 12px; color: #475569; margin: 4px 0 8px;">${escapeHtml(c.complaintText)}</p>
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; border-top: 1px solid #e2e8f0; padding-top: 6px;">
        <span style="font-size: 10px; font-weight: bold; color: ${resolved ? "#16a34a" : "#2563eb"};">${escapeHtml(statusLabel(c.status))}</span>
        <button type="button" class="upvote-btn" style="background: #2563eb; color: #fff; border: none; border-radius: 6px; padding: 4px 8px; font-size: 11px; cursor: pointer;" ${resolved ? "disabled" : ""}>
          👍 Me Too (<span class="upvote-count">${Number(c.upvotes) || 0}</span>)
        </button>
      </div>`;
    popup.querySelector(".upvote-btn").addEventListener("click", (e) => upvoteGrievance(c.complaintId, e.currentTarget));

    marker.bindPopup(popup);
    gisMarkersLayer.addLayer(marker);
  });

  $("mapCountLabel").textContent = `${shown} issue${shown === 1 ? "" : "s"} shown.`;
}

function applyMapFilter() {
  const f = currentMapFilter;
  const list =
    f === "ALL"
      ? publicComplaintsCache
      : f === "RESOLVED"
      ? publicComplaintsCache.filter((c) => c.status === "RESOLVED")
      : publicComplaintsCache.filter((c) => c.ministry === f);
  renderGisMarkers(list);
}

function filterMap(category, btn) {
  currentMapFilter = category;
  document.querySelectorAll(".map-filter-btn").forEach((b) => {
    b.classList.remove("bg-blue-600", "text-white", "shadow");
    b.classList.add("bg-slate-800");
  });
  if (btn) {
    btn.classList.remove("bg-slate-800");
    btn.classList.add("bg-blue-600", "text-white", "shadow");
  }
  applyMapFilter();
}

async function upvoteGrievance(id, btn) {
  if (btn) btn.disabled = true;
  try {
    const data = await apiFetch(`/api/complaints/${encodeURIComponent(id)}/upvote`, { method: "POST" });
    if (data.success) {
      showToast("Thanks! Your support has been added to this issue.", "success");
      const item = publicComplaintsCache.find((c) => c.complaintId === id);
      if (item) item.upvotes = data.upvotes;
      if (btn) btn.querySelector(".upvote-count").textContent = data.upvotes;
    } else {
      showToast(data.message || "You have already supported this issue.", "info");
    }
  } catch (err) {
    showToast(err.message, "error");
    if (btn) btn.disabled = false;
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   10. PUBLIC TRANSPARENCY & ANALYTICS
   ═══════════════════════════════════════════════════════════════════════════ */
async function loadAnalytics() {
  try {
    const data = await apiFetch("/api/analytics");
    if (!data.success || !data.analytics) throw new Error(data.message || "Analytics unavailable.");
    const a = data.analytics;

    $("statTotal").textContent = a.total;
    $("statResolutionRate").textContent = a.resolutionRate + "%";
    $("statAvgHours").textContent = a.avgResolutionHours == null ? "—" : formatHours(Math.round(a.avgResolutionHours));
    $("statSlaAdherence").textContent = a.slaAdherence + "%";
    $("statSlaDetail").textContent = `${a.slaBreached} of ${a.total} breached SLA`;

    // Status bar
    const statusCounts = [
      ["SUBMITTED", a.submitted],
      ["ACKNOWLEDGED", a.acknowledged],
      ["IN_PROGRESS", a.inProgress],
      ["REOPENED", a.reopened],
      ["RESOLVED", a.resolved],
    ];
    const total = Math.max(a.total, 1);
    $("analyticsStatusBar").innerHTML = statusCounts
      .filter(([, n]) => n > 0)
      .map(([s, n]) => `<div title="${statusLabel(s)}: ${n}" style="width:${(n / total) * 100}%;background:${STATUS_META[s].color}"></div>`)
      .join("");
    $("analyticsStatusLegend").innerHTML = statusCounts
      .map(
        ([s, n]) =>
          `<span class="flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full inline-block" style="background:${STATUS_META[s].color}"></span>${s === "ACKNOWLEDGED" ? "Acknowledged / Assigned" : statusLabel(s)}: <strong>${n}</strong></span>`
      )
      .join("");

    // Department bars, biggest first
    const entries = Object.entries(a.ministryCounts).sort((x, y) => y[1] - x[1]);
    $("analyticsMinistryBars").innerHTML = entries
      .map(([min, count]) => {
        const pct = Math.round((count / total) * 100);
        const color = (DEPARTMENTS[min] && DEPARTMENTS[min].color) || "#3b82f6";
        return `
        <div class="space-y-1.5">
          <div class="flex justify-between font-semibold">
            <span class="text-slate-200">${escapeHtml(deptLabel(min))}</span>
            <span class="text-slate-400">${count} ticket${count === 1 ? "" : "s"} (${pct}%)</span>
          </div>
          <div class="h-2 rounded-full bg-slate-800 overflow-hidden">
            <div class="h-full rounded-full transition-all duration-500" style="width:${pct}%;background-color:${color};"></div>
          </div>
        </div>`;
      })
      .join("");

    // District performance
    const districts = (a.districts || []).slice(0, 10);
    $("analyticsDistrictList").innerHTML = districts.length
      ? districts
          .map(
            (d) => `
        <div class="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
          <span class="font-medium text-slate-200">${escapeHtml(d.name)}</span>
          <span class="flex items-center gap-2 whitespace-nowrap">
            <span class="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-500/20 text-blue-300">${d.total} filed</span>
            <span class="px-2 py-0.5 rounded text-[11px] font-bold ${d.rate >= 50 ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"}">${d.rate}% resolved</span>
          </span>
        </div>`
          )
          .join("")
      : `<p class="text-slate-500">No complaints yet.</p>`;
  } catch (err) {
    showToast("Could not load analytics: " + err.message, "error");
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   11. AUTHORITY & OFFICER DASHBOARD (login required)
   ═══════════════════════════════════════════════════════════════════════════ */
function getAdminToken() {
  return sessionStorage.getItem("officerToken");
}

function adminHeaders() {
  return { Authorization: "Bearer " + getAdminToken() };
}

function showAdminView() {
  const loggedIn = !!getAdminToken();
  $("adminLoginCard").classList.toggle("hidden", loggedIn);
  $("adminDesk").classList.toggle("hidden", !loggedIn);
  if (loggedIn) {
    $("adminOfficerLabel").textContent = sessionStorage.getItem("officerName") || "Officer";
    loadAdminComplaints();
  } else {
    setTimeout(() => $("loginPassword").focus(), 50);
  }
}

function handleAuthFailure() {
  sessionStorage.removeItem("officerToken");
  showToast("Your officer session has ended. Please sign in again.", "info");
  showAdminView();
}

async function handleAdminLogin(e) {
  e.preventDefault();
  const btn = $("adminLoginBtn");
  const errEl = $("adminLoginError");
  errEl.classList.add("hidden");
  btn.disabled = true;
  btn.textContent = "Signing in...";
  try {
    const data = await apiFetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: $("loginPassword").value, officerName: $("loginOfficerName").value.trim() }),
    });
    if (!data.success) throw new Error(data.message || "Sign-in failed.");
    sessionStorage.setItem("officerToken", data.token);
    sessionStorage.setItem("officerName", data.officerName);
    $("loginPassword").value = "";
    showAdminView();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  } finally {
    btn.disabled = false;
    btn.textContent = "Sign in";
  }
}

function adminLogout() {
  sessionStorage.removeItem("officerToken");
  sessionStorage.removeItem("officerName");
  adminComplaintsCache = [];
  $("adminComplaintsTableBody").innerHTML = "";
  showAdminView();
}

function adminQueryString() {
  const p = new URLSearchParams({
    status: $("adminFilterStatus").value || "ALL",
    ministry: $("adminFilterMinistry").value || "ALL",
    priority: $("adminFilterPriority").value || "ALL",
    search: $("adminSearchInput").value.trim(),
  });
  return p.toString();
}

async function loadAdminComplaints() {
  if (!getAdminToken()) return showAdminView();
  const tbody = $("adminComplaintsTableBody");
  if (!adminComplaintsCache.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-4 text-center text-slate-500">Loading complaints...</td></tr>`;
  }
  try {
    const data = await apiFetch(`/api/admin/complaints?${adminQueryString()}`, { headers: adminHeaders() });
    if (data._status === 401) return handleAuthFailure();
    if (!data.success) throw new Error(data.message || "Could not load complaints.");
    adminComplaintsCache = data.complaints;
    renderAdminSummary(data.complaints);
    renderAdminTable(data.complaints);
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-4 text-center text-rose-300">${escapeHtml(err.message)}</td></tr>`;
  }
}

const debouncedAdminLoad = debounce(loadAdminComplaints, 300);

function isOverdue(c) {
  return c.status !== "RESOLVED" && new Date(c.slaDeadline) < new Date();
}

function renderAdminSummary(list) {
  const count = (fn) => list.filter(fn).length;
  const tiles = [
    ["New", count((c) => c.status === "SUBMITTED" || c.status === "REOPENED"), "text-blue-300"],
    ["Being handled", count((c) => ["ACKNOWLEDGED", "ASSIGNED", "IN_PROGRESS"].includes(c.status)), "text-amber-300"],
    ["Resolved", count((c) => c.status === "RESOLVED"), "text-emerald-300"],
    ["Urgent open", count((c) => c.priority === "URGENT" && c.status !== "RESOLVED"), "text-rose-300"],
    ["SLA overdue", count(isOverdue), "text-rose-400"],
  ];
  $("adminSummary").innerHTML = tiles
    .map(
      ([label, n, color]) => `
    <div class="rounded-xl bg-slate-900/60 border border-slate-800 p-3">
      <p class="text-2xl font-black ${color}">${n}</p>
      <p class="text-[11px] text-slate-400 uppercase font-semibold">${label}</p>
    </div>`
    )
    .join("");
}

function renderAdminTable(complaints) {
  const tbody = $("adminComplaintsTableBody");

  if (complaints.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="p-4 text-center text-slate-500">No complaints match these filters.</td></tr>`;
    return;
  }

  tbody.innerHTML = complaints
    .map((c) => {
      const pColor =
        c.priority === "URGENT" ? "text-rose-400 font-bold" : c.priority === "HIGH" ? "text-amber-400 font-semibold" : "text-slate-400";
      const sBadge = (STATUS_META[c.status] && STATUS_META[c.status].badge) || "bg-slate-500/20 text-slate-300 border-slate-400/30";
      const overdue = isOverdue(c);
      return `
      <tr class="hover:bg-slate-900/40 transition">
        <td class="p-3.5">
          <p class="font-mono font-bold text-blue-400">${escapeHtml(c.complaintId)}</p>
          <p class="text-[11px] text-slate-500">${escapeHtml(formatDateTime(c.createdAt))}</p>
        </td>
        <td class="p-3.5">
          <p class="font-semibold text-slate-200">${escapeHtml(c.fullName)}</p>
          <p class="text-[11px] text-slate-500">${escapeHtml(c.contactEmail)}</p>
          ${c.contactPhone ? `<p class="text-[11px] text-slate-500">${escapeHtml(c.contactPhone)}</p>` : ""}
        </td>
        <td class="p-3.5">
          <p class="text-slate-200">${escapeHtml(deptLabel(c.ministry))}</p>
          <p class="text-[11px] text-slate-500">${escapeHtml(c.ward ? c.ward + ", " : "")}${escapeHtml(c.district)}, ${escapeHtml(c.state)}</p>
        </td>
        <td class="p-3.5 ${pColor}">${escapeHtml(c.priority || "NORMAL")}</td>
        <td class="p-3.5">
          <span class="px-2 py-0.5 rounded text-[11px] font-bold border ${sBadge}">${escapeHtml(statusLabel(c.status))}</span>
          ${overdue ? `<p class="text-[10px] text-rose-400 font-semibold mt-1">⚠ SLA overdue</p>` : ""}
          ${c.upvotes > 1 ? `<p class="text-[10px] text-slate-500 mt-1">👍 ${Number(c.upvotes)} supporters</p>` : ""}
        </td>
        <td class="p-3.5 text-right">
          <button type="button" data-id="${escapeHtml(c.complaintId)}" class="admin-update-btn px-3 py-1.5 rounded-lg bg-blue-600/30 hover:bg-blue-600/50 text-blue-300 border border-blue-400/40 font-semibold transition">
            Update
          </button>
        </td>
      </tr>`;
    })
    .join("");

  tbody.querySelectorAll(".admin-update-btn").forEach((b) => (b.onclick = () => openOfficerModal(b.dataset.id)));
}

function openOfficerModal(id) {
  const c = adminComplaintsCache.find((x) => x.complaintId === id);
  if (!c) return;
  $("modalComplaintId").value = id;
  $("modalComplaintLabel").textContent = `${c.complaintId} · ${deptLabel(c.ministry)} · ${c.district}`;
  $("modalComplaintText").textContent = c.complaintText;

  // Suggest the next logical step
  const next = { SUBMITTED: "ACKNOWLEDGED", REOPENED: "IN_PROGRESS", ACKNOWLEDGED: "ASSIGNED", ASSIGNED: "IN_PROGRESS" };
  $("modalStatusSelect").value = next[c.status] || c.status;
  $("modalPrioritySelect").value = c.priority || "HIGH";
  $("modalOfficerName").value = c.assignedOfficer ? c.assignedOfficer.name : "";
  $("modalOfficerDesig").value = c.assignedOfficer ? c.assignedOfficer.designation : "";
  $("modalRemarks").value = "";
  $("modalProofPhoto").value = "";

  $("officerModal").classList.remove("hidden");
  setTimeout(() => $("modalStatusSelect").focus(), 50);
}

function closeOfficerModal() {
  $("officerModal").classList.add("hidden");
}

async function handleOfficerUpdate(e) {
  e.preventDefault();
  const id = $("modalComplaintId").value;
  const submitBtn = $("modalSubmitBtn");
  const status = $("modalStatusSelect").value;

  const photoFile = $("modalProofPhoto").files[0];
  if (photoFile && !validatePhoto(photoFile)) return;
  if (status === "RESOLVED" && !$("modalRemarks").value.trim()) {
    setFieldError($("modalRemarks"), "Please describe what was done before marking it resolved.");
    $("modalRemarks").focus();
    return;
  }
  clearFieldError($("modalRemarks"));

  const formData = new FormData();
  formData.append("status", status);
  formData.append("priority", $("modalPrioritySelect").value);
  formData.append("officerName", $("modalOfficerName").value.trim());
  formData.append("officerDesignation", $("modalOfficerDesig").value.trim());
  formData.append("remarks", $("modalRemarks").value.trim());
  if (photoFile) formData.append("resolutionPhoto", photoFile);

  submitBtn.disabled = true;
  submitBtn.textContent = "Saving...";

  try {
    const data = await apiFetch(`/api/admin/complaints/${encodeURIComponent(id)}/update`, {
      method: "POST",
      headers: adminHeaders(),
      body: formData,
    });
    if (data._status === 401) {
      closeOfficerModal();
      return handleAuthFailure();
    }
    if (!data.success) throw new Error(data.message || "Failed to update complaint.");
    showToast(data.message, "success");
    closeOfficerModal();
    loadAdminComplaints();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = "Save & Notify Citizen";
  }
}

async function exportAdminCsv() {
  try {
    const res = await fetch(`/api/admin/export.csv?${adminQueryString()}`, { headers: adminHeaders() });
    if (res.status === 401) return handleAuthFailure();
    if (!res.ok) throw new Error("Export failed.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `grievances-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    showToast(err.message, "error");
  }
}
