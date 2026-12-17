"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Eye, Search, Star } from "lucide-react";

const mockStories = [
  {
    id: 1,
    title: "The Future of AI in Nepali Classrooms",
    author_name: "Dr. Sandeep Karki",
    category: "Research & Insights",
    status: "published",
    is_featured: true,
    views_count: 1420,
    published_at: "Mar 26, 2026",
  },
  {
    id: 2,
    title: "My Experience Teaching Python in Banepa",
    author_name: "Anita Shrestha",
    category: "Tutor Diaries",
    status: "pending_review",
    is_featured: false,
    views_count: 0,
    published_at: "—",
  },
  {
    id: 3,
    title: "Top 10 High-Demand Digital Skills for 2026",
    author_name: "GyanHub Editorial",
    category: "EdTech News",
    status: "published",
    is_featured: false,
    views_count: 856,
    published_at: "Mar 24, 2026",
  },
  {
    id: 4,
    title: "Why Standardized Testing Needs a Rethink",
    author_name: "Prof. Anil Shrestha",
    category: "Opinions",
    status: "pending_review",
    is_featured: false,
    views_count: 0,
    published_at: "—",
  },
  {
    id: 5,
    title: "Draft: Upcoming Scholarship Opportunities",
    author_name: "Admin",
    category: "Student Success",
    status: "draft",
    is_featured: false,
    views_count: 0,
    published_at: "—",
  },
];

export default function StoriesAdminDashboard() {
  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const counts = {
    all: mockStories.length,
    published: mockStories.filter((s) => s.status === "published").length,
    pending_review: mockStories.filter((s) => s.status === "pending_review").length,
    draft: mockStories.filter((s) => s.status === "draft").length,
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredStories = mockStories.filter((story) => {
    const matchTab = activeTab === "all" || story.status === activeTab;
    const matchSearch =
      !q ||
      story.title.toLowerCase().includes(q) ||
      story.author_name.toLowerCase().includes(q) ||
      story.category.toLowerCase().includes(q);
    return matchTab && matchSearch;
  });

  const statusBadge = (status: string) => {
    if (status === "published")
      return "border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]";
    if (status === "pending_review")
      return "border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]";
    return "border-[#DCE3ED] bg-[#F7F9FC] text-[#5B6472]";
  };

  const statusLabel = (status: string) => {
    if (status === "published") return "Published";
    if (status === "pending_review") return "Pending review";
    return "Draft";
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827]">
      {/* Header */}
      <header className="border-b border-[#DCE3ED] bg-white">
        <div className="gh-container-ops flex flex-wrap items-center justify-between gap-4 py-5">
          <div>
            <p className="gh-eyebrow">Editorial Console Preview</p>
            <h1 className="mt-1 text-2xl font-extrabold text-[#111827]">Stories management</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/stories"
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[#DCE3ED] bg-white px-4 text-sm font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
            >
              View public journal
            </Link>
            <button
              type="button"
              disabled
              title="Disabled in preview mode"
              className="inline-flex min-h-[44px] cursor-not-allowed items-center rounded-lg bg-[#9CA3AF] px-4 text-sm font-semibold text-white opacity-75"
            >
              New post (preview disabled)
            </button>
          </div>
        </div>
      </header>

      <div className="gh-container-ops space-y-6 py-6 pb-16">
        {/* Prominent Sample Data Banner BEFORE counts & table */}
        <div
          role="note"
          className="flex items-start gap-3 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] p-4 text-[#92400E]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold">Sample data · Preview only</p>
            <p className="mt-0.5 text-sm leading-relaxed">
              This screen displays static sample records and illustrative counters. Publishing,
              editing, featuring, and deletion controls are intentionally disabled until connected
              to the live editorial database.
            </p>
          </div>
        </div>

        {/* Illustrative KPI Strip */}
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: "Sample published", value: String(counts.published) },
            { label: "Sample pending review", value: String(counts.pending_review) },
            { label: "Sample drafts", value: String(counts.draft) },
            { label: "Sample views total", value: "2,276" },
          ].map((stat) => (
            <div key={stat.label} className="rounded-xl border border-[#DCE3ED] bg-white p-4">
              <dt className="text-xs font-semibold text-[#5B6472]">{stat.label}</dt>
              <dd className="gh-num mt-1 text-2xl font-extrabold text-[#12326B]">{stat.value}</dd>
              <dd className="mt-0.5 text-[11px] text-[#5B6472]">Illustrative preview data</dd>
            </div>
          ))}
        </dl>

        {/* Filter Toolbar + Table */}
        <section className="overflow-hidden rounded-xl border border-[#DCE3ED] bg-white">
          <div className="flex flex-col justify-between gap-4 border-b border-[#DCE3ED] p-4 sm:flex-row sm:items-end">
            <div role="group" aria-label="Filter sample stories" className="flex flex-wrap gap-2">
              {[
                { key: "all", label: `All (${counts.all})` },
                { key: "published", label: `Published (${counts.published})` },
                { key: "pending_review", label: `Pending (${counts.pending_review})` },
                { key: "draft", label: `Drafts (${counts.draft})` },
              ].map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveTab(tab.key)}
                    className={`inline-flex min-h-[40px] items-center rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                      active
                        ? "border-[#12326B] bg-[#12326B] text-white"
                        : "border-[#DCE3ED] bg-[#F7F9FC] text-[#111827] hover:bg-[#EEF4FD]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="w-full sm:w-64">
              <label
                htmlFor="stories-admin-search"
                className="mb-1 block text-xs font-semibold text-[#5B6472]"
              >
                Filter sample rows
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5B6472]"
                  aria-hidden="true"
                />
                <input
                  id="stories-admin-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Title, author, category..."
                  className="min-h-[44px] w-full rounded-lg border border-[#DCE3ED] bg-white pl-9 pr-3 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9] sm:text-sm"
                />
              </div>
            </div>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="divide-y divide-[#DCE3ED] md:hidden">
            {filteredStories.map((story) => (
              <article key={story.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-sm font-bold text-[#111827]">
                    {story.is_featured && (
                      <Star
                        className="mr-1 inline h-3.5 w-3.5 fill-[#F26B1D] text-[#F26B1D]"
                        aria-label="Featured sample"
                      />
                    )}
                    {story.title}
                  </h2>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusBadge(
                      story.status
                    )}`}
                  >
                    {statusLabel(story.status)}
                  </span>
                </div>
                <p className="text-xs text-[#5B6472]">
                  {story.author_name} · {story.category} · {story.published_at}
                </p>
                <p className="gh-num text-xs text-[#5B6472]">
                  {story.views_count.toLocaleString("en-NP")} sample views · Actions disabled in
                  preview
                </p>
              </article>
            ))}
          </div>

          {/* Desktop Table */}
          <div
            tabIndex={0}
            role="region"
            aria-label="Sample stories table"
            className="gh-table-region hidden md:block"
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#DCE3ED] bg-[#F7F9FC] text-xs font-semibold uppercase tracking-wider text-[#5B6472]">
                  <th className="px-5 py-3">Article</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Sample metrics</th>
                  <th className="px-5 py-3 text-right">Moderation (preview only)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF4FD]">
                {filteredStories.map((story) => (
                  <tr key={story.id} className="hover:bg-[#F7F9FC]/60">
                    <td className="px-5 py-3.5">
                      <div className="flex items-start gap-2.5">
                        <Star
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            story.is_featured
                              ? "fill-[#F26B1D] text-[#F26B1D]"
                              : "text-[#CBD5E1]"
                          }`}
                          aria-hidden="true"
                        />
                        <div>
                          <p className="font-bold text-[#111827]">{story.title}</p>
                          <p className="text-xs text-[#5B6472]">
                            {story.author_name} · {story.category}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <span
                        className={`inline-flex rounded-md border px-2.5 py-0.5 text-xs font-semibold ${statusBadge(
                          story.status
                        )}`}
                      >
                        {statusLabel(story.status)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-[#5B6472]">
                      <span className="gh-num inline-flex items-center gap-1 font-semibold text-[#111827]">
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        {story.views_count.toLocaleString("en-NP")}
                      </span>
                      <span className="ml-2">· {story.published_at}</span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      <span className="text-xs text-[#5B6472]">Unavailable in preview</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filteredStories.length === 0 && (
            <p className="px-6 py-10 text-center text-sm text-[#5B6472]">
              No sample rows match your current filter.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE3ED] bg-[#F7F9FC] px-5 py-3 text-xs text-[#5B6472]">
            <span>
              Showing <strong className="gh-num text-[#111827]">{filteredStories.length}</strong> of{" "}
              {mockStories.length} illustrative preview rows
            </span>
            <span>Static preview — pagination inactive</span>
          </div>
        </section>
      </div>
    </div>
  );
}
