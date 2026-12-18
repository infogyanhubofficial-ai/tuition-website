import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import ReviewForm from "./ReviewForm";

export default async function StudentReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const jar = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => jar.getAll(), setAll: () => {} } },
  );
  const { data: { user } } = await supabase.auth.getUser();
  return <ReviewForm key={id} syllabusId={id} initialAuthUser={Boolean(user)} />;
}
