import { privatePage } from "@/lib/page-metadata";
import CommandSessionMonitor from "@/lib/command-session-monitor";
import CommandLayoutShell from "@/components/registrar/CommandLayoutShell";
import "./command-theme.css";

export const metadata = privatePage("Command center");

export default function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="gh-command-theme">
      <CommandSessionMonitor />
      <CommandLayoutShell>{children}</CommandLayoutShell>
    </div>
  );
}
