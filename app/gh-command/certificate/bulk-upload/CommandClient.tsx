"use client";

import { verificationUrl } from "@/lib/certificate";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import Papa from "papaparse";
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  Download,
  ShieldCheck,
  Eye,
  Copy,
  Edit3,
  ArrowLeft,
} from "lucide-react";
import { toast, Toaster } from "react-hot-toast";

// ---------- TYPES ----------
interface CSVRow {
  name?: string;
  email?: string;
  syllabus_id?: string;
  issue_date?: string;
}

interface ValidationRow {
  name: string;
  email: string;
  syllabus_id: string;
  issue_date: string;
  isValid: boolean;
  errors: string[];
}

interface CreatedCertificate {
  id: number;
  name: string | null;
  email: string | null;
  syllabus_id: number | null;
  syllabus_name: string | null;
  syllabus_pdf: string | null;
  issue_date: string | null;
  certificate_code: string | null;
  status: string | null;
  preview_url: string;
}

interface UploadResponse {
  success: boolean;
  count: number;
  certificates: CreatedCertificate[];
  error?: string;
}

// ---------- HELPERS ----------
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isPositiveInteger(value: string): boolean {
  return /^\d+$/.test(value.trim()) && Number(value.trim()) > 0;
}

function isValidDate(value: string): boolean {
  if (!value.trim()) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime());
}

function normalizeRow(row: CSVRow): ValidationRow {
  const normalized: ValidationRow = {
    name: (row.name ?? "").trim(),
    email: (row.email ?? "").trim(),
    syllabus_id: (row.syllabus_id ?? "").trim(),
    issue_date: (row.issue_date ?? "").trim(),
    isValid: true,
    errors: [],
  };

  if (!normalized.name) {
    normalized.errors.push("Name is required");
  }

  if (!normalized.email || !isValidEmail(normalized.email)) {
    normalized.errors.push("Valid email is required");
  }

  if (!normalized.syllabus_id) {
    normalized.errors.push("Syllabus ID is required");
  } else if (!isPositiveInteger(normalized.syllabus_id)) {
    normalized.errors.push("Syllabus ID must be a positive integer");
  }

  if (!normalized.issue_date) {
    normalized.errors.push("Issue date is required");
  } else if (!isValidDate(normalized.issue_date)) {
    normalized.errors.push("Issue date is invalid");
  }

  normalized.isValid = normalized.errors.length === 0;
  return normalized;
}

function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();

  URL.revokeObjectURL(url);
}

// ---------- COMPONENT ----------
export default function BulkUploadPage() {
  const [rows, setRows] = useState<ValidationRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [csvText, setCsvText] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [createdCertificates, setCreatedCertificates] = useState<
    CreatedCertificate[]
  >([]);

  const validRows = useMemo(() => rows.filter((row) => row.isValid), [rows]);
  const invalidRows = useMemo(() => rows.filter((row) => !row.isValid), [rows]);

  const processCsvData = (data: CSVRow[], name: string) => {
    setFileName(name);
    setCreatedCertificates([]);

    const parsedRows = data.map(normalizeRow);
    setRows(parsedRows);

    if (!parsedRows.length) {
      toast.error("No rows found in CSV");
      return;
    }

    toast.success(`${parsedRows.length} row(s) loaded for validation preview`);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    Papa.parse<CSVRow>(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim().toLowerCase(),
      complete: (results) => {
        processCsvData(results.data || [], file.name);
      },
      error: (error: Error) => {
        console.error("CSV parsing failed:", error);
        toast.error("CSV parsing failed");
      },
    });

    event.target.value = "";
  };

  const handleTextSubmit = () => {
    if (!csvText.trim()) return;

    Papa.parse<CSVRow>(csvText, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim().toLowerCase(),
      complete: (results) => {
        processCsvData(results.data || [], "Manual Text Input");
      },
      error: (error: Error) => {
        console.error("CSV parsing failed:", error);
        toast.error("CSV text parsing failed");
      },
    });
  };

  const handleCellChange = (
    index: number,
    field: "name" | "email",
    value: string
  ) => {
    setRows((prev) => {
      const newRows = [...prev];
      const currentRow = newRows[index];

      const updatedRawRow: CSVRow = {
        name: field === "name" ? value : currentRow.name,
        email: field === "email" ? value : currentRow.email,
        syllabus_id: currentRow.syllabus_id,
        issue_date: currentRow.issue_date,
      };

      newRows[index] = normalizeRow(updatedRawRow);
      return newRows;
    });
  };

  const removeRow = (index: number) => {
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const clearAll = () => {
    setRows([]);
    setFileName(null);
    setCsvText("");
    setCreatedCertificates([]);
  };

  const downloadErrors = () => {
    if (!invalidRows.length) {
      toast.error("No invalid rows to export");
      return;
    }

    downloadCsv(
      "certificate-upload-errors.csv",
      invalidRows.map((row) => ({
        name: row.name,
        email: row.email,
        syllabus_id: row.syllabus_id,
        issue_date: row.issue_date,
        errors: row.errors.join("; "),
      }))
    );
  };

  const copyPreviewLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Verification link copied");
    } catch {
      toast.error("Could not copy link");
    }
  };

  const handleSubmit = async () => {
    if (!validRows.length) {
      toast.error("No valid rows to issue");
      return;
    }

    setIsUploading(true);
    setCreatedCertificates([]);

    try {
      const payload = {
        students: validRows.map((row) => ({
          name: row.name,
          email: row.email,
          syllabus_id: Number(row.syllabus_id),
          issue_date: row.issue_date,
        })),
      };

      const response = await fetch("/api/certificate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const text = await response.text();
      let result: UploadResponse | { error?: string };

      try {
        result = JSON.parse(text);
      } catch {
        console.error("Non-JSON response:", text);
        throw new Error("Server returned invalid response");
      }

      if (!response.ok) {
        throw new Error(result.error || "Upload failed");
      }

      const typedResult = result as UploadResponse;

      setCreatedCertificates(typedResult.certificates || []);
      toast.success(
        `${typedResult.count || validRows.length} certificate(s) issued`
      );

      setRows([]);
      setFileName(null);
      setCsvText("");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Something went wrong";
      toast.error(message);
    } finally {
      setIsUploading(false);
    }
  };

  const hasDraftOrOutput = Boolean(
    rows.length || createdCertificates.length || csvText || fileName
  );

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827] px-4 py-6 sm:px-6 lg:px-10">
      <Toaster position="top-right" />

      <div className="mx-auto max-w-[1520px] space-y-6">
        {/* TOP HEADER */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#DCE3ED] pb-5">
          <div>
            <Link
              href="/gh-command/certificate"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#12326B] hover:underline mb-2"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Certificate administration</span>
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#111827] tracking-tight">
              Bulk Certificate Issuance
            </h1>
            <p className="mt-1 text-sm text-[#5B6472]">
              Upload or paste CSV rows to validate before issuing official GyanHub certificates.
            </p>
          </div>

          <div className="inline-flex items-center gap-2 rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-3 py-1.5 text-xs font-semibold text-[#166534] w-fit">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>Issuance workspace ready</span>
          </div>
        </header>

        {/* INPUT & ISSUANCE SUMMARY */}
        <div className="grid gap-6 lg:grid-cols-3 items-start">
          <div className="lg:col-span-2 space-y-5">
            {/* ACCESSIBLE CSV FILE UPLOAD */}
            <section className="rounded-xl border border-[#DCE3ED] bg-white p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#111827]">1. Load CSV file or paste rows</h2>
                <button
                  type="button"
                  onClick={clearAll}
                  disabled={isUploading || !hasDraftOrOutput}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#FECACA] bg-white text-xs font-semibold text-[#991B1B] hover:bg-[#FEF2F2] disabled:opacity-40 disabled:border-[#DCE3ED] disabled:text-[#5B6472] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                >
                  Clear draft
                </button>
              </div>

              <label
                htmlFor="bulk-csv-file"
                className="flex min-h-[144px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#94A3B8] bg-[#F7F9FC] p-5 text-center transition-colors hover:border-[#12326B] hover:bg-[#EEF4FD] focus-within:ring-2 focus-within:ring-[#12326B] focus-within:ring-offset-2"
              >
                <Upload size={26} className="text-[#12326B]" aria-hidden="true" />
                <span className="mt-2.5 text-sm font-semibold text-[#111827]">
                  Choose CSV file from device
                </span>
                <span className="mt-1 text-xs text-[#5B6472]">
                  Expected headers: <code className="font-mono text-[#12326B]">name, email, syllabus_id, issue_date</code>
                </span>

                {fileName && (
                  <span className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[#12326B] px-3 py-1 text-xs font-semibold text-white">
                    <FileText size={13} aria-hidden="true" />
                    <span>Loaded: {fileName}</span>
                  </span>
                )}

                <input
                  id="bulk-csv-file"
                  type="file"
                  className="sr-only"
                  accept=".csv,text/csv"
                  onChange={handleFileUpload}
                  disabled={isUploading}
                />
              </label>

              <div className="flex items-center gap-3 py-1">
                <div className="h-px bg-[#DCE3ED] flex-1" />
                <span className="text-xs font-semibold uppercase tracking-wider text-[#5B6472]">
                  or paste CSV text
                </span>
                <div className="h-px bg-[#DCE3ED] flex-1" />
              </div>

              {/* PERSISTENT LABEL + HEADER ORDER + MONOSPACE CONTAINED SCROLL */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <label htmlFor="bulk-csv-text" className="text-sm font-semibold text-[#111827]">
                    CSV text
                  </label>
                  <span id="bulk-csv-headers" className="text-xs font-mono text-[#5B6472] bg-[#F7F9FC] border border-[#DCE3ED] px-2 py-0.5 rounded">
                    Header order: name,email,syllabus_id,issue_date (YYYY-MM-DD)
                  </span>
                </div>
                <textarea
                  id="bulk-csv-text"
                  aria-describedby="bulk-csv-headers"
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder={`name,email,syllabus_id,issue_date\nAarav Shrestha,aarav@example.com,12,2026-04-15`}
                  wrap="off"
                  className="w-full h-40 rounded-lg border border-[#CBD5E1] bg-[#F7F9FC] p-3.5 text-sm text-[#111827] placeholder:text-[#9CA3AF] font-mono overflow-x-auto whitespace-pre focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                  disabled={isUploading}
                />
                <button
                  type="button"
                  onClick={handleTextSubmit}
                  disabled={isUploading || !csvText.trim()}
                  className="min-h-[44px] w-full rounded-lg border border-[#12326B] bg-[#EEF4FD] px-4 py-2.5 text-sm font-semibold text-[#12326B] transition-colors hover:bg-[#DBEAFE] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                >
                  Parse CSV text for validation
                </button>
              </div>
            </section>
          </div>

          {/* ISSUANCE SUMMARY CARD */}
          <aside className="rounded-xl border border-[#DCE3ED] bg-white p-5 sm:p-6 space-y-5 lg:sticky lg:top-6">
            <div>
              <h2 className="text-base font-bold text-[#111827]">2. Issuance batch summary</h2>
              <p className="text-xs text-[#5B6472] mt-0.5">
                Only valid rows are submitted to issue certificates.
              </p>
            </div>

            <dl className="space-y-2.5 text-sm border-y border-[#EEF2F7] py-4">
              <div className="flex justify-between">
                <dt className="text-[#5B6472]">Parsed rows (preview)</dt>
                <dd className="font-bold text-[#111827] gh-num">{rows.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#166534] font-medium">Valid rows ready to issue</dt>
                <dd className="font-bold text-[#166534] gh-num">{validRows.length}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#991B1B] font-medium">Invalid rows (excluded)</dt>
                <dd className="font-bold text-[#991B1B] gh-num">{invalidRows.length}</dd>
              </div>
            </dl>

            <div className="space-y-2">
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isUploading || validRows.length === 0}
                className="min-h-[48px] flex w-full items-center justify-center gap-2 rounded-lg bg-[#12326B] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350] disabled:bg-[#E2E8F0] disabled:text-[#475569] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
              >
                {isUploading ? (
                  <>
                    <Loader2 className="animate-spin" size={18} aria-hidden="true" />
                    <span>Issuing certificates…</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={18} aria-hidden="true" />
                    <span>
                      Generate for {validRows.length} valid{" "}
                      {validRows.length === 1 ? "row" : "rows"}
                    </span>
                  </>
                )}
              </button>

              {rows.length > 0 && invalidRows.length > 0 && (
                <p className="text-xs text-[#991B1B] text-center font-medium">
                  {invalidRows.length} invalid{" "}
                  {invalidRows.length === 1 ? "row is" : "rows are"} excluded and will not be issued.
                </p>
              )}
              {isUploading && (
                <p role="status" aria-live="polite" className="text-xs text-[#12326B] text-center font-medium">
                  Issuing {validRows.length} certificate record(s) — please wait until confirmation appears.
                </p>
              )}
            </div>
          </aside>
        </div>

        {/* VALIDATION PREVIEW TABLE (Distinct from Issued Records) */}
        <section
          aria-labelledby="validation-preview-heading"
          className="overflow-hidden rounded-xl border border-[#DCE3ED] bg-white"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5 border-b border-[#EEF2F7] bg-[#F7F9FC]">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="validation-preview-heading" className="text-base font-bold text-[#111827]">
                  Validation preview (not yet issued)
                </h2>
                <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF4FD] border border-[#BFDBFE] px-2 py-0.5 text-xs font-semibold text-[#12326B]">
                  <Edit3 size={12} aria-hidden="true" />
                  <span>Name & email editable inline</span>
                </span>
              </div>
              <p className="text-xs text-[#5B6472] gh-num">
                Legend: Valid ({validRows.length}) · Needs fix / excluded ({invalidRows.length})
              </p>
            </div>

            {invalidRows.length > 0 && (
              <button
                type="button"
                onClick={downloadErrors}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
              >
                <Download size={14} aria-hidden="true" />
                <span>Export {invalidRows.length} invalid {invalidRows.length === 1 ? "row" : "rows"} (CSV)</span>
              </button>
            )}
          </div>

          {rows.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#5B6472]">
              No CSV rows loaded yet. Upload a CSV file or paste rows above to preview validation status.
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-label="CSV validation preview table"
              className="gh-table-region overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#12326B]"
            >
              <table className="w-full min-w-[780px] text-sm border-collapse">
                <thead className="bg-[#F7F9FC] text-xs uppercase tracking-wider text-[#5B6472] border-b border-[#DCE3ED]">
                  <tr>
                    <th scope="col" className="sticky left-0 z-10 bg-[#F7F9FC] p-3 text-left border-r border-[#EEF2F7] w-14">
                      Row
                    </th>
                    <th scope="col" className="p-3 text-left w-24">Status</th>
                    <th scope="col" className="p-3 text-left w-1/4">Name</th>
                    <th scope="col" className="p-3 text-left w-1/4">Email</th>
                    <th scope="col" className="p-3 text-left">Syllabus ID</th>
                    <th scope="col" className="p-3 text-left">Issue date (YYYY-MM-DD)</th>
                    <th scope="col" className="p-3 text-left">Validation issues</th>
                    <th scope="col" className="p-3 text-left">Remove</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#EEF2F7]">
                  {rows.map((row, index) => {
                    const nameInvalid = row.errors.some((e) => e.toLowerCase().includes("name"));
                    const emailInvalid = row.errors.some((e) => e.toLowerCase().includes("email"));
                    const syllabusInvalid = row.errors.some((e) => e.toLowerCase().includes("syllabus"));
                    const dateInvalid = row.errors.some((e) => e.toLowerCase().includes("date"));

                    return (
                      <tr key={index} className={row.isValid ? "bg-white hover:bg-[#F7F9FC]" : "bg-[#FEF2F2]/40 hover:bg-[#FEF2F2]/70"}>
                        <th
                          scope="row"
                          className={`sticky left-0 z-10 p-3 text-left font-mono text-xs font-semibold text-[#5B6472] border-r border-[#EEF2F7] ${row.isValid ? "bg-white" : "bg-[#FEF2F2]"}`}
                        >
                          #{index + 1}
                        </th>
                        <td className="p-3">
                          {row.isValid ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#166534]">
                              <CheckCircle2 size={14} aria-hidden="true" />
                              <span>Valid</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#991B1B]">
                              <AlertCircle size={14} aria-hidden="true" />
                              <span>Invalid</span>
                            </span>
                          )}
                        </td>
                        <td className="p-3">
                          <input
                            type="text"
                            aria-label={`Row ${index + 1} learner name`}
                            aria-invalid={nameInvalid}
                            value={row.name}
                            onChange={(e) => handleCellChange(index, "name", e.target.value)}
                            placeholder="Missing name"
                            className={`w-full min-h-[40px] rounded-md border px-2.5 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] ${
                              nameInvalid
                                ? "border-[#B91C1C] bg-white text-[#991B1B]"
                                : "border-[#DCE3ED] bg-white text-[#111827]"
                            }`}
                          />
                          {nameInvalid && (
                            <span className="mt-1 block text-xs font-semibold text-[#991B1B]">
                              ! Name missing
                            </span>
                          )}
                        </td>
                        <td className="p-3">
                          <input
                            type="email"
                            aria-label={`Row ${index + 1} learner email`}
                            aria-invalid={emailInvalid}
                            value={row.email}
                            onChange={(e) => handleCellChange(index, "email", e.target.value)}
                            placeholder="Missing email"
                            className={`w-full min-h-[40px] rounded-md border px-2.5 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] ${
                              emailInvalid
                                ? "border-[#B91C1C] bg-white text-[#991B1B]"
                                : "border-[#DCE3ED] bg-white text-[#111827]"
                            }`}
                          />
                          {emailInvalid && (
                            <span className="mt-1 block text-xs font-semibold text-[#991B1B]">
                              ! Invalid email
                            </span>
                          )}
                        </td>
                        <td className="p-3 font-mono text-xs">
                          <span className={syllabusInvalid ? "font-bold text-[#991B1B]" : "text-[#111827]"}>
                            {syllabusInvalid ? "! " : ""}
                            {row.syllabus_id || "Missing"}
                          </span>
                        </td>
                        <td className="p-3 font-mono text-xs">
                          <span className={dateInvalid ? "font-bold text-[#991B1B]" : "text-[#111827]"}>
                            {dateInvalid ? "! " : ""}
                            {row.issue_date || "Missing"}
                          </span>
                        </td>
                        <td className="p-3 text-xs text-[#991B1B] font-medium">
                          {row.errors.length ? row.errors.join("; ") : "No issues"}
                        </td>
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => removeRow(index)}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-transparent text-[#5B6472] hover:text-[#991B1B] hover:border-[#FECACA] hover:bg-[#FEF2F2] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B]"
                            aria-label={`Remove row ${index + 1}${row.name ? ` (${row.name})` : ""}`}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* ISSUED CERTIFICATES OUTPUT (Clearly separated from draft preview) */}
        {createdCertificates.length > 0 && (
          <section
            aria-labelledby="issued-certificates-heading"
            className="overflow-hidden rounded-xl border border-[#86EFAC] bg-white"
          >
            <div className="p-4 sm:p-5 bg-[#DCFCE7] border-b border-[#86EFAC]">
              <h2 id="issued-certificates-heading" className="text-base font-bold text-[#14532D]">
                Issued certificates ({createdCertificates.length})
              </h2>
              <p className="mt-1 text-sm text-[#166534]">
                Official records have been saved to the GyanHub registry and verification links are active below.
              </p>
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-label="Issued certificate records"
              className="gh-table-region overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#12326B]"
            >
              <table className="w-full min-w-[740px] text-sm border-collapse">
                <thead className="bg-[#F7F9FC] text-xs uppercase tracking-wider text-[#5B6472] border-b border-[#DCE3ED]">
                  <tr>
                    <th scope="col" className="p-3 text-left">Code</th>
                    <th scope="col" className="p-3 text-left">Learner</th>
                    <th scope="col" className="p-3 text-left">Email</th>
                    <th scope="col" className="p-3 text-left">Syllabus</th>
                    <th scope="col" className="p-3 text-left">Issue date</th>
                    <th scope="col" className="p-3 text-left">Status</th>
                    <th scope="col" className="p-3 text-left">Credential actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#EEF2F7]">
                  {createdCertificates.map((certificate) => (
                    <tr key={certificate.id} className="hover:bg-[#F7F9FC]">
                      <td className="p-3 font-mono text-xs font-semibold text-[#12326B] select-all">
                        {certificate.certificate_code || "-"}
                      </td>
                      <td className="p-3 font-medium text-[#111827]">{certificate.name || "-"}</td>
                      <td className="p-3 text-[#374151]">{certificate.email || "-"}</td>
                      <td className="p-3 text-[#374151]">
                        {certificate.syllabus_name || certificate.syllabus_id || "-"}
                      </td>
                      <td className="p-3 font-mono text-xs text-[#374151]">{certificate.issue_date || "-"}</td>
                      <td className="p-3">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-[#DCFCE7] text-[#166534] border border-[#BBF7D0]">
                          {certificate.status || "Issued"}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <a
                            href={certificate.preview_url}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Preview credential ${certificate.certificate_code || certificate.id}`}
                            className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#DCE3ED] bg-white text-xs font-semibold text-[#12326B] hover:bg-[#EEF4FD] transition-colors"
                          >
                            <Eye size={14} aria-hidden="true" />
                            <span>Preview</span>
                          </a>

                          <button
                            type="button"
                            onClick={() =>
                              copyPreviewLink(verificationUrl(certificate.certificate_code || ""))
                            }
                            aria-label={`Copy verification link for ${certificate.certificate_code || certificate.id}`}
                            className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#DCE3ED] bg-white text-xs font-semibold text-[#374151] hover:bg-[#F7F9FC] transition-colors"
                          >
                            <Copy size={14} aria-hidden="true" />
                            <span>Copy link</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
