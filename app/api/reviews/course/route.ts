import { NextRequest, NextResponse } from "next/server";
import { fail, headers, isText, jsonObject, uuid } from "@/lib/admissions-request";
import { registryDatabase } from "@/lib/certificate-registry";
import { studentSession } from "@/lib/student-session";

const rating = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5;

export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin) return fail(403, "Invalid origin");
  const input = await jsonObject(req, 8192);
  if (!input || !rating(input.overallRating)) return fail(400, "Please select an overall rating from 1 to 5.");
  const { id, syllabusId, anonymous, tutorRating, contentRating, skillRating, materialsRating } = input;
  if (!uuid(id) || typeof anonymous !== "boolean" || !Number.isSafeInteger(syllabusId) || syllabusId <= 0 ||
      [tutorRating, contentRating, skillRating, materialsRating].some(n => n != null && n !== 0 && !rating(n)) ||
      !isText(input.likedMost ?? "", 500) || !isText(input.improvements ?? "", 500) ||
      !["", "Yes", "No", "Maybe"].includes(input.recommend ?? "")) {
    return fail(400, "Check your course and feedback fields.");
  }
  const user = anonymous ? null : await studentSession();
  if (!anonymous && !user) return fail(401, "Please sign in again or continue anonymously.");
  const db = registryDatabase();
  const { data: course, error } = await db.from("syllabi_v2").select("id,tutor_id").eq("id", syllabusId).eq("status", "active").maybeSingle();
  if (error) return fail(503, "Course lookup failed.");
  if (!course) return fail(404, "Course unavailable.");
  const profile = user && (await db.from("profiles").select("full_name").eq("id", user.id).maybeSingle()).data;
  const name = profile?.full_name || user?.user_metadata?.full_name || user?.user_metadata?.name;
  const { error: saveError } = await db.from("reviews").insert({
    id, syllabus_id: course.id, tutor_id: course.tutor_id, status: "pending",
    private_feedback: anonymous, name: isText(name, 150) ? name.trim() || null : null,
    email: user?.email || null, overall_rating: input.overallRating,
    tutor_rating: tutorRating || null, content_rating: contentRating || null,
    skill_improvement_rating: skillRating || null, materials_rating: materialsRating || null,
    liked_most: input.likedMost?.trim() || null, improvements_suggested: input.improvements?.trim() || null,
    would_recommend: input.recommend || null,
  });
  if (saveError?.code === "23505") return fail(409, "This submission was already received.");
  if (saveError) return fail(503, "Could not submit feedback. Please try again.");
  return NextResponse.json({ saved: true }, { status: 201, headers });
}
