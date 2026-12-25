"use client";

import { CertificateJobs, submitCertificates } from "@/components/certificate/CertificateJobs";
import WorkflowDialog from "@/components/ui/WorkflowDialog";
import { logoutCommand } from "@/lib/command-session";

import { useCommandRefresh } from "@/lib/use-command-refresh";

import { commandRegistry } from '@/lib/command-registry';
import { verificationUrl } from '@/lib/certificate';
import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { REGISTRAR_EMAIL_NAV_ITEM } from "@/components/registrar/RegistrarShell";
import UnifiedEmailComposer from "@/components/email/UnifiedEmailComposer";
import { useRouter } from "next/navigation";
import Link from "next/link";
import ZipDownload from "./ZipDownload";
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
  Mail,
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
import { createClient } from '@/lib/command-client';

/* ============================================================================
   INTERFACES & TYPES
============================================================================ */

type CertificateStatus = "active" | "revoked" | "suspended";
type SortField = "created_at" | "name" | "syllabus_name" | "issue_date" | "status";

interface Certificate {
  id: number;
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
  created_at: string | null;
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

const AUDIT_STORAGE_KEY = "gh_certificate_audit_log";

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

function buildVerifyUrl(cert: Pick<Certificate, 'certificate_code'>) {
  return verificationUrl(cert.certificate_code);
}

function isUnknownEmail(email?: string | null): boolean {
  return (email || "").trim().toLowerCase() === "unknown@gmail.com";
}

function isIncompleteCertificate(cert: Certificate): boolean {
  return !cert.certificate_image || isUnknownEmail(cert.email);
}

const duplicatesUrl = "/gh-command/certificate/duplicates";
type DuplicatePreview = { ids: Set<number>; version: string; reviewIds: Set<number>; reviewGroups: number };

async function loadDuplicates(records: Certificate[]): Promise<DuplicatePreview | null> {
  const response = await fetch(duplicatesUrl, { cache: "no-store" });
  if (!response.ok) return null;
  const { ids, version, reviewIds, reviewGroups } = await response.json();
  // A concurrent edit can change the registry between the paged list and preview.
  const issued = new Set(records.filter(row => !row.deleted).map(row => row.id));
  if (!Array.isArray(ids) || !Array.isArray(reviewIds) || !version ||
      ![...ids, ...reviewIds].every(id => issued.has(id))) return null;
  return { ids: new Set(ids), version, reviewIds: new Set(reviewIds), reviewGroups };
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

function useCertificates(supabase: ReturnType<typeof createClient>, enabled: boolean) {
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicatePreview | null>(null);
  const requestNumber = useRef(0);
  const [syllabi, setSyllabi] = useState<SyllabusOption[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchCertificates = useCallback(async (moved?: Set<number>) => {
    // A focus refresh started before cleanup must not overwrite its result.
    const request = ++requestNumber.current;
    if (moved) {
      setCertificates(rows => rows.map(row => moved.has(row.id) ? { ...row, deleted: true } : row));
      setDuplicates(null);
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const allCerts: Certificate[] = [];
      let from = 0;

      while (true) {
        const { data: chunk, error: chunkErr } = await commandRegistry('list', { from });

        if (request !== requestNumber.current) return;
        if (chunkErr) throw new Error("Certificate list unavailable.");
        const list = (chunk || []) as Certificate[];
        if (!list.length) break;
        allCerts.push(...list);
        from += list.length;
      }
      // Keep unrelated registry operations available if the new RPC is unavailable.
      const preview = await loadDuplicates(allCerts).catch(() => null);
      if (request !== requestNumber.current) return;
      setCertificates(allCerts);
      setDuplicates(preview);

      const { data: sylData, error: sylErr } = await supabase
        .from("syllabi_v2")
        .select("id, name")
        .order("name", { ascending: true });

      if (request === requestNumber.current && !sylErr && sylData) {
        setSyllabi(sylData);
      }
    } catch (err) {
      if (request !== requestNumber.current) return;
      setDuplicates(null);
      setErrorMsg(err instanceof Error ? err.message : "Unexpected error while loading certificates.");
    } finally {
      if (request === requestNumber.current) setLoading(false);
    }
  }, [supabase]);

  useCommandRefresh(enabled, fetchCertificates);

  return { certificates, duplicates, syllabi, loading, errorMsg, refresh: fetchCertificates };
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
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<ValidationRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [csvText, setCsvText] = useState("");
  const [isUploading, setIsUploading] = useState(false);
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

  const handleSubmit = async () => {
    if (!validRows.length) {
      setFeedback({ tone: "err", text: "No valid rows to upload." });
      return;
    }
    setIsUploading(true);
    setFeedback(null);

    const formattedStudents = validRows.map((row) => ({
      name: row.name,
      email: row.email,
      syllabus_id: Number(row.syllabus_id),
      issue_date: row.issue_date,
    }));

    try {
      const job = await submitCertificates({ students: formattedStudents });
      appendAuditEntry("Submitted issuance job", job.id);
      clearAll();
      onClose();
    } catch (error) {
      setFeedback({ tone: "err", text: error instanceof Error ? error.message : "Could not start job." });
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
              <label className="flex h-40 sm:h-44 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#B9CCF0] bg-white transition hover:bg-[#F7F9FC] hover:border-[#F26B1D] focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-[#12326B] px-4 text-center">
                <Upload size={28} className="text-[#12326B]" />
                <p className="mt-2.5 text-xs sm:text-sm font-bold text-[#12326B]">
                  Click or press Enter to upload CSV (any size)
                </p>
                <p className="text-xs text-[#5B6472] mt-0.5 font-mono">
                  Columns: name, email, syllabus_id, issue_date (YYYY-MM-DD)
                </p>
                {fileName && (
                  <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#F26B1D] px-3 py-1 text-xs font-bold text-white">
                    <FileText size={12} /> {fileName}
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
                <div className="h-px bg-[#DCE3ED] flex-1" />
                <span className="text-xs text-[#5B6472] font-bold uppercase">
                  Or Paste CSV Text
                </span>
                <div className="h-px bg-[#DCE3ED] flex-1" />
              </div>

              <div className="rounded-2xl border border-[#DCE3ED] bg-white p-3.5 sm:p-4 shadow-2xs space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="cert-modal-csv" className="text-xs font-bold text-[#12326B]">
                    CSV text · Expected header:{" "}
                    <code className="font-mono text-[11px] bg-[#EEF4FD] px-1.5 py-0.5 rounded">
                      name,email,syllabus_id,issue_date (YYYY-MM-DD)
                    </code>
                  </label>
                  <button
                    type="button"
                    onClick={clearAll}
                    disabled={
                      isUploading ||
                      (!rows.length &&
                        !csvText &&
                        !fileName)
                    }
                    className="min-h-[36px] rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-1 text-xs font-bold text-[#B91C1C] transition hover:bg-[#FEE2E2] disabled:opacity-40"
                  >
                    Clear draft
                  </button>
                </div>
                <textarea
                  id="cert-modal-csv"
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder={`name,email,syllabus_id,issue_date\nNischal Poudel,npoudel967@gmail.com,101,2026-11-24`}
                  className="w-full h-32 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3 text-xs outline-none focus:border-[#12326B] resize-none font-mono text-[#111827] whitespace-pre overflow-x-auto"
                  disabled={isUploading}
                />
                <button
                  type="button"
                  onClick={handleTextSubmit}
                  disabled={isUploading || !csvText.trim()}
                  className="w-full min-h-[44px] rounded-xl bg-[#EEF4FD] border border-[#C8D7F5] px-4 py-2 text-xs font-bold text-[#12326B] transition hover:bg-[#DCE5F7] disabled:opacity-50"
                >
                  Parse CSV Text
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#DCE3ED] border-t-4 border-t-[#F26B1D] bg-white p-4 sm:p-5 shadow-2xs h-fit">
              <h4 className="mb-3.5 font-sans font-extrabold text-sm text-[#12326B]">
                Issuance Summary
              </h4>
              <div className="space-y-2.5 text-xs sm:text-sm tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[#5B6472] font-semibold">Parsed rows</span>
                  <b className="font-mono text-[#12326B]">{rows.length}</b>
                </div>
                <div className="flex justify-between text-[#047857]">
                  <span className="font-semibold">Valid (ready to issue)</span>
                  <b className="font-mono">{validRows.length}</b>
                </div>
                <div className="flex justify-between text-[#B91C1C]">
                  <span className="font-semibold">Invalid (excluded)</span>
                  <b className="font-mono">{invalidRows.length}</b>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSubmit}
                disabled={isUploading || validRows.length === 0}
                className="mt-5 flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#12326B] hover:bg-[#0C2350] py-2.5 sm:py-3 text-xs sm:text-sm font-bold text-white disabled:opacity-50 transition shadow-2xs"
              >
                {isUploading ? (
                  <Loader2 className="animate-spin" size={16} />
                ) : (
                  <CheckCircle2 size={16} />
                )}
                {isUploading
                  ? "Saving job..."
                  : `Generate for ${validRows.length} valid row${validRows.length === 1 ? "" : "s"}`}
              </button>
              {invalidRows.length > 0 && (
                <p className="mt-2 text-xs font-semibold text-[#B91C1C] text-center">
                  {invalidRows.length} invalid row{invalidRows.length === 1 ? "" : "s"} will be excluded until fixed.
                </p>
              )}
            </div>
          </div>

          {rows.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-[#DCE3ED] bg-white shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 sm:p-4 bg-[#EEF4FD] border-b border-[#DCE3ED]">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-sans font-bold text-sm text-[#12326B]">
                      Validation Preview — Not Yet Issued ({rows.length} rows)
                    </h4>
                    <span className="text-xs bg-white text-[#12326B] border border-[#C8D7F5] px-2 py-0.5 rounded font-bold inline-flex items-center gap-1">
                      <Edit3 size={11} /> Editable cells
                    </span>
                  </div>
                  <p className="text-xs text-[#5B6472]">
                    Legend: <strong>Valid</strong> = ready to issue · <strong>! Invalid</strong> = needs correction before issuing.
                  </p>
                </div>
                {invalidRows.length > 0 && (
                  <button
                    type="button"
                    onClick={downloadErrors}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-1.5 text-xs font-bold text-[#B91C1C] hover:bg-[#FEE2E2]"
                  >
                    <Download size={13} /> Export {invalidRows.length} invalid row{invalidRows.length === 1 ? "" : "s"} (CSV)
                  </button>
                )}
              </div>

              <div
                className="gh-table-region max-h-80 overflow-y-auto"
                tabIndex={0}
                role="region"
                aria-label="CSV validation preview table"
              >
                <table className="w-full min-w-[780px] text-xs sm:text-sm">
                  <thead className="bg-[#F7F9FC] text-[11px] uppercase text-[#12326B] font-bold sticky top-0 z-10 border-b border-[#DCE3ED]">
                    <tr>
                      <th scope="col" className="p-2.5 text-left">Row &amp; Status</th>
                      <th scope="col" className="p-2.5 text-left">Name</th>
                      <th scope="col" className="p-2.5 text-left">Email</th>
                      <th scope="col" className="p-2.5 text-left">Syllabus ID</th>
                      <th scope="col" className="p-2.5 text-left">Issue Date (YYYY-MM-DD)</th>
                      <th scope="col" className="p-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => (
                      <tr
                        key={index}
                        className="border-t border-[#EBF0FA] hover:bg-[#F7F9FC] group"
                      >
                        <td className="p-2.5 align-top whitespace-nowrap">
                          <span className="font-mono font-bold text-[#5B6472] mr-1.5">
                            #{index + 1}
                          </span>
                          {row.isValid ? (
                            <span className="inline-flex items-center gap-1 rounded bg-[#ECFDF5] border border-[#A7F3D0] px-1.5 py-0.5 text-[11px] font-bold text-[#047857]">
                              <CheckCircle2 size={12} /> Valid
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-[#FEF2F2] border border-[#FECACA] px-1.5 py-0.5 text-[11px] font-bold text-[#B91C1C]">
                              <AlertCircle size={12} /> ! Invalid
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 align-top">
                          <input
                            type="text"
                            aria-label={`Row ${index + 1} learner name`}
                            value={row.name}
                            onChange={(e) =>
                              handleCellChange(index, "name", e.target.value)
                            }
                            placeholder="Empty name"
                            className={`w-full bg-transparent border-b outline-none py-1 px-1 text-xs ${
                              row.errors.some((e) =>
                                e.toLowerCase().includes("name")
                              )
                                ? "border-[#B91C1C] text-[#B91C1C] font-bold"
                                : "border-transparent focus:border-[#12326B] group-hover:border-[#CBD5E1]"
                            }`}
                          />
                          {row.errors.length > 0 && (
                            <p className="mt-1 text-[11px] font-semibold text-[#B91C1C] break-words">
                              ! Row {index + 1}: {row.errors.join(" · ")}
                            </p>
                          )}
                        </td>
                        <td className="p-2.5 align-top">
                          <input
                            type="email"
                            aria-label={`Row ${index + 1} learner email`}
                            value={row.email}
                            onChange={(e) =>
                              handleCellChange(index, "email", e.target.value)
                            }
                            placeholder="Empty email"
                            className={`w-full bg-transparent border-b outline-none py-1 px-1 text-xs ${
                              row.errors.some((e) =>
                                e.toLowerCase().includes("email")
                              )
                                ? "border-[#B91C1C] text-[#B91C1C] font-bold"
                                : "border-transparent focus:border-[#12326B] group-hover:border-[#CBD5E1]"
                            }`}
                          />
                        </td>
                        <td className="p-2.5 align-top font-mono text-xs select-all break-all">
                          {row.errors.some((e) => e.toLowerCase().includes("syllabus")) ? (
                            <span className="font-bold text-[#B91C1C]">! {row.syllabus_id || "(missing)"}</span>
                          ) : (
                            row.syllabus_id || "—"
                          )}
                        </td>
                        <td className="p-2.5 align-top font-mono text-xs whitespace-nowrap">
                          {row.errors.some((e) => e.toLowerCase().includes("date")) ? (
                            <span className="font-bold text-[#B91C1C]">! {row.issue_date || "(missing)"}</span>
                          ) : (
                            row.issue_date || "—"
                          )}
                        </td>
                        <td className="p-2.5 align-top text-right">
                          <button
                            type="button"
                            onClick={() => removeRow(index)}
                            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-[#5B6472] hover:bg-[#FEF2F2] hover:text-[#B91C1C] transition"
                            aria-label={`Remove row ${index + 1} (${row.name || "unnamed"})`}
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


        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   CERTIFICATES MANAGER (FULL ADMIN FEATURES + GYANHUB THEME)
============================================================================ */

function CertificatesManager({
  duplicates,
  data,
  syllabi,
  loading,
  errorMsg,
  refresh,
}: {
  duplicates: DuplicatePreview | null;
  data: Certificate[];
  syllabi: SyllabusOption[];
  loading: boolean;
  errorMsg: string | null;
  refresh: (moved?: Set<number>) => Promise<void>;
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
  const [cleanup, setCleanup] = useState<DuplicatePreview | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [sortField, setSortField] = useState<SortField>("created_at");
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [page, setPage] = useState<number>(1);
  const pageSize = 20;

  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [emailCert, setEmailCert] = useState<Certificate | null>(null);
  const [previewCert, setPreviewCert] = useState<Certificate | null>(null);
  const [editingCert, setEditingCert] = useState<Certificate | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editSyllabusId, setEditSyllabusId] = useState<string>("");
  const [editIssueDate, setEditIssueDate] = useState("");
  const [editStatus, setEditStatus] = useState<CertificateStatus>("active");
  const [savingEdit, setSavingEdit] = useState(false);

  const [busyId, setBusyId] = useState<number | "bulk" | null>(null);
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

    return {
      totalActive,
      issuedThisMonth,
      revokedCount,
      uniqueCourses,
      incompleteCount,
      trashCount: trashedCerts.length,
    };
  }, [nonDeletedCerts, trashedCerts, resolveCourseName]);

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
      if (viewMode === "active" && duplicatesOnly && !duplicates?.ids.has(cert.id))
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
    duplicates,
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

      const { error } = await commandRegistry('update', { changes: {
          name: editName.trim(),
          email: editEmail.trim(),
          syllabus_id: sylIdNum,
          syllabus_name: sylName,
          issue_date: editIssueDate || editingCert.issue_date,
          status: editStatus,
          updated_at: new Date().toISOString(),
        }, ids: [editingCert.id] });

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
    } catch (err) {
      setBannerMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to update certificate.",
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
      const { error } = await commandRegistry('update', { changes: { status: nextStatus, updated_at: new Date().toISOString() }, ids: [cert.id] });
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
    } catch (err) {
      setBannerMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Could not change status.",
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
      const { error } = await commandRegistry('update', { changes: { deleted: true, updated_at: new Date().toISOString() }, ids: [cert.id] });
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
    } catch (err) {
      setBannerMsg({ tone: "err", text: err instanceof Error ? err.message : "Delete failed." });
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (cert: Certificate) => {
    setBusyId(cert.id);
    try {
      const { error } = await commandRegistry('update', { changes: { deleted: false, updated_at: new Date().toISOString() }, ids: [cert.id] });
      if (error) throw error;
      appendAuditEntry(
        "Restored from trash",
        `${cert.certificate_code} (${cert.name})`
      );
      setBannerMsg({ tone: "ok", text: `${cert.certificate_code} restored.` });
      setSelectedIds((prev) => prev.filter((id) => id !== cert.id));
      refresh();
    } catch (err) {
      setBannerMsg({ tone: "err", text: err instanceof Error ? err.message : "Restore failed." });
    } finally {
      setBusyId(null);
    }
  };

  // Re-render the original record so previously shared codes remain valid.
  const [replacement, setReplacement] = useState<number[]>([]);
  const [replacementError, setReplacementError] = useState("");
  const [imageVersion, setImageVersion] = useState(0);

  const confirmRegeneration = async () => {
    setBusyId("bulk");
    setReplacementError("");
    try {
      const job = await submitCertificates({ ids: replacement });
      appendAuditEntry("Submitted image regeneration job", job.id);
      setSelectedIds(ids => ids.filter(id => !replacement.includes(Number(id))));
      setReplacement([]);
    } catch (error) {
      setReplacementError(error instanceof Error ? error.message : "Could not start regeneration.");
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
      const { error } = await commandRegistry('update', { changes: { status: nextStatus, updated_at: new Date().toISOString() }, ids: selectedIds });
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
    } catch (err) {
      setBannerMsg({ tone: "err", text: err instanceof Error ? err.message : "Bulk update failed." });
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
      const { error } = await commandRegistry('update', { changes: { deleted: !isTrash, updated_at: new Date().toISOString() }, ids: selectedIds });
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
    } catch (err) {
      setBannerMsg({ tone: "err", text: err instanceof Error ? err.message : "Bulk action failed." });
    } finally {
      setBusyId(null);
    }
  };

  const confirmCleanup = async () => {
    if (!cleanup || cleaning || !cleanup.ids.size || cleanup.version !== duplicates?.version) return;
    setCleaning(true);
    setBannerMsg(null);
    const count = cleanup.ids.size;
    let moved: Set<number> | undefined;
    try {
      const response = await fetch(duplicatesUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true, version: cleanup.version, count }),
      });
      if (response.status === 409) {
        setBannerMsg({ tone: "err", text: "The registry changed or is busy. Nothing was moved. Review the refreshed duplicates." });
      } else if (response.status === 422) {
        setBannerMsg({ tone: "err", text: "A latest certificate image could not be verified. Nothing was moved. Review the images manually." });
      } else if (response.status === 401 || response.status === 403) {
        setBannerMsg({ tone: "err", text: "Sign in to the Registrar again before cleaning up duplicates." });
      } else {
        if (!response.ok || (await response.json()).moved !== count) throw new Error();
        moved = cleanup.ids;
        const label = `${count} older duplicate${count === 1 ? "" : "s"}`;
        appendAuditEntry("Moved older duplicates to Trash", label);
        setBannerMsg({ tone: "ok", text: `Moved ${label} to Trash. The latest certificates were kept.` });
        setDuplicatesOnly(false);
        setSelectedIds([]);
        setPage(1);
      }
    } catch {
      setBannerMsg({ tone: "err", text: "Cleanup could not be confirmed. Check the registry and Trash before retrying." });
    } finally {
      setCleanup(null);
      setCleaning(false);
      void refresh(moved);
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
            <ZipDownload records={filteredSorted} disabled={loading || !!errorMsg || searchInput.trim().toLowerCase() !== debouncedSearch}/>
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
          role={errorMsg || bannerMsg?.tone === "err" ? "alert" : "status"}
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

      <CertificateJobs onRefresh={() => {
        setImageVersion(v => v + 1);
        refresh();
      }} />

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
              onClick={() => { setDuplicatesOnly(false); setViewMode("trash"); }}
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

          {viewMode === "active" && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <label className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[#1B3B8B] ${
                duplicatesOnly ? "border-[#1B3B8B] bg-[#EEF3FC]" : "border-[#DCE5F7] bg-[#F8FAFF]"
              }`}>
                <input
                  type="checkbox"
                  checked={duplicatesOnly}
                  disabled={!duplicates && !duplicatesOnly}
                  onChange={(e) => setDuplicatesOnly(e.target.checked)}
                  className="accent-[#1B3B8B]"
                />
                Duplicates ({duplicates?.ids.size ?? "—"})
              </label>
              <button type="button"
                disabled={loading || !!errorMsg || !!busyId || cleaning || !duplicates?.ids.size}
                onClick={() => setCleanup(duplicates)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#EAC2BC] bg-white px-3 py-2 text-[#A12929] hover:bg-[#FFF4F2] disabled:cursor-not-allowed disabled:opacity-50">
                <Trash2 size={14} /> Delete Older Duplicates
              </button>
              {!loading && !duplicates && (
                <button type="button" onClick={() => void refresh()} className="text-[#A12929] underline">
                  Duplicate check unavailable. Retry
                </button>
              )}
            </div>
          )}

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

      {viewMode === "active" && duplicates && (duplicates.ids.size > 0 || duplicates.reviewGroups > 0) && (
        <p className="text-xs leading-5 text-[#475569]">
          The duplicate count includes only older copies across all issued certificates. Filters narrow the table only.
          {duplicates.reviewGroups > 0 && ` Manual review required for ${duplicates.reviewGroups} group(s) with missing dates or an inactive, incomplete or missing latest certificate. Cleanup skips these groups.`}
        </p>
      )}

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
                <button type="button" disabled={busyId === "bulk"}
                  onClick={() => { setReplacementError(""); setReplacement(selectedIds.map(Number)); }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#12326B] text-xs font-bold hover:bg-[#EEF4FD]">
                  <RefreshCw size={13} /> Regenerate Images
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
      <div className="bg-white border border-[#DCE3ED] border-t-4 border-t-[#12326B] shadow-2xs w-full flex flex-col rounded-xl overflow-hidden">
        <div
          className="gh-table-region w-full"
          tabIndex={0}
          role="region"
          aria-label="Issued certificates registry"
        >
        <table className="w-full text-left border-collapse min-w-[820px]">
          <thead>
            <tr className="bg-[#EEF4FD] border-b border-[#DCE3ED] text-[11px] font-bold text-[#12326B] uppercase tracking-wider">
              <th scope="col" className="p-3.5 w-10 text-center">
                <input
                  type="checkbox"
                  aria-label="Select all certificates on page"
                  checked={
                    paginatedCerts.length > 0 &&
                    paginatedCerts.every((c) => selectedIds.includes(c.id))
                  }
                  onChange={toggleSelectAllPage}
                  className="accent-[#12326B] cursor-pointer"
                />
              </th>
              <th scope="col" className="p-3.5">
                <button
                  type="button"
                  onClick={() => toggleSort("name")}
                  className="inline-flex items-center gap-1 font-bold hover:text-[#B44209]"
                >
                  Student
                  {sortField === "name" &&
                    (sortAsc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                </button>
              </th>
              <th scope="col" className="p-3.5">
                <button
                  type="button"
                  onClick={() => toggleSort("syllabus_name")}
                  className="inline-flex items-center gap-1 font-bold hover:text-[#B44209]"
                >
                  Course &amp; Syllabus ID
                  {sortField === "syllabus_name" &&
                    (sortAsc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                </button>
              </th>
              <th scope="col" className="p-3.5">
                <button
                  type="button"
                  onClick={() => toggleSort("issue_date")}
                  className="inline-flex items-center gap-1 font-bold hover:text-[#B44209]"
                >
                  Code &amp; Date (YYYY-MM-DD)
                  {sortField === "issue_date" &&
                    (sortAsc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                </button>
              </th>
              <th scope="col" className="p-3.5">
                <button
                  type="button"
                  onClick={() => toggleSort("status")}
                  className="inline-flex items-center gap-1 font-bold hover:text-[#B44209]"
                >
                  Status
                  {sortField === "status" &&
                    (sortAsc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                </button>
              </th>
              <th scope="col" className="p-3.5 text-right">Actions</th>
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
                const isDup = duplicates?.ids.has(cert.id);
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
                            Older duplicate
                          </span>
                        )}
                        {duplicates?.reviewIds.has(cert.id) && (
                          <span className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-bold text-amber-900">
                            Manual review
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
                      <p className="font-bold text-[#12326B]">{cName}</p>
                      {cert.syllabus_id != null && (
                        <p className="text-[11px] font-mono text-[#5B6472] select-all break-all">
                          syllabus_id: {cert.syllabus_id}
                        </p>
                      )}
                      {cert.syllabus_pdf && (
                        <a
                          href={cert.syllabus_pdf}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#B44209] hover:underline mt-0.5"
                        >
                          <FileText size={11} /> Syllabus PDF
                        </a>
                      )}
                    </td>
                    <td className="p-3.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-xs font-bold text-[#12326B] select-all break-all">
                          {cert.certificate_code}
                        </span>
                        <button
                          type="button"
                          aria-label={`Copy certificate code ${cert.certificate_code}`}
                          onClick={() =>
                            handleCopy(cert.certificate_code, `code-${cert.id}`)
                          }
                          className="inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded bg-[#EEF4FD] text-[#12326B] hover:bg-[#DCE5F7]"
                          title="Copy certificate code"
                        >
                          {copiedKey === `code-${cert.id}` ? (
                            <Check size={12} />
                          ) : (
                            <Copy size={12} />
                          )}
                        </button>
                      </div>
                      <p className="text-xs font-mono text-[#5B6472] mt-0.5">
                        Issued: {formatDateDirect(cert.issue_date)}
                      </p>
                    </td>
                    <td className="p-3.5">
                      <CertStatusBadge status={cert.status} />
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                        {cert.certificate_image ? (
                          <button
                            type="button"
                            aria-label={`Preview credential for ${cert.name}`}
                            onClick={() => setPreviewCert(cert)}
                            className="inline-flex min-h-[38px] items-center gap-1 px-2.5 py-1.5 bg-[#EEF4FD] text-[#12326B] text-xs font-bold rounded-lg hover:bg-[#DCE5F7]"
                            title="Preview credential"
                          >
                            <Eye size={13} /> Preview credential
                          </button>
                        ) : (
                          <span className="text-xs text-[#5B6472] px-1.5">
                            No image
                          </span>
                        )}

                        <a
                          href={verifyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open public credential verification page for ${cert.name} (new tab)`}
                          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg bg-[#FFF4EB] text-[#B44209] hover:bg-[#FFE6D1]"
                          title="Open public credential page (new tab)"
                        >
                          <ExternalLink size={14} />
                        </a>

                        {viewMode === "active" ? (
                          <>
                            {cert.certificate_image && !isUnknownEmail(cert.email) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                aria-label={`Send certificate email for ${cert.certificate_code}`}
                                onClick={() => setEmailCert(cert)}
                                className="p-1.5 rounded-lg bg-[#EEF3FC] border border-[#DCE5F7] text-[#1B3B8B] hover:bg-[#DCE5F7]"
                                title="Review & Send Certificate Email"
                              >
                                <Mail size={13} />
                              </button>
                            )}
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
                              onClick={() => { setReplacementError(""); setReplacement([Number(cert.id)]); }}
                              className="p-1.5 rounded-lg bg-[#F8FAFF] border border-[#DCE5F7] text-[#F37021] hover:bg-[#FFF4EB]"
                              title="Regenerate image"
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
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#F7F9FC] border-t border-[#DCE3ED] text-xs font-bold text-[#5B6472]">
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

      {cleanup && (
        <WorkflowDialog title="Delete older duplicates?" compact
          close={cleaning ? undefined : () => setCleanup(null)}>
          <p>Move <strong>{cleanup.ids.size} older {cleanup.ids.size === 1 ? "certificate" : "certificates"}</strong> to Trash across the entire registry, including records outside the current filters and selection?</p>
          <p>For each matching name, email and syllabus ID, keep the newest certificate by creation time. The highest ID breaks ties. Groups marked for manual review stay untouched.</p>
          <p className="text-slate-600">Trashed certificates stop appearing in public verification. You can restore them from Trash.</p>
          {!cleaning && cleanup.version !== duplicates?.version && (
            <p role="alert" className="text-red-700">The duplicate list changed or is unavailable. Close this dialog and review the new count.</p>
          )}
          <div className="flex flex-wrap justify-end gap-2 font-semibold">
            <button type="button" className="min-h-11 rounded-lg border border-[#DCE3ED] px-4 py-2"
              disabled={cleaning} onClick={() => setCleanup(null)}>Cancel</button>
            <button type="button" className="min-h-11 rounded-lg bg-[#A12929] px-4 py-2 text-white disabled:opacity-50"
              disabled={cleaning || loading || cleanup.version !== duplicates?.version} onClick={confirmCleanup}>
              {cleaning ? "Moving to Trash…" : `Move ${cleanup.ids.size} to Trash`}
            </button>
          </div>
        </WorkflowDialog>
      )}

      {replacement.length > 0 && (
        <WorkflowDialog title="Regenerate Images" compact
          close={busyId === "bulk" ? undefined : () => setReplacement([])}>
          <p>Regenerate <strong>{replacement.length} selected certificate {replacement.length === 1 ? "image" : "images"}</strong> using the current template?</p>
          <p className="text-slate-600">Each original stays available until its replacement is verified. Certificate numbers, student details, dates and status stay the same.</p>
          {replacementError && <p role="alert" className="text-red-700">{replacementError}</p>}
          <div className="flex flex-wrap justify-end gap-2 font-semibold">
            <button type="button" className="rounded-lg border border-[#DCE3ED] px-4 py-2"
              disabled={busyId === "bulk"} onClick={() => setReplacement([])}>Cancel</button>
            <button type="button" className="rounded-lg bg-[#12326B] px-4 py-2 text-white"
              disabled={busyId === "bulk"} onClick={confirmRegeneration}>
              {busyId === "bulk" ? "Saving job…" : "Regenerate Images"}
            </button>
          </div>
        </WorkflowDialog>
      )}

      {/* Issue Certificate Modal */}
      <IssueCertificateModal
        open={issueModalOpen}
        onClose={() => setIssueModalOpen(false)}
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
                  src={"/gh-command/certificate/image?code=" + encodeURIComponent(previewCert.certificate_code || "") + "&v=" + imageVersion}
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
              <div className="rounded-xl border border-[#C8D7F5] bg-[#EEF4FD] px-3.5 py-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
                  Editing Certificate Code (immutable identifier)
                </p>
                <p className="font-mono text-sm font-extrabold text-[#12326B] select-all break-all mt-0.5">
                  {editingCert.certificate_code}
                </p>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#12326B] mb-1">
                  Student Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-2 font-bold text-[#111827]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#12326B] mb-1">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-2 font-bold text-[#111827]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#12326B] mb-1">
                  Course
                </label>
                <select
                  value={editSyllabusId}
                  onChange={(e) => setEditSyllabusId(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-2 font-bold text-[#12326B]"
                >
                  <option value="">Select Course...</option>
                  {syllabi.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#12326B] mb-1">
                    Issue Date (YYYY-MM-DD)
                  </label>
                  <input
                    type="date"
                    value={editIssueDate}
                    onChange={(e) => setEditIssueDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-2 font-mono font-bold text-[#111827]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#12326B] mb-1">
                    Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as CertificateStatus)
                    }
                    className="w-full min-h-[42px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-2 font-bold text-[#12326B]"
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
                <p className="py-8 text-center text-[#5B6472]">
                  No actions recorded in this browser yet.
                </p>
              ) : (
                <div className="space-y-1">
                  <div className="hidden sm:grid sm:grid-cols-[120px_130px_1fr] gap-2 pb-2 border-b border-[#DCE3ED] text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
                    <span>Timestamp</span>
                    <span>Action</span>
                    <span>Target &amp; Actor</span>
                  </div>
                  {auditEntries.map((item) => (
                    <div
                      key={item.id}
                      className="py-2.5 grid grid-cols-1 sm:grid-cols-[120px_130px_1fr] gap-1 sm:gap-2 items-start border-b border-[#EBF0FA] last:border-b-0"
                    >
                      <span className="font-mono text-[11px] text-[#5B6472] tabular-nums">
                        {item.at}
                      </span>
                      <span className="font-bold text-[#12326B]">
                        {item.action}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-[#111827] break-words">{item.target}</p>
                        <p className="text-[11px] text-[#5B6472]">By {item.actor}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {emailCert && (
        <UnifiedEmailComposer
          open={Boolean(emailCert)}
          onClose={() => setEmailCert(null)}
          title={`Send Certificate Email · ${emailCert.certificate_code}`}
          subtitle="Review recipient, edit plain-text copy for this send only, and preview live before sending"
          source="certificates"
          allowedTemplates={[
            {
              slug: "a5_certificate_ready",
              title: "Certificate Ready",
              subtitle: "Download link + verification link",
            },
          ]}
          defaultTemplate="a5_certificate_ready"
          initialRecipients={[
            {
              key: `cert:${emailCert.id}`,
              name: emailCert.name || "Student",
              email: emailCert.email || "",
              originalEmail: emailCert.email || "",
              sourceTable: "certificates",
              recordId: String(emailCert.id),
              course: resolveCourseName(emailCert),
              certificateCode: emailCert.certificate_code,
              certificateUrl: emailCert.certificate_image || buildVerifyUrl(emailCert),
              verifyUrl: buildVerifyUrl(emailCert),
              issueDate: emailCert.issue_date || undefined,
            },
          ]}
          initialCourseName={resolveCourseName(emailCert)}
        />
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

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { certificates, duplicates, syllabi, loading, errorMsg, refresh } = useCertificates(supabase, true);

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
    REGISTRAR_EMAIL_NAV_ITEM,
  ];

  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (loggingOut) return;

    setLoggingOut(true);

    try {
      const success = await logoutCommand();

      if (!success) {
        window.alert("Unable to sign out. Please try again.");
      }
    } catch {
      window.alert("Unable to sign out. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  };

  const handleNavClick = (route?: string) => {
    setIsSidebarOpen(false);
    if (route) {
      router.push(route);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-[#F7F9FC] text-[#111827] font-sans flex flex-col md:flex-row overflow-hidden">
      <div className="md:hidden flex items-center justify-between bg-[#0D2350] text-white px-3.5 py-2 shrink-0 shadow-md relative z-40">
        <div className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded bg-[#F26B1D] flex items-center justify-center text-white font-extrabold text-xs">
            GH
          </div>
          <span className="font-bold text-sm">GyanHub Operations · Certificates</span>
        </div>
        <button
          type="button"
          aria-label="Open staff navigation menu"
          onClick={() => setIsSidebarOpen(true)}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-white/90 hover:text-white rounded-lg hover:bg-white/10"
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
        aria-label="Staff workspace navigation"
        className={`fixed md:relative z-50 transform transition-transform duration-200 w-64 md:w-72 bg-[#0D2350] text-slate-200 flex flex-col h-full overflow-y-auto no-scrollbar border-r border-white/10 shrink-0 ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="p-6 flex items-center justify-between gap-3 md:justify-start border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-[#F26B1D] flex items-center justify-center text-white font-extrabold text-sm">
              GH
            </div>
            <div>
              <p className="text-base font-bold text-white tracking-tight leading-tight">
                GyanHub Operations
              </p>
              <p className="text-[11px] uppercase font-bold tracking-[0.14em] text-[#FFB082]">
                Admin Ledger
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close staff navigation menu"
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-white/80 hover:text-white rounded-lg hover:bg-white/10"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 mt-3 pb-8">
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

        <div className="px-3 pb-5 mt-auto border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-sm font-semibold text-[#FCA5A5] transition hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            {loggingOut ? "Signing out..." : "Sign out"}
          </button>
        </div>
      </aside>

      <div className="flex-1 p-3 sm:p-6 lg:p-8 h-full relative overflow-y-auto overflow-x-hidden min-w-0 bg-[#F7F9FC]">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Link className="site-account-button min-h-[44px]" href="/gh-command/certificate/bulk-upload">
            Bulk generate certificates
          </Link>
        </div>
        <CertificatesManager
          duplicates={duplicates}
          data={certificates}
          syllabi={syllabi}
          loading={loading}
          errorMsg={errorMsg}
          refresh={refresh}
        />
      </div>
    </div>
  );
}
