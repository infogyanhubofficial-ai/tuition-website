// Next has already decoded the route segment. Only digits may enter a raw
// PostgREST OR expression. Escape underscores for literal ILIKE matching.
export function publicSyllabusQuery(client, id) {
  const code = typeof id === "string" ? id.trim() : "";
  if (!/^[\p{L}\p{M}\d._+ -]{1,128}$/u.test(code)) return null;
  const query = client.from("syllabi_v2")
    .select("id,course_code,name,difficulty_level,description,duration,cover_pic,demo_video_url,learning_outcomes,syllabus_content,online_tutors(name,designation,signature_url,tutor_pic_url,tutor_bio)")
    .eq("status", "active");
  if (/^\d+$/.test(code) && Number(code) <= 2147483647) {
    return query.or(`id.eq.${Number(code)},course_code.ilike.${code}`);
  }
  return query.ilike("course_code", code.replaceAll("_", "\\_"));
}
