import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FaUserTie, FaPhone, FaWhatsapp, FaEnvelope, FaBuilding, FaPlus, FaEdit, FaTrash,
  FaSearch, FaTimes, FaSave, FaThLarge, FaList, FaMapMarkerAlt
} from "react-icons/fa";
import "./ContactOfficers.css";


const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/+$/, "");
const API = `${API_BASE}/contact-officers`;

// name = database column, label, input type, placeholder, max length
const FIELDS = [
  ["Name", "Name", "text", "Enter name", 150],
  ["Designation", "Designation", "text", "Enter designation", 150],
  ["Census Designation", "Census Designation", "text", "Enter census designation", 150],
  ["District", "District", "text", "Enter district", 150],
  ["Mobile Number", "Mobile Number", "tel", "Enter 10 digit mobile number", 10],
  ["WhatsApp Number", "WhatsApp Number", "tel", "Enter 10 digit WhatsApp number", 10],
  ["Official mail ID", "Official mail ID", "email", "Enter official mail ID", 150],
  ["Personal Gmail ID", "Personal Gmail ID", "email", "Enter personal Gmail ID", 150]
];

const emptyForm = Object.fromEntries(FIELDS.map(([name]) => [name, ""]));

const CONTACTS = [
  ["Mobile Number", <FaPhone />, "Call mobile number"],
  ["WhatsApp Number", <FaWhatsapp />, "WhatsApp"],
  ["Official mail ID", <FaBuilding />, "Send mail to official mail ID"],
  ["Personal Gmail ID", <FaEnvelope />, "Send mail to personal Gmail ID"]
];

const linkProps = (name, value) => {
  if (name === "Mobile Number") return { href: `tel:${value}` };
  if (name === "WhatsApp Number") {
    return {
      href: `https://wa.me/${value.replace(/\D/g, "")}`,
      target: "_blank",
      rel: "noopener noreferrer",
      className: "whatsapp-link"
    };
  }
  if (name === "Official mail ID" || name === "Personal Gmail ID") return { href: `mailto:${value}` };
  return null;
};

// True only when the logged-in user is an admin
const checkIsAdmin = () => {
  try {
    const user = JSON.parse(
      sessionStorage.getItem("census_user") ||
        sessionStorage.getItem("user") ||
        "null"
    );
    return user?.role === "admin";
  } catch {
    return false;
  }
};

function ContactOfficers() {
  const isAdmin = checkIsAdmin();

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
  const [sort, setSort] = useState({ key: "Name", dir: "asc" });

  const getHeaders = useCallback(() => {
    const token =
      sessionStorage.getItem("census_token") ||
      sessionStorage.getItem("token") ||
      localStorage.getItem("census_token") ||
      localStorage.getItem("token");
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

  // Clear the old session and open the login page
  const loginAgain = () => {
    ["census_token", "census_user", "token", "user"].forEach((key) => {
      sessionStorage.removeItem(key);
      localStorage.removeItem(key);
    });
    window.location.hash = "#/login";
  };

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
      [!form["Name"].trim(), "Please enter name"],
      [form["Mobile Number"] && !phoneRegex.test(form["Mobile Number"]), "Mobile Number must contain exactly 10 digits"],
      [form["WhatsApp Number"] && !phoneRegex.test(form["WhatsApp Number"]), "WhatsApp Number must contain exactly 10 digits"],
      [form["Official mail ID"] && !emailRegex.test(form["Official mail ID"]), "Please enter a valid Official mail ID"],
      [form["Personal Gmail ID"] && !emailRegex.test(form["Personal Gmail ID"]), "Please enter a valid Personal Gmail ID"]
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

  const renderActions = (officer) => isAdmin && (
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
          <h2>Contact List</h2>
          <p>Contact details of Census Department Officers</p>
        </div>
        {isAdmin && (
          <div className="contact-header-actions">
            <button type="button" className="add-contact-btn" onClick={openAddForm}>
              <FaPlus /> Add Officer
            </button>
          </div>
        )}
      </div>

      {isAdmin && showForm && (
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
                <label>{label}{name === "Name" ? " *" : ""}</label>
                <input type={type} name={name} value={form[name]} placeholder={placeholder}
                  maxLength={maxLength} required={name === "Name"}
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
          placeholder="Search name, designation, district, mobile number or mail ID..." />
        {search && (
          <button type="button" onClick={() => setSearch("")} className="clear-search-btn" title="Clear search">
            <FaTimes />
          </button>
        )}
      </div>

      <div className="contact-toolbar">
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
          {/log in/i.test(error) ? (
            <button type="button" onClick={loginAgain}>Log in again</button>
          ) : (
            <button type="button" onClick={fetchOfficers}>Retry</button>
          )}
        </div>
      )}

      {/* only this area scrolls */}
      <div className="contact-scroll">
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
                    {isAdmin && <th>Actions</th>}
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
                      {isAdmin && <td>{renderActions(officer)}</td>}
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
                    <h3>{officer["Name"]}</h3>
                    <p>{officer["Designation"] || "Officer"}</p>
                  </div>
                  {renderActions(officer)}
                </div>

                {/* Census designation and district, side by side */}
                {(officer["Census Designation"] || officer["District"]) && (
                  <div className="officer-office-row">
                    {officer["Census Designation"] && (
                      <div className="officer-office" title="Census Designation">
                        <FaBuilding />
                        <span>{officer["Census Designation"]}</span>
                      </div>
                    )}

                    {officer["District"] && (
                      <div className="officer-office" title="District">
                        <FaMapMarkerAlt />
                        <span>{officer["District"]}</span>
                      </div>
                    )}
                  </div>
                )}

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
            <p>
              {search
                ? "Try another search keyword."
                : isAdmin
                  ? "Click Add Officer to create your first contact."
                  : "No contacts have been added yet."}
            </p>
            {!search && isAdmin && (
              <button type="button" className="add-contact-btn" onClick={openAddForm}>
                <FaPlus /> Add Officer
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default ContactOfficers;