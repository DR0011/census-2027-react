import React from "react";
import Training from "./Training";
import { PUBLICITY_SECTIONS } from "./trainingData";

export default function Publicity() {
  return <Training title="Publicity Documents" sections={PUBLICITY_SECTIONS} />;
}