import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FaUserTie, FaPhone, FaWhatsapp, FaEnvelope, FaBuilding, FaPlus, FaEdit, FaTrash,
  FaSearch, FaTimes, FaSave, FaSyncAlt, FaThLarge, FaList
} from "react-icons/fa";
import "./ContactOfficers.css";
import "./ContactOfficersViews.css";

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/+$/, "");
const API = `${API_BASE}/contact-officers`;

// name, label, input type, placeholder, max length
const FIELDS = [
  ["officername", "Officer Name", "text", "Enter officer name", 150],
  ["designation", "Designation", "text", "Enter designation", 150],
  ["officedesignation", "Office Designation", "text", "Enter office designation", 150],
  ["phone", "Phone Number", "tel", "Enter 10 digit phone number", 10],
  ["whatsapp", "WhatsApp Number", "tel", "Enter 10 digit WhatsApp number", 10],
  ["email", "Email", "email", "Enter personal email", 150],
  ["officeemail", "Office Email", "email", "Enter official email", 150]
];

const emptyForm = Object.fromEntries(FIELDS.map(([name]) => [name, ""]));

const CONTACTS = [
  ["phone", <FaPhone />, "Call officer"],
  ["whatsapp", <FaWhatsapp />, "WhatsApp officer"],
  ["email", <FaEnvelope />, "Send email"],
  ["officeemail", <FaBuilding />, "Send office email"]
];

const linkProps = (name, value) => {
  if (name === "phone") return { href: `tel:${value}` };
  if (name === "whatsapp") {
    return {
      href: `https://wa.me/${value.replace(/\D/g, "")}`,
      target: "_blank",
      rel: "noopener noreferrer",
      className: "whatsapp-link"
    };
  }
  if (name === "email" || name === "officeemail") return { href: `mailto:${value}` };
  return null;
};

function ContactOfficers() {
  const [officers, setOfficers] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState("");
  const [view, setView] = useState(() => localStorage.getItem("contact_view") || "card");
  const [sort, setSort] = useState({ key: "officername", dir: "asc" });

  const getHeaders = useCallback(() => {
    const token = localStorage.getItem("census_token");
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    };
  }, []);

  const request = useCallback(async (url, options, fallback) => {
    const response = await fetch(url, { ...options, headers: getHeaders() });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || fallback);
    return result;
  }, [getHeaders]);

  const fetchOfficers = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const result = await request(API, { method: "GET" }, "Failed to load contact officers");
      setOfficers(result.data || []);
    } catch (err) {
      setError(err.message || "Failed to load contact officers");
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    fetchOfficers();
  }, [fetchOfficers]);

  const openAddForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setShowForm(true);
  };

  const closeForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setShowForm(false);
  };

  const validateForm = () => {
    const phoneRegex = /^[0-9]{10}$/;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const checks = [
      [!form.officername.trim(), "Please enter officer name"],
      [form.phone && !phoneRegex.test(form.phone), "Phone number must contain exactly 10 digits"],
      [form.whatsapp && !phoneRegex.test(form.whatsapp), "WhatsApp number must contain exactly 10 digits"],
      [form.email && !emailRegex.test(form.email), "Please enter a valid personal email"],
      [form.officeemail && !emailRegex.test(form.officeemail), "Please enter a valid office email"]
    ];
    const failed = checks.find(([invalid]) => invalid);
    if (failed) alert(failed[1]);
    return !failed;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    try {
      setSaving(true);
      const body = Object.fromEntries(FIELDS.map(([name]) => [name, form[name].trim()]));
      await request(
        editingId ? `${API}/${editingId}` : API,
        { method: editingId ? "PUT" : "POST", body: JSON.stringify(body) },
        "Failed to save officer"
      );
      alert(editingId ? "Officer updated successfully" : "Officer added successfully");
      closeForm();
      await fetchOfficers();
    } catch (err) {
      alert(err.message || "Something went wrong");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (officer) => {
    setForm(Object.fromEntries(FIELDS.map(([name]) => [name, officer[name] || ""])));
    setEditingId(officer.id);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this contact officer?")) return;

    try {
      setDeletingId(id);
      await request(`${API}/${id}`, { method: "DELETE" }, "Failed to delete officer");
      alert("Officer deleted successfully");
      await fetchOfficers();
    } catch (err) {
      alert(err.message || "Delete failed");
    } finally {
      setDeletingId(null);
    }
  };

  const changeView = (next) => {
    setView(next);
    localStorage.setItem("contact_view", next);
  };

  // Click the same column again to reverse the order
  const sortBy = (key) => {
    setSort((previous) => ({
      key,
      dir: previous.key === key && previous.dir === "asc" ? "desc" : "asc"
    }));
  };

  // Search, then sort. Empty values always stay last.
  const visibleOfficers = useMemo(() => {
    const query = search.trim().toLowerCase();
    const { key, dir } = sort;

    return officers
      .filter((officer) =>
        FIELDS.some(([name]) => String(officer[name] || "").toLowerCase().includes(query))
      )
      .sort((a, b) => {
        const first = String(a[key] || "");
        const second = String(b[key] || "");
        if (!first || !second) return Number(!first) - Number(!second);
        const order = first.localeCompare(second, undefined, { numeric: true, sensitivity: "base" });
        return dir === "asc" ? order : -order;
      });
  }, [officers, search, sort]);

  const arrow = (key) => (sort.key !== key ? "↕" : sort.dir === "asc" ? "↑" : "↓");

  const renderActions = (officer) => (
    <div className="officer-actions">
      <button type="button" title="Edit Officer" onClick={() => handleEdit(officer)}>
        <FaEdit />
      </button>
      <button type="button" title="Delete Officer" disabled={deletingId === officer.id}
        onClick={() => handleDelete(officer.id)}>
        <FaTrash />
      </button>
    </div>
  );

  return (
    <div className="contact-page">
      <div className="contact-header">
        <div>
          <h2>Contact Officers</h2>
          <p>Contact details of Census Department Officers</p>
        </div>
        <div className="contact-header-actions">
          <button type="button" className="refresh-contact-btn" onClick={fetchOfficers}
            disabled={loading} title="Refresh">
            <FaSyncAlt />
          </button>
          <button type="button" className="add-contact-btn" onClick={openAddForm}>
            <FaPlus /> Add Officer
          </button>
        </div>
      </div>

      {showForm && (
        <form className="contact-form" onSubmit={handleSubmit}>
          <div className="form-heading">
            <div>
              <h3>{editingId ? "Edit Contact Officer" : "Add Contact Officer"}</h3>
              <p>Enter officer contact information below.</p>
            </div>
            <button type="button" className="close-form-btn" onClick={closeForm} title="Close">
              <FaTimes />
            </button>
          </div>

          <div className="contact-form-grid">
            {FIELDS.map(([name, label, type, placeholder, maxLength]) => (
              <div className="contact-field" key={name}>
                <label>{label}{name === "officername" ? " *" : ""}</label>
                <input type={type} name={name} value={form[name]} placeholder={placeholder}
                  maxLength={maxLength} required={name === "officername"}
                  onChange={(e) => setForm({ ...form, [name]: e.target.value })} />
              </div>
            ))}
          </div>

          <div className="contact-form-actions">
            <button type="submit" className="add-contact-btn" disabled={saving}>
              <FaSave /> {saving ? "Saving..." : editingId ? "Update Officer" : "Save Officer"}
            </button>
            <button type="button" className="cancel-contact-btn" onClick={closeForm} disabled={saving}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="contact-search">
        <FaSearch />
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search officer name, designation, phone or email..." />
        {search && (
          <button type="button" onClick={() => setSearch("")} className="clear-search-btn" title="Clear search">
            <FaTimes />
          </button>
        )}
      </div>

      <div className="contact-toolbar">
        <div className="contact-sort">
          <label htmlFor="contact-sort">Sort by</label>
          <select id="contact-sort" value={sort.key}
            onChange={(e) => setSort({ ...sort, key: e.target.value })}>
            {FIELDS.map(([name, label]) => <option key={name} value={name}>{label}</option>)}
          </select>
          <button type="button" onClick={() => sortBy(sort.key)} title="Reverse order">
            {sort.dir === "asc" ? "↑ Ascending" : "↓ Descending"}
          </button>
        </div>

        <div className="contact-view-toggle">
          {[["card", "Cards", <FaThLarge />], ["list", "List", <FaList />]].map(([key, label, icon]) => (
            <button key={key} type="button" className={view === key ? "active" : ""}
              aria-pressed={view === key} onClick={() => changeView(key)}>
              {icon} {label}
            </button>
          ))}
        </div>
      </div>

      <div className="contact-count">
        <span>Total Officers: <strong>{officers.length}</strong></span>
        <span>Showing: <strong>{visibleOfficers.length}</strong></span>
      </div>

      {error && (
        <div className="contact-error">
          {error}
          <button onClick={fetchOfficers}>Retry</button>
        </div>
      )}

      {loading ? (
        <div className="contact-loading">Loading contact officers...</div>
      ) : view === "list" ? (
        visibleOfficers.length > 0 && (
          <div className="officer-table-wrap">
            <table className="officer-table">
              <thead>
                <tr>
                  <th>Sr. No.</th>
                  {FIELDS.map(([name, label]) => (
                    <th key={name}>
                      <button type="button" onClick={() => sortBy(name)}>{label} {arrow(name)}</button>
                    </th>
                  ))}
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleOfficers.map((officer, index) => (
                  <tr key={officer.id}>
                    <td>{index + 1}</td>
                    {FIELDS.map(([name]) => {
                      const value = String(officer[name] || "");
                      const link = value && linkProps(name, value);
                      return <td key={name}>{link ? <a {...link}>{value}</a> : value || "-"}</td>;
                    })}
                    <td>{renderActions(officer)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="officer-grid">
          {visibleOfficers.map((officer) => (
            <div className="officer-card" key={officer.id}>
              <div className="officer-card-header">
                <div className="officer-avatar"><FaUserTie /></div>
                <div className="officer-title">
                  <h3>{officer.officername}</h3>
                  <p>{officer.designation || "Officer"}</p>
                </div>
                {renderActions(officer)}
              </div>

              <div className="officer-office">
                <FaBuilding />
                <span>{officer.officedesignation || "Office not specified"}</span>
              </div>

              <div className="officer-details">
                {CONTACTS.map(([name, icon, title]) => officer[name] && (
                  <a key={name} title={title} {...linkProps(name, String(officer[name]))}>
                    {icon}
                    <span>{officer[name]}</span>
                  </a>
                ))}
                {!CONTACTS.some(([name]) => officer[name]) && (
                  <p className="no-contact-details">No contact details available</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && !error && visibleOfficers.length === 0 && (
        <div className="no-officers">
          <FaUserTie />
          <h3>No Contact Officers Found</h3>
          <p>{search ? "Try another search keyword." : "Click Add Officer to create your first contact."}</p>
          {!search && (
            <button className="add-contact-btn" onClick={openAddForm}>
              <FaPlus /> Add Officer
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default ContactOfficers;
