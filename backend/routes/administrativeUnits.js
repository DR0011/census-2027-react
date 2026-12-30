// backend/routes/administrativeUnits.js
const express = require("express");
const router = express.Router();
const db = require("../db/db");

// friendly headings; any column not listed here shows with its database name
const TITLES = {
  stsh2027: "State Code", stname2027: "State / UT Name",
  revdtsh2027: "District Code", dtname2027: "District Name",
  revsdsh2027: "Sub-District Code", sdname2027: "Sub-District Name",
  revvtsh2027: "Village / Town Code", vtname2027: "Village / Town Name",
  vtcivic2027: "Civic Status", vtru2027: "Type", pop_2011: "Population 2011",
  ward2027: "Ward Code", vpname2027: "Ward Name",
  hlb2027: "HLB No.", fullhlb2027: "Full HLB Code",
  hlo_hh: "Households", hlo_pop: "Population",
};
// Gujarat is listed first in every table, then the UT rows (state code of Gujarat)
const FIRST_STATE_CODE = "25";
const TYPE_COLUMN = "vtcivic2027"; // RV, FV, UV for villages; M, M.Corp ... for towns
const IS_VILLAGE = `${TYPE_COLUMN} IN ('RV', 'FV', 'UV')`;
// "M Corp (Part)" rows are not listed anywhere (compared without spaces, dots or brackets)
const NOT_HIDDEN_TYPE = `LOWER(REPLACE(REPLACE(REPLACE(REPLACE(${TYPE_COLUMN}, ' ', ''), '.', ''), '(', ''), ')', '')) <> 'mcorppart'`;

// rows per page: large levels load 500, all other levels load 50
const LARGE_LEVELS = ["village", "ward", "hlb"];
const MAX_PAGE_SIZE = 500;

// filters: how many of FILTERS apply to this level
// typed: the level can be filtered with ?type=RV
// order: default sort (used when the page has not clicked a column heading);
//        columns that do not exist in the table are skipped
// search: what the search box looks in (only the level's own name and code)
const LEVELS = {
  state: { table: "vw_st2027", filters: 0, search: ["state"] }, // vw_st2027 is a view (no row_id column)
  district: { table: "vw_dt2027", filters: 1, order: ["revdtsh2027"], search: ["district"] },
  subdistrict: { table: "vw_sd2027", filters: 2, order: ["revdtsh2027", "revsdsh2027"], search: ["subdistrict"] },
  village: { table: "xl_vt2027", filters: 3, extra: `(${IS_VILLAGE} OR UPPER(TRIM(${TYPE_COLUMN})) = 'CT')`, typed: true, order: ["revdtsh2027", "revsdsh2027", "revvtsh2027"], search: ["village"] },
  town: { table: "xl_vt2027", filters: 3, extra: `NOT ${IS_VILLAGE} AND ${NOT_HIDDEN_TYPE}`, typed: true, order: ["revdtsh2027", "revsdsh2027", "revvtsh2027"], search: ["village"] },
  ward: { table: "xl_wd2027", filters: 4, search: ["ward"] },
  hlb: { table: "xl_hlb2027", filters: 5, search: ["hlb"] },
};
// [name column, code column]
const SEARCH_COLUMNS = {
  state: ["stname2027", "stsh2027"],
  district: ["dtname2027", "revdtsh2027"],
  subdistrict: ["sdname2027", "revsdsh2027"],
  village: ["vtname2027", "revvtsh2027"], // also used for towns
  ward: ["vpname2027", "ward2027"],
  hlb: ["hlb2027", "fullhlb2027"],
};
const FILTERS = [
  ["stateCode", "stsh2027"], ["districtCode", "revdtsh2027"], ["subdistrictCode", "revsdsh2027"],
  ["villageTownCode", "revvtsh2027"], ["wardCode", "ward2027"],
];

// read every column of a table or view (cached; restart the server after changing a table)
// the returned array also carries hasRowId, because views usually have no row_id
const columnCache = {};
async function getColumns(table) {
  if (!columnCache[table]) {
    const [rows] = await db.query(`SHOW COLUMNS FROM \`${table}\``);
    const all = rows.map((row) => row.Field.toLowerCase());
    const list = all
      .filter((name) => name !== "row_id") // shown as Sr. No.
      .map((name) => [name, TITLES[name] || name]);
    list.hasRowId = all.includes("row_id");
    columnCache[table] = list;
  }
  return columnCache[table];
}

// compare without capitals and spaces: "TamilNadu" = "Tamil Nadu"
const plain = (column) => `REPLACE(LOWER(CAST(\`${column}\` AS CHAR)), ' ', '')`;

// views may use another year or no "rev" prefix, e.g. stname2027 ~ stname2026 ~ stname
const stem = (name) => name.replace(/_/g, "").replace(/^rev/, "").replace(/20\d\d$/, "");
const findColumn = (columns, wanted) =>
  (columns.find(([c]) => c === wanted) || columns.find(([c]) => stem(c) === stem(wanted)) || [])[0];

// the WHERE condition and the best-match order for the search box
function buildSearch(level, text, columns) {
  const term = String(text || "").toLowerCase().replace(/\s+/g, "");
  if (!term) return null;
  const like = term.replace(/[\\%_]/g, "\\$&"); // % and _ are normal characters

  const where = [];
  const whereParams = [];
  const cases = [];
  const rankParams = [];
  const addRank = (condition, value) => {
    cases.push(`WHEN ${condition} THEN ${cases.length}`);
    rankParams.push(value);
  };

  level.search.forEach((key, i) => {
    const [name, code] = SEARCH_COLUMNS[key].map((c) => findColumn(columns, c));
    if (name) {
      where.push(`${plain(name)} LIKE ?`);
      whereParams.push(`%${like}%`);
      addRank(`${plain(name)} = ?`, term); // exact name
      addRank(`${plain(name)} LIKE ?`, `${like}%`); // starts with
      addRank(`${plain(name)} LIKE ?`, `%${like}%`); // contains
    }
    if (code) {
      // own code: beginning is enough; parent code: must be the same
      where.push(`${plain(code)} LIKE ?`);
      whereParams.push(i === 0 ? `${like}%` : like);
    }
  });

  // no expected column in this table: search every column instead of showing nothing
  if (!where.length) {
    for (const [c] of columns) {
      where.push(`${plain(c)} LIKE ?`);
      whereParams.push(`%${like}%`);
    }
  }

  return {
    clause: `(${where.join(" OR ")})`,
    params: whereParams,
    rank: cases.length ? `CASE ${cases.join(" ")} ELSE ${cases.length} END` : "",
    rankParams,
  };
}

function buildWhere(level, query, columns) {
  const where = level.extra ? [level.extra] : [];
  const params = [];
  for (const [name, column] of FILTERS.slice(0, level.filters)) {
    if (query[name]) {
      where.push(`${column} = ?`);
      params.push(String(query[name]));
    }
  }
  // village / town type, e.g. type=RV or type=M.Corp
  if (level.typed && query.type) {
    where.push(`${TYPE_COLUMN} = ?`);
    params.push(String(query.type));
  }
  // CT is shown with the villages, so the town table lists it only when asked for
  if (level === LEVELS.town && !query.withCT && String(query.type || "").toUpperCase() !== "CT") {
    where.push(`UPPER(TRIM(${TYPE_COLUMN})) <> 'CT'`);
  }
  const search = buildSearch(level, query.search, columns);
  if (search) {
    where.push(search.clause);
    params.push(...search.params);
  }
  return { clause: where.length ? `WHERE ${where.join(" AND ")}` : "", params, search };
}

async function count(level, query) {
  const columns = await getColumns(level.table);
  const { clause, params } = buildWhere(level, query, columns);
  const [[row]] = await db.query(`SELECT COUNT(*) AS total FROM ${level.table} ${clause}`, params);
  return Number(row.total);
}

function fail(res, error) {
  console.error("Administrative units error:", error);
  res.status(500).json({ message: `Unable to load data (${error.code || "server error"}).` });
}

// numbers for the 7 boxes
router.get("/counts", async (req, res) => {
  try {
    const entries = await Promise.all(
      Object.entries(LEVELS).map(async ([key, level]) => [key, await count(level, { ...req.query, search: "", type: "", withCT: "1" })])
    );
    res.json(Object.fromEntries(entries));
  } catch (error) {
    fail(res, error);
  }
});

// type boxes for village or town: [{ type: "RV", count: 1200 }, ...]
// keep this above "/:level", otherwise "types" is read as a level name
router.get("/types", async (req, res) => {
  const level = LEVELS[req.query.level];
  if (!level || !level.typed) return res.status(400).json({ message: "Types are only available for village and town." });

  try {
    const columns = await getColumns(level.table);
    const { clause, params } = buildWhere(level, { ...req.query, search: "", type: "", withCT: "1" }, columns);
    const [rows] = await db.query(
      `SELECT ${TYPE_COLUMN} AS type, COUNT(*) AS count FROM ${level.table}
       ${clause ? `${clause} AND` : "WHERE"} ${TYPE_COLUMN} IS NOT NULL AND ${TYPE_COLUMN} <> ''
       GROUP BY ${TYPE_COLUMN} ORDER BY count DESC, type`,
      params
    );
    res.json({ data: rows.map((row) => ({ type: row.type, count: Number(row.count) })) });
  } catch (error) {
    fail(res, error);
  }
});

// table rows: paged (50 or 500 per page), or all=1 for Excel
router.get("/:level", async (req, res) => {
  const level = LEVELS[req.params.level];
  if (!level) return res.status(404).json({ message: "Level not found." });

  try {
    const columns = await getColumns(level.table);
    const { clause, params, search } = buildWhere(level, req.query, columns);

    // sorting: a clicked column heading wins; otherwise the level's default order
    // (district code, sub-district code, village code ...); otherwise row_id,
    // or the first column for views that have no row_id
    const direction = req.query.dir === "desc" ? "DESC" : "ASC";
    const clicked = columns.some(([c]) => c === req.query.sort);
    const defaults = (level.order || []).filter((name) => columns.some(([c]) => c === name));
    const fallback = defaults.length ? defaults : [columns.hasRowId ? "row_id" : columns[0][0]];
    const sortColumns = clicked ? [req.query.sort] : fallback;
    // default view: Gujarat rows first, then the UT rows (each in state code order);
    // when a column heading is clicked, that column decides the order
    const hasState = columns.some(([c]) => c === "stsh2027");
    const lead =
      !clicked && hasState
        ? [`CASE WHEN \`stsh2027\` = '${FIRST_STATE_CODE}' THEN 0 ELSE 1 END ASC`, "`stsh2027` ASC"]
        : [];
    const baseOrder = [
      ...lead,
      ...sortColumns.map((c) => `\`${c}\` ${direction}`),
      ...(columns.hasRowId && !sortColumns.includes("row_id") ? ["row_id ASC"] : []),
    ].join(", ");

    // while searching, the best matches come first (unless a heading was clicked)
    const ranked = !clicked && search && search.rank;
    const orderBy = ranked ? `${search.rank}, ${baseOrder}` : baseOrder;
    const dataParams = ranked ? [...params, ...search.rankParams] : params;

    // pagination: the frontend sends ?limit=, never more than MAX_PAGE_SIZE
    const defaultSize = LARGE_LEVELS.includes(req.params.level) ? 500 : 50;
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(req.query.limit, 10) || defaultSize));
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = req.query.all === "1" ? "" : `LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
    const names = columns.map(([c]) => `\`${c}\``).join(", ");

    // views have no row_id, so generate one (needs MySQL 8+).
    // On MySQL 5.7 or older, replace the ROW_NUMBER() line with: `\`stsh2027\` AS row_id`
    const idSelect = columns.hasRowId ? "row_id" : `ROW_NUMBER() OVER (ORDER BY ${baseOrder}) AS row_id`;

    const [data] = await db.query(
      `SELECT ${idSelect}, ${names} FROM ${level.table} ${clause}
       ORDER BY ${orderBy} ${limit}`,
      dataParams
    );
    res.json({ columns, data, total: await count(level, req.query) });
  } catch (error) {
    fail(res, error);
  }
});

module.exports = router;