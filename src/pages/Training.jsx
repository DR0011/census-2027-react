import React from "react";
import DocumentList from "./DocumentList.jsx";
import { TRAINING_SECTIONS } from "./trainingData";

export default function Training() {
  return <DocumentList title="Training" sections={TRAINING_SECTIONS} />;
}
