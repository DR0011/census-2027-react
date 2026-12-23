import React, { useEffect, useRef, useState } from "react";
import "./Publicity.css";

// Replace each YOUR_FOLDER_ID with the real Google Drive folder ID.
const PUBLICITY_DOCUMENTS = [
  {
    id: 1,
    title: "Census 2027 Publicity Material",
    link: "https://drive.google.com/drive/folders/YOUR_FOLDER_ID",
  },
  {
    id: 2,
    title: "Census 2027 Publicity Guidelines",
    link: "https://drive.google.com/drive/folders/YOUR_FOLDER_ID",
  },
];

const FEEDBACK_DURATION_MS = 2500;

function Publicity() {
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
    <section className="publicity-page" aria-labelledby="publicity-heading">
      <h2 id="publicity-heading" className="publicity-heading">
        Publicity Documents
      </h2>

      <ul className="publicity-list">
        {PUBLICITY_DOCUMENTS.map((item) => (
          <li className="publicity-card" key={item.id}>
            <h3 className="publicity-title">
              <i className="fa-solid fa-folder-open" aria-hidden="true"></i>
              <span>{item.title}</span>
            </h3>

            <div className="publicity-actions">
              <a
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                className="publicity-btn publicity-btn--primary"
              >
                <i className="fa-solid fa-eye" aria-hidden="true"></i>
                View publicity
              </a>

              <button
                type="button"
                className="publicity-btn publicity-btn--secondary"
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

export default Publicity;