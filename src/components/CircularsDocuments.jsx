import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./CircularsDocuments.css";

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/+$/, "");
const MAX_PDF_SIZE = 25 * 1024 * 1024;

// fields: [name, label, type, required] | columns: [label, field, kind] | uploads: [key, label, linkField]
const SECTIONS = {
  orgi: {
    tabLabel: "Circular ORGI", title: "ORGI Circulars", endpoint: `${API_BASE}/circulars`,
    typeField: "doc_type", defaultType: "Circular(ORGI)",
    fields: [
      ["document_no", "Document No.", "text", true],
      ["circular_date", "Date", "date", true],
      ["reference_no_en", "Reference No. (English)"],
      ["reference_no_hi", "Reference No. (Hindi)"],
      ["doc_type", "Circular Type", "select"],
      ["description_en", "Description (English)", "textarea"],
      ["description_hi", "Description (Hindi)", "textarea"],
    ],
    uploads: [["english_pdf", "English PDF", "link_en"], ["hindi_pdf", "Hindi PDF", "link_hi"]],
    columns: [
      ["Sr. No.", "sr_no"], ["Document No.", "document_no"],
      ["Reference No. (EN)", "reference_no_en"], ["Reference No. (HI)", "reference_no_hi"],
      ["Date", "date", "date"], ["Description (EN)", "description_en", "desc"],
      ["Description (HI)", "description_hi", "desc"], ["PDF", "", "pdf"], ["Type", "type"],
    ],
  },
  dco: {
    tabLabel: "Circular DCO", title: "DCO Circulars", endpoint: `${API_BASE}/documents`,
    typeField: "circular_type", defaultType: "Circular(DCO)",
    fields: [
      ["document_no", "Document No.", "text", true],
      ["circular_date", "Date", "date", true],
      ["reference_no", "Reference No."],
      ["circular_type", "Circular Type", "select"],
      ["description_gu", "Description (Gujarati)", "textarea", true],
    ],
    uploads: [["gujarati_pdf_file", "Gujarati PDF", "gujarati_pdf"]],
    columns: [
      ["Sr. No.", "sr_no"], ["Document No.", "document_no"], ["Reference No.", "reference_no"],
      ["Date", "date", "date"], ["Description (Gujarati)", "description_gu", "desc"],
      ["PDF", "", "pdf"], ["Type", "type"],
    ],
  },
  notifications: {
    tabLabel: "Notifications", title: "Notification Documents", endpoint: `${API_BASE}/notifications`,
    typeField: "notification_type", defaultType: "Notification",
    fields: [
      ["document_no", "Document No.", "text", true],
      ["reference_no", "Reference No."],
      ["notification_date", "Date", "date", true],
      ["description_en", "Description (English)", "textarea"],
      ["description_gu", "Description (Gujarati)", "textarea"],
      ["notification_type", "Notification Type", "select"],
    ],
    uploads: [["notification_pdf_file", "Notification PDF", "notification_pdf"]],
    columns: [
      ["Sr. No.", "sr_no"], ["Document No.", "document_no"], ["Reference No.", "reference_no"],
      ["Date", "date", "date"], ["Description (English)", "description_en", "desc"],
      ["Description (Gujarati)", "description_gu", "desc"], ["PDF", "", "pdf"], ["Type", "type"],
    ],
  },
};

const ALL = {
  tabLabel: "All", title: "All Documents",
  columns: [
    ["Sr. No.", "sr_no"], ["Section", "section_name"], ["Document No.", "document_no"],
    ["Reference No.", "reference"], ["Date", "date", "date"],
    ["Description", "description", "desc"], ["PDF", "", "pdf"], ["Type", "type"],
  ],
};

// [label, table section, saved type]
const DOC_TYPES = [
  ["Circular ORGI", "orgi", "Circular(ORGI)"],
  ["Circular DCO", "dco", "Circular(DCO)"],
  ["Notification", "notifications", "Notification"],
  ["Letter", "notifications", "Letter"],
  ["Orders", "notifications", "Order"],
  ["Guidelines", "notifications", "Guideline"],
];

const docTypeOf = (key, type) =>
  (DOC_TYPES.find(([, s, t]) => s === key && t === type) ||
    DOC_TYPES.find(([, s]) => s === key))[0];

// Other names the API or database may use for a column
const ALIASES = {
  id: ["record_id"],
  circular_date: ["date"],
  reference_no_en: ["reference_no"],
  description_gu: ["description_gujarati", "description"],
  link_en: ["english_pdf"],
  link_hi: ["hindi_pdf"],
  gujarati_pdf: ["gujarati_pdf_url", "pdf_link", "pdf"],
  doc_type: ["circular_type", "type"],
  circular_type: ["doc_type", "type"],
};

/* ---------------- Helpers ---------------- */

function getToken() {
  for (const store of [sessionStorage, localStorage]) {
    for (const key of ["census_token", "token"]) {
      if (store.getItem(key)) return store.getItem(key);
    }
  }
  return "";
}

function isAdminUser() {
  try {
    const part = getToken().split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return String(JSON.parse(atob(part)).role).toLowerCase() === "admin";
  } catch {
    return false;
  }
}

async function apiRequest(url, options = {}) {
  const token = getToken();
  const response = await fetch(url, {
    ...options,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Request failed: ${response.status}`);
  return data;
}

function toInputDate(value) {
  const text = String(value || "");
  const m = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : text.slice(0, 10);
}
const displayDate = (value) => (value ? value.split("-").reverse().join("/") : "-");

function cleanPdf(value) {
  const text = String(value ?? "").trim();
  const markdown = text.match(/^\[.*?\]\((https?:\/\/[^)]+)\)$/);
  return (markdown ? markdown[1] : text).replace(/^<|>$/g, "");
}

function pdfUrl(value) {
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("/api/")) return `${API_BASE.replace(/\/api$/i, "")}${value}`;
  return `${API_BASE}/${value.replace(/^\//, "")}`;
}

// Always returns a list, so a wrong API reply shows an error instead of a crash
function toRows(response) {
  const boxes = [response, response?.data, response?.result];
  const list = boxes
    .flatMap((box) => [box, box?.data, box?.records, box?.rows, box?.circulars, box?.documents, box?.notifications])
    .find(Array.isArray);
  if (!list) throw new Error("API did not return a list. Check VITE_API_URL.");
  return list;
}

// Ignores capital letters and "_" in column names (DOCUMENT_NO, documentNo)
function normalize(row, config) {
  const clean = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const flat = Object.fromEntries(Object.entries(row).map(([k, v]) => [clean(k), v]));
  const pick = (name) =>
    [name, ...(ALIASES[name] || [])]
      .map((k) => flat[clean(k)])
      .find((v) => v != null && v !== "") ?? "";

  const out = { id: Number(pick("id")) || null };
  for (const [name] of config.fields) {
    out[name] = name.endsWith("_date") ? toInputDate(pick(name)) : pick(name);
  }
  for (const [, , link] of config.uploads) out[link] = cleanPdf(pick(link));
  return out;
}

function emptyForm(key) {
  const config = SECTIONS[key];
  const form = {};
  for (const [name] of config.fields) form[name] = "";
  for (const [, , link] of config.uploads) form[link] = "";
  form[config.typeField] = config.defaultType;
  return form;
}

function validate(key, form, files) {
  const config = SECTIONS[key];
  for (const [name, label, , required] of config.fields) {
    if (required && !form[name].trim()) return `${label} is required.`;
  }
  if (key === "orgi" && !form.description_en.trim() && !form.description_hi.trim()) {
    return "Enter an English or Hindi description.";
  }
  for (const [uploadKey, label] of config.uploads) {
    const file = files[uploadKey];
    if (file && !/\.pdf$/i.test(file.name)) return `${label} must be a PDF file.`;
    if (file && file.size > MAX_PDF_SIZE) return `${label} must be 25 MB or smaller.`;
  }
  return "";
}

/* ---------------- Modal form ---------------- */

function RecordModal({ modal, setModal, saving, error, onSubmit, onClose }) {
  const { key, id, form, files } = modal;
  const config = SECTIONS[key];
  const formRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => e.key === "Escape" && !saving && onClose();
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [saving, onClose]);

  useEffect(() => {
    formRef.current?.querySelector("select, input")?.focus();
  }, []);

  const change = (e) => {
    const { name, value } = e.target;
    setModal((m) => ({ ...m, form: { ...m.form, [name]: value } }));
  };

  const changeType = (e) => {
    const [, next, type] = DOC_TYPES.find(([label]) => label === e.target.value);
    setModal((m) => ({
      key: next, id: null, files: {},
      form: { ...emptyForm(next), [SECTIONS[next].typeField]: type, document_no: m.form.document_no },
    }));
  };

  return createPortal(
    <div className="cd-modal-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}>
      <section className="cd-modal" role="dialog" aria-modal="true" aria-labelledby="cd-modal-title">
        <div className="cd-modal-header">
          <h2 id="cd-modal-title">{id ? `Edit Record (ID: ${id})` : "Add Record"}</h2>
          <button type="button" className="cd-modal-close" onClick={onClose}
            disabled={saving} aria-label="Close">×</button>
        </div>

        <div className="cd-modal-body">
          {error && <div className="cd-alert cd-alert-error" role="alert">{error}</div>}
          <form onSubmit={onSubmit} ref={formRef}>
            <div className="cd-form-grid">
              {!id && (
                <div className="cd-field cd-field-full">
                  <label htmlFor="cd-doc-type">Select Document Type</label>
                  <select id="cd-doc-type" value={docTypeOf(key, form[config.typeField])} onChange={changeType}>
                    {DOC_TYPES.map(([label]) => <option key={label}>{label}</option>)}
                  </select>
                </div>
              )}

              {config.fields.filter(([, , type]) => type !== "select").map(([name, label, type = "text", required]) => {
                const props = {
                  id: `cd-${name}`, name, value: form[name], onChange: change, required,
                };
                return (
                  <div key={name} className={`cd-field${type === "textarea" ? " cd-field-full" : ""}`}>
                    <label htmlFor={props.id}>
                      {label}{required && <span className="cd-required"> *</span>}
                    </label>
                    {type === "textarea" ? (
                      <textarea {...props} rows={3} />
                    ) : (
                      <input {...props} type={type} />
                    )}
                  </div>
                );
              })}

              {config.uploads.map(([uploadKey, label, link]) => (
                <div className="cd-field cd-field-full" key={uploadKey}>
                  <label htmlFor={uploadKey}>Upload {label} (max 25 MB)</label>
                  <input id={uploadKey} type="file" accept="application/pdf,.pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setModal((m) => ({ ...m, files: { ...m.files, [uploadKey]: file } }));
                    }} />
                  {id && form[link] && (
                    <a className="cd-link-btn" href={pdfUrl(form[link])} target="_blank" rel="noreferrer">
                      View current PDF
                    </a>
                  )}
                  {files[uploadKey] && <small>Selected: {files[uploadKey].name}</small>}
                </div>
              ))}
            </div>

            <div className="cd-form-actions">
              <button type="submit" className="cd-btn cd-btn-primary" disabled={saving}>
                {saving ? "Uploading and Saving..." : id ? "Update Record" : "Add Record"}
              </button>
              <button type="button" className="cd-btn cd-btn-secondary" onClick={onClose} disabled={saving}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>,
    document.body
  );
}

/* ---------------- Main component ---------------- */

export default function CircularsDocuments() {
  const [section, setSection] = useState("all");
  const [data, setData] = useState({ orgi: [], dco: [], notifications: [] });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingKey, setDeletingKey] = useState("");
  const [modal, setModal] = useState(null); // { key, id, form, files }
  const [sortBy, setSortBy] = useState("added");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const isAll = section === "all";
  const config = isAll ? ALL : SECTIONS[DOC_TYPES.find(([label]) => label === section)[1]];
  const isAdmin = isAdminUser();

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError("");
    const problems = [];
    await Promise.all(Object.entries(SECTIONS).map(async ([key, item]) => {
      try {
        const rows = toRows(await apiRequest(item.endpoint)).map((row) => normalize(row, item));
        setData((prev) => ({ ...prev, [key]: rows }));
      } catch (err) {
        problems.push(`Unable to load ${item.tabLabel}: ${err.message}`);
      }
    }));
    setError(problems.join(" | "));
    setLoading(false);
  }, []);

  useEffect(() => { loadRecords(); }, [loadRecords]);

  const allRecords = useMemo(
    () => Object.entries(SECTIONS).flatMap(([key, item]) =>
      data[key].map((r) => ({
        ...r,
        section: key,
        section_name: docTypeOf(key, r[item.typeField]),
        date: r.notification_date || r.circular_date || "",
        reference: [r.reference_no, r.reference_no_en, r.reference_no_hi].filter(Boolean).join(" / "),
        description: [r.description_en, r.description_hi, r.description_gu].filter(Boolean).join(" / "),
        type: r[item.typeField] || item.defaultType,
      }))
    ),
    [data]
  );

  // Sr. No. 1, 2, 3 in display order
  const records = useMemo(
    () => allRecords
      .filter((r) => isAll || r.section_name === section)
      .sort((a, b) => {
        const added = a.id - b.id;
        if (sortBy === "added" && !isAll) return added;
        const byDate = a.date.localeCompare(b.date);
        return (sortBy === "newest" ? -byDate : byDate) || added;
      })
      .map((r, i) => ({ ...r, sr_no: i + 1 })),
    [allRecords, section, sortBy, isAll]
  );

  const query = search.trim().toLowerCase();
  const visible = records.filter((r) =>
    !query || config.columns.some(([, field]) =>
      String(r[field] ?? "").toLowerCase().includes(query))
  );

  const changeSection = (next) => {
    setSection(next);
    setSortBy("added");
    setSearch("");
    setError("");
    setSuccess("");
  };

  const openModal = (key, record) => {
    setError("");
    setSuccess("");
    const form = emptyForm(key);
    if (record) {
      for (const name of Object.keys(form)) form[name] = String(record[name] || form[name]);
    }
    setModal({ key, id: record?.id || null, form, files: {} });
  };

  const closeModal = useCallback(() => {
    setModal(null);
    setError("");
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const { key, id, form, files } = modal;
    const problem = validate(key, form, files);
    if (problem) return setError(problem);

    const body = new FormData();
    Object.entries(form).forEach(([name, value]) => body.append(name, value.trim()));
    Object.entries(files).forEach(([name, file]) => file && body.append(name, file));

    setError("");
    setSaving(true);
    try {
      const { endpoint } = SECTIONS[key];
      const response = await apiRequest(id ? `${endpoint}/${id}` : endpoint, {
        method: id ? "PUT" : "POST", body,
      });
      setModal(null);
      await loadRecords();
      setSuccess(response.message || "Record saved successfully.");
    } catch (err) {
      setError(`Unable to save record: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (record) => {
    if (!window.confirm(`Delete record ${record.document_no || record.id}?`)) return;
    setError("");
    setSuccess("");
    setDeletingKey(`${record.section}-${record.id}`);
    try {
      const response = await apiRequest(`${SECTIONS[record.section].endpoint}/${record.id}`, {
        method: "DELETE",
      });
      await loadRecords();
      setSuccess(response.message || "Record deleted successfully.");
    } catch (err) {
      setError(`Unable to delete record: ${err.message}`);
    } finally {
      setDeletingKey("");
    }
  };

  // Saves the file without opening a new tab
  const downloadPdf = async (url, filename) => {
    setError("");
    try {
      const response = await fetch(url);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || `Request failed: ${response.status}`);
      }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (err) {
      setError(`Unable to download PDF: ${err.message}`);
    }
  };

  const renderCell = (record, field, kind) => {
    if (kind === "date") return displayDate(record.date);
    if (kind !== "pdf") return record[field] || "-";

    const source = SECTIONS[record.section];
    const pdfs = source.uploads.filter(([, , link]) => record[link]);
    if (!pdfs.length) return "-";
    const short = { link_en: "EN", link_hi: "HI", gujarati_pdf: "GU", notification_pdf: "PDF" };

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {pdfs.map(([uploadKey, label, link]) => (
          <div key={uploadKey} title={label}
            style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
            <strong style={{ width: 30, fontSize: 12 }}>{short[link]}</strong>
            <a className="cd-link-btn" href={pdfUrl(record[link])} target="_blank" rel="noreferrer">
              View
            </a>
            <button type="button" className="cd-link-btn"
              onClick={() => downloadPdf(
                `${source.endpoint}/${record.id}/download?field=${link}`,
                `${String(record.document_no || record.id).replace(/[^\w-]+/g, "_")}-${short[link]}.pdf`
              )}>
              Download
            </button>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="cd-page">
      <div className="cd-page-header">
        <div>
          <h1>Census 2027 - Circulars &amp; Documents</h1>
          <p>Manage ORGI circulars, DCO Gujarati documents and notifications.</p>
        </div>
      </div>

      <div className="cd-tabs" role="tablist" aria-label="Circular category">
        {["all", ...DOC_TYPES.map(([label]) => label)].map((key) => (
          <button key={key} type="button" role="tab" aria-selected={section === key}
            className={`cd-tab ${section === key ? "active" : ""}`} onClick={() => changeSection(key)}>
            {key === "all" ? "All" : key}
            <span style={{
              display: "inline-block", minWidth: 24, lineHeight: "24px", marginLeft: 8,
              padding: "0 6px", borderRadius: 999, background: "#d32f2f", color: "#fff", fontSize: 12,
            }}>
              {allRecords.filter((r) => key === "all" || r.section_name === key).length}
            </span>
          </button>
        ))}
      </div>

      {error && !modal && <div className="cd-alert cd-alert-error" role="alert">{error}</div>}
      {success && <div className="cd-alert cd-alert-success" role="status">{success}</div>}

      <div className="cd-toolbar">
        <h2>{isAll ? ALL.title : section}</h2>
        {isAdmin && isAll && (
          <button type="button" className="cd-btn cd-btn-primary" onClick={() => openModal("orgi")}>
            + Add Record
          </button>
        )}
      </div>

      {isAdmin && modal && (
        <RecordModal modal={modal} setModal={setModal} saving={saving} error={error}
          onSubmit={handleSubmit} onClose={closeModal} />
      )}

      <section className="cd-panel cd-records-panel">
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: 16 }}>
          <input type="search" value={search} aria-label="Search records"
            placeholder="Search records..." onChange={(e) => setSearch(e.target.value)}
            style={{ width: "min(100%, 420px)", padding: "10px 16px", font: "inherit", textAlign: "center", border: "1px solid #bbb", borderRadius: 999 }} />
          <p className="cd-record-count">{visible.length} record(s)</p>
        </div>

        <div className="cd-table-wrapper">
          <table className="cd-table">
            <thead>
              <tr>
                {config.columns.map(([label, , kind]) => (
                  <th key={label}>
                    {kind === "date" ? (
                      <button type="button" title="Click to sort by date"
                        style={{ background: "none", border: 0, padding: 0, font: "inherit", color: "inherit", cursor: "pointer" }}
                        onClick={() => setSortBy((s) => (s === "newest" ? "oldest" : "newest"))}>
                        {label} {sortBy === "newest" ? "▼" : sortBy === "oldest" ? "▲" : "↕"}
                      </button>
                    ) : label}
                  </th>
                ))}
                {isAdmin && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr>
                  <td colSpan={config.columns.length + (isAdmin ? 1 : 0)} className="cd-empty">
                    {loading ? "Loading records..." : "No records found."}
                  </td>
                </tr>
              )}
              {visible.map((record) => {
                const rowKey = `${record.section}-${record.id}`;
                return (
                  <tr key={rowKey}>
                    {config.columns.map(([label, field, kind]) => (
                      <td key={label} className={kind === "desc" ? "cd-description" : undefined}>
                        {renderCell(record, field, kind)}
                      </td>
                    ))}
                    {isAdmin && (
                      <td className="cd-actions">
                        <button type="button" className="cd-btn cd-btn-edit"
                          onClick={() => openModal(record.section, record)}>Edit</button>
                        <button type="button" className="cd-btn cd-btn-delete"
                          disabled={deletingKey === rowKey} onClick={() => handleDelete(record)}>
                          {deletingKey === rowKey ? "Deleting..." : "Delete"}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
