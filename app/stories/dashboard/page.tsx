import React from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { PenSquare, Eye, Heart, Lock, ExternalLink, User, LogOut } from "lucide-react";
import NewStoryModal from "@/components/NewStoryModal";

function timeAgo(dateString: string) {
  if (!dateString) return "just now";
  const date = new Date(dateString);
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  let interval = seconds / 86400;
  if (interval > 1) return Math.floor(interval) + " days ago";
  interval = seconds / 3600;
  if (interval > 1) return Math.floor(interval) + " hours ago";
  interval = seconds / 60;
  if (interval > 1) return Math.floor(interval) + " minutes ago";
  return Math.max(0, Math.floor(seconds)) + " seconds ago";
}

function formatNumber(num: number) {
  if (!num) return "0";
  return num.toLocaleString("en-NP");
}

export default async function EditorDashboard({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; action?: string; storyId?: string }>;
}) {
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
      },
    }
  );

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login?next=/stories/dashboard");
  }

  const userName = user.user_metadata?.full_name || user.email?.split("@")[0] || "Author";

  const { data: storiesData } = await supabase
    .from("gyanhub_stories")
    .select(
      "id, title, slug, status, updated_at, views_count, likes_count, comments_count, shares_count"
    )
    .eq("author_id", user.id)
    .order("updated_at", { ascending: false });

  const stories = storiesData || [];

  const publishedCount = stories.filter((s) => s.status === "published").length;
  const pendingCount = stories.filter((s) => s.status === "pending").length;
  const draftCount = stories.filter((s) => s.status === "draft" || s.status === null).length;

  const totalViews = stories.reduce((sum, story) => sum + (story.views_count || 0), 0);
  const totalEngagement = stories.reduce(
    (sum, story) =>
      sum + (story.likes_count || 0) + (story.comments_count || 0) + (story.shares_count || 0),
    0
  );

  const resolvedSearchParams = await searchParams;
  const activeTab = resolvedSearchParams?.tab || "all";
  const showModal =
    resolvedSearchParams?.action === "new" || resolvedSearchParams?.action === "edit";
  const editingStoryId = resolvedSearchParams?.storyId;

  const filteredStories = stories.filter((story) => {
    if (activeTab === "all") return true;
    if (activeTab === "drafts")
      return story.status === "draft" || story.status === "pending" || story.status === null;
    if (activeTab === "published") return story.status === "published";
    return true;
  });

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827]">
      {showModal && <NewStoryModal userId={user.id} storyId={editingStoryId} />}

      {/* Top Workspace Bar — profile & sign-out accessible on both mobile and desktop */}
      <header className="border-b border-[#DCE3ED] bg-white">
        <div className="gh-container-public flex flex-col justify-between gap-4 py-6 sm:flex-row sm:items-center">
          <div>
            <p className="gh-eyebrow">Author Workspace · {userName}</p>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
              My stories
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="?action=new"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#12326B] px-4 text-sm font-semibold text-white hover:bg-[#0C2350]"
            >
              <PenSquare className="h-4 w-4" aria-hidden="true" />
              Write new story
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-white px-3.5 text-sm font-semibold text-[#111827] hover:bg-[#F7F9FC]"
            >
              <User className="h-4 w-4" aria-hidden="true" />
              Account
            </Link>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-white px-3.5 text-sm font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <div className="gh-container-public py-8 pb-20">
        {/* Inline Summary Strip */}
        <dl className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[#DCE3ED] bg-white p-4">
            <dt className="text-xs font-semibold text-[#5B6472]">Total reads</dt>
            <dd className="gh-num mt-1 text-2xl font-extrabold text-[#12326B]">
              {formatNumber(totalViews)}
            </dd>
          </div>
          <div className="rounded-xl border border-[#DCE3ED] bg-white p-4">
            <dt className="text-xs font-semibold text-[#5B6472]">Total engagement</dt>
            <dd className="gh-num mt-1 text-2xl font-extrabold text-[#12326B]">
              {formatNumber(totalEngagement)}
            </dd>
          </div>
          <div className="rounded-xl border border-[#DCE3ED] bg-white p-4">
            <dt className="text-xs font-semibold text-[#5B6472]">Published stories</dt>
            <dd className="gh-num mt-1 text-2xl font-extrabold text-[#12326B]">{publishedCount}</dd>
          </div>
        </dl>

        {/* Tabs */}
        <nav
          aria-label="Filter stories by status"
          className="mb-6 flex flex-wrap gap-2 border-b border-[#DCE3ED] pb-3"
        >
          {[
            { id: "all", label: `All (${stories.length})` },
            { id: "drafts", label: `Drafts & in review (${draftCount + pendingCount})` },
            { id: "published", label: `Published (${publishedCount})` },
          ].map((t) => (
            <Link
              key={t.id}
              href={`?tab=${t.id}`}
              aria-current={activeTab === t.id ? "page" : undefined}
              className={`inline-flex min-h-[40px] items-center rounded-lg px-3.5 text-sm font-semibold transition-colors ${
                activeTab === t.id
                  ? "bg-[#12326B] text-white"
                  : "border border-[#DCE3ED] bg-white text-[#5B6472] hover:text-[#111827]"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </nav>

        {/* Story List */}
        {filteredStories.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DCE3ED] bg-white px-6 py-12 text-center">
            <h2 className="text-lg font-bold text-[#111827]">No stories in this view</h2>
            <p className="mt-1 text-sm text-[#5B6472]">
              Create a draft to share engineering guides and insights with the GyanHub community.
            </p>
            <Link
              href="?action=new"
              className="mt-5 inline-flex min-h-[44px] items-center rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white hover:bg-[#0C2350]"
            >
              Start writing
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredStories.map((story) => {
              const isPublished = story.status === "published";
              const isPending = story.status === "pending";
              return (
                <article
                  key={story.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-[#DCE3ED] bg-white p-5 md:flex-row md:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      {isPublished ? (
                        <span className="rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-2 py-0.5 text-xs font-semibold text-[#166534]">
                          Published · Read-only
                        </span>
                      ) : isPending ? (
                        <span className="rounded-md border border-[#FDE68A] bg-[#FEF3C7] px-2 py-0.5 text-xs font-semibold text-[#92400E]">
                          In review
                        </span>
                      ) : (
                        <span className="rounded-md border border-[#DCE3ED] bg-[#F7F9FC] px-2 py-0.5 text-xs font-semibold text-[#5B6472]">
                          Draft
                        </span>
                      )}
                      <span className="text-xs text-[#5B6472]">
                        {isPublished ? "Published " : "Updated "}
                        {timeAgo(story.updated_at)}
                      </span>
                    </div>

                    <h2 className="truncate text-base font-bold text-[#111827]">
                      {story.title || "Untitled draft"}
                    </h2>

                    {isPublished && (
                      <div className="gh-num mt-2 flex flex-wrap items-center gap-4 text-xs text-[#5B6472]">
                        <span className="inline-flex items-center gap-1">
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          {formatNumber(story.views_count || 0)} views
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                          {story.likes_count || 0} likes
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Always-visible actions (not hover-only) */}
                  <div className="flex flex-wrap items-center gap-2">
                    {isPublished ? (
                      <>
                        <span className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] px-3 text-xs font-semibold text-[#5B6472]">
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          Read-only
                        </span>
                        <Link
                          href={`/stories/${story.slug}`}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#12326B] px-4 text-xs font-semibold text-white hover:bg-[#0C2350]"
                        >
                          View live <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </>
                    ) : (
                      <Link
                        href={`?action=edit&storyId=${story.id}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#12326B] bg-white px-4 text-xs font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
                      >
                        <PenSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        Continue editing
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
