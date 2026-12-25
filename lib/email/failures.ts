/**
 * Plain-language failure classifier, recommended next steps, and server-side
 * recorder for ALL email failures across GyanHub.
 *
 * NOTE: Emails deferred solely because today's free quota is full are "Delayed"
 * (NOT failed) and must NEVER be recorded in email_failures.
 */

export type EmailFailureStage =
  | 'validation'
  | 'server_error'
  | 'network_error'
  | 'quota_exhausted'
  | 'provider_rejected'
  | 'bounced'
  | 'complained'
  | 'suppressed'
  | 'scheduler_failure'
  | 'sweep_failure'
  | 'gmail_sync_failure'
  | 'uncertain';

export interface PlainFailureExplanation {
  stage: EmailFailureStage;
  plainReason: string;
  recommendedAction: string;
  isUncertain: boolean;
}

export function isQuotaDelayedError(rawError: string | null | undefined): boolean {
  const s = String(rawError || '').toLowerCase();
  return s.includes('deferred:') && s.includes('cap reached');
}

export function explainEmailFailure(input: {
  stage?: EmailFailureStage;
  rawError?: string | null;
  status?: string | null;
  provider?: string | null;
}): PlainFailureExplanation {
  const raw = String(input.rawError || '').trim();
  const low = raw.toLowerCase();
  const status = String(input.status || '').toLowerCase();

  if (input.stage === 'uncertain' || status === 'uncertain' || low.includes('uncertain') || low.includes('abort')) {
    return {
      stage: 'uncertain',
      plainReason: 'Connection timed out while sending — the email may have been sent already.',
      recommendedAction: 'May have been sent, check before retrying. Check Resend/Brevo logs or Sent Emails before clicking Retry.',
      isUncertain: true,
    };
  }

  if (input.stage === 'gmail_sync_failure' || low.includes('imap') || low.includes('gmail_imap')) {
    return {
      stage: 'gmail_sync_failure',
      plainReason: raw.includes('Authentication') || low.includes('auth') || low.includes('invalid credentials')
        ? 'Gmail IMAP sign-in was rejected by Google.'
        : `Gmail Inbox sync could not complete (${raw.slice(0, 140) || 'connection error'}).`,
      recommendedAction: 'Verify GMAIL_IMAP_PASSWORD in Vercel Environment Variables is a valid 16-character Google App Password for infogyanhubofficial@gmail.com, then click Refresh Inbox.',
      isUncertain: false,
    };
  }

  if (input.stage === 'bounced' || status === 'bounced' || low.includes('bounce')) {
    return {
      stage: 'bounced',
      plainReason: 'The recipient’s mailbox rejected this email address (bounce).',
      recommendedAction: 'Confirm the correct email address with the student, then use "Edit Address & Retry".',
      isUncertain: false,
    };
  }

  if (input.stage === 'complained' || status === 'complained' || low.includes('complaint') || low.includes('spam')) {
    return {
      stage: 'complained',
      plainReason: 'The recipient marked an earlier GyanHub email as spam.',
      recommendedAction: 'Do not send marketing emails to this address. Contact the student via WhatsApp if urgent.',
      isUncertain: false,
    };
  }

  if (input.stage === 'validation' || low.includes('invalid') || low.includes('missing email')) {
    return {
      stage: 'validation',
      plainReason: 'The email address is missing, malformed, or a placeholder address.',
      recommendedAction: 'Fix the student’s email address using "Edit Address & Retry".',
      isUncertain: false,
    };
  }

  if (input.stage === 'suppressed' || status === 'suppressed' || low.includes('suppressed') || low.includes('allowlist') || low.includes('unsubscribed') || low.includes('no_marketing_consent')) {
    return {
      stage: 'suppressed',
      plainReason: low.includes('allowlist')
        ? 'Blocked because Test Mode allowlist is ON.'
        : low.includes('unsubscribed') || low.includes('marketing')
        ? 'Recipient has not opted in or unsubscribed from marketing emails.'
        : `Recipient is suppressed or ineligible to receive this email${raw ? ` (${raw.slice(0, 140)})` : ''}.`,
      recommendedAction: low.includes('allowlist')
        ? 'Turn off Test Mode in Settings when ready for live sending, or add the address to the allowlist.'
        : 'Review contact status in Contacts or check booking eligibility before retrying.',
      isUncertain: false,
    };
  }

  if (input.stage === 'quota_exhausted' || low.includes('429') || low.includes('quota') || low.includes('rate limit')) {
    return {
      stage: 'quota_exhausted',
      plainReason: `The ${input.provider || 'email'} provider daily or rate limit was reached.`,
      recommendedAction: 'Wait until the next quota reset (5:45 AM Nepal Time) and click Retry.',
      isUncertain: false,
    };
  }

  if (input.stage === 'scheduler_failure' || input.stage === 'sweep_failure') {
    return {
      stage: input.stage,
      plainReason: `Background email worker failed while processing the queue (${raw.slice(0, 140) || 'server error'}).`,
      recommendedAction: 'Check Vercel logs and click Retry or Run Sweep once the issue is cleared.',
      isUncertain: false,
    };
  }

  if (input.stage === 'network_error' || low.includes('network') || low.includes('fetch') || low.includes('econn')) {
    return {
      stage: 'network_error',
      plainReason: 'Network error prevented reaching the email service.',
      recommendedAction: 'Click Retry to send again once connectivity is stable.',
      isUncertain: false,
    };
  }

  if (input.stage === 'provider_rejected' || low.includes('resend') || low.includes('brevo') || low.includes('403') || low.includes('401') || low.includes('422')) {
    return {
      stage: 'provider_rejected',
      plainReason: `Email provider rejected the message: ${raw.slice(0, 160) || 'rejected by provider'}.`,
      recommendedAction: 'Check the sender address, API key, or recipient email, then click Retry.',
      isUncertain: false,
    };
  }

  return {
    stage: input.stage || 'server_error',
    plainReason: raw ? `Sending failed: ${raw.slice(0, 180)}` : 'An unexpected server error occurred while sending.',
    recommendedAction: 'Review the email details and click Retry, or Mark as Resolved if no longer needed.',
    isUncertain: false,
  };
}

export function formatSourcePageLabel(sourceEventType?: string | null, ruleKey?: string | null, initiatedBy?: string | null): string {
  if (ruleKey) return `Automation (${ruleKey})`;
  const src = String(sourceEventType || '').toLowerCase();
  if (src.includes('inbox_reply')) return 'Inbox Reply';
  if (src.includes('gmail_sync')) return 'Gmail Inbox Sync';
  if (src.includes('sweep') || src.includes('scheduler')) return 'Scheduler / Sweep';
  if (src.includes('physical') || src.includes('bookings_physical')) return 'Bookings & Leads (Physical)';
  if (src.includes('bookings')) return 'Bookings & Leads';
  if (src.includes('crm')) return 'CRM';
  if (src.includes('certificates')) return 'Certificates';
  if (src.includes('campaign')) return 'Email Management (Campaign)';
  if (initiatedBy && initiatedBy.trim()) return initiatedBy.trim();
  return 'Email Management';
}
