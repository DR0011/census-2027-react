import React from "react";
import DocumentList from "./DocumentList.jsx";
import { PUBLICITY_SECTIONS } from "./trainingData";

export default function Publicity() {
  return <DocumentList title="Publicity Documents" sections={PUBLICITY_SECTIONS} />;
}