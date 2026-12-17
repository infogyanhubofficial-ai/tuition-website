import React from "react";
import { publicPage } from "@/lib/page-metadata";
import RecordingClient from "./RecordingClient";

export const metadata = publicPage(
  "Recorded courses",
  "Browse self-paced technical courses and recording bundles.",
  "/recording"
);

export default function RecordingPage() {
  return (
    <div>
      <RecordingClient />
    </div>
  );
}
