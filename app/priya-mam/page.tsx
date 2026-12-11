import { requireCommandPage } from '@/lib/command-page';
import AdmissionsClient from './AdmissionsClient';
import CommandSessionMonitor from "@/lib/command-session-monitor";

export default async function Page() {
  await requireCommandPage();
  return (
    <>
      <CommandSessionMonitor />
      <AdmissionsClient />
    </>
  );
}
