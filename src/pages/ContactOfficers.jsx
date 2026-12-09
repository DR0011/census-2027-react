
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  FaUserTie,
  FaPhone,
  FaWhatsapp,
  FaEnvelope,
  FaBuilding,
  FaPlus,
  FaEdit,
  FaTrash,
  FaSearch,
  FaTimes,
  FaSave,
  FaSyncAlt
} from "react-icons/fa";

import "./ContactOfficers.css";

// ==========================================
// API CONFIGURATION
// ==========================================


// ==========================================
// API CONFIGURATION
// ==========================================

const API_BASE = (
  import.meta.env.VITE_API_URL || "http://localhost:5000/api"
).replace(/\/+$/, "");

// Same API format as Administrative Units
const API = `${API_BASE}/contact-officers`;

// ==========================================
// EMPTY FORM
// ==========================================

const emptyForm = {
  officername: "",
  designation: "",
  officedesignation: "",
  phone: "",
  whatsapp: "",
  email: "",
  officeemail: ""
};

// ==========================================
// COMPONENT
// ==========================================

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

  // ==========================================
  // AUTH HEADERS
  // ==========================================

  const getHeaders = useCallback(() => {
    const token = localStorage.getItem("census_token");

    return {
      "Content-Type": "application/json",
      ...(token
        ? { Authorization: `Bearer ${token}` }
        : {})
    };
  }, []);

  // ==========================================
  // FETCH OFFICERS
  // ==========================================

  const fetchOfficers = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const response = await fetch(API, {
        method: "GET",
        headers: getHeaders()
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || "Failed to load contact officers"
        );
      }

      setOfficers(result.data || []);

    } catch (err) {
      console.error("Fetch officers:", err);

      setError(err.message || "Failed to load contact officers");

    } finally {
      setLoading(false);
    }
  }, [getHeaders]);

  useEffect(() => {
    fetchOfficers();
  }, [fetchOfficers]);

  // ==========================================
  // FORM CHANGE
  // ==========================================

  const handleChange = (e) => {
    const { name, value } = e.target;

    setForm((previous) => ({
      ...previous,
      [name]: value
    }));
  };

  // ==========================================
  // OPEN ADD FORM
  // ==========================================

  const openAddForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setShowForm(true);
  };

  // ==========================================
  // CLOSE FORM
  // ==========================================

  const closeForm = () => {
    setForm(emptyForm);
    setEditingId(null);
    setShowForm(false);
  };

  // ==========================================
  // FORM VALIDATION
  // ==========================================

  const validateForm = () => {
    if (!form.officername.trim()) {
      alert("Please enter officer name");
      return false;
    }

    const phoneRegex = /^[0-9]{10}$/;

    if (form.phone && !phoneRegex.test(form.phone)) {
      alert("Phone number must contain exactly 10 digits");
      return false;
    }

    if (
      form.whatsapp &&
      !phoneRegex.test(form.whatsapp)
    ) {
      alert("WhatsApp number must contain exactly 10 digits");
      return false;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (form.email && !emailRegex.test(form.email)) {
      alert("Please enter a valid personal email");
      return false;
    }

    if (
      form.officeemail &&
      !emailRegex.test(form.officeemail)
    ) {
      alert("Please enter a valid office email");
      return false;
    }

    return true;
  };

  // ==========================================
  // SAVE / UPDATE OFFICER
  // ==========================================

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!validateForm()) return;

    try {
      setSaving(true);

      const isEditing = Boolean(editingId);

      const url = isEditing
        ? `${API}/${editingId}`
        : API;

      const response = await fetch(url, {
        method: isEditing ? "PUT" : "POST",

        headers: getHeaders(),

        body: JSON.stringify({
          ...form,
          officername: form.officername.trim(),
          designation: form.designation.trim(),
          officedesignation: form.officedesignation.trim(),
          phone: form.phone.trim(),
          whatsapp: form.whatsapp.trim(),
          email: form.email.trim(),
          officeemail: form.officeemail.trim()
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || "Failed to save officer"
        );
      }

      alert(
        isEditing
          ? "Officer updated successfully"
          : "Officer added successfully"
      );

      closeForm();

      await fetchOfficers();

    } catch (err) {
      console.error("Save officer:", err);

      alert(err.message || "Something went wrong");

    } finally {
      setSaving(false);
    }
  };

  // ==========================================
  // EDIT OFFICER
  // ==========================================

  const handleEdit = (officer) => {
    setForm({
      officername: officer.officername || "",
      designation: officer.designation || "",
      officedesignation: officer.officedesignation || "",
      phone: officer.phone || "",
      whatsapp: officer.whatsapp || "",
      email: officer.email || "",
      officeemail: officer.officeemail || ""
    });

    setEditingId(officer.id);
    setShowForm(true);

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  };

  // ==========================================
  // DELETE OFFICER
  // ==========================================

  const handleDelete = async (id) => {
    const confirmDelete = window.confirm(
      "Are you sure you want to delete this contact officer?"
    );

    if (!confirmDelete) return;

    try {
      setDeletingId(id);

      const response = await fetch(`${API}/${id}`, {
        method: "DELETE",
        headers: getHeaders()
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || "Failed to delete officer"
        );
      }

      alert("Officer deleted successfully");

      await fetchOfficers();

    } catch (err) {
      console.error("Delete officer:", err);

      alert(err.message || "Delete failed");

    } finally {
      setDeletingId(null);
    }
  };

  // ==========================================
  // SEARCH FILTER
  // ==========================================

  const filteredOfficers = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return officers;

    return officers.filter((officer) => {
      const searchable = [
        officer.officername,
        officer.designation,
        officer.officedesignation,
        officer.phone,
        officer.whatsapp,
        officer.email,
        officer.officeemail
      ];

      return searchable.some((value) =>
        String(value || "").toLowerCase().includes(query)
      );
    });
  }, [officers, search]);

  // ==========================================
  // RENDER
  // ==========================================

  return (
    <div className="contact-page">

      {/* PAGE HEADER */}

      <div className="contact-header">

        <div>
          <h2>Contact Officers</h2>

          <p>
            Contact details of Census Department Officers
          </p>
        </div>

        <div className="contact-header-actions">

          <button
            type="button"
            className="refresh-contact-btn"
            onClick={fetchOfficers}
            disabled={loading}
            title="Refresh"
          >
            <FaSyncAlt />
          </button>

          <button
            type="button"
            className="add-contact-btn"
            onClick={openAddForm}
          >
            <FaPlus />
            Add Officer
          </button>

        </div>

      </div>

      {/* ADD / EDIT FORM */}

      {showForm && (
        <form
          className="contact-form"
          onSubmit={handleSubmit}
        >

          <div className="form-heading">

            <div>
              <h3>
                {editingId
                  ? "Edit Contact Officer"
                  : "Add Contact Officer"}
              </h3>

              <p>
                Enter officer contact information below.
              </p>
            </div>

            <button
              type="button"
              className="close-form-btn"
              onClick={closeForm}
              title="Close"
            >
              <FaTimes />
            </button>

          </div>

          <div className="contact-form-grid">

            <div className="contact-field">
              <label>Officer Name *</label>

              <input
                type="text"
                name="officername"
                value={form.officername}
                onChange={handleChange}
                placeholder="Enter officer name"
                maxLength={150}
                required
              />
            </div>

            <div className="contact-field">
              <label>Designation</label>

              <input
                type="text"
                name="designation"
                value={form.designation}
                onChange={handleChange}
                placeholder="Enter designation"
                maxLength={150}
              />
            </div>

            <div className="contact-field">
              <label>Office Designation</label>

              <input
                type="text"
                name="officedesignation"
                value={form.officedesignation}
                onChange={handleChange}
                placeholder="Enter office designation"
                maxLength={150}
              />
            </div>

            <div className="contact-field">
              <label>Phone Number</label>

              <input
                type="tel"
                name="phone"
                value={form.phone}
                onChange={handleChange}
                placeholder="Enter 10 digit phone number"
                maxLength={10}
              />
            </div>

            <div className="contact-field">
              <label>WhatsApp Number</label>

              <input
                type="tel"
                name="whatsapp"
                value={form.whatsapp}
                onChange={handleChange}
                placeholder="Enter 10 digit WhatsApp number"
                maxLength={10}
              />
            </div>

            <div className="contact-field">
              <label>Email</label>

              <input
                type="email"
                name="email"
                value={form.email}
                onChange={handleChange}
                placeholder="Enter personal email"
                maxLength={150}
              />
            </div>

            <div className="contact-field">
              <label>Office Email</label>

              <input
                type="email"
                name="officeemail"
                value={form.officeemail}
                onChange={handleChange}
                placeholder="Enter official email"
                maxLength={150}
              />
            </div>

          </div>

          <div className="contact-form-actions">

            <button
              type="submit"
              className="add-contact-btn"
              disabled={saving}
            >
              <FaSave />

              {saving
                ? "Saving..."
                : editingId
                  ? "Update Officer"
                  : "Save Officer"}
            </button>

            <button
              type="button"
              className="cancel-contact-btn"
              onClick={closeForm}
              disabled={saving}
            >
              Cancel
            </button>

          </div>

        </form>
      )}

      {/* SEARCH */}

      <div className="contact-search">

        <FaSearch />

        <input
          type="text"
          placeholder="Search officer name, designation, phone or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            className="clear-search-btn"
            title="Clear search"
          >
            <FaTimes />
          </button>
        )}

      </div>

      {/* TOTAL COUNT */}

      <div className="contact-count">
        <span>
          Total Officers: <strong>{officers.length}</strong>
        </span>

        <span>
          Showing: <strong>{filteredOfficers.length}</strong>
        </span>
      </div>

      {/* ERROR */}

      {error && (
        <div className="contact-error">
          {error}

          <button onClick={fetchOfficers}>
            Retry
          </button>
        </div>
      )}

      {/* LOADING */}

      {loading ? (
        <div className="contact-loading">
          Loading contact officers...
        </div>
      ) : (

        /* OFFICER CARDS */

        <div className="officer-grid">

          {filteredOfficers.map((officer) => (

            <div
              className="officer-card"
              key={officer.id}
            >

              {/* CARD HEADER */}

              <div className="officer-card-header">

                <div className="officer-avatar">
                  <FaUserTie />
                </div>

                <div className="officer-title">

                  <h3>{officer.officername}</h3>

                  <p>
                    {officer.designation || "Officer"}
                  </p>

                </div>

                <div className="officer-actions">

                  <button
                    type="button"
                    title="Edit Officer"
                    onClick={() => handleEdit(officer)}
                  >
                    <FaEdit />
                  </button>

                  <button
                    type="button"
                    title="Delete Officer"
                    disabled={deletingId === officer.id}
                    onClick={() => handleDelete(officer.id)}
                  >
                    <FaTrash />
                  </button>

                </div>

              </div>

              {/* OFFICE DETAILS */}

              <div className="officer-office">

                <FaBuilding />

                <span>
                  {officer.officedesignation ||
                    "Office not specified"}
                </span>

              </div>

              {/* CONTACT DETAILS */}

              <div className="officer-details">

                {officer.phone && (
                  <a
                    href={`tel:${officer.phone}`}
                    title="Call officer"
                  >
                    <FaPhone />
                    <span>{officer.phone}</span>
                  </a>
                )}

                {officer.whatsapp && (
                  <a
                    href={`https://wa.me/${officer.whatsapp.replace(/\D/g, "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="WhatsApp officer"
                    className="whatsapp-link"
                  >
                    <FaWhatsapp />
                    <span>{officer.whatsapp}</span>
                  </a>
                )}

                {officer.email && (
                  <a
                    href={`mailto:${officer.email}`}
                    title="Send email"
                  >
                    <FaEnvelope />
                    <span>{officer.email}</span>
                  </a>
                )}

                {officer.officeemail && (
                  <a
                    href={`mailto:${officer.officeemail}`}
                    title="Send office email"
                  >
                    <FaBuilding />
                    <span>{officer.officeemail}</span>
                  </a>
                )}

                {!officer.phone &&
                  !officer.whatsapp &&
                  !officer.email &&
                  !officer.officeemail && (
                    <p className="no-contact-details">
                      No contact details available
                    </p>
                  )}

              </div>

            </div>

          ))}

        </div>

      )}

      {/* EMPTY STATE */}

      {!loading &&
        !error &&
        filteredOfficers.length === 0 && (

          <div className="no-officers">

            <FaUserTie />

            <h3>No Contact Officers Found</h3>

            <p>
              {search
                ? "Try another search keyword."
                : "Click Add Officer to create your first contact."}
            </p>

            {!search && (
              <button
                className="add-contact-btn"
                onClick={openAddForm}
              >
                <FaPlus />
                Add Officer
              </button>
            )}

          </div>

        )}

    </div>
  );
}

export default ContactOfficers;
