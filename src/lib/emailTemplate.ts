// =========================================================================
// YUNIFEST 2026 - Official Participant Confirmation Email Template
// Direct YUNIFEST Organizing Committee Branding
// - 100% Clean Character Encoding (Zero raw emojis to prevent question marks)
// - Highlights the verified Registration Token (e.g. YUNI-2026-XXXX)
// - Complete 3-Day Festival Itinerary & Event Lineup Showcase
// - WhatsApp Group Direct Access Box
// - Official Committee Footer (NO personal phone, email, or coordinator names)
// =========================================================================

export interface EmailTemplateParams {
  fullName: string;
  email: string;
  registrationCode: string;
  eventName: string;
  studentIdNumber: string;
  institutionName?: string;
  participationCategory?: string;
  transactionId?: string;
  amountInr?: number;
  whatsAppChannelUrl?: string;
  day1Event?: string;
  day2Event?: string;
  day3Event?: string;
}

export const DEFAULT_WHATSAPP_CHANNEL_URL = 
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.YUNIFEST_WHATSAPP_CHANNEL_URL) || 
  'https://chat.whatsapp.com/CKA2mG98J8GGrNvuGDYHmw?mode=gi_t';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates the official YUNIFEST 2026 HTML confirmation email matching
 * the deliverable template in google_drive_upload_script.js.
 */
export function generateRegistrationEmailHtml(params: EmailTemplateParams): string {
  const {
    fullName,
    registrationCode,
    eventName,
    studentIdNumber,
    institutionName = 'YBN University, Ranchi',
    transactionId = '',
    amountInr = 399,
    whatsAppChannelUrl = DEFAULT_WHATSAPP_CHANNEL_URL,
    day1Event = eventName || 'Technical & Innovation Day',
    day2Event = 'Cultural Day Showcase & Competitions',
    day3Event = 'Grand Runway & EDM DJ Concert',
  } = params;

  const cleanName = escapeHtml((fullName || 'Festival Delegate').trim());
  const rawToken = (registrationCode || '').trim();
  const token = escapeHtml(rawToken);
  const qrUrl = rawToken
    ? `https://quickchart.io/qr?text=${encodeURIComponent(rawToken)}&size=220&margin=2&format=png`
    : '';
  const idNum = escapeHtml((studentIdNumber || 'Registered Delegate').trim());
  const inst = escapeHtml((institutionName || 'YBN University, Ranchi').trim());
  const evtName = escapeHtml((eventName || 'YUNIFEST 2026 Festival Pass').trim());
  const txn = escapeHtml((transactionId || 'Verified').trim());
  const feeText = escapeHtml(amountInr ? `Rs. ${amountInr}` : 'Official Fee');
  const waUrl = escapeHtml(whatsAppChannelUrl);
  const d1 = escapeHtml(day1Event || eventName || 'Technical & Innovation Day');
  const d2 = escapeHtml(day2Event || 'Cultural Day Showcase & Competitions');
  const d3 = escapeHtml(day3Event || 'Grand Runway & EDM DJ Concert');

  const tokenHtml = token
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f0f7ff;border:1.5px solid #bfdbfe;border-radius:12px;margin:20px 0;text-align:center;">
        <tr>
          <td style="padding:18px 20px;">
            <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:11px;font-weight:700;color:#1d4ed8;letter-spacing:1px;text-transform:uppercase;margin-bottom:4px;">Official Registration Token</div>
            <div style="font-family:monospace,Courier,monospace;font-size:28px;font-weight:800;color:#0f172a;letter-spacing:2px;">${token}</div>
            <div style="margin:14px auto 8px auto;display:inline-block;padding:10px;background-color:#ffffff;border:1.5px solid #0f172a;border-radius:12px;">
              <img src="${qrUrl}" alt="Gate QR Code (${token})" width="150" height="150" style="display:block;width:150px;height:150px;border:0;" />
            </div>
            <div style="font-size:10.5px;font-weight:700;color:#0f172a;letter-spacing:0.8px;text-transform:uppercase;">Gate Scan QR</div>
            <div style="font-size:11.5px;color:#64748b;margin-top:4px;">Present this Token &amp; QR at the festival check-in desk for your badge</div>
          </td>
        </tr>
      </table>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>YUNIFEST 2026 - Registration Confirmation</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;line-height:1.55;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.04);">
          <tr>
            <td style="background-color:#0f2942;padding:26px 24px;text-align:center;color:#ffffff;">
              <div style="font-size:11px;font-weight:700;color:#93c5fd;letter-spacing:1.5px;text-transform:uppercase;margin-bottom:4px;">YBN UNIVERSITY &bull; ANNUAL FESTIVAL</div>
              <h1 style="margin:0;font-size:24px;font-weight:800;color:#ffffff;letter-spacing:0.5px;">YUNIFEST 2026</h1>
              <p style="margin:4px 0 0 0;font-size:12px;color:#cbd5e1;">December 10, 11 &amp; 12, 2026 &bull; Namkum Campus, Ranchi</p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f0fdf4;border-bottom:1px solid #bbf7d0;padding:10px 24px;text-align:center;">
              <span style="display:inline-block;font-size:12px;font-weight:700;color:#15803d;">&bull; Registration &amp; Pass Verified</span>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 24px 12px 24px;">
              <p style="margin:0 0 12px 0;font-size:14px;color:#1e293b;font-weight:600;">Dear ${cleanName},</p>
              <p style="margin:0 0 16px 0;font-size:13.5px;color:#475569;line-height:1.6;">
                Thank you for registering for <strong>YUNIFEST 2026</strong>. Your participation and pass have been verified and confirmed by the Organizing Committee. We look forward to welcoming you to the campus.
              </p>
              ${tokenHtml}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;font-size:12px;margin-bottom:16px;overflow:hidden;">
                <tr><td colspan="2" style="background-color:#f1f5f9;padding:8px 14px;font-size:11px;font-weight:700;color:#334155;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e2e8f0;">3-Day Festival Itinerary</td></tr>
                <tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#0369a1;width:34%;vertical-align:top;">Day 01 // Dec 10<br><span style="font-size:10px;color:#64748b;font-weight:normal;">Tech &amp; Innovation</span></td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#1e293b;">${d1}</td></tr>
                <tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#7e22ce;vertical-align:top;">Day 02 // Dec 11<br><span style="font-size:10px;color:#64748b;font-weight:normal;">Cultural Day</span></td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#1e293b;">${d2}</td></tr>
                <tr><td style="padding:10px 14px;font-weight:700;color:#be185d;vertical-align:top;">Day 03 // Dec 12<br><span style="font-size:10px;color:#64748b;font-weight:normal;">Finale &amp; EDM</span></td><td style="padding:10px 14px;font-weight:600;color:#1e293b;">${d3}</td></tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;font-size:12.5px;margin-bottom:16px;">
                <tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;width:38%;">Participant:</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#1e293b;">${cleanName}</td></tr>
                <tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Roll / ID No:</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#1e293b;">${idNum}</td></tr>
                <tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Institution:</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#1e293b;">${inst}</td></tr>
                <tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Registered Event:</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#1e293b;">${evtName}</td></tr>
                <tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Transaction / UTR:</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-family:monospace;color:#047857;font-weight:600;">${txn}</td></tr>
                <tr><td style="padding:9px 14px;color:#64748b;">Pass Tier &amp; Fee:</td><td style="padding:9px 14px;font-weight:600;color:#1e293b;">${feeText} (Verified)</td></tr>
              </table>
              <div style="background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:11px 14px;margin-bottom:16px;">
                <div style="font-size:11.5px;font-weight:700;color:#92400e;margin-bottom:2px;">Campus Entry Guidelines</div>
                <div style="font-size:11.5px;color:#78350f;line-height:1.5;">
                  Please carry the confirmed ID card of the fest along with this confirmation pass to Campus Gates 1 &amp; 2 on festival days.
                </div>
              </div>
              <div style="background-color:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:14px;text-align:center;margin-bottom:18px;">
                <div style="font-size:12.5px;font-weight:700;color:#166534;margin-bottom:3px;">Official WhatsApp Community</div>
                <p style="margin:0 0 10px 0;font-size:11.5px;color:#15803d;">Stay updated with live reporting schedules, slot announcements, and stage timings.</p>
                <a href="${waUrl}" target="_blank" style="display:inline-block;background-color:#16a34a;color:#ffffff;font-size:12px;font-weight:700;padding:8px 20px;border-radius:999px;text-decoration:none;">Join Official WhatsApp Group &rarr;</a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:18px 24px;text-align:center;">
              <div style="font-size:12px;font-weight:700;color:#0f172a;">YUNIFEST 2026 Organizing Committee</div>
              <div style="font-size:11px;color:#64748b;margin-top:2px;">YBN University, Rajaulatu, Namkum, Ranchi, Jharkhand - 834010</div>
              <div style="font-size:11px;color:#64748b;margin-top:2px;">Helpline: +91 90312 74903</div>
              <div style="margin-top:10px;padding-top:8px;border-top:1px solid #e2e8f0;font-size:10px;color:#94a3b8;line-height:1.4;">
                You received this official transactional confirmation because you registered for YUNIFEST 2026.
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
