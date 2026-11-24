"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Award,
  Ban,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit2,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Star,
  Trash2,
  Upload,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { createClient } from "@/lib/supabase/client";

/* ============================================================================
   INTERFACES & TYPES
============================================================================ */

type CertificateStatus = "active" | "revoked" | "suspended";
type SortField = "created_at" | "name" | "syllabus_name" | "issue_date" | "status";

interface Certificate {
  id: string;
  name: string;
  email: string;
  syllabus_name: string;
  syllabus_id: number | null;
  syllabus_pdf?: string | null;
  issue_date: string;
  certificate_image: string | null;
  certificate_code: string;
  status?: CertificateStatus | string | null;
  deleted?: boolean;
  created_at: string;
  updated_at?: string | null;
  user_id?: string;
}

interface SyllabusOption {
  id: number;
  name: string;
}

interface AuditEntry {
  id: string;
  action: string;
  target: string;
  actor: string;
  at: string;
}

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
  id: number | string;
  name: string | null;
  email: string | null;
  syllabus_id: number | null;
  syllabus_name: string | null;
  syllabus_pdf?: string | null;
  issue_date: string | null;
  certificate_code: string | null;
  status: string | null;
  preview_url?: string;
}

interface UploadResponse {
  success: boolean;
  count: number;
  certificates: CreatedCertificate[];
  error?: string;
}

const AUDIT_STORAGE_KEY = "gh_certificate_audit_log";
const BATCH_CHUNK_SIZE = 250;

/* ============================================================================
   GYANHUB LOGO MARK & HELPERS
============================================================================ */

function GyanHubFrameBrand() {
  return (
    <div className="inline-flex items-center gap-1.5 sm:gap-2 bg-white px-2 sm:px-2.5 py-1 rounded-lg border border-[#DCE5F7] shadow-2xs">
      <div className="h-5 w-5 sm:h-6 sm:w-6 rounded-md bg-gradient-to-br from-[#1B3B8B] via-[#2552B8] to-[#F37021] flex items-center justify-center text-white shrink-0">
        <GraduationCap size={13} />
      </div>
      <div className="leading-none flex items-baseline gap-0.5">
        <span className="font-sans font-extrabold text-xs sm:text-sm tracking-tight text-[#1B3B8B]">
          Gyan
        </span>
        <span className="font-sans font-extrabold text-xs sm:text-sm tracking-tight text-[#F37021]">
          Hub
        </span>
      </div>
    </div>
  );
}

function buildVerifyUrl(cert: Pick<Certificate, "name" | "email">): string {
  const params = new URLSearchParams({
    name: (cert.name || "").trim(),
    email: (cert.email || "").trim(),
  });
  return `https://www.gyanhub.com.np/certificate?${params.toString()}`;
}

function isUnknownEmail(email?: string | null): boolean {
  return (email || "").trim().toLowerCase() === "unknown@gmail.com";
}

function isIncompleteCertificate(cert: Certificate): boolean {
  return !cert.certificate_image || isUnknownEmail(cert.email);
}

function duplicateGroupKey(cert: Certificate): string {
  const n = (cert.name || "").trim().toLowerCase();
  const e = (cert.email || "").trim().toLowerCase();
  const s = cert.syllabus_id != null ? String(cert.syllabus_id) : "";
  return `${n}||${e}||${s}`;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isPositiveInteger(value: string): boolean {
  return /^\d+$/.test(value.trim()) && Number(value.trim()) > 0;
}

function isValidDate(value: string): boolean {
  if (!value.trim()) return false;
  const d = new Date(value);
  return !Number.isNaN(d.getTime());
}

function formatDateDirect(iso?: string | null): string {
  if (!iso) return "—";
  const clean = iso.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[0]}-${parts[1]}-${parts[2]}`;
  }
  return clean;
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

  if (!normalized.name) normalized.errors.push("Name is required");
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
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function readAuditLog(): AuditEntry[] {
  try {
    return JSON.parse(localStorage.getItem(AUDIT_STORAGE_KEY) || "[]");
  } catch {
    return [];
  }
}

function appendAuditEntry(action: string, target: string, actor = "Nischal") {
  try {
    const prev = readAuditLog();
    const entry: AuditEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      action,
      target,
      actor,
      at: new Date().toLocaleString(),
    };
    localStorage.setItem(
      AUDIT_STORAGE_KEY,
      JSON.stringify([entry, ...prev].slice(0, 100))
    );
  } catch {
    // ignore storage errors
  }
}

/* ============================================================================
   CUSTOM HOOKS (Supabase & Real-Time Data)
============================================================================ */

function useSupabase() {
  return useMemo(() => createClient(), []);
}

function useCertificates(supabase: any, enabled: boolean) {
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [syllabi, setSyllabi] = useState<SyllabusOption[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchCertificates = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const allCerts: Certificate[] = [];
      const PAGE = 1000;
      let from = 0;

      while (true) {
        const { data: chunk, error: chunkErr } = await supabase
          .from("certificates")
          .select("*")
          .order("created_at", { ascending: false })
          .range(from, from + PAGE - 1);

        if (chunkErr) {
          console.error("Certificates Fetch Error:", chunkErr);
          setErrorMsg(chunkErr.message || "Failed to load certificates.");
          break;
        }

        const list = (chunk || []) as Certificate[];
        allCerts.push(...list);
        if (list.length < PAGE) break;
        from += PAGE;
      }

      if (!errorMsg) {
        setCertificates(allCerts);
      }

      const { data: sylData, error: sylErr } = await supabase
        .from("syllabi_v2")
        .select("id, name")
        .order("name", { ascending: true });

      if (!sylErr && sylData) {
        setSyllabi(sylData);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Unexpected error while loading certificates.");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    if (!enabled) return;
    fetchCertificates();
    const channel = supabase
      .channel("gh-command_certificates_realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "certificates" },
        fetchCertificates
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [enabled, fetchCertificates, supabase]);

  return { certificates, syllabi, loading, errorMsg, refresh: fetchCertificates };
}

/* ============================================================================
   SHARED PRIMITIVES
============================================================================ */

function SidebarBtn({
  icon,
  label,
  active,
  onClick,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
  color?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-4 px-5 py-3.5 rounded-lg text-sm font-bold transition-all relative ${
        active
          ? "bg-white/[0.06] text-white"
          : `hover:bg-white/[0.04] ${color || "text-[#9C9788]"}`
      }`}
    >
      {active && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-[#B8862E] rounded-r" />
      )}
      {icon} <span>{label}</span>
    </button>
  );
}

function SectionHeader({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex justify-between items-start sm:items-end flex-wrap gap-2.5 pb-3.5 sm:pb-5 border-b border-[#DCE5F7]">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <GyanHubFrameBrand />
          <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.18em] text-[#F37021] bg-[#FFF4EB] border border-[#FFD8BA] px-2 py-0.5 rounded-full">
            {eyebrow}
          </span>
        </div>
        <h2 className="text-lg sm:text-2xl md:text-3xl font-sans font-extrabold text-[#1B3B8B] tracking-tight pt-0.5">
          {title}
        </h2>
        {subtitle && (
          <p className="text-[#5A6A85] font-medium text-xs sm:text-sm">{subtitle}</p>
        )}
      </div>
      {action}
    </div>
  );
}

function CertStatusBadge({ status }: { status?: string | null }) {
  const normalized = (status || "active").toLowerCase();
  if (normalized === "revoked") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-[#F3DAD6] text-[#B23B3B] border border-[#EAC2BC]">
        <Ban size={10} /> Revoked
      </span>
    );
  }
  if (normalized === "suspended") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-[#FFF4EB] text-[#F37021] border border-[#FFD8BA]">
        <AlertCircle size={10} /> Suspended
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-[#DCEEE6] text-[#1E8F6F] border border-[#B7DFCE]">
      <CheckCircle2 size={10} /> Active
    </span>
  );
}

/* ============================================================================
   ISSUE CERTIFICATE MODAL (CHUNKED FOR ANY AMOUNT OF DATA)
============================================================================ */

function IssueCertificateModal({
  open,
  onClose,
  onIssued,
}: {
  open: boolean;
  onClose: () => void;
  onIssued: () => void;
}) {
  const [rows, setRows] = useState<ValidationRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [csvText, setCsvText] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [createdCertificates, setCreatedCertificates] = useState<CreatedCertificate[]>([]);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(
    null
  );

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
  }, [open]);

  const validRows = useMemo(() => rows.filter((r) => r.isValid), [rows]);
  const invalidRows = useMemo(() => rows.filter((r) => !r.isValid), [rows]);

  const processCsvData = (data: CSVRow[], name: string) => {
    setFileName(name);
    setCreatedCertificates([]);
    setBatchProgress(null);
    const parsedRows = data.map(normalizeRow);
    setRows(parsedRows);
    if (!parsedRows.length) {
      setFeedback({ tone: "err", text: "No rows found in CSV." });
      return;
    }
    setFeedback({ tone: "ok", text: `${parsedRows.length} row(s) loaded.` });
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    Papa.parse<CSVRow>(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim().toLowerCase(),
      complete: (results) => processCsvData(results.data || [], file.name),
      error: (err: Error) => {
        console.error("CSV parsing failed:", err);
        setFeedback({ tone: "err", text: "CSV parsing failed." });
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
      complete: (results) => processCsvData(results.data || [], "Manual Text Input"),
      error: (err: Error) => {
        console.error("CSV text parsing failed:", err);
        setFeedback({ tone: "err", text: "CSV text parsing failed." });
      },
    });
  };

  const handleCellChange = (
    index: number,
    field: "name" | "email",
    value: string
  ) => {
    setRows((prev) => {
      const next = [...prev];
      const cur = next[index];
      next[index] = normalizeRow({
        name: field === "name" ? value : cur.name,
        email: field === "email" ? value : cur.email,
        syllabus_id: cur.syllabus_id,
        issue_date: cur.issue_date,
      });
      return next;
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
    setBatchProgress(null);
    setFeedback(null);
  };

  const downloadErrors = () => {
    if (!invalidRows.length) {
      setFeedback({ tone: "err", text: "No invalid rows to export." });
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
      setFeedback({ tone: "ok", text: "Preview link copied to clipboard." });
    } catch {
      setFeedback({ tone: "err", text: "Could not copy link." });
    }
  };

  const handleSubmit = async () => {
    if (!validRows.length) {
      setFeedback({ tone: "err", text: "No valid rows to upload." });
      return;
    }
    setIsUploading(true);
    setCreatedCertificates([]);
    setFeedback(null);

    const formattedStudents = validRows.map((row) => ({
      name: row.name,
      email: row.email,
      syllabus_id: Number(row.syllabus_id),
      issue_date: row.issue_date,
    }));

    const totalBatches = Math.ceil(formattedStudents.length / BATCH_CHUNK_SIZE);
    setBatchProgress({ done: 0, total: totalBatches });

    const allCreated: CreatedCertificate[] = [];
    let totalCount = 0;

    try {
      for (let b = 0; b < totalBatches; b++) {
        const chunk = formattedStudents.slice(
          b * BATCH_CHUNK_SIZE,
          (b + 1) * BATCH_CHUNK_SIZE
        );

        const response = await fetch("/api/certificate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ students: chunk }),
        });

        const text = await response.text();
        let result: UploadResponse | { error?: string };
        try {
          result = JSON.parse(text);
        } catch {
          throw new Error(
            `Batch ${b + 1}/${totalBatches} returned an invalid response.`
          );
        }

        if (!response.ok) {
          throw new Error(
            result.error || `Batch ${b + 1}/${totalBatches} upload failed.`
          );
        }

        const typed = result as UploadResponse;
        allCreated.push(...(typed.certificates || []));
        totalCount += typed.count ?? chunk.length;
        setBatchProgress({ done: b + 1, total: totalBatches });
      }

      setCreatedCertificates(allCreated);
      appendAuditEntry(
        "Issued bulk certificates",
        `${totalCount} certificate(s) across ${totalBatches} batch(es)`
      );
      setFeedback({
        tone: "ok",
        text: `${totalCount} certificate(s) created across ${totalBatches} batch(es).`,
      });
      setRows([]);
      setFileName(null);
      setCsvText("");
      onIssued();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Something went wrong.";
      setFeedback({
        tone: "err",
        text:
          allCreated.length > 0
            ? `${allCreated.length} created before error: ${message}`
            : message,
      });
      if (allCreated.length > 0) {
        setCreatedCertificates(allCreated);
        onIssued();
      }
    } finally {
      setIsUploading(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-[#1B3B8B]/45 p-2 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden border border-[#DCE5F7]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 bg-gradient-to-r from-[#1B3B8B] to-[#2552B8] text-white border-b-4 border-b-[#F37021] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <GyanHubFrameBrand />
            <div className="min-w-0">
              <h3 className="text-base sm:text-xl font-sans font-extrabold truncate">
                Issue Certificates
              </h3>
              <p className="text-[11px] text-blue-100 truncate">
                CSV columns: name, email, syllabus_id, issue_date · Auto-batched for large files
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1 text-xs font-bold text-[#DCEEE6] bg-white/10 px-2.5 py-1 rounded-lg">
              <ShieldCheck size={14} className="text-[#F37021]" /> Ready
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close issue certificate modal"
              className="p-1.5 rounded-full hover:bg-white/15 text-white"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-4 sm:p-6 space-y-6 flex-1 bg-[#F4F7FC]">
          {batchProgress && (
            <div className="rounded-xl bg-[#EEF3FC] border border-[#C8D7F5] px-4 py-2.5 text-xs font-bold text-[#1B3B8B]">
              Processing batch {batchProgress.done} of {batchProgress.total} (
              {BATCH_CHUNK_SIZE} rows/batch)...
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-xl px-4 py-2.5 text-xs font-bold border ${
                feedback.tone === "ok"
                  ? "bg-[#DCEEE6] text-[#1E8F6F] border-[#B7DFCE]"
                  : "bg-[#F3DAD6] text-[#B23B3B] border-[#EAC2BC]"
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-4">
              <label className="flex h-40 sm:h-44 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#B9CCF0] bg-white transition hover:bg-[#F5F8FF] hover:border-[#F37021] px-4 text-center">
                <Upload size={28} className="text-[#1B3B8B]" />
                <p className="mt-2.5 text-xs sm:text-sm font-bold text-[#1B3B8B]">
                  Click to upload CSV (any size)
                </p>
                <p className="text-[11px] text-[#5A6A85] mt-0.5">
                  Required: name, email, syllabus_id, issue_date
                </p>
                {fileName && (
                  <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#F37021] px-3 py-1 text-xs font-bold text-white">
                    <FileText size={12} /> {fileName}
                  </div>
                )}
                <input
                  type="file"
                  className="hidden"
                  accept=".csv"
                  onChange={handleFileUpload}
                  disabled={isUploading}
                />
              </label>

              <div className="flex items-center gap-3">
                <div className="h-px bg-[#DCE5F7] flex-1" />
                <span className="text-[11px] text-[#5A6A85] font-bold uppercase">
                  Or Paste CSV Text
                </span>
                <div className="h-px bg-[#DCE5F7] flex-1" />
              </div>

              <div className="rounded-2xl border border-[#DCE5F7] bg-white p-3.5 sm:p-4 shadow-2xs">
                <textarea
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder={`name,email,syllabus_id,issue_date\nNischal Poudel,npoudel967@gmail.com,101,2026-11-24`}
                  className="w-full h-32 rounded-xl border border-[#DCE5F7] bg-[#FAFBFD] p-3 text-xs outline-none focus:border-[#1B3B8B] resize-none font-mono text-[#1E293B]"
                  disabled={isUploading}
                />
                <button
                  type="button"
                  onClick={handleTextSubmit}
                  disabled={isUploading || !csvText.trim()}
                  className="mt-2.5 w-full rounded-xl bg-[#EEF3FC] px-4 py-2 text-xs font-bold text-[#1B3B8B] transition hover:bg-[#DCE5F7] disabled:opacity-50"
                >
                  Parse CSV Text
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#DCE5F7] border-t-4 border-t-[#F37021] bg-white p-4 sm:p-5 shadow-2xs h-fit">
              <h4 className="mb-3.5 font-sans font-extrabold text-sm text-[#1B3B8B]">
                Issuance Summary
              </h4>
              <div className="space-y-2.5 text-xs sm:text-sm">
                <div className="flex justify-between">
                  <span className="text-[#5A6A85] font-semibold">Total</span>
                  <b className="font-mono text-[#1B3B8B]">{rows.length}</b>
                </div>
                <div className="flex justify-between text-[#1E8F6F]">
                  <span className="font-semibold">Valid</span>
                  <b className="font-mono">{validRows.length}</b>
                </div>
                <div className="flex justify-between text-[#B23B3B]">
                  <span className="font-semibold">Errors</span>
                  <b className="font-mono">{invalidRows.length}</b>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSubmit}
                disabled={isUploading || validRows.length === 0}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#F37021] hover:bg-[#D95E14] py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-white disabled:opacity-50 transition shadow-2xs"
              >
                {isUploading ? (
                  <Loader2 className="animate-spin" size={16} />
                ) : (
                  <CheckCircle2 size={16} />
                )}
                {isUploading
                  ? batchProgress
                    ? `Batch ${batchProgress.done}/${batchProgress.total}...`
                    : "Generating..."
                  : `Generate (${validRows.length})`}
              </button>

              <button
                type="button"
                onClick={clearAll}
                disabled={
                  isUploading ||
                  (!rows.length &&
                    !createdCertificates.length &&
                    !csvText &&
                    !fileName)
                }
                className="mt-2.5 w-full rounded-xl border border-[#DCE5F7] bg-white py-2.5 text-xs sm:text-sm font-bold text-[#5A6A85] transition hover:bg-[#F8FAFF] disabled:opacity-50"
              >
                Clear All
              </button>
            </div>
          </div>

          {rows.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-[#DCE5F7] bg-white shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 sm:p-4 bg-[#F8FAFF] border-b border-[#DCE5F7]">
                <div className="flex items-center gap-2">
                  <h4 className="font-sans font-bold text-xs sm:text-sm text-[#1B3B8B]">
                    CSV Preview ({rows.length} rows)
                  </h4>
                  <span className="text-[11px] bg-[#EEF3FC] text-[#1B3B8B] px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1">
                    <Edit3 size={11} /> Editable Cells
                  </span>
                </div>
                {invalidRows.length > 0 && (
                  <button
                    type="button"
                    onClick={downloadErrors}
                    className="flex items-center gap-1.5 text-xs font-bold text-[#B23B3B] hover:underline"
                  >
                    <Download size={13} /> Export Errors
                  </button>
                )}
              </div>

              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-[#EEF3FC] text-[10px] uppercase text-[#1B3B8B] font-bold sticky top-0 z-10">
                    <tr>
                      <th className="p-2.5 text-left">Status</th>
                      <th className="p-2.5 text-left">Name</th>
                      <th className="p-2.5 text-left">Email</th>
                      <th className="p-2.5 text-left">Syllabus ID</th>
                      <th className="p-2.5 text-left">Issue Date</th>
                      <th className="p-2.5 text-left">Errors</th>
                      <th className="p-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => (
                      <tr
                        key={index}
                        className="border-t border-[#EBF0FA] hover:bg-[#F5F8FF] group"
                      >
                        <td className="p-2.5">
                          {row.isValid ? (
                            <CheckCircle2 className="text-[#1E8F6F]" size={15} />
                          ) : (
                            <AlertCircle className="text-[#B23B3B]" size={15} />
                          )}
                        </td>
                        <td className="p-2.5">
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) =>
                              handleCellChange(index, "name", e.target.value)
                            }
                            placeholder="Empty name"
                            className={`w-full bg-transparent border-b outline-none py-1 px-1 text-xs ${
                              row.errors.some((e) =>
                                e.toLowerCase().includes("name")
                              )
                                ? "border-[#B23B3B] text-[#B23B3B]"
                                : "border-transparent focus:border-[#1B3B8B] group-hover:border-[#CBD5E1]"
                            }`}
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            type="email"
                            value={row.email}
                            onChange={(e) =>
                              handleCellChange(index, "email", e.target.value)
                            }
                            placeholder="Empty email"
                            className={`w-full bg-transparent border-b outline-none py-1 px-1 text-xs ${
                              row.errors.some((e) =>
                                e.toLowerCase().includes("email")
                              )
                                ? "border-[#B23B3B] text-[#B23B3B]"
                                : "border-transparent focus:border-[#1B3B8B] group-hover:border-[#CBD5E1]"
                            }`}
                          />
                        </td>
                        <td className="p-2.5 font-mono text-xs">
                          {row.syllabus_id || "-"}
                        </td>
                        <td className="p-2.5 font-mono text-xs">
                          {row.issue_date || "-"}
                        </td>
                        <td className="p-2.5 text-xs text-[#B23B3B]">
                          {row.errors.length ? row.errors.join(", ") : "-"}
                        </td>
                        <td className="p-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => removeRow(index)}
                            className="text-[#64748B] hover:text-[#B23B3B] transition"
                            aria-label={`Remove row ${index + 1}`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {createdCertificates.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-[#B7DFCE] bg-white shadow-2xs">
              <div className="p-3.5 sm:p-4 bg-[#DCEEE6]/60 border-b border-[#B7DFCE]">
                <h4 className="font-sans font-bold text-sm text-[#1E8F6F]">
                  Created Certificates ({createdCertificates.length})
                </h4>
                <p className="mt-0.5 text-xs text-[#1E8F6F]">
                  Certificates were saved successfully.
                </p>
              </div>
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-[#F8FAFF] text-[10px] uppercase text-[#1B3B8B] font-bold sticky top-0 z-10">
                    <tr>
                      <th className="p-2.5 text-left">Code</th>
                      <th className="p-2.5 text-left">Name</th>
                      <th className="p-2.5 text-left">Email</th>
                      <th className="p-2.5 text-left">Syllabus</th>
                      <th className="p-2.5 text-left">Issue Date</th>
                      <th className="p-2.5 text-left">Status</th>
                      <th className="p-2.5 text-right">Verify / Preview</th>
                    </tr>
                  </thead>
                  <tbody>
                    {createdCertificates.map((certificate) => {
                      const verifyLink = buildVerifyUrl({
                        name: certificate.name || "",
                        email: certificate.email || "",
                      });
                      const targetUrl = certificate.preview_url || verifyLink;
                      return (
                        <tr
                          key={certificate.id}
                          className="border-t border-[#EBF0FA]"
                        >
                          <td className="p-2.5 font-mono font-bold text-[#1B3B8B]">
                            {certificate.certificate_code || "-"}
                          </td>
                          <td className="p-2.5 font-semibold">
                            {certificate.name || "-"}
                          </td>
                          <td className="p-2.5 text-[#5A6A85]">
                            {certificate.email || "-"}
                          </td>
                          <td className="p-2.5">
                            {certificate.syllabus_name ||
                              certificate.syllabus_id ||
                              "-"}
                          </td>
                          <td className="p-2.5 font-mono">
                            {formatDateDirect(certificate.issue_date)}
                          </td>
                          <td className="p-2.5">
                            <CertStatusBadge
                              status={certificate.status || "active"}
                            />
                          </td>
                          <td className="p-2.5 text-right">
                            <div className="inline-flex items-center gap-2.5">
                              <a
                                href={targetUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#1B3B8B] hover:underline font-bold"
                              >
                                <Eye size={13} /> View
                              </a>
                              <button
                                type="button"
                                onClick={() => copyPreviewLink(verifyLink)}
                                className="inline-flex items-center gap-1 text-[#F37021] hover:underline font-bold"
                              >
                                <Copy size={13} /> Copy
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   CERTIFICATES MANAGER (FULL ADMIN FEATURES + GYANHUB THEME)
============================================================================ */

function CertificatesManager({
  supabase,
  data,
  syllabi,
  loading,
  errorMsg,
  refresh,
}: {
  supabase: any;
  data: Certificate[];
  syllabi: SyllabusOption[];
  loading: boolean;
  errorMsg: string | null;
  refresh: () => void;
}) {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [viewMode, setViewMode] = useState<"active" | "trash">("active");
  const [courseFilter, setCourseFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [incompleteOnly, setIncompleteOnly] = useState<boolean>(false);
  const [duplicatesOnly, setDuplicatesOnly] = useState<boolean>(false);
  const [sortField, setSortField] = useState<SortField>("created_at");
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState<number>(1);
  const pageSize = 20;

  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [previewCert, setPreviewCert] = useState<Certificate | null>(null);
  const [editingCert, setEditingCert] = useState<Certificate | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editSyllabusId, setEditSyllabusId] = useState<string>("");
  const [editIssueDate, setEditIssueDate] = useState("");
  const [editStatus, setEditStatus] = useState<CertificateStatus>("active");
  const [savingEdit, setSavingEdit] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase());
      setPage(1);
    }, 200);
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
    setSelectedIds([]);
  }, [
    viewMode,
    courseFilter,
    statusFilter,
    dateFrom,
    dateTo,
    incompleteOnly,
    duplicatesOnly,
    sortField,
    sortAsc,
  ]);

  const syllabusNameMap = useMemo(() => {
    const map = new Map<number, string>();
    syllabi.forEach((s) => map.set(s.id, s.name));
    return map;
  }, [syllabi]);

  const resolveCourseName = useCallback(
    (cert: Certificate) => {
      if (cert.syllabus_name) return cert.syllabus_name;
      if (cert.syllabus_id && syllabusNameMap.has(cert.syllabus_id)) {
        return syllabusNameMap.get(cert.syllabus_id)!;
      }
      return cert.syllabus_id ? `Course #${cert.syllabus_id}` : "General";
    },
    [syllabusNameMap]
  );

  const nonDeletedCerts = useMemo(
    () => data.filter((c) => !c.deleted),
    [data]
  );
  const trashedCerts = useMemo(
    () => data.filter((c) => !!c.deleted),
    [data]
  );

  // Duplicate keys: same name + same email + same syllabus_id
  const duplicateKeySet = useMemo(() => {
    const counts = new Map<string, number>();
    nonDeletedCerts.forEach((c) => {
      const k = duplicateGroupKey(c);
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    const dupKeys = new Set<string>();
    counts.forEach((cnt, key) => {
      if (cnt > 1) dupKeys.add(key);
    });
    return dupKeys;
  }, [nonDeletedCerts]);

  const stats = useMemo(() => {
    const nowPrefix = new Date().toISOString().slice(0, 7);
    const totalActive = nonDeletedCerts.length;
    const issuedThisMonth = nonDeletedCerts.filter((c) =>
      (c.issue_date || c.created_at || "").startsWith(nowPrefix)
    ).length;
    const revokedCount = nonDeletedCerts.filter(
      (c) => (c.status || "active").toLowerCase() === "revoked"
    ).length;
    const uniqueCourses = new Set(
      nonDeletedCerts.map((c) => resolveCourseName(c))
    ).size;
    const incompleteCount = nonDeletedCerts.filter(isIncompleteCertificate).length;
    const duplicateCount = nonDeletedCerts.filter((c) =>
      duplicateKeySet.has(duplicateGroupKey(c))
    ).length;

    return {
      totalActive,
      issuedThisMonth,
      revokedCount,
      uniqueCourses,
      incompleteCount,
      duplicateCount,
      trashCount: trashedCerts.length,
    };
  }, [nonDeletedCerts, trashedCerts, resolveCourseName, duplicateKeySet]);

  const courseOptions = useMemo(() => {
    const names = new Set<string>();
    syllabi.forEach((s) => s.name && names.add(s.name));
    nonDeletedCerts.forEach((c) => {
      const n = resolveCourseName(c);
      if (n) names.add(n);
    });
    return Array.from(names).sort();
  }, [syllabi, nonDeletedCerts, resolveCourseName]);

  const filteredSorted = useMemo(() => {
    const pool = viewMode === "trash" ? trashedCerts : nonDeletedCerts;

    const filtered = pool.filter((cert) => {
      const cName = resolveCourseName(cert);
      if (courseFilter !== "all" && cName !== courseFilter) return false;
      const st = (cert.status || "active").toLowerCase();
      if (viewMode === "active" && statusFilter !== "all" && st !== statusFilter) {
        return false;
      }
      if (incompleteOnly && !isIncompleteCertificate(cert)) return false;
      if (duplicatesOnly && !duplicateKeySet.has(duplicateGroupKey(cert)))
        return false;

      const dStr = (cert.issue_date || "").slice(0, 10);
      if (dateFrom && dStr && dStr < dateFrom) return false;
      if (dateTo && dStr && dStr > dateTo) return false;

      if (debouncedSearch) {
        const hit =
          (cert.name || "").toLowerCase().includes(debouncedSearch) ||
          (cert.email || "").toLowerCase().includes(debouncedSearch) ||
          (cert.certificate_code || "").toLowerCase().includes(debouncedSearch) ||
          cName.toLowerCase().includes(debouncedSearch);
        if (!hit) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === "name") {
        cmp = (a.name || "").localeCompare(b.name || "");
      } else if (sortField === "syllabus_name") {
        cmp = resolveCourseName(a).localeCompare(resolveCourseName(b));
      } else if (sortField === "issue_date") {
        cmp = (a.issue_date || "").localeCompare(b.issue_date || "");
      } else if (sortField === "status") {
        cmp = (a.status || "active").localeCompare(b.status || "active");
      } else {
        cmp = (a.created_at || "").localeCompare(b.created_at || "");
      }
      return sortAsc ? cmp : -cmp;
    });
  }, [
    viewMode,
    trashedCerts,
    nonDeletedCerts,
    courseFilter,
    statusFilter,
    incompleteOnly,
    duplicatesOnly,
    duplicateKeySet,
    dateFrom,
    dateTo,
    debouncedSearch,
    sortField,
    sortAsc,
    resolveCourseName,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredSorted.length / pageSize));
  const paginatedCerts = filteredSorted.slice(
    (page - 1) * pageSize,
    page * pageSize
  );

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      setBannerMsg({ tone: "err", text: "Unable to copy to clipboard." });
    }
  };

  const openEditModal = (cert: Certificate) => {
    setEditingCert(cert);
    setEditName(cert.name || "");
    setEditEmail(cert.email || "");
    setEditSyllabusId(cert.syllabus_id ? String(cert.syllabus_id) : "");
    setEditIssueDate((cert.issue_date || "").slice(0, 10));
    const st = (cert.status || "active").toLowerCase();
    setEditStatus(
      st === "revoked" || st === "suspended"
        ? (st as CertificateStatus)
        : "active"
    );
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCert) return;
    if (!editName.trim() || !isValidEmail(editEmail.trim())) {
      setBannerMsg({
        tone: "err",
        text: "Please enter a valid student name and email.",
      });
      return;
    }

    setSavingEdit(true);
    try {
      const sylIdNum = editSyllabusId ? Number(editSyllabusId) : null;
      const sylName =
        (sylIdNum && syllabusNameMap.get(sylIdNum)) || editingCert.syllabus_name;

      const { error } = await supabase
        .from("certificates")
        .update({
          name: editName.trim(),
          email: editEmail.trim(),
          syllabus_id: sylIdNum,
          syllabus_name: sylName,
          issue_date: editIssueDate || editingCert.issue_date,
          status: editStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", editingCert.id);

      if (error) throw error;
      appendAuditEntry(
        "Edited certificate",
        `${editingCert.certificate_code} (${editName.trim()})`
      );
      setBannerMsg({
        tone: "ok",
        text: `Updated certificate ${editingCert.certificate_code}.`,
      });
      setEditingCert(null);
      refresh();
    } catch (err: any) {
      setBannerMsg({
        tone: "err",
        text: err?.message || "Failed to update certificate.",
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleStatusChange = async (
    cert: Certificate,
    nextStatus: CertificateStatus
  ) => {
    setBusyId(cert.id);
    try {
      const { error } = await supabase
        .from("certificates")
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq("id", cert.id);
      if (error) throw error;
      appendAuditEntry(
        `Status changed to ${nextStatus}`,
        `${cert.certificate_code} (${cert.name})`
      );
      setBannerMsg({
        tone: "ok",
        text: `${cert.certificate_code} marked as ${nextStatus}.`,
      });
      refresh();
    } catch (err: any) {
      setBannerMsg({
        tone: "err",
        text: err?.message || "Could not change status.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSoftDelete = async (cert: Certificate) => {
    if (!window.confirm(`Move certificate ${cert.certificate_code} to Trash?`))
      return;
    setBusyId(cert.id);
    try {
      const { error } = await supabase
        .from("certificates")
        .update({ deleted: true, updated_at: new Date().toISOString() })
        .eq("id", cert.id);
      if (error) throw error;
      appendAuditEntry(
        "Moved to trash",
        `${cert.certificate_code} (${cert.name})`
      );
      setBannerMsg({
        tone: "ok",
        text: `${cert.certificate_code} moved to Trash.`,
      });
      setSelectedIds((prev) => prev.filter((id) => id !== cert.id));
      refresh();
    } catch (err: any) {
      setBannerMsg({ tone: "err", text: err?.message || "Delete failed." });
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (cert: Certificate) => {
    setBusyId(cert.id);
    try {
      const { error } = await supabase
        .from("certificates")
        .update({ deleted: false, updated_at: new Date().toISOString() })
        .eq("id", cert.id);
      if (error) throw error;
      appendAuditEntry(
        "Restored from trash",
        `${cert.certificate_code} (${cert.name})`
      );
      setBannerMsg({ tone: "ok", text: `${cert.certificate_code} restored.` });
      setSelectedIds((prev) => prev.filter((id) => id !== cert.id));
      refresh();
    } catch (err: any) {
      setBannerMsg({ tone: "err", text: err?.message || "Restore failed." });
    } finally {
      setBusyId(null);
    }
  };

  // Creates new record via /api/certificate and deletes the old record
  const handleRegenerateImage = async (cert: Certificate) => {
    setBusyId(cert.id);
    try {
      const res = await fetch("/api/certificate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          students: [
            {
              name: cert.name,
              email: cert.email,
              syllabus_id: cert.syllabus_id,
              issue_date: formatDateDirect(cert.issue_date),
            },
          ],
        }),
      });
      const text = await res.text();
      let parsed: UploadResponse | { error?: string } = {};
      try {
        parsed = JSON.parse(text);
      } catch {
        // ignore parse error if non-json
      }
      if (!res.ok) {
        throw new Error(parsed?.error || "Regeneration failed.");
      }

      const { error: delErr } = await supabase
        .from("certificates")
        .delete()
        .eq("id", cert.id);
      if (delErr) {
        throw new Error(
          `New certificate created, but failed to delete old record: ${delErr.message}`
        );
      }

      appendAuditEntry(
        "Regenerated & replaced certificate",
        `${cert.certificate_code} (${cert.name})`
      );
      setBannerMsg({
        tone: "ok",
        text: `Regenerated new certificate and removed old record ${cert.certificate_code}.`,
      });
      setSelectedIds((prev) => prev.filter((id) => id !== cert.id));
      refresh();
    } catch (err: any) {
      setBannerMsg({
        tone: "err",
        text: err?.message || "Could not regenerate certificate.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleExportSelected = (rows: Certificate[]) => {
    downloadCsv(
      `gyanhub-certificates-${viewMode}.csv`,
      rows.map((c) => ({
        certificate_code: c.certificate_code,
        name: c.name,
        email: c.email,
        course: resolveCourseName(c),
        issue_date: formatDateDirect(c.issue_date),
        status: c.status || "active",
        deleted: !!c.deleted,
        certificate_image: c.certificate_image || "",
        verify_url: buildVerifyUrl(c),
      }))
    );
    setBannerMsg({
      tone: "ok",
      text: `Exported ${rows.length} certificate(s) to CSV.`,
    });
  };

  const handleBulkStatus = async (nextStatus: CertificateStatus) => {
    if (selectedIds.length === 0) return;
    setBusyId("bulk");
    try {
      const { error } = await supabase
        .from("certificates")
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .in("id", selectedIds);
      if (error) throw error;
      appendAuditEntry(
        `Bulk status → ${nextStatus}`,
        `${selectedIds.length} certificate(s)`
      );
      setBannerMsg({
        tone: "ok",
        text: `${selectedIds.length} certificate(s) set to ${nextStatus}.`,
      });
      setSelectedIds([]);
      refresh();
    } catch (err: any) {
      setBannerMsg({ tone: "err", text: err?.message || "Bulk update failed." });
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkDeleteOrRestore = async () => {
    if (selectedIds.length === 0) return;
    const isTrash = viewMode === "trash";
    if (
      !window.confirm(
        isTrash
          ? `Restore ${selectedIds.length} certificate(s) from Trash?`
          : `Move ${selectedIds.length} selected certificate(s) to Trash?`
      )
    ) {
      return;
    }
    setBusyId("bulk");
    try {
      const { error } = await supabase
        .from("certificates")
        .update({ deleted: !isTrash, updated_at: new Date().toISOString() })
        .in("id", selectedIds);
      if (error) throw error;
      appendAuditEntry(
        isTrash ? "Bulk restored from trash" : "Bulk moved to trash",
        `${selectedIds.length} certificate(s)`
      );
      setBannerMsg({
        tone: "ok",
        text: isTrash
          ? `Restored ${selectedIds.length} certificate(s).`
          : `Moved ${selectedIds.length} certificate(s) to Trash.`,
      });
      setSelectedIds([]);
      refresh();
    } catch (err: any) {
      setBannerMsg({ tone: "err", text: err?.message || "Bulk action failed." });
    } finally {
      setBusyId(null);
    }
  };

  const toggleSelectAllPage = () => {
    const pageIds = paginatedCerts.map((c) => c.id);
    const allSelected =
      pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const hasAnyFilter =
    !!searchInput ||
    courseFilter !== "all" ||
    statusFilter !== "all" ||
    !!dateFrom ||
    !!dateTo ||
    incompleteOnly ||
    duplicatesOnly;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-4 sm:space-y-6 w-full min-w-0 pb-24"
    >
      <SectionHeader
        eyebrow="Credentials & Verification"
        title="Certificate Manager"
        subtitle="Issue, verify, edit, revoke, or restore student certificates."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAuditEntries(readAuditLog());
                setShowAuditModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE5F7] bg-white px-3 py-2 text-xs font-bold text-[#1B3B8B] hover:bg-[#EEF3FC] transition-colors"
            >
              <FileText size={14} className="text-[#F37021]" />
              <span>Audit Log</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportSelected(filteredSorted)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE5F7] bg-white px-3 py-2 text-xs font-bold text-[#1B3B8B] hover:bg-[#EEF3FC] transition-colors"
            >
              <Download size={14} className="text-[#F37021]" />
              <span>Export ({filteredSorted.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setIssueModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F37021] hover:bg-[#D95E14] px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-2xs transition-colors"
            >
              <Plus size={16} />
              <span>Issue Certificate</span>
            </button>
          </div>
        }
      />

      {(errorMsg || bannerMsg) && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-bold border flex items-center justify-between gap-2 ${
            errorMsg || bannerMsg?.tone === "err"
              ? "bg-[#F3DAD6] text-[#B23B3B] border-[#EAC2BC]"
              : "bg-[#DCEEE6] text-[#1E8F6F] border-[#B7DFCE]"
          }`}
        >
          <span>{errorMsg || bannerMsg?.text}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setBannerMsg(null)}
            className="p-1 hover:opacity-75"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="rounded-xl border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] bg-white p-3.5 sm:p-5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#5A6A85]">
            Total Issued
          </p>
          <p className="text-xl sm:text-2xl font-mono font-black text-[#1B3B8B] mt-1">
            {stats.totalActive}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE5F7] border-t-4 border-t-[#F37021] bg-white p-3.5 sm:p-5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#5A6A85]">
            Issued This Month
          </p>
          <p className="text-xl sm:text-2xl font-mono font-black text-[#F37021] mt-1">
            {stats.issuedThisMonth}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE5F7] border-t-4 border-t-[#B23B3B] bg-white p-3.5 sm:p-5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#5A6A85]">
            Revoked
          </p>
          <p className="text-xl sm:text-2xl font-mono font-black text-[#B23B3B] mt-1">
            {stats.revokedCount}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE5F7] border-t-4 border-t-[#1E8F6F] bg-white p-3.5 sm:p-5 shadow-2xs">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#5A6A85]">
            Courses Covered
          </p>
          <p className="text-xl sm:text-2xl font-mono font-black text-[#1E8F6F] mt-1">
            {stats.uniqueCourses}
          </p>
        </div>
      </div>

      {/* View Switcher & Filters */}
      <div className="rounded-2xl border border-[#DCE5F7] bg-white p-3.5 sm:p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex rounded-xl bg-[#F8FAFF] border border-[#DCE5F7] p-1">
            <button
              type="button"
              onClick={() => setViewMode("active")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                viewMode === "active"
                  ? "bg-[#1B3B8B] text-white"
                  : "text-[#5A6A85] hover:text-[#1B3B8B]"
              }`}
            >
              Issued ({stats.totalActive})
            </button>
            <button
              type="button"
              onClick={() => setViewMode("trash")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 ${
                viewMode === "trash"
                  ? "bg-[#F37021] text-white"
                  : "text-[#5A6A85] hover:text-[#F37021]"
              }`}
            >
              <Trash2 size={12} /> Trash ({stats.trashCount})
            </button>
          </div>

          <div className="relative flex-1 min-w-[210px]">
            <Search
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]"
              size={15}
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, email, code, or course..."
              aria-label="Search certificates"
              className="w-full pl-9 pr-8 py-2.5 bg-[#FAFBFD] rounded-xl border border-[#DCE5F7] outline-none focus:border-[#1B3B8B] font-medium text-[#1E293B] text-xs sm:text-sm"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchInput("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#1B3B8B] p-1"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#EBF0FA]">
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            aria-label="Filter by course"
            className="rounded-xl border border-[#DCE5F7] bg-[#F8FAFF] px-3 py-2 text-xs font-bold text-[#1B3B8B] outline-none"
          >
            <option value="all">All Courses</option>
            {courseOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          {viewMode === "active" && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="rounded-xl border border-[#DCE5F7] bg-[#F8FAFF] px-3 py-2 text-xs font-bold text-[#1B3B8B] outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="revoked">Revoked</option>
            </select>
          )}

          <div className="flex items-center gap-1.5 text-xs font-bold text-[#5A6A85]">
            <span>From:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Issue date from"
              className="rounded-xl border border-[#DCE5F7] bg-[#FAFBFD] px-2.5 py-1.5 text-xs font-mono text-[#1E293B]"
            />
            <span>To:</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Issue date to"
              className="rounded-xl border border-[#DCE5F7] bg-[#FAFBFD] px-2.5 py-1.5 text-xs font-mono text-[#1E293B]"
            />
          </div>

          <label
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer select-none transition-colors ${
              incompleteOnly
                ? "bg-[#FFF4EB] text-[#F37021] border-[#F37021]"
                : "bg-[#F8FAFF] text-[#1B3B8B] border-[#DCE5F7]"
            }`}
          >
            <input
              type="checkbox"
              checked={incompleteOnly}
              onChange={(e) => setIncompleteOnly(e.target.checked)}
              className="accent-[#F37021] cursor-pointer"
            />
            <span>Incomplete Data ({stats.incompleteCount})</span>
          </label>

          <label
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer select-none transition-colors ${
              duplicatesOnly
                ? "bg-[#EEF3FC] text-[#1B3B8B] border-[#1B3B8B]"
                : "bg-[#F8FAFF] text-[#1B3B8B] border-[#DCE5F7]"
            }`}
          >
            <input
              type="checkbox"
              checked={duplicatesOnly}
              onChange={(e) => setDuplicatesOnly(e.target.checked)}
              className="accent-[#1B3B8B] cursor-pointer"
            />
            <span>Duplicates ({stats.duplicateCount})</span>
          </label>

          {hasAnyFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setCourseFilter("all");
                setStatusFilter("all");
                setDateFrom("");
                setDateTo("");
                setIncompleteOnly(false);
                setDuplicatesOnly(false);
              }}
              className="ml-auto text-xs font-bold text-[#F37021] hover:underline"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl bg-[#1B3B8B] text-white px-4 py-3 shadow-md border-b-4 border-b-[#F37021]">
          <span className="text-xs font-bold">
            {selectedIds.length} certificate(s) selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {viewMode === "active" && (
              <>
                <button
                  type="button"
                  disabled={busyId === "bulk"}
                  onClick={() => handleBulkStatus("active")}
                  className="px-3 py-1.5 rounded-lg bg-[#1E8F6F] text-white text-xs font-bold"
                >
                  Mark Active
                </button>
                <button
                  type="button"
                  disabled={busyId === "bulk"}
                  onClick={() => handleBulkStatus("revoked")}
                  className="px-3 py-1.5 rounded-lg bg-[#F37021] text-white text-xs font-bold"
                >
                  Revoke Selected
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() =>
                handleExportSelected(data.filter((c) => selectedIds.includes(c.id)))
              }
              className="px-3 py-1.5 rounded-lg bg-white/15 text-white text-xs font-bold hover:bg-white/25"
            >
              Export CSV
            </button>
            <button
              type="button"
              disabled={busyId === "bulk"}
              onClick={handleBulkDeleteOrRestore}
              className="px-3 py-1.5 rounded-lg bg-[#B23B3B] text-white text-xs font-bold"
            >
              {viewMode === "trash" ? "Restore Selected" : "Move to Trash"}
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-1.5 text-xs font-bold text-blue-200 hover:text-white"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Certificates Table */}
      <div className="bg-white border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] shadow-2xs overflow-x-auto w-full flex flex-col rounded-xl">
        <table className="w-full text-left border-collapse min-w-[780px]">
          <thead>
            <tr className="bg-[#EEF3FC] border-b border-[#DCE5F7] text-[11px] font-bold text-[#1B3B8B] uppercase tracking-wider">
              <th className="p-3.5 w-10 text-center">
                <input
                  type="checkbox"
                  aria-label="Select all certificates on page"
                  checked={
                    paginatedCerts.length > 0 &&
                    paginatedCerts.every((c) => selectedIds.includes(c.id))
                  }
                  onChange={toggleSelectAllPage}
                  className="accent-[#1B3B8B] cursor-pointer"
                />
              </th>
              <th className="p-3.5">
                <button
                  type="button"
                  onClick={() => toggleSort("name")}
                  className="inline-flex items-center gap-1 font-bold hover:text-[#F37021]"
                >
                  Student
                  {sortField === "name" &&
                    (sortAsc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                </button>
              </th>
              <th className="p-3.5">
                <button
                  type="button"
                  onClick={() => toggleSort("syllabus_name")}
                  className="inline-flex items-center gap-1 font-bold hover:text-[#F37021]"
                >
                  Course
                  {sortField === "syllabus_name" &&
                    (sortAsc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                </button>
              </th>
              <th className="p-3.5">
                <button
                  type="button"
                  onClick={() => toggleSort("issue_date")}
                  className="inline-flex items-center gap-1 font-bold hover:text-[#F37021]"
                >
                  Code &amp; Date
                  {sortField === "issue_date" &&
                    (sortAsc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                </button>
              </th>
              <th className="p-3.5">
                <button
                  type="button"
                  onClick={() => toggleSort("status")}
                  className="inline-flex items-center gap-1 font-bold hover:text-[#F37021]"
                >
                  Status
                  {sortField === "status" &&
                    (sortAsc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                </button>
              </th>
              <th className="p-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EBF0FA] text-xs sm:text-sm">
            {loading ? (
              <tr>
                <td
                  colSpan={6}
                  className="p-10 text-center text-[#1B3B8B] font-bold"
                >
                  <Loader2
                    className="animate-spin inline-block mr-2 text-[#F37021]"
                    size={20}
                  />
                  Loading certificates...
                </td>
              </tr>
            ) : paginatedCerts.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="p-10 text-center font-bold text-[#5A6A85]"
                >
                  {viewMode === "trash"
                    ? "Trash is empty."
                    : "No certificates match your filters."}
                </td>
              </tr>
            ) : (
              paginatedCerts.map((cert) => {
                const cName = resolveCourseName(cert);
                const st = (cert.status || "active").toLowerCase();
                const isBusy = busyId === cert.id;
                const verifyUrl = buildVerifyUrl(cert);
                const isDup = duplicateKeySet.has(duplicateGroupKey(cert));
                const isInc = isIncompleteCertificate(cert);

                return (
                  <tr
                    key={cert.id}
                    className="hover:bg-[#F5F8FF] transition-colors"
                  >
                    <td className="p-3.5 text-center">
                      <input
                        type="checkbox"
                        aria-label={`Select certificate ${cert.certificate_code}`}
                        checked={selectedIds.includes(cert.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked
                              ? [...prev, cert.id]
                              : prev.filter((id) => id !== cert.id)
                          )
                        }
                        className="accent-[#1B3B8B] cursor-pointer"
                      />
                    </td>
                    <td className="p-3.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-bold text-[#1E293B]">{cert.name}</p>
                        {isDup && (
                          <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-[#EEF3FC] text-[#1B3B8B] border border-[#C8D7F5]">
                            Duplicate
                          </span>
                        )}
                        {isInc && (
                          <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-[#FFF4EB] text-[#F37021] border border-[#FFD8BA]">
                            Incomplete
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#5A6A85]">{cert.email}</p>
                    </td>
                    <td className="p-3.5">
                      <p className="font-bold text-[#1B3B8B]">{cName}</p>
                      {cert.syllabus_pdf && (
                        <a
                          href={cert.syllabus_pdf}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F37021] hover:underline mt-0.5"
                        >
                          <FileText size={11} /> Syllabus PDF
                        </a>
                      )}
                    </td>
                    <td className="p-3.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-xs font-bold text-[#1B3B8B]">
                          {cert.certificate_code}
                        </span>
                        <button
                          type="button"
                          aria-label={`Copy certificate code ${cert.certificate_code}`}
                          onClick={() =>
                            handleCopy(cert.certificate_code, `code-${cert.id}`)
                          }
                          className="p-1 rounded bg-[#EEF3FC] text-[#1B3B8B] hover:bg-[#DCE5F7]"
                          title="Copy certificate code"
                        >
                          {copiedKey === `code-${cert.id}` ? (
                            <Check size={11} />
                          ) : (
                            <Copy size={11} />
                          )}
                        </button>
                      </div>
                      <p className="text-xs font-mono text-[#5A6A85] mt-0.5">
                        Issued: {formatDateDirect(cert.issue_date)}
                      </p>
                    </td>
                    <td className="p-3.5">
                      <CertStatusBadge status={cert.status} />
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1 flex-wrap">
                        {cert.certificate_image ? (
                          <button
                            type="button"
                            aria-label={`Preview certificate for ${cert.name}`}
                            onClick={() => setPreviewCert(cert)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#EEF3FC] text-[#1B3B8B] text-xs font-bold rounded-lg hover:bg-[#DCE5F7]"
                            title="Inline preview"
                          >
                            <Eye size={13} /> Preview
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#64748B] px-1.5">
                            No image
                          </span>
                        )}

                        <a
                          href={verifyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open verification link for ${cert.name}`}
                          className="p-1.5 rounded-lg bg-[#FFF4EB] text-[#F37021] hover:bg-[#FFE6D1]"
                          title="Open certificate verification link"
                        >
                          <ExternalLink size={13} />
                        </a>

                        {viewMode === "active" ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              aria-label={`Edit certificate ${cert.certificate_code}`}
                              onClick={() => openEditModal(cert)}
                              className="p-1.5 rounded-lg bg-[#F8FAFF] border border-[#DCE5F7] text-[#1B3B8B] hover:bg-[#EEF3FC]"
                              title="Edit"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              aria-label={`Regenerate image for ${cert.certificate_code}`}
                              onClick={() => handleRegenerateImage(cert)}
                              className="p-1.5 rounded-lg bg-[#F8FAFF] border border-[#DCE5F7] text-[#F37021] hover:bg-[#FFF4EB]"
                              title="Regenerate image & replace old record"
                            >
                              {isBusy ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <RefreshCw size={13} />
                              )}
                            </button>
                            {st !== "revoked" ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                aria-label={`Revoke certificate ${cert.certificate_code}`}
                                onClick={() => handleStatusChange(cert, "revoked")}
                                className="p-1.5 rounded-lg bg-[#FFF4EB] text-[#F37021] hover:bg-[#FFE6D1]"
                                title="Revoke"
                              >
                                <Ban size={13} />
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                aria-label={`Reinstate certificate ${cert.certificate_code}`}
                                onClick={() => handleStatusChange(cert, "active")}
                                className="p-1.5 rounded-lg bg-[#DCEEE6] text-[#1E8F6F] hover:opacity-85"
                                title="Reinstate"
                              >
                                <CheckCircle2 size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              aria-label={`Delete certificate ${cert.certificate_code}`}
                              onClick={() => handleSoftDelete(cert)}
                              className="p-1.5 rounded-lg bg-[#F3DAD6] text-[#B23B3B] hover:bg-[#EAC2BC]"
                              title="Move to Trash"
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Restore certificate ${cert.certificate_code}`}
                            onClick={() => handleRestore(cert)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#DCEEE6] text-[#1E8F6F] text-xs font-bold hover:opacity-85"
                          >
                            <RotateCcw size={13} /> Restore
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#F8FAFF] border-t border-[#DCE5F7] text-xs font-bold text-[#5A6A85]">
          <span>
            Showing {filteredSorted.length === 0 ? 0 : (page - 1) * pageSize + 1}–
            {Math.min(page * pageSize, filteredSorted.length)} of{" "}
            {filteredSorted.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded-lg border border-[#DCE5F7] bg-white text-[#1B3B8B] disabled:opacity-40"
            >
              Prev
            </button>
            <span className="font-mono text-[#1B3B8B]">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 rounded-lg border border-[#DCE5F7] bg-white text-[#1B3B8B] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Issue Certificate Modal */}
      <IssueCertificateModal
        open={issueModalOpen}
        onClose={() => setIssueModalOpen(false)}
        onIssued={refresh}
      />

      {/* Inline Certificate Preview Modal */}
      {previewCert && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-[#1B3B8B]/45 p-3 backdrop-blur-sm"
          onClick={() => setPreviewCert(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden border border-[#DCE5F7]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-gradient-to-r from-[#1B3B8B] to-[#2552B8] text-white border-b-4 border-b-[#F37021]">
              <div className="min-w-0">
                <h3 className="font-sans font-extrabold text-sm sm:text-base truncate">
                  {previewCert.name} · {previewCert.certificate_code}
                </h3>
                <p className="text-xs text-blue-100 truncate">
                  {resolveCourseName(previewCert)} · Issued{" "}
                  {formatDateDirect(previewCert.issue_date)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setPreviewCert(null)}
                className="p-1.5 rounded-full hover:bg-white/15"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 sm:p-6 bg-[#F8FAFF] space-y-4">
              {previewCert.certificate_image ? (
                <img
                  src={previewCert.certificate_image}
                  alt={`Certificate for ${previewCert.name}`}
                  className="w-full max-h-[60vh] object-contain rounded-xl border border-[#DCE5F7] bg-white"
                />
              ) : (
                <p className="text-center text-sm text-[#5A6A85] py-8">
                  No certificate image available.
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(buildVerifyUrl(previewCert), "verify-link")
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#DCE5F7] bg-white text-xs font-bold text-[#1B3B8B] hover:bg-[#EEF3FC]"
                >
                  <Copy size={13} />
                  {copiedKey === "verify-link"
                    ? "Verify Link Copied"
                    : "Copy Verify Link"}
                </button>
                <a
                  href={buildVerifyUrl(previewCert)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F37021] text-white text-xs font-bold hover:bg-[#D95E14]"
                >
                  Open Certificate Page <ExternalLink size={13} />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Certificate Modal */}
      {editingCert && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-[#1B3B8B]/45 p-3 backdrop-blur-sm"
          onClick={() => setEditingCert(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-[#DCE5F7]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-[#1B3B8B] to-[#2552B8] text-white border-b-4 border-b-[#F37021]">
              <div>
                <h3 className="font-sans font-extrabold text-base sm:text-lg">
                  Edit Certificate
                </h3>
                <p className="text-xs text-blue-100 font-mono">
                  {editingCert.certificate_code}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close edit modal"
                onClick={() => setEditingCert(null)}
                className="p-1.5 rounded-full hover:bg-white/15"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs sm:text-sm">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#5A6A85] mb-1">
                  Student Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl border border-[#DCE5F7] bg-[#FAFBFD] px-3 py-2 font-bold text-[#1E293B]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#5A6A85] mb-1">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#DCE5F7] bg-[#FAFBFD] px-3 py-2 font-bold text-[#1E293B]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#5A6A85] mb-1">
                  Course
                </label>
                <select
                  value={editSyllabusId}
                  onChange={(e) => setEditSyllabusId(e.target.value)}
                  className="w-full rounded-xl border border-[#DCE5F7] bg-[#FAFBFD] px-3 py-2 font-bold text-[#1B3B8B]"
                >
                  <option value="">Select Course...</option>
                  {syllabi.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-[#5A6A85] mb-1">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    value={editIssueDate}
                    onChange={(e) => setEditIssueDate(e.target.value)}
                    className="w-full rounded-xl border border-[#DCE5F7] bg-[#FAFBFD] px-3 py-2 font-mono font-bold text-[#1E293B]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-[#5A6A85] mb-1">
                    Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as CertificateStatus)
                    }
                    className="w-full rounded-xl border border-[#DCE5F7] bg-[#FAFBFD] px-3 py-2 font-bold text-[#1B3B8B]"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="revoked">Revoked</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 px-5 py-3.5 bg-[#F8FAFF] border-t border-[#DCE5F7]">
              <button
                type="button"
                onClick={() => setEditingCert(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#5A6A85]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-xl text-xs font-bold bg-[#1B3B8B] hover:bg-[#142B6F] text-white disabled:opacity-50"
              >
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Audit Log Modal */}
      {showAuditModal && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-[#1B3B8B]/45 p-3 backdrop-blur-sm"
          onClick={() => setShowAuditModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden border border-[#DCE5F7]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-[#1B3B8B] to-[#2552B8] text-white border-b-4 border-b-[#F37021]">
              <h3 className="font-sans font-extrabold text-base">
                Certificate Action Log
              </h3>
              <button
                type="button"
                aria-label="Close audit log"
                onClick={() => setShowAuditModal(false)}
                className="p-1.5 rounded-full hover:bg-white/15"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 overflow-y-auto divide-y divide-[#EBF0FA] text-xs">
              {auditEntries.length === 0 ? (
                <p className="py-8 text-center text-[#5A6A85]">
                  No actions recorded in this browser yet.
                </p>
              ) : (
                auditEntries.map((item) => (
                  <div key={item.id} className="py-2.5 space-y-0.5">
                    <p className="font-bold text-[#1B3B8B]">{item.action}</p>
                    <p className="text-[#334155]">{item.target}</p>
                    <p className="text-[11px] text-[#64748B]">
                      {item.actor} · {item.at}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}

/* ============================================================================
   ROOT PAGE (/gh-command/certificate)
============================================================================ */

export default function CertificatesPage() {
  const supabase = useSupabase();
  const router = useRouter();

  const [isLocked, setIsLocked] = useState(true);
  const [loginUser, setLoginUser] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  useEffect(() => {
    const unlocked = localStorage.getItem("admin_unlocked");
    if (unlocked === "true") setIsLocked(false);
    setLoadingAuth(false);
  }, []);

  const isUnlocked = !isLocked && !loadingAuth;
  const { certificates, syllabi, loading, errorMsg, refresh } = useCertificates(
    supabase,
    isUnlocked
  );

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loginUser === "Nischal" && loginPass === "Xolox900") {
      setIsLocked(false);
      setLoginError("");
      localStorage.setItem("admin_unlocked", "true");
    } else {
      setLoginError("Invalid username or password");
    }
  };

  const handleLogout = () => {
    setIsLocked(true);
    setLoginPass("");
    setLoginUser("");
    localStorage.removeItem("admin_unlocked");
  };

  if (loadingAuth) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#14161F] text-[#B8862E]">
        <Loader2 className="animate-spin" size={36} />
      </div>
    );
  }

  if (isLocked) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#14161F] px-4 overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.04] pointer-events-none"
          style={{
            backgroundImage:
              "repeating-linear-gradient(0deg, transparent, transparent 27px, #B8862E 28px)",
          }}
        />
        <div className="bg-[#F6F3EC] p-6 sm:p-10 rounded-2xl shadow-2xl max-w-sm w-[95%] sm:w-full relative border border-[#E6E0D2]">
          <div className="absolute -top-9 left-1/2 -translate-x-1/2 h-16 w-16 bg-[#B8862E] rounded-full flex items-center justify-center border-4 border-[#14161F] shadow-xl">
            <Lock className="text-white" size={26} />
          </div>
          <p className="text-center text-[10px] font-bold uppercase tracking-[0.3em] text-[#B8862E] mt-8">
            Registrar Access
          </p>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold text-center text-[#14161F] mt-1 mb-8">
            Ledger Locked
          </h2>
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="cert-login-user"
                className="block text-[10px] font-bold text-[#857D6E] uppercase tracking-widest mb-2"
              >
                Username
              </label>
              <input
                id="cert-login-user"
                type="text"
                value={loginUser}
                onChange={(e) => setLoginUser(e.target.value)}
                className="w-full bg-white p-3.5 rounded-lg outline-none border border-[#E6E0D2] focus:border-[#B8862E] font-bold text-[#14161F] transition-colors"
                placeholder="Username"
              />
            </div>
            <div>
              <label
                htmlFor="cert-login-pass"
                className="block text-[10px] font-bold text-[#857D6E] uppercase tracking-widest mb-2"
              >
                Password
              </label>
              <input
                id="cert-login-pass"
                type="password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                className="w-full bg-white p-3.5 rounded-lg outline-none border border-[#E6E0D2] focus:border-[#B8862E] font-bold text-[#14161F] transition-colors"
                placeholder="Password"
              />
            </div>
            {loginError && (
              <p className="text-[#B23B3B] text-xs font-bold text-center mt-2">
                {loginError}
              </p>
            )}
            <button
              type="submit"
              className="w-full bg-[#14161F] hover:bg-[#22242F] text-white font-bold py-3.5 rounded-lg shadow-lg transition-all mt-4 tracking-wide"
            >
              Unlock Dashboard
            </button>
          </form>
        </div>
      </div>
    );
  }

  const navItems: {
    key: string;
    label: string;
    icon: React.ReactNode;
    route?: string;
  }[] = [
    { key: "Accounts", label: "ERP & Accounts", icon: <Wallet size={17} />, route: "/gh-command" },
    { key: "Orders", label: "Orders", icon: <ShoppingCart size={17} />, route: "/gh-command/orders" },
    {
      key: "Batch Management",
      label: "Batch Management",
      icon: <Layers size={17} />,
      route: "/gh-command/batches",
    },
    {
      key: "Bookings",
      label: "Bookings & Leads",
      icon: <CalendarDays size={17} />,
      route: "/gh-command/bookings",
    },
    { key: "Certificates", label: "Certificates", icon: <Award size={17} /> },
    { key: "Reviews", label: "Reviews", icon: <Star size={17} />, route: "/gh-command/review" },
    { key: "VAT", label: "VAT", icon: <FileText size={17} />, route: "/gh-command/tax" },
    { key: "CRM", label: "CRM", icon: <Users size={17} />, route: "/gh-command/crm" },
  ];

  const handleNavClick = (route?: string) => {
    setIsSidebarOpen(false);
    if (route) {
      router.push(route);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-[#F4F7FC] text-[#1E293B] font-sans flex flex-col md:flex-row overflow-hidden">
      <div className="md:hidden flex items-center justify-between bg-[#14161F] text-white px-3.5 py-2.5 shrink-0 shadow-md relative z-40">
        <div className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded bg-[#B8862E] flex items-center justify-center text-[#14161F] font-serif font-bold text-xs">
            GH
          </div>
          <span className="font-serif font-bold text-sm">The Registrar</span>
        </div>
        <button
          type="button"
          aria-label="Open navigation menu"
          onClick={() => setIsSidebarOpen(true)}
          className="text-[#B4AF9F] p-1.5"
        >
          <Menu size={20} />
        </button>
      </div>

      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-40 md:hidden backdrop-blur-sm"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      <aside
        className={`fixed md:relative z-50 transform transition-transform duration-300 w-64 md:w-72 bg-[#14161F] text-[#B4AF9F] flex flex-col h-full overflow-y-auto no-scrollbar border-r border-black/30 shrink-0 ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="p-6 sm:p-8 flex items-center justify-between gap-3 md:justify-start">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-[#B8862E] flex items-center justify-center text-[#14161F] font-serif font-bold text-base shadow-lg">
              GH
            </div>
            <div>
              <p className="text-base sm:text-lg font-serif font-bold text-white tracking-tight leading-tight">
                The Registrar
              </p>
              <p className="text-[9px] uppercase font-bold tracking-[0.22em] text-[#B8862E]">
                Admin Ledger
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden text-[#B4AF9F] hover:text-white"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 px-3 sm:px-4 space-y-1 mt-2 pb-8">
          {navItems.map((item) => (
            <SidebarBtn
              key={item.key}
              icon={item.icon}
              label={item.label}
              active={item.key === "Certificates"}
              onClick={() => handleNavClick(item.route)}
            />
          ))}
        </nav>

        <div className="p-3 sm:p-4 border-t border-white/10 shrink-0">
          <SidebarBtn
            icon={<LogOut size={16} />}
            label="Lock Screen"
            color="text-[#C97B6B] hover:bg-[#B23B3B]/10"
            onClick={handleLogout}
          />
        </div>
      </aside>

      <main className="flex-1 p-2.5 sm:p-6 lg:p-8 h-full relative overflow-y-auto overflow-x-hidden min-w-0 bg-gradient-to-b from-[#EEF3FC]/70 via-[#F4F7FC] to-[#FFF9F4]/60">
        <CertificatesManager
          supabase={supabase}
          data={certificates}
          syllabi={syllabi}
          loading={loading}
          errorMsg={errorMsg}
          refresh={refresh}
        />
      </main>
    </div>
  );
}