/* eslint-disable @next/next/no-img-element -- ImageResponse renders native image elements into a JPEG. */
import "server-only";
import type { NextRequest } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { verificationUrl as buildVerificationUrl } from '@/lib/certificate';
import { ImageResponse } from "next/og";
import type { SupabaseClient } from "@supabase/supabase-js";
import QRCode from "qrcode";
import sharp from "sharp";



// ─── Canvas Dimensions (Exact ISO A4 Landscape @ 300 DPI) ────────────────────
// We still RENDER at full 300 DPI so satori/resvg produces crisp vector text
// and clean edges. We then downsize + recompress the *output* with sharp,
// which is where almost all of the file-size savings come from. Rendering
// at high-res first and compressing after gives noticeably better quality
// than rendering directly at a lower resolution.
const CERT_WIDTH = 3508;
const CERT_HEIGHT = 2480;

// ─── Output compression settings ────────────────────────────────────────────
// Benchmarked on 3508x2480 A4 canvas + QR: 1800px WebP q=80 is ~37.6 KB
// (-54.5% smaller than mozjpeg q=82, -86.7% smaller than legacy PNG) while
// preserving razor-sharp text, print quality, and QR code scannability.
const OUTPUT_MAX_WIDTH = 1800;     // ~154 DPI on A4 landscape — crisp for print & screen
const WEBP_QUALITY = 80;
const OUTPUT_CONTENT_TYPE = "image/webp";


// QR is only ever displayed at 260px in the template — no need to source it at 600px.
const QR_SOURCE_WIDTH = 320;

// ─── Design Token System ────────────────────────────────────────────────────
const COLORS = {
  pageBg: "#f9fcff",

  navy: "#11263c",         // Primary text (Deepened for high contrast print feel)
  navySoft: "#4a5d70",     // Secondary text
  navyLight: "#869ab1",    // Tertiary / labels

  courseBlue: "#1a3b5c",   // Blue → course title ONLY
  accentOrange: "#d97725", // Orange → underline accent ONLY (Slightly burnt/formal)

  gold: "#cda651",         // Gold → borders + seal ONLY (richer metallic tone)
  goldLight: "#e3cc96",    // Light gold for gradients
  goldLine: "#cda651",     // Decorative hairlines (gold family)

  borderBlue: "#1a3b5c",   // Outer frame border
  line: "#d5dfeb",         // Neutral separators
};

const DEFAULTS = {
  issuerName: "GyanHub Pvt. Ltd.",
  issuerSubtitle: "Professional Level Certification",
  credentialLabel: "Credential ID",
  directorName: "Er. Nischal Subedi",
  directorTitle: "Director | GyanHub",
  instructorTitle: "Course Instructor",
  logoUrl: "https://www.gyanhub.com.np/logo.png",
  sealUrl:
    "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/SEAL_FINAL-removebg-preview.png",
  directorSignatureUrl:
    "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/syllabi/DIRECTOR_SIGN-removebg-preview%20(1).png",
  fallbackInstructorSignatureUrl: "", // Removed placeholder to allow manual signing after printing
};

// ─── Types ──────────────────────────────────────────────────────────────────
export type CertificateRow = {
  id: number;
  name: string | null;
  syllabus_id: number | null;
  certificate_image: string | null;
  created_at: string | null;
  updated_at: string | null;
  email: string | null;
  syllabus_name: string | null;
  syllabus_pdf: string | null;
  issue_date: string | null;
  certificate_code: string | null;
  status: string | null;
};

type SyllabusLookupRow = {
  id: number;
  name: string | null;
  description: string | null;
  duration: string | null;
  syllabus_pdf: string | null;
  status: string | null;
  tutor_id: number | null;
  course_code: string | null;
};

type TutorLookupRow = {
  id: number;
  name: string | null;
  designation: string | null;
  signature_url: string | null;
};

type CertificateTemplateData = {
  studentName: string;
  studentEmail: string;
  courseName: string;
  courseDescription: string;
  courseDuration: string;
  certCode: string;
  formattedDate: string;
  instructorName: string;
  instructorTitle: string;
  instructorSignatureUrl: string;
  directorName: string;
  directorTitle: string;
  directorSignatureUrl: string;
  issuerName: string;
  issuerSubtitle: string;
  logoUrl: string;
  sealUrl: string;
  verificationUrl: string;
  qrCodeDataUri: string;
};

// ─── Utilities ───────────────────────────────────────────────────────────────
function normalizeDate(date?: string): string {
  if (!date) return new Date().toISOString().split("T")[0];
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) throw new Error(`Invalid issue_date: ${date}`);
  return parsed.toISOString().split("T")[0];
}

function formatDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(date));
}

function truncateText(value: string, maxLength: number) {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1).trim()}…`;
}

function cleanDescription(value?: string | null): string {
  if (!value || !value.trim()) return "";
  return truncateText(value.replace(/\s+/g, " ").trim(), 2000);
}



async function getCertificateContext(supabase: SupabaseClient, cert: CertificateRow) {
  const syllabusId = cert.syllabus_id;
  if (!syllabusId) throw new Error(`Certificate ${cert.id} has no syllabus_id`);

  const { data: syllabus, error: syllabusError } = await supabase
    .from("syllabi_v2")
    .select(
      "id, name, description, duration, syllabus_pdf, status, tutor_id, course_code"
    )
    .eq("id", syllabusId)
    .single<SyllabusLookupRow>();

  if (syllabusError || !syllabus)
    throw new Error(`Unable to load syllabus for certificate ${cert.id}`);

  let tutor: TutorLookupRow | null = null;
  if (syllabus.tutor_id) {
    const { data: tutorData, error: tutorError } = await supabase
      .from("online_tutors")
      .select("id, name, designation, signature_url")
      .eq("id", syllabus.tutor_id)
      .single<TutorLookupRow>();
    if (tutorError || !tutorData) throw new Error("Instructor unavailable");
    tutor = tutorData;
  }

  return { syllabus, tutor };
}

async function buildTemplateData(
  supabase: SupabaseClient,
  cert: CertificateRow
): Promise<CertificateTemplateData> {
  const { syllabus, tutor } = await getCertificateContext(supabase, cert);

  const studentName = cert.name || "Student Name";
  const studentEmail = cert.email || "student@example.com";
  const courseName = cert.syllabus_name || syllabus.name || "";
  const courseDuration = syllabus.duration || "";
  const courseDescription = cleanDescription(syllabus.description);

  const issueDate = cert.issue_date || normalizeDate();
  const certCode = cert.certificate_code || "";
  const verificationUrl = buildVerificationUrl(certCode);

  const qrCodeDataUri = await QRCode.toDataURL(verificationUrl, {
    margin: 1,
    width: QR_SOURCE_WIDTH, // Sized to actual display size (260px) — no need for 600px source
    color: { dark: COLORS.navy, light: "#ffffff" },
  });

  return {
    studentName,
    studentEmail,
    courseName,
    courseDescription,
    courseDuration,
    certCode,
    formattedDate: formatDate(issueDate),
    instructorName: tutor?.name || "",
    instructorTitle: tutor?.designation || DEFAULTS.instructorTitle,
    instructorSignatureUrl: tutor?.signature_url || DEFAULTS.fallbackInstructorSignatureUrl,
    directorName: DEFAULTS.directorName,
    directorTitle: DEFAULTS.directorTitle,
    directorSignatureUrl: DEFAULTS.directorSignatureUrl,
    issuerName: DEFAULTS.issuerName,
    issuerSubtitle: DEFAULTS.issuerSubtitle,
    logoUrl: DEFAULTS.logoUrl,
    sealUrl: DEFAULTS.sealUrl,
    verificationUrl,
    qrCodeDataUri,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// CERTIFICATE TEMPLATE (A4 Landscape HD Scaled — 3508 x 2480 px)
// ─────────────────────────────────────────────────────────────────────────────
function CertificateTemplate(data: CertificateTemplateData) {
  const FOOTER_H = 380; // Scaled footer height

  // 1. Adaptive Name Scaling (Scaled for 3508px width)
  const nameLength = data.studentName.length;
  let nameFontSize = 210; // Luxury default size for HD A4
  if (nameLength > 20) nameFontSize = 175;
  if (nameLength > 28) nameFontSize = 145;

  // 2. Course Size Scaling (Scaled for 3508px width)
  const courseLength = data.courseName.length;
  let courseFontSize = 110;
  if (courseLength > 40) courseFontSize = 88;

  return (
    <div
      style={{
        width: `${CERT_WIDTH}px`,
        height: `${CERT_HEIGHT}px`,
        display: "flex",
        position: "relative",
        backgroundColor: COLORS.pageBg,
        padding: "44px",
        fontFamily: "Arial, Helvetica, sans-serif",
        color: COLORS.navy,
      }}
    >
      {/* Background Central Logo Watermark */}
      <img
        alt=""
        src={data.logoUrl}
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          width: "1800px",
          height: "1800px",
          transform: "translate(-50%, -50%)",
          opacity: 0.01,
          objectFit: "contain",
        }}
      />

      {/* Outer engraved border system */}
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          border: `4px solid ${COLORS.borderBlue}`,
          padding: "26px",
          boxSizing: "border-box",
          position: "relative",
          backgroundColor: "transparent",
        }}
      >
        <div
          style={{
            display: "flex",
            width: "100%",
            height: "100%",
            border: `3px solid rgba(26, 59, 92, 0.2)`,
            padding: "10px",
            boxSizing: "border-box",
          }}
        >
          {/* Inner premium gold frame */}
          <div
            style={{
              display: "flex",
              width: "100%",
              height: "100%",
              border: `7px solid ${COLORS.gold}`,
              boxSizing: "border-box",
              padding: "115px 160px 115px 160px",
              flexDirection: "column",
              position: "relative",
              backgroundColor: "transparent",
            }}
          >
            {/* Abstract Geometric Guilloché Pattern */}
            <div
              style={{
                display: "flex",
                position: "absolute",
                inset: "0",
                opacity: 0.03,
                backgroundImage: "radial-gradient(circle at center, rgba(17,38,60,0.8) 1.5px, transparent 3px)",
                backgroundSize: "36px 36px",
              }}
            />

            {/* Micro inner border ring */}
            <div
              style={{
                display: "flex",
                position: "absolute",
                inset: "16px",
                border: `3px solid rgba(205, 166, 81, 0.4)`,
              }}
            />

            {/* Holographic Strip Simulation (Security Feature) */}
            <div
              style={{
                display: "flex",
                position: "absolute",
                left: "60px",
                top: "10%",
                bottom: "10%",
                width: "10px",
                background: `linear-gradient(to bottom, transparent, rgba(205, 166, 81, 0.3), rgba(17, 38, 60, 0.1), rgba(205, 166, 81, 0.3), transparent)`,
              }}
            />

            {/* Premium Gold Corner Accents */}
            {(
              [
                { t: "30px", l: "30px", dot: { top: "40px", left: "40px" }, type: "tl" },
                { t: "30px", r: "30px", dot: { top: "40px", right: "40px" }, type: "tr" },
                { b: "30px", l: "30px", dot: { bottom: "40px", left: "40px" }, type: "bl" },
                { b: "30px", r: "30px", dot: { bottom: "40px", right: "40px" }, type: "br" },
              ]
            ).map((c, i) => {
              const s: Record<string, string | number> = {
                display: "flex", position: "absolute", width: "80px", height: "80px"
              };
              if (c.t) s.top = c.t; if (c.r) s.right = c.r; if (c.b) s.bottom = c.b; if (c.l) s.left = c.l;

              const isTop = c.type.includes('t'); const isBottom = c.type.includes('b');
              const isLeft = c.type.includes('l'); const isRight = c.type.includes('r');

              if (isTop) s.borderTop = `7px solid ${COLORS.gold}`;
              if (isBottom) s.borderBottom = `7px solid ${COLORS.gold}`;
              if (isLeft) s.borderLeft = `7px solid ${COLORS.gold}`;
              if (isRight) s.borderRight = `7px solid ${COLORS.gold}`;

              return (
                <div key={i} style={s}>
                  <div style={{
                    display: "flex", position: 'absolute', width: '13px', height: '13px',
                    backgroundColor: COLORS.gold, ...c.dot
                  }} />
                </div>
              );
            })}

            {/* ══════════════════════════════════════════
                ZONE 1 — HEADER
            ══════════════════════════════════════════ */}
            <div
              style={{
                display: "flex",
                width: "100%",
                flexDirection: "column",
                alignItems: "center",
                position: "relative",
                flexShrink: 0,
              }}
            >
              <img
                src={data.logoUrl}
                alt="Issuer Logo"
                width={1450}
                height={290}
                style={{ objectFit: "contain" }}
              />
              <div
                style={{
                  display: "flex",
                  marginTop: "20px",
                  fontSize: "30px",
                  letterSpacing: "10px",
                  textTransform: "uppercase",
                  color: COLORS.navySoft,
                  fontWeight: 600,
                  fontFamily: "sans-serif"
                }}
              >
                {data.issuerSubtitle}
              </div>
            </div>

            {/* ══════════════════════════════════════════
                ZONE 2 — BODY
            ══════════════════════════════════════════ */}
            <div
              style={{
                display: "flex",
                flexGrow: 1,
                width: "100%",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
                position: "relative",
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: "70px",
                  textTransform: "uppercase",
                  letterSpacing: "8px",
                  color: COLORS.navy,
                  fontWeight: 400,
                  lineHeight: 1.0,
                  opacity: 0.9,
                }}
              >
                Certificate of Achievement
              </div>

              {/* Elegant formal dividers */}
              <div
                style={{
                  display: "flex", width: "220px", height: "5px",
                  backgroundColor: COLORS.gold, marginTop: "40px",
                }}
              />
              <div
                style={{
                  display: "flex", width: "650px", height: "3px",
                  backgroundColor: COLORS.goldLine, marginTop: "15px", opacity: 0.5,
                }}
              />

              <div
                style={{
                  display: "flex", marginTop: "55px", fontSize: "40px",
                  color: COLORS.navySoft, letterSpacing: "2.5px",
                }}
              >
                This is to certify that
              </div>

              {/* Strict Typography Hierarchy: Premium Student Name */}
              <div
                style={{
                  display: "flex",
                  marginTop: "45px",
                  padding: "0 60px",
                  fontSize: `${nameFontSize}px`,
                  lineHeight: 1.1,
                  color: COLORS.navy,
                  fontWeight: 800,
                  fontStyle: "normal",
                  textAlign: "center",
                  maxWidth: "2800px",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  letterSpacing: "0px",
                  fontFamily: "'Cormorant Garamond', 'Times New Roman', Georgia, serif",
                }}
              >
                {data.studentName}
              </div>

              {/* Separator below name */}
              <div
                style={{
                  display: "flex", width: "850px", height: "3px",
                  backgroundColor: "rgba(26, 59, 92, 0.15)", marginTop: "45px",
                }}
              />

              <div
                style={{
                  display: "flex", marginTop: "45px", fontSize: "40px",
                  color: COLORS.navySoft, letterSpacing: "2.5px",
                }}
              >
                has successfully completed
              </div>

              {/* Course Title Container */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  marginTop: "35px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    fontSize: `${courseFontSize}px`,
                    color: COLORS.courseBlue,
                    fontWeight: 600,
                    textAlign: "center",
                    maxWidth: "2600px",
                    lineHeight: 1.2,
                    letterSpacing: "1.5px",
                    fontFamily: "'Cormorant Garamond', 'Times New Roman', Georgia, serif",
                  }}
                >
                  {data.courseName}
                </div>

                {/* Formal Underline Accent */}
                <div style={{ display: "flex", width: "480px", height: "5px", backgroundColor: COLORS.accentOrange, marginTop: "32px" }} />
              </div>

              {/* Course Description */}
              <div
                style={{
                  display: "flex",
                  marginTop: "45px",
                  maxWidth: "2000px",
                  textAlign: "center",
                  fontSize: "36px",
                  color: COLORS.navySoft,
                  lineHeight: 1.8,
                }}
              >
                {data.courseDescription}
              </div>

              <div
                style={{
                  display: "flex", marginTop: "40px", fontSize: "28px",
                  textTransform: "uppercase", letterSpacing: "6px",
                  color: COLORS.navy, fontWeight: 600,
                }}
              >
                {data.courseDuration ? `Duration: ${data.courseDuration}` : ""}
              </div>
            </div>

            {/* ══════════════════════════════════════════
                ZONE 3 — FOOTER (Institutional Style)
            ══════════════════════════════════════════ */}
            <div
              style={{
                display: "flex",
                width: "100%",
                alignItems: "flex-end",
                justifyContent: "space-between",
                position: "relative",
                flexShrink: 0,
                height: `${FOOTER_H}px`,
                minHeight: `${FOOTER_H}px`,
                paddingBottom: "35px",
              }}
            >
              {/* ── Left: Instructor Signature ── */}
              <div
                style={{
                  display: "flex", width: "33.3%", flexDirection: "column",
                  alignItems: "center", justifyContent: "flex-end", height: "100%",
                }}
              >
                {data.instructorSignatureUrl ? (
                  <img
                    src={data.instructorSignatureUrl}
                    alt="Instructor Signature"
                    width={400} height={130}
                    style={{ objectFit: "contain", opacity: 0.85 }}
                  />
                ) : (
                  <div style={{ display: "flex", width: "400px", height: "130px" }} />
                )}
                <div style={{ display: "flex", width: "500px", borderTop: `3px solid ${COLORS.navySoft}`, marginTop: "20px" }} />
                <div
                  style={{
                    display: "flex", marginTop: "20px", fontSize: "36px",
                    color: COLORS.navy, fontWeight: 600, letterSpacing: "1px",
                  }}
                >
                  {data.instructorName}
                </div>
                <div
                  style={{
                    display: "flex", alignItems: "center", marginTop: "10px", fontSize: "24px",
                    color: COLORS.navyLight, textTransform: "uppercase",
                    letterSpacing: "4px", fontWeight: 600,
                  }}
                >
                  <div style={{ display: "flex", width: 10, height: 10, backgroundColor: COLORS.accentOrange, borderRadius: 5, marginRight: 14 }}></div>
                  {data.instructorTitle}
                  <div style={{ display: "flex", width: 10, height: 10, backgroundColor: COLORS.accentOrange, borderRadius: 5, marginLeft: 14 }}></div>
                </div>
              </div>

              {/* ── Centre: Official Embossed Seal + Date ── */}
              <div
                style={{
                  display: "flex", width: "33.4%", flexDirection: "column",
                  alignItems: "center", justifyContent: "flex-end", height: "100%",
                }}
              >
                <div
                  style={{
                    display: "flex", width: "310px", height: "310px",
                    alignItems: "center", justifyContent: "center",
                    borderRadius: "999px",
                    background: `radial-gradient(circle, #ffffff 0%, ${COLORS.pageBg} 60%, ${COLORS.goldLight} 100%)`,
                    border: `7px solid ${COLORS.gold}`,
                    boxShadow: "inset 0 4px 20px rgba(205,166,81,0.4), 0 4px 10px rgba(0,0,0,0.05)",
                    position: "relative",
                  }}
                >
                  {/* Micro-text simulated rings */}
                  <div style={{ display: "flex", position: "absolute", inset: "10px", border: `3px dashed ${COLORS.gold}`, borderRadius: "999px", opacity: 0.5 }} />
                  <div style={{ display: "flex", position: "absolute", inset: "18px", border: `3px solid rgba(26,59,92,0.1)`, borderRadius: "999px" }} />
                  <img
                    src={data.sealUrl}
                    alt="Official Seal"
                    width={240} height={240}
                    style={{ objectFit: "contain" }}
                  />
                </div>

                <div
                  style={{
                    display: "flex", marginTop: "35px", fontSize: "24px",
                    color: COLORS.navySoft, textTransform: "uppercase",
                    letterSpacing: "5px", fontWeight: 600,
                  }}
                >
                  {`Issued • ${data.formattedDate}`}
                </div>
              </div>

              {/* ── Right: Director Signature ── */}
              <div
                style={{
                  display: "flex", width: "33.3%", flexDirection: "column",
                  alignItems: "center", justifyContent: "flex-end", height: "100%",
                }}
              >
                <img
                  src={data.directorSignatureUrl}
                  alt="Director Signature"
                  width={400} height={130}
                  style={{ objectFit: "contain", opacity: 0.85 }}
                />
                <div style={{ display: "flex", width: "500px", borderTop: `3px solid ${COLORS.navySoft}`, marginTop: "20px" }} />
                <div
                  style={{
                    display: "flex", marginTop: "20px", fontSize: "36px",
                    color: COLORS.navy, fontWeight: 600, letterSpacing: "1px",
                  }}
                >
                  {data.directorName}
                </div>
                <div
                  style={{
                    display: "flex", alignItems: "center", marginTop: "10px", fontSize: "24px",
                    color: COLORS.navyLight, textTransform: "uppercase",
                    letterSpacing: "4px", fontWeight: 600,
                  }}
                >
                  <div style={{ display: "flex", width: 10, height: 10, backgroundColor: COLORS.accentOrange, borderRadius: 5, marginRight: 14 }}></div>
                  {data.directorTitle}
                  <div style={{ display: "flex", width: 10, height: 10, backgroundColor: COLORS.accentOrange, borderRadius: 5, marginLeft: 14 }}></div>
                </div>
              </div>
            </div>

            {/* Absolute Micro-text Authenticity Footer */}
            <div style={{
              display: "flex", position: "absolute", bottom: "35px", left: "160px", right: "160px",
              justifyContent: "space-between", alignItems: "center",
            }}>
              <div style={{ display: "flex", fontSize: "16px", color: COLORS.navySoft, opacity: 0.85, letterSpacing: "3.5px", textTransform: "uppercase" }}>
                Verified in GyanHub records
              </div>
              <div style={{ display: "flex", fontSize: "16px", color: COLORS.navySoft, opacity: 0.85, letterSpacing: "5px", textTransform: "uppercase" }}>
                GYANHUB PVT LTD // AUTHENTIC DOCUMENT
              </div>
              <div style={{ display: "flex", fontSize: "16px", color: COLORS.navySoft, opacity: 0.85, letterSpacing: "3.5px", textTransform: "uppercase" }}>
                VER: GH-2026-X1
              </div>
            </div>

          </div>

          {/* ══════════════════════════════════════════
              TOP-LEFT: Verified QR Area
          ══════════════════════════════════════════ */}
          <div
            style={{
              display: "flex", position: "absolute", left: "115px", top: "115px",
              flexDirection: "column", alignItems: "center",
            }}
          >
            <div style={{ display: "flex", padding: "14px", backgroundColor: "#fff", border: `3px solid rgba(26,59,92,0.15)` }}>
              <img
                src={data.qrCodeDataUri}
                alt="Verification QR"
                width={260} height={260}
                style={{ objectFit: "contain" }}
              />
            </div>
            <div
              style={{
                display: "flex", marginTop: "20px", fontSize: "18px",
                letterSpacing: "2.5px", color: COLORS.navySoft,
                fontWeight: 600, textTransform: "uppercase",
              }}
            >
              Scan to Verify
            </div>
          </div>

          {/* ══════════════════════════════════════════
              TOP-RIGHT: Engraved Credential Badge
          ══════════════════════════════════════════ */}
          <div
            style={{
              display: "flex", position: "absolute", right: "115px", top: "115px",
              flexDirection: "column", alignItems: "flex-end",
              height: "290px", // Anchors exactly to the height of the QR Box bounds
              justifyContent: "flex-end", // Aligns content exactly on the lower baseline
            }}
          >
            <div
              style={{
                display: "flex", fontSize: "20px", textTransform: "uppercase",
                letterSpacing: "5px", color: COLORS.navySoft, fontWeight: 600,
              }}
            >
              {DEFAULTS.credentialLabel}
            </div>
            <div
              style={{
                display: "flex", marginTop: "10px", fontSize: "40px",
                color: COLORS.navy, fontWeight: 600, letterSpacing: "2.5px",
                fontFamily: "monospace"
              }}
            >
              {data.certCode}
            </div>
            {/* Subtle gold underline to anchor floating text */}
            <div style={{ display: "flex", width: "100px", height: "4px", backgroundColor: COLORS.gold, marginTop: "10px", opacity: 0.8 }} />
          </div>

        </div>
      </div>
    </div>
  );
}

// ─── Render, Downsize & Compress ─────────────────────────────────────────────
// Renders at full 300 DPI for crisp text, then downsizes + recompresses as
// JPEG. This is where the real file-size reduction happens — going from an
// uncompressed-ish PNG at 3508x2480 down to a well-compressed JPEG at
// OUTPUT_MAX_WIDTH typically cuts file size by 80-95% with no visible
// quality loss, since the design has a solid background and no transparency.
async function renderCertificateImage(data: CertificateTemplateData) {
  const image = new ImageResponse(CertificateTemplate(data), {
    width: CERT_WIDTH,
    height: CERT_HEIGHT,
  });
  const arrayBuffer = await image.arrayBuffer();
  const rawPng = Buffer.from(arrayBuffer);

  const compressed = await sharp(rawPng)
    .resize({ width: OUTPUT_MAX_WIDTH, withoutEnlargement: true })
    .flatten({ background: COLORS.pageBg }) // guarantees no stray alpha channel
    .webp({
      quality: WEBP_QUALITY,
      effort: 5,
    })
    .toBuffer();

  return new Uint8Array(compressed);
}

// Satori can omit unavailable remote images without throwing. Resolve and
// decode required assets first, and cache only successful, trusted responses.
const assets = new Map<string, { until: number; src: string }>();
async function embed(source: string) {
  const url = new URL(source);
  const logoOrigin = new URL(DEFAULTS.logoUrl).origin;
  const storageOrigin = new URL(DEFAULTS.sealUrl).origin;
  const isTrustedLogo = url.origin === logoOrigin && url.pathname === "/logo.png";
  const isTrustedStorage =
    url.origin === storageOrigin &&
    url.pathname.startsWith("/storage/v1/object/public/");
  if (url.username || url.password || (!isTrustedLogo && !isTrustedStorage)) {
    throw Error("Untrusted certificate asset");
  }
  const cached = assets.get(url.href);
  if (cached && cached.until > Date.now()) return cached.src;
  const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw Error("Asset unavailable");
  const bytes = Buffer.from(await response.arrayBuffer());
  const { format } = await sharp(bytes).metadata();
  if (!format || !["png", "jpeg", "webp"].includes(format)) throw Error("Unsupported asset");
  const png = await sharp(bytes, { failOn: "error" }).png().toBuffer();
  const src = "data:image/png;base64," + png.toString("base64");
  if (assets.size >= 32) assets.clear();
  assets.set(url.href, { until: Date.now() + 60000, src });
  return src;
}

async function renderVerifiedImage(data: CertificateTemplateData) {
  [data.logoUrl, data.sealUrl, data.directorSignatureUrl, data.instructorSignatureUrl] =
    await Promise.all([data.logoUrl, data.sealUrl, data.directorSignatureUrl, data.instructorSignatureUrl]
      .map(src => src ? embed(src) : ""));
  const jpeg = await renderCertificateImage(data);
  const decoded = await sharp(jpeg, { failOn: "warning" }).raw().toBuffer({ resolveWithObject: true });
  if (decoded.info.width !== OUTPUT_MAX_WIDTH ||
      decoded.info.height !== Math.round(OUTPUT_MAX_WIDTH * CERT_HEIGHT / CERT_WIDTH)) {
    throw Error("Incomplete certificate");
  }
  return jpeg;
}

export async function renderStoredCertificate(db: SupabaseClient, row: CertificateRow) {
  return renderVerifiedImage(await buildTemplateData(db, row));
}

export async function previewCertificate(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  try {
    const { searchParams } = new URL(req.url);

    const rawDate =
      searchParams.get("date") || new Date().toISOString().split("T")[0];
    const studentName = searchParams.get("name") || "Student Name";
    const studentEmail = searchParams.get("email") || "student@example.com";
    const certCode = searchParams.get("id") || "";
    const verificationUrl = buildVerificationUrl(certCode);

    const qrCodeDataUri = await QRCode.toDataURL(verificationUrl, {
      margin: 1,
      width: QR_SOURCE_WIDTH,
      color: { dark: COLORS.navy, light: "#ffffff" },
    });

    const data: CertificateTemplateData = {
      studentName,
      studentEmail,
      courseName: searchParams.get("course") || "",
      courseDescription: searchParams.get("description") || "",
      courseDuration: searchParams.get("duration") || "",
      certCode,
      formattedDate: formatDate(rawDate),
      instructorName: searchParams.get("instructor") || "",
      instructorTitle:
        searchParams.get("instructor_title") || DEFAULTS.instructorTitle,
      instructorSignatureUrl:
        searchParams.get("instructor_signature") ||
        DEFAULTS.fallbackInstructorSignatureUrl,
      directorName: DEFAULTS.directorName,
      directorTitle: DEFAULTS.directorTitle,
      directorSignatureUrl: DEFAULTS.directorSignatureUrl,
      issuerName: DEFAULTS.issuerName,
      issuerSubtitle: DEFAULTS.issuerSubtitle,
      logoUrl: DEFAULTS.logoUrl,
      sealUrl: DEFAULTS.sealUrl,
      verificationUrl,
      qrCodeDataUri,
    };

    const imageBytes = await renderVerifiedImage(data);

    return new Response(imageBytes, {
      status: 200,
      headers: {
        "Content-Type": OUTPUT_CONTENT_TYPE,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response("Failed to generate certificate image", { status: 500 });
  }
}
