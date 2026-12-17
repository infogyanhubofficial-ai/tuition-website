"use client";

import React, { useState, useMemo } from "react";
import Papa from "papaparse";
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  Download,
  ShieldCheck,
} from "lucide-react";
import { toast } from "react-hot-toast";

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

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
function isPositiveInteger(value: string): boolean {
  return /^\d+$/.test(value.trim()) && Number(value.trim()) > 0;
}
function isValidDate(value: string): boolean {
  if (!value.trim()) return false;
  return !Number.isNaN(new Date(value).getTime());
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

  if (!normalized.name) normalized.errors.push("Missing name");
  if (!normalized.email || !isValidEmail(normalized.email)) {
    normalized.errors.push("Invalid email");
  }
  if (!normalized.syllabus_id) normalized.errors.push("Missing syllabus_id");
  else if (!isPositiveInteger(normalized.syllabus_id)) {
    normalized.errors.push("syllabus_id must be a positive number");
  }
  if (!normalized.issue_date) normalized.errors.push("Missing issue_date");
  else if (!isValidDate(normalized.issue_date)) {
    normalized.errors.push("Invalid date (use YYYY-MM-DD)");
  }

  normalized.isValid = normalized.errors.length === 0;
  return normalized;
}

export default function BulkUploadView() {
  const [rows, setRows] = useState<ValidationRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [csvText, setCsvText] = useState("");
  const [isUploading, setIsUploading] = useState(false);

  const validRows = useMemo(() => rows.filter((r) => r.isValid), [rows]);
  const invalidRows = useMemo(() => rows.filter((r) => !r.isValid), [rows]);

  const processCsvData = (data: CSVRow[], name: string) => {
    setFileName(name);
    const parsedRows = data.map(normalizeRow);
    setRows(parsedRows);
    if (!parsedRows.length) toast.error("No rows found in CSV.");
    else toast.success(`Loaded ${parsedRows.length} rows for validation.`);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    Papa.parse<CSVRow>(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim().toLowerCase(),
      complete: (results) => processCsvData(results.data || [], file.name),
      error: (error: Error) => {
        toast.error("Could not parse CSV file.");
        console.error(error);
      },
    });
    event.target.value = "";
  };

  const handleTextSubmit = () => {
    if (!csvText.trim()) return;
    Papa.parse<CSVRow>(csvText, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim().toLowerCase(),
      complete: (results) => processCsvData(results.data || [], "Pasted CSV"),
      error: (error: Error) => {
        toast.error("Could not parse pasted CSV text.");
        console.error(error);
      },
    });
  };

  const handleCellChange = (index: number, field: keyof CSVRow, value: string) => {
    setRows((prev) => {
      const newRows = [...prev];
      const currentRow = newRows[index];
      const updatedRawRow: CSVRow = {
        name: field === "name" ? value : currentRow.name,
        email: field === "email" ? value : currentRow.email,
        syllabus_id: field === "syllabus_id" ? value : currentRow.syllabus_id,
        issue_date: field === "issue_date" ? value : currentRow.issue_date,
      };
      newRows[index] = normalizeRow(updatedRawRow);
      return newRows;
    });
  };

  const downloadErrors = () => {
    if (!invalidRows.length) return;
    const csv = Papa.unparse(
      invalidRows.map((r) => ({ ...r, Errors: r.errors.join(" | ") }))
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "validation_failures.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = async () => {
    if (!validRows.length) {
      toast.error("No valid entries ready for issuance.");
      return;
    }
    setIsUploading(true);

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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const text = await response.text();
      const result = JSON.parse(text);

      if (!response.ok) throw new Error(result.error || "Server rejected bulk request.");

      toast.success(`Issued ${result.count || validRows.length} certificates.`);
      setRows([]);
      setFileName(null);
      setCsvText("");
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Network error during issuance.";
      toast.error(msg);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Ingestion Panel */}
      <div className="space-y-5 lg:col-span-2">
        <label className="flex min-h-[168px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#DCE3ED] bg-white p-6 text-center transition-colors hover:border-[#2563C9] hover:bg-[#EEF4FD]/40 focus-within:border-[#12326B] focus-within:ring-2 focus-within:ring-[#2563C9]">
          <UploadCloud size={32} className="mb-2.5 text-[#12326B]" aria-hidden="true" />
          <p className="text-sm font-bold text-[#111827]">Choose CSV file to validate</p>
          <p className="mt-1 text-xs text-[#5B6472]">
            Expected columns:{" "}
            <code className="font-mono text-[#12326B]">name, email, syllabus_id, issue_date</code>{" "}
            (YYYY-MM-DD)
          </p>
          {fileName && (
            <div className="mt-3 inline-flex items-center gap-2 rounded-md border border-[#DCE3ED] bg-[#EEF4FD] px-3 py-1.5 text-xs font-semibold text-[#12326B]">
              <FileText size={14} aria-hidden="true" /> {fileName}
            </div>
          )}
          <input
            type="file"
            className="sr-only"
            accept=".csv"
            onChange={handleFileUpload}
            disabled={isUploading}
          />
        </label>

        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-[#DCE3ED]" />
          <span className="text-xs font-semibold uppercase tracking-wider text-[#5B6472]">
            Or paste CSV text
          </span>
          <div className="h-px flex-1 bg-[#DCE3ED]" />
        </div>

        <div className="rounded-xl border border-[#DCE3ED] bg-white p-5">
          <label
            htmlFor="bulk-csv-text"
            className="mb-1.5 block text-sm font-semibold text-[#111827]"
          >
            CSV text
          </label>
          <p className="mb-2 text-xs text-[#5B6472]">
            Include header row:{" "}
            <code className="font-mono text-[#12326B]">name,email,syllabus_id,issue_date</code>
          </p>
          <textarea
            id="bulk-csv-text"
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="name,email,syllabus_id,issue_date"
            className="h-36 w-full resize-y rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-3.5 font-mono text-sm text-[#111827] focus:border-[#2563C9]"
            disabled={isUploading}
          />
          <button
            type="button"
            onClick={handleTextSubmit}
            disabled={isUploading || !csvText.trim()}
            className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#12326B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350] disabled:opacity-50"
          >
            Validate pasted CSV
          </button>
        </div>
      </div>

      {/* Summary Panel */}
      <div className="h-fit rounded-xl border border-[#DCE3ED] bg-white p-6">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-bold text-[#111827]">Validation preview</h3>
          {rows.length > 0 && (
            <ShieldCheck size={18} className="text-[#166534]" aria-hidden="true" />
          )}
        </div>

        <div className="mb-5 space-y-2.5 border-b border-[#DCE3ED] pb-5 text-sm">
          <div className="flex items-center justify-between rounded-lg bg-[#F7F9FC] px-3.5 py-2.5">
            <span className="font-medium text-[#5B6472]">Loaded rows</span>
            <strong className="gh-num text-base font-bold text-[#111827]">{rows.length}</strong>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-[#DCFCE7] px-3.5 py-2.5">
            <span className="font-medium text-[#166534]">Valid</span>
            <strong className="gh-num text-base font-bold text-[#166534]">{validRows.length}</strong>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-[#FEE2E2] px-3.5 py-2.5">
            <span className="font-medium text-[#991B1B]">Invalid (excluded)</span>
            <strong className="gh-num text-base font-bold text-[#991B1B]">{invalidRows.length}</strong>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSubmit}
          disabled={isUploading || validRows.length === 0}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#12326B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350] disabled:opacity-50"
        >
          {isUploading ? (
            <Loader2 className="animate-spin" size={16} aria-hidden="true" />
          ) : (
            <CheckCircle2 size={16} aria-hidden="true" />
          )}
          {isUploading
            ? "Issuing certificates…"
            : `Generate for ${validRows.length} valid row${validRows.length === 1 ? "" : "s"}`}
        </button>

        {invalidRows.length > 0 && (
          <p className="mt-2 text-xs text-[#991B1B]">
            {invalidRows.length} invalid row{invalidRows.length === 1 ? "" : "s"} will be excluded unless corrected below.
          </p>
        )}

        <button
          type="button"
          onClick={() => {
            setRows([]);
            setFileName(null);
            setCsvText("");
          }}
          disabled={isUploading || (!rows.length && !csvText && !fileName)}
          className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-[#DCE3ED] bg-white px-4 py-2 text-sm font-semibold text-[#5B6472] transition-colors hover:bg-[#F7F9FC] hover:text-[#111827] disabled:opacity-50"
        >
          Clear draft data
        </button>
      </div>

      {/* Live Validation Table */}
      {rows.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-[#DCE3ED] bg-white lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE3ED] bg-[#F7F9FC] px-5 py-3.5">
            <h3 className="text-sm font-bold text-[#111827]">
              Validation table ({rows.length} rows)
            </h3>
            {invalidRows.length > 0 && (
              <button
                type="button"
                onClick={downloadErrors}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-3.5 py-1.5 text-xs font-semibold text-[#991B1B] transition-colors hover:bg-[#FECACA]"
              >
                <Download size={14} aria-hidden="true" /> Export {invalidRows.length} invalid row
                {invalidRows.length === 1 ? "" : "s"}
              </button>
            )}
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Bulk certificate validation table"
            className="gh-table-region max-h-[500px] overflow-y-auto"
          >
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-[#DCE3ED] bg-white text-xs font-semibold uppercase tracking-wider text-[#5B6472]">
                <tr>
                  <th className="sticky left-0 z-20 bg-white px-3 py-3 text-center">#</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="min-w-[180px] px-3 py-3">Name</th>
                  <th className="min-w-[200px] px-3 py-3">Email</th>
                  <th className="px-3 py-3">Syllabus ID</th>
                  <th className="px-3 py-3">Issue date (YYYY-MM-DD)</th>
                  <th className="min-w-[180px] px-3 py-3">Errors</th>
                  <th className="px-3 py-3 text-center">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF4FD]">
                {rows.map((row, index) => (
                  <tr key={index} className={row.isValid ? "" : "bg-[#FEF2F2]/60"}>
                    <td className="gh-num sticky left-0 bg-white px-3 py-2.5 text-center text-xs font-semibold text-[#5B6472]">
                      {index + 1}
                    </td>
                    <td className="px-3 py-2.5">
                      {row.isValid ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#166534]">
                          <CheckCircle2 size={14} aria-hidden="true" /> Valid
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#991B1B]">
                          <AlertCircle size={14} aria-hidden="true" /> Fix
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        aria-label={`Row ${index + 1} name`}
                        value={row.name}
                        onChange={(e) => handleCellChange(index, "name", e.target.value)}
                        className={`w-full rounded border px-2 py-1.5 text-sm ${
                          row.errors.some((e) => e.includes("name"))
                            ? "border-[#DC2626] bg-white text-[#991B1B]"
                            : "border-[#DCE3ED] bg-white text-[#111827]"
                        }`}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="email"
                        aria-label={`Row ${index + 1} email`}
                        value={row.email}
                        onChange={(e) => handleCellChange(index, "email", e.target.value)}
                        className={`w-full rounded border px-2 py-1.5 text-sm ${
                          row.errors.some((e) => e.includes("email"))
                            ? "border-[#DC2626] bg-white text-[#991B1B]"
                            : "border-[#DCE3ED] bg-white text-[#111827]"
                        }`}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        aria-label={`Row ${index + 1} syllabus ID`}
                        value={row.syllabus_id}
                        onChange={(e) => handleCellChange(index, "syllabus_id", e.target.value)}
                        className={`w-24 rounded border px-2 py-1.5 font-mono text-sm ${
                          row.errors.some((e) => e.includes("syllabus_id"))
                            ? "border-[#DC2626] bg-white text-[#991B1B]"
                            : "border-[#DCE3ED] bg-white text-[#111827]"
                        }`}
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        aria-label={`Row ${index + 1} issue date`}
                        value={row.issue_date}
                        onChange={(e) => handleCellChange(index, "issue_date", e.target.value)}
                        className={`w-32 rounded border px-2 py-1.5 font-mono text-sm ${
                          row.errors.some((e) => e.includes("date"))
                            ? "border-[#DC2626] bg-white text-[#991B1B]"
                            : "border-[#DCE3ED] bg-white text-[#111827]"
                        }`}
                      />
                    </td>
                    <td className="px-3 py-2.5 text-xs font-medium text-[#991B1B]">
                      {row.errors.length ? row.errors.join("; ") : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <button
                        type="button"
                        aria-label={`Remove row ${index + 1}`}
                        onClick={() => setRows((prev) => prev.filter((_, i) => i !== index))}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-transparent text-[#5B6472] transition-colors hover:border-[#FECACA] hover:bg-[#FEE2E2] hover:text-[#991B1B]"
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
