'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Wallet,
  ShoppingCart,
  Layers,
  CalendarDays,
  Award,
  Star,
  FileText,
  Users,
  Mail,
  Menu,
  X,
} from 'lucide-react';
import { logoutCommand } from '@/lib/command-session';

interface CommandNavItem {
  key: string;
  label: string;
  route: string;
  icon: React.ReactNode;
}

const COMMAND_NAV_ITEMS: CommandNavItem[] = [
  { key: 'Accounts', label: 'ERP & Accounts', route: '/gh-command', icon: <Wallet size={17} /> },
  { key: 'Orders', label: 'Orders', route: '/gh-command/orders', icon: <ShoppingCart size={17} /> },
  { key: 'Batch Management', label: 'Batch Management', route: '/gh-command/batches', icon: <Layers size={17} /> },
  { key: 'Bookings', label: 'Bookings & Leads', route: '/gh-command/bookings', icon: <CalendarDays size={17} /> },
  { key: 'Certificates', label: 'Certificates', route: '/gh-command/certificate', icon: <Award size={17} /> },
  { key: 'Reviews', label: 'Reviews', route: '/gh-command/review', icon: <Star size={17} /> },
  { key: 'VAT', label: 'VAT', route: '/gh-command/tax', icon: <FileText size={17} /> },
  { key: 'CRM', label: 'CRM', route: '/gh-command/crm', icon: <Users size={17} /> },
  { key: 'Email Management', label: 'Email Management', route: '/gh-command/email-management', icon: <Mail size={17} /> },
];

export default function CommandLayoutShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  // Login page stays completely without the shared shell
  if (pathname === '/gh-command/login' || pathname?.startsWith('/gh-command/login/')) {
    return <>{children}</>;
  }

  const isActive = (route: string) => {
    if (route === '/gh-command') return pathname === '/gh-command';
    return pathname === route || pathname?.startsWith(`${route}/`);
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const ok = await logoutCommand();
      if (!ok) {
        router.push('/gh-command/login');
        router.refresh();
      }
    } catch {
      router.push('/gh-command/login');
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-[#F4F7FC] text-[#111827] font-sans flex flex-col md:flex-row overflow-hidden">
      {/* Mobile Top Bar (identical to main /gh-command dashboard) */}
      <div className="md:hidden flex items-center justify-between bg-[#0D2350] text-white px-4 py-2.5 shrink-0 relative z-40">
        <Link href="/gh-command" className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-[#F37021] flex items-center justify-center text-white font-bold text-xs">
            GH
          </div>
          <span className="font-bold text-sm">GyanHub Operations</span>
        </Link>
        <button
          type="button"
          aria-label="Open staff navigation menu"
          onClick={() => setIsSidebarOpen(true)}
          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-white/90 hover:text-white rounded-lg"
        >
          <Menu size={22} aria-hidden="true" />
        </button>
      </div>

      {/* Mobile Drawer Backdrop */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={() => setIsSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Fixed Desktop Sidebar / Mobile Drawer (exact main /gh-command 256px w-64 frame) */}
      <aside
        className={`fixed md:relative z-50 transform transition-transform duration-200 w-64 bg-[#0D2350] text-[#CBD5E1] flex flex-col h-full overflow-y-auto no-scrollbar border-r border-[#081736] shrink-0 ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="p-6 flex items-center justify-between gap-3">
          <Link href="/gh-command" onClick={() => setIsSidebarOpen(false)} className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-[#F37021] flex items-center justify-center text-white font-bold text-sm shrink-0">
              GH
            </div>
            <div>
              <p className="text-base font-bold text-white tracking-tight leading-tight">
                GyanHub
              </p>
              <p className="text-[11px] uppercase font-semibold tracking-wider text-[#FDBA74]">
                Operations
              </p>
            </div>
          </Link>
          <button
            type="button"
            aria-label="Close staff navigation menu"
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-white/80 hover:text-white rounded-lg"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Staff operations navigation" className="flex-1 px-3 space-y-1 mt-1 pb-8">
          {COMMAND_NAV_ITEMS.map((item) => {
            const active = isActive(item.route);
            return (
              <Link
                key={item.key}
                href={item.route}
                onClick={() => setIsSidebarOpen(false)}
                aria-current={active ? 'page' : undefined}
                className={`w-full min-h-[44px] flex items-center gap-3.5 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  active
                    ? 'bg-white/12 text-white'
                    : 'text-[#CBD5E1] hover:bg-white/8 hover:text-white'
                }`}
              >
                {active && (
                  <span
                    className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-[#F37021] rounded-r"
                    aria-hidden="true"
                  />
                )}
                <span aria-hidden="true" className="shrink-0">
                  {item.icon}
                </span>
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="px-3 pb-5 pt-3 border-t border-white/10 mt-auto">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="min-h-[44px] flex w-full items-center justify-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold text-[#FCA5A5] transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            {loggingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </aside>

      {/* Fixed-Frame Scrollable Main Content Viewport (ONLY this container scrolls) */}
      <main className="flex-1 p-3 sm:p-6 lg:p-8 h-full relative overflow-y-auto overflow-x-hidden min-w-0 bg-[#F4F7FC]">
        <div className="max-w-[1520px] mx-auto w-full min-w-0">{children}</div>
      </main>
    </div>
  );
}
