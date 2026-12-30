import React from "react";
import { createClient } from "@supabase/supabase-js";
import { publicPage } from "@/lib/page-metadata";
import RecordingClient from "./RecordingClient";

// Same public cache lifetime as the home catalogue. Never cache a session.
export const revalidate = 600;

async function loadRecordings() {
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  const { data, error } = await db
    .from("recordings")
    .select("id,course_name,category,difficulty_level,description,course_hours,standard_fee,discount,cover_pic_url,is_active,created_at,rating,enrolled_students,learning_outcomes")
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .abortSignal(AbortSignal.timeout(4000));
  return error ? null : data;
}

export const metadata = publicPage(
  "Recorded courses",
  "Browse self-paced technical courses and recording bundles.",
  "/recording"
);

export default async function RecordingPage() {
  const courses = await loadRecordings().catch(() => null);
  return (
    <div>
      <RecordingClient initialCourses={courses} />
    </div>
  );
}
