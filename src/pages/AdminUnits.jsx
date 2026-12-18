import { useEffect, useState } from "react";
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
// levels that have a type (village: RV, FV, UV ... / town: M, M.Corp ...)
const TYPED = ["village", "town"];

// column order for the village and town tables:
// district, sub-district, then village / town columns, then all other columns
// (state and any other column keep their database order after these)
const VT_COLUMN_ORDER = [
  "revdtsh2027", "dtname2027",
  "revsdsh2027", "sdname2027",
  "revvtsh2027", "vtname2027",
  "vtcivic2027", // RV, FV, UV for villages; M, M.Corp ... for towns
  "vtru2027",
];

// columns that are not shown in any table (compared without case, spaces or _)
const clean = (text) => String(text).toLowerCase().replace(/[^a-z0-9]/g, "");
const HIDDEN = new Set([
  "loca2027", "stmd2027", "stcivic2027", "dtmd2027", "pcosh2027", "population2011",
  "cmms_hlo_remark", "hlo_ch_deffp_remark", "read_stsh2027", "vtmd2027", "sdmd2027",
  "rv", "fv", "uv", "ct", "m", "m_corp", "ina", "cb", "na", "mci"  ,"fullog","partog",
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
// the other columns (rv, fv, uv, ct, m ...) keep their database order after these
const STATE_COLUMN_ORDER = ["stsh2027", "stname2027", "dt", "sd", "vl", "tw"];

// headings that replace the database column names (shown in the table and in Excel)
const COLUMN_LABELS = { stsh2027: "State / UT Code", dt: "Districts", sd: "Sub-Districts", vl: "Villages", tw: "Towns", wd: "Wards", hlbs: "HLBs"};

// the column order and headings to use for each level (levels not listed keep the database order)
function arrangeColumns(level, columns) {
  const list = columns.map(([name, label]) => [name, COLUMN_LABELS[String(name).toLowerCase()] || label]);
  if (TYPED.includes(level)) return orderColumns(list, VT_COLUMN_ORDER, COLUMN_GROUPS);
  if (level === "state") return orderColumns(list, STATE_COLUMN_ORDER);
  return list;
}

// town type boxes that should not be shown
const HIDDEN_TYPES = new Set(["M Corp (Part)"].map(clean));

async function getJson(url, signal) {
  const res = await fetch(url, { signal });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || `API Error: ${res.status}`);
  return body;
}

export default function AdminUnits() {
  const [level, setLevel] = useState("state");
  const [path, setPath] = useState([]);
  const [history, setHistory] = useState([]); // earlier views, used by Back
  const [hlb, setHlb] = useState(""); // selected HLB No.
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState({ sort: "", dir: "asc" });
  const [page, setPage] = useState(1);
  const [type, setType] = useState(""); // selected village / town type
  const [types, setTypes] = useState([]); // [{ type, count }]
  const [counts, setCounts] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const scope = Object.fromEntries(path.map((item, i) => [PARAMS[i], item.code]));
  const scopeQuery = new URLSearchParams(scope).toString();
  const tableQuery = new URLSearchParams({ ...scope, ...sort, search, ...(type ? { type } : {}) }).toString();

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

  // type boxes (RV / FV / UV, M / M.Corp ...) for the current village or town list
  useEffect(() => {
    setTypes([]);
    if (!TYPED.includes(level)) return;
    const controller = new AbortController();
    getJson(`${API_URL}/types?level=${level}&${scopeQuery}`, controller.signal)
      .then((body) => setTypes((body.data || []).filter((item) => !HIDDEN_TYPES.has(clean(item.type)))))
      .catch(() => {});
    return () => controller.abort();
  }, [level, scopeQuery]);

  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError("");
    const timer = setTimeout(() => {
      getJson(`${API_URL}/${level}?${tableQuery}&page=${page}`, controller.signal)
        .then(setResult)
        .catch((err) => err.name !== "AbortError" && setError(err.message));
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [level, tableQuery, page]);

  const open = (nextLevel, nextPath = path) => {
    const newPath = nextPath.slice(0, (DEPTH[nextLevel] ?? 6) - 1);
    const samePath = newPath.length === path.length && newPath.every((item, i) => item.code === path[i].code);
    setHlb("");
    if (nextLevel === level && samePath) {
      setType(""); // clicking the same box again shows every type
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

  const selectRow = (row) => {
    if (level === "hlb") return setHlb(row.hlb2027);
    // which box each step belongs to (wards belong to towns)
    const kind = level === "village" || level === "town" ? level : path[3]?.from || "town";
    const from = ["state", "district", "subdistrict", kind, "ward"];
    const next = STEPS.slice(0, DEPTH[level]).map(([code, name], i) => ({
      code: row[code], name: row[name], from: from[i], to: NEXT[from[i]],
    }));
    open(NEXT[level], next);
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
        const { columns, data } = await getJson(`${API_URL}/${key}?${query}&all=1`);
        // Excel uses the same column order as the table on screen
        const ordered = arrangeColumns(key, columns);
        const rows = data.map((row, i) =>
          Object.fromEntries([["Sr. No.", i + 1], ...ordered.map(([c, label]) => [label, row[c]])])
        );
        XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), LABELS[key].replace("/", "-"));
      }
      XLSX.writeFile(book, file);
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
  };

  const pages = result ? Math.max(1, Math.ceil(result.total / 50)) : 1;
  // the HLB table also drops columns that are blank in every row shown
  const isBlank = (value) => ["", "-"].includes(String(value ?? "").trim());
  const visibleColumns = result
    ? result.columns.filter((col) =>
        isVisible(col) && (level !== "hlb" || result.data.some((row) => !isBlank(row[col[0]]))))
    : [];
  // village and town tables: state, district, sub-district first, then village / town columns
  const columns = arrangeColumns(level, visibleColumns);

  return (
    <div className="admin-page">
      <div className="admin-header">
        <div>
          <h1>Census 2027</h1>
          <p>Administrative Units</p>
        </div>
        <div className="header-actions">
          <button type="button" className="excel-btn" disabled={saving}
            onClick={() => download([level], `census-2027-${level}.xlsx`)}>⬇ Current Excel</button>
          <button type="button" className="excel-btn full-excel-btn" disabled={saving}
            onClick={() => download(BOXES.map(([key]) => key), "census-2027-full-data.xlsx")}>
            {saving ? "Preparing..." : "⬇ Full Data Excel"}
          </button>
        </div>
      </div>

      <div className="count-grid">
        {BOXES.map(([key, label]) => {
          // count inside the selection above this box
          const depth = Math.min((DEPTH[key] ?? 6) - 1, path.length);
          // name clicked for this box (empty until something is selected)
          const item = path.find((p) => p.from === key);
          const selected = key === "hlb" ? hlb : item && (item.name || item.code);
          const count = counts[depth]?.[key];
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
            <div className="search-box">
              <span>⌕</span>
              <input type="text" value={search} placeholder="Search..."
                onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
          </div>
        </div>

        {error && <div className="error-box"><strong>Error:</strong> {error}</div>}
        {!result && !error && <div className="loading-box">Loading administrative units...</div>}
        {result && !result.total && <div className="empty-box">No records found.</div>}
        {result && result.total > 0 && (
          <>
            <div className="table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th className="serial-col">Sr. No.</th>
                    {columns.map(([column, label]) => (
                      <th key={column} className="sortable" onClick={() => sortBy(column)}>
                        {label} {sort.sort === column ? (sort.dir === "asc" ? "↑" : "↓") : "↕"}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.data.map((row, i) => (
                    <tr key={row.row_id} onClick={() => selectRow(row)}>
                      <td className="serial-col">{(page - 1) * 50 + i + 1}</td>
                      {columns.map(([column]) => <td key={column}>{row[column] || row[column] === 0 ? row[column] : "-"}</td>)}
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
