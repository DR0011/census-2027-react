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

  const copyLink = async (link) => {
    try {
      await navigator.clipboard.writeText(link);
      alert("Google Drive link copied successfully!");
    } catch (error) {
      alert("Unable to copy link. Please copy it manually.");
    }
  };

  return (
    <div className="training-page">

      <h2>Training Documents</h2>

      <div className="training-list">

        {trainingDocuments.map((item) => (
          <div className="training-card" key={item.id}>

            <h4>
              <i className="fa-solid fa-file-word"></i>
              {" "}{item.title}
            </h4>

            <div className="training-actions">

              {/* View Button */}
              <a
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                className="training-button"
              >
                <i className="fa-solid fa-eye"></i> View Training
              </a>

              {/* Copy Link Button */}
              <button
                type="button"
                onClick={() => copyLink(item.link)}
                className="copy-button"
              >
                <i className="fa-solid fa-copy"></i> Copy Link
              </button>

            </div>

          </div>
        ))}

      </div>
    </div>
  );
}

export default Training;