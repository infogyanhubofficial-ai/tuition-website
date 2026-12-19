import { previewCertificate } from "@/lib/certificate-renderer";
import { startJob } from "@/lib/certificate-jobs-api";

export const runtime = "nodejs";
export const GET = previewCertificate;
export const POST = startJob;
