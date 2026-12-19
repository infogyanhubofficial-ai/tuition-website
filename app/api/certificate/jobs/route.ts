import { inspectJobs, controlJob } from "@/lib/certificate-jobs-api";

export const runtime = "nodejs";
export const maxDuration = 90;
export const GET = inspectJobs;
export const POST = controlJob;
