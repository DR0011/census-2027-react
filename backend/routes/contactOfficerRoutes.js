
const express = require("express");
const router = express.Router();
const db = require("../db/db");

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
    const {
      officername,
      designation,
      officedesignation,
      phone,
      whatsapp,
      email,
      officeemail,
    } = req.body;

    if (
      !officername ||
      typeof officername !== "string" ||
      !officername.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Officer name is required",
      });
    }

    const [result] = await db.query(
      `INSERT INTO contact_officers (
        officername,
        designation,
        officedesignation,
        phone,
        whatsapp,
        email,
        officeemail
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        officername.trim(),
        designation?.trim() || null,
        officedesignation?.trim() || null,
        phone?.trim() || null,
        whatsapp?.trim() || null,
        email?.trim() || null,
        officeemail?.trim() || null,
      ]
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
      error:
        process.env.NODE_ENV === "production"
          ? undefined
          : error.message,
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

    const {
      officername,
      designation,
      officedesignation,
      phone,
      whatsapp,
      email,
      officeemail,
    } = req.body;

    if (
      !officername ||
      typeof officername !== "string" ||
      !officername.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Officer name is required",
      });
    }

    const [result] = await db.query(
      `UPDATE contact_officers SET
        officername = ?,
        designation = ?,
        officedesignation = ?,
        phone = ?,
        whatsapp = ?,
        email = ?,
        officeemail = ?
      WHERE id = ?`,
      [
        officername.trim(),
        designation?.trim() || null,
        officedesignation?.trim() || null,
        phone?.trim() || null,
        whatsapp?.trim() || null,
        email?.trim() || null,
        officeemail?.trim() || null,
        id,
      ]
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
      error:
        process.env.NODE_ENV === "production"
          ? undefined
          : error.message,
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
      error:
        process.env.NODE_ENV === "production"
          ? undefined
          : error.message,
    });
  }
});

module.exports = router;
