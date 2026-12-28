import React from "react";
import DocumentList from "./DocumentList.jsx";
import { REPORTING_SECTIONS } from "./trainingData";

export default function Reporting() {
  return <DocumentList title="Reporting Documents" sections={REPORTING_SECTIONS} />;
}