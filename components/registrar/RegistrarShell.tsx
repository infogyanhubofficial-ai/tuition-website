'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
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
  LogOut,
} from 'lucide-react';
import { CommandBrandChip } from './CommandUI';

export interface RegistrarNavItem {
  key: string;
  label: string;
  route: string;
  icon: React.ReactNode;
}

export const REGISTRAR_EMAIL_NAV_ITEM: RegistrarNavItem = {
  key: 'Email Management',
  label: 'Email Management',
  route: '/gh-command/email-management',
  icon: <Mail size={17} />,
};

export const REGISTRAR_NAV_ITEMS: RegistrarNavItem[] = [
  { key: 'Dashboard', label: 'Command Home', route: '/gh-command', icon: <LayoutDashboard size={17} /> },
  { key: 'Orders', label: 'Orders & Payments', route: '/gh-command/orders', icon: <ShoppingCart size={17} /> },
  { key: 'Batch Management', label: 'Batch Management', route: '/gh-command/batches', icon: <Layers size={17} /> },
  { key: 'Bookings', label: 'Bookings & Leads', route: '/gh-command/bookings', icon: <CalendarDays size={17} /> },
  { key: 'Certificates', label: 'Certificates', route: '/gh-command/certificate', icon: <Award size={17} /> },
  { key: 'Reviews', label: 'Reviews', route: '/gh-command/review', icon: <Star size={17} /> },
  { key: 'VAT', label: 'VAT', route: '/gh-command/tax', icon: <FileText size={17} /> },
  { key: 'CRM', label: 'CRM', route: '/gh-command/crm', icon: <Users size={17} /> },
  REGISTRAR_EMAIL_NAV_ITEM,
];

export function RegistrarShell({
  title,
  eyebrow = 'Operations',
  subtitle,
  headerRight,
  children,
}: {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch('/api/gh-command/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      router.push('/gh-command/login');
      router.refresh();
    }
  };

  const isActive = (route: string) => {
    if (route === '/gh-command') return pathname === '/gh-command';
    return pathname === route || pathname?.startsWith(`${route}/`);
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-[#F4F7FC] text-[#111827] font-sans flex flex-col md:flex-row overflow-hidden">
      {/* Mobile Header */}
      <div className="md:hidden flex items-center justify-between bg-[#1B3B8B] text-white px-4 py-2.5 shrink-0 shadow-md">
        <div className="flex items-center gap-2.5">
          <img
            src="/logo.png"
            alt="GyanHub"
            className="h-8 w-8 rounded-lg bg-white p-0.5 object-contain shrink-0"
          />
          <span className="font-bold text-sm tracking-tight truncate">GyanHub · {title}</span>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          aria-label="Open staff navigation menu"
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-white/90 hover:text-white rounded-lg hover:bg-white/10"
        >
          <Menu size={20} />
        </button>
      </div>

      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Unified Registrar Left Sidebar */}
      <aside
        className={`fixed md:static inset-y-0 left-0 z-50 w-[252px] shrink-0 bg-[#0D2350] text-white flex flex-col shadow-xl md:shadow-none transform transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="flex items-center justify-between px-4 py-4 border-b border-white/10">
          <Link href="/gh-command" className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo.png"
              alt="GyanHub"
              className="h-9 w-9 rounded-lg bg-white p-1 object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-sm font-extrabold tracking-tight leading-tight truncate">GyanHub Command</div>
              <div className="text-[11px] text-blue-200/80 truncate">Registrar Operations</div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
            className="md:hidden p-1.5 rounded-lg text-white/80 hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {REGISTRAR_NAV_ITEMS.map((item) => {
            const active = isActive(item.route);
            return (
              <Link
                key={item.key}
                href={item.route}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-[#F37021] text-white shadow-sm'
                    : 'text-blue-100/90 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-blue-100 hover:bg-white/10 transition-colors disabled:opacity-50"
          >
            <LogOut size={15} />
            <span>{loggingOut ? 'Signing out...' : 'Sign Out'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#F4F7FC]">
        <header className="bg-white border-b border-[#DCE5F7] px-4 sm:px-6 py-3.5 shrink-0">
          <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <CommandBrandChip eyebrow={eyebrow} />
              <h1 className="text-lg sm:text-xl font-extrabold text-[#1B3B8B] tracking-tight truncate">{title}</h1>
              {subtitle && <p className="text-xs text-[#5A6A85] truncate">{subtitle}</p>}
            </div>
            {headerRight && <div className="flex flex-wrap items-center gap-2 shrink-0">{headerRight}</div>}
          </div>
        </header>
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
          <div className="max-w-[1440px] mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
}
