
const express = require("express");
const router = express.Router();
const db = require("../db/db");

// ==========================================
// GET ALL CONTACT OFFICERS
// ==========================================
router.get("/", async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT *
      FROM contact_officers
      ORDER BY id DESC
    `);

    res.status(200).json({
      success: true,
      data: rows
    });

  } catch (error) {
    console.error("Fetch Contact Officers:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch contact officers"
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
      officeemail
    } = req.body;

    if (!officername || !officername.trim()) {
      return res.status(400).json({
        success: false,
        message: "Officer name is required"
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
        designation || null,
        officedesignation || null,
        phone || null,
        whatsapp || null,
        email || null,
        officeemail || null
      ]
    );

    res.status(201).json({
      success: true,
      message: "Contact officer added successfully",
      id: result.insertId
    });

  } catch (error) {
    console.error("Add Contact Officer:", error);

    res.status(500).json({
      success: false,
      message: "Failed to add contact officer"
    });
  }
});

// ==========================================
// UPDATE CONTACT OFFICER
// ==========================================
router.put("/:id", async (req, res) => {
  try {
    const {
      officername,
      designation,
      officedesignation,
      phone,
      whatsapp,
      email,
      officeemail
    } = req.body;

    if (!officername || !officername.trim()) {
      return res.status(400).json({
        success: false,
        message: "Officer name is required"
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
        designation || null,
        officedesignation || null,
        phone || null,
        whatsapp || null,
        email || null,
        officeemail || null,
        req.params.id
      ]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Contact officer not found"
      });
    }

    res.json({
      success: true,
      message: "Contact officer updated successfully"
    });

  } catch (error) {
    console.error("Update Contact Officer:", error);

    res.status(500).json({
      success: false,
      message: "Failed to update contact officer"
    });
  }
});

// ==========================================
// DELETE CONTACT OFFICER
// ==========================================
router.delete("/:id", async (req, res) => {
  try {
    const [result] = await db.query(
      "DELETE FROM contact_officers WHERE id = ?",
      [req.params.id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({
        success: false,
        message: "Contact officer not found"
      });
    }

    res.json({
      success: true,
      message: "Contact officer deleted successfully"
    });

  } catch (error) {
    console.error("Delete Contact Officer:", error);

    res.status(500).json({
      success: false,
      message: "Failed to delete contact officer"
    });
  }
});

module.exports = router;
