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

/* ================= CLOUDINARY ================= */

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

function cloudinaryReady() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

// Old PDFs (uploaded before Cloudinary) are on local disk here.
const UPLOAD_DIR = path.resolve(process.cwd(), "uploads", "circular-pdfs");

const configs = {
  circulars: {
    table: "circular_original",
    key: "id",
    fields: [
      "document_no", "reference_no_en", "reference_no_hi", "circular_date",
      "description_en", "description_hi", "link_en", "link_hi", "doc_type",
    ],
    pdfFields: ["link_en", "link_hi"],
  },
  documents: {
    table: "circulars_dco",
    key: "sr_no",
    fields: [
      "document_no", "reference_no", "circular_date",
      "description_gu", "gujarati_pdf", "circular_type",
    ],
    pdfFields: ["gujarati_pdf"],
  },
  notifications: {
    table: "notification",
    key: "id",
    noSerialColumn: true,
    fields: [
      "document_no", "reference_no", "notification_date", "description_en",
      "description_gu", "notification_pdf", "notification_type",
    ],
    pdfFields: ["notification_pdf"],
  },
};

// Old / alternative section names that should still work.
const SECTION_ALIASES = { notification: "notifications" };

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 3 },
  fileFilter: (_req, file, callback) => {
    const isPdfExtension = /\.pdf$/i.test(file.originalname);
    const isPdfMime =
      file.mimetype === "application/pdf" ||
      file.mimetype === "application/octet-stream";

    if (!isPdfExtension || !isPdfMime) {
      const error = new Error("Only PDF files are allowed.");
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  },
});

/* ================= HELPERS ================= */

function canonicalSection(section) {
  const name = String(section || "");
  return Object.prototype.hasOwnProperty.call(SECTION_ALIASES, name)
    ? SECTION_ALIASES[name]
    : name;
}

function getConfig(section) {
  const name = canonicalSection(section);
  return Object.prototype.hasOwnProperty.call(configs, name) ? configs[name] : null;
}

function normalizeText(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text || null;
}

function normalizeType(value, fallback) {
  const text = normalizeText(value);
  if (!text) return fallback;
  if (text.toUpperCase() === "ORGI") return TYPE_ORGI;
  if (text.toUpperCase() === "DCO") return TYPE_DCO;
  return text;
}

function isValidDate(value) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function parseDate(value) {
  const text = normalizeText(value);
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return isValidDate(text) ? text : null;

  const match = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!match) return null;

  const date = `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  return isValidDate(date) ? date : null;
}

function formatDate(value) {
  if (!value) return "";
  if (value instanceof Date) {
    const day = String(value.getUTCDate()).padStart(2, "0");
    const month = String(value.getUTCMonth() + 1).padStart(2, "0");
    return `${day}/${month}/${value.getUTCFullYear()}`;
  }
  const text = String(value).slice(0, 10);
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : text;
}

function validateId(id) {
  const text = String(id ?? "").trim();
  return /^[1-9]\d*$/.test(text) && Number.isSafeInteger(Number(text));
}

function getRowId(row, key = "id") {
  if (!row) return null;
  if (row[key] !== undefined && row[key] !== null) return row[key];

  const wanted = String(key).toLowerCase();
  const actualKey = Object.keys(row).find((item) => item.toLowerCase() === wanted);
  return actualKey ? row[actualKey] ?? null : null;
}

function fileList(req) {
  return Object.values(req.files || {}).flat();
}

function sendServerError(res, message) {
  return res.status(500).json({ message });
}

// Allows only a logged-in admin (HS256 JWT with a "role" field)
function requireAdmin(req, res, next) {
  const secret = process.env.JWT_SECRET;
  if (!secret) return sendServerError(res, "JWT_SECRET is not configured.");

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
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: "census-2027/circulars",
        public_id: crypto.randomUUID(),
        resource_type: "image", // Cloudinary stores PDFs as the image type
      },
      (error, result) => (error ? reject(error) : resolve(result))
    );
    stream.end(file.buffer);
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

function cloudPublicId(url) {
  const match = String(url || "").match(
    /res\.cloudinary\.com\/.+?\/image\/upload\/(?:v\d+\/)?(.+?)\.pdf$/i
  );
  return match ? match[1] : null;
}

// Used when saving fails after files were already uploaded
async function removeFiles(files = []) {
  await Promise.all(
    files.map(async (file) => {
      if (!file?.cloudId) return;
      try {
        await cloudinary.uploader.destroy(file.cloudId, { resource_type: "image" });
      } catch (error) {
        console.error("Could not remove cloud file:", error.message);
      }
    })
  );
}

function localStoredFilename(value) {
  const match = String(value ?? "")
    .trim()
    .match(/^\/circulars\/pdf\/([A-Za-z0-9-]+\.pdf)$/i);
  return match ? match[1] : null;
}

async function removeStoredPdf(value) {
  const publicId = cloudPublicId(value);
  const filename = localStoredFilename(value);

  try {
    if (publicId) {
      await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
    } else if (filename) {
      await fs.promises.unlink(path.join(UPLOAD_DIR, filename));
    }
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Could not delete stored PDF:", error.message);
    }
  }
}

function validatePdfSignatures(req) {
  for (const file of fileList(req)) {
    const header = file.buffer ? file.buffer.subarray(0, 5).toString("ascii") : "";
    if (header !== "%PDF-") {
      return `The selected file "${file.originalname}" is not a valid PDF.`;
    }
  }
  return null;
}

/* ================= DATA MAPPING ================= */

function validate(section, data) {
  if (!data.document_no) return "Document number is required.";

  const isNotification = canonicalSection(section) === "notifications";
  const dateField = isNotification ? "notification_date" : "circular_date";

  if (!data[dateField]) {
    return isNotification ? "Notification date is required." : "Date is required.";
  }
  if (!isValidDate(data[dateField])) return "Enter a valid date.";
  return null;
}

function normalizeBody(sectionName, body = {}, files = {}) {
  const section = canonicalSection(sectionName);
  const circularDate = parseDate(
    body.circular_date ?? body.circularDate ?? body.date ?? body.document_date
  );
  const documentNo = normalizeText(body.document_no ?? body.documentNo);

  if (section === "circulars") {
    return {
      document_no: documentNo,
      reference_no_en: normalizeText(
        body.reference_no_en ?? body.referenceNoEn ?? body.referenceNo ?? body.reference_no
      ),
      reference_no_hi: normalizeText(body.reference_no_hi ?? body.referenceNoHi),
      circular_date: circularDate,
      description_en: normalizeText(body.description_en ?? body.descriptionEn),
      description_hi: normalizeText(body.description_hi ?? body.descriptionHi),
      link_en:
        files.english_pdf?.cloudUrl ??
        normalizeText(body.link_en ?? body.englishPdf ?? body.pdf_url),
      link_hi:
        files.hindi_pdf?.cloudUrl ?? normalizeText(body.link_hi ?? body.hindiPdf),
      doc_type: normalizeType(
        body.doc_type ?? body.docType ?? body.circular_type ?? body.type,
        TYPE_ORGI
      ),
    };
  }

  if (section === "notifications") {
    return {
      document_no: documentNo,
      reference_no: normalizeText(body.reference_no ?? body.referenceNo),
      notification_date: parseDate(
        body.notification_date ?? body.notificationDate ?? body.date
      ),
      description_en: normalizeText(body.description_en ?? body.descriptionEn),
      description_gu: normalizeText(body.description_gu ?? body.descriptionGu),
      notification_pdf:
        files.notification_pdf_file?.cloudUrl ??
        normalizeText(body.notification_pdf ?? body.notificationPdf),
      notification_type:
        normalizeText(body.notification_type ?? body.notificationType) || "Notification",
    };
  }

  return {
    document_no: documentNo,
    reference_no: normalizeText(body.reference_no ?? body.referenceNo),
    circular_date: circularDate,
    description_gu: normalizeText(
      body.description_gu ?? body.descriptionGu ?? body.gujarati_description ??
        body.gujaratiDescription ?? body.description ?? body.Description
    ),
    gujarati_pdf:
      files.gujarati_pdf_file?.cloudUrl ??
      normalizeText(
        body.gujarati_pdf ?? body.gujaratiPdf ?? body.gujaratiPDF ??
          body.gujarati_pdf_url ?? body.pdf_url_gu ?? body.pdfUrl ?? body.pdf_url ??
          body["Gujarati PDF"] ?? body["Gujarati Pdf"] ?? body["PDF Link"]
      ),
    circular_type: normalizeType(
      body.circular_type ?? body.circularType ?? body.docType ??
        body.document_type ?? body.type,
      TYPE_DCO
    ),
  };
}

function mapRecord(sectionName, row, key = "id") {
  const section = canonicalSection(sectionName);
  const id = getRowId(row, key);

  if (section === "notifications") {
    return {
      id,
      document_no: row.document_no ?? "",
      reference_no: row.reference_no ?? "",
      notification_date: row.notification_date,
      description_en: row.description_en ?? "",
      description_gu: row.description_gu ?? "",
      notification_pdf: row.notification_pdf ?? "",
      notification_type: row.notification_type ?? "Notification",
      created_at: row.created_at ?? null,
      updated_at: row.updated_at ?? null,
    };
  }

  const common = {
    id,
    sr_no: row.sr_no ?? "",
    srNo: row.sr_no ?? "",
    document_no: row.document_no ?? "",
    documentNo: row.document_no ?? "",
    circular_date: row.circular_date,
    date: formatDate(row.circular_date),
  };

  if (section === "circulars") {
    const type = normalizeType(row.doc_type, TYPE_ORGI);
    return {
      ...common,
      reference_no_en: row.reference_no_en ?? "",
      referenceNoEn: row.reference_no_en ?? "",
      reference_no_hi: row.reference_no_hi ?? "",
      referenceNoHi: row.reference_no_hi ?? "",
      description_en: row.description_en ?? "",
      descriptionEn: row.description_en ?? "",
      description_hi: row.description_hi ?? "",
      descriptionHi: row.description_hi ?? "",
      link_en: row.link_en ?? "",
      englishPdf: row.link_en ?? "",
      link_hi: row.link_hi ?? "",
      hindiPdf: row.link_hi ?? "",
      doc_type: type,
      docType: type,
    };
  }

  const type = normalizeType(row.circular_type, TYPE_DCO);
  return {
    ...common,
    reference_no: row.reference_no ?? "",
    referenceNo: row.reference_no ?? "",
    description_gu: row.description_gu ?? "",
    descriptionGu: row.description_gu ?? "",
    gujarati_pdf: row.gujarati_pdf ?? "",
    gujaratiPdf: row.gujarati_pdf ?? "",
    circular_type: type,
    circularType: type,
    docType: type,
  };
}

function bodyFiles(files) {
  return {
    english_pdf: files.english_pdf?.[0],
    hindi_pdf: files.hindi_pdf?.[0],
    gujarati_pdf_file: files.gujarati_pdf_file?.[0],
    notification_pdf_file: files.notification_pdf_file?.[0],
  };
}

const uploadFields = upload.fields([
  { name: "english_pdf", maxCount: 1 },
  { name: "hindi_pdf", maxCount: 1 },
  { name: "gujarati_pdf_file", maxCount: 1 },
  { name: "notification_pdf_file", maxCount: 1 },
]);

const CLOUDINARY_MISSING =
  "Cloudinary is not configured on the server. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.";

/* ================= ROUTES ================= */

// Serve an OLD PDF from local disk. Must be before GET /:section/:id
router.get("/:section/pdf/:filename", async (req, res) => {
  const { section, filename } = req.params;

  if (!["circulars", "documents"].includes(section)) {
    return res.status(404).json({ message: "PDF not found." });
  }
  if (!/^[A-Za-z0-9-]+\.pdf$/i.test(filename)) {
    return res.status(400).json({ message: "Invalid PDF filename." });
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
router.get("/:section", async (req, res) => {
  const { section } = req.params;
  const config = getConfig(section);
  if (!config) return res.status(404).json({ message: "Section not found." });

  try {
    const [rows] = await db.execute(
      `SELECT * FROM \`${config.table}\` ORDER BY \`${config.key}\` DESC`
    );
    res.set("Cache-Control", "no-store");
    return res.json(rows.map((row) => mapRecord(section, row, config.key)));
  } catch (error) {
    console.error(`List ${section} records error:`, error);
    return sendServerError(res, "Unable to load records.");
  }
});

// View a notification PDF
router.get("/notifications/:id/view", async (req, res) => {
  if (!validateId(req.params.id)) {
    return res.status(400).json({ message: "Invalid notification ID." });
  }

  try {
    const [rows] = await db.execute(
      "SELECT notification_pdf FROM notification WHERE id = ?",
      [Number(req.params.id)]
    );
    if (!rows.length || !rows[0].notification_pdf) {
      return res.status(404).json({ message: "Notification PDF not found." });
    }
    return res.redirect(rows[0].notification_pdf);
  } catch (error) {
    console.error("Notification PDF view error:", error);
    return sendServerError(res, "Unable to open notification PDF.");
  }
});

// Download for ORGI, DCO and Notification PDFs
router.get("/:section/:id/download", async (req, res) => {
  const { section, id } = req.params;
  const config = getConfig(section);

  if (!config || !validateId(id)) {
    return res.status(404).json({ message: "PDF not found." });
  }

  const field = String(req.query.field || config.pdfFields[0]);
  if (!config.pdfFields.includes(field)) {
    return res.status(400).json({ message: "Invalid PDF field." });
  }

  try {
    const [rows] = await db.execute(
      `SELECT \`${field}\` FROM \`${config.table}\` WHERE \`${config.key}\` = ?`,
      [Number(id)]
    );
    const value = String(rows[0]?.[field] ?? "").trim();

    const filename = localStoredFilename(value.replace(/^\/api/, ""));
    if (filename) {
      return res.download(path.join(UPLOAD_DIR, filename), filename, (error) => {
        if (error && !res.headersSent) {
          res.status(404).json({ message: "PDF file not found." });
        }
      });
    }

    if (!/^https?:\/\//i.test(value)) {
      return res.status(404).json({ message: "PDF not found." });
    }

    return res.redirect(value.replace("/image/upload/", "/image/upload/fl_attachment/"));
  } catch (error) {
    console.error(`Download ${section} PDF error:`, error);
    return sendServerError(res, "Unable to download PDF.");
  }
});

// Get one
router.get("/:section/:id", async (req, res) => {
  const { section, id } = req.params;
  const config = getConfig(section);

  if (!config) return res.status(404).json({ message: "Section not found." });
  if (!validateId(id)) return res.status(400).json({ message: "Invalid record ID." });

  try {
    const [rows] = await db.execute(
      `SELECT * FROM \`${config.table}\` WHERE \`${config.key}\` = ?`,
      [Number(id)]
    );
    if (!rows.length) return res.status(404).json({ message: "Record not found." });
    return res.json(mapRecord(section, rows[0], config.key));
  } catch (error) {
    console.error(`Get ${section} record error:`, error);
    return sendServerError(res, "Unable to load record.");
  }
});

// Add (admin only)
router.post("/:section", requireAdmin, uploadFields, async (req, res) => {
  const { section } = req.params;
  const config = getConfig(section);
  const files = req.files || {};

  if (!config) return res.status(404).json({ message: "Section not found." });

  const sectionName = canonicalSection(section);

  try {
    const inputError =
      validatePdfSignatures(req) ||
      validate(sectionName, normalizeBody(sectionName, req.body, {}));
    if (inputError) return res.status(400).json({ message: inputError });

    if (fileList(req).length) {
      if (!cloudinaryReady()) return sendServerError(res, CLOUDINARY_MISSING);
      await attachCloudUrls(req);
    }

    const data = normalizeBody(sectionName, req.body, bodyFiles(files));
    const columns = [...config.fields];
    const values = config.fields.map((field) => data[field]);
    let recordKey;

    if (!config.noSerialColumn) {
      const [[serialRow]] = await db.execute(
        `SELECT COALESCE(MAX(sr_no), 0) + 1 AS nextSrNo FROM \`${config.table}\``
      );
      columns.unshift("sr_no");
      values.unshift(Number(serialRow.nextSrNo));
      recordKey = values[0];
    }

    const columnNames = columns.map((field) => `\`${field}\``).join(", ");
    const placeholders = columns.map(() => "?").join(", ");

    const [result] = await db.execute(
      `INSERT INTO \`${config.table}\` (${columnNames}) VALUES (${placeholders})`,
      values
    );

    if (config.key === "id") recordKey = result.insertId;

    const [rows] = await db.execute(
      `SELECT * FROM \`${config.table}\` WHERE \`${config.key}\` = ?`,
      [recordKey]
    );

    return res.status(201).json({
      message: "Record added successfully.",
      id: recordKey,
      record: rows.length ? mapRecord(sectionName, rows[0], config.key) : null,
    });
  } catch (error) {
    await removeFiles(fileList(req));
    console.error(`Create ${section} record error:`, error);

    if (error.userMessage) return res.status(502).json({ message: error.userMessage });
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        message: "A duplicate document number or serial number already exists.",
      });
    }
    return sendServerError(res, "Unable to create record.");
  }
});

// Update (admin only)
router.put("/:section/:id", requireAdmin, uploadFields, async (req, res) => {
  const { section, id } = req.params;
  const config = getConfig(section);

  if (!config) return res.status(404).json({ message: "Section not found." });
  if (!validateId(id)) {
    return res.status(400).json({
      message: "Invalid record ID. Refresh the list and try again.",
    });
  }

  const sectionName = canonicalSection(section);

  try {
    const signatureError = validatePdfSignatures(req);
    if (signatureError) return res.status(400).json({ message: signatureError });

    const [oldRows] = await db.execute(
      `SELECT * FROM \`${config.table}\` WHERE \`${config.key}\` = ?`,
      [Number(id)]
    );
    if (!oldRows.length) return res.status(404).json({ message: "Record not found." });

    const validationError = validate(
      sectionName,
      normalizeBody(sectionName, req.body, {})
    );
    if (validationError) return res.status(400).json({ message: validationError });

    if (fileList(req).length) {
      if (!cloudinaryReady()) return sendServerError(res, CLOUDINARY_MISSING);
      await attachCloudUrls(req);
    }

    const data = normalizeBody(sectionName, req.body, bodyFiles(req.files || {}));
    const assignments = config.fields.map((field) => `\`${field}\` = ?`).join(", ");

    const [result] = await db.execute(
      `UPDATE \`${config.table}\` SET ${assignments} WHERE \`${config.key}\` = ?`,
      [...config.fields.map((field) => data[field]), Number(id)]
    );

    if (result.affectedRows === 0) {
      const [checkRows] = await db.execute(
        `SELECT 1 FROM \`${config.table}\` WHERE \`${config.key}\` = ?`,
        [Number(id)]
      );
      if (!checkRows.length) {
        await removeFiles(fileList(req));
        return res.status(404).json({ message: "Record not found." });
      }
    }

    // Delete replaced PDFs only after the database update succeeds.
    for (const field of config.pdfFields) {
      if (oldRows[0][field] && oldRows[0][field] !== data[field]) {
        await removeStoredPdf(oldRows[0][field]);
      }
    }

    return res.json({ message: "Record updated successfully." });
  } catch (error) {
    await removeFiles(fileList(req));
    console.error(`Update ${section} record error:`, error);

    if (error.userMessage) return res.status(502).json({ message: error.userMessage });
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "A duplicate document number already exists." });
    }
    return sendServerError(res, "Unable to update record.");
  }
});

// Delete (admin only)
router.delete("/:section/:id", requireAdmin, async (req, res) => {
  const { section, id } = req.params;
  const config = getConfig(section);

  if (!config) return res.status(404).json({ message: "Section not found." });
  if (!validateId(id)) {
    return res.status(400).json({
      message: "Invalid record ID. Refresh the list and try again.",
    });
  }

  try {
    const [rows] = await db.execute(
      `SELECT * FROM \`${config.table}\` WHERE \`${config.key}\` = ?`,
      [Number(id)]
    );
    if (!rows.length) {
      return res.status(404).json({
        message: "Record not found. Refresh the list and try again.",
      });
    }

    const [result] = await db.execute(
      `DELETE FROM \`${config.table}\` WHERE \`${config.key}\` = ?`,
      [Number(id)]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Record not found." });
    }

    for (const field of config.pdfFields) {
      await removeStoredPdf(rows[0][field]);
    }

    return res.json({ message: "Record deleted successfully." });
  } catch (error) {
    console.error(`Delete ${section} record error:`, error);
    return sendServerError(res, "Unable to delete record.");
  }
});

module.exports = router;
