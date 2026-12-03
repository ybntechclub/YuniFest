/**
 * =========================================================================
 * YUNIFEST 2026 - Registration, Receipt Upload & Confirmation Email Service
 * Target Google Drive Folder ID: 1-Z9Z7qD904fzBYjFRO3_Dip_ME96Fl1L
 * =========================================================================
 *
 * FEATURES IN THIS VERSION:
 * 1. Individual transactional confirmation emails with plain-text + HTML.
 * 2. Strict registration_status === "confirmed" enforcement on all sends.
 * 3. Registration-code QR displayed inline inside the email template (no attachment).
 * 4. Spreadsheet-driven bulk sender: run startBulkConfirmationSend() once.
 *    It sends only rows with registration_status = CONFIRMED and
 *    Email Status = PENDING, in small scheduled batches.
 * 5. Duplicate protection and live quota monitoring.
 *
 * Note: no template or sending delay can guarantee inbox placement. Send only
 * to people who registered, use accurate addresses, and investigate bounces.
 *
 * Live quota monitoring:
 *    - Open this Web App URL in your browser anytime (doGet) to view your
 *      remaining daily email quota instantly!
 *
 * =========================================================================
 * HOW TO DEPLOY:
 * 1. Open https://script.google.com/ on your Primary Google Account.
 * 2. Paste this entire code and save.
 * 3. Deploy -> Manage deployments -> Edit -> New version -> Deploy (authorize scopes).
 * 4. For the bulk sender, bind this project to the Google Sheet containing
 *    registrations. Set SHEET_NAME below to the exact tab name.
 * =========================================================================
 */

// ---------------------------------------------------------------------------
// CONFIGURATION
// ---------------------------------------------------------------------------
var TARGET_FOLDER_ID = "1-Z9Z7qD904fzBYjFRO3_Dip_ME96Fl1L";
var WHATSAPP_CHANNEL_URL = "https://chat.whatsapp.com/CKA2mG98J8GGrNvuGDYHmw?mode=gi_t";
var OFFICIAL_HELPLINE = "+91 90312 74903";
var OFFICIAL_REPLY_TO = "yunifest@ybnu.ac.in"; // Official inquiry address

// Bulk sender settings. This script should be bound to the registrations sheet.
// Change SHEET_NAME to the exact tab name in your Google Sheet.
var SHEET_NAME = "Registrations";
var BULK_BATCH_SIZE = 8;          // Max participants per scheduled execution
var BULK_DELAY_MS = 3000;         // Brief pacing between messages
var BULK_JOB_PROPERTY = "YUNIFEST_BULK_MAIL_RUNNING";

/**
 * BACKUP ACCOUNT FAILOVER:
 * Intentionally disabled to avoid duplicate sends and reputation issues.
 */
var BACKUP_SCRIPT_URL = "";

/**
 * Diagnostic function to log quota in Apps Script editor
 */
function checkQuota() {
  var remaining = MailApp.getRemainingDailyQuota();
  Logger.log("Current account email quota remaining today: " + remaining);
}

/**
 * Test function to verify folder access from the Apps Script editor
 */
function testUploadFromEditor() {
  try {
    var folder = DriveApp.getFolderById(TARGET_FOLDER_ID);
    Logger.log("Found folder: " + folder.getName());
    var blob = Utilities.newBlob("YUNIFEST 2026 Test at " + new Date(), "text/plain", "test_connection.txt");
    var file = folder.createFile(blob);
    Logger.log("SUCCESS! Test file created: " + file.getUrl());
  } catch (err) {
    Logger.log("ERROR accessing folder: " + err.toString());
  }
}

/**
 * GET Handler: Visit your Web App URL in browser to check status & quota
 */
function doGet(e) {
  var remaining = 0;
  try {
    remaining = MailApp.getRemainingDailyQuota();
  } catch (qErr) {
    remaining = -1;
  }

  var currentAccount = "Unknown";
  try {
    currentAccount = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail();
  } catch (sErr) {}

  return ContentService
    .createTextOutput(JSON.stringify({
      status: "online",
      service: "YUNIFEST 2026 Drive & Confirmation Email Service",
      activeAccount: currentAccount,
      remainingDailyEmailQuota: remaining,
      backupConfigured: Boolean(BACKUP_SCRIPT_URL && BACKUP_SCRIPT_URL.indexOf("http") === 0),
      timestamp: new Date().toISOString()
    }, null, 2))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Main Web App POST handler
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error("No payload received in POST request");
    }

    var data = JSON.parse(e.postData.contents);
    var output = { success: true };

    // -----------------------------------------------------------------------
    // Action 1: Direct Email Dispatch Request (from Admin / Resend)
    // -----------------------------------------------------------------------
    if (data.action === "send_email") {
      if (data.email) {
        var emailResult = dispatchWithFailover(data);
        output.emailSent = emailResult.sent;
        output.emailMessage = emailResult.message;
        output.senderAccount = emailResult.senderAccount;
      } else {
        output.emailSent = false;
        output.emailMessage = "Missing recipient email in payload";
      }
      return ContentService.createTextOutput(JSON.stringify(output)).setMimeType(ContentService.MimeType.JSON);
    }

    // -----------------------------------------------------------------------
    // Action 2: Check Quota Request
    // -----------------------------------------------------------------------
    if (data.action === "check_quota") {
      output.remainingQuota = MailApp.getRemainingDailyQuota();
      return ContentService.createTextOutput(JSON.stringify(output)).setMimeType(ContentService.MimeType.JSON);
    }

    // -----------------------------------------------------------------------
    // Action 3: Upload Payment Receipt to Google Drive Folder
    // -----------------------------------------------------------------------
    var folderId = data.folderId || TARGET_FOLDER_ID;
    var folder;
    try {
      folder = DriveApp.getFolderById(folderId);
    } catch (fErr) {
      throw new Error("Cannot open Google Drive Folder ID: " + folderId + ". Please ensure the Google account has Editor access: " + fErr.toString());
    }

    var base64Data = data.base64 || "";
    var contentType = "image/jpeg";

    if (base64Data.indexOf("data:") === 0) {
      var parts = base64Data.split(",");
      var header = parts[0];
      base64Data = parts[1];
      var mimeMatch = header.match(/:(.*?);/);
      if (mimeMatch) {
        contentType = mimeMatch[1];
      }
    }

    var fileId = "";
    var viewUrl = "";
    var directImageUrl = "";
    var cleanEmail = (data.email || "participant").replace(/[^a-zA-Z0-9@._-]/g, "_");
    var cleanUtr = (data.transactionId || "UTR").replace(/[^a-zA-Z0-9_-]/g, "_");
    var filename = data.filename || (cleanEmail + "_" + cleanUtr + ".jpg");

    if (base64Data) {
      var decoded = Utilities.base64Decode(base64Data);
      var blob = Utilities.newBlob(decoded, contentType, filename);
      var file = folder.createFile(blob);

      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (shareErr) {
        Logger.log("Sharing permission note (safe): " + shareErr.toString());
      }

      file.setDescription("Uploaded for YUNIFEST 2026. Participant: " + cleanEmail + " | UTR: " + cleanUtr);

      fileId = file.getId();
      viewUrl = "https://drive.google.com/file/d/" + fileId + "/view?usp=sharing";
      directImageUrl = "https://lh3.googleusercontent.com/d/" + fileId;
    }

    output.fileId = fileId;
    output.fileUrl = viewUrl;
    output.directImageUrl = directImageUrl;
    output.filename = filename;

    // -----------------------------------------------------------------------
    // Optional Inline Confirmation Email Dispatch (Only when explicitly confirmed)
    // -----------------------------------------------------------------------
    if (data.email && data.sendEmail === true) {
      var mailRes = dispatchWithFailover(data);
      output.emailSent = mailRes.sent;
      output.emailMessage = mailRes.message;
      output.senderAccount = mailRes.senderAccount;
    }

    return ContentService
      .createTextOutput(JSON.stringify(output))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    Logger.log("doPost error: " + error.toString());
    return ContentService
      .createTextOutput(JSON.stringify({
        success: false,
        error: error.toString()
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Dispatcher: verifies daily quota before delegating send
 */
function dispatchWithFailover(data) {
  var remainingQuota = MailApp.getRemainingDailyQuota();
  if (remainingQuota <= 0) {
    return {
      sent: false,
      message: "This account has no remaining recipient quota today. Try again after the quota resets.",
      senderAccount: "Primary account"
    };
  }

  var result = sendAntiSpamEmail(data);
  result.senderAccount = "Primary account";
  return result;
}

/**
 * Sends a confirmation email only when registration status is confirmed.
 */
function sendAntiSpamEmail(data) {
  var recipientEmail = (data.email || "").trim();
  if (!recipientEmail || recipientEmail.indexOf("@") === -1) {
    return { sent: false, message: "Invalid recipient email" };
  }

  // Enforce confirmed registration status for non-test sends
  var regStatus = String(data.registrationStatus || "").trim().toLowerCase();
  if (data.isTest !== true && regStatus !== "confirmed") {
    Logger.log("Confirmation email skipped for non-confirmed status (" + regStatus + "): " + recipientEmail);
    return {
      sent: false,
      message: "Confirmation email blocked: registration status must be confirmed."
    };
  }

  // 1. Anti-Duplicate Lock (Cache for 24h per email + Code/UTR)
  var cleanKey = (data.registrationCode || data.transactionId || "reg").trim().toLowerCase();
  var cacheKey = "mail_lock_" + recipientEmail.toLowerCase().replace(/[^a-z0-9]/g, "_") + "_" + cleanKey.replace(/[^a-z0-9]/g, "_");
  try {
    var cache = CacheService.getScriptCache();
    var alreadySent = cache.get(cacheKey);
    if (alreadySent && !data.forceResend) {
      Logger.log("Duplicate email prevented for: " + recipientEmail + " (" + cleanKey + ")");
      return { sent: false, message: "Email already sent recently (duplicate prevented)" };
    }
  } catch (cErr) {
    Logger.log("Cache check note (safe): " + cErr.toString());
  }

  var fullName = (data.fullName || "Festival Delegate").trim();
  var eventName = data.eventName || "YUNIFEST 2026 Festival Pass";
  var studentId = data.studentIdNumber || "Registered Delegate";
  var institution = data.institutionName || "YBN University, Ranchi";
  var amount = data.amountInr ? ("Rs. " + data.amountInr) : "Official Fee";
  var utr = data.transactionId || "Verified";
  var regCode = (data.registrationCode || "").trim();
  var whatsappUrl = data.whatsAppChannelUrl || WHATSAPP_CHANNEL_URL;

  // 2. Clean Subject Line
  var emailSubject = "Registration Confirmation: YUNIFEST 2026 - " + fullName;
  if (regCode) {
    emailSubject = "YUNIFEST 2026 Pass Confirmation - " + fullName + " (" + regCode + ")";
  }
  if (data.isTest === true) emailSubject = "[TEST] " + emailSubject;

  var day1 = data.day1Event || eventName || "Technical & Innovation Day";
  var day2 = data.day2Event || "Cultural Day Showcase & Competitions";
  var day3 = data.day3Event || "Grand Runway & EDM DJ Concert";

  // 3. Clean Plain-Text Alternative Body
  var plainTextBody =
    (data.isTest === true ? "TEST EMAIL - NOT A VALID FESTIVAL PASS\n\n" : "") +
    "YUNIFEST 2026 - Registration Confirmation\n" +
    "YBN University, Namkum, Ranchi, Jharkhand\n\n" +
    "Dear " + fullName + ",\n\n" +
    "Thank you for registering for YUNIFEST 2026. Your registration and pass have been verified and confirmed by the Organizing Committee.\n\n" +
    (regCode ? "Your Official Registration Token: " + regCode + "\n" +
               "Please save this token and present it at the campus check-in desk on arrival.\n\n" : "") +
    "Festival Itinerary (December 10, 11 & 12, 2026):\n" +
    "• Day 1 (Dec 10) - Tech & Innovation: " + day1 + "\n" +
    "• Day 2 (Dec 11) - Cultural Showcases: " + day2 + "\n" +
    "• Day 3 (Dec 12) - Finale Runway & EDM Concert: " + day3 + "\n\n" +
    "Registration Summary:\n" +
    "• Participant Name: " + fullName + "\n" +
    "• Student Roll / ID: " + studentId + "\n" +
    "• Institution: " + institution + "\n" +
    "• Registered Event: " + eventName + "\n" +
    "• Transaction / UTR: " + utr + "\n" +
    "• Festival Fee: " + amount + " (Verified)\n" +
    "• Venue: YBN University Main Campus, Rajaulatu, Namkum, Ranchi - 834010\n\n" +
    "Campus Guidelines:\n" +
    "Please carry the confirmed ID card of the fest along with this confirmation pass to Campus Gates on festival days.\n\n" +
    "Official WhatsApp Community:\n" +
    "Join the official WhatsApp group for live event updates, reporting times, and rules:\n" +
    whatsappUrl + "\n\n" +
    "Organizing Committee, YUNIFEST 2026\n" +
    "YBN University, Ranchi | Helpline: " + OFFICIAL_HELPLINE + "\n" +
    "This is an official transactional message sent to registered festival participants.";

  var qrBlob = null;
  if (regCode) {
    try {
      qrBlob = createRegistrationQrBlob(regCode);
    } catch (qrErr) {
      Logger.log("QR generation warning: " + qrErr.toString());
    }
  }

  // 4. Deliverable HTML Template
  var htmlBody = generateDeliverableEmailHtml({
    fullName: fullName,
    registrationCode: regCode,
    eventName: eventName,
    studentId: studentId,
    institution: institution,
    amount: amount,
    utr: utr,
    whatsappUrl: whatsappUrl,
    day1Event: day1,
    day2Event: day2,
    day3Event: day3,
    useCidQr: Boolean(qrBlob)
  });

  try {
    var mailOptions = {
      htmlBody: htmlBody,
      name: "YUNIFEST 2026 - YBN University",
      replyTo: OFFICIAL_REPLY_TO
    };

    if (qrBlob) {
      mailOptions.inlineImages = {
        registrationQr: qrBlob
      };
    }

    GmailApp.sendEmail(recipientEmail, emailSubject, plainTextBody, mailOptions);

    try {
      CacheService.getScriptCache().put(cacheKey, "true", 86400);
    } catch (cacheWriteErr) {
      Logger.log("Could not write sent-cache marker: " + cacheWriteErr);
    }

    Logger.log("Email dispatched successfully to: " + recipientEmail);
    return { sent: true, message: "Email dispatched to " + recipientEmail };
  } catch (sendErr) {
    Logger.log("GmailApp send error: " + sendErr.toString());
    return { sent: false, message: sendErr.toString() };
  }
}

/**
 * Builds the responsive HTML confirmation email with HTML-escaped database fields.
 */
function generateDeliverableEmailHtml(info) {
  var rawCode = info && info.registrationCode != null ? String(info.registrationCode).trim() : "";
  var useCidQr = Boolean(info && info.useCidQr);
  var qrSrc = useCidQr
    ? "cid:registrationQr"
    : ("https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&format=png&data=" + encodeURIComponent(rawCode));

  info = Object.assign({}, info);
  ["fullName", "registrationCode", "eventName", "studentId", "institution",
   "amount", "utr", "whatsappUrl", "day1Event", "day2Event", "day3Event"]
    .forEach(function (key) {
      info[key] = escapeHtml(info[key] == null ? "" : String(info[key]));
    });

  var tokenHtml = '';
  if (info.registrationCode) {
    tokenHtml =
      '<table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f0f7ff;border:1.5px solid #bfdbfe;border-radius:12px;margin:20px 0;text-align:center;">' +
      '<tr><td style="padding:18px 20px;">' +
      '<div style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;font-size:11px;font-weight:700;color:#1d4ed8;letter-spacing:1px;text-transform:uppercase;margin-bottom:4px;">Official Registration Token</div>' +
      '<div style="font-family:monospace,Courier,monospace;font-size:28px;font-weight:800;color:#0f172a;letter-spacing:2px;">' + info.registrationCode + '</div>' +
      '<table cellpadding="0" cellspacing="0" align="center" style="margin:14px auto 8px auto;background-color:#ffffff;border:1.5px solid #0f172a;border-radius:12px;">' +
      '<tr><td style="padding:10px;text-align:center;">' +
      '<img src="' + qrSrc + '" alt="Gate QR Code (' + info.registrationCode + ')" width="150" height="150" style="display:block;width:150px;height:150px;border:0;" />' +
      '</td></tr></table>' +
      '<div style="font-size:10.5px;font-weight:700;color:#0f172a;letter-spacing:0.8px;text-transform:uppercase;">Gate Scan QR</div>' +
      '<div style="font-size:11.5px;color:#64748b;margin-top:4px;">Present this Token &amp; QR at the festival check-in desk for your badge</div>' +
      '</td></tr></table>';
  }

  return '<!DOCTYPE html>' +
    '<html>' +
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>' +
    '<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;line-height:1.55;">' +
    '<table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9;padding:28px 12px;">' +
    '<tr><td align="center">' +
    '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.04);">' +

    '<tr><td style="background-color:#0f2942;padding:26px 24px;text-align:center;color:#ffffff;">' +
    '<div style="font-size:11px;font-weight:700;color:#93c5fd;letter-spacing:1.5px;text-transform:uppercase;margin-bottom:4px;">YBN UNIVERSITY • ANNUAL FESTIVAL</div>' +
    '<h1 style="margin:0;font-size:24px;font-weight:800;color:#ffffff;letter-spacing:0.5px;">YUNIFEST 2026</h1>' +
    '<p style="margin:4px 0 0 0;font-size:12px;color:#cbd5e1;">December 10, 11 &amp; 12, 2026 • Namkum Campus, Ranchi</p>' +
    '</td></tr>' +

    '<tr><td style="background-color:#f0fdf4;border-bottom:1px solid #bbf7d0;padding:10px 24px;text-align:center;">' +
    '<span style="display:inline-block;font-size:12px;font-weight:700;color:#15803d;">' +
    '● Registration &amp; Pass Verified' +
    '</span>' +
    '</td></tr>' +

    '<tr><td style="padding:24px 24px 12px 24px;">' +
    '<p style="margin:0 0 12px 0;font-size:14px;color:#1e293b;font-weight:600;">Dear ' + info.fullName + ',</p>' +
    '<p style="margin:0 0 16px 0;font-size:13.5px;color:#475569;line-height:1.6;">' +
    'Thank you for registering for <strong>YUNIFEST 2026</strong>. Your participation and pass have been verified and confirmed by the Organizing Committee. We look forward to welcoming you to the campus.' +
    '</p>' +

    tokenHtml +

    '<table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;font-size:12px;margin-bottom:16px;overflow:hidden;">' +
    '<tr><td colspan="2" style="background-color:#f1f5f9;padding:8px 14px;font-size:11px;font-weight:700;color:#334155;text-transform:uppercase;letter-spacing:0.5px;border-bottom:1px solid #e2e8f0;">3-Day Festival Itinerary</td></tr>' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#0369a1;width:34%;vertical-align:top;">Day 01 // Dec 10<br><span style="font-size:10px;color:#64748b;font-weight:normal;">Tech &amp; Innovation</span></td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#1e293b;">' + (info.day1Event || info.eventName) + '</td></tr>' +
    '<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#7e22ce;vertical-align:top;">Day 02 // Dec 11<br><span style="font-size:10px;color:#64748b;font-weight:normal;">Cultural Day</span></td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#1e293b;">' + (info.day2Event || "Cultural Day Showcase &amp; Competitions") + '</td></tr>' +
    '<tr><td style="padding:10px 14px;font-weight:700;color:#be185d;vertical-align:top;">Day 03 // Dec 12<br><span style="font-size:10px;color:#64748b;font-weight:normal;">Finale &amp; EDM</span></td><td style="padding:10px 14px;font-weight:600;color:#1e293b;">' + (info.day3Event || "Grand Runway &amp; EDM DJ Concert") + '</td></tr>' +
    '</table>' +

    '<table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;font-size:12.5px;margin-bottom:16px;">' +
    '<tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;width:38%;">Participant:</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#1e293b;">' + info.fullName + '</td></tr>' +
    '<tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Roll / ID No:</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#1e293b;">' + info.studentId + '</td></tr>' +
    '<tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Institution:</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#1e293b;">' + info.institution + '</td></tr>' +
    '<tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Registered Event:</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#1e293b;">' + info.eventName + '</td></tr>' +
    '<tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Transaction / UTR:</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-family:monospace;color:#047857;font-weight:600;">' + info.utr + '</td></tr>' +
    '<tr><td style="padding:9px 14px;color:#64748b;">Pass Tier &amp; Fee:</td><td style="padding:9px 14px;font-weight:600;color:#1e293b;">' + info.amount + ' (Verified)</td></tr>' +
    '</table>' +

    '<div style="background-color:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:11px 14px;margin-bottom:16px;">' +
    '<div style="font-size:11.5px;font-weight:700;color:#92400e;margin-bottom:2px;">Campus Entry Guidelines</div>' +
    '<div style="font-size:11.5px;color:#78350f;line-height:1.5;">' +
    'Please carry the confirmed ID card of the fest along with this confirmation pass to Campus Gates 1 &amp; 2 on festival days.' +
    '</div>' +
    '</div>' +

    '<div style="background-color:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;padding:14px;text-align:center;margin-bottom:18px;">' +
    '<div style="font-size:12.5px;font-weight:700;color:#166534;margin-bottom:3px;">Official WhatsApp Community</div>' +
    '<p style="margin:0 0 10px 0;font-size:11.5px;color:#15803d;">Stay updated with live reporting schedules, slot announcements, and stage timings.</p>' +
    '<a href="' + info.whatsappUrl + '" target="_blank" style="display:inline-block;background-color:#16a34a;color:#ffffff;font-size:12px;font-weight:700;padding:8px 20px;border-radius:999px;text-decoration:none;">' +
    'Join Official WhatsApp Group &rarr;' +
    '</a>' +
    '</div>' +

    '</td></tr>' +

    '<tr><td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:18px 24px;text-align:center;">' +
    '<div style="font-size:12px;font-weight:700;color:#0f172a;">YUNIFEST 2026 Organizing Committee</div>' +
    '<div style="font-size:11px;color:#64748b;margin-top:2px;">YBN University, Rajaulatu, Namkum, Ranchi, Jharkhand - 834010</div>' +
    '<div style="font-size:11px;color:#64748b;margin-top:2px;">Helpline: ' + OFFICIAL_HELPLINE + '</div>' +
    '<div style="margin-top:10px;padding-top:8px;border-top:1px solid #e2e8f0;font-size:10px;color:#94a3b8;line-height:1.4;">' +
    'You received this official transactional confirmation because you registered for YUNIFEST 2026.' +
    '</div>' +
    '</td></tr>' +

    '</table></td></tr></table></body></html>';
}

/**
 * Creates a PNG QR code blob containing only the exact registration code.
 * Uses QuickChart with automatic fallback to QRServer for reliability.
 */
function createRegistrationQrBlob(registrationCode) {
  var code = String(registrationCode || "").trim();
  if (!code) throw new Error("Cannot create QR code: registration code is empty.");

  var endpoints = [
    "https://quickchart.io/qr?text=" + encodeURIComponent(code) + "&size=240&margin=2&format=png",
    "https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&format=png&data=" + encodeURIComponent(code)
  ];

  var lastStatus = "";
  for (var i = 0; i < endpoints.length; i++) {
    try {
      var response = UrlFetchApp.fetch(endpoints[i], { muteHttpExceptions: true });
      var status = response.getResponseCode();
      if (status === 200) {
        var blob = response.getBlob();
        blob.setContentType("image/png");
        blob.setName("YUNIFEST_2026_QR_" + code.replace(/[^A-Za-z0-9_-]/g, "_") + ".png");
        return blob;
      }
      lastStatus = "HTTP " + status;
    } catch (fetchErr) {
      lastStatus = fetchErr.toString();
    }
  }

  throw new Error("QR image services failed (" + lastStatus + ").");
}

/** Escape text inserted into the HTML email template. */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

var DEFAULT_TEST_EMAIL = "abhii193193@gmail.com";

function sendSampleTestEmail_(testEmail) {
  var testData = {
    email: testEmail,
    fullName: "YUNIFEST Test Participant",
    registrationCode: "TEST-YUNIFEST-2026",
    studentIdNumber: "TEST-ID-001",
    institutionName: "YBN University (Test Record)",
    transactionId: "TEST-TRANSACTION",
    amountInr: "0 (TEST ONLY)",
    eventName: "YUNIFEST 2026 Test Pass",
    day1Event: "Test event - not a real booking",
    day2Event: "Test event - not a real booking",
    day3Event: "Test event - not a real booking",
    registrationStatus: "confirmed",
    forceResend: true,
    isTest: true
  };
  return sendAntiSpamEmail(testData);
}

/**
 * Direct test email runner (works in any Apps Script project without Sheet UI).
 * Select "sendTestEmailToRecipient" or "sendTestConfirmationEmail" and click Run.
 */
function sendTestEmailToRecipient() {
  if (MailApp.getRemainingDailyQuota() < 1) {
    Logger.log("This account has no remaining recipient quota today. No email was sent.");
    return { sent: false, message: "No remaining recipient quota today." };
  }

  var result = sendSampleTestEmail_(DEFAULT_TEST_EMAIL);
  Logger.log("Test email result for " + DEFAULT_TEST_EMAIL + ": " + JSON.stringify(result));
  return result;
}

/**
 * Alias for running test confirmation email directly from the Apps Script editor.
 */
function sendTestConfirmationEmail() {
  return sendTestEmailToRecipient();
}

/**
 * Bulk confirmation sender (requires bound Google Sheet tab SHEET_NAME):
 * Only processes rows with registration_status = CONFIRMED and Email Status = PENDING.
 */
function startBulkConfirmationSend() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty(BULK_JOB_PROPERTY) === "true") {
    throw new Error("A bulk confirmation job is already running.");
  }

  var activeSpreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!activeSpreadsheet) {
    throw new Error("Open the registrations Google Sheet and use its bound Apps Script project.");
  }
  props.setProperty("YUNIFEST_BULK_SHEET_ID", activeSpreadsheet.getId());
  var sheet = activeSpreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Sheet tab "' + SHEET_NAME + '" was not found. Update SHEET_NAME in the configuration.');
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) throw new Error("No participant rows found.");

  var headers = buildHeaderMap_(values[0]);
  ["email", "full name", "registration code", "registration_status", "email status"].forEach(function (h) {
    if (headers[h] == null) throw new Error('Missing required column header: "' + h + '"');
  });

  var pendingCount = 0;
  for (var r = 1; r < values.length; r++) {
    var registrationStatus = String(values[r][headers["registration_status"]] || "").trim().toUpperCase();
    var emailStatus = String(values[r][headers["email status"]] || "").trim().toUpperCase();
    if (registrationStatus === "CONFIRMED" && emailStatus === "PENDING") {
      pendingCount++;
    }
  }
  if (!pendingCount) throw new Error('No eligible rows found. A row must have registration_status = CONFIRMED and Email Status = PENDING.');

  props.setProperty(BULK_JOB_PROPERTY, "true");
  Logger.log("Bulk job started. Pending participants: " + pendingCount);

  continueBulkConfirmationSend();
}

function continueBulkConfirmationSend() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    Logger.log("Another bulk execution is already running.");
    return;
  }

  try {
    var props = PropertiesService.getScriptProperties();
    if (props.getProperty(BULK_JOB_PROPERTY) !== "true") {
      Logger.log("No active bulk job.");
      return;
    }

    var sheet = getRegistrationSheet_();
    var values = sheet.getDataRange().getValues();
    var headers = buildHeaderMap_(values[0]);
    var statusCol = headers["email status"];
    var registrationStatusCol = headers["registration_status"];
    if (registrationStatusCol == null) throw new Error('Missing required column header: "registration_status"');
    var sentAtCol = headers["email sent at"];

    if (sentAtCol == null) {
      sentAtCol = values[0].length;
      sheet.getRange(1, sentAtCol + 1).setValue("Email Sent At");
    }

    var sentThisBatch = 0;

    for (var r = 1; r < values.length; r++) {
      var status = String(values[r][statusCol] || "").trim().toUpperCase();
      var registrationStatus = String(values[r][registrationStatusCol] || "").trim().toUpperCase();
      if (status !== "PENDING" || registrationStatus !== "CONFIRMED") continue;

      if (sentThisBatch >= BULK_BATCH_SIZE) continue;

      var row = values[r];
      var data = {
        email: cell_(row, headers, "email"),
        fullName: cell_(row, headers, "full name"),
        registrationCode: cell_(row, headers, "registration code"),
        studentIdNumber: cell_(row, headers, "student id number"),
        institutionName: cell_(row, headers, "institution name"),
        transactionId: cell_(row, headers, "transaction id"),
        amountInr: cell_(row, headers, "amount inr"),
        eventName: cell_(row, headers, "event name"),
        day1Event: cell_(row, headers, "day 1 event"),
        day2Event: cell_(row, headers, "day 2 event"),
        day3Event: cell_(row, headers, "day 3 event"),
        registrationStatus: "confirmed"
      };

      if (!data.email || !data.registrationCode) {
        sheet.getRange(r + 1, statusCol + 1).setValue("FAILED: missing email or registration code");
      } else if (MailApp.getRemainingDailyQuota() < 1) {
        Logger.log("Daily recipient quota is exhausted. Job paused; pending rows remain PENDING.");
        props.deleteProperty(BULK_JOB_PROPERTY);
        deleteBulkContinuationTriggers_();
        return;
      } else {
        var result = dispatchWithFailover(data);
        if (result.sent) {
          sheet.getRange(r + 1, statusCol + 1).setValue("SENT");
          sheet.getRange(r + 1, sentAtCol + 1).setValue(new Date());
        } else {
          sheet.getRange(r + 1, statusCol + 1).setValue(
            "FAILED: " + String(result.message || "Unknown error").substring(0, 180)
          );
        }
      }

      sentThisBatch++;
      if (sentThisBatch < BULK_BATCH_SIZE) Utilities.sleep(BULK_DELAY_MS);
    }

    var updated = sheet.getDataRange().getValues();
    var stillPending = 0;
    for (var j = 1; j < updated.length; j++) {
      var updatedEmailStatus = String(updated[j][statusCol] || "").trim().toUpperCase();
      var updatedRegistrationStatus = String(updated[j][registrationStatusCol] || "").trim().toUpperCase();
      if (updatedEmailStatus === "PENDING" && updatedRegistrationStatus === "CONFIRMED") stillPending++;
    }

    Logger.log("Batch complete. Processed: " + sentThisBatch + "; still pending: " + stillPending);

    if (stillPending > 0) {
      scheduleBulkContinuation_();
    } else {
      props.deleteProperty(BULK_JOB_PROPERTY);
      deleteBulkContinuationTriggers_();
      Logger.log("Bulk confirmation job complete. Check Email Status for SENT/FAILED rows.");
    }
  } finally {
    lock.releaseLock();
  }
}

function stopBulkConfirmationSend() {
  PropertiesService.getScriptProperties().deleteProperty(BULK_JOB_PROPERTY);
  deleteBulkContinuationTriggers_();
  Logger.log("Bulk sender stopped. Rows still marked PENDING were not sent.");
}

function scheduleBulkContinuation_() {
  deleteBulkContinuationTriggers_();
  ScriptApp.newTrigger("continueBulkConfirmationSend")
    .timeBased()
    .after(60 * 1000)
    .create();
}

function deleteBulkContinuationTriggers_() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === "continueBulkConfirmationSend") {
      ScriptApp.deleteTrigger(trigger);
    }
  });
}

function getRegistrationSheet_() {
  var savedId = PropertiesService.getScriptProperties().getProperty("YUNIFEST_BULK_SHEET_ID");
  var ss = savedId ? SpreadsheetApp.openById(savedId) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("No active spreadsheet. Bind this Apps Script project to your registrations Google Sheet.");
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) throw new Error('Sheet tab "' + SHEET_NAME + '" was not found. Update SHEET_NAME in the configuration.');
  return sheet;
}

function buildHeaderMap_(headerRow) {
  var map = {};
  headerRow.forEach(function (value, index) {
    map[String(value || "").trim().toLowerCase()] = index;
  });
  return map;
}

function cell_(row, headers, key) {
  var index = headers[key];
  return index == null ? "" : String(row[index] == null ? "" : row[index]).trim();
}
