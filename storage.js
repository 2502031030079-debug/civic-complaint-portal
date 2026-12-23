"use strict";

const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");
const COMPLAINTS_FILE = path.join(DATA_DIR, "complaints.json");

// ─── Shared constants (also used by server.js for validation) ───────────────
const MINISTRIES = [
  "municipality", "police", "health", "education", "forest", "electricity",
  "water_resources", "transport", "food_civil_supplies", "women_child", "revenue",
];
const PRIORITIES = ["URGENT", "HIGH", "MEDIUM"];
const STATUSES = ["SUBMITTED", "ACKNOWLEDGED", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "REOPENED"];
const SLA_HOURS = { URGENT: 24, HIGH: 48, MEDIUM: 72 };

// Ensure data directory and file exist
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(COMPLAINTS_FILE)) {
  // Fresh copy of the project: start from the demo data if it is there.
  const SAMPLE_FILE = path.join(DATA_DIR, "complaints.sample.json");
  if (fs.existsSync(SAMPLE_FILE)) {
    fs.copyFileSync(SAMPLE_FILE, COMPLAINTS_FILE);
  } else {
    fs.writeFileSync(COMPLAINTS_FILE, JSON.stringify([], null, 2), "utf8");
  }
}

function readComplaints() {
  try {
    const raw = fs.readFileSync(COMPLAINTS_FILE, "utf8");
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list : [];
  } catch (err) {
    console.error("[Storage] Read error:", err.message);
    return [];
  }
}

/**
 * Write atomically: write a temp file, then rename over the real one, so a
 * crash mid-write can never leave a half-written (corrupt) complaints.json.
 */
function writeComplaints(complaints) {
  const tmp = COMPLAINTS_FILE + ".tmp";
  try {
    fs.writeFileSync(tmp, JSON.stringify(complaints, null, 2), "utf8");
    fs.renameSync(tmp, COMPLAINTS_FILE);
    return true;
  } catch (err) {
    console.error("[Storage] Write error:", err.message);
    return false;
  }
}

function findIndexById(complaints, complaintId) {
  const target = String(complaintId || "").trim().toUpperCase();
  return complaints.findIndex((c) => String(c.complaintId).toUpperCase() === target);
}

// ─── Record shaping (never leak internal fields) ────────────────────────────

/** Full record for the citizen / officer, minus internal tracking data. */
function toCitizenRecord(c) {
  if (!c) return null;
  const { upvoters, clientIp, ...rest } = c;
  return rest;
}

/** Anonymous record for the public map: no name, email or phone. */
function toPublicRecord(c) {
  const text = c.complaintText || "";
  return {
    complaintId: c.complaintId,
    ministry: c.ministry,
    category: c.category,
    status: c.status,
    priority: c.priority,
    state: c.state,
    district: c.district,
    ward: c.ward,
    location: c.location,
    complaintText: text.length > 120 ? text.substring(0, 117) + "..." : text,
    createdAt: c.createdAt,
    upvotes: c.upvotes || 0,
    photo: c.photo,
    resolutionPhoto: c.resolutionPhoto,
  };
}

/**
 * Creates and persists a new complaint
 */
function createComplaint(data) {
  const complaints = readComplaints();
  const now = new Date();

  const priority = PRIORITIES.includes(data.priority) ? data.priority : "HIGH";
  const slaHours = SLA_HOURS[priority];
  const slaDeadline = new Date(now.getTime() + slaHours * 60 * 60 * 1000).toISOString();

  const record = {
    complaintId: data.complaintId,
    fullName: data.fullName,
    contactEmail: data.contactEmail,
    contactPhone: data.contactPhone || "",
    ministry: data.ministry,
    category: data.category || "General Grievance",
    state: data.state,
    district: data.district,
    ward: data.ward || `${data.district} Ward`,
    location: data.location || {
      lat: null,
      lng: null,
      address: `${data.district}, ${data.state}`,
    },
    complaintText: data.complaintText,
    priority,
    status: "SUBMITTED",
    slaHours,
    createdAt: now.toISOString(),
    slaDeadline,
    resolvedAt: null,
    photo: data.photo || null,
    resolutionPhoto: null,
    assignedOfficer: null,
    timeline: [
      {
        status: "SUBMITTED",
        title: "Grievance Lodged & Dispatched",
        description: `Dispatched to ${data.district} ${String(data.ministry).toUpperCase()} with State & Central CC.`,
        timestamp: now.toISOString(),
      },
    ],
    upvotes: 1,
    upvoters: [data.clientIp || "127.0.0.1"],
    feedback: null,
    emailDelivery: data.emailDelivery || null,
  };

  complaints.unshift(record);
  writeComplaints(complaints);
  return record;
}

/** Saves how the dispatch e-mails went, once sending has finished. */
function setEmailDelivery(complaintId, delivery) {
  const complaints = readComplaints();
  const idx = findIndexById(complaints, complaintId);
  if (idx === -1) return null;
  complaints[idx].emailDelivery = delivery;
  writeComplaints(complaints);
  return complaints[idx];
}

/**
 * Lookup by reference ID, registered email or mobile number.
 * Returns { complaint, others } where `others` lists the IDs of any other
 * complaints filed with the same email / phone (newest first).
 */
function findComplaints(query) {
  const complaints = readComplaints();
  const raw = String(query || "").trim();
  if (!raw) return { complaint: null, others: [] };

  const upper = raw.toUpperCase();
  const lower = raw.toLowerCase();
  const digits = raw.replace(/\D/g, "");

  const byId = complaints.find((c) => String(c.complaintId).toUpperCase() === upper);
  if (byId) return { complaint: byId, others: [] };

  const matches = complaints.filter(
    (c) =>
      (c.contactEmail && c.contactEmail.toLowerCase() === lower) ||
      (digits.length >= 10 && c.contactPhone && c.contactPhone.replace(/\D/g, "").endsWith(digits.slice(-10)))
  );
  matches.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return {
    complaint: matches[0] || null,
    others: matches.slice(1).map((c) => ({ complaintId: c.complaintId, status: c.status, category: c.category })),
  };
}

/**
 * Filter complaints for Admin / Officer view
 */
function getAllComplaints(filters = {}) {
  let list = readComplaints();

  if (filters.status && filters.status !== "ALL") {
    list = list.filter((c) => c.status === filters.status);
  }
  if (filters.ministry && filters.ministry !== "ALL") {
    list = list.filter((c) => c.ministry === filters.ministry);
  }
  if (filters.district && filters.district !== "ALL") {
    list = list.filter((c) => (c.district || "").toLowerCase() === filters.district.toLowerCase());
  }
  if (filters.state && filters.state !== "ALL") {
    list = list.filter((c) => (c.state || "").toLowerCase() === filters.state.toLowerCase());
  }
  if (filters.priority && filters.priority !== "ALL") {
    list = list.filter((c) => c.priority === filters.priority);
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    list = list.filter(
      (c) =>
        (c.complaintId || "").toLowerCase().includes(q) ||
        (c.fullName || "").toLowerCase().includes(q) ||
        (c.contactEmail || "").toLowerCase().includes(q) ||
        (c.complaintText || "").toLowerCase().includes(q) ||
        (c.district || "").toLowerCase().includes(q) ||
        (c.location && c.location.address && c.location.address.toLowerCase().includes(q))
    );
  }

  return list.map(toCitizenRecord);
}

/**
 * Update complaint status, assign officer, add notes, and attach resolution proof
 */
function updateComplaintStatus(complaintId, updates) {
  const complaints = readComplaints();
  const idx = findIndexById(complaints, complaintId);
  if (idx === -1) return null;

  const complaint = complaints[idx];
  const now = new Date().toISOString();
  if (!Array.isArray(complaint.timeline)) complaint.timeline = [];

  const statusChanged = updates.status && updates.status !== complaint.status;

  if (statusChanged) {
    complaint.status = updates.status;
    complaint.timeline.push({
      status: updates.status,
      title: `Status updated to ${updates.status.replace(/_/g, " ")}`,
      description: updates.remarks || `Action taken by ${updates.officerName || "Municipal Authority"}.`,
      timestamp: now,
      officer: updates.officerName || null,
    });

    if (updates.status === "RESOLVED") {
      complaint.resolvedAt = now;
    } else {
      complaint.resolvedAt = null;
    }
  } else if (updates.remarks) {
    // Same status, but the officer added a note: keep it in the log.
    complaint.timeline.push({
      status: complaint.status,
      title: "Officer Remark Added",
      description: updates.remarks,
      timestamp: now,
      officer: updates.officerName || null,
    });
  }

  if (updates.assignedOfficer) {
    const prev = complaint.assignedOfficer;
    complaint.assignedOfficer = updates.assignedOfficer;
    if (!prev || prev.name !== updates.assignedOfficer.name) {
      complaint.timeline.push({
        status: complaint.status,
        title: "Officer Assigned",
        description: `${updates.assignedOfficer.name} (${updates.assignedOfficer.designation}) is now in charge.`,
        timestamp: now,
        officer: updates.assignedOfficer.name,
      });
    }
  }

  if (updates.resolutionPhoto) {
    complaint.resolutionPhoto = updates.resolutionPhoto;
  }

  if (updates.priority && PRIORITIES.includes(updates.priority) && updates.priority !== complaint.priority) {
    complaint.priority = updates.priority;
    complaint.slaHours = SLA_HOURS[updates.priority];
    complaint.slaDeadline = new Date(
      new Date(complaint.createdAt).getTime() + complaint.slaHours * 3600 * 1000
    ).toISOString();
  }

  complaint.updatedAt = now;
  complaints[idx] = complaint;
  writeComplaints(complaints);
  return complaint;
}

/**
 * Citizen feedback / rating or reopen.
 * Returns { error } when the action is not allowed in the current state.
 */
function addFeedback(complaintId, feedbackData) {
  const complaints = readComplaints();
  const idx = findIndexById(complaints, complaintId);
  if (idx === -1) return null;

  const complaint = complaints[idx];
  const now = new Date().toISOString();

  if (complaint.status !== "RESOLVED") {
    return { error: "Feedback and reopening are only available once the grievance is marked resolved." };
  }

  if (feedbackData.reopen) {
    complaint.status = "REOPENED";
    complaint.resolvedAt = null;
    complaint.feedback = null;
    // Give the department a fresh SLA window from now.
    complaint.slaDeadline = new Date(Date.now() + (complaint.slaHours || 48) * 3600 * 1000).toISOString();
    complaint.timeline.push({
      status: "REOPENED",
      title: "Grievance Reopened by Citizen",
      description: feedbackData.comment || "Citizen reported that the resolution was unsatisfactory.",
      timestamp: now,
    });
  } else {
    if (complaint.feedback) {
      return { error: "Feedback has already been recorded for this grievance." };
    }
    complaint.feedback = {
      rating: feedbackData.rating,
      comment: feedbackData.comment || "",
      submittedAt: now,
    };
    complaint.timeline.push({
      status: "FEEDBACK_RECEIVED",
      title: `Citizen Rating: ${feedbackData.rating} / 5 ⭐`,
      description: feedbackData.comment || "Citizen provided resolution satisfaction feedback.",
      timestamp: now,
    });
  }

  complaints[idx] = complaint;
  writeComplaints(complaints);
  return { complaint };
}

/**
 * Upvote / "Me Too" support
 */
function upvoteComplaint(complaintId, clientIp) {
  const complaints = readComplaints();
  const idx = findIndexById(complaints, complaintId);
  if (idx === -1) return null;

  const complaint = complaints[idx];
  if (!complaint.upvoters) complaint.upvoters = [];

  if (complaint.upvoters.includes(clientIp)) {
    return { success: false, message: "You have already supported this grievance.", upvotes: complaint.upvotes };
  }

  complaint.upvoters.push(clientIp);
  complaint.upvotes = (complaint.upvotes || 0) + 1;

  complaints[idx] = complaint;
  writeComplaints(complaints);
  return { success: true, upvotes: complaint.upvotes };
}

/**
 * Get sanitized public list for GIS map
 */
function getPublicComplaints() {
  return readComplaints().map(toPublicRecord);
}

/** When the complaint was resolved: resolvedAt, else the last RESOLVED timeline entry. */
function resolvedTime(c) {
  if (c.resolvedAt) return new Date(c.resolvedAt);
  const entries = (c.timeline || []).filter((t) => t.status === "RESOLVED");
  return entries.length ? new Date(entries[entries.length - 1].timestamp) : null;
}

/**
 * Compute real-time analytics (all numbers come from the stored data)
 */
function getAnalyticsSummary() {
  const complaints = readComplaints();
  const now = new Date();
  const total = complaints.length;

  const count = (fn) => complaints.filter(fn).length;
  const resolved = count((c) => c.status === "RESOLVED");
  const inProgress = count((c) => c.status === "IN_PROGRESS");
  const acknowledged = count((c) => c.status === "ACKNOWLEDGED" || c.status === "ASSIGNED");
  const submitted = count((c) => c.status === "SUBMITTED");
  const reopened = count((c) => c.status === "REOPENED");

  const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;

  const ministryCounts = {};
  MINISTRIES.forEach((m) => (ministryCounts[m] = 0));
  complaints.forEach((c) => {
    if (ministryCounts[c.ministry] !== undefined) ministryCounts[c.ministry]++;
  });

  const priorityCounts = { URGENT: 0, HIGH: 0, MEDIUM: 0 };
  complaints.forEach((c) => {
    if (priorityCounts[c.priority] !== undefined) priorityCounts[c.priority]++;
  });

  // District performance: volume + resolved count, busiest first
  const districtMap = {};
  complaints.forEach((c) => {
    const key = `${c.district} (${c.state})`;
    if (!districtMap[key]) districtMap[key] = { name: key, total: 0, resolved: 0 };
    districtMap[key].total++;
    if (c.status === "RESOLVED") districtMap[key].resolved++;
  });
  const districts = Object.values(districtMap)
    .map((d) => ({ ...d, rate: Math.round((d.resolved / d.total) * 100) }))
    .sort((a, b) => b.total - a.total || b.rate - a.rate);

  // SLA: a complaint is "within SLA" if it was resolved before its deadline,
  // or is still open and its deadline has not passed.
  let slaBreached = 0;
  let resolutionHoursSum = 0;
  let resolutionSamples = 0;
  complaints.forEach((c) => {
    const deadline = new Date(c.slaDeadline);
    const doneAt = c.status === "RESOLVED" ? resolvedTime(c) : null;
    if (doneAt) {
      if (doneAt > deadline) slaBreached++;
      const hrs = (doneAt - new Date(c.createdAt)) / 3600000;
      if (hrs >= 0) {
        resolutionHoursSum += hrs;
        resolutionSamples++;
      }
    } else if (c.status !== "RESOLVED" && deadline < now) {
      slaBreached++;
    }
  });
  const slaWithin = total - slaBreached;
  const slaAdherence = total > 0 ? Math.round((slaWithin / total) * 100) : 100;
  const avgResolutionHours = resolutionSamples
    ? Math.round((resolutionHoursSum / resolutionSamples) * 10) / 10
    : null;

  return {
    total,
    resolved,
    inProgress,
    acknowledged,
    submitted,
    reopened,
    open: total - resolved,
    resolutionRate,
    ministryCounts,
    priorityCounts,
    districts,
    slaBreached,
    slaWithin,
    slaAdherence,
    avgResolutionHours,
  };
}

/**
 * Rule-based keyword classification engine supporting 11 departments
 */
function classifyComplaintText(text) {
  if (!text || typeof text !== "string") {
    return { ministry: "municipality", category: "General Civic Grievance", priority: "MEDIUM", slaHours: 72, confidence: 0, detectedKeywords: [] };
  }

  const lower = text.toLowerCase();

  const deptKeywords = {
    police: ["theft", "stolen", "robbery", "harassment", "assault", "violence", "drugs", "illegal parking", "traffic jam", "accident", "speeding", "noise pollution", "loudspeaker", "fighting", "scam", "threat", "police", "patrolling", "crime", "chain snatching", "eve teasing"],
    health: ["garbage", "trash", "waste", "drainage", "sewage", "gutter", "water contamination", "dirty water", "mosquito", "dengue", "malaria", "stray dog", "animal carcass", "epidemic", "foul smell", "hospital", "clinic", "food safety", "sanitation", "dump"],
    education: ["school", "teacher", "class", "exam", "mid-day meal", "midday meal", "books", "uniform", "college", "fees", "student", "admission", "blackboard", "principal", "education", "classroom", "scholarship"],
    forest: ["forest", "tree", "trees", "cutting trees", "wildlife", "animal attack", "leopard", "snake", "tiger", "national park", "timber", "logging", "jungle", "greenery", "wild animal", "pollution", "air quality", "smog", "flora", "deforestation"],
    electricity: ["power cut", "blackout", "load shedding", "electricity", "transformer", "voltage", "meter", "electric bill", "power supply", "wire", "spark", "current", "dangling wire", "electric pole"],
    water_resources: ["canal", "irrigation", "dam", "borewell", "water shortage", "water crisis", "groundwater", "water tank", "pipeline burst", "drinking water", "jal", "jal shakti"],
    transport: ["bus", "rto", "driving license", "conductor", "highway", "toll", "overcharging", "bus stand", "public transport", "speed limit", "challan", "bus route"],
    food_civil_supplies: ["ration", "pds", "ration card", "food grains", "wheat", "rice", "ration shop", "dealer", "adulteration", "black marketing", "kerosene", "fair price", "quota"],
    women_child: ["child labor", "child labour", "anganwadi", "maternity", "domestic violence", "posh", "child safety", "orphan", "nutrition", "women safety", "dowry", "helpline"],
    revenue: ["land", "patwari", "mutation", "7/12", "registry", "property tax", "tehsildar", "land dispute", "khasra", "khatauni", "stamp duty", "land record"],
    municipality: ["pothole", "road", "streetlight", "street light", "dark street", "footpath", "sidewalk", "water pipeline", "leakage", "water supply", "water cut", "building violation", "illegal construction", "encroachment", "tree fall", "park", "garden", "bridge", "manhole"],
  };

  // Whole-word matching (plus common endings) so "spark" matches "sparking"
  // but "class" does not match "classic".
  const hasWord = (k) =>
    new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(s|es|ed|d|ing|ers?)?([^a-z0-9]|$)`).test(lower);

  let maxDept = "municipality";
  let maxScore = 0;
  let totalScore = 0;
  for (const [dept, kws] of Object.entries(deptKeywords)) {
    // Multi-word phrases are stronger evidence than single words.
    const score = kws.reduce((s, k) => s + (hasWord(k) ? (k.includes(" ") ? 3 : 2) : 0), 0);
    totalScore += score;
    if (score > maxScore) {
      maxScore = score;
      maxDept = dept;
    }
  }

  const urgentKeywords = ["danger", "dangerous", "emergency", "fatal", "accident", "burst", "fire", "immediate", "hazard", "threat", "contamination", "severe", "critical", "bleeding", "collapse", "spark", "blast", "electrocution", "injured"];
  const isUrgent = urgentKeywords.some(hasWord);

  const priority = isUrgent ? "URGENT" : maxScore > 0 ? "HIGH" : "MEDIUM";

  const categoryMap = {
    education: "School Facilities & Academic Administration",
    forest: "Forest Protection & Wildlife Conservation",
    electricity: "Power Distribution & Electrical Maintenance",
    water_resources: "Drinking Water Supply & Irrigation",
    transport: "Public Transport & Highway Services",
    food_civil_supplies: "PDS Ration & Consumer Supplies",
    women_child: "Women Safety & Child Welfare",
    revenue: "Land Records & Revenue Administration",
    police: "Public Safety & Law Enforcement",
    health: "Public Health & Waste Management",
    municipality: "Roads, Streetlights & Municipal Services",
  };

  return {
    ministry: maxDept,
    category: maxScore > 0 ? categoryMap[maxDept] : "General Civic Grievance",
    priority,
    slaHours: SLA_HOURS[priority],
    // Share of all keyword evidence that points at the chosen department.
    confidence: totalScore > 0 ? Math.round((maxScore / totalScore) * 100) / 100 : 0,
    detectedKeywords: deptKeywords[maxDept].filter(hasWord),
  };
}

module.exports = {
  MINISTRIES,
  PRIORITIES,
  STATUSES,
  SLA_HOURS,
  createComplaint,
  setEmailDelivery,
  findComplaints,
  getAllComplaints,
  updateComplaintStatus,
  addFeedback,
  upvoteComplaint,
  getPublicComplaints,
  getAnalyticsSummary,
  classifyComplaintText,
  toCitizenRecord,
};
