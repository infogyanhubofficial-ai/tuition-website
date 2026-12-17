import React from "react";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { ArrowRight, Eye, Heart, ShieldCheck, X } from "lucide-react";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabase = createClient(supabaseUrl, supabaseKey);

async function getStoriesData() {
  const { data: featuredStory } = await supabase
    .from("gyanhub_stories")
    .select("*")
    .eq("featured", true)
    .eq("status", "published")
    .eq("is_approved", true)
    .limit(1)
    .maybeSingle();

  const { data: latestStories } = await supabase
    .from("gyanhub_stories")
    .select("*")
    .eq("status", "published")
    .eq("is_approved", true)
    .order("published_at", { ascending: false })
    .limit(9);

  const { data: trendingStories } = await supabase
    .from("gyanhub_stories")
    .select("id, title, slug, read_time_minutes, views_count, likes_count")
    .eq("status", "published")
    .eq("is_approved", true)
    .order("views_count", { ascending: false })
    .limit(5);

  return {
    featuredStory: featuredStory || null,
    latestStories: latestStories || [],
    trendingStories: trendingStories || [],
  };
}

export default async function GyanHubStories({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { featuredStory, latestStories, trendingStories } = await getStoriesData();
  const resolvedParams = await searchParams;
  const isTesting = resolvedParams.status === "testing";

  const formatDate = (dateString: string) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827]">
      {/* Masthead */}
      <header className="border-b border-[#DCE3ED] bg-white">
        <div className="gh-container-public flex flex-col justify-between gap-4 py-8 sm:flex-row sm:items-end sm:py-10">
          <div>
            <p className="gh-eyebrow">GyanHub Journal</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-5xl">
              GyanHub Stories
            </h1>
            <p className="mt-2 max-w-xl text-sm text-[#5B6472] sm:text-base">
              Engineering notes, learner case studies, and career perspectives from Nepal&apos;s
              technical community.
            </p>
          </div>
          <Link
            href="?status=testing"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] px-4 text-sm font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
          >
            Editor feature preview
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

      {/* Featured Story */}
      {featuredStory && (
        <section className="border-b border-[#DCE3ED] bg-white py-10">
          <div className="gh-container-public">
            <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
              <div className="lg:col-span-7">
                {featuredStory.cover_image_url && (
                  <Link
                    href={`/stories/${featuredStory.slug}`}
                    className="block aspect-video overflow-hidden rounded-xl border border-[#DCE3ED] bg-[#F7F9FC]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={featuredStory.cover_image_url}
                      alt={featuredStory.title}
                      className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                    />
                  </Link>
                )}
              </div>

              <div className="flex flex-col justify-between lg:col-span-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className="rounded-md bg-[#EEF4FD] px-2.5 py-1 text-[#12326B]">
                      {featuredStory.category || "Featured"}
                    </span>
                    <span className="text-[#5B6472]">
                      {formatDate(featuredStory.published_at)}
                    </span>
                  </div>

                  <h2 className="mt-3 text-2xl font-extrabold leading-tight tracking-tight text-[#111827] sm:text-3xl">
                    <Link
                      href={`/stories/${featuredStory.slug}`}
                      className="hover:text-[#12326B] hover:underline"
                    >
                      {featuredStory.title}
                    </Link>
                  </h2>

                  <p className="mt-3 text-sm leading-relaxed text-[#5B6472] sm:text-base">
                    {featuredStory.excerpt}
                  </p>

                  <div className="mt-4 border-t border-[#DCE3ED] pt-4 text-sm">
                    <p className="font-bold text-[#111827]">{featuredStory.author_name}</p>
                    {(featuredStory.author_profession || featuredStory.author_role) && (
                      <p className="text-xs text-[#5B6472]">
                        {featuredStory.author_profession || featuredStory.author_role}
                      </p>
                    )}
                  </div>
                </div>

                <Link
                  href={`/stories/${featuredStory.slug}`}
                  className="mt-6 inline-flex min-h-[44px] w-fit items-center gap-2 rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white hover:bg-[#0C2350]"
                >
                  Read story <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Latest Stories + Top Stories Sidebar — No nested <main> */}
      <div className="gh-container-public py-10 pb-20">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <section className="lg:col-span-8">
            <h2 className="mb-6 text-2xl font-extrabold text-[#111827]">Latest stories</h2>

            {latestStories.length > 0 ? (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                {latestStories.map((story) => (
                  <article
                    key={story.id}
                    className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-white transition-colors hover:border-[#2563C9]"
                  >
                    <Link href={`/stories/${story.slug}`} className="flex h-full flex-col">
                      <div className="aspect-[16/10] w-full overflow-hidden border-b border-[#DCE3ED] bg-[#F7F9FC]">
                        {story.cover_image_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={story.cover_image_url}
                            alt={story.title}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            loading="lazy"
                          />
                        )}
                      </div>
                      <div className="flex flex-1 flex-col p-5">
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                          <span className="text-[#B44209]">{story.category}</span>
                          {story.read_time_minutes ? (
                            <span className="text-[#5B6472]">{story.read_time_minutes} min read</span>
                          ) : null}
                        </div>
                        <h3 className="mt-2 line-clamp-2 text-lg font-bold leading-snug text-[#111827] group-hover:text-[#12326B]">
                          {story.title}
                        </h3>
                        <p className="mt-2 line-clamp-3 flex-1 text-sm leading-relaxed text-[#5B6472]">
                          {story.excerpt}
                        </p>
                        <div className="mt-4 flex items-center justify-between border-t border-[#EEF4FD] pt-3 text-xs text-[#5B6472]">
                          <span className="truncate font-semibold text-[#111827]">
                            {story.author_name}
                          </span>
                          <span className="gh-num flex shrink-0 items-center gap-3">
                            <span className="inline-flex items-center gap-1">
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              {story.views_count || 0}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                              {story.likes_count || 0}
                            </span>
                          </span>
                        </div>
                      </div>
                    </Link>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#DCE3ED] bg-white p-10 text-center text-sm text-[#5B6472]">
                No stories published yet.
              </div>
            )}
          </section>

          <aside className="space-y-6 lg:col-span-4">
            <div className="rounded-xl border border-[#DCE3ED] bg-white p-6">
              <h2 className="border-b border-[#DCE3ED] pb-3 text-base font-extrabold text-[#111827]">
                Top stories
              </h2>
              <ol className="mt-4 divide-y divide-[#EEF4FD]">
                {trendingStories.map((story, index) => (
                  <li key={story.id} className="py-3 first:pt-0 last:pb-0">
                    <Link
                      href={`/stories/${story.slug}`}
                      className="group flex items-start gap-3"
                    >
                      <span className="gh-num font-mono text-lg font-bold text-[#B44209]">
                        0{index + 1}
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold leading-snug text-[#111827] group-hover:text-[#12326B] group-hover:underline">
                          {story.title}
                        </h3>
                        <p className="gh-num mt-1 text-xs text-[#5B6472]">
                          {story.read_time_minutes ? `${story.read_time_minutes} min read · ` : ""}
                          {story.views_count || 0} views
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-xl border border-[#DCE3ED] bg-[#EEF4FD] p-6">
              <h2 className="text-base font-extrabold text-[#12326B]">Contribute an article</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5B6472]">
                Our contributor submission pipeline is currently in preview. Check current status or
                get notified.
              </p>
              <Link
                href="?status=testing"
                className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#12326B] px-4 text-sm font-semibold text-white hover:bg-[#0C2350]"
              >
                Editor feature preview
              </Link>
            </div>
          </aside>
        </div>
      </div>

      {/* Preview Notice Dialog (?status=testing) */}
      {isTesting && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="stories-preview-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D2350]/55 p-4"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#DCE3ED] bg-white shadow-[0_24px_64px_rgba(18,50,107,0.24)]">
            <div className="flex items-center justify-between border-b border-[#DCE3ED] px-5 py-4">
              <div className="flex items-center gap-2 text-[#12326B]">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                <h2 id="stories-preview-title" className="text-base font-bold">
                  Editor feature preview
                </h2>
              </div>
              <Link
                href="/stories"
                aria-label="Close preview notice"
                className="inline-flex h-11 items-center gap-1 rounded-lg border border-[#DCE3ED] px-3 text-sm font-semibold text-[#111827] hover:bg-[#F7F9FC]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Close
              </Link>
            </div>
            <div className="space-y-4 p-6">
              <p className="text-sm leading-relaxed text-[#5B6472]">
                Public contributor article submissions for GyanHub Stories are currently in
                development and not yet open for live publishing.
              </p>
              <Link
                href="/stories"
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#12326B] px-4 text-sm font-semibold text-white hover:bg-[#0C2350]"
              >
                Return to GyanHub Stories
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
