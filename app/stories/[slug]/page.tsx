import { siteUrl } from "@/lib/site";
import { sanitizeStoryHtml } from "@/lib/story-html.mjs";
import React from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { Metadata, ResolvingMetadata } from "next";
import { Eye, ChevronRight } from "lucide-react";
import LikeButton from "./LikeButton";

export const revalidate = 60;

export async function generateMetadata(
  { params }: { params: Promise<{ slug: string }> },
  _parent: ResolvingMetadata
): Promise<Metadata> {
  const resolvedParams = await params;
  const safeSlug = decodeURIComponent(resolvedParams.slug);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get() {
          return undefined;
        },
      },
    }
  );

  const { data: story } = await supabase
    .from("gyanhub_stories")
    .select("title, excerpt, cover_image_url, author_name")
    .eq("slug", safeSlug)
    .eq("status", "published")
    .eq("is_approved", true)
    .maybeSingle();

  if (!story) return { title: "Story Not Found | GyanHub" };

  const baseUrl = siteUrl;

  return {
    title: `${story.title} | GyanHub`,
    alternates: { canonical: baseUrl + "/stories/" + encodeURIComponent(safeSlug) },
    description: story.excerpt,
    authors: [{ name: story.author_name }],
    openGraph: {
      title: story.title,
      description: story.excerpt,
      url: `${baseUrl}/stories/${safeSlug}`,
      siteName: "GyanHub",
      images: story.cover_image_url
        ? [{ url: story.cover_image_url, width: 1200, height: 630, alt: story.title }]
        : [],
      locale: "en_US",
      type: "article",
    },
    twitter: {
      card: "summary_large_image",
      title: story.title,
      description: story.excerpt,
      images: story.cover_image_url ? [story.cover_image_url] : [],
    },
  };
}

async function getStoryDetails(slug: string) {
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: story, error } = await supabase
    .from("gyanhub_stories")
    .select("*")
    .eq("slug", slug)
    .eq("status", "published")
    .eq("is_approved", true)
    .maybeSingle();

  if (error || !story) return { story: null, relatedStories: [], user, hasLiked: false };

  const { error: viewError } = await supabase.from("story_views").insert({
    story_id: story.id,
    user_id: user?.id || null,
    ip_address: "server_render",
  });

  let hasLiked = false;
  if (user) {
    const { data: likeData } = await supabase
      .from("story_likes")
      .select("id")
      .eq("story_id", story.id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (likeData) hasLiked = true;
  }

  const { data: relatedStories } = await supabase
    .from("gyanhub_stories")
    .select("id, title, slug, cover_image_url, author_name, read_time_minutes, category")
    .eq("category", story.category)
    .eq("status", "published")
    .eq("is_approved", true)
    .neq("id", story.id)
    .limit(3);

  return { story, relatedStories: relatedStories || [], user, hasLiked, viewRecorded: !viewError };
}

export default async function StoryDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const resolvedParams = await params;
  const safeSlug = decodeURIComponent(resolvedParams.slug);

  const { story, relatedStories, user, hasLiked, viewRecorded } = await getStoryDetails(safeSlug);

  if (!story) {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center bg-[#F7F9FC] px-4 py-16 text-center text-[#111827]">
        <h1 className="text-3xl font-extrabold">Story unavailable</h1>
        <p className="mt-2 max-w-md text-sm text-[#5B6472]">
          This article may have been removed or is pending editorial review.
        </p>
        <Link
          href="/stories"
          className="mt-6 inline-flex min-h-[44px] items-center rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white hover:bg-[#0C2350]"
        >
          Back to GyanHub Stories
        </Link>
      </div>
    );
  }

  const formatDate = (dateString: string) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  };

  const isValidUrl = (url: string) =>
    Boolean(url) && typeof url === "string" && url.startsWith("http");
  const currentViews = (story.views_count || 0) + (viewRecorded ? 1 : 0);
  const articleHtml = sanitizeStoryHtml(story.content);

  return (
    <div className="min-h-screen bg-[#F7F9FC] pb-16 text-[#111827]">
      {/* Breadcrumbs */}
      <div className="border-b border-[#DCE3ED] bg-white">
        <div className="mx-auto max-w-3xl px-4 py-4 sm:px-6">
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#5B6472]"
          >
            <Link href="/" className="hover:text-[#12326B] hover:underline">
              Home
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <Link href="/stories" className="hover:text-[#12326B] hover:underline">
              Stories
            </Link>
            {story.category && (
              <>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="text-[#111827]">{story.category}</span>
              </>
            )}
          </nav>
        </div>
      </div>

      {/* Article Container */}
      <article className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <header className="border-b border-[#DCE3ED] pb-6">
          {story.category && (
            <p className="gh-eyebrow">{story.category}</p>
          )}
          <h1 className="mt-2 text-3xl font-extrabold leading-[1.2] tracking-tight text-[#111827] sm:text-5xl">
            {story.title}
          </h1>

          {story.excerpt && (
            <p className="mt-4 text-base leading-relaxed text-[#5B6472] sm:text-lg">
              {story.excerpt}
            </p>
          )}

          {/* Author & Wrapped Metadata Bar */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#DCE3ED] pt-5">
            <div className="flex items-center gap-3">
              {isValidUrl(story.author_avatar_url) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={story.author_avatar_url}
                  alt={story.author_name}
                  className="h-11 w-11 rounded-full border border-[#DCE3ED] object-cover"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-[#12326B] text-sm font-bold text-white"
                >
                  {story.author_name?.charAt(0)?.toUpperCase() || "A"}
                </div>
              )}
              <div>
                <p className="text-sm font-bold text-[#111827]">{story.author_name}</p>
                <p className="text-xs text-[#5B6472]">
                  {story.author_profession || story.author_role || "Contributor"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#5B6472]">
              <span>{formatDate(story.published_at)}</span>
              <span className="gh-num inline-flex items-center gap-1" title="Views">
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                {currentViews.toLocaleString("en-NP")}
              </span>
              <LikeButton
                storyId={story.id}
                initialLikes={story.likes_count || 0}
                userId={user?.id}
                initialHasLiked={hasLiked}
                variant="inline"
              />
            </div>
          </div>
        </header>

        {/* Cover Media */}
        {isValidUrl(story.cover_image_url) && (
          <figure className="my-8 overflow-hidden rounded-xl border border-[#DCE3ED] bg-white">
            <div className="aspect-video w-full overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={story.cover_image_url}
                alt={story.title}
                className="h-full w-full object-cover"
              />
            </div>
            <figcaption className="border-t border-[#EEF4FD] px-4 py-2 text-right text-xs text-[#5B6472]">
              GyanHub Stories · {story.category}
            </figcaption>
          </figure>
        )}

        {/* Prose Body */}
        <div
          className="rounded-xl border border-[#DCE3ED] bg-white p-6 text-base leading-[1.8] text-[#111827] sm:p-8
            [&_h2]:mt-8 [&_h2]:mb-3 [&_h2]:text-2xl [&_h2]:font-extrabold [&_h2]:text-[#111827]
            [&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:text-xl [&_h3]:font-bold [&_h3]:text-[#111827]
            [&_p]:mb-5 [&_p]:text-[#374151]
            [&_blockquote]:my-6 [&_blockquote]:border-l-4 [&_blockquote]:border-[#12326B] [&_blockquote]:bg-[#F7F9FC] [&_blockquote]:py-3 [&_blockquote]:pl-5 [&_blockquote]:pr-4 [&_blockquote]:text-[#111827]
            [&_ul]:mb-6 [&_ul]:list-disc [&_ul]:pl-6 [&_ul>li]:mb-1.5
            [&_ol]:mb-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol>li]:mb-1.5"
        >
          {articleHtml ? (
            <div dangerouslySetInnerHTML={{ __html: articleHtml }} />
          ) : (
            <p>Content is currently being processed. Please check back later.</p>
          )}
        </div>

        {/* Author Bio Box — proper H2 hierarchy (no H4 jump) */}
        <section className="mt-8 flex flex-col justify-between gap-5 rounded-xl border border-[#DCE3ED] bg-white p-6 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#5B6472]">
              About the author
            </h2>
            <p className="mt-1 text-lg font-extrabold text-[#111827]">{story.author_name}</p>
            <p className="mt-1 text-sm leading-relaxed text-[#5B6472]">
              {story.author_bio ||
                "Contributor to GyanHub Stories sharing practical engineering and learning insights."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <span className="gh-num inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-2 text-xs font-semibold text-[#5B6472]">
              <Eye className="h-4 w-4" aria-hidden="true" />
              {currentViews.toLocaleString("en-NP")} views
            </span>
            <LikeButton
              storyId={story.id}
              initialLikes={story.likes_count || 0}
              userId={user?.id}
              initialHasLiked={hasLiked}
              variant="inline"
            />
          </div>
        </section>
      </article>

      {/* Related Stories */}
      {relatedStories.length > 0 && (
        <section className="border-t border-[#DCE3ED] bg-white py-12">
          <div className="gh-container-public">
            <h2 className="mb-6 text-xl font-extrabold text-[#111827]">Related stories</h2>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {relatedStories.map((related) => (
                <Link
                  href={`/stories/${related.slug}`}
                  key={related.id}
                  className="group flex flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] transition-colors hover:border-[#2563C9]"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden border-b border-[#DCE3ED] bg-white">
                    {isValidUrl(related.cover_image_url) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={related.cover_image_url}
                        alt={related.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-[#5B6472]">
                        GyanHub Stories
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <h3 className="text-base font-bold leading-snug text-[#111827] group-hover:text-[#12326B]">
                      {related.title}
                    </h3>
                    <p className="mt-auto pt-3 text-xs font-semibold text-[#5B6472]">
                      {related.author_name}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
