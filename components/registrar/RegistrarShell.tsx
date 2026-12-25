'use client';

import React from 'react';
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
} from 'lucide-react';
import { CommandPageHeader } from './CommandUI';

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
  { key: 'Dashboard', label: 'ERP & Accounts', route: '/gh-command', icon: <LayoutDashboard size={17} /> },
  { key: 'Orders', label: 'Orders', route: '/gh-command/orders', icon: <ShoppingCart size={17} /> },
  { key: 'Batch Management', label: 'Batch Management', route: '/gh-command/batches', icon: <Layers size={17} /> },
  { key: 'Bookings', label: 'Bookings & Leads', route: '/gh-command/bookings', icon: <CalendarDays size={17} /> },
  { key: 'Certificates', label: 'Certificates', route: '/gh-command/certificate', icon: <Award size={17} /> },
  { key: 'Reviews', label: 'Reviews', route: '/gh-command/review', icon: <Star size={17} /> },
  { key: 'VAT', label: 'VAT', route: '/gh-command/tax', icon: <FileText size={17} /> },
  { key: 'CRM', label: 'CRM', route: '/gh-command/crm', icon: <Users size={17} /> },
  REGISTRAR_EMAIL_NAV_ITEM,
];

/**
 * Lightweight page content header wrapper used inside the shared CommandLayoutShell
 * mounted by app/gh-command/layout.tsx (no duplicated sidebar or fixed viewport).
 */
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
  return (
    <div className="space-y-5 min-w-0">
      <CommandPageHeader
        eyebrow={eyebrow}
        title={title}
        subtitle={subtitle}
        actions={headerRight}
      />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
