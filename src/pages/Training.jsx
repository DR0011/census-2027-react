import React from "react";
import "./Training.css";

const trainingDocuments = [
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

function Training() {
  return (
    <div className="training-page">
      <h2>Training Documents</h2>

      <div className="training-list">
        {trainingDocuments.map((item) => (
          <div className="training-card" key={item.id}>
            <h4>
              <i className="fa-solid fa-file-word"></i>
              {item.title}
            </h4>

            <a
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              className="training-button"
            >
              View Training
            </a>
          </div>
        ))}
      </div>
    </div>
  );
}

export default Training;