import React, { useEffect, useRef, useState } from "react";
import "./Reporting.css";

// Replace each YOUR_FOLDER_ID with the real Google Drive folder ID.
const REPORTING_DOCUMENTS = [
  {
    id: 1,
    title: "Census 2027 Reporting Formats",
    link: "https://drive.google.com/drive/folders/YOUR_FOLDER_ID",
  },
  {
    id: 2,
    title: "Census 2027 Reporting Guidelines",
    link: "https://drive.google.com/drive/folders/YOUR_FOLDER_ID",
  },
];

const FEEDBACK_DURATION_MS = 2500;

function Reporting() {
  const [copyStatus, setCopyStatus] = useState({ id: null, success: false });
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const handleCopy = async ({ id, link }) => {
    let success = true;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      success = false;
    }

    clearTimeout(timerRef.current);
    setCopyStatus({ id, success });
    timerRef.current = setTimeout(
      () => setCopyStatus({ id: null, success: false }),
      FEEDBACK_DURATION_MS
    );
  };

  const getCopyLabel = (id) => {
    if (copyStatus.id !== id) return "Copy link";
    return copyStatus.success ? "Link copied" : "Copy failed";
  };

  return (
    <section className="reporting-page" aria-labelledby="reporting-heading">
      <h2 id="reporting-heading" className="reporting-heading">
        Reporting Documents
      </h2>

      <ul className="reporting-list">
        {REPORTING_DOCUMENTS.map((item) => (
          <li className="reporting-card" key={item.id}>
            <h3 className="reporting-title">
              <i className="fa-solid fa-folder-open" aria-hidden="true"></i>
              <span>{item.title}</span>
            </h3>

            <div className="reporting-actions">
              <a
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                className="reporting-btn reporting-btn--primary"
              >
                <i className="fa-solid fa-eye" aria-hidden="true"></i>
                View reporting
              </a>

              <button
                type="button"
                className="reporting-btn reporting-btn--secondary"
                onClick={() => handleCopy(item)}
              >
                <i className="fa-solid fa-copy" aria-hidden="true"></i>
                <span aria-live="polite">{getCopyLabel(item.id)}</span>
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default Reporting;