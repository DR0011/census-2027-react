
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
  path.join(ROOT, "uploads", "documents"),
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

function makeFileName(documentNo, id) {
  const base = String(documentNo || `document-${id}`)
    .replace(/[^\w.-]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return `${base || `document-${id}`}.pdf`;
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

/* ================= FIND LOCAL PDF ================= */

function findLocalFile(link) {
  let clean = String(link || "").trim();

  try {
    clean = decodeURIComponent(clean);
  } catch {
    // Keep original value.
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

    // Prevent paths outside the project directory.
    if (
      resolved !== path.resolve(ROOT) &&
      !resolved.startsWith(path.resolve(ROOT) + path.sep)
    ) {
      continue;
    }

    try {
      if (
        fs.existsSync(resolved) &&
        fs.statSync(resolved).isFile()
      ) {
        fileCache.set(fileName, resolved);
        return resolved;
      }
    } catch {
      // Try next candidate.
    }
  }

  // Search project directory by filename.
  const found = searchByName(ROOT, fileName);

  if (found) {
    fileCache.set(fileName, found);
    console.log("DCO PDF found:", found);
    return found;
  }

  console.error("DCO PDF not found:", link);

  return null;
}

/* ================= VIEW / DOWNLOAD PDF ================= */

async function sendPdf(req, res, mode) {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({
        success: false,
        error: "Document ID is required.",
      });
    }

    /*
      Use id if available.
      If id is NULL, use sr_no.
    */
    const sql = `
      SELECT
        COALESCE(id, sr_no) AS id,
        document_no,
        gujarati_pdf AS link
      FROM circulars_dco
      WHERE COALESCE(id, sr_no) = ?
      LIMIT 1
    `;

    const [rows] = await db.query(sql, [id]);

    if (!rows.length || !rows[0].link) {
      return res.status(404).json({
        success: false,
        error: "Gujarati PDF not found.",
      });
    }

    const link = String(rows[0].link).trim();

    const fileName = makeFileName(
      rows[0].document_no,
      rows[0].id
    );

    const disposition = `${mode}; filename="${fileName}"`;

    /* ---------- CASE 1: EXTERNAL URL / GOOGLE DRIVE ---------- */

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
          error: "Unable to fetch Gujarati PDF.",
        });
      }

      const contentType =
        upstream.headers.get("content-type") || "";

      // Google Drive may return an HTML confirmation page.
      if (contentType.includes("text/html")) {
        return res.redirect(fileUrl);
      }

      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", disposition);

      const length = upstream.headers.get("content-length");

      if (length) {
        res.setHeader("Content-Length", length);
      }

      const stream = Readable.fromWeb(upstream.body);

      stream.on("error", (error) => {
        console.error("DCO PDF stream error:", error);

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

    /* ---------- CASE 2: LOCAL PDF ---------- */

    const filePath = findLocalFile(link);

    if (!filePath) {
      return res.status(404).json({
        success: false,
        error: "Local Gujarati PDF file not found.",
      });
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", disposition);

    return res.sendFile(filePath, (error) => {
      if (error) {
        console.error("DCO local PDF error:", error);

        if (!res.headersSent) {
          res.status(500).json({
            success: false,
            error: "Unable to send Gujarati PDF.",
          });
        }
      }
    });
  } catch (error) {
    console.error("DCO PDF request error:", error);

    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        error: "PDF request failed.",
      });
    }
  }
}

/* ================= GET ALL DCO DOCUMENTS ================= */

// GET /api/documents

router.get("/", async (req, res) => {
  try {
    const sql = `
      SELECT
        COALESCE(id, sr_no) AS id,
        sr_no AS srNo,
        document_no AS documentNo,
        reference_no AS referenceNo,
        DATE_FORMAT(circular_date, '%d/%m/%Y') AS date,
        description_gu AS description,
        circular_type AS type,
        gujarati_pdf AS pdf
      FROM circulars_dco
      ORDER BY
        circular_date DESC,
        COALESCE(id, sr_no) DESC
    `;

    const [rows] = await db.query(sql);

    const data = rows.map((row) => ({
      id: row.id,
      srNo: row.srNo ?? "",
      documentNo: row.documentNo || "",
      referenceNo: row.referenceNo || "",
      date: row.date || "",
      description: row.description || "",
      type: row.type || "",
      pdf: row.pdf || "",
    }));

    return res.status(200).json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error("Documents API error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to fetch documents from database.",
    });
  }
});

/* ================= PDF ROUTES ================= */

// View Gujarati PDF
// GET /api/documents/view/:id

router.get("/view/:id", (req, res) => {
  return sendPdf(req, res, "inline");
});

// Download Gujarati PDF
// GET /api/documents/download/:id

router.get("/download/:id", (req, res) => {
  return sendPdf(req, res, "attachment");
});

module.exports = router;
