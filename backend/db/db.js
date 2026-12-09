 

require("dotenv").config();

const mysql = require("mysql2/promise");
const fs = require("fs");
const path = require("path");

const DB_HOST = process.env.DB_HOST;
const DB_PORT = Number(process.env.DB_PORT || 4000);
const DB_USER = process.env.DB_USER;
const DB_PASSWORD = process.env.DB_PASSWORD;
const DB_NAME = process.env.DB_NAME;

const caPath = path.join(__dirname, "..", "certs", "ca.pem");

if (!DB_HOST || !DB_USER || !DB_PASSWORD || !DB_NAME) {
  throw new Error(
    "Missing database environment variables. Check DB_HOST, DB_USER, DB_PASSWORD and DB_NAME."
  );
}

if (!fs.existsSync(caPath)) {
  throw new Error(`Database SSL certificate not found: ${caPath}`);
}

console.log("Database configuration:");
console.log("Host:", DB_HOST);
console.log("Port:", DB_PORT);
console.log("Database:", DB_NAME);
console.log("SSL certificate found:", true);

const pool = mysql.createPool({
  host: DB_HOST,
  port: DB_PORT,
  user: DB_USER,
  password: DB_PASSWORD,
  database: DB_NAME,

  ssl: {
    ca: fs.readFileSync(caPath),
    rejectUnauthorized: true,
  },

  waitForConnections: true,
  connectionLimit: 5,
  queueLimit: 0,
  connectTimeout: 15000,
});

module.exports = pool;





// const pool = mysql.createPool({
//   host: process.env.DB_HOST || "localhost",
//   port: Number(process.env.DB_PORT || 3306),
//   user: process.env.DB_USER || "root",
//   password: process.env.DB_PASSWORD || "",
//   database: process.env.DB_NAME || "census2027",

//   waitForConnections: true,
//   connectionLimit: 10,
//   queueLimit: 0,
// });

// pool
//   .getConnection()
//   .then((connection) => {
//     console.log("MySQL connected successfully!");
//     connection.release();
//   })
//   .catch((error) => {
//     console.error("MySQL connection failed:", error.message);
//   });

// module.exports = pool;
