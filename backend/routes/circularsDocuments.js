const express = require("express");
const router = express.Router();
const db = require("../db/db");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { v2: cloudinary } = require("cloudinary");

const TYPE_ORGI = "Circular(ORGI)";
const TYPE_DCO = "Circular(DCO)";
const EXTRA_TYPES = {
  letter: "Letter", letters: "Letter",
  order: "Order", orders: "Order",
  guideline: "Guideline", guidelines: "Guideline",
};

const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
cloudinary.config({
  cloud_name: CLOUDINARY_CLOUD_NAME,
  api_key: CLOUDINARY_API_KEY,
  api_secret: CLOUDINARY_API_SECRET,
  secure: true,
});

// Old PDFs (uploaded before Cloudinary) are on local disk here.
const UPLOAD_DIR = path.resolve(process.cwd(), "uploads", "circular-pdfs");

const configs = {
  circulars: {
    table: "circular_original",
    key: "id",
    typeDefault: TYPE_ORGI,
    fields: [
      "document_no", "reference_no_en", "reference_no_hi", "circular_date",
      "description_en", "description_hi", "link_en", "link_hi", "doc_type",
    ],
    pdfFields: ["link_en", "link_hi"],
  },
  documents: {
    table: "circulars_dco",
    key: "sr_no",
    typeDefault: TYPE_DCO,
    fields: [
      "document_no", "reference_no", "circular_date",
      "description_gu", "gujarati_pdf", "circular_type",
    ],
    pdfFields: ["gujarati_pdf"],
  },
  notifications: {
    table: "notification",
    key: "id",
    typeDefault: "Notification",
    noSerialColumn: true,
    fields: [
      "document_no", "reference_no", "notification_date", "description_en",
      "description_gu", "notification_pdf", "notification_type",
    ],
    pdfFields: ["notification_pdf"],
  },
};

// Alternative input names that should still work
const INPUT_ALIASES = {
  document_no: ["documentNo"],
  circular_date: ["circularDate", "date", "document_date"],
  notification_date: ["notificationDate", "date"],
  reference_no: ["referenceNo"],
  reference_no_en: ["referenceNoEn", "referenceNo", "reference_no"],
  reference_no_hi: ["referenceNoHi"],
  description_en: ["descriptionEn"],
  description_hi: ["descriptionHi"],
  description_gu: [
    "descriptionGu", "gujarati_description", "gujaratiDescription",
    "description", "Description",
  ],
  link_en: ["englishPdf", "pdf_url"],
  link_hi: ["hindiPdf"],
  gujarati_pdf: [
    "gujaratiPdf", "gujaratiPDF", "gujarati_pdf_url", "pdf_url_gu", "pdfUrl",
    "pdf_url", "Gujarati PDF", "Gujarati Pdf", "PDF Link",
  ],
  notification_pdf: ["notificationPdf"],
  doc_type: ["docType", "circular_type", "type"],
  circular_type: ["circularType", "docType", "document_type", "type"],
  notification_type: ["notificationType"],
};

const UPLOAD_NAMES = {
  link_en: "english_pdf",
  link_hi: "hindi_pdf",
  gujarati_pdf: "gujarati_pdf_file",
  notification_pdf: "notification_pdf_file",
};

// Extra camelCase names sent in ORGI / DCO responses
const OUTPUT_ALIASES = {
  document_no: "documentNo", reference_no: "referenceNo",
  reference_no_en: "referenceNoEn", reference_no_hi: "referenceNoHi",
  description_en: "descriptionEn", description_hi: "descriptionHi",
  description_gu: "descriptionGu", link_en: "englishPdf", link_hi: "hindiPdf",
  gujarati_pdf: "gujaratiPdf", doc_type: "docType", circular_type: "circularType",
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 3 },
  fileFilter: (_req, file, callback) => {
    const mimeOk = ["application/pdf", "application/octet-stream"].includes(file.mimetype);
    if (/\.pdf$/i.test(file.originalname) && mimeOk) return callback(null, true);
    const error = new Error("Only PDF files are allowed.");
    error.status = 400;
    return callback(error);
  },
});
const uploadFields = upload.fields(
  Object.values(UPLOAD_NAMES).map((name) => ({ name, maxCount: 1 }))
);

/* ================= HELPERS ================= */

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const canonicalSection = (name) => (name === "notification" ? "notifications" : name);
const getConfig = (name) => {
  const section = canonicalSection(name);
  return has(configs, section) ? configs[section] : null;
};
const fileList = (req) => Object.values(req.files || {}).flat();
const serverError = (res, message) => res.status(500).json({ message });
const validateId = (id) => /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id));

function normalizeText(value) {
  const text = String(value ?? "").trim();
  return text || null;
}

function normalizeType(value, fallback) {
  const text = normalizeText(value);
  if (!text) return fallback;
  const lower = text.toLowerCase();
  if (lower === "orgi") return TYPE_ORGI;
  if (lower === "dco") return TYPE_DCO;
  return has(EXTRA_TYPES, lower) ? EXTRA_TYPES[lower] : text;
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function parseDate(value) {
  const text = normalizeText(value);
  if (!text) return null;
  const match = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const date = match
    ? `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`
    : text;
  return isValidDate(date) ? date : null;
}

// Keeps the calendar date as stored (no shift to the previous day in IST)
function toDateOnly(value) {
  if (!value) return "";
  if (!(value instanceof Date)) return String(value).slice(0, 10);
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${value.getFullYear()}-${month}-${day}`;
}

// Allows only a logged-in admin (HS256 JWT with a "role" field)
function requireAdmin(req, res, next) {
  const secret = process.env.JWT_SECRET;
  if (!secret) return serverError(res, "JWT_SECRET is not configured.");

  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const [header, payload, signature] = token.split(".");
  const expected = Buffer.from(
    crypto.createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url")
  );
  const actual = Buffer.from(signature || "");

  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    return res.status(401).json({ message: "Please log in again." });
  }

  try {
    const user = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (user.exp && Date.now() >= user.exp * 1000) {
      return res.status(401).json({ message: "Session expired. Please log in again." });
    }
    if (String(user.role).toLowerCase() !== "admin") {
      return res.status(403).json({ message: "Only admin can do this." });
    }
    return next();
  } catch {
    return res.status(401).json({ message: "Invalid token." });
  }
}

/* ================= FILE HELPERS ================= */

function uploadToCloudinary(file) {
  return new Promise((resolve, reject) => {
    const options = {
      folder: "census-2027/circulars",
      public_id: crypto.randomUUID(),
      resource_type: "image", // Cloudinary stores PDFs as the image type
    };
    cloudinary.uploader
      .upload_stream(options, (error, result) => (error ? reject(error) : resolve(result)))
      .end(file.buffer);
  });
}

async function attachCloudUrls(req) {
  try {
    for (const file of fileList(req)) {
      const result = await uploadToCloudinary(file);
      file.cloudUrl = result.secure_url;
      file.cloudId = result.public_id;
    }
  } catch (error) {
    console.error("Cloudinary upload error:", error);
    const wrapped = new Error("PDF upload failed.");
    wrapped.userMessage = `PDF upload failed: ${error?.message || "Cloudinary error"}`;
    throw wrapped;
  }
}

async function destroyCloudFile(publicId) {
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
  } catch (error) {
    console.error("Could not remove cloud file:", error.message);
  }
}

// Used when saving fails after files were already uploaded
const removeFiles = (files) =>
  Promise.all(files.filter((f) => f.cloudId).map((f) => destroyCloudFile(f.cloudId)));

function localStoredFilename(value) {
  const match = String(value ?? "").trim().match(/^\/(?:circulars|documents)\/pdf\/([A-Za-z0-9-]+\.pdf)$/i);
  return match ? match[1] : null;
}

async function removeStoredPdf(value) {
  const cloud = String(value || "").match(
    /res\.cloudinary\.com\/.+?\/image\/upload\/(?:v\d+\/)?(.+?)\.pdf$/i
  );
  if (cloud) return destroyCloudFile(cloud[1]);

  const filename = localStoredFilename(value);
  if (!filename) return;
  try {
    await fs.promises.unlink(path.join(UPLOAD_DIR, filename));
  } catch (error) {
    if (error.code !== "ENOENT") console.error("Could not delete stored PDF:", error.message);
  }
}

function validatePdfSignatures(req) {
  const bad = fileList(req).find((f) => f.buffer?.subarray(0, 5).toString("ascii") !== "%PDF-");
  return bad ? `The selected file "${bad.originalname}" is not a valid PDF.` : null;
}

/* ================= DATA MAPPING ================= */

function normalizeBody(config, body = {}, files = {}) {
  const data = {};
  for (const field of config.fields) {
    const key = [field, ...(INPUT_ALIASES[field] || [])].find((name) => body[name] != null);
    const value = body[key];

    if (field.endsWith("_date")) data[field] = parseDate(value);
    else if (field.endsWith("_type")) data[field] = normalizeType(value, config.typeDefault);
    else data[field] = files[UPLOAD_NAMES[field]]?.[0]?.cloudUrl ?? normalizeText(value);
  }
  return data;
}

function validate(data) {
  if (!data.document_no) return "Document number is required.";
  if ("notification_date" in data) {
    return data.notification_date ? null : "Enter a valid notification date.";
  }
  return data.circular_date ? null : "Enter a valid date.";
}

// Makes column names lowercase (SR_NO -> sr_no)
const lowerKeys = (row) =>
  row && Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase(), v]));

function mapRecord(config, rawRow) {
  const row = lowerKeys(rawRow);
  const isNotification = config === configs.notifications;
  const record = { id: row[config.key] };

  for (const field of config.fields) {
    let value = row[field] ?? "";
    if (field.endsWith("_date")) value = toDateOnly(row[field]);
    if (field.endsWith("_type")) value = normalizeType(row[field], config.typeDefault);
    record[field] = value;
    if (!isNotification && OUTPUT_ALIASES[field]) record[OUTPUT_ALIASES[field]] = value;
  }

  // Used by the frontend to show the last added record first
  record.created_at = row.created_at ?? null;

  if (isNotification) {
    record.updated_at = row.updated_at ?? null;
  } else {
    record.sr_no = record.srNo = row.sr_no ?? "";
    record.date = record.circular_date.split("-").reverse().join("/");
    if (record.circular_type) record.docType = record.circular_type;
  }
  return record;
}

async function findRow(config, id) {
  const [rows] = await db.execute(
    `SELECT * FROM \`${config.table}\` WHERE \`${config.key}\` = ?`,
    [id]
  );
  return lowerKeys(rows[0]);
}

// Checks section and ID for all routes that need them
function loadConfig(req, res, next) {
  const config = getConfig(req.params.section);
  if (!config) return res.status(404).json({ message: "Section not found." });
  if (req.params.id !== undefined && !validateId(req.params.id)) {
    return res.status(400).json({ message: "Invalid record ID." });
  }
  req.config = config;
  return next();
}

/* ================= ROUTES ================= */

// Old PDFs from local disk. Must be before GET /:section/:id
router.get("/:section/pdf/:filename", async (req, res) => {
  const { section, filename } = req.params;
  if (!["circulars", "documents"].includes(section) || !/^[A-Za-z0-9-]+\.pdf$/i.test(filename)) {
    return res.status(404).json({ message: "PDF not found." });
  }
  const filePath = path.join(UPLOAD_DIR, filename);
  try {
    await fs.promises.access(filePath, fs.constants.R_OK);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.sendFile(filePath);
  } catch {
    return res.status(404).json({ message: "PDF file not found." });
  }
});

// List
router.get("/:section", loadConfig, async (req, res) => {
  const { table, key } = req.config;
  try {
    const [rows] = await db.execute(`SELECT * FROM \`${table}\` ORDER BY \`${key}\` DESC`);
    res.set("Cache-Control", "no-store");
    return res.json(rows.map((row) => mapRecord(req.config, row)));
  } catch (error) {
    console.error("List records error:", error);
    return serverError(res, "Unable to load records.");
  }
});

// View a notification PDF
router.get("/notifications/:id/view", async (req, res) => {
  if (!validateId(req.params.id)) {
    return res.status(400).json({ message: "Invalid notification ID." });
  }
  try {
    const row = await findRow(configs.notifications, Number(req.params.id));
    if (!row?.notification_pdf) {
      return res.status(404).json({ message: "Notification PDF not found." });
    }
    return res.redirect(row.notification_pdf);
  } catch (error) {
    console.error("Notification PDF view error:", error);
    return serverError(res, "Unable to open notification PDF.");
  }
});

// Download
router.get("/:section/:id/download", loadConfig, async (req, res) => {
  const field = String(req.query.field || req.config.pdfFields[0]);
  if (!req.config.pdfFields.includes(field)) {
    return res.status(400).json({ message: "Invalid PDF field." });
  }
  try {
    const row = await findRow(req.config, Number(req.params.id));
    const value = String(row?.[field] ?? "").trim();
    const filename = localStoredFilename(value.replace(/^\/api/, ""));

    if (filename) {
      return res.download(path.join(UPLOAD_DIR, filename), filename, (error) => {
        if (error && !res.headersSent) res.status(404).json({ message: "PDF file not found." });
      });
    }
    if (!/^https?:\/\//i.test(value)) return res.status(404).json({ message: "PDF not found." });
    // Fetch the file here, so the browser saves it instead of opening it
    const drive = value.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/);
    const source = drive ? `https://drive.google.com/uc?export=download&id=${drive[1]}` : value;
    const remote = await fetch(source, { signal: AbortSignal.timeout(30000) });
    const buffer = Buffer.from(await remote.arrayBuffer());

    if (!remote.ok || buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
      return res.status(502).json({
        message: `The saved link did not return a PDF file (status ${remote.status}).`,
      });
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="document-${req.params.id}.pdf"`);
    return res.send(buffer);
  } catch (error) {
    console.error("Download PDF error:", error);
    return serverError(res, "Unable to download PDF.");
  }
});

// Get one
router.get("/:section/:id", loadConfig, async (req, res) => {
  try {
    const row = await findRow(req.config, Number(req.params.id));
    if (!row) return res.status(404).json({ message: "Record not found." });
    return res.json(mapRecord(req.config, row));
  } catch (error) {
    console.error("Get record error:", error);
    return serverError(res, "Unable to load record.");
  }
});

// Add (POST) and Update (PUT), admin only
async function saveRecord(req, res) {
  const { config } = req;
  const id = req.params.id ? Number(req.params.id) : null;

  try {
    const inputError =
      validatePdfSignatures(req) || validate(normalizeBody(config, req.body));
    if (inputError) return res.status(400).json({ message: inputError });

    const oldRow = id ? await findRow(config, id) : null;
    if (id && !oldRow) return res.status(404).json({ message: "Record not found." });

    if (fileList(req).length) {
      if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
        return serverError(res, "Cloudinary is not configured on the server.");
      }
      await attachCloudUrls(req);
    }

    const data = normalizeBody(config, req.body, req.files);
    const columns = [...config.fields];
    const values = columns.map((field) => data[field]);

    if (id) {
      const assignments = columns.map((field) => `\`${field}\` = ?`).join(", ");
      await db.execute(
        `UPDATE \`${config.table}\` SET ${assignments} WHERE \`${config.key}\` = ?`,
        [...values, id]
      );
      // Delete replaced PDFs only after the database update succeeds
      for (const field of config.pdfFields) {
        if (oldRow[field] && oldRow[field] !== data[field]) await removeStoredPdf(oldRow[field]);
      }
      return res.json({ message: "Record updated successfully." });
    }

    if (!config.noSerialColumn) {
      const [[serial]] = await db.execute(
        `SELECT COALESCE(MAX(sr_no), 0) + 1 AS nextSrNo FROM \`${config.table}\``
      );
      columns.unshift("sr_no");
      values.unshift(Number(serial.nextSrNo));
    }

    const [result] = await db.execute(
      `INSERT INTO \`${config.table}\` (${columns.map((c) => `\`${c}\``).join(", ")})
       VALUES (${columns.map(() => "?").join(", ")})`,
      values
    );
    const recordKey = config.key === "id" ? result.insertId : values[0];
    const row = await findRow(config, recordKey);

    return res.status(201).json({
      message: "Record added successfully.",
      id: recordKey,
      record: row ? mapRecord(config, row) : null,
    });
  } catch (error) {
    await removeFiles(fileList(req));
    console.error("Save record error:", error);

    if (error.userMessage) return res.status(502).json({ message: error.userMessage });
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "A duplicate document or serial number already exists." });
    }
    return serverError(res, "Unable to save record.");
  }
}

router.post("/:section", requireAdmin, loadConfig, uploadFields, saveRecord);
router.put("/:section/:id", requireAdmin, loadConfig, uploadFields, saveRecord);

// Delete (admin only)
router.delete("/:section/:id", requireAdmin, loadConfig, async (req, res) => {
  const { config } = req;
  const id = Number(req.params.id);
  try {
    const row = await findRow(config, id);
    if (!row) return res.status(404).json({ message: "Record not found." });

    await db.execute(`DELETE FROM \`${config.table}\` WHERE \`${config.key}\` = ?`, [id]);
    for (const field of config.pdfFields) await removeStoredPdf(row[field]);

    return res.json({ message: "Record deleted successfully." });
  } catch (error) {
    console.error("Delete record error:", error);
    return serverError(res, "Unable to delete record.");
  }
});

module.exports = router;