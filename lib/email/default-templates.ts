import type { BadgeTone } from './design-system';

const FONEPAY_QR_PREVIEW_URL =
  'https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/GyanHubQR.jpeg';
const FONEPAY_QR_DOWNLOAD_URL =
  'https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/GyanHubQR.jpeg?download=GyanHubQR.jpeg';

export interface DefaultTemplateSpec {
  slug: string;
  name: string;
  category: 'automated' | 'manual_service' | 'manual_marketing';
  sender_type: 'transactional' | 'marketing';
  badgeText: string;
  badgeTone: BadgeTone;
  includeActivityDisclaimer: boolean;
  preheader_template: string;
  subject_template: string;
  html_template: string;
  text_template: string;
  required_variables: string[];
  sample_variables: Record<string, string>;
}

const SITE = 'https://www.gyanhub.com.np';

export const DEFAULT_EMAIL_TEMPLATES: DefaultTemplateSpec[] = [
  {
    slug: 'a1_booking_confirmed_due',
    name: 'A1 · Confirmed Booking (Payment Remaining)',
    category: 'automated',
    sender_type: 'transactional',
    badgeText: 'Booking Confirmed',
    badgeTone: 'navy',
    includeActivityDisclaimer: true,
    preheader_template: 'Your seat for {{course_name}} is confirmed. Remaining balance: NPR {{outstanding_amount}}.',
    subject_template: 'Your {{course_name}} booking is confirmed | GyanHub',
    html_template: `
<h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;color:#12326B;" class="gh-ink">Your seat is confirmed!</h1>
<p style="margin:0 0 16px 0;">Dear <strong>{{student_name}}</strong>,</p>
<p style="margin:0 0 18px 0;">Great news — your booking for <strong>{{course_name}}</strong> has been confirmed by GyanHub. Here are your verified admission and payment details:</p>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;border:1px solid #DCE3ED;border-radius:12px;margin-bottom:18px;" class="gh-subcard">
  <tr>
    <td style="padding:16px 18px;font-size:14px;line-height:1.6;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#5B6472;margin-bottom:8px;" class="gh-muted">Admission Details</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;">
        <tr><td style="padding:4px 0;color:#5B6472;width:42%;" class="gh-muted">Course</td><td style="padding:4px 0;font-weight:700;color:#111827;" class="gh-ink">{{course_name}}</td></tr>
        <tr><td style="padding:4px 0;color:#5B6472;" class="gh-muted">Batch</td><td style="padding:4px 0;font-weight:600;color:#111827;" class="gh-ink">{{batch_name}}</td></tr>
        <tr><td style="padding:4px 0;color:#5B6472;" class="gh-muted">Learning Mode</td><td style="padding:4px 0;font-weight:600;color:#111827;" class="gh-ink">{{mode}}</td></tr>
        <tr><td style="padding:4px 0;color:#5B6472;" class="gh-muted">Start Date</td><td style="padding:4px 0;font-weight:600;color:#111827;" class="gh-ink">{{start_date}}</td></tr>
        {{orientation_line_html}}
      </table>
    </td>
  </tr>
</table>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FFF7ED;border:1px solid #FED7AA;border-radius:12px;margin-bottom:20px;" class="gh-subcard">
  <tr>
    <td style="padding:16px 18px;font-size:14px;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#C2410C;margin-bottom:8px;">Payment Summary</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;">
        <tr><td style="padding:4px 0;color:#5B6472;" class="gh-muted">Agreed Service Amount</td><td align="right" style="padding:4px 0;font-weight:600;color:#111827;" class="gh-ink">NPR {{agreed_amount}}</td></tr>
        <tr><td style="padding:4px 0;color:#5B6472;" class="gh-muted">Verified Amount Received</td><td align="right" style="padding:4px 0;font-weight:600;color:#166534;">NPR {{received_amount}}</td></tr>
        <tr><td style="padding:8px 0 2px 0;border-top:1px solid #FED7AA;font-weight:700;color:#111827;" class="gh-ink">Outstanding Balance</td><td align="right" style="padding:8px 0 2px 0;border-top:1px solid #FED7AA;font-size:17px;font-weight:800;color:#C2410C;">NPR {{outstanding_amount}}</td></tr>
      </table>
    </td>
  </tr>
</table>

<p style="margin:0 0 20px 0;font-size:14px;color:#334155;" class="gh-muted">{{payment_instruction}}</p>

<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px 0;">
  <tr>
    <td>
      <a href="{{pay_remaining_url}}" class="gh-btn" style="display:inline-block;padding:13px 24px;background-color:#F26B1D;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;">
        Pay Remaining NPR {{outstanding_amount}}
      </a>
    </td>
  </tr>
</table>
<p style="margin:0;font-size:13.5px;">
  Or view your full payment history: <a href="{{activity_record_url}}" style="color:#12326B;font-weight:600;text-decoration:underline;" class="gh-link">Open Customer Activity Record &rarr;</a>
</p>`.trim(),
    text_template: `Dear {{student_name}},\n\nYour seat for {{course_name}} is confirmed!\n\nAdmission Details:\n- Course: {{course_name}}\n- Batch: {{batch_name}}\n- Mode: {{mode}}\n- Start Date: {{start_date}}\n{{orientation_line_text}}\nPayment Summary:\n- Agreed Service Amount: NPR {{agreed_amount}}\n- Verified Amount Received: NPR {{received_amount}}\n- Outstanding Balance: NPR {{outstanding_amount}}\n\n{{payment_instruction}}\n\nPay Remaining Amount (NPR {{outstanding_amount}}): {{pay_remaining_url}}\nView Customer Activity Record: {{activity_record_url}}`,
    required_variables: ['student_name', 'course_name', 'batch_name', 'mode', 'start_date', 'agreed_amount', 'received_amount', 'outstanding_amount', 'payment_instruction', 'activity_record_url', 'pay_remaining_url'],
    sample_variables: {
      student_name: 'Aarav Sharma',
      course_name: 'Civil Engineering License Preparation',
      batch_name: 'Batch 12',
      mode: 'Live Online',
      start_date: '2026-12-28',
      orientation_line_html: '<tr><td style="padding:4px 0;color:#5B6472;">Orientation</td><td style="padding:4px 0;font-weight:600;color:#111827;">2026-12-27 · 7:00 PM NPT</td></tr>',
      orientation_line_text: '- Orientation: 2026-12-27 · 7:00 PM NPT\n',
      agreed_amount: '15,000',
      received_amount: '5,000',
      outstanding_amount: '10,000',
      payment_instruction: 'You may complete your remaining payment of NPR 10,000 after the orientation session using the secure button below.',
      activity_record_url: `${SITE}/dashboard`,
      pay_remaining_url: `${SITE}/order`,
    },
  },
  {
    slug: 'a2_fully_enrolled',
    name: 'A2 · Fully Enrolled',
    category: 'automated',
    sender_type: 'transactional',
    badgeText: 'Fully Enrolled',
    badgeTone: 'green',
    includeActivityDisclaimer: true,
    preheader_template: 'Full payment verified! You are officially enrolled in {{course_name}} ({{batch_name}}).',
    subject_template: 'You are fully enrolled in {{course_name}} | GyanHub',
    html_template: `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#DCFCE7;border:1px solid #BBF7D0;border-radius:12px;margin-bottom:18px;">
  <tr>
    <td style="padding:14px 18px;font-size:14px;font-weight:700;color:#166534;">
      &#10003; Full Payment Verified &mdash; Enrollment Complete
    </td>
  </tr>
</table>

<h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;color:#12326B;" class="gh-ink">Welcome aboard, {{student_name}}!</h1>
<p style="margin:0 0 18px 0;">Your full payment has been verified and you are now <strong>officially enrolled</strong> in <strong>{{course_name}}</strong>.</p>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;border:1px solid #DCE3ED;border-radius:12px;margin-bottom:18px;" class="gh-subcard">
  <tr>
    <td style="padding:16px 18px;font-size:14px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;">
        <tr><td style="padding:5px 0;color:#5B6472;width:44%;" class="gh-muted">Course</td><td style="padding:5px 0;font-weight:700;color:#111827;" class="gh-ink">{{course_name}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Batch</td><td style="padding:5px 0;font-weight:600;color:#111827;" class="gh-ink">{{batch_name}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Start Date</td><td style="padding:5px 0;font-weight:600;color:#111827;" class="gh-ink">{{start_date}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Verified Payment</td><td style="padding:5px 0;font-weight:700;color:#166534;">NPR {{received_amount}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Outstanding Balance</td><td style="padding:5px 0;font-weight:700;color:#166534;">NPR 0 (Settled)</td></tr>
      </table>
    </td>
  </tr>
</table>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#EEF4FD;border-left:4px solid #12326B;border-radius:8px;margin-bottom:20px;" class="gh-subcard">
  <tr>
    <td style="padding:14px 16px;font-size:14px;line-height:1.6;color:#111827;" class="gh-ink">
      <strong>Official WhatsApp Group:</strong><br/>
      {{whatsapp_guidance}}
    </td>
  </tr>
</table>

<table role="presentation" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td>
      <a href="{{activity_record_url}}" class="gh-btn" style="display:inline-block;padding:13px 24px;background-color:#12326B;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;">
        View Customer Activity Record
      </a>
    </td>
  </tr>
</table>`.trim(),
    text_template: `Dear {{student_name}},\n\nFull payment verified — you are officially enrolled in {{course_name}}!\n\n- Course: {{course_name}}\n- Batch: {{batch_name}}\n- Start Date: {{start_date}}\n- Verified Payment: NPR {{received_amount}}\n- Outstanding Balance: NPR 0 (Settled)\n\nOfficial WhatsApp Group:\n{{whatsapp_guidance}}\n\nView Customer Activity Record: {{activity_record_url}}`,
    required_variables: ['student_name', 'course_name', 'batch_name', 'start_date', 'received_amount', 'activity_record_url', 'whatsapp_guidance'],
    sample_variables: {
      student_name: 'Aarav Sharma',
      course_name: 'Civil Engineering License Preparation',
      batch_name: 'Batch 12',
      start_date: '2026-12-28',
      received_amount: '15,000',
      activity_record_url: `${SITE}/dashboard`,
      whatsapp_guidance: 'If you have not been added to the official WhatsApp group within 24 hours of the course start date, please WhatsApp us at +977 9763695665.',
    },
  },
  {
    slug: 'a3_recording_purchase',
    name: 'A3 · Recording / Course Package Ready',
    category: 'automated',
    sender_type: 'transactional',
    badgeText: 'Access Ready',
    badgeTone: 'green',
    includeActivityDisclaimer: true,
    preheader_template: 'Your {{recording_or_package_name}} recording access is unlocked and ready to watch.',
    subject_template: 'Your {{recording_or_package_name}} access is ready | GyanHub',
    html_template: `
<h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;color:#12326B;" class="gh-ink">Your recordings are ready to watch!</h1>
<p style="margin:0 0 16px 0;">Dear <strong>{{student_name}}</strong>,</p>
<p style="margin:0 0 18px 0;">Thank you for your purchase. Your verified access to <strong>{{recording_or_package_name}}</strong> is now active in your Student Dashboard.</p>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;border:1px solid #DCE3ED;border-radius:12px;margin-bottom:18px;" class="gh-subcard">
  <tr>
    <td style="padding:16px 18px;font-size:14px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;">
        <tr><td style="padding:5px 0;color:#5B6472;width:42%;" class="gh-muted">Course / Bundle</td><td style="padding:5px 0;font-weight:700;color:#111827;" class="gh-ink">{{recording_or_package_name}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Payment Status</td><td style="padding:5px 0;font-weight:700;color:#166534;">Verified (NPR {{received_amount}})</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Access Status</td><td style="padding:5px 0;font-weight:600;color:#111827;" class="gh-ink">{{access_terms}}</td></tr>
      </table>
    </td>
  </tr>
</table>

<p style="margin:0 0 18px 0;font-size:14px;color:#334155;" class="gh-muted">
  Sign in with your GyanHub student account to stream lectures anytime at your own pace and revise whenever you need.
</p>

<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px 0;">
  <tr>
    <td>
      <a href="{{recordings_url}}" class="gh-btn" style="display:inline-block;padding:13px 24px;background-color:#F26B1D;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;">
        Start Learning Now &rarr;
      </a>
    </td>
  </tr>
</table>
<p style="margin:0;font-size:13.5px;">
  <a href="{{activity_record_url}}" style="color:#12326B;font-weight:600;text-decoration:underline;" class="gh-link">View Customer Activity Record</a>
</p>`.trim(),
    text_template: `Dear {{student_name}},\n\nYour purchase for {{recording_or_package_name}} is verified and ready to watch!\n\n- Course / Bundle: {{recording_or_package_name}}\n- Payment Status: Verified (NPR {{received_amount}})\n- Access: {{access_terms}}\n\nStart Learning: {{recordings_url}}\nView Customer Activity Record: {{activity_record_url}}`,
    required_variables: ['student_name', 'recording_or_package_name', 'received_amount', 'access_terms', 'recordings_url', 'activity_record_url'],
    sample_variables: {
      student_name: 'Aarav Sharma',
      recording_or_package_name: 'AutoCAD + Revit BIM Recorded Bundle',
      received_amount: '6,500',
      access_terms: 'Active in your GyanHub Student Dashboard',
      recordings_url: `${SITE}/dashboard`,
      activity_record_url: `${SITE}/dashboard`,
    },
  },
  {
    slug: 'a4_account_welcome',
    name: 'A4 · Welcome to GyanHub',
    category: 'automated',
    sender_type: 'transactional',
    badgeText: 'Welcome',
    badgeTone: 'navy',
    includeActivityDisclaimer: false,
    preheader_template: 'Welcome to GyanHub! Explore live online classes, Kathmandu physical classes, and recorded courses.',
    subject_template: 'Welcome to GyanHub — Learn Today, Lead Tomorrow',
    html_template: `
<h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;color:#12326B;" class="gh-ink">Welcome to GyanHub, {{student_name}}!</h1>
<p style="margin:0 0 18px 0;">Your GyanHub learner account is ready. Whether you are preparing for engineering licenses, building practical software skills, or advancing your career, you can manage everything from one dashboard.</p>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;border:1px solid #DCE3ED;border-radius:12px;margin-bottom:20px;" class="gh-subcard">
  <tr>
    <td style="padding:16px 18px;font-size:14px;line-height:1.65;">
      <div style="font-weight:700;color:#12326B;margin-bottom:8px;" class="gh-ink">What you can explore on GyanHub:</div>
      <ul style="margin:0;padding-left:18px;color:#334155;" class="gh-muted">
        <li style="margin-bottom:5px;"><strong style="color:#111827;" class="gh-ink">Live Online Courses:</strong> Interactive evening batches with recordings &amp; mentors.</li>
        <li style="margin-bottom:5px;"><strong style="color:#111827;" class="gh-ink">Kathmandu Physical Classes:</strong> Hands-on in-person training at New Baneshwor.</li>
        <li><strong style="color:#111827;" class="gh-ink">Recorded Courses &amp; Certificates:</strong> Learn on your schedule and verify credentials anytime.</li>
      </ul>
    </td>
  </tr>
</table>

<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px 0;">
  <tr>
    <td>
      <a href="{{dashboard_url}}" class="gh-btn" style="display:inline-block;padding:13px 24px;background-color:#12326B;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;">
        Open Student Dashboard
      </a>
    </td>
  </tr>
</table>

<p style="margin:0 0 8px 0;font-size:13.5px;color:#5B6472;" class="gh-muted">{{subscription_notice}}</p>
<p style="margin:0;font-size:13px;">
  <a href="{{preferences_url}}" style="color:#12326B;font-weight:600;text-decoration:underline;" class="gh-link">Manage Email Preferences</a>
  &nbsp;&middot;&nbsp;
  <a href="{{website_url}}" style="color:#12326B;text-decoration:underline;" class="gh-link">Browse Courses</a>
</p>`.trim(),
    text_template: `Welcome to GyanHub, {{student_name}}!\n\nYour learner account is ready. Explore:\n- Live Online Courses\n- Kathmandu Physical Classes (New Baneshwor)\n- Recorded Courses & Verifiable Certificates\n\nOpen Student Dashboard: {{dashboard_url}}\nBrowse Courses: {{website_url}}\n\n{{subscription_notice}}\nManage Email Preferences: {{preferences_url}}`,
    required_variables: ['student_name', 'dashboard_url', 'website_url', 'subscription_notice', 'preferences_url'],
    sample_variables: {
      student_name: 'Aarav Sharma',
      dashboard_url: `${SITE}/dashboard`,
      website_url: SITE,
      subscription_notice: 'Want upcoming batch dates and early-bird offers? You can opt in anytime from your email preferences below.',
      preferences_url: `${SITE}/email-preferences`,
    },
  },
  {
    slug: 'a5_certificate_ready',
    name: 'A5 · Certificate Ready',
    category: 'automated',
    sender_type: 'transactional',
    badgeText: 'Certificate Issued',
    badgeTone: 'gold',
    includeActivityDisclaimer: false,
    preheader_template: 'Congratulations {{student_name}}! Your {{course_name}} certificate ({{certificate_number}}) is ready to download and add to LinkedIn.',
    subject_template: 'Congratulations! Your {{course_name}} certificate is ready | GyanHub',
    html_template: `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FEF3C7;border:1px solid #FDE68A;border-radius:12px;margin-bottom:18px;">
  <tr>
    <td style="padding:14px 18px;font-size:14px;font-weight:700;color:#92400E;">
      &#9733; Achievement Unlocked &mdash; Official GyanHub Certificate Ready
    </td>
  </tr>
</table>

<h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;color:#12326B;" class="gh-ink">Congratulations, {{student_name}}!</h1>
<p style="margin:0 0 18px 0;">You have successfully completed <strong>{{course_name}}</strong>. Your official GyanHub certificate is published and ready to download, verify, and showcase on your LinkedIn profile.</p>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;border:1px solid #DCE3ED;border-radius:12px;margin-bottom:20px;" class="gh-subcard">
  <tr>
    <td style="padding:16px 18px;font-size:14px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;">
        <tr><td style="padding:5px 0;color:#5B6472;width:44%;" class="gh-muted">Recipient</td><td style="padding:5px 0;font-weight:700;color:#111827;" class="gh-ink">{{student_name}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Course</td><td style="padding:5px 0;font-weight:700;color:#111827;" class="gh-ink">{{course_name}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Certificate Number</td><td style="padding:5px 0;font-family:monospace;font-weight:700;color:#12326B;" class="gh-ink">{{certificate_number}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Issue Date</td><td style="padding:5px 0;font-weight:600;color:#111827;" class="gh-ink">{{issue_date}}</td></tr>
      </table>
    </td>
  </tr>
</table>

<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px 0;">
  <tr>
    <td style="padding:0 10px 10px 0;">
      <a href="{{download_url}}" class="gh-btn" style="display:inline-block;padding:13px 22px;background-color:#F26B1D;color:#FFFFFF;font-size:14.5px;font-weight:700;text-decoration:none;border-radius:10px;">
        Download Certificate
      </a>
    </td>
    <td style="padding:0 0 10px 0;">
      <a href="{{linkedin_url}}" class="gh-btn" style="display:inline-block;padding:13px 22px;background-color:#0A66C2;color:#FFFFFF;font-size:14.5px;font-weight:700;text-decoration:none;border-radius:10px;">
        Add to LinkedIn
      </a>
    </td>
  </tr>
</table>

{{review_cta_html}}

<p style="margin:0 0 8px 0;font-size:13.5px;">
  Shareable verification link: <a href="{{verify_url}}" style="color:#12326B;font-weight:600;text-decoration:underline;" class="gh-link">Verify Certificate Online &rarr;</a>
</p>
<p style="margin:0;font-size:12.5px;color:#5B6472;" class="gh-muted">
  Connect with us on LinkedIn: <a href="{{linkedin_company_url}}" style="color:#0A66C2;font-weight:600;text-decoration:underline;">GyanHub on LinkedIn</a>
</p>`.trim(),
    text_template: `Congratulations, {{student_name}}!\n\nYou have successfully completed {{course_name}}. Your official GyanHub certificate is published and ready to download and share.\n\n- Recipient: {{student_name}}\n- Course: {{course_name}}\n- Certificate Number: {{certificate_number}}\n- Issue Date: {{issue_date}}\n\nDownload Certificate: {{download_url}}\nAdd to LinkedIn: {{linkedin_url}}{{review_cta_text}}\nVerify Certificate Online: {{verify_url}}\nGyanHub on LinkedIn: {{linkedin_company_url}}`,
    required_variables: ['student_name', 'course_name', 'certificate_number', 'issue_date', 'download_url', 'verify_url', 'linkedin_url'],
    sample_variables: {
      student_name: 'Aarav Sharma',
      course_name: 'Revit BIM Modeling & Structural Documentation',
      certificate_number: 'GH-2026-SAMPLE-001',
      issue_date: 'Poush 9, 2083',
      download_url: `${SITE}/certificate/GH-2026-SAMPLE-001/download`,
      verify_url: `${SITE}/certificate/GH-2026-SAMPLE-001`,
      linkedin_url: `https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=Revit+BIM+Modeling+%26+Structural+Documentation&organizationName=GyanHub&certUrl=${encodeURIComponent(`${SITE}/certificate/GH-2026-SAMPLE-001`)}&certId=GH-2026-SAMPLE-001`,
      linkedin_company_url: 'https://www.linkedin.com/company/gyanhub',
      review_url: `${SITE}/review/1`,
      review_cta_html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#EEF4FD;border:1px solid #BFDBFE;border-radius:12px;margin:16px 0 14px 0;" class="gh-subcard"><tr><td style="padding:14px 18px;"><div style="font-size:13.5px;font-weight:700;color:#12326B;margin-bottom:4px;" class="gh-ink">Enjoyed learning with GyanHub?</div><div style="font-size:13px;line-height:1.5;color:#334155;margin-bottom:12px;" class="gh-muted">Your feedback helps future learners choose the right course and helps our instructors improve.</div><a href="${SITE}/review/1" class="gh-btn" style="display:inline-block;padding:11px 20px;background-color:#12326B;color:#FFFFFF;font-size:13.5px;font-weight:700;text-decoration:none;border-radius:9px;">Write a Course Review &rarr;</a></td></tr></table>`,
      review_cta_text: `\nWrite a Course Review: ${SITE}/review/1`,
    },
  },
  {
    slug: 'm1_orientation_reminder',
    name: 'M1 · Orientation Day Reminder',
    category: 'manual_service',
    sender_type: 'transactional',
    badgeText: 'Orientation Reminder',
    badgeTone: 'orange',
    includeActivityDisclaimer: false,
    preheader_template: 'Reminder: {{course_name}} ({{batch_name}}) orientation on {{orientation_datetime}}.',
    subject_template: 'Orientation Reminder: {{course_name}} ({{batch_name}}) | GyanHub',
    html_template: `
<h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;color:#12326B;" class="gh-ink">Your orientation session is coming up!</h1>
<p style="margin:0 0 18px 0;">Dear <strong>{{student_name}}</strong>, here are the confirmed details for your <strong>{{course_name}}</strong> orientation session:</p>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FFF7ED;border:1px solid #FED7AA;border-radius:12px;margin-bottom:18px;" class="gh-subcard">
  <tr>
    <td style="padding:16px 18px;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#C2410C;margin-bottom:6px;">Orientation Date &amp; Time</div>
      <div style="font-size:18px;font-weight:800;color:#111827;" class="gh-ink">{{orientation_datetime}}</div>
    </td>
  </tr>
</table>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;border:1px solid #DCE3ED;border-radius:12px;margin-bottom:18px;" class="gh-subcard">
  <tr>
    <td style="padding:16px 18px;font-size:14px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;">
        <tr><td style="padding:4px 0;color:#5B6472;width:40%;" class="gh-muted">Course</td><td style="padding:4px 0;font-weight:700;color:#111827;" class="gh-ink">{{course_name}}</td></tr>
        <tr><td style="padding:4px 0;color:#5B6472;" class="gh-muted">Batch &amp; Mode</td><td style="padding:4px 0;font-weight:600;color:#111827;" class="gh-ink">{{batch_name}} &middot; {{mode}}</td></tr>
        <tr><td style="padding:4px 0;color:#5B6472;" class="gh-muted">Venue / Meeting Link</td><td style="padding:4px 0;font-weight:600;color:#111827;" class="gh-ink">{{venue_or_link}}</td></tr>
      </table>
    </td>
  </tr>
</table>

<p style="margin:0 0 20px 0;font-size:14px;color:#334155;" class="gh-muted">{{arrival_instructions}}</p>

<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px 0;">
  <tr>
    <td style="padding:0 10px 10px 0;">
      <a href="{{join_orientation_url}}" class="gh-btn" style="display:inline-block;padding:13px 22px;background-color:#F26B1D;color:#FFFFFF;font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;">
        {{join_button_label}} &rarr;
      </a>
    </td>
    <td style="padding:0 0 10px 0;">
      <a href="{{google_calendar_url}}" class="gh-btn" style="display:inline-block;padding:13px 22px;background-color:#12326B;color:#FFFFFF;font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;">
        Add to Google Calendar
      </a>
    </td>
  </tr>
</table>
<p style="margin:0;font-size:12.5px;color:#5B6472;" class="gh-muted">
  Using Outlook or Apple Calendar? <a href="{{calendar_url}}" style="color:#12326B;font-weight:600;text-decoration:underline;" class="gh-link">Download .ics calendar file</a>
</p>`.trim(),
    text_template: `Dear {{student_name}},\n\nOrientation Details for {{course_name}} ({{batch_name}}):\n- Date & Time: {{orientation_datetime}}\n- Mode: {{mode}}\n- Venue / Meeting Link: {{venue_or_link}}\n\n{{arrival_instructions}}\n\nJoin Orientation: {{join_orientation_url}}\nAdd to Google Calendar: {{google_calendar_url}}\nOther Calendars (.ics): {{calendar_url}}`,
    required_variables: ['student_name', 'course_name', 'batch_name', 'mode', 'orientation_datetime', 'venue_or_link', 'arrival_instructions', 'join_orientation_url', 'google_calendar_url', 'calendar_url'],
    sample_variables: {
      student_name: 'Aarav Sharma',
      course_name: 'Civil Engineering License Preparation',
      batch_name: 'Batch 12',
      mode: 'Live Online',
      orientation_datetime: 'Poush 12, 2083 (Sunday), 7:00 PM – 8:00 PM',
      venue_or_link: 'https://meet.google.com/gyanhub-orientation',
      arrival_instructions: 'Please join 10 minutes early with a stable internet connection and notebook ready.',
      join_button_label: 'Join Orientation',
      join_orientation_url: 'https://meet.google.com/gyanhub-orientation',
      google_calendar_url: 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=Civil+Engineering+License+Preparation+Orientation+%28Batch+12%29+%E2%80%94+GyanHub&dates=20261227T190000%2F20261227T200000&ctz=Asia%2FKathmandu&location=https%3A%2F%2Fmeet.google.com%2Fgyanhub-orientation',
      calendar_url: `${SITE}/api/email/calendar?title=GyanHub%20Orientation%20-%20Civil%20Engineering&start=2026-12-27T19:00&duration=60&location=https%3A%2F%2Fmeet.google.com%2Fgyanhub-orientation`,
    },
  },
  {
    slug: 'm2_payment_reminder',
    name: 'M2 · Remaining Payment Reminder',
    category: 'manual_service',
    sender_type: 'transactional',
    badgeText: 'Payment Reminder',
    badgeTone: 'navy',
    includeActivityDisclaimer: true,
    preheader_template: 'Friendly reminder: NPR {{outstanding_amount}} remaining for {{course_name}} ({{batch_name}}).',
    subject_template: 'Friendly Reminder: Remaining Balance for {{course_name}} | GyanHub',
    html_template: `
<h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;color:#12326B;" class="gh-ink">Friendly Payment Reminder</h1>
<p style="margin:0 0 16px 0;">Dear <strong>{{student_name}}</strong>,</p>
<p style="margin:0 0 18px 0;">We hope your learning journey with GyanHub is going smoothly. This is a gentle reminder regarding your remaining balance for <strong>{{course_name}}</strong> ({{batch_name}}).</p>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;border:1px solid #DCE3ED;border-radius:12px;margin-bottom:20px;" class="gh-subcard">
  <tr>
    <td style="padding:16px 18px;font-size:14px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;">
        <tr><td style="padding:4px 0;color:#5B6472;" class="gh-muted">Agreed Service Amount</td><td align="right" style="padding:4px 0;font-weight:600;color:#111827;" class="gh-ink">NPR {{agreed_amount}}</td></tr>
        <tr><td style="padding:4px 0;color:#5B6472;" class="gh-muted">Verified Amount Received</td><td align="right" style="padding:4px 0;font-weight:600;color:#166534;">NPR {{received_amount}}</td></tr>
        <tr><td style="padding:8px 0 2px 0;border-top:1px solid #DCE3ED;font-weight:700;color:#111827;" class="gh-ink">Current Outstanding Balance</td><td align="right" style="padding:8px 0 2px 0;border-top:1px solid #DCE3ED;font-size:17px;font-weight:800;color:#C2410C;">NPR {{outstanding_amount}}</td></tr>
      </table>
    </td>
  </tr>
</table>

<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;">
  <tr>
    <td>
      <a href="{{pay_remaining_url}}" class="gh-btn" style="display:inline-block;padding:13px 24px;background-color:#F37021;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;">
        Pay Remaining NPR {{outstanding_amount}}
      </a>
    </td>
  </tr>
</table>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F4F7FC;border:1px solid #DCE5F7;border-radius:12px;margin:0 0 18px 0;" class="gh-subcard">
  <tr>
    <td align="center" style="padding:18px 18px 16px 18px;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#1B3B8B;margin-bottom:6px;">
        Scan &amp; Pay via GyanHub Fonepay QR
      </div>
      <div style="font-size:13px;color:#5B6472;margin-bottom:14px;line-height:1.5;" class="gh-muted">
        Prefer scanning directly from mobile banking or eSewa/Khalti? Scan or download our official Fonepay QR below, then upload your payment screenshot via the button above or reply to <strong>admin@gyanhub.com.np</strong>.
      </div>
      <div style="display:inline-block;background-color:#FFFFFF;padding:10px;border-radius:12px;border:1px solid #DCE5F7;margin-bottom:14px;">
        <img src="{{fonepay_qr_url}}" alt="GyanHub Official Fonepay QR Code" width="210" style="display:block;width:210px;max-width:100%;height:auto;border-radius:8px;border:0;" />
      </div>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 10px auto;">
        <tr>
          <td style="padding:0 6px 8px 6px;">
            <a href="{{fonepay_qr_download_url}}" class="gh-btn" style="display:inline-block;padding:10px 16px;background-color:#1B3B8B;color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none;border-radius:8px;">
              Download GyanHub Fonepay QR
            </a>
          </td>
          <td style="padding:0 6px 8px 6px;">
            <a href="{{send_screenshot_mailto}}" class="gh-btn" style="display:inline-block;padding:10px 16px;background-color:#FFFFFF;color:#1B3B8B;border:1px solid #1B3B8B;font-size:13px;font-weight:700;text-decoration:none;border-radius:8px;">
              Send Payment Screenshot
            </a>
          </td>
        </tr>
      </table>
      <div style="font-size:12px;color:#5B6472;line-height:1.5;" class="gh-muted">
        Booking Reference: <strong style="color:#1B3B8B;font-family:monospace;">{{booking_reference}}</strong>
      </div>
    </td>
  </tr>
</table>

<p style="margin:0 0 12px 0;font-size:13.5px;">
  <a href="{{activity_record_url}}" style="color:#1B3B8B;font-weight:600;text-decoration:underline;" class="gh-link">View Customer Activity Record &rarr;</a>
</p>
<p style="margin:0;font-size:13px;color:#5B6472;" class="gh-muted">
  If you have already submitted payment or uploaded a receipt, please ignore this reminder while our Registrar team completes verification.
</p>`.trim(),
    text_template: `Dear {{student_name}},\n\nThis is a friendly reminder regarding your remaining balance for {{course_name}} ({{batch_name}}):\n- Agreed Service Amount: NPR {{agreed_amount}}\n- Verified Received: NPR {{received_amount}}\n- Outstanding Balance: NPR {{outstanding_amount}}\n- Booking Reference: {{booking_reference}}\n\nPay Remaining NPR {{outstanding_amount}} (No-Login Link): {{pay_remaining_url}}\n\nOr Scan & Pay via GyanHub Fonepay QR:\n- Download GyanHub Fonepay QR: {{fonepay_qr_download_url}}\n- After paying, upload your payment screenshot using the link above or email/reply to admin@gyanhub.com.np with Booking Reference {{booking_reference}}.\n- Send Payment Screenshot: {{send_screenshot_mailto}}\n\nView Customer Activity Record: {{activity_record_url}}\n\nIf you have already paid, please ignore this reminder while our team verifies your receipt.`,
    required_variables: ['student_name', 'course_name', 'batch_name', 'agreed_amount', 'received_amount', 'outstanding_amount', 'activity_record_url', 'pay_remaining_url', 'fonepay_qr_url', 'fonepay_qr_download_url', 'booking_reference', 'send_screenshot_mailto'],
    sample_variables: {
      student_name: 'Aarav Sharma',
      course_name: 'Civil Engineering License Preparation',
      batch_name: 'Batch 12',
      agreed_amount: '15,000',
      received_amount: '5,000',
      outstanding_amount: '10,000',
      booking_reference: 'GH-SAMPLE01',
      fonepay_qr_url: FONEPAY_QR_PREVIEW_URL,
      fonepay_qr_download_url: FONEPAY_QR_DOWNLOAD_URL,
      send_screenshot_mailto:
        'mailto:admin@gyanhub.com.np?subject=Payment%20Screenshot%20-%20Civil%20Engineering%20License%20Preparation%20(Batch%2012)%20%5BRef%3A%20GH-SAMPLE01%5D&body=Hello%20GyanHub%20Accounts%20Team%2C%0A%0AI%20have%20completed%20my%20remaining%20fee%20payment%20via%20Fonepay%20QR.%20Please%20find%20my%20payment%20screenshot%20attached.%0A%0ABooking%20Reference%3A%20GH-SAMPLE01',
      activity_record_url: `${SITE}/dashboard`,
      pay_remaining_url: `${SITE}/order`,
    },
  },
  {
    slug: 'm3_online_marketing',
    name: 'M3 · Online Course Announcement',
    category: 'manual_marketing',
    sender_type: 'marketing',
    badgeText: 'New Live Online Batch',
    badgeTone: 'orange',
    includeActivityDisclaimer: false,
    preheader_template: 'Enrollment open for {{course_name}} — starts {{start_date}} ({{timing}}).',
    subject_template: 'New Live Online Batch: {{course_name}} | GyanHub',
    html_template: `
<h1 style="margin:0 0 10px 0;font-size:23px;line-height:1.25;color:#12326B;" class="gh-ink">{{course_name}}</h1>
<p style="margin:0 0 16px 0;">Namaste <strong>{{student_name}}</strong>,</p>
<p style="margin:0 0 18px 0;">Admissions are now open for our upcoming interactive live online batch of <strong>{{course_name}}</strong>, taught by experienced industry practitioners.</p>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;border:1px solid #DCE3ED;border-radius:12px;margin-bottom:18px;" class="gh-subcard">
  <tr>
    <td style="padding:16px 18px;font-size:14px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;">
        <tr><td style="padding:5px 0;color:#5B6472;width:38%;" class="gh-muted">Start Date</td><td style="padding:5px 0;font-weight:700;color:#111827;" class="gh-ink">{{start_date}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Class Timing</td><td style="padding:5px 0;font-weight:600;color:#111827;" class="gh-ink">{{timing}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Course Fee</td><td style="padding:5px 0;font-weight:700;color:#C2410C;">{{fee_details}}</td></tr>
      </table>
    </td>
  </tr>
</table>

<p style="margin:0 0 20px 0;font-size:14px;color:#334155;" class="gh-muted">{{offer_note}}</p>

<table role="presentation" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td>
      <a href="{{booking_url}}" class="gh-btn" style="display:inline-block;padding:13px 26px;background-color:#F26B1D;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;">
        View Syllabus &amp; Enroll &rarr;
      </a>
    </td>
  </tr>
</table>`.trim(),
    text_template: `Namaste {{student_name}},\n\nEnrollment is open for our live online batch of {{course_name}}!\n- Start Date: {{start_date}}\n- Timing: {{timing}}\n- Course Fee: {{fee_details}}\n\n{{offer_note}}\n\nView Syllabus & Enroll: {{booking_url}}`,
    required_variables: ['student_name', 'course_name', 'start_date', 'timing', 'fee_details', 'offer_note', 'booking_url'],
    sample_variables: {
      student_name: 'Aarav Sharma',
      course_name: 'ETABS & Structural Design Mastery',
      start_date: '2027-01-05',
      timing: '7:00 PM – 8:30 PM NPT',
      fee_details: 'NPR 8,500 (Early-bird offer)',
      offer_note: 'Includes live Q&A, real Nepal building code design projects, lifetime recorded lectures, and a verified completion certificate.',
      booking_url: `${SITE}/onlinecourse`,
      unsubscribe_url: `${SITE}/email-preferences`,
      preferences_url: `${SITE}/email-preferences`,
    },
  },
  {
    slug: 'm4_physical_marketing',
    name: 'M4 · Physical Class Announcement',
    category: 'manual_marketing',
    sender_type: 'marketing',
    badgeText: 'Kathmandu Physical Class',
    badgeTone: 'orange',
    includeActivityDisclaimer: false,
    preheader_template: 'In-person training in Kathmandu: {{course_name}} starts {{start_date}} at New Baneshwor.',
    subject_template: 'New Physical Class in Kathmandu: {{course_name}} | GyanHub',
    html_template: `
<h1 style="margin:0 0 10px 0;font-size:23px;line-height:1.25;color:#12326B;" class="gh-ink">{{course_name}} (In-Person)</h1>
<p style="margin:0 0 16px 0;">Namaste <strong>{{student_name}}</strong>,</p>
<p style="margin:0 0 18px 0;">Join our hands-on in-person physical class in Kathmandu for <strong>{{course_name}}</strong> with direct mentor guidance and practical lab sessions.</p>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;border:1px solid #DCE3ED;border-radius:12px;margin-bottom:20px;" class="gh-subcard">
  <tr>
    <td style="padding:16px 18px;font-size:14px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;">
        <tr><td style="padding:5px 0;color:#5B6472;width:36%;" class="gh-muted">Venue</td><td style="padding:5px 0;font-weight:700;color:#111827;" class="gh-ink">{{venue}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Start Date</td><td style="padding:5px 0;font-weight:600;color:#111827;" class="gh-ink">{{start_date}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Timing</td><td style="padding:5px 0;font-weight:600;color:#111827;" class="gh-ink">{{timing}}</td></tr>
        <tr><td style="padding:5px 0;color:#5B6472;" class="gh-muted">Course Fee</td><td style="padding:5px 0;font-weight:700;color:#C2410C;">{{fee_details}}</td></tr>
      </table>
    </td>
  </tr>
</table>

<table role="presentation" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td>
      <a href="{{booking_url}}" class="gh-btn" style="display:inline-block;padding:13px 26px;background-color:#F26B1D;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;">
        Reserve Your Seat &rarr;
      </a>
    </td>
  </tr>
</table>`.trim(),
    text_template: `Namaste {{student_name}},\n\nJoin our in-person Kathmandu physical class for {{course_name}}:\n- Venue: {{venue}}\n- Start Date: {{start_date}}\n- Timing: {{timing}}\n- Fee: {{fee_details}}\n\nReserve Your Seat: {{booking_url}}`,
    required_variables: ['student_name', 'course_name', 'venue', 'start_date', 'timing', 'fee_details', 'booking_url'],
    sample_variables: {
      student_name: 'Aarav Sharma',
      course_name: 'Surveying & Total Station Practical Training',
      venue: 'GyanHub, Near Eyeplex Mall, New Baneshwor, Kathmandu',
      start_date: '2027-01-10',
      timing: 'Morning 7:00 AM – 9:00 AM',
      fee_details: 'NPR 12,000 (Limited seats)',
      booking_url: `${SITE}/offline-class`,
      unsubscribe_url: `${SITE}/email-preferences`,
      preferences_url: `${SITE}/email-preferences`,
    },
  },
  {
    slug: 'm5_schedule_notice',
    name: 'M5 · Class Cancellation / Reschedule Notice',
    category: 'manual_service',
    sender_type: 'transactional',
    badgeText: 'Schedule Update',
    badgeTone: 'slate',
    includeActivityDisclaimer: false,
    preheader_template: 'Important schedule update for {{course_name}} ({{batch_name}}).',
    subject_template: 'Schedule Update: {{course_name}} ({{batch_name}}) | GyanHub',
    html_template: `
<h1 style="margin:0 0 10px 0;font-size:21px;line-height:1.3;color:#12326B;" class="gh-ink">Class Schedule Update</h1>
<p style="margin:0 0 16px 0;">Dear <strong>{{student_name}}</strong>,</p>
<p style="margin:0 0 16px 0;">Please note the following important schedule update for <strong>{{course_name}}</strong> ({{batch_name}}):</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F9FC;border-left:4px solid #F26B1D;border-radius:8px;margin-bottom:18px;" class="gh-subcard">
  <tr>
    <td style="padding:14px 16px;font-size:14.5px;line-height:1.6;color:#111827;" class="gh-ink">{{notice_body}}</td>
  </tr>
</table>
<p style="margin:0;font-size:13.5px;color:#5B6472;" class="gh-muted">We appreciate your understanding. Please reach out on WhatsApp if you have any questions.</p>`.trim(),
    text_template: `Dear {{student_name}},\n\nSchedule Update for {{course_name}} ({{batch_name}}):\n{{notice_body}}`,
    required_variables: ['student_name', 'course_name', 'batch_name', 'notice_body'],
    sample_variables: {
      student_name: 'Aarav Sharma',
      course_name: 'Civil Engineering License Preparation',
      batch_name: 'Batch 12',
      notice_body: 'Tomorrow’s evening session has been rescheduled from 7:00 PM to 7:30 PM NPT due to a public holiday.',
    },
  },
  {
    slug: 'm6_course_feedback',
    name: 'M6 · Course Feedback Request',
    category: 'manual_marketing',
    sender_type: 'marketing',
    badgeText: 'Student Feedback',
    badgeTone: 'navy',
    includeActivityDisclaimer: false,
    preheader_template: 'How was your experience in {{course_name}}? Share a quick 1-minute review.',
    subject_template: 'Share your feedback on {{course_name}} | GyanHub',
    html_template: `
<h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;color:#12326B;" class="gh-ink">We’d love your feedback!</h1>
<p style="margin:0 0 16px 0;">Dear <strong>{{student_name}}</strong>,</p>
<p style="margin:0 0 20px 0;">Thank you for learning with GyanHub in <strong>{{course_name}}</strong>. Your honest feedback helps us keep improving our mentors, curriculum, and student support.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td>
      <a href="{{feedback_url}}" class="gh-btn" style="display:inline-block;padding:13px 24px;background-color:#12326B;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;">
        Submit 1-Minute Review &rarr;
      </a>
    </td>
  </tr>
</table>`.trim(),
    text_template: `Dear {{student_name}},\n\nThank you for learning with GyanHub in {{course_name}}. Share your quick feedback: {{feedback_url}}`,
    required_variables: ['student_name', 'course_name', 'feedback_url'],
    sample_variables: {
      student_name: 'Aarav Sharma',
      course_name: 'Civil Engineering License Preparation',
      feedback_url: `${SITE}/review`,
      unsubscribe_url: `${SITE}/email-preferences`,
      preferences_url: `${SITE}/email-preferences`,
    },
  },
  {
    slug: 'm7_general_announcement',
    name: 'M7 · General Announcement',
    category: 'manual_marketing',
    sender_type: 'marketing',
    badgeText: 'Announcement',
    badgeTone: 'navy',
    includeActivityDisclaimer: false,
    preheader_template: '{{announcement_title}} — official update from GyanHub.',
    subject_template: '{{announcement_title}} | GyanHub',
    html_template: `
<h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;color:#12326B;" class="gh-ink">{{announcement_title}}</h1>
<p style="margin:0 0 16px 0;">Namaste <strong>{{student_name}}</strong>,</p>
<p style="margin:0 0 20px 0;line-height:1.65;">{{announcement_body}}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0">
  <tr>
    <td>
      <a href="{{cta_url}}" class="gh-btn" style="display:inline-block;padding:13px 24px;background-color:#F26B1D;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;">
        {{cta_label}}
      </a>
    </td>
  </tr>
</table>`.trim(),
    text_template: `Namaste {{student_name}},\n\n{{announcement_title}}\n\n{{announcement_body}}\n\n{{cta_label}}: {{cta_url}}`,
    required_variables: ['student_name', 'announcement_title', 'announcement_body', 'cta_label', 'cta_url'],
    sample_variables: {
      student_name: 'Aarav Sharma',
      announcement_title: 'New 2027 Engineering Career Bundles Now Live',
      announcement_body: 'Save up to 30% when combining live software training with recorded revision bundles and verified certificates.',
      cta_label: 'Explore Career Bundles',
      cta_url: `${SITE}/#bundles-section`,
      unsubscribe_url: `${SITE}/email-preferences`,
      preferences_url: `${SITE}/email-preferences`,
    },
  },
];

export const DEFAULT_TEMPLATE_BY_SLUG = new Map<string, DefaultTemplateSpec>(
  DEFAULT_EMAIL_TEMPLATES.map((t) => [t.slug, t])
);
