import { privatePage } from "@/lib/page-metadata";
import CommandSessionMonitor from "@/lib/command-session-monitor";

export const metadata = privatePage("Command center");

export default function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <CommandSessionMonitor />
      {children}
    </>
  );
}