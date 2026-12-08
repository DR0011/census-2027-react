
const express = require("express");
const path = require("path");
const fs = require("fs");
const { Readable } = require("stream");

const router = express.Router();
const db = require("../db/db");

/* ================= LOCAL PDF FOLDERS ================= */

const ROOT = path.join(__dirname, "..");

const PDF_ROOTS = [
  path.join(ROOT, "pdfs"),
  path.join(ROOT, "uploads"),
  path.join(ROOT, "uploads", "circulars"),
  path.join(ROOT, "public"),
  path.join(ROOT, "public", "pdfs"),
  path.join(ROOT, "public", "uploads"),
];

/* ================= HELPERS ================= */

function getDriveId(url) {
  const text = String(url || "");

  const match =
    text.match(/drive\.google\.com\/file\/d\/([\w-]+)/i) ||
    text.match(/[?&]id=([\w-]+)/i);

  return match ? match[1] : "";
}

function makeFileName(documentNo, id, lang) {
  const base = String(documentNo || `circular-${id}`)
    .replace(/[^\w.-]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return `${base || `circular-${id}`}-${lang}.pdf`;
}

const SKIP_DIRS = new Set(["node_modules", ".git"]);
const fileCache = new Map();

/* ================= SEARCH LOCAL PDF ================= */

function searchByName(dir, name, depth = 0) {
  if (depth > 8) return null;

  let entries;

  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }

  for (const entry of entries) {
    if (entry.isFile() && entry.name === name) {
      return path.join(dir, entry.name);
    }
  }

  for (const entry of entries) {
    if (entry.isDirectory() && !SKIP_DIRS.has(entry.name)) {
      const found = searchByName(
        path.join(dir, entry.name),
        name,
        depth + 1
      );

      if (found) return found;
    }
  }

  return null;
}

/* ================= FIND LOCAL FILE ================= */

function findLocalFile(link) {
  let clean = String(link || "").trim();

  try {
    clean = decodeURIComponent(clean);
  } catch {
    // Keep original value if decoding fails.
  }

  clean = clean
    .replace(/\\/g, "/")
    .replace(/^\/?api\//i, "")
    .replace(/^\/+/, "");

  const fileName = path.basename(clean);

  const cached = fileCache.get(fileName);

  if (cached && fs.existsSync(cached)) {
    return cached;
  }

  const candidates = [];

  for (const root of PDF_ROOTS) {
    candidates.push(path.join(root, clean));
    candidates.push(path.join(root, fileName));
  }

  candidates.push(path.join(ROOT, clean));

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);

    // Ensure file stays inside the project directory.
    if (
      resolved !== path.resolve(ROOT) &&
      !resolved.startsWith(path.resolve(ROOT) + path.sep)
    ) {
      continue;
    }

    try {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        fileCache.set(fileName, resolved);
        return resolved;
      }
    } catch {
      // Try the next candidate.
    }
  }

  // Search project folders by exact filename.
  const found = searchByName(ROOT, fileName);

  if (found) {
    fileCache.set(fileName, found);
    console.log("PDF found at:", found);
    return found;
  }

  console.error("PDF not found. Link in DB:", link);

  return null;
}

/* ================= VIEW / DOWNLOAD PDF ================= */

/**
 * mode:
 * inline      = View PDF in browser
 * attachment = Download PDF
 */
async function sendPdf(req, res, mode) {
  try {
    const { id, lang } = req.params;

    if (!id || !["en", "hi"].includes(lang)) {
      return res.status(400).json({
        success: false,
        error: "Invalid PDF request.",
      });
    }

    const column = lang === "en" ? "link_en" : "link_hi";

    /*
      IMPORTANT:
      COALESCE uses id when available.
      If id is NULL, it uses sr_no instead.
    */
    const sql = `
      SELECT
        COALESCE(id, sr_no) AS id,
        document_no,
        ${column} AS link
      FROM circular_original
      WHERE COALESCE(id, sr_no) = ?
      LIMIT 1
    `;

    const [rows] = await db.query(sql, [id]);

    if (!rows.length || !rows[0].link) {
      return res.status(404).json({
        success: false,
        error: "PDF not found for this circular.",
      });
    }

    const link = String(rows[0].link).trim();

    const fileName = makeFileName(
      rows[0].document_no,
      rows[0].id,
      lang
    );

    const disposition = `${mode}; filename="${fileName}"`;

    /* ---------- CASE 1: GOOGLE DRIVE / EXTERNAL URL ---------- */

    if (/^https?:\/\//i.test(link)) {
      const driveId = getDriveId(link);

      const fileUrl = driveId
        ? `https://drive.google.com/uc?export=download&id=${driveId}`
        : link;

      const upstream = await fetch(fileUrl, {
        redirect: "follow",
      });

      if (!upstream.ok || !upstream.body) {
        return res.status(502).json({
          success: false,
          error: "Unable to fetch PDF from external URL.",
        });
      }

      const contentType =
        upstream.headers.get("content-type") || "";

      /*
        Google Drive sometimes returns an HTML confirmation page
        instead of the PDF file.
      */
      if (contentType.includes("text/html")) {
        return res.redirect(fileUrl);
      }

      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", disposition);

      const contentLength =
        upstream.headers.get("content-length");

      if (contentLength) {
        res.setHeader("Content-Length", contentLength);
      }

      const stream = Readable.fromWeb(upstream.body);

      stream.on("error", (error) => {
        console.error("PDF stream error:", error);

        if (!res.headersSent) {
          res.status(500).json({
            success: false,
            error: "Unable to stream PDF.",
          });
        } else {
          res.destroy(error);
        }
      });

      return stream.pipe(res);
    }

    /* ---------- CASE 2: LOCAL PDF FILE ---------- */

    const filePath = findLocalFile(link);

    if (!filePath) {
      return res.status(404).json({
        success: false,
        error: "Local PDF file not found.",
      });
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", disposition);

    return res.sendFile(filePath, (error) => {
      if (error) {
        console.error("Local PDF send error:", error);

        if (!res.headersSent) {
          res.status(500).json({
            success: false,
            error: "Unable to send PDF file.",
          });
        }
      }
    });
  } catch (error) {
    console.error("PDF send error:", error);

    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        error: "PDF request failed.",
      });
    }
  }
}

/* ================= GET ALL ORGI CIRCULARS ================= */

// GET /api/circulars
router.get("/", async (req, res) => {
  try {
    const sql = `
      SELECT
        COALESCE(id, sr_no) AS id,
        sr_no AS srNo,
        document_no AS documentNo,
        reference_no_en AS referenceNoEn,
        reference_no_hi AS referenceNoHi,
        DATE_FORMAT(circular_date, '%d/%m/%Y') AS date,
        description_en AS descriptionEn,
        description_hi AS descriptionHi,
        link_en AS englishPdf,
        link_hi AS hindiPdf,
        doc_type AS docType
      FROM circular_original
      ORDER BY
        circular_date DESC,
        COALESCE(id, sr_no) DESC
    `;

    const [rows] = await db.query(sql);

    const data = rows.map((row) => ({
      id: row.id,
      srNo: row.srNo ?? "",
      documentNo: row.documentNo || "",
      referenceNo: row.referenceNoEn || row.referenceNoHi || "",
      referenceNoHi: row.referenceNoHi || "",
      date: row.date || "",
      descriptionEn: row.descriptionEn || "",
      descriptionHi: row.descriptionHi || "",
      englishPdf: row.englishPdf || "",
      hindiPdf: row.hindiPdf || "",
      docType: row.docType || "",
    }));

    res.setHeader(
      "Content-Type",
      "application/json; charset=utf-8"
    );

    return res.status(200).json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error("Circulars API error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to fetch circulars from database.",
    });
  }
});

/* ================= PDF ROUTES ================= */

// View English/Hindi PDF
// GET /api/circulars/view/:id/:lang

router.get("/view/:id/:lang", (req, res) => {
  return sendPdf(req, res, "inline");
});

// Download English/Hindi PDF
// GET /api/circulars/download/:id/:lang

router.get("/download/:id/:lang", (req, res) => {
  return sendPdf(req, res, "attachment");
});

module.exports = router;
