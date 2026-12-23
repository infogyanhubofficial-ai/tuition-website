BEGIN;

-- =============================================================================
-- GyanHub Centralized Email Management Foundation (Milestones 05, 06, 07, 09, 10)
-- Private tables (RLS enabled, service_role only). Global sending OFF by default.
-- =============================================================================

CREATE TABLE public.email_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_normalized text NOT NULL UNIQUE,
  display_name text,
  validity_status text NOT NULL DEFAULT 'valid'
    CHECK (validity_status IN ('valid', 'invalid', 'placeholder')),
  marketing_status text NOT NULL DEFAULT 'unknown'
    CHECK (marketing_status IN ('unknown', 'subscribed', 'unsubscribed')),
  global_suppressed boolean NOT NULL DEFAULT false,
  suppression_reason text
    CHECK (suppression_reason IS NULL OR suppression_reason IN (
      'hard_bounce', 'complaint', 'provider_block', 'manual_suppress', 'invalid_address'
    )),
  suppressed_at timestamptz,
  verification_evidence text,
  last_marketing_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX email_contacts_marketing_idx
  ON public.email_contacts (marketing_status, global_suppressed, validity_status);

CREATE TABLE public.email_contact_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.email_contacts(id) ON DELETE CASCADE,
  source_type text NOT NULL CHECK (source_type IN (
    'auth_user', 'profile', 'newsletter', 'enrollment', 'physical_lead',
    'order', 'recording_order', 'certificate', 'crm', 'contact_inquiry',
    'csv_import', 'manual_entry'
  )),
  source_record_id text NOT NULL,
  course_ref text,
  batch_ref text,
  student_name text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (contact_id, source_type, source_record_id)
);

CREATE INDEX email_contact_sources_contact_idx ON public.email_contact_sources (contact_id);
CREATE INDEX email_contact_sources_type_idx ON public.email_contact_sources (source_type, course_ref);

CREATE TABLE public.email_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id uuid NOT NULL REFERENCES public.email_contacts(id) ON DELETE CASCADE,
  purpose text NOT NULL DEFAULT 'marketing' CHECK (purpose IN ('marketing', 'transactional')),
  action text NOT NULL CHECK (action IN ('subscribed', 'unsubscribed', 'resubscribed', 'suppressed', 'unsuppressed')),
  source text NOT NULL,
  evidence text,
  wording_version text,
  actor text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX email_consents_contact_idx ON public.email_consents (contact_id, created_at DESC);

CREATE TABLE public.email_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  global_enabled boolean NOT NULL DEFAULT false,
  test_mode boolean NOT NULL DEFAULT true,
  test_allowlist text[] NOT NULL DEFAULT ARRAY['infogyanhubofficial@gmail.com'],
  from_transactional text NOT NULL DEFAULT 'GyanHub <admin@gyanhub.com.np>',
  from_marketing text NOT NULL DEFAULT 'GyanHub <info@gyanhub.com.np>',
  reply_to text NOT NULL DEFAULT 'admin@gyanhub.com.np',
  resend_daily_cap integer NOT NULL DEFAULT 90 CHECK (resend_daily_cap >= 0),
  resend_monthly_cap integer NOT NULL DEFAULT 2800 CHECK (resend_monthly_cap >= 0),
  brevo_daily_cap integer NOT NULL DEFAULT 280 CHECK (brevo_daily_cap >= 0),
  brevo_monthly_cap integer NOT NULL DEFAULT 8400 CHECK (brevo_monthly_cap >= 0),
  max_marketing_per_7d integer NOT NULL DEFAULT 2 CHECK (max_marketing_per_7d >= 0),
  payment_reminder_cooldown_hours integer NOT NULL DEFAULT 72 CHECK (payment_reminder_cooldown_hours >= 0),
  automation_cutover_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

INSERT INTO public.email_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE public.email_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('automated', 'manual_service', 'manual_marketing')),
  sender_type text NOT NULL CHECK (sender_type IN ('transactional', 'marketing')),
  language text NOT NULL DEFAULT 'en',
  subject_template text NOT NULL,
  html_template text NOT NULL,
  text_template text NOT NULL,
  variables jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (slug, version)
);

CREATE TABLE public.email_automation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_key text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  template_slug text NOT NULL,
  sender_type text NOT NULL DEFAULT 'transactional' CHECK (sender_type IN ('transactional', 'marketing')),
  enabled boolean NOT NULL DEFAULT false,
  last_triggered_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.email_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  template_slug text NOT NULL,
  category text NOT NULL CHECK (category IN ('manual_service', 'manual_marketing')),
  sender_type text NOT NULL CHECK (sender_type IN ('transactional', 'marketing')),
  subject_override text,
  html_override text,
  text_override text,
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'sending', 'paused', 'completed', 'cancelled')),
  scheduled_for timestamptz,
  timezone text NOT NULL DEFAULT 'Asia/Kathmandu',
  total_recipients integer NOT NULL DEFAULT 0,
  excluded_count integer NOT NULL DEFAULT 0,
  exclusion_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by text,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.email_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE,
  contact_id uuid REFERENCES public.email_contacts(id) ON DELETE SET NULL,
  recipient_email text NOT NULL,
  recipient_name text,
  purpose text NOT NULL CHECK (purpose IN ('transactional', 'marketing')),
  provider text NOT NULL CHECK (provider IN ('resend', 'brevo')),
  rule_key text,
  campaign_id uuid REFERENCES public.email_campaigns(id) ON DELETE SET NULL,
  template_slug text NOT NULL,
  template_version integer NOT NULL DEFAULT 1,
  priority integer NOT NULL DEFAULT 50,
  subject text NOT NULL,
  html_body text NOT NULL,
  text_body text NOT NULL,
  variables jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_event_type text,
  source_event_id text,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'sent', 'delivered', 'failed', 'dead_letter', 'cancelled', 'suppressed', 'uncertain')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 4,
  scheduled_at timestamptz NOT NULL DEFAULT now(),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid,
  lease_expires_at timestamptz,
  provider_message_id text,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX email_jobs_runnable_idx
  ON public.email_jobs (status, priority ASC, next_attempt_at ASC)
  WHERE status IN ('queued', 'processing');
CREATE INDEX email_jobs_campaign_idx ON public.email_jobs (campaign_id, status);
CREATE INDEX email_jobs_contact_idx ON public.email_jobs (contact_id, created_at DESC);
CREATE INDEX email_jobs_provider_msg_idx ON public.email_jobs (provider_message_id) WHERE provider_message_id IS NOT NULL;

CREATE TABLE public.email_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid REFERENCES public.email_jobs(id) ON DELETE SET NULL,
  provider text NOT NULL CHECK (provider IN ('resend', 'brevo')),
  provider_event_id text,
  provider_message_id text,
  event_type text NOT NULL CHECK (event_type IN (
    'attempt', 'accepted', 'delivered', 'deferred', 'soft_bounce',
    'hard_bounce', 'complaint', 'unsubscribed', 'failed', 'uncertain'
  )),
  recipient_email text,
  http_status integer,
  detail text,
  raw_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_event_id)
);

CREATE INDEX email_deliveries_job_idx ON public.email_deliveries (job_id, created_at DESC);
CREATE INDEX email_deliveries_msg_idx ON public.email_deliveries (provider_message_id) WHERE provider_message_id IS NOT NULL;

CREATE TABLE public.email_quota_usage (
  provider text NOT NULL CHECK (provider IN ('resend', 'brevo')),
  period_type text NOT NULL CHECK (period_type IN ('day', 'month')),
  period_key text NOT NULL,
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, period_type, period_key)
);

-- =============================================================================
-- Seed default automation rules (ALL DISABLED BY DEFAULT) and templates (A1-A5, M1-M8)
-- =============================================================================

INSERT INTO public.email_automation_rules (rule_key, name, description, template_slug, sender_type, enabled) VALUES
  ('A1_BOOKING_CONFIRMED_DUE', 'A1 · Confirmed Booking (Due Amount)', 'Sends once when an online or physical admission becomes Confirmed with a positive verified outstanding balance.', 'a1_booking_confirmed_due', 'transactional', false),
  ('A2_FULLY_ENROLLED', 'A2 · Fully Enrolled', 'Sends once when a confirmed admission is fully paid initially or a verified payment clears the balance.', 'a2_fully_enrolled', 'transactional', false),
  ('A3_RECORDING_PURCHASE', 'A3 · Recording / Package Purchased', 'Sends once after verified payment and confirmed authorized recording/package access.', 'a3_recording_purchase', 'transactional', false),
  ('A4_ACCOUNT_WELCOME', 'A4 · New Account Welcome', 'Sends once after first verified account creation/login after cutover.', 'a4_account_welcome', 'transactional', false),
  ('A5_CERTIFICATE_READY', 'A5 · Certificate Ready', 'Sends once after genuinely new certificate issuance with verified image upload.', 'a5_certificate_ready', 'transactional', false)
ON CONFLICT (rule_key) DO NOTHING;

INSERT INTO public.email_templates (slug, version, name, category, sender_type, language, subject_template, html_template, text_template, variables) VALUES
  (
    'a1_booking_confirmed_due', 1, 'A1 · Confirmed Booking with Due Amount', 'automated', 'transactional', 'en',
    'Your {{course_name}} booking is confirmed | GyanHub',
    '<p>Dear {{student_name}},</p><p>Your seat for <strong>{{course_name}}</strong> is confirmed.</p><ul><li><strong>Batch:</strong> {{batch_name}}</li><li><strong>Mode:</strong> {{mode}}</li><li><strong>Start Date:</strong> {{start_date}}</li>{{orientation_line_html}}<li><strong>Agreed Service Amount:</strong> NPR {{agreed_amount}}</li><li><strong>Verified Amount Received:</strong> NPR {{received_amount}}</li><li><strong>Outstanding Amount:</strong> NPR {{outstanding_amount}}</li></ul><p>{{payment_instruction}}</p><p><a href="{{activity_record_url}}">View Customer Activity Record</a> &nbsp;|&nbsp; <a href="{{pay_remaining_url}}">Pay Remaining Amount</a></p><p>Need help? WhatsApp us at 9763695665.</p><p style="font-size:12px;color:#64748b;">This is an informational record of customer activities and payment status with GyanHub. It is not a tax invoice or accounting document. For official VAT bills, please contact GyanHub Administration.</p>',
    'Dear {{student_name}},\n\nYour seat for {{course_name}} is confirmed.\nBatch: {{batch_name}}\nMode: {{mode}}\nStart Date: {{start_date}}\n{{orientation_line_text}}Agreed Service Amount: NPR {{agreed_amount}}\nVerified Amount Received: NPR {{received_amount}}\nOutstanding Amount: NPR {{outstanding_amount}}\n\n{{payment_instruction}}\n\nView Customer Activity Record: {{activity_record_url}}\nPay Remaining Amount: {{pay_remaining_url}}\n\nWhatsApp: 9763695665\n\nNote: Customer Activity Record is an informational record, not a tax invoice. Direct official VAT requests to GyanHub Administration.',
    '["student_name","course_name","batch_name","mode","start_date","orientation_line_html","orientation_line_text","agreed_amount","received_amount","outstanding_amount","payment_instruction","activity_record_url","pay_remaining_url"]'::jsonb
  ),
  (
    'a2_fully_enrolled', 1, 'A2 · Fully Enrolled', 'automated', 'transactional', 'en',
    'You are fully enrolled in {{course_name}} | GyanHub',
    '<p>Dear {{student_name}},</p><p>Your full payment has been verified and you are now <strong>fully enrolled</strong> in <strong>{{course_name}}</strong>.</p><ul><li><strong>Batch:</strong> {{batch_name}}</li><li><strong>Start Date:</strong> {{start_date}}</li><li><strong>Verified Amount Received:</strong> NPR {{received_amount}}</li></ul><p><a href="{{activity_record_url}}">View Customer Activity Record</a></p><p>{{whatsapp_guidance}}</p><p style="font-size:12px;color:#64748b;">This is an informational record of customer activities and payment status with GyanHub. It is not a tax invoice or accounting document. For official VAT bills, please contact GyanHub Administration.</p>',
    'Dear {{student_name}},\n\nYour full payment has been verified and you are fully enrolled in {{course_name}}.\nBatch: {{batch_name}}\nStart Date: {{start_date}}\nVerified Amount Received: NPR {{received_amount}}\n\nView Customer Activity Record: {{activity_record_url}}\n\n{{whatsapp_guidance}}\n\nNote: Customer Activity Record is an informational record, not a tax invoice. Direct official VAT requests to GyanHub Administration.',
    '["student_name","course_name","batch_name","start_date","received_amount","activity_record_url","whatsapp_guidance"]'::jsonb
  ),
  (
    'a3_recording_purchase', 1, 'A3 · Recording / Course Package Ready', 'automated', 'transactional', 'en',
    'Your {{recording_or_package_name}} access is ready | GyanHub',
    '<p>Dear {{student_name}},</p><p>Your verified purchase for <strong>{{recording_or_package_name}}</strong> is active and ready to watch.</p><ul><li><strong>Payment Status:</strong> Verified (NPR {{received_amount}})</li><li><strong>Access:</strong> {{access_terms}}</li></ul><p><a href="{{recordings_url}}">Open My Recordings</a> &nbsp;|&nbsp; <a href="{{activity_record_url}}">View Customer Activity Record</a></p><p>Sign in with your GyanHub student account to access your private recordings.</p>',
    'Dear {{student_name}},\n\nYour verified purchase for {{recording_or_package_name}} is active and ready.\nPayment Status: Verified (NPR {{received_amount}})\nAccess: {{access_terms}}\n\nOpen My Recordings: {{recordings_url}}\nView Customer Activity Record: {{activity_record_url}}',
    '["student_name","recording_or_package_name","received_amount","access_terms","recordings_url","activity_record_url"]'::jsonb
  ),
  (
    'a4_account_welcome', 1, 'A4 · Welcome to GyanHub', 'automated', 'transactional', 'en',
    'Welcome to GyanHub!',
    '<p>Dear {{student_name}},</p><p>Welcome to <strong>GyanHub</strong>! Your account is ready.</p><p>Explore live online classes, Kathmandu physical classes, recorded courses, and track your admissions and certificates from your dashboard.</p><p><a href="{{dashboard_url}}">Open Student Dashboard</a> &nbsp;|&nbsp; <a href="{{website_url}}">Visit GyanHub</a></p><p>{{subscription_notice}}</p><p><a href="{{preferences_url}}">Manage Email Preferences</a></p>',
    'Dear {{student_name}},\n\nWelcome to GyanHub! Your account is ready.\nStudent Dashboard: {{dashboard_url}}\nWebsite: {{website_url}}\n\n{{subscription_notice}}\nManage Email Preferences: {{preferences_url}}',
    '["student_name","dashboard_url","website_url","subscription_notice","preferences_url"]'::jsonb
  ),
  (
    'a5_certificate_ready', 1, 'A5 · Certificate Ready', 'automated', 'transactional', 'en',
    'Congratulations! Your {{course_name}} certificate is ready | GyanHub',
    '<p>Congratulations <strong>{{student_name}}</strong>!</p><p>Your GyanHub certificate for <strong>{{course_name}}</strong> is now ready.</p><ul><li><strong>Certificate Number:</strong> {{certificate_number}}</li><li><strong>Issue Date:</strong> {{issue_date}}</li></ul><p><a href="{{download_url}}">View / Download Certificate</a> &nbsp;|&nbsp; <a href="{{verify_url}}">Verify Certificate</a></p>',
    'Congratulations {{student_name}}!\n\nYour GyanHub certificate for {{course_name}} is ready.\nCertificate Number: {{certificate_number}}\nIssue Date: {{issue_date}}\n\nView / Download Certificate: {{download_url}}\nVerify Certificate: {{verify_url}}',
    '["student_name","course_name","certificate_number","issue_date","download_url","verify_url"]'::jsonb
  ),
  (
    'm1_orientation_reminder', 1, 'M1 · Orientation Day Reminder', 'manual_service', 'transactional', 'en',
    'Orientation Reminder: {{course_name}} ({{batch_name}}) | GyanHub',
    '<p>Dear {{student_name}},</p><p>This is a reminder for your upcoming <strong>{{course_name}}</strong> orientation session.</p><ul><li><strong>Batch:</strong> {{batch_name}}</li><li><strong>Mode:</strong> {{mode}}</li><li><strong>Orientation Date &amp; Time:</strong> {{orientation_datetime}}</li><li><strong>Location / Link:</strong> {{venue_or_link}}</li></ul><p>{{arrival_instructions}}</p><p>WhatsApp support: 9763695665.</p>',
    'Dear {{student_name}},\n\nOrientation Reminder for {{course_name}} ({{batch_name}}).\nMode: {{mode}}\nDate & Time: {{orientation_datetime}}\nLocation / Link: {{venue_or_link}}\n\n{{arrival_instructions}}\n\nWhatsApp: 9763695665',
    '["student_name","course_name","batch_name","mode","orientation_datetime","venue_or_link","arrival_instructions"]'::jsonb
  ),
  (
    'm2_payment_reminder', 1, 'M2 · Remaining Payment Reminder', 'manual_service', 'transactional', 'en',
    'Payment Reminder: NPR {{outstanding_amount}} due for {{course_name}} | GyanHub',
    '<p>Dear {{student_name}},</p><p>This is a friendly reminder regarding your remaining balance for <strong>{{course_name}}</strong> ({{batch_name}}).</p><ul><li><strong>Agreed Service Amount:</strong> NPR {{agreed_amount}}</li><li><strong>Verified Received:</strong> NPR {{received_amount}}</li><li><strong>Outstanding Amount:</strong> NPR {{outstanding_amount}}</li></ul><p><a href="{{activity_record_url}}">View Customer Activity Record</a> &nbsp;|&nbsp; <a href="{{pay_remaining_url}}">Pay Remaining Amount</a></p><p>If you have already paid, please ignore this reminder or reply to admin@gyanhub.com.np. WhatsApp: 9763695665.</p>',
    'Dear {{student_name}},\n\nFriendly reminder for your remaining balance on {{course_name}} ({{batch_name}}).\nAgreed Fee: NPR {{agreed_amount}}\nVerified Received: NPR {{received_amount}}\nOutstanding: NPR {{outstanding_amount}}\n\nView Activity Record: {{activity_record_url}}\nPay Remaining Amount: {{pay_remaining_url}}\n\nWhatsApp: 9763695665',
    '["student_name","course_name","batch_name","agreed_amount","received_amount","outstanding_amount","activity_record_url","pay_remaining_url"]'::jsonb
  ),
  (
    'm3_online_marketing', 1, 'M3 · Online Course Announcement', 'manual_marketing', 'marketing', 'en',
    'New Live Online Batch: {{course_name}} | GyanHub',
    '<p>Namaste {{student_name}},</p><p>Enrollment is now open for our upcoming live online batch of <strong>{{course_name}}</strong>.</p><ul><li><strong>Start Date:</strong> {{start_date}}</li><li><strong>Timing:</strong> {{timing}}</li><li><strong>Course Fee:</strong> {{fee_details}}</li></ul><p>{{offer_note}}</p><p><a href="{{booking_url}}">View Syllabus &amp; Enroll</a></p><p style="font-size:12px;color:#64748b;">You are receiving this because you opted into GyanHub course updates. <a href="{{unsubscribe_url}}">Unsubscribe</a> | <a href="{{preferences_url}}">Manage Preferences</a></p>',
    'Namaste {{student_name}},\n\nEnrollment is open for live online {{course_name}}.\nStart Date: {{start_date}}\nTiming: {{timing}}\nFee: {{fee_details}}\n{{offer_note}}\n\nEnroll: {{booking_url}}\n\nUnsubscribe: {{unsubscribe_url}}',
    '["student_name","course_name","start_date","timing","fee_details","offer_note","booking_url","unsubscribe_url","preferences_url"]'::jsonb
  ),
  (
    'm4_physical_marketing', 1, 'M4 · Physical Class Announcement', 'manual_marketing', 'marketing', 'en',
    'New Physical Class in Kathmandu: {{course_name}} | GyanHub',
    '<p>Namaste {{student_name}},</p><p>Join our upcoming in-person physical class for <strong>{{course_name}}</strong> at GyanHub.</p><ul><li><strong>Venue:</strong> {{venue}}</li><li><strong>Start Date &amp; Timing:</strong> {{start_date}} ({{timing}})</li><li><strong>Fee:</strong> {{fee_details}}</li></ul><p><a href="{{booking_url}}">Reserve Your Seat</a></p><p style="font-size:12px;color:#64748b;">You are receiving this because you opted into GyanHub course updates. <a href="{{unsubscribe_url}}">Unsubscribe</a> | <a href="{{preferences_url}}">Manage Preferences</a></p>',
    'Namaste {{student_name}},\n\nJoin our physical class for {{course_name}}.\nVenue: {{venue}}\nStart & Timing: {{start_date}} ({{timing}})\nFee: {{fee_details}}\n\nReserve: {{booking_url}}\n\nUnsubscribe: {{unsubscribe_url}}',
    '["student_name","course_name","venue","start_date","timing","fee_details","booking_url","unsubscribe_url","preferences_url"]'::jsonb
  ),
  (
    'm5_schedule_notice', 1, 'M5 · Class Cancellation / Reschedule Notice', 'manual_service', 'transactional', 'en',
    'Schedule Update: {{course_name}} ({{batch_name}}) | GyanHub',
    '<p>Dear {{student_name}},</p><p>Please note an important schedule update for <strong>{{course_name}}</strong> ({{batch_name}}):</p><p>{{notice_body}}</p><p>WhatsApp support: 9763695665.</p>',
    'Dear {{student_name}},\n\nSchedule update for {{course_name}} ({{batch_name}}):\n{{notice_body}}\n\nWhatsApp: 9763695665',
    '["student_name","course_name","batch_name","notice_body"]'::jsonb
  ),
  (
    'm6_course_feedback', 1, 'M6 · Course Feedback Request', 'manual_marketing', 'marketing', 'en',
    'Share your feedback on {{course_name}} | GyanHub',
    '<p>Dear {{student_name}},</p><p>Thank you for learning with GyanHub in <strong>{{course_name}}</strong>. We would value your honest feedback.</p><p><a href="{{feedback_url}}">Submit Course Review</a></p><p style="font-size:12px;color:#64748b;"><a href="{{unsubscribe_url}}">Unsubscribe from optional emails</a></p>',
    'Dear {{student_name}},\n\nThank you for learning with GyanHub in {{course_name}}. Share your feedback: {{feedback_url}}\n\nUnsubscribe: {{unsubscribe_url}}',
    '["student_name","course_name","feedback_url","unsubscribe_url"]'::jsonb
  ),
  (
    'm7_general_announcement', 1, 'M7 · General Announcement', 'manual_marketing', 'marketing', 'en',
    '{{announcement_title}} | GyanHub',
    '<p>Namaste {{student_name}},</p><p>{{announcement_body}}</p><p><a href="{{cta_url}}">{{cta_label}}</a></p><p style="font-size:12px;color:#64748b;"><a href="{{unsubscribe_url}}">Unsubscribe</a> | <a href="{{preferences_url}}">Manage Preferences</a></p>',
    'Namaste {{student_name}},\n\n{{announcement_body}}\n\n{{cta_label}}: {{cta_url}}\n\nUnsubscribe: {{unsubscribe_url}}',
    '["student_name","announcement_title","announcement_body","cta_label","cta_url","unsubscribe_url","preferences_url"]'::jsonb
  )
ON CONFLICT (slug, version) DO NOTHING;

-- =============================================================================
-- Atomic RPCs (service_role only, hardened search_path)
-- =============================================================================

CREATE FUNCTION public.claim_email_jobs(
  p_limit integer,
  p_lease_token uuid,
  p_lease_seconds integer DEFAULT 120
) RETURNS SETOF public.email_jobs
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN QUERY
  WITH candidates AS (
    SELECT id
    FROM public.email_jobs
    WHERE (
      status = 'queued'
      AND scheduled_at <= now()
      AND next_attempt_at <= now()
    ) OR (
      status = 'processing'
      AND lease_expires_at IS NOT NULL
      AND lease_expires_at < now()
    )
    ORDER BY priority ASC, next_attempt_at ASC, created_at ASC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 10), 50))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.email_jobs j
  SET
    status = 'processing',
    lease_token = p_lease_token,
    lease_expires_at = now() + make_interval(secs => GREATEST(30, LEAST(COALESCE(p_lease_seconds, 120), 600))),
    attempts = j.attempts + 1,
    updated_at = now()
  FROM candidates c
  WHERE j.id = c.id
  RETURNING j.*;
END $$;

CREATE FUNCTION public.reserve_email_quota(
  p_provider text,
  p_day_key text,
  p_month_key text,
  p_daily_cap integer,
  p_monthly_cap integer
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_day integer;
  v_month integer;
BEGIN
  IF p_daily_cap <= 0 OR p_monthly_cap <= 0 THEN
    RETURN false;
  END IF;

  INSERT INTO public.email_quota_usage (provider, period_type, period_key, used_count)
  VALUES (p_provider, 'day', p_day_key, 0), (p_provider, 'month', p_month_key, 0)
  ON CONFLICT (provider, period_type, period_key) DO NOTHING;

  SELECT used_count INTO v_day
  FROM public.email_quota_usage
  WHERE provider = p_provider AND period_type = 'day' AND period_key = p_day_key
  FOR UPDATE;

  SELECT used_count INTO v_month
  FROM public.email_quota_usage
  WHERE provider = p_provider AND period_type = 'month' AND period_key = p_month_key
  FOR UPDATE;

  IF v_day >= p_daily_cap OR v_month >= p_monthly_cap THEN
    RETURN false;
  END IF;

  UPDATE public.email_quota_usage
  SET used_count = used_count + 1, updated_at = now()
  WHERE (provider = p_provider AND period_type = 'day' AND period_key = p_day_key)
     OR (provider = p_provider AND period_type = 'month' AND period_key = p_month_key);

  RETURN true;
END $$;

CREATE FUNCTION public.suppress_contact_and_cancel_marketing(
  p_contact_id uuid,
  p_action text,
  p_reason text,
  p_source text,
  p_evidence text,
  p_actor text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cancelled integer := 0;
BEGIN
  IF p_action = 'unsubscribed' THEN
    UPDATE public.email_contacts
    SET marketing_status = 'unsubscribed', updated_at = now()
    WHERE id = p_contact_id;
  ELSIF p_action = 'suppressed' THEN
    UPDATE public.email_contacts
    SET global_suppressed = true,
        suppression_reason = COALESCE(p_reason, 'manual_suppress'),
        suppressed_at = now(),
        marketing_status = 'unsubscribed',
        updated_at = now()
    WHERE id = p_contact_id;
  ELSE
    RAISE EXCEPTION 'Unsupported suppression action: %', p_action;
  END IF;

  INSERT INTO public.email_consents (contact_id, purpose, action, source, evidence, actor)
  VALUES (p_contact_id, 'marketing', p_action, p_source, p_evidence, p_actor);

  UPDATE public.email_jobs
  SET status = 'suppressed',
      last_error = 'Suppressed before send (' || p_action || ')',
      updated_at = now()
  WHERE contact_id = p_contact_id
    AND status = 'queued'
    AND (p_action = 'suppressed' OR purpose = 'marketing');

  GET DIAGNOSTICS v_cancelled = ROW_COUNT;
  RETURN v_cancelled;
END $$;

-- =============================================================================
-- Row Level Security: Private tables, service_role only
-- =============================================================================

ALTER TABLE public.email_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_contact_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_automation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_quota_usage ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.email_contacts,
  public.email_contact_sources,
  public.email_consents,
  public.email_settings,
  public.email_templates,
  public.email_automation_rules,
  public.email_campaigns,
  public.email_jobs,
  public.email_deliveries,
  public.email_quota_usage
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE
  public.email_contacts,
  public.email_contact_sources,
  public.email_consents,
  public.email_settings,
  public.email_templates,
  public.email_automation_rules,
  public.email_campaigns,
  public.email_jobs,
  public.email_deliveries,
  public.email_quota_usage
TO service_role;

REVOKE ALL ON FUNCTION
  public.claim_email_jobs(integer, uuid, integer),
  public.reserve_email_quota(text, text, text, integer, integer),
  public.suppress_contact_and_cancel_marketing(uuid, text, text, text, text, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.claim_email_jobs(integer, uuid, integer),
  public.reserve_email_quota(text, text, text, integer, integer),
  public.suppress_contact_and_cancel_marketing(uuid, text, text, text, text, text)
TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
