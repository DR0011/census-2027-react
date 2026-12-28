import React from "react";
import DocumentList from "./DocumentList.jsx";
import { TRAINING_SECTIONS } from "./trainingData";

export default function Training() {
  return <DocumentList title="Training" phase="Phase-II (PE)" sections={TRAINING_SECTIONS} />;
}
