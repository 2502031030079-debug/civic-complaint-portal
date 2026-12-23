"use strict";

const express    = require("express");
const multer     = require("multer");
const nodemailer = require("nodemailer");
const dotenv     = require("dotenv");
const path       = require("path");
const fs         = require("fs");
const crypto     = require("crypto");
const storage    = require("./storage");

// ─── 1. Boot environment variables ──────────────────────────────────────────
dotenv.config();

// ─── 2. Application bootstrap ───────────────────────────────────────────────
const app  = express();
const PORT = process.env.PORT || 3000;

// EMAIL_ENABLED=false turns off all outgoing e-mail (safe for demos/testing).
const EMAIL_ENABLED =
  process.env.EMAIL_ENABLED !== "false" && !!process.env.SMTP_USER && !!process.env.SMTP_PASS;

app.set("trust proxy", "loopback");
app.disable("x-powered-by");

// Basic security headers
app.use(function (req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "geolocation=(self), microphone=(self), camera=()");
  next();
});

// Serve static frontend from /public and uploads from /uploads
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(path.join(__dirname, "uploads"), {
  setHeaders: (res) => res.setHeader("Content-Disposition", "inline"),
}));
app.use(express.urlencoded({ extended: true, limit: "100kb" }));
app.use(express.json({ limit: "100kb" }));

// ─── 2b. Simple in-memory rate limiter ──────────────────────────────────────
function rateLimit({ windowMs, max, message }) {
  const hits = new Map();
  return function (req, res, next) {
    const key = req.ip || "unknown";
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now - entry.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
      return next();
    }
    entry.count++;
    if (entry.count > max) {
      if (req.file) removeFile(req.file.path);
      return res.status(429).json({ success: false, message });
    }
    next();
  };
}

const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many complaints from this device. Please wait 15 minutes and try again.",
});
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: "Too many login attempts. Please wait 15 minutes and try again.",
});

// ─── 2c. Officer authentication (signed, expiring token) ────────────────────
let ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
let adminPasswordGenerated = false;
if (!ADMIN_PASSWORD) {
  ADMIN_PASSWORD = crypto.randomBytes(9).toString("base64url");
  adminPasswordGenerated = true;
}
const TOKEN_SECRET = process.env.TOKEN_SECRET || crypto.randomBytes(32).toString("hex");
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

function signToken(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", TOKEN_SECRET).update(body).digest("base64url");
  const a = Buffer.from(sig || "");
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function requireOfficer(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  const payload = verifyToken(token);
  if (!payload) {
    if (req.file) removeFile(req.file.path);
    return res.status(401).json({ success: false, message: "Officer login required." });
  }
  req.officer = payload;
  next();
}

// ─── 2d. Validation helpers ─────────────────────────────────────────────────
function removeFile(p) {
  if (p) fs.unlink(p, () => {});
}

function clean(value, max) {
  return String(value == null ? "" : value).trim().slice(0, max);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^(\+91[\s-]?)?[6-9]\d{9}$/;

// ─── 3. Multer — upload interceptor ─────────────────────────────────────────
const multerStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, "uploads");
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniquePrefix = Date.now() + "-" + crypto.randomBytes(5).toString("hex");
    const ext = path.extname(file.originalname).toLowerCase();
    const base = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9\-_]/g, "_").slice(0, 60);
    cb(null, `${uniquePrefix}-${base}${ext}`);
  },
});

const ALLOWED_IMAGE_TYPES = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png":  [".png"],
  "image/webp": [".webp"],
};

const fileFilter = function (req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  const allowedExts = ALLOWED_IMAGE_TYPES[file.mimetype];
  if (allowedExts && allowedExts.includes(ext)) {
    cb(null, true);
  } else {
    cb(
      new multer.MulterError(
        "LIMIT_UNEXPECTED_FILE",
        "Only JPEG, PNG, and WebP image files are accepted."
      ),
      false
    );
  }
};

const upload = multer({
  storage:    multerStorage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB ceiling
    files: 1,
  },
});

// ─── 4. Nodemailer transporter (created once, reused) ───────────────────────
let transporter = null;
function getTransporter() {
  if (!EMAIL_ENABLED) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host:   process.env.SMTP_HOST || "smtp.gmail.com",
      port:   parseInt(process.env.SMTP_PORT || "587", 10),
      secure: process.env.SMTP_SECURE === "true",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
      // Certificates are checked unless explicitly allowed (e.g. a local test SMTP server).
      tls: {
        rejectUnauthorized: process.env.SMTP_ALLOW_SELF_SIGNED !== "true",
      },
    });
  }
  return transporter;
}

/** Sends one mail; resolves to { ok, messageId?, error? } and never throws. */
async function sendMailSafe(options) {
  const t = getTransporter();
  if (!t) return { ok: false, skipped: true, error: "Email sending is turned off." };
  try {
    const info = await t.sendMail(options);
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    console.warn("[SMTP]", options.to, "-", err.message);
    return { ok: false, error: err.message };
  }
}

const FROM_ADDRESS = process.env.DEFAULT_FROM_EMAIL || process.env.SMTP_USER || "grievance-portal@localhost";

// ─── 5. Helper — HTML escape ─────────────────────────────────────────────────
function escapeHtml(str) {
  if (typeof str !== "string") return String(str || "");
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

// ─── 6. Helper — Generate Complaint Reference ID ────────────────────────────
function generateComplaintId() {
  const ts   = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(4).toString("hex").substring(0, 5).toUpperCase();
  return `CCP-${ts}-${rand}`;
}

// ─── 7. Helper — Ministry display metadata ──────────────────────────────────
const MINISTRY_INFO = {
  municipality:        { label: "Municipality / Urban Development",       short: "Municipality",         emoji: "🏙️", color: "#10b981" },
  police:              { label: "Police & Traffic Department",             short: "Police",               emoji: "🚔", color: "#6366f1" },
  health:              { label: "Health & Solid Waste Management",         short: "Health & Sanitation",  emoji: "🏥", color: "#ef4444" },
  education:           { label: "Education & School Literacy",            short: "Education Dept",       emoji: "🎓", color: "#8b5cf6" },
  forest:              { label: "Environment, Forest & Wildlife",         short: "Forest & Environment", emoji: "🌳", color: "#059669" },
  electricity:         { label: "Power & Electricity Board (DISCOM)",      short: "Electricity Board",    emoji: "⚡", color: "#f59e0b" },
  water_resources:     { label: "Water Resources & Jal Shakti",            short: "Water Supply & Jal",   emoji: "💧", color: "#06b6d4" },
  transport:           { label: "Transport & Public Highways (RTO)",      short: "Transport Dept",       emoji: "🚌", color: "#ea580c" },
  food_civil_supplies: { label: "Food Civil Supplies & Consumer Affairs", short: "Food & Civil Supplies",emoji: "🌾", color: "#d97706" },
  women_child:         { label: "Women & Child Development",              short: "Women & Child Dept",   emoji: "👩", color: "#ec4899" },
  revenue:             { label: "Revenue & Land Administration",           short: "Revenue & Land Office",emoji: "📜", color: "#78716c" },
};

// ─── 8. TEMPLATE A: Confirmation Email to the CITIZEN (Order-Style Receipt) ─
function buildCitizenConfirmationEmail(p) {
  const info = MINISTRY_INFO[p.ministry] || { label: p.ministry, short: p.ministry, emoji: "🏛️", color: "#2563eb" };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Grievance Forwarded Confirmation — ${escapeHtml(p.complaintId)}</title>
</head>
<body style="margin:0;padding:0;background:#f0f4f8;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">

  <!-- Outer wrapper -->
  <table width="100%" cellpadding="0" cellspacing="0" border="0"
         style="background:#f0f4f8;padding:36px 12px;">
    <tr>
      <td align="center">

        <!-- ═══ MAIN CARD ═══ -->
        <table width="620" cellpadding="0" cellspacing="0" border="0"
               style="background:#ffffff;border-radius:16px;
                      box-shadow:0 10px 40px rgba(0,0,0,0.12);overflow:hidden;
                      max-width:620px;">

          <!-- Tricolour ribbon -->
          <tr>
            <td style="height:6px;background:linear-gradient(to right,
                #FF9933 0% 33.33%,
                #ffffff 33.33% 66.66%,
                #138808 66.66% 100%);
                font-size:0;">&nbsp;</td>
          </tr>

          <!-- ── Header Banner ── -->
          <tr>
            <td style="background:linear-gradient(135deg,#0f172a 0%,#1e3a5f 55%,#1a3a6e 100%);
                       padding:36px 40px;text-align:center;">
              <div style="display:inline-block;width:64px;height:64px;border-radius:50%;
                          background:rgba(255,255,255,0.12);border:2px solid rgba(255,255,255,0.3);
                          line-height:64px;font-size:32px;margin-bottom:14px;">✅</div>
              <p style="margin:0 0 6px;font-size:11px;letter-spacing:2.5px;
                        color:#93c5fd;text-transform:uppercase;font-weight:700;">
                Government of India • Civic Portal
              </p>
              <h1 style="margin:0 0 10px;font-size:24px;font-weight:800;color:#ffffff;
                         line-height:1.25;">
                Your Complaint Has Been Forwarded!
              </h1>
              <p style="margin:0;font-size:13px;color:#bfdbfe;line-height:1.6;">
                We have successfully dispatched your grievance to the
                <strong style="color:#ffffff;">${escapeHtml(p.district)} ${escapeHtml(info.short)}</strong>.
              </p>
            </td>
          </tr>

          <!-- ── Reference ID Banner ── -->
          <tr>
            <td style="background:#1d4ed8;padding:16px 40px;text-align:center;">
              <p style="margin:0;font-size:11px;color:#bfdbfe;letter-spacing:1px;
                        text-transform:uppercase;font-weight:700;">
                Official Tracking Reference ID
              </p>
              <p style="margin:6px 0 0;font-size:22px;font-weight:800;
                        color:#ffffff;letter-spacing:2.5px;font-family:monospace;">
                ${escapeHtml(p.complaintId)}
              </p>
            </td>
          </tr>

          <!-- ── Order / Timeline Status Step Bar ── -->
          <tr>
            <td style="background:#eff6ff;padding:22px 30px;border-bottom:1px solid #dbeafe;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="text-align:center;width:25%;">
                    <div style="width:34px;height:34px;border-radius:50%;background:#16a34a;
                                color:#fff;line-height:34px;font-size:16px;
                                margin:0 auto 6px;font-weight:700;">✓</div>
                    <p style="margin:0;font-size:10px;color:#15803d;font-weight:800;
                               text-transform:uppercase;letter-spacing:0.5px;">Received</p>
                  </td>
                  <td style="padding-bottom:18px;">
                    <div style="height:3px;background:#16a34a;border-radius:2px;"></div>
                  </td>
                  <td style="text-align:center;width:25%;">
                    <div style="width:34px;height:34px;border-radius:50%;background:#2563eb;
                                color:#fff;line-height:34px;font-size:16px;
                                margin:0 auto 6px;font-weight:700;">✓</div>
                    <p style="margin:0;font-size:10px;color:#1e40af;font-weight:800;
                               text-transform:uppercase;letter-spacing:0.5px;">Forwarded</p>
                  </td>
                  <td style="padding-bottom:18px;">
                    <div style="height:3px;background:#bfdbfe;border-radius:2px;"></div>
                  </td>
                  <td style="text-align:center;width:25%;">
                    <div style="width:34px;height:34px;border-radius:50%;background:#e2e8f0;
                                color:#64748b;line-height:34px;font-size:14px;
                                margin:0 auto 6px;font-weight:700;">⏳</div>
                    <p style="margin:0;font-size:10px;color:#64748b;font-weight:700;
                               text-transform:uppercase;letter-spacing:0.5px;">Under Review</p>
                  </td>
                  <td style="padding-bottom:18px;">
                    <div style="height:3px;background:#e2e8f0;border-radius:2px;"></div>
                  </td>
                  <td style="text-align:center;width:25%;">
                    <div style="width:34px;height:34px;border-radius:50%;background:#e2e8f0;
                                color:#64748b;line-height:34px;font-size:14px;
                                margin:0 auto 6px;font-weight:700;">✔</div>
                    <p style="margin:0;font-size:10px;color:#64748b;font-weight:700;
                               text-transform:uppercase;letter-spacing:0.5px;">Resolved</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- ── Body Content ── -->
          <tr>
            <td style="padding:32px 40px;">
              <p style="margin:0 0 16px;font-size:15px;color:#1e293b;line-height:1.6;">
                Dear <strong>${escapeHtml(p.fullName)}</strong>,
              </p>
              <p style="margin:0 0 24px;font-size:14px;color:#475569;line-height:1.7;">
                Thank you for submitting your grievance through the Civic Complaint Portal.
                This automated confirmation serves as your official receipt that your grievance
                has been recorded and dispatched to the authorities outlined below.
              </p>

              <!-- Dispatch Hierarchy Box -->
              <table width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="border:1.5px solid #dbeafe;border-radius:12px;
                            overflow:hidden;margin-bottom:26px;background:#f8fafc;">
                <tr>
                  <td style="background:#eff6ff;padding:12px 20px;border-bottom:1.5px solid #dbeafe;">
                    <p style="margin:0;font-size:11px;font-weight:800;color:#1e40af;
                               letter-spacing:1px;text-transform:uppercase;">
                      Official Routing Hierarchy
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:16px 20px;">
                    <p style="margin:0 0 8px;font-size:13px;color:#334155;">
                      <strong>Local Authority (TO):</strong> ${escapeHtml(p.toEmailAddress)}
                    </p>
                    <p style="margin:0 0 8px;font-size:13px;color:#334155;">
                      <strong>State Oversight (CC):</strong> ${escapeHtml(p.stateCCEmail)}
                    </p>
                    <p style="margin:0;font-size:13px;color:#334155;">
                      <strong>Central Oversight (CC):</strong> ${escapeHtml(p.centralCCEmail)}
                    </p>
                  </td>
                </tr>
              </table>

              <!-- Complaint Summary Box -->
              <table width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="border:1px solid #e2e8f0;border-radius:10px;padding:16px;background:#f8fafc;margin-bottom:20px;">
                <tr>
                  <td style="font-size:13px;color:#334155;line-height:1.6;">
                    <strong>Department:</strong> ${escapeHtml(info.label)}<br/>
                    <strong>Category:</strong> ${escapeHtml(p.category || "General Grievance")}<br/>
                    <strong>Location:</strong> ${escapeHtml(p.district)}, ${escapeHtml(p.state)}<br/>
                    <strong>Priority:</strong> <span style="color:#b91c1c;font-weight:bold;">${escapeHtml(p.priority || "HIGH")}</span><br/>
                    <strong>Description:</strong><br/>
                    <em style="color:#475569;">"${escapeHtml(p.complaintText)}"</em>
                  </td>
                </tr>
              </table>

              <p style="margin:0;font-size:13px;color:#64748b;line-height:1.6;">
                You can track this complaint anytime on the Civic Complaint Portal using your Reference ID:
                <strong style="color:#1e293b;">${escapeHtml(p.complaintId)}</strong>.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 40px;text-align:center;">
              <p style="margin:0;font-size:11px;color:#94a3b8;">
                Government of India Civic Grievance Redressal System • Automated Notification
              </p>
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>

</body>
</html>`;
}

// ─── 9. TEMPLATE B: Official Dispatch Email to DEPARTMENT (Police / Govt) ───
function buildDepartmentDispatchEmail(p) {
  const info = MINISTRY_INFO[p.ministry] || { label: p.ministry, short: p.ministry, emoji: "🏛️", color: "#2563eb" };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>OFFICIAL CIVIC DISPATCH — ${escapeHtml(p.complaintId)}</title>
</head>
<body style="margin:0;padding:0;background:#f0f4f8;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">

  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f0f4f8;padding:36px 12px;">
    <tr>
      <td align="center">

        <table width="620" cellpadding="0" cellspacing="0" border="0"
               style="background:#ffffff;border-radius:16px;
                      box-shadow:0 10px 40px rgba(0,0,0,0.12);overflow:hidden;
                      max-width:620px;">

          <!-- Tricolour bar -->
          <tr>
            <td style="height:6px;background:linear-gradient(to right,
                #FF9933 0% 33.33%,
                #ffffff 33.33% 66.66%,
                #138808 66.66% 100%);
                font-size:0;">&nbsp;</td>
          </tr>

          <!-- Banner -->
          <tr>
            <td style="background:linear-gradient(135deg,#1e3a5f 0%,#0f172a 100%);
                       padding:32px 40px;text-align:center;">
              <p style="margin:0 0 6px;font-size:11px;letter-spacing:2px;
                        color:#93c5fd;text-transform:uppercase;font-weight:700;">
                Government of India • Official Dispatch
              </p>
              <h1 style="margin:0 0 8px;font-size:22px;font-weight:800;color:#ffffff;line-height:1.3;">
                🏛️ Grievance Action Required: ${escapeHtml(info.short)}
              </h1>
              <p style="margin:0;font-size:13px;color:#bfdbfe;">
                Jurisdiction: ${escapeHtml(p.district)}, ${escapeHtml(p.state)}
              </p>
            </td>
          </tr>

          <!-- Action Notice -->
          <tr>
            <td style="background:#fef2f2;border-left:4px solid #ef4444;padding:14px 40px;">
              <p style="margin:0;font-size:12px;color:#991b1b;font-weight:700;">
                ⚠️ PRIORITY NOTICE: Citizen complaint lodged and centrally routed. Priority: ${escapeHtml(p.priority || "HIGH")}. Action required within SLA.
              </p>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:32px 40px;">

              <!-- Complainant details table -->
              <table width="100%" cellpadding="0" cellspacing="0" border="0"
                     style="border:1.5px solid #e2e8f0;border-radius:12px;overflow:hidden;margin-bottom:24px;">
                <tr>
                  <td colspan="2" style="background:#f8fafc;padding:12px 20px;border-bottom:1.5px solid #e2e8f0;">
                    <p style="margin:0;font-size:11px;font-weight:800;color:#64748b;letter-spacing:1px;text-transform:uppercase;">
                      Complainant Information
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:10px 20px;font-size:12px;font-weight:700;color:#64748b;width:35%;border-bottom:1px solid #f1f5f9;">Full Name</td>
                  <td style="padding:10px 20px;font-size:13px;color:#0f172a;font-weight:700;border-bottom:1px solid #f1f5f9;">${escapeHtml(p.fullName)}</td>
                </tr>
                <tr style="background:#f8fafc;">
                  <td style="padding:10px 20px;font-size:12px;font-weight:700;color:#64748b;border-bottom:1px solid #f1f5f9;">Contact Email</td>
                  <td style="padding:10px 20px;font-size:13px;border-bottom:1px solid #f1f5f9;">
                    <a href="mailto:${escapeHtml(p.contactEmail)}" style="color:#2563eb;text-decoration:none;font-weight:600;">
                      ${escapeHtml(p.contactEmail)}
                    </a>
                  </td>
                </tr>
                <tr>
                  <td style="padding:10px 20px;font-size:12px;font-weight:700;color:#64748b;border-bottom:1px solid #f1f5f9;">Reference ID</td>
                  <td style="padding:10px 20px;font-size:13px;color:#0f172a;font-family:monospace;font-weight:800;border-bottom:1px solid #f1f5f9;">${escapeHtml(p.complaintId)}</td>
                </tr>
                <tr style="background:#f8fafc;">
                  <td style="padding:10px 20px;font-size:12px;font-weight:700;color:#64748b;">Lodged At</td>
                  <td style="padding:10px 20px;font-size:13px;color:#0f172a;">${escapeHtml(p.submittedAt)}</td>
                </tr>
              </table>

              <!-- Complaint text -->
              <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:20px;">
                <tr>
                  <td style="padding-bottom:10px;">
                    <p style="margin:0;font-size:11px;font-weight:800;color:#64748b;letter-spacing:1px;text-transform:uppercase;">
                      Grievance Description
                    </p>
                  </td>
                </tr>
                <tr>
                  <td>
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #1e3a5f;
                                border-radius:10px;padding:18px 22px;font-size:14px;color:#1e293b;
                                line-height:1.75;white-space:pre-wrap;">
${escapeHtml(p.complaintText)}
                    </div>
                  </td>
                </tr>
              </table>

              ${p.hasAttachment ? `
              <div style="padding:12px 18px;border-radius:8px;background:#fefce8;border:1px solid #fde68a;font-size:12px;color:#92400e;">
                📎 <strong>Supporting Evidence Attached:</strong> An image file submitted by the citizen is attached to this email.
              </div>` : ""}

            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f8fafc;border-top:1px solid #e5e7eb;padding:20px 40px;text-align:center;">
              <p style="margin:0;font-size:11px;color:#94a3b8;">
                Official automated dispatch from Civic Complaint Portal. Reply-To is directed to complainant: ${escapeHtml(p.contactEmail)}
              </p>
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>

</body>
</html>`;
}

// ─── 10. TEMPLATE C: Status Update Notification to Citizen ───────────────────
function buildCitizenStatusUpdateEmail(complaint, status, remarks, officerName) {
  const statusLabels = {
    ACKNOWLEDGED: "Acknowledged by Department",
    ASSIGNED: "Officer Assigned to Grievance",
    IN_PROGRESS: "Work In Progress",
    RESOLVED: "Resolved & Closed",
    REOPENED: "Reopened for Investigation"
  };

  const statusLabel = statusLabels[status] || status;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Status Update for Grievance ${escapeHtml(complaint.complaintId)}</title>
</head>
<body style="margin:0;padding:0;background:#f0f4f8;font-family:'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f0f4f8;padding:36px 12px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,0.08);overflow:hidden;">
          <tr>
            <td style="height:5px;background:linear-gradient(to right, #FF9933, #ffffff, #138808);"></td>
          </tr>
          <tr>
            <td style="background:#1e3a5f;padding:28px 36px;text-align:center;color:#ffffff;">
              <p style="margin:0;font-size:12px;letter-spacing:1px;color:#93c5fd;text-transform:uppercase;font-weight:700;">Grievance Status Update</p>
              <h2 style="margin:8px 0 0;font-size:22px;">Ticket #${escapeHtml(complaint.complaintId)}</h2>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 36px;">
              <p style="font-size:15px;color:#1e293b;">Dear <strong>${escapeHtml(complaint.fullName)}</strong>,</p>
              <p style="font-size:14px;color:#475569;line-height:1.6;">
                The status of your civic grievance regarding <strong>${escapeHtml(complaint.category)}</strong> in <strong>${escapeHtml(complaint.district)}</strong> has been updated to:
              </p>
              <div style="background:#eff6ff;border:1.5px solid #3b82f6;border-radius:8px;padding:14px 20px;margin:20px 0;text-align:center;">
                <span style="font-size:18px;font-weight:800;color:#1d4ed8;">${escapeHtml(statusLabel)}</span>
              </div>
              <div style="background:#f8fafc;border-left:4px solid #64748b;padding:14px 18px;margin-bottom:20px;">
                <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#64748b;">OFFICER REMARKS:</p>
                <p style="margin:0;font-size:14px;color:#1e293b;line-height:1.5;">${escapeHtml(remarks || "Action is actively being taken by municipal field crew.")}</p>
                ${officerName ? `<p style="margin:8px 0 0;font-size:12px;color:#64748b;">— ${escapeHtml(officerName)}</p>` : ""}
              </div>
              <p style="font-size:13px;color:#64748b;">
                You can view the full progress pipeline, photos, and provide feedback on our portal anytime.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ─── 11. Plain text versions ────────────────────────────────────────────────
function buildPlainEmail(p) {
  const info = MINISTRY_INFO[p.ministry] || { label: p.ministry };
  return `
CIVIC COMPLAINT DISPATCH — Reference: ${p.complaintId}
============================================================
Complainant : ${p.fullName}
Email       : ${p.contactEmail}
Department  : ${info.label}
Location    : ${p.district}, ${p.state}
Time        : ${p.submittedAt}

Routing:
To (Local)     : ${p.toEmailAddress}
CC (State)     : ${p.stateCCEmail}
CC (Central)   : ${p.centralCCEmail}

Grievance:
${p.complaintText}

============================================================
Civic Complaint Portal — Government of India
  `.trim();
}

// ─── 12. Routing map (loaded once, reloaded if the file changes) ────────────
const DATA_MAP_PATH = path.join(__dirname, "data-maps.json");
let dataMapCache = null;
let dataMapMtime = 0;
function getDataMap() {
  const mtime = fs.statSync(DATA_MAP_PATH).mtimeMs;
  if (!dataMapCache || mtime !== dataMapMtime) {
    dataMapCache = JSON.parse(fs.readFileSync(DATA_MAP_PATH, "utf-8"));
    dataMapMtime = mtime;
  }
  return dataMapCache;
}

function resolveRouting(ministry, state, district) {
  const dataMap = getDataMap();
  const local = dataMap.local_routing || {};
  const toEmailAddress =
    (local[ministry] && local[ministry][state] && local[ministry][state][district]) || null;
  const stateCCEmail =
    (dataMap.state_routing && dataMap.state_routing[state] && dataMap.state_routing[state][ministry]) || null;
  const centralCCEmail = (dataMap.central_routing && dataMap.central_routing[ministry]) || null;
  return { toEmailAddress, stateCCEmail, centralCCEmail };
}

// ─── 13. API Route — POST /api/submit-complaint ─────────────────────────────
app.post(
  "/api/submit-complaint",
  upload.single("photo"),
  submitLimiter,
  async function (req, res) {
    const uploadedFile = req.file;
    const photoUrl = uploadedFile ? `/uploads/${uploadedFile.filename}` : null;
    const fail = (status, message) => {
      if (uploadedFile) removeFile(uploadedFile.path);
      return res.status(status).json({ success: false, message });
    };

    try {
      // ── 13a. Extract & validate fields ────────────────────────────────────
      const fullName      = clean(req.body.fullName, 100);
      const contactEmail  = clean(req.body.contactEmail, 150).toLowerCase();
      const contactPhone  = clean(req.body.contactPhone, 20);
      const ministry      = clean(req.body.ministry, 40).toLowerCase();
      const category      = clean(req.body.category, 120) || "General Grievance";
      const priority      = clean(req.body.priority, 10).toUpperCase() || "HIGH";
      const state         = clean(req.body.state, 80);
      const district      = clean(req.body.district, 80);
      const ward          = clean(req.body.ward, 120) || `${district} Ward`;
      const address       = clean(req.body.address, 300) || `${district}, ${state}`;
      const complaintText = clean(req.body.complaintText, 3000);
      let lat = parseFloat(req.body.lat);
      let lng = parseFloat(req.body.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        lat = null;
        lng = null;
      }

      if (!fullName || !contactEmail || !ministry || !state || !district || !complaintText) {
        return fail(400, "All required fields must be completed.");
      }
      if (!EMAIL_RE.test(contactEmail)) {
        return fail(400, "The contact email address provided is not valid.");
      }
      if (contactPhone && !PHONE_RE.test(contactPhone.replace(/\s/g, ""))) {
        return fail(400, "Please enter a valid 10-digit Indian mobile number (or leave it blank).");
      }
      if (!storage.MINISTRIES.includes(ministry)) {
        return fail(400, "Please choose a valid department.");
      }
      if (!storage.PRIORITIES.includes(priority)) {
        return fail(400, "Please choose a valid priority.");
      }
      if (complaintText.length < 15) {
        return fail(400, "Please describe the issue in a little more detail (at least 15 characters).");
      }

      // ── 13b. Work out who receives it ─────────────────────────────────────
      const routing = resolveRouting(ministry, state, district);
      const toEmailAddress = routing.toEmailAddress || "local.authority@gov.in";
      const stateCCEmail   = routing.stateCCEmail   || "state.nodal@gov.in";
      const centralCCEmail = routing.centralCCEmail || "central.grievance@gov.in";

      // ── 13c. Generate Complaint Reference ID & Persist ────────────────────
      const complaintId = generateComplaintId();

      const newRecord = storage.createComplaint({
        complaintId,
        fullName,
        contactEmail,
        contactPhone,
        ministry,
        category,
        priority,
        state,
        district,
        ward,
        location: { lat, lng, address },
        complaintText,
        photo: photoUrl,
        clientIp: req.ip || "127.0.0.1",
      });

      const submittedAt = new Date().toLocaleString("en-IN", {
        timeZone:  "Asia/Kolkata",
        dateStyle: "long",
        timeStyle: "long",
      });

      const emailParams = {
        fullName, contactEmail, ministry, category, priority, state, district,
        complaintText, toEmailAddress, stateCCEmail, centralCCEmail, submittedAt,
        complaintId, hasAttachment: !!uploadedFile,
      };

      const attachments = uploadedFile
        ? [{ filename: uploadedFile.originalname, path: uploadedFile.path, contentType: uploadedFile.mimetype }]
        : [];
      const headers = { "X-Complaint-Portal": "CivicComplaintPortal-v3.1", "X-Complaint-ID": complaintId };
      const shortName = (MINISTRY_INFO[ministry] && MINISTRY_INFO[ministry].short) || ministry;
      const plainBody = buildPlainEmail(emailParams);

      // ── 13d. Send dispatch + receipt e-mails ──────────────────────────────
      const [deptResult, citizenResult] = await Promise.all([
        sendMailSafe({
          from: FROM_ADDRESS,
          to: toEmailAddress,
          cc: [stateCCEmail, centralCCEmail].join(", "),
          replyTo: contactEmail,
          subject: `[${complaintId}] CIVIC DISPATCH: ${district.toUpperCase()} ${ministry.toUpperCase()} — Citizen Grievance`,
          html: buildDepartmentDispatchEmail(emailParams),
          text: plainBody,
          attachments,
          headers,
        }),
        sendMailSafe({
          from: FROM_ADDRESS,
          to: contactEmail,
          subject: `[${complaintId}] Confirmation: Your complaint has been forwarded to ${district} ${shortName}`,
          html: buildCitizenConfirmationEmail(emailParams),
          text: plainBody,
          attachments,
          headers,
        }),
      ]);

      const emailDelivery = {
        enabled: EMAIL_ENABLED,
        department: deptResult.ok,
        citizen: citizenResult.ok,
        attemptedAt: new Date().toISOString(),
      };
      storage.setEmailDelivery(complaintId, emailDelivery);

      // ── 13e. Tell the citizen exactly what happened ───────────────────────
      let message = `Your complaint ${complaintId} has been registered with ${district} ${shortName}.`;
      if (!EMAIL_ENABLED) {
        message += " Email sending is turned off on this server, so no emails were sent. Keep your Reference ID to track it.";
      } else if (deptResult.ok && citizenResult.ok) {
        message += ` It was emailed to the department (with State & Central in CC), and a receipt was sent to ${contactEmail}.`;
      } else if (deptResult.ok) {
        message += ` It was emailed to the department, but we could not send your receipt to ${contactEmail}. Keep your Reference ID.`;
      } else {
        message += " It is saved, but the email to the department could not be sent right now. Officers can still see it on the portal.";
      }

      return res.status(200).json({
        success: true,
        message,
        complaint: storage.toCitizenRecord({ ...newRecord, emailDelivery }),
        routing: {
          complaintId,
          localOffice:      toEmailAddress,
          stateAuthority:   stateCCEmail,
          centralOversight: centralCCEmail,
          emailDelivery,
        },
      });
    } catch (error) {
      console.error(`[${new Date().toISOString()}] Complaint dispatch failed:`, error);
      return fail(500, "An internal server error occurred while processing your complaint.");
    }
  }
);

// ─── 14. API Route — GET /api/complaints/track/:id ──────────────────────────
// Accepts a reference ID, registered email or mobile number.
app.get("/api/complaints/track/:id", function (req, res) {
  const query = clean(req.params.id, 150);
  const { complaint, others } = storage.findComplaints(query);
  if (!complaint) {
    return res.status(404).json({
      success: false,
      message: `No grievance found for "${query}". Check the Reference ID, email or mobile number.`,
    });
  }
  return res.json({ success: true, complaint: storage.toCitizenRecord(complaint), others });
});

// ─── 15. API Route — POST /api/complaints/:id/feedback ──────────────────────
app.post("/api/complaints/:id/feedback", function (req, res) {
  const reopen = req.body.reopen === true || req.body.reopen === "true";
  const comment = clean(req.body.comment, 1000);
  const rating = parseInt(req.body.rating, 10);

  if (reopen && comment.length < 5) {
    return res.status(400).json({ success: false, message: "Please explain why you are reopening the grievance." });
  }
  if (!reopen && !(rating >= 1 && rating <= 5)) {
    return res.status(400).json({ success: false, message: "Please choose a rating from 1 to 5 stars." });
  }

  const result = storage.addFeedback(req.params.id, { rating, comment, reopen });
  if (!result) {
    return res.status(404).json({ success: false, message: "Complaint not found." });
  }
  if (result.error) {
    return res.status(409).json({ success: false, message: result.error });
  }
  return res.json({
    success: true,
    complaint: storage.toCitizenRecord(result.complaint),
    message: reopen ? "Grievance has been reopened. The department has a fresh SLA window." : "Feedback recorded. Thank you!",
  });
});

// ─── 16. API Route — POST /api/complaints/:id/upvote ────────────────────────
app.post("/api/complaints/:id/upvote", function (req, res) {
  const result = storage.upvoteComplaint(req.params.id, req.ip || "127.0.0.1");
  if (!result) {
    return res.status(404).json({ success: false, message: "Complaint not found." });
  }
  return res.json(result);
});

// ─── 17. API Route — GET /api/complaints/public ─────────────────────────────
app.get("/api/complaints/public", function (req, res) {
  return res.json({ success: true, complaints: storage.getPublicComplaints() });
});

// ─── 18. Officer login ──────────────────────────────────────────────────────
app.post("/api/admin/login", loginLimiter, function (req, res) {
  const password = String(req.body.password || "");
  const name = clean(req.body.officerName, 80) || "Officer";
  if (!password || !safeEqual(password, ADMIN_PASSWORD)) {
    return res.status(401).json({ success: false, message: "Incorrect password." });
  }
  const token = signToken({ name, exp: Date.now() + TOKEN_TTL_MS });
  return res.json({ success: true, token, officerName: name, expiresInHours: TOKEN_TTL_MS / 3600000 });
});

app.get("/api/admin/me", requireOfficer, function (req, res) {
  return res.json({ success: true, officerName: req.officer.name });
});

// ─── 19. API Route — GET /api/admin/complaints ──────────────────────────────
function adminFilters(q) {
  return {
    status:   q.status || "ALL",
    ministry: q.ministry || "ALL",
    district: q.district || "ALL",
    state:    q.state || "ALL",
    priority: q.priority || "ALL",
    search:   clean(q.search, 100),
  };
}

app.get("/api/admin/complaints", requireOfficer, function (req, res) {
  const list = storage.getAllComplaints(adminFilters(req.query));
  return res.json({ success: true, count: list.length, complaints: list });
});

// ─── 20. API Route — GET /api/admin/export.csv ──────────────────────────────
app.get("/api/admin/export.csv", requireOfficer, function (req, res) {
  const list = storage.getAllComplaints(adminFilters(req.query));
  const cols = [
    ["complaintId", (c) => c.complaintId],
    ["createdAt", (c) => c.createdAt],
    ["status", (c) => c.status],
    ["priority", (c) => c.priority],
    ["ministry", (c) => c.ministry],
    ["category", (c) => c.category],
    ["state", (c) => c.state],
    ["district", (c) => c.district],
    ["ward", (c) => c.ward],
    ["fullName", (c) => c.fullName],
    ["contactEmail", (c) => c.contactEmail],
    ["contactPhone", (c) => c.contactPhone],
    ["slaDeadline", (c) => c.slaDeadline],
    ["resolvedAt", (c) => c.resolvedAt],
    ["assignedOfficer", (c) => (c.assignedOfficer ? c.assignedOfficer.name : "")],
    ["upvotes", (c) => c.upvotes],
    ["rating", (c) => (c.feedback ? c.feedback.rating : "")],
    ["complaintText", (c) => c.complaintText],
  ];
  const cell = (v) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [cols.map((c) => c[0]).join(",")]
    .concat(list.map((c) => cols.map(([, get]) => cell(get(c))).join(",")))
    .join("\r\n");
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="grievances-${stamp}.csv"`);
  return res.send("\uFEFF" + csv);
});

// ─── 21. API Route — POST /api/admin/complaints/:id/update ──────────────────
app.post(
  "/api/admin/complaints/:id/update",
  requireOfficer,
  upload.single("resolutionPhoto"),
  async function (req, res) {
    const { id } = req.params;
    const status             = clean(req.body.status, 20).toUpperCase();
    const remarks            = clean(req.body.remarks, 1000);
    const officerName        = clean(req.body.officerName, 80);
    const officerDesignation = clean(req.body.officerDesignation, 80);
    const officerDept        = clean(req.body.officerDept, 80);
    const priority           = clean(req.body.priority, 10).toUpperCase();
    const resolutionPhotoUrl = req.file ? `/uploads/${req.file.filename}` : undefined;

    if (status && !storage.STATUSES.includes(status)) {
      if (req.file) removeFile(req.file.path);
      return res.status(400).json({ success: false, message: "Invalid status." });
    }
    if (priority && !storage.PRIORITIES.includes(priority)) {
      if (req.file) removeFile(req.file.path);
      return res.status(400).json({ success: false, message: "Invalid priority." });
    }

    const before = storage.findComplaints(id).complaint;
    if (!before) {
      if (req.file) removeFile(req.file.path);
      return res.status(404).json({ success: false, message: "Complaint not found." });
    }

    const updateData = {
      status: status || undefined,
      remarks,
      officerName: officerName || req.officer.name,
      priority: priority || undefined,
      resolutionPhoto: resolutionPhotoUrl,
    };
    if (officerName) {
      updateData.assignedOfficer = {
        name: officerName,
        designation: officerDesignation || "Municipal Field Officer",
        department: officerDept || (MINISTRY_INFO[before.ministry] && MINISTRY_INFO[before.ministry].label) || "Civic Department",
      };
    }

    const updated = storage.updateComplaintStatus(id, updateData);

    // Notify the citizen only when the status actually changed.
    let citizenNotified = false;
    if (updated.contactEmail && status && status !== before.status) {
      const result = await sendMailSafe({
        from: FROM_ADDRESS,
        to: updated.contactEmail,
        subject: `[${updated.complaintId}] Update: Grievance status changed to ${status.replace(/_/g, " ")}`,
        html: buildCitizenStatusUpdateEmail(updated, status, remarks, officerName),
      });
      citizenNotified = result.ok;
    }

    return res.json({
      success: true,
      message: `Complaint ${updated.complaintId} updated${status ? " to " + status.replace(/_/g, " ") : ""}.` +
        (citizenNotified ? " The citizen has been emailed." : ""),
      citizenNotified,
      complaint: storage.toCitizenRecord(updated),
    });
  }
);

// ─── 22. API Route — POST /api/ai/classify ──────────────────────────────────
app.post("/api/ai/classify", function (req, res) {
  const text = clean(req.body.text, 3000);
  return res.json({ success: true, classification: storage.classifyComplaintText(text) });
});

// ─── 23. API Route — GET /api/analytics ─────────────────────────────────────
app.get("/api/analytics", function (req, res) {
  return res.json({ success: true, analytics: storage.getAnalyticsSummary() });
});

// ─── 24. Health check ───────────────────────────────────────────────────────
app.get("/api/health", function (req, res) {
  return res.json({ success: true, status: "ok", emailEnabled: EMAIL_ENABLED, time: new Date().toISOString() });
});

// Unknown API routes return JSON, not the HTML page
app.use("/api", function (req, res) {
  res.status(404).json({ success: false, message: "API route not found." });
});

// ─── 25. Error handler (uploads, bad JSON, everything else) ─────────────────
app.use(function (err, req, res, next) {
  if (req.file) removeFile(req.file.path);
  if (err instanceof multer.MulterError) {
    let message = "File upload error.";
    if (err.code === "LIMIT_FILE_SIZE") {
      message = "The uploaded image exceeds the 5 MB limit. Please upload a smaller file.";
    } else if (err.code === "LIMIT_UNEXPECTED_FILE") {
      message = "Invalid file type. Only JPEG, PNG, and WebP images are accepted.";
    }
    return res.status(400).json({ success: false, message });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, message: "Invalid request body." });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ success: false, message: "Request is too large." });
  }
  console.error("[Unhandled]", err);
  return res.status(500).json({ success: false, message: "Unexpected server error." });
});

// ─── 26. Start the HTTP server ──────────────────────────────────────────────
app.listen(PORT, function () {
  console.log("╔══════════════════════════════════════════════════════════════════╗");
  console.log("║     CIVIC COMPLAINT & GRIEVANCE PLATFORM v3.1                    ║");
  console.log("╚══════════════════════════════════════════════════════════════════╝");
  console.log(`  Portal        : http://localhost:${PORT}`);
  console.log(`  Track         : http://localhost:${PORT}/#track`);
  console.log(`  Civic map     : http://localhost:${PORT}/#map`);
  console.log(`  Analytics     : http://localhost:${PORT}/#analytics`);
  console.log(`  Officer desk  : http://localhost:${PORT}/#admin`);
  console.log(`  Email sending : ${EMAIL_ENABLED ? "ON (" + (process.env.SMTP_HOST || "smtp.gmail.com") + ")" : "OFF"}`);
  if (adminPasswordGenerated) {
    console.log("  ⚠ ADMIN_PASSWORD is not set in .env. One-time officer password for this run:");
    console.log(`    ${ADMIN_PASSWORD}`);
  }
});
