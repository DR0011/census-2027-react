
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const compression = require("compression");
const pool = require("./db/db");

const app = express();
const PORT = process.env.PORT || 5000;

// ======================================================
// MIDDLEWARE
// ======================================================

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "https://dcoofguj.netlify.app",
];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests without origin (Postman, server-to-server)
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error(`CORS blocked: ${origin}`));
    },
    credentials: true,
  })
);

app.use(compression());

app.use(express.json({ limit: "10mb" }));

app.use(express.urlencoded({ extended: true }));

// ======================================================
// ROOT HEALTH CHECK
// ======================================================

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Census 2027 Backend API is running",
    environment: process.env.NODE_ENV || "development",
  });
});

// ======================================================
// API HEALTH CHECK
// ======================================================

app.get("/api", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Census 2027 API is running",
    timestamp: new Date().toISOString(),
  });
});

// ======================================================
// DEPLOYMENT CHECK
// ======================================================

app.get("/deployment-check-2027", (req, res) => {
  res.status(200).json({
    success: true,
    message: "NEW BACKEND CODE IS RUNNING",
    server: "backend/server.js",
    timestamp: new Date().toISOString(),
  });
});

// ======================================================
// DATABASE TEST
// ======================================================

app.get("/api/db-test", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT 1 AS ok");

    res.status(200).json({
      success: true,
      connected: true,
      rows,
    });
  } catch (err) {
    console.error("Database test error:", err);

    res.status(500).json({
      success: false,
      connected: false,
      message: err.message,
    });
  }
});

// ======================================================
// CONTACT OFFICERS DEPLOYMENT TEST
// ======================================================

app.get("/api/contact-officers-debug", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Contact Officers route is registered in server.js",
    timestamp: new Date().toISOString(),
  });
});

// ======================================================
// ROUTES
// ======================================================

// Authentication
app.use("/api/auth", require("./routes/auth"));

// Users
app.use("/api/users", require("./routes/users"));

// Administrative Units
app.use(
  "/api/administrative-units",
  require("./routes/administrativeUnits")
);

// ======================================================
// CONTACT OFFICERS
// Keep this route unchanged
// ======================================================

app.use(
  "/api/contact-officers",
  require("./routes/contactOfficerRoutes")
);

// ======================================================
// CIRCULARS
// ======================================================

app.use("/api/circulars", require("./routes/circulars"));

// ======================================================
// DOCUMENTS
// ======================================================

app.use("/api/documents", require("./routes/documents"));

// ======================================================
// PDF UPLOAD
// ======================================================

app.use("/api/pdfs", require("./routes/pdfUpload.routes"));

// ======================================================
// PASSWORD RESET
// ======================================================

app.use("/api/password-reset", require("./routes/passwordReset"));

// ======================================================
// GENERIC API ROUTE - ALWAYS LAST
// ======================================================

app.use("/api", require("./routes/circularsDocuments"));

// ======================================================
// 404 HANDLER
// ======================================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// ======================================================
// GLOBAL ERROR HANDLER
// ======================================================

app.use((err, req, res, next) => {
  console.error("Backend error:", err);

  if (res.headersSent) {
    return next(err);
  }

  const isProduction = process.env.NODE_ENV === "production";

  res.status(err.status || 500).json({
    success: false,
    message: isProduction
      ? "Internal server error"
      : err.message || "Internal server error",
  });
});

// ======================================================
// START SERVER
// ======================================================

app.listen(PORT, "0.0.0.0", () => {
  console.log("----------------------------------------");
  console.log("CENSUS 2027 BACKEND STARTED");
  console.log(`Port: ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
  console.log("API Health Check: /api");
  console.log("Contact Officers route: /api/contact-officers");
  console.log("Deployment check: /deployment-check-2027");
  console.log("----------------------------------------");
});
