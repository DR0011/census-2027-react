import React, { useEffect, useRef, useState } from "react";
import "./Training.css";

const FEEDBACK_DURATION_MS = 2500;

function DocumentList({ title, phase, sections }) {
  const [copyStatus, setCopyStatus] = useState({ link: null, success: false });
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const handleCopy = async (link) => {
    let success = true;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      success = false;
    }

    clearTimeout(timerRef.current);
    setCopyStatus({ link, success });
    timerRef.current = setTimeout(
      () => setCopyStatus({ link: null, success: false }),
      FEEDBACK_DURATION_MS
    );
  };

  const getCopyLabel = (link) => {
    if (copyStatus.link !== link) return "Copy link";
    return copyStatus.success ? "Link copied" : "Copy failed";
  };

  return (
    <section className="training-page" aria-label={title}>
      <h2 className="training-heading">{title}</h2>
      {phase && <p className="training-phase">{phase}</p>}

      {sections.map((section) => (
        <div className="training-section" key={section.heading || title}>
          {section.heading && (
            <h3 className="training-section-title">{section.heading}</h3>
          )}

          <ul className="training-list">
            {section.items.map((item) => (
              <li className="training-card" key={item.link}>
                <h4 className="training-title">
                  <i className="fa-solid fa-folder-open" aria-hidden="true"></i>
                  <span>{item.title}</span>
                </h4>

                <div className="training-actions">
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="training-btn training-btn--primary"
                  >
                    <i className="fa-solid fa-eye" aria-hidden="true"></i>
                    View
                  </a>

                  <button
                    type="button"
                    className="training-btn training-btn--secondary"
                    onClick={() => handleCopy(item.link)}
                  >
                    <i className="fa-solid fa-copy" aria-hidden="true"></i>
                    <span aria-live="polite">{getCopyLabel(item.link)}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

export default DocumentList;
