import React, { useEffect, useRef, useState } from "react";
import "./Training.css";

// Replace each YOUR_FOLDER_ID with the real Google Drive folder ID.
const TRAINING_DOCUMENTS = [
  {
    id: 1,
    title: "Census 2027 Training Material",
    link: "https://drive.google.com/drive/folders/YOUR_FOLDER_ID",
  },
  {
    id: 2,
    title: "Census 2027 Training Guidelines",
    link: "https://drive.google.com/drive/folders/YOUR_FOLDER_ID",
  },
];

const FEEDBACK_DURATION_MS = 2500;

function Training() {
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
    <section className="training-page" aria-labelledby="training-heading">
      <h2 id="training-heading" className="training-heading">
        Training Documents
      </h2>

      <ul className="training-list">
        {TRAINING_DOCUMENTS.map((item) => (
          <li className="training-card" key={item.id}>
            <h3 className="training-title">
              <i className="fa-solid fa-folder-open" aria-hidden="true"></i>
              <span>{item.title}</span>
            </h3>

            <div className="training-actions">
              <a
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                className="training-btn training-btn--primary"
              >
                <i className="fa-solid fa-eye" aria-hidden="true"></i>
                View training
              </a>

              <button
                type="button"
                className="training-btn training-btn--secondary"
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

export default Training;