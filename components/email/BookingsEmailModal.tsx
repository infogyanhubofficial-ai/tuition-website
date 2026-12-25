'use client';

import UnifiedEmailComposer from './UnifiedEmailComposer';

export type BookingsTemplateSlug =
  | 'm1_orientation_reminder'
  | 'm2_payment_reminder'
  | 'a1_booking_confirmed_due';

export interface BookingsEmailContext {
  mode: 'online' | 'physical';
  courseName?: string;
  batchId?: string;
  batchNo?: string;
  bookingStatus?: 'all' | 'confirmed' | 'pending';
  paymentStatus?: 'all' | 'fully_paid' | 'partially_paid' | 'unpaid' | 'outstanding' | 'pending_verification';
  searchQuery?: string;
  startDate?: string;
  timing?: string;
  venue?: string;
  selectedOrderIds?: string[];
  selectedLabel?: string;
  defaultTemplate?: BookingsTemplateSlug | 'orientation_schedule';
}

const BOOKINGS_TEMPLATES = [
  {
    slug: 'm1_orientation_reminder',
    title: 'Orientation',
    subtitle: 'Schedule, link, venue & calendar',
  },
  {
    slug: 'm2_payment_reminder',
    title: 'Remaining Due Payment',
    subtitle: 'Live balance + no-login pay link',
  },
  {
    slug: 'a1_booking_confirmed_due',
    title: 'A1 · Confirmed Booking',
    subtitle: 'Once per student, course & batch',
  },
];

export default function BookingsEmailModal({
  open,
  context,
  onClose,
}: {
  open: boolean;
  context: BookingsEmailContext | null;
  onClose: () => void;
}) {
  if (!open || !context) return null;

  const rawTpl = context.defaultTemplate || 'm2_payment_reminder';
  const defaultTemplate: BookingsTemplateSlug =
    rawTpl === 'orientation_schedule' ? 'm1_orientation_reminder' : rawTpl;

  return (
    <UnifiedEmailComposer
      open={open}
      onClose={onClose}
      title={`Send Email · ${context.mode === 'physical' ? 'Physical Class' : 'Online Course'} Bookings`}
      subtitle={
        context.selectedOrderIds?.length
          ? `Targeted selection: ${context.selectedLabel || `${context.selectedOrderIds.length} selected record(s)`}`
          : 'Inherits your active table filters across all server pages — review & edit every recipient and word before sending'
      }
      source="bookings"
      mode={context.mode}
      allowedTemplates={BOOKINGS_TEMPLATES}
      defaultTemplate={defaultTemplate}
      bookingsQuery={{
        mode: context.mode,
        courseFilter: context.courseName || '',
        batchId: context.batchId || '',
        batchNo: context.batchNo || '',
        bookingStatus: context.bookingStatus || 'all',
        paymentStatus: context.paymentStatus || 'all',
        selectedOrderIds: context.selectedOrderIds || [],
      }}
      initialCourseName={context.courseName || ''}
      initialBatchLabel={context.batchNo ? `Batch ${context.batchNo}` : ''}
      initialStartDate={context.startDate || ''}
      initialTiming={context.timing || '19:00'}
      initialVenue={context.venue || 'GyanHub, Near Eyeplex Mall, New Baneshwor, Kathmandu'}
    />
  );
}
