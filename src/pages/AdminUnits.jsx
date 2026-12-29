import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import "./AdminUnits.css";

const API_URL = `${import.meta.env.VITE_API_URL || "http://localhost:5000/api"}/administrative-units`;

const BOXES = [
  ["state", "State / UT"], ["district", "District"], ["subdistrict", "Sub-District"],
  ["village", "Village"], ["town", "Town"], ["ward", "Ward"], ["hlb", "HLB"],
];
const LABELS = Object.fromEntries(BOXES);
// what each row selects: [code column, name column]
const STEPS = [
  ["stsh2027", "stname2027"], ["revdtsh2027", "dtname2027"], ["revsdsh2027", "sdname2027"],
  ["revvtsh2027", "vtname2027"], ["ward2027", "vpname2027"],
];
const DEPTH = { state: 1, district: 2, subdistrict: 3, village: 4, town: 4, ward: 5 };
const NEXT = { state: "district", district: "subdistrict", subdistrict: "village", village: "hlb", town: "ward", ward: "hlb" };
const PARAMS = ["stateCode", "districtCode", "subdistrictCode", "villageTownCode", "wardCode"];
// levels that have a type (village: RV, FV, UV, CT ... / town: M, M.Corp ...)
const TYPED = ["village", "town"];
// levels that load 500 rows per page, all others load 50
const LARGE_LEVELS = ["village", "ward", "hlb"];

// column order for the village and town tables:
// district, sub-district, then village / town columns, then all other columns
const VT_COLUMN_ORDER = [
  "revdtsh2027", "dtname2027",
  "revsdsh2027", "sdname2027",
  "revvtsh2027", "vtname2027",
  "vtcivic2027", // RV, FV, UV for villages; M, M.Corp ... for towns
  "vtru2027",
];

// columns that are not shown in any table (compared without case, spaces, dots or _)
const clean = (text) => String(text).toLowerCase().replace(/[^a-z0-9]/g, "");
const HIDDEN = new Set([
  "loca2027", "stmd2027", "stcivic2027", "dtmd2027", "pcosh2027", "population2011",
  "cmms_hlo_remark", "hlo_ch_deffp_remark", "read_stsh2027", "vtmd2027", "sdmd2027",
  "rv", "fv", "uv", "ct", "m", "m_corp", "ina", "cb", "na", "mci", "fullog", "partog",
  // removed columns
  "wardname", "wardno", "col_28", "col_29", "hmname2027", "Type", "Chargeid2027", "Ward Code", "Chsh2027",
].map(clean));
const isVisible = ([column, label]) => !HIDDEN.has(clean(column)) && !HIDDEN.has(clean(label));

// groups, in the order they are shown: district, sub-district, village / town, then every other column
// a column joins a group by the start of its name (revdtsh2027, sdname2027, vtru2027 ...)
const COLUMN_GROUPS = [/^(rev)?dt/, /^(rev)?sd/, /^(rev)?vt/];

// sort the columns by group, so every sub-district column comes before the village / town columns;
// inside a group the columns listed in `order` come first, the rest keep their database position
function orderColumns(list, order, groups = []) {
  const group = (column) => {
    const name = String(column).toLowerCase();
    const found = groups.findIndex((pattern) => pattern.test(name));
    return found === -1 ? groups.length : found;
  };
  const position = (column) => {
    const index = order.indexOf(String(column).toLowerCase());
    return index === -1 ? order.length : index;
  };
  return list
    .map((col, i) => ({ col, i }))
    .sort((a, b) =>
      group(a.col[0]) - group(b.col[0]) || position(a.col[0]) - position(b.col[0]) || a.i - b.i)
    .map(({ col }) => col);
}

// column order for the State / UT table: vl and tw come right after sd,
// the other columns keep their database order after these
const STATE_COLUMN_ORDER = ["stsh2027", "stname2027", "dt", "sd", "vl", "tw"];

// headings that replace the database column names (shown in the table and in Excel)
const COLUMN_LABELS = {
  stsh2027: "State / UT Code", stname2027: "State / UT Name",
  revdtsh2027: "District Code", dtname2027: "District Name",
  revsdsh2027: "Sub-District Code", sdname2027: "Sub-District Name",
  revvtsh2027: "Village / Town Code", vtname2027: "Village / Town Name",
  dt: "Districts", sd: "Sub-Districts", vl: "Villages", tw: "Towns", wd: "Wards", hlbs: "HLBs",
};

// "stname2027" / "some_column" -> "Stname2027" / "Some Column" (first letter of every word in capitals)
const titleCase = (text) => String(text).replace(/_/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());

// State / UT Code and State / UT Name always come right after Sr. No. in every table
const LEAD_COLUMNS = ["stsh2027", "stname2027"];

// the column order and headings to use for each level
function arrangeColumns(level, columns) {
  let list = columns.map(([name, label]) => [name, COLUMN_LABELS[String(name).toLowerCase()] || titleCase(label)]);
  // state table has its own order; every other table follows the village sequence:
  // state, district, sub-district, village / town, then the remaining columns
  if (level === "state") list = orderColumns(list, STATE_COLUMN_ORDER);
  else list = orderColumns(list, VT_COLUMN_ORDER, COLUMN_GROUPS);
  const rank = (c) => {
    const i = LEAD_COLUMNS.indexOf(String(c[0]).toLowerCase());
    return i === -1 ? LEAD_COLUMNS.length : i;
  };
  // stable sort: state code and name first, everything else keeps its place
  return list
    .map((col, i) => ({ col, i }))
    .sort((a, b) => rank(a.col) - rank(b.col) || a.i - b.i)
    .map(({ col }) => col);
}

// type boxes that should not be shown
const HIDDEN_TYPES = new Set(["M Corp (Part)"].map(clean));

// CT is a town type, but it is shown with the villages
const isCT = (text) => clean(text) === "ct";

// read a value from a row even when the API returns the key in a different case
const getValue = (row, key) => {
  if (!row) return undefined;
  if (row[key] !== undefined) return row[key];
  const keys = Object.keys(row);
  const wanted = clean(key);
  let found = keys.find((k) => clean(k) === wanted);
  if (found === undefined) {
    // same column with a different year / "rev" prefix, e.g. stsh2027 ~ stsh2026, revdtsh2027 ~ dtsh2027
    const stem = (text) => clean(text).replace(/^rev/, "").replace(/20\d\d$/, "");
    if (stem(key).length >= 3) found = keys.find((k) => stem(k) === stem(key));
  }
  return found === undefined ? undefined : row[found];
};

// [code column, name column] searched at each level
const SEARCH_COLUMNS = {
  state: ["stsh2027", "stname2027"],
  district: ["revdtsh2027", "dtname2027"],
  subdistrict: ["revsdsh2027","dtname2027", "sdname2027"],
  village: ["revvtsh2027","dtname2027", "sdname2027","vtname2027"],
  town: ["revvtsh2027", "dtname2027",  "sdname2027","vtname2027"],
  ward: ["ward2027", "vpname2027"],
  hlb: ["hlb2027", "hlb2027"],
};

// ignore capitals, extra spaces, dots, brackets, "-" and "&"
const normalize = (text) =>
  String(text ?? "").toLowerCase().replace(/&/g, " and ")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

// how well one [code, name] pair matches: lower number = better, -1 = no match
function pairRank(row, [codeColumn, nameColumn], term) {
  const name = normalize(getValue(row, nameColumn));
  const code = normalize(getValue(row, codeColumn));
  const joined = name.replace(/ /g, "");
  const wanted = term.replace(/ /g, "");

  if (name === term || joined === wanted || code === term) return 0; // exact
  if (joined.startsWith(wanted)) return 1; // name starts with it
  if (` ${name}`.includes(` ${term}`)) return 2; // a word starts with it
  if (joined.includes(wanted)) return 3; // anywhere in the name
  if (code.startsWith(term)) return 4; // code starts with it
  return -1;
}

// search the current level first, then the state, district, sub-district etc. of the row
function matchRank(row, level, term) {
  const own = pairRank(row, SEARCH_COLUMNS[level], term);
  if (own !== -1) return own;
  const others = Object.values(SEARCH_COLUMNS)
    .map((pair) => pairRank(row, pair, term))
    // for other levels, a code must match exactly (rank 4 is a partial code)
    .filter((rank) => rank !== -1 && rank < 4);
  return others.length ? 10 + Math.min(...others) : -1;
}

async function getJson(url, signal) {
  const res = await fetch(url, { signal });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || `API Error: ${res.status}`);
  return body;
}

const ExcelIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z" />
    <path d="M14 3v5h5M9 12l6 6M15 12l-6 6" />
  </svg>
);

export default function AdminUnits() {
  const [level, setLevel] = useState("state");
  const [path, setPath] = useState([]);
  const [history, setHistory] = useState([]); // earlier views, used by Back
  const [hlb, setHlb] = useState(""); // selected HLB No.
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState({ sort: "", dir: "asc" });
  const [page, setPage] = useState(1);
  const [type, setType] = useState(""); // selected village / town type
  const [typeList, setTypeList] = useState({ village: [], town: [] }); // [{ type, count }]
  const [counts, setCounts] = useState([]);
  const [serverResult, setServerResult] = useState(null);
  const [allRows, setAllRows] = useState(null); // used only while searching
  const [places, setPlaces] = useState(null); // all districts and sub-districts of India
  const [villageHits, setVillageHits] = useState(null); // { term, village, town }
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const scope = Object.fromEntries(path.map((item, i) => [PARAMS[i], item.code]));
  const scopeQuery = new URLSearchParams(scope).toString();
  const tableQuery = new URLSearchParams({ ...scope, ...sort, search, ...(type ? { type } : {}) }).toString();

  // only state / district / sub-district decide the type counts
  const scope3Query = new URLSearchParams(
    Object.fromEntries(path.slice(0, 3).map((item, i) => [PARAMS[i], item.code]))
  ).toString();

  useEffect(() => {
    const controller = new AbortController();
    const params = [...new URLSearchParams(scopeQuery)];
    // [all India, inside state, inside district, inside sub-district, ...]
    const requests = Array.from({ length: params.length + 1 }, (_, i) =>
      getJson(`${API_URL}/counts?${new URLSearchParams(params.slice(0, i))}`, controller.signal)
    );
    setCounts([]);
    Promise.all(requests).then(setCounts).catch(() => {});
    return () => controller.abort();
  }, [scopeQuery]);

  // village and town types (RV / FV / UV, M / M.Corp, CT ...), loaded together
  // so that CT can move from the town list to the village list
  useEffect(() => {
    const controller = new AbortController();
    setTypeList({ village: [], town: [] });
    Promise.all(
      ["village", "town"].map((l) =>
        getJson(`${API_URL}/types?level=${l}&${scope3Query}`, controller.signal)
          .then((body) => (body.data || []).filter((item) => !HIDDEN_TYPES.has(clean(item.type))))
          .catch(() => [])
      )
    ).then(([village, town]) => setTypeList({ village, town }));
    return () => controller.abort();
  }, [scope3Query]);

  // CT moves from the town boxes to the village boxes
  const ctItem = typeList.town.find((item) => isCT(item.type));
  const ctCount = Number(ctItem?.count || 0);
  const types =
    level === "village" ? [...typeList.village.filter((i) => !isCT(i.type)), ...(ctItem ? [ctItem] : [])]
    : level === "town" ? typeList.town.filter((i) => !isCT(i.type))
    : [];

  // CT rows live in the town table, so Village + CT reads from the town endpoint
  const source = level === "village" && isCT(type) ? "town" : level;

  // rows per page
  const pageSize = LARGE_LEVELS.includes(level) ? 500 : 50;

  const term = normalize(search);
  const searching = term !== "";
  const baseQuery = new URLSearchParams({ ...scope, ...sort, ...(type ? { type } : {}) }).toString();
  const allKey = `${source}?${baseQuery}`;

  // normal view: one page at a time
  useEffect(() => {
    if (searching) return;
    const controller = new AbortController();
    setServerResult(null);
    setError("");
    getJson(`${API_URL}/${source}?${baseQuery}&page=${page}&limit=${pageSize}`, controller.signal)
      .then(setServerResult)
      .catch((err) => err.name !== "AbortError" && setError(err.message));
    return () => controller.abort();
  }, [searching, source, baseQuery, page, pageSize]);

  // search view: load all rows once, then filter in the browser
  useEffect(() => {
    if (!searching || allRows?.key === allKey) return;
    const controller = new AbortController();
    setError("");
    getJson(`${API_URL}/${allKey}&all=1`, controller.signal)
      .then((body) => setAllRows({ key: allKey, columns: body.columns, data: body.data }))
      .catch((err) => err.name !== "AbortError" && setError(err.message));
    return () => controller.abort();
  }, [searching, allKey, allRows]);

  const matches = useMemo(() => {
    if (!searching || allRows?.key !== allKey) return null;
    const found = allRows.data
      .map((row) => ({ row, rank: matchRank(row, level, term) }))
      .filter((item) => item.rank !== -1);
    // best matches first, unless a column was clicked to sort
    if (!sort.sort) found.sort((a, b) => a.rank - b.rank);
    return found.map((item) => item.row);
  }, [searching, allRows, allKey, level, term, sort.sort]);

  // load every district and sub-district once, on the first search
  useEffect(() => {
    if (!searching || places) return;
    const controller = new AbortController();
    Promise.all(
      ["district", "subdistrict"].map((l) => getJson(`${API_URL}/${l}?all=1`, controller.signal))
    )
      .then(([district, subdistrict]) => setPlaces({ district: district.data, subdistrict: subdistrict.data }))
      .catch((err) => err.name !== "AbortError" && setError(err.message));
    return () => controller.abort();
  }, [searching, places]);

  // villages and towns are too many to load at once, so the API searches them
  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const query = new URLSearchParams({ search: search.trim(), page: 1, limit: 100 });
      Promise.all(
        ["village", "town"].map((l) =>
          getJson(`${API_URL}/${l}?${query}`, controller.signal).then((body) => body.data || []))
      )
        .then(([village, town]) => setVillageHits({ term, village, town }))
        .catch((err) => err.name !== "AbortError" && setError(err.message));
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searching, search, term]);

  const villagesReady = villageHits?.term === term;

  // best 10 districts for the typed text
  const suggestions = useMemo(() => {
    if (!searching) return [];
    const rows = { ...places, ...(villageHits?.term === term ? villageHits : {}) };
    return [["district", 10], ["subdistrict", 15], ["village", 20], ["town", 10]].flatMap(([kind, limit]) =>
      (rows[kind] || [])
        .map((row) => ({ kind, row, rank: pairRank(row, SEARCH_COLUMNS[kind], term) }))
        .filter((item) => item.rank !== -1)
        .sort((a, b) => a.rank - b.rank)
        .slice(0, limit));
  }, [searching, places, villageHits, term]);

  const result = !searching
    ? serverResult
    : matches && {
        columns: allRows.columns,
        data: matches.slice((page - 1) * pageSize, page * pageSize),
        total: matches.length,
      };

  const open = (nextLevel, nextPath = path) => {
    const newPath = nextPath.slice(0, (DEPTH[nextLevel] ?? 6) - 1);
    const samePath = newPath.length === path.length && newPath.every((item, i) => item.code === path[i].code);
    setHlb("");
    if (nextLevel === level && samePath) {
      setType(""); // clicking the same box again shows every type
      setPage(1);
      return;
    }

    // remember the current view before leaving it
    setHistory([...history, { level, path, search, sort, page, type }]);
    setLevel(nextLevel);
    setPath(newPath);
    setSearch("");
    setSort({ sort: "", dir: "asc" });
    setPage(1);
    setType("");
  };

  // open a district, sub-district, village or town picked from the search list
  const openPlace = ({ kind, row }) => {
    const from = ["state", "district", "subdistrict", kind];
    const next = STEPS.slice(0, DEPTH[kind]).map(([code, name], i) => ({
      code: getValue(row, code),
      name: getValue(row, name) ?? getValue(row, code),
      from: from[i],
      to: NEXT[from[i]],
    }));
    if (next.some((item) => item.code === undefined || item.code === null)) {
      setError(`Codes not found. Columns received: ${Object.keys(row).join(", ")}`);
      return;
    }
    setError("");
    setSearch("");
    open(NEXT[kind], next);
  };

  const selectRow = (row) => {
    if (level === "hlb") return setHlb(getValue(row, "hlb2027"));
    // CT rows are shown in the village table but belong to towns, so they open wards
    const viewKind = level === "village" && isCT(type) ? "town" : level;
    // which box each step belongs to (wards belong to towns)
    const kind = TYPED.includes(level) ? viewKind : path[3]?.from || "town";
    const from = ["state", "district", "subdistrict", kind, "ward"];
    const next = STEPS.slice(0, DEPTH[level]).map(([code, name], i) => {
      let c = getValue(row, code);
      let n = getValue(row, name);
      // last resort for the State / UT table: its first two columns are the state code and name
      if (i === 0 && level === "state" && result?.columns?.length >= 2) {
        if (c === undefined) c = getValue(row, result.columns[0][0]);
        if (n === undefined) n = getValue(row, result.columns[1][0]);
      }
      return { code: c, name: n ?? c, from: from[i], to: NEXT[from[i]] };
    });
    // the code is needed to load the next level
    const missing = STEPS.slice(0, DEPTH[level]).find(([code], i) => next[i].code === undefined || next[i].code === null);
    if (missing) {
      setError(`Column "${missing[0]}" not found in this row. Columns received: ${Object.keys(row).join(", ")}`);
      return;
    }
    setError("");
    open(NEXT[viewKind], next);
  };

  // go back to exactly the previous view (same page, search, sort and type)
  const back = () => {
    if (hlb) return setHlb("");
    const last = history[history.length - 1];
    if (!last) return;
    setHistory(history.slice(0, -1));
    setLevel(last.level);
    setPath(last.path);
    setSearch(last.search);
    setSort(last.sort);
    setPage(last.page);
    setType(last.type || "");
  };

  const sortBy = (column) => {
    setSort({ sort: column, dir: sort.sort === column && sort.dir === "asc" ? "desc" : "asc" });
    setPage(1);
  };

  // click a type box to filter, click it again to clear
  const pickType = (value) => {
    setType(type === value ? "" : value);
    setPage(1);
  };

  const download = async (levels, file) => {
    setSaving(true);
    try {
      const book = XLSX.utils.book_new();
      for (const key of levels) {
        const query = levels.length > 1 ? "" : tableQuery;
        const endpoint = levels.length === 1 && key === "village" && isCT(type) ? "town" : key;
        const { columns, data } = await getJson(`${API_URL}/${endpoint}?${query}&all=1`);
        // Excel uses the same hidden columns and column order as the table on screen
        const ordered = arrangeColumns(key, columns.filter(isVisible));
        const rows = data.map((row, i) =>
          Object.fromEntries([["Sr. No.", i + 1], ...ordered.map(([c, label]) => [label, getValue(row, c)])])
        );
        XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), LABELS[key].replace("/", "-"));
      }
      XLSX.writeFile(book, file);
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  };

  const pages = result ? Math.max(1, Math.ceil(result.total / pageSize)) : 1;
  // the HLB table also drops columns that are blank in every row shown
  const isBlank = (value) => ["", "-"].includes(String(value ?? "").trim());
  const visibleColumns = result
    ? result.columns.filter((col) =>
        isVisible(col) && (level !== "hlb" || result.data.some((row) => !isBlank(getValue(row, col[0])))))
    : [];
  // state code and name first, then the level's own column order
  const columns = arrangeColumns(level, visibleColumns);
  // class used by the CSS to size a column, e.g. "col-stname2027"
  const colClass = (column) => `col-${String(column).toLowerCase()}`;

  return (
    <div className="admin-page">
      <div className="admin-header">
        <div>
          <h1>Census 2027</h1>
          <p>Administrative Units</p>
        </div>
      </div>

      <div className="count-grid">
        {BOXES.map(([key, label]) => {
          // count inside the selection above this box
          const depth = Math.min((DEPTH[key] ?? 6) - 1, path.length);
          // name clicked for this box (empty until something is selected)
          const item = path.find((p) => p.from === key);
          const selected = key === "hlb" ? hlb : item && (item.name || item.code);
          let count = counts[depth]?.[key];
          // CT is counted with villages, not with towns.
          // Once the type boxes are loaded, the number is the sum of the visible type boxes,
          // so the Village / Town box always matches the boxes below it (hidden types such as
          // "M Corp (Part)" are not counted)
          const total = (list) => list.reduce((sum, i) => sum + Number(i.count || 0), 0);
          if (key === "village" && typeList.village.length) {
            count = total(typeList.village.filter((i) => !isCT(i.type))) + ctCount;
          } else if (key === "town" && typeList.town.length) {
            count = total(typeList.town.filter((i) => !isCT(i.type)));
          } else if (count !== undefined) {
            if (key === "village") count = Number(count) + ctCount;
            if (key === "town") count = Math.max(0, Number(count) - ctCount);
          }
          // show a dash instead of 0
          const value = selected || (count === undefined ? "..." : Number(count) === 0 ? "-" : count);
          return (
            <button key={key} type="button" onClick={() => open(key)}
              className={`count-box ${level === key ? "active-box" : ""}`}>
              <span className="count-box-label">{label}</span>
              <strong className={selected ? "count-box-selected" : "count-box-value"}>{value}</strong>
            </button>
          );
        })}
      </div>

      {TYPED.includes(level) && types.length > 0 && (
        <div className="type-grid">
          {types.map((item) => (
            <button key={item.type} type="button" aria-pressed={type === item.type}
              className={`type-box ${type === item.type ? "active-type" : ""}`}
              onClick={() => pickType(item.type)}>
              <span className="type-box-label">{item.type}</span>
              <strong>{Number(item.count) === 0 ? "-" : item.count}</strong>
            </button>
          ))}
        </div>
      )}

      <div className="breadcrumb">
        <button type="button" onClick={() => open("state", [])}>State / UT</button>
        {path.map((item, i) => (
          <span key={i}>
            › <button type="button" onClick={() => open(item.to, path.slice(0, i + 1))}>{item.name}</button>
          </span>
        ))}
      </div>

      <div className="table-card">
        <div className="table-header">
          <div>
            <h2>
              {path.length ? `${path[path.length - 1].name} - ` : ""}{LABELS[level]}
              {type ? ` (${type})` : ""}
            </h2>
            <p>Showing <strong>{result?.total ?? 0}</strong> records</p>
          </div>
          <div className="table-tools">
            {/* <button type="button" className="back-btn" disabled={!history.length && !hlb} onClick={back}>← Back</button> */}
            <div style={{ position: "relative" }}>
              <div className="search-box">
                <span>⌕</span>
                <input type="text" value={search} placeholder="Search district, sub-district, village, town..."
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  onKeyDown={(e) => e.key === "Escape" && setSearch("")} />
              </div>
              {searching && (
                <div style={{
                  position: "absolute", top: "100%", right: 0, zIndex: 20, width: 320, maxWidth: "90vw",
                  maxHeight: 360, overflowY: "auto", background: "#fff", color: "#111",
                  border: "1px solid #ccc", borderRadius: 8, textAlign: "left",
                }}>
                  {(!places || !villagesReady) && <div style={{ padding: 10 }}>Searching...</div>}
                  {places && villagesReady && !suggestions.length && <div style={{ padding: 10 }}>No records found.</div>}
                  {suggestions.map((item, i) => {
                    const [code, name] = SEARCH_COLUMNS[item.kind];
                    const parents = [
                      (item.kind === "village" || item.kind === "town") && getValue(item.row, "sdname2027"),
                      item.kind !== "district" && getValue(item.row, "dtname2027"),
                      getValue(item.row, "stname2027"),
                    ].filter(Boolean).join(", ");
                    return (
                      <button key={`${item.kind}-${getValue(item.row, code)}-${i}`} type="button"
                        onClick={() => openPlace(item)}
                        style={{
                          display: "block", width: "100%", padding: "8px 10px", border: 0,
                          borderBottom: "1px solid #eee", background: "transparent", color: "inherit",
                          textAlign: "left", cursor: "pointer",
                        }}>
                        <strong>{getValue(item.row, name)}</strong>
                        <small style={{ display: "block" }}>{LABELS[item.kind]} · {parents}</small>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {/* <button type="button" className="excel-icon-btn" disabled={saving}
              title="Download current table" aria-label="Download current table"
              onClick={() => download([level], `census-2027-${level}.xlsx`)}>
              <ExcelIcon />
            </button> */}
            <button type="button" className="excel-icon-btn full" disabled={saving}
              title="Download full data" aria-label="Download full data"
              onClick={() => download(BOXES.map(([key]) => key), "census-2027-full-data.xlsx")}>
              {saving ? "…" : <ExcelIcon />}
            </button>
          </div>
        </div>

        {error && <div className="error-box"><strong>Error:</strong> {error}</div>}
        {!result && !error && <div className="loading-box">Loading administrative units...</div>}
        {result && !result.total && <div className="empty-box">No records found.</div>}
        {result && result.total > 0 && (
          <>
            <div className="table-scroll">
              <table className={`admin-table level-${level}`}>
                <thead>
                  <tr>
                    <th className="serial-col">Sr. No.</th>
                    {columns.map(([column, label]) => (
                      <th key={column} className={`sortable ${colClass(column)}`} onClick={() => sortBy(column)}>
                        {label} {sort.sort === column ? (sort.dir === "asc" ? "↑" : "↓") : "↕"}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.data.map((row, i) => (
                    <tr key={row.row_id} onClick={() => selectRow(row)}>
                      <td className="serial-col">{(page - 1) * pageSize + i + 1}</td>
                      {columns.map(([column]) => {
                        const value = getValue(row, column);
                        return (
                          <td key={column} className={colClass(column)}>
                            {value || value === 0 ? value : "-"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <button type="button" className="back-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span>Page {page} of {pages}</span>
              <button type="button" className="back-btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}