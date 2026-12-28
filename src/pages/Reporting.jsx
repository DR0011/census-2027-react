import React from "react";
import Training from "./Training";
import { REPORTING_SECTIONS } from "./trainingData";

export default function Reporting() {
  return <Training title="Reporting Documents" sections={REPORTING_SECTIONS} />;
}