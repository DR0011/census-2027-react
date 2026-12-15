const express = require("express");
const router = express.Router();
const db = require("../db/db");

// Database columns, in the same order as the form.
// These names have spaces, so they are always wrapped in backticks in SQL.
const COLUMNS = [
  "Name",
  "Designation",
  "Census Designation",
  "District",
  "Mobile Number",
  "WhatsApp Number",
  "Official mail ID",
  "Personal Gmail ID",
];

const columnList = COLUMNS.map((c) => `\`${c}\``).join(", ");

// Read the 8 values from the request body: trimmed text, or null when empty.
const readValues = (body) =>
  COLUMNS.map((column) => {
    const value = body[column];
    return typeof value === "string" && value.trim() ? value.trim() : null;
  });

const hasName = (body) =>
  typeof body.Name === "string" && body.Name.trim().length > 0;

const errorDetails = (error) =>
  process.env.NODE_ENV === "production" ? undefined : error.message;

// ==========================================
// TEST CONTACT OFFICERS API
// ==========================================
router.get("/test", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Contact Officers API is working",
  });
});

// ==========================================
// GET ALL CONTACT OFFICERS
// ==========================================
router.get("/", async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT * FROM contact_officers ORDER BY id DESC"
    );

    return res.status(200).json({
      success: true,
      count: rows.length,
      data: rows,
    });
  } catch (error) {
    console.error("CONTACT OFFICERS DATABASE ERROR:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch contact officers",
      error: error.message,
      code: error.code,
      errno: error.errno,
    });
  }
});

// ==========================================
// ADD CONTACT OFFICER
// ==========================================
router.post("/", async (req, res) => {
  try {
    if (!hasName(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Name is required",
      });
    }

    const [result] = await db.query(
      `INSERT INTO contact_officers (${columnList})
       VALUES (${COLUMNS.map(() => "?").join(", ")})`,
      readValues(req.body)
    );

    res.status(201).json({
      success: true,
      message: "Contact officer added successfully",
      id: result.insertId,
    });
  } catch (error) {
    console.error("Add Contact Officer Error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to add contact officer",
      error: errorDetails(error),
    });
  }
});

// ==========================================
// UPDATE CONTACT OFFICER
// ==========================================
router.put("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!/^\d+$/.test(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid contact officer ID",
      });
    }

    if (!hasName(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Name is required",
      });
    }

    const [result] = await db.query(
      `UPDATE contact_officers SET
        ${COLUMNS.map((c) => `\`${c}\` = ?`).join(", ")}
       WHERE id = ?`,
      [...readValues(req.body), id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Contact officer not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Contact officer updated successfully",
    });
  } catch (error) {
    console.error("Update Contact Officer Error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update contact officer",
      error: errorDetails(error),
    });
  }
});

// ==========================================
// DELETE CONTACT OFFICER
// ==========================================
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!/^\d+$/.test(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid contact officer ID",
      });
    }

    const [result] = await db.query(
      "DELETE FROM contact_officers WHERE id = ?",
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Contact officer not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Contact officer deleted successfully",
    });
  } catch (error) {
    console.error("Delete Contact Officer Error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to delete contact officer",
      error: errorDetails(error),
    });
  }
});

module.exports = router;
