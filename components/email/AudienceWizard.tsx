'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronRight, ChevronLeft, Search, Users, SlidersHorizontal, Eye, Save } from 'lucide-react';

const CUSTOMER_SOURCES = [
  { key: 'online_bookings', title: 'Online Course Bookings', desc: 'Online course bookings filterable by course, batch, booking & payment status.', courseAware: true },
  { key: 'physical_bookings', title: 'Physical Course Bookings', desc: 'Physical class bookings filterable by course, batch, booking & payment status.', courseAware: true },
  { key: 'enrolled_students', title: 'Enrolled Students (Confirmed)', desc: 'Confirmed online & physical students filterable by course, batch & payment status.', courseAware: true },
  { key: 'certificate_holders', title: 'Certificate Holders', desc: 'Alumni with valid GyanHub certificates — filterable by specific course(s).', courseAware: true },
  { key: 'crm_leads', title: 'CRM Leads', desc: 'Prospective students in CRM — filterable by interested course(s).', courseAware: true },
  { key: 'recording_purchasers', title: 'Recorded Course Customers', desc: 'Students who purchased recorded courses or bundles — filterable by course.', courseAware: true },
  { key: 'marketing_subscribers', title: 'Newsletter & Marketing Subscribers', desc: 'Contacts who explicitly opted into GyanHub course updates.', courseAware: false },
  { key: 'registered_users', title: 'Registered Website Users', desc: 'Confirmed GyanHub student accounts.', courseAware: false },
  { key: 'imported_contacts', title: 'Imported Contacts', desc: 'Contacts added via CSV, TXT, or manual entry.', courseAware: false },
  { key: 'all_eligible_service', title: 'All Eligible Contacts (Service Notices Only)', desc: 'Full directory for essential operational notices (never bypasses marketing consent).', courseAware: false },
];

const COURSE_AWARE_KEYS = new Set(CUSTOMER_SOURCES.filter((s) => s.courseAware).map((s) => s.key));

export default function AudienceWizard({
  onSaved,
}: {
  onSaved: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [purpose, setPurpose] = useState<'marketing' | 'transactional'>('marketing');
  const [selectedSources, setSelectedSources] = useState<string[]>(['certificate_holders']);
  const [catalogCourses, setCatalogCourses] = useState<string[]>([]);
  const [batchesByCourse, setBatchesByCourse] = useState<Record<string, string[]>>({});
  const [courseSearch, setCourseSearch] = useState('');
  const [selectedCourses, setSelectedCourses] = useState<string[]>([]); // empty = All Courses
  const [selectedBatches, setSelectedBatches] = useState<string[]>([]);
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'all' | 'confirmed' | 'pending'>('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | 'fully_paid' | 'outstanding' | 'partially_paid' | 'unpaid'>('all');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [matchMode, setMatchMode] = useState<'union' | 'intersection'>('union');
  const [excludeScopes, setExcludeScopes] = useState<string[]>([]);

  useEffect(() => {
    fetch('/gh-command/email-management/api?view=course_catalog')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.courses) setCatalogCourses(d.courses);
        if (d?.batchesByCourse) setBatchesByCourse(d.batchesByCourse);
      })
      .catch(() => {});
  }, []);

  const filteredCatalogCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return catalogCourses;
    return catalogCourses.filter((c) => c.toLowerCase().includes(q));
  }, [catalogCourses, courseSearch]);

  const availableBatches = useMemo(() => {
    const set = new Set<string>();
    const list = selectedCourses.length > 0 ? selectedCourses : catalogCourses;
    for (const c of list) {
      for (const b of batchesByCourse[c] || []) set.add(b);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [selectedCourses, catalogCourses, batchesByCourse]);

  // Step 3: Search-only recipient preview (Item 3: zero list fetch until Search/Enter pressed)
  const [previewSearch, setPreviewSearch] = useState('');
  const [previewSearched, setPreviewSearched] = useState(false);
  const [previewPage, setPreviewPage] = useState(1);
  const [excludedEmails, setExcludedEmails] = useState<string[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<any>(null);

  // Step 4: Save
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [audienceType, setAudienceType] = useState<'dynamic' | 'fixed'>('dynamic');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buildScopes = useCallback(() => {
    const inc = selectedSources.map((t) => {
      if (COURSE_AWARE_KEYS.has(t)) {
        return {
          type: t,
          courses: selectedCourses.length > 0 ? selectedCourses : undefined,
          batches: selectedBatches.length > 0 ? selectedBatches : undefined,
          bookingStatus: bookingStatusFilter !== 'all' ? bookingStatusFilter : undefined,
          paymentStatus: paymentStatusFilter !== 'all' ? paymentStatusFilter : undefined,
        };
      }
      return { type: t };
    });
    return {
      purpose,
      matchMode,
      includeScopes: inc,
      excludeScopes: excludeScopes.map((t) => ({ type: t })),
      excludedEmails,
    };
  }, [
    selectedSources,
    selectedCourses,
    selectedBatches,
    bookingStatusFilter,
    paymentStatusFilter,
    purpose,
    matchMode,
    excludeScopes,
    excludedEmails,
  ]);

  const loadPreview = useCallback(
    async (pageNum = 1, q = previewSearch, nextExcluded = excludedEmails) => {
      setPreviewLoading(true);
      setPreviewSearched(true);
      setError(null);
      try {
        const scopes = buildScopes();
        const res = await fetch('/gh-command/email-management/api', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'preview_audience',
            ...scopes,
            excludedEmails: nextExcluded,
            search: q,
            page: pageNum,
            pageSize: 15,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load recipient preview');
        setPreviewData(data);
        setPreviewPage(pageNum);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Preview failed');
      } finally {
        setPreviewLoading(false);
      }
    },
    [buildScopes, previewSearch, excludedEmails]
  );

  const toggleSource = (key: string) => {
    setSelectedSources((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  const toggleExcludeEmail = (email: string) => {
    const next = excludedEmails.includes(email)
      ? excludedEmails.filter((e) => e !== email)
      : [...excludedEmails, email];
    setExcludedEmails(next);
  };

  return (
    <div className="bg-white rounded-2xl border border-[#DCE3ED] overflow-hidden">
      {/* Stepper Header */}
      <div className="px-6 py-4 bg-[#F7F9FC] border-b border-[#DCE3ED] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#12326B]">Create Audience</h2>
          <p className="text-xs text-[#5B6472]">4 simple steps to build, inspect, and save a reusable recipient group.</p>
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          {[
            { n: 1, label: 'Sources', icon: <Users size={13} /> },
            { n: 2, label: 'Filters', icon: <SlidersHorizontal size={13} /> },
            { n: 3, label: 'Preview', icon: <Eye size={13} /> },
            { n: 4, label: 'Save', icon: <Save size={13} /> },
          ].map((s) => (
            <button
              key={s.n}
              type="button"
              onClick={() => {
                setStep(s.n as 1 | 2 | 3 | 4);
              }}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full font-semibold transition-colors ${
                step === s.n
                  ? 'bg-[#12326B] text-white'
                  : step > s.n
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-white text-[#5B6472] border border-[#DCE3ED]'
              }`}
            >
              {step > s.n ? <Check size={12} /> : s.icon}
              <span>
                {s.n}. {s.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="p-6 space-y-5 text-sm">
        {error && <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>}

        {/* STEP 1: CUSTOMER SOURCES */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-[#111827]">Step 1: Who should receive emails in this audience?</h3>
                <p className="text-xs text-[#5B6472]">Select one or more customer groups below.</p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-[#5B6472]">Email Purpose:</span>
                <button
                  type="button"
                  onClick={() => setPurpose('marketing')}
                  className={`px-3 py-1.5 rounded-lg font-semibold border ${
                    purpose === 'marketing' ? 'bg-[#FFF7ED] border-[#F26B1D] text-[#C2410C]' : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Promotional / Course Announcement
                </button>
                <button
                  type="button"
                  onClick={() => setPurpose('transactional')}
                  className={`px-3 py-1.5 rounded-lg font-semibold border ${
                    purpose === 'transactional' ? 'bg-[#EEF4FD] border-[#12326B] text-[#12326B]' : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Operational / Student Service
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CUSTOMER_SOURCES.map((src) => {
                const active = selectedSources.includes(src.key);
                return (
                  <button
                    key={src.key}
                    type="button"
                    onClick={() => toggleSource(src.key)}
                    className={`text-left p-3.5 rounded-xl border transition-all ${
                      active
                        ? 'bg-[#EEF4FD] border-[#12326B] ring-1 ring-[#12326B]'
                        : 'bg-white border-[#DCE3ED] hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-[#111827]">{src.title}</span>
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border ${
                          active ? 'bg-[#12326B] border-[#12326B] text-white' : 'border-slate-300 bg-white'
                        }`}
                      >
                        {active && <Check size={11} />}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-[#5B6472] mt-1">{src.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2: APPLY COURSE, BATCH & STATUS FILTERS */}
        {step === 2 && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#111827]">Step 2: Refine by Course, Batch &amp; Status</h3>
                <p className="text-[#5B6472]">
                  Select one or more courses from GyanHub&apos;s live course catalog, or keep &quot;All Courses&quot;.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedCourses([]);
                  setSelectedBatches([]);
                }}
                className={`px-3 py-1.5 rounded-lg font-semibold border ${
                  selectedCourses.length === 0
                    ? 'bg-[#0D2350] text-white border-[#0D2350]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                All Courses ({selectedCourses.length === 0 ? 'Active' : 'Reset'})
              </button>
            </div>

            {/* Searchable multi-select Course picker */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-bold text-[#0D2350]">
                  Courses ({selectedCourses.length === 0 ? 'All Courses' : `${selectedCourses.length} selected`})
                </label>
                <div className="relative w-full sm:w-64">
                  <Search size={13} className="absolute left-2.5 top-2 text-slate-400" />
                  <input
                    value={courseSearch}
                    onChange={(e) => setCourseSearch(e.target.value)}
                    placeholder="Search courses (e.g. Procurement, GIS)..."
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
              </div>
              <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pr-1">
                {filteredCatalogCourses.map((course) => {
                  const checked = selectedCourses.includes(course);
                  return (
                    <label
                      key={course}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                        checked
                          ? 'bg-blue-50 border-[#12326B] text-[#0D2350] font-semibold'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...selectedCourses, course]
                            : selectedCourses.filter((c) => c !== course);
                          setSelectedCourses(next);
                          setSelectedBatches([]);
                        }}
                      />
                      <span className="truncate">{course}</span>
                    </label>
                  );
                })}
                {filteredCatalogCourses.length === 0 && (
                  <div className="col-span-full text-slate-500 py-2">No courses match &quot;{courseSearch}&quot;.</div>
                )}
              </div>
            </div>

            {/* Dependent Batch selector + Booking / Payment Status */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl border border-slate-200 bg-white">
                <label className="block font-bold text-slate-700 mb-1.5">
                  Batches ({selectedBatches.length === 0 ? 'All Batches' : `${selectedBatches.length} selected`})
                </label>
                {availableBatches.length > 0 ? (
                  <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5">
                    {availableBatches.map((b) => {
                      const active = selectedBatches.includes(b);
                      return (
                        <button
                          key={b}
                          type="button"
                          onClick={() =>
                            setSelectedBatches(
                              active ? selectedBatches.filter((x) => x !== b) : [...selectedBatches, b]
                            )
                          }
                          className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                            active
                              ? 'bg-[#F26B1D] text-white border-[#F26B1D]'
                              : 'bg-slate-50 text-slate-700 border-slate-300'
                          }`}
                        >
                          {b}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">Applies to all batches of the selected course(s).</p>
                )}
              </div>

              <div className="p-3 rounded-xl border border-slate-200 bg-white">
                <label className="block font-bold text-slate-700 mb-1.5">Booking / Enrollment Status</label>
                <select
                  value={bookingStatusFilter}
                  onChange={(e) => setBookingStatusFilter(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                >
                  <option value="all">All Statuses</option>
                  <option value="confirmed">Confirmed / Enrolled Only</option>
                  <option value="pending">Pending Bookings Only</option>
                </select>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 bg-white">
                <label className="block font-bold text-slate-700 mb-1.5">Payment Status</label>
                <select
                  value={paymentStatusFilter}
                  onChange={(e) => setPaymentStatusFilter(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                >
                  <option value="all">All Payment Statuses</option>
                  <option value="fully_paid">Fully Paid</option>
                  <option value="outstanding">Outstanding Balance</option>
                  <option value="partially_paid">Partially Paid</option>
                  <option value="unpaid">Unpaid</option>
                </select>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="text-[#12326B] font-semibold hover:underline"
              >
                {showAdvanced ? 'Hide advanced rules' : '+ Show advanced exclusion & combination rules'}
              </button>
              {showAdvanced && (
                <div className="mt-3 p-4 rounded-xl bg-[#F7F9FC] border border-[#DCE3ED] space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">When multiple groups are selected:</label>
                    <select
                      value={matchMode}
                      onChange={(e) => setMatchMode(e.target.value as 'union' | 'intersection')}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 bg-white"
                    >
                      <option value="union">Include anyone in ANY selected group (broader)</option>
                      <option value="intersection">Only include people in ALL selected groups (stricter)</option>
                    </select>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700 mb-1.5">Exclude specific groups:</div>
                    <div className="flex flex-wrap gap-3">
                      {[
                        ['fully_paid', 'Fully Paid Students'],
                        ['confirmed_bookings', 'Already Confirmed Students'],
                        ['certificate_holders', 'Certificate Holders'],
                      ].map(([k, lbl]) => (
                        <label key={k} className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={excludeScopes.includes(k)}
                            onChange={(e) =>
                              setExcludeScopes(e.target.checked ? [...excludeScopes, k] : excludeScopes.filter((x) => x !== k))
                            }
                          />
                          {lbl}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 3: MANDATORY DETAILED RECIPIENT PREVIEW */}
        {step === 3 && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#111827]">Step 3: Review Matching Contacts</h3>
                <p className="text-[#5B6472]">Verify exact recipients before saving. Uncheck any individual to exclude them.</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                  <input
                    value={previewSearch}
                    onChange={(e) => setPreviewSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadPreview(1, previewSearch)}
                    placeholder="Search name, email, course..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => loadPreview(1, previewSearch)}
                  className="px-3 py-1.5 rounded-lg bg-[#12326B] text-white font-semibold"
                >
                  Search
                </button>
              </div>
            </div>

            {previewData && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-[#F7F9FC] border border-[#DCE3ED]">
                  <div className="text-[#5B6472]">Unique Matched</div>
                  <div className="text-lg font-extrabold text-[#111827]">{previewData.totalMatched}</div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-emerald-700">Eligible to Receive</div>
                  <div className="text-lg font-extrabold text-emerald-800">{previewData.eligibleCount}</div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-amber-800">Excluded</div>
                  <div className="text-lg font-extrabold text-amber-900">{previewData.excludedCount}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-slate-600">No Marketing Consent</div>
                  <div className="text-lg font-extrabold text-slate-800">{previewData.exclusions?.no_marketing_consent ?? 0}</div>
                </div>
              </div>
            )}

            {!previewSearched ? (
              <div className="py-10 text-center rounded-xl border border-dashed border-[#DCE3ED] bg-[#F7F9FC] space-y-1">
                <div className="font-bold text-[#12326B] text-sm">Search to see results</div>
                <p className="text-[#5B6472]">
                  Press <strong>Search</strong> or <strong>Enter</strong> to load matching contacts for your selected criteria.
                </p>
              </div>
            ) : previewLoading ? (
              <div className="py-8 text-center text-[#5B6472]">Loading actual server-side contacts...</div>
            ) : (
              <div className="border border-[#DCE3ED] rounded-xl overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-[#F7F9FC] border-b border-[#DCE3ED] text-[#5B6472]">
                    <tr>
                      <th className="px-3 py-2">Include</th>
                      <th className="px-3 py-2">Name &amp; Email</th>
                      <th className="px-3 py-2">Courses / Sources</th>
                      <th className="px-3 py-2">Marketing</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(previewData?.rows || []).map((r: any) => (
                      <tr key={r.email} className="hover:bg-slate-50">
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            checked={!excludedEmails.includes(r.email)}
                            onChange={() => toggleExcludeEmail(r.email)}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-[#111827]">{r.name}</div>
                          <div className="font-mono text-[11px] text-[#5B6472]">{r.email}</div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="text-[#111827]">{r.courses?.length ? r.courses.join(', ') : '—'}</div>
                          <div className="text-[10.5px] text-[#5B6472]">{r.sources?.join(', ')}</div>
                        </td>
                        <td className="px-3 py-2 capitalize">{r.marketingStatus}</td>
                        <td className="px-3 py-2">
                          {r.eligible ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">Eligible</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">{r.exclusionReason}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {(!previewData?.rows || previewData.rows.length === 0) && (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-[#5B6472]">No contacts match these criteria.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {previewData && previewData.totalFilteredRows > 15 && (
              <div className="flex items-center justify-between pt-1">
                <span className="text-[#5B6472]">
                  Page {previewPage} of {Math.ceil(previewData.totalFilteredRows / 15)}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={previewPage <= 1}
                    onClick={() => loadPreview(previewPage - 1)}
                    className="px-3 py-1 rounded border border-slate-300 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={previewPage * 15 >= previewData.totalFilteredRows}
                    onClick={() => loadPreview(previewPage + 1)}
                    className="px-3 py-1 rounded border border-slate-300 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 4: SAVE AUDIENCE */}
        {step === 4 && (
          <div className="space-y-4 text-xs max-w-xl">
            <h3 className="text-sm font-bold text-[#111827]">Step 4: Name &amp; Save This Audience</h3>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Audience Name *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Civil Engineering Marketing Subscribers"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Description (optional)</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short note for other registrars"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setAudienceType('dynamic')}
                className={`text-left p-3 rounded-xl border ${
                  audienceType === 'dynamic' ? 'bg-[#EEF4FD] border-[#12326B]' : 'bg-white border-slate-200'
                }`}
              >
                <div className="font-bold text-[#111827]">Dynamic Audience (Recommended)</div>
                <p className="text-[#5B6472] mt-0.5">Automatically updates with new matching students &amp; unsubscribes whenever used.</p>
              </button>
              <button
                type="button"
                onClick={() => setAudienceType('fixed')}
                className={`text-left p-3 rounded-xl border ${
                  audienceType === 'fixed' ? 'bg-[#EEF4FD] border-[#12326B]' : 'bg-white border-slate-200'
                }`}
              >
                <div className="font-bold text-[#111827]">Fixed Snapshot</div>
                <p className="text-[#5B6472] mt-0.5">Locks the exact {previewData?.eligibleCount ?? 0} people previewed today (still enforces unsubscribes).</p>
              </button>
            </div>
          </div>
        )}

        {/* Navigation Footer */}
        <div className="pt-4 border-t border-[#E8EDF4] flex items-center justify-between">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((step - 1) as 1 | 2 | 3 | 4)}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 disabled:opacity-40"
          >
            <ChevronLeft size={14} /> Back
          </button>

          {step < 4 ? (
            <button
              type="button"
              disabled={step === 1 && selectedSources.length === 0}
              onClick={() => {
                setStep((step + 1) as 1 | 2 | 3 | 4);
              }}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-[#12326B] text-white text-xs font-bold hover:bg-[#0C2350] disabled:opacity-40"
            >
              Continue <ChevronRight size={14} />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving || !name.trim()}
              onClick={async () => {
                setSaving(true);
                setError(null);
                try {
                  const res = await fetch('/gh-command/email-management/api', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      action: 'save_audience',
                      name,
                      description,
                      audienceType,
                      ...buildScopes(),
                    }),
                  });
                  const d = await res.json();
                  if (!res.ok) throw new Error(d.error || 'Failed to save audience');
                  setName('');
                  setDescription('');
                  setStep(1);
                  onSaved();
                } catch (e: unknown) {
                  setError(e instanceof Error ? e.message : 'Save failed');
                } finally {
                  setSaving(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#F26B1D] text-white text-xs font-bold hover:bg-[#d95a12] disabled:opacity-50"
            >
              <Save size={14} /> {saving ? 'Saving...' : 'Save Audience'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
