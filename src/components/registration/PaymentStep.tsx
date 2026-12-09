import React, { useState } from 'react';
import { ParticipantType, EventItem, RegistrationRecord } from '../../types/database';
import { registrationStore } from '../../lib/registrationStore';
import { uploadReceiptToGoogleDrive } from '../../lib/driveUpload';
import { sendRegistrationConfirmationEmail } from '../../lib/emailService';
import { 
  CreditCard, Copy, Check, Upload, AlertCircle, ArrowLeft, 
  ShieldCheck, Clock, CheckCircle2, QrCode, FileImage, Sparkles,
  FileText, Smartphone, ExternalLink, Download, HelpCircle,
  Banknote, KeyRound, Eye, EyeOff
} from 'lucide-react';

interface PaymentStepProps {
  participantType: ParticipantType;
  selectedEvent: EventItem;
  allowCash?: boolean;
  allowOnline?: boolean;
  stepNumber?: number;
  formData: {
    fullName: string;
    email: string;
    mobile: string;
    institutionName: string;
    institutionLocation?: string;
    department?: string;
    course: string;
    academicYear: string;
    semester?: string;
    studentIdNumber: string;
    idCardConfirmed: boolean;
    participationCategory?: string;
    teamName?: string;
    teamDetails?: string;
    eventSpecificData?: Record<string, any>;
    consent: boolean;
  };
  onBack: () => void;
  onSuccess: (record: RegistrationRecord, localPreviewUrl?: string) => void;
}

export const PaymentStep: React.FC<PaymentStepProps> = ({
  participantType,
  selectedEvent,
  allowCash = true,
  allowOnline = true,
  stepNumber,
  formData,
  onBack,
  onSuccess,
}) => {
  // Check if registering for Departmental Food Stall
  const isFoodStall =
    selectedEvent.slug === 'food-fest-flea-market' ||
    selectedEvent.id === 'evt-food-fest' ||
    selectedEvent.name.toLowerCase().includes('food stall') ||
    selectedEvent.name.toLowerCase().includes('food fest');

  // Check if registering for Visitor Gaming Full Squad (₹1499)
  const isGaming =
    selectedEvent.slug === 'gaming-tournament' ||
    selectedEvent.id === 'evt-gaming-tournament' ||
    formData.eventSpecificData?.selectedEventsByDay?.day_1?.slug === 'gaming-tournament' ||
    selectedEvent.name.toLowerCase().includes('gaming');

  const isVisitorGaming = participantType === 'outside_student' && isGaming;

  // Pricing: Visitor Gaming Full Squad = 1499, Inside YBN University = 399, Outsiders = 499
  const amount = isVisitorGaming ? 1499 : (participantType === 'ybn_student' ? 399 : 499);
  const officialUpiId = "conference123@fbl";
  const beneficiaryName = "CONFERENCE AND SEMINAR YBN UNIVERSITY";
  const partnerBank = "Federal Bank";

  const [paymentMode, setPaymentMode] = useState<'upi' | 'cash'>(allowOnline ? 'upi' : 'cash');
  const [cashAmount, setCashAmount] = useState<string>(String(amount));
  const [cashPin, setCashPin] = useState('');
  const [showCashPin, setShowCashPin] = useState(false);

  const [transactionId, setTransactionId] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [screenshotFileName, setScreenshotFileName] = useState<string>('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (!allowOnline && allowCash && paymentMode !== 'cash') {
      setPaymentMode('cash');
    } else if (allowOnline && !allowCash && paymentMode !== 'upi') {
      setPaymentMode('upi');
    }
  }, [allowOnline, allowCash, paymentMode]);

  const handlePaymentModeSwitch = (mode: 'upi' | 'cash') => {
    if (mode === 'upi' && !allowOnline) return;
    if (mode === 'cash' && !allowCash) return;
    setPaymentMode(mode);
    setError(null);
  };



  const handleCopyUpi = () => {
    navigator.clipboard.writeText(officialUpiId);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const compressImage = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            const MAX_WIDTH = 1200;
            const MAX_HEIGHT = 1200;
            let width = img.width;
            let height = img.height;

            if (width > height) {
              if (width > MAX_WIDTH) {
                height = Math.round((height * MAX_WIDTH) / width);
                width = MAX_WIDTH;
              }
            } else {
              if (height > MAX_HEIGHT) {
                width = Math.round((width * MAX_HEIGHT) / height);
                height = MAX_HEIGHT;
              }
            }

            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx?.drawImage(img, 0, 0, width, height);
            const compressed = canvas.toDataURL('image/jpeg', 0.8);
            resolve(compressed);
          } catch {
            resolve(e.target?.result as string);
          }
        };
        img.onerror = () => resolve(e.target?.result as string);
        img.src = e.target?.result as string;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Robust image verification: handles mobile galleries, WhatsApp downloads, and standard pickers
    const isImage = (file.type && file.type.startsWith('image/')) || 
      /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name);

    if (!isImage) {
      setError("Please upload an image file (PNG, JPG, or JPEG) for the payment screenshot.");
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      setError("Screenshot image size exceeds 25MB limit. Please upload a smaller image.");
      return;
    }

    setError(null);
    setScreenshotFileName(file.name);

    // Instant local preview (synchronous 0ms visual display)
    let localObjUrl = '';
    try {
      localObjUrl = URL.createObjectURL(file);
      setPreviewUrl(localObjUrl);
    } catch {
      // fallback
    }

    setIsCompressing(true);

    try {
      const compressedDataUrl = await compressImage(file);
      setScreenshotUrl(compressedDataUrl);
      if (!localObjUrl) {
        setPreviewUrl(compressedDataUrl);
      }
    } catch {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = reader.result as string;
        setScreenshotUrl(res);
        if (!localObjUrl) {
          setPreviewUrl(res);
        }
      };
      reader.readAsDataURL(file);
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const commonInput = {
      event_id: selectedEvent.id,
      participant_type: participantType,
      full_name: formData.fullName.trim(),
      email: formData.email.trim().toLowerCase(),
      mobile: formData.mobile.trim(),
      institution_name: formData.institutionName.trim(),
      institution_location: formData.institutionLocation?.trim() || "Ranchi, Jharkhand",
      department: formData.department?.trim(),
      course: formData.course.trim(),
      academic_year: formData.academicYear,
      semester: formData.semester,
      student_id_number: formData.studentIdNumber.trim(),
      id_card_confirmed: formData.idCardConfirmed,
      participation_category: formData.participationCategory,
      team_name: formData.teamName?.trim(),
      team_details: formData.teamDetails?.trim(),
      event_specific_data: formData.eventSpecificData,
      consent: formData.consent,
    };

    if (paymentMode === 'cash') {
      if (!allowCash) {
        setError("Cash Mode is currently disabled. Please use Online UPI payment.");
        return;
      }
      const parsedCashAmount = Number(cashAmount);
      if (!Number.isFinite(parsedCashAmount) || parsedCashAmount <= 0) {
        setError("Please enter a valid cash amount in INR.");
        return;
      }

      const trimmedPin = cashPin.trim();
      if (!trimmedPin) {
        setError("Please enter the authorized Cash Mode PIN.");
        return;
      }

      if (!registrationStore.isCashModeConfigured()) {
        setError("Cash Mode PIN is not configured in environment variables.");
        return;
      }

      if (!registrationStore.verifyCashModePin(trimmedPin)) {
        setError("Invalid Cash Mode PIN. Please enter the correct organizer PIN from configuration.");
        return;
      }

      setIsSubmitting(true);
      try {
        const nowIso = new Date().toISOString();
        const result = await registrationStore.submitRegistration({
          ...commonInput,
          amount_inr: Math.round(parsedCashAmount),
          payment_method: 'cash',
          cash_pin: trimmedPin,
          payment_timestamp: nowIso,
        });

        if (!result.success || !result.data) {
          setError(result.error || "Failed to complete cash registration. Please try again.");
          setIsSubmitting(false);
          return;
        }

        try {
          await sendRegistrationConfirmationEmail(result.data);
        } catch (mailErr) {
          console.warn('Cash registration confirmation email note:', mailErr);
        }

        onSuccess(result.data);
      } catch (err: any) {
        setError(err.message || "An unexpected error occurred while processing cash payment.");
        setIsSubmitting(false);
      }
      return;
    }

    if (!allowOnline) {
      setError("Online UPI payment is currently closed. Please use Cash Mode with PIN.");
      return;
    }

    const cleanUtr = transactionId.trim();
    if (!/^\d{12}$/.test(cleanUtr)) {
      setError("Only a 12-digit numeric UTR number is allowed. Transaction IDs (letters or non-12-digit numbers) are not accepted.");
      return;
    }

    if (!screenshotUrl && !previewUrl) {
      setError("Please upload a screenshot of your successful UPI payment for verification.");
      return;
    }

    setIsSubmitting(true);

    try {
      // Verify 12-digit UTR uniqueness BEFORE uploading receipt to Google Drive
      const utrCheck = await registrationStore.checkUtrAvailability(cleanUtr);
      if (!utrCheck.available) {
        setError(utrCheck.error || "This 12-digit UTR number has already been used.");
        setIsSubmitting(false);
        return;
      }

      const nowIso = new Date().toISOString();

      // Upload screenshot to Google Drive (Do NOT send confirmation email here;
      // email is only dispatched AFTER admin verifies the transaction)
      let finalScreenshotUrl = screenshotUrl;
      if (screenshotUrl) {
        finalScreenshotUrl = await uploadReceiptToGoogleDrive({
          base64: screenshotUrl,
          email: formData.email.trim(),
          transactionId: transactionId.trim(),
          fullName: formData.fullName.trim(),
          eventName: selectedEvent.name,
          studentIdNumber: formData.studentIdNumber.trim(),
          institutionName: formData.institutionName.trim(),
          amountInr: amount,
          participationCategory: formData.participationCategory,
          sendEmail: false,
        });
      }

      const result = await registrationStore.submitRegistration({
        ...commonInput,
        amount_inr: amount,
        payment_method: 'upi',
        transaction_id: transactionId.trim(),
        payment_screenshot_url: finalScreenshotUrl || undefined,
        payment_timestamp: nowIso,
      });

      if (!result.success || !result.data) {
        setError(result.error || "Failed to submit registration. Please try again.");
        setIsSubmitting(false);
        return;
      }

      // Note: Confirmation email is dispatched directly and once by Google Apps Script on receipt upload
      // Client-side duplicate email trigger removed to prevent double emails and spam flagging.

      const localReceiptPreview = previewUrl || screenshotUrl || undefined;
      onSuccess(result.data, localReceiptPreview);
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred while submitting payment details.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto rounded-[32px] border-[1.5px] border-slate-900 bg-white p-6 sm:p-10 shadow-solid-pop text-slate-950 animate-fadeIn">
      
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 mb-8 border-b-[1.5px] border-slate-900/10 gap-4">
        <div>
          <span className="font-mono text-xs uppercase font-bold tracking-widest text-[#2B59FF]">
            [ STEP 0{stepNumber || 4} // PAYMENT &amp; VERIFICATION ]
          </span>
          <h2 className="font-headline font-black text-2xl sm:text-3xl text-slate-950 mt-1">
            Registration Fee Payment
          </h2>
          <p className="font-display text-xs sm:text-sm text-slate-600 mt-1">
            {paymentMode === 'cash'
              ? 'Authorized on-campus Cash Counter registration with PIN verification.'
              : 'Official merchant payment gateway via Federal Bank UPI.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-slate-600 hover:text-slate-950 px-3 py-2 rounded-xl bg-[#F6F7F9] border border-slate-300 self-start sm:self-auto"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Edit Details</span>
        </button>
      </div>

      {/* Pricing Pill Summary */}
      <div className="p-5 rounded-2xl bg-[#F6F7F9] border-[1.5px] border-slate-900 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[10px] uppercase font-bold text-slate-500 tracking-wider block">
            {isVisitorGaming
              ? "VISITOR ESPORTS FULL SQUAD PASS (4 PLAYERS • ₹1499)"
              : isFoodStall
              ? "DEPARTMENTAL FOOD STALL PASS (₹399 / MEMBER • 5 PER DEPT)"
              : (participantType === 'ybn_student' ? "YBN UNIVERSITY INTERNAL TIER" : "VISITOR TIER (OUTSIDE STUDENT)")}
          </span>
          <h3 className="font-headline font-bold text-lg text-slate-950 mt-0.5">
            {selectedEvent.name}
          </h3>
          <p className="font-mono text-xs text-slate-600 mt-0.5">
            Registered for: <strong>{formData.fullName}</strong> ({formData.email})
          </p>
        </div>

        <div className="text-right sm:text-right shrink-0">
          <span className="font-mono text-[10px] uppercase font-bold text-slate-500 block">
            {paymentMode === 'cash' ? 'CASH AMOUNT:' : 'TOTAL PAYABLE:'}
          </span>
          <div className="font-headline font-black text-3xl sm:text-4xl text-[#2B59FF] tracking-tight">
            ₹{paymentMode === 'cash' && Number(cashAmount) > 0 ? Math.round(Number(cashAmount)) : amount}
          </div>
          <span className="font-mono text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-300 font-bold">
            {paymentMode === 'cash' ? 'Cash Mode Selected' : 'Verified Pass Entry Fee'}
          </span>
        </div>
      </div>

      {/* Payment Mode Selector: Both buttons when both allowed, single-mode badge when locked by Admin */}
      {allowOnline && allowCash ? (
        <div className="mb-8">
          <span className="block text-[11px] font-mono font-bold uppercase tracking-wider text-slate-600 mb-2">
            Select Payment Mode
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handlePaymentModeSwitch('upi')}
              className={`flex items-center gap-3 p-4 rounded-2xl border-[1.5px] text-left transition-all ${
                paymentMode === 'upi'
                  ? 'bg-slate-950 text-white border-slate-950 shadow-solid-pop'
                  : 'bg-[#F6F7F9] text-slate-800 border-slate-300 hover:border-slate-900'
              }`}
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                paymentMode === 'upi'
                  ? 'bg-[#2B59FF] text-white border-blue-400'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}>
                <QrCode className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="font-headline font-bold text-sm flex items-center gap-2">
                  <span>Online Payment (UPI)</span>
                  {paymentMode === 'upi' && (
                    <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#CCFF00] text-slate-950 font-black">
                      ACTIVE
                    </span>
                  )}
                </div>
                <p className={`font-mono text-[11px] truncate ${paymentMode === 'upi' ? 'text-slate-300' : 'text-slate-500'}`}>
                  Scan QR &amp; submit 12-digit UTR
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handlePaymentModeSwitch('cash')}
              className={`flex items-center gap-3 p-4 rounded-2xl border-[1.5px] text-left transition-all ${
                paymentMode === 'cash'
                  ? 'bg-slate-950 text-white border-slate-950 shadow-solid-pop'
                  : 'bg-[#F6F7F9] text-slate-800 border-slate-300 hover:border-slate-900'
              }`}
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                paymentMode === 'cash'
                  ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                  : 'bg-white text-emerald-700 border-slate-300'
              }`}>
                <Banknote className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="font-headline font-bold text-sm flex items-center gap-2">
                  <span>Cash Mode</span>
                  {paymentMode === 'cash' && (
                    <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#CCFF00] text-slate-950 font-black">
                      OPEN
                    </span>
                  )}
                </div>
                <p className={`font-mono text-[11px] truncate ${paymentMode === 'cash' ? 'text-slate-300' : 'text-slate-500'}`}>
                  Enter amount &amp; Cash Mode PIN
                </p>
              </div>
            </button>
          </div>
        </div>
      ) : (
        <div className="mb-6 px-4 py-2.5 rounded-2xl bg-slate-950 text-white font-mono text-xs font-bold flex items-center justify-between gap-2">
          <span className="text-[#CCFF00]">
            {allowCash ? 'PASS-ONLY CASH MODE ACTIVE' : 'PASS-ONLY ONLINE UPI MODE ACTIVE'}
          </span>
          <span className="text-[11px] text-slate-300">
            {allowCash ? 'Online UPI disabled by Admin' : 'Cash Counter disabled by Admin'}
          </span>
        </div>
      )}

      {paymentMode === 'cash' ? (
        /* Authorized Cash Mode Panel */
        <form onSubmit={handleSubmit} className="space-y-6 pt-2">
          <div className="p-5 sm:p-6 rounded-3xl bg-emerald-50/70 border-[1.5px] border-slate-900 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-900/10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-950 text-[#CCFF00] flex items-center justify-center">
                  <Banknote className="w-5 h-5" />
                </div>
                <div>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-800 block">
                    ON-CAMPUS CASH COUNTER // PIN PROTECTED
                  </span>
                  <h3 className="font-headline font-black text-lg text-slate-950">
                    Cash Payment Verification
                  </h3>
                </div>
              </div>
              <span className="font-mono text-[10px] font-bold px-2.5 py-1 rounded-full bg-white border border-slate-900 text-slate-950">
                Standard Fee: ₹{amount}
              </span>
            </div>

            {error && (
              <div className="p-4 rounded-2xl bg-red-50 border-[1.5px] border-red-500 text-red-900 text-xs font-mono flex items-start gap-3">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="block font-bold">Cash Payment Blocked:</strong>
                  <span>{error}</span>
                </div>
              </div>
            )}

            {/* Amount Input */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-mono font-bold uppercase tracking-wider text-slate-700">
                  Cash Amount Received (INR) <span className="text-red-600">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setCashAmount(String(amount))}
                  className="font-mono text-[10px] font-bold text-[#2B59FF] hover:underline"
                >
                  Reset to ₹{amount}
                </button>
              </div>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 font-headline font-black text-base text-slate-600">
                  ₹
                </span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={cashAmount}
                  onChange={(e) => setCashAmount(e.target.value)}
                  placeholder={String(amount)}
                  className="w-full pl-9 pr-4 py-3 rounded-2xl bg-white border-[1.5px] border-slate-900 focus:border-[#2B59FF] text-sm font-mono font-bold text-slate-950 focus:outline-none transition-colors"
                />
              </div>
              <p className="font-mono text-[11px] text-slate-600 mt-1">
                Enter the cash amount collected for this registration (default tier fee: ₹{amount}).
              </p>
            </div>

            {/* Cash Mode PIN Input */}
            <div>
              <label className="block text-xs font-mono font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Authorized Cash Mode PIN <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-500 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showCashPin ? "text" : "password"}
                  required
                  autoComplete="off"
                  value={cashPin}
                  onChange={(e) => setCashPin(e.target.value)}
                  placeholder="Enter authorized Cash Mode PIN"
                  className="w-full pl-11 pr-12 py-3 rounded-2xl bg-white border-[1.5px] border-slate-900 focus:border-[#2B59FF] text-sm font-mono font-bold tracking-wider text-slate-950 focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowCashPin((prev) => !prev)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-950"
                  aria-label={showCashPin ? "Hide PIN" : "Show PIN"}
                >
                  {showCashPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="font-mono text-[11px] text-slate-600 mt-1">
                Only authorized YUNIFEST cash desk coordinators have the Cash Mode PIN.
              </p>
            </div>

            {/* Cash Instant Confirmation Notice */}
            <div className="p-4 rounded-2xl bg-[#FEF08A]/50 border border-slate-900 text-xs text-slate-800 space-y-1 font-display">
              <div className="flex items-center gap-2 font-headline font-bold text-slate-950 uppercase text-[11px]">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span>Instant Cash Receipt &amp; Pass Issuance:</span>
              </div>
              <p className="text-slate-700 leading-relaxed text-xs">
                Once the cash amount and authorized PIN are verified, this registration will be marked <strong>Confirmed (Cash Paid)</strong> immediately and tracked under Cash Payments in the Admin Portal.
              </p>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-voltage w-full py-4 text-xs sm:text-sm font-bold uppercase tracking-wider justify-center shadow-solid-pop hover:-translate-y-0.5 transition-all"
              >
                <span>
                  {isSubmitting
                    ? "VERIFYING PIN & ISSUING PASS..."
                    : `CONFIRM CASH PAYMENT (₹${Number(cashAmount) > 0 ? Math.round(Number(cashAmount)) : amount})`}
                </span>
                <CheckCircle2 className="w-4 h-4 ml-1" />
              </button>
            </div>
          </div>
        </form>
      ) : (
        <>
      {/* QR Code & UPI Instructions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8 items-start">
        
        {/* Official Federal Bank UPI QR Display Card */}
        <div className="flex flex-col items-center p-6 rounded-3xl bg-slate-950 text-white border-[1.5px] border-slate-900 shadow-sm relative overflow-hidden">
          <div className="absolute -top-12 -right-12 w-32 h-32 bg-[#CCFF00]/20 rounded-full blur-2xl pointer-events-none" />
          
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[#CCFF00] font-mono text-[10px] font-bold uppercase tracking-wider mb-4">
            <span className="w-2 h-2 rounded-full bg-[#CCFF00] animate-pulse" />
            <span>FEDERAL BANK MERCHANT QR</span>
          </div>

          {/* Authentic High-Resolution QR Code Extracted Directly from Federal Bank PDF */}
          <div className="p-3 bg-white rounded-2xl shadow-inner border-[1.5px] border-slate-300 relative group">
            <img 
              src="/official-upi-qr.png" 
              alt="Official Federal Bank UPI QR Code" 
              className="w-48 h-48 sm:w-52 sm:h-52 object-contain rounded-lg"
            />
          </div>

          {/* Payee Info Box */}
          <div className="mt-3 text-center w-full px-2">
            <span className="font-mono text-[11px] text-slate-300 font-bold block truncate" title={beneficiaryName}>
              {beneficiaryName}
            </span>
            <span className="font-mono text-xs text-emerald-400 font-black tracking-wider block mt-0.5">
              {officialUpiId}
            </span>
            <div className="mt-2 inline-flex items-center gap-1.5 font-headline font-black text-2xl text-white">
              <span>₹{amount}</span>
              <span className="text-xs font-mono text-slate-400 font-normal">INR</span>
            </div>
          </div>

          {/* Scan & Pay Actions: Download to Gallery & View PDF Standee */}
          <div className="mt-4 flex flex-col w-full gap-2.5 pt-2.5 border-t border-white/10">
            {/* Download QR to Photo Gallery (For PhonePe / GPay Gallery Scan) */}
            <a
              href="/official-upi-qr.png"
              download="yunifest-official-upi-qr.png"
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#FEF08A] hover:bg-[#CCFF00] text-slate-950 font-mono text-xs font-bold transition-all shadow-md active:scale-95 border-[1.5px] border-slate-900 group"
              title="Download official QR Code to scan directly from your phone gallery"
            >
              <Download className="w-4 h-4 text-slate-950 group-hover:translate-y-0.5 transition-transform" />
              <span>DOWNLOAD QR TO GALLERY</span>
            </a>

            {/* View Official Bank Standee PDF */}
            <a
              href="/federal-bank-upi-qr.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-mono text-[11px] font-bold border border-white/15 transition-all text-center"
              title="Open Official Federal Bank Payment Standee PDF"
            >
              <FileText className="w-3.5 h-3.5 text-[#FEF08A]" />
              <span>View Official Bank Standee (PDF) ↗</span>
            </a>

            <div className="text-center font-mono text-[10px] text-slate-400">
              <span>Scan directly with <strong>GPay, PhonePe, Paytm, or BHIM</strong></span>
            </div>
          </div>
        </div>

        {/* UPI ID & Steps */}
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-mono font-bold uppercase tracking-wider text-slate-700">
                Official Festival UPI ID:
              </label>
              <span className="font-mono text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-300 font-bold">
                ✓ VERIFIED
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={officialUpiId}
                className="w-full px-4 py-3 rounded-xl bg-[#F6F7F9] border-[1.5px] border-slate-900 font-mono text-sm font-bold text-slate-950 focus:outline-none select-all"
              />
              <button
                type="button"
                onClick={handleCopyUpi}
                className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl bg-[#FEF08A] hover:bg-[#CCFF00] text-slate-950 font-mono text-xs font-bold border-[1.5px] border-slate-900 transition-colors shrink-0 shadow-sm"
              >
                {copiedUpi ? <Check className="w-4 h-4 text-emerald-800" /> : <Copy className="w-4 h-4" />}
                <span>{copiedUpi ? 'COPIED' : 'COPY'}</span>
              </button>
            </div>
          </div>

          {/* Account Verified Details Pill */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-300 text-xs font-mono space-y-1.5">
            <div className="flex justify-between items-start gap-2">
              <span className="text-slate-500 shrink-0">Beneficiary:</span>
              <span className="font-bold text-slate-950 text-right leading-tight">
                {beneficiaryName}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Partner Bank:</span>
              <span className="font-bold text-slate-950">{partnerBank}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Supported:</span>
              <span className="font-bold text-slate-950">GPay, PhonePe, Paytm, BHIM, UPI</span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#E0E7FF]/60 border border-blue-300 text-xs font-display text-slate-700 space-y-2.5">
            <h4 className="font-bold text-[#2B59FF] uppercase tracking-wider flex items-center gap-1.5 font-mono text-[11px]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>How to Pay (Scan &amp; Pay or Gallery):</span>
            </h4>
            
            <div className="space-y-2 text-slate-700 font-sans text-xs">
              <div className="p-2.5 rounded-xl bg-white border border-blue-200 space-y-1">
                <strong className="text-slate-900 font-bold block font-mono text-[11px]">
                  Method 1: Scan Directly (If viewing on PC / Laptop)
                </strong>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Open <strong>Google Pay, PhonePe, Paytm, or BHIM</strong> &rarr; scan the Federal Bank QR code on screen &rarr; pay <strong>₹{amount}</strong>.
                </p>
              </div>

              <div className="p-2.5 rounded-xl bg-white border border-blue-200 space-y-1">
                <strong className="text-slate-900 font-bold block font-mono text-[11px]">
                  Method 2: Scan from Gallery (If viewing on your Phone)
                </strong>
                <ol className="list-decimal list-inside space-y-0.5 text-slate-600 text-[11px] leading-relaxed">
                  <li>Tap <strong>"DOWNLOAD QR TO GALLERY"</strong> button above.</li>
                  <li>Open <strong>PhonePe, Google Pay, or Paytm</strong>.</li>
                  <li>Tap the <strong>Scanner icon</strong> &rarr; tap the <strong>Gallery icon</strong> &rarr; select the downloaded QR.</li>
                  <li>Enter <strong>₹{amount}</strong> &amp; complete payment.</li>
                </ol>
              </div>

              <div className="p-2.5 rounded-xl bg-white border border-blue-200 space-y-1">
                <strong className="text-slate-900 font-bold block font-mono text-[11px]">
                  Method 3: Pay to UPI ID
                </strong>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Tap <strong>COPY</strong> next to <strong>{officialUpiId}</strong> above &rarr; open your UPI app &rarr; tap <strong>Pay to UPI ID</strong> &rarr; paste &amp; pay <strong>₹{amount}</strong>.
                </p>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* Verification Submission Form */}
      <form onSubmit={handleSubmit} className="space-y-6 pt-6 border-t-[1.5px] border-slate-900/10">
        
        {error && (
          <div className="p-4 rounded-2xl bg-red-50 border-[1.5px] border-red-500 text-red-900 text-xs font-mono flex items-start gap-3">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <strong className="block font-bold">Submission Incomplete:</strong>
              <span>{error}</span>
            </div>
          </div>
        )}

        {/* 12-Digit UTR Number Only */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-mono font-bold uppercase tracking-wider text-slate-700">
              12-Digit UTR Number Only <span className="text-red-600">*</span>
            </label>
            <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border ${
              transactionId.length === 12
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                : 'bg-amber-50 text-amber-800 border-amber-300'
            }`}>
              {transactionId.length} / 12 DIGITS
            </span>
          </div>
          <input
            type="text"
            inputMode="numeric"
            pattern="\d{12}"
            maxLength={12}
            required
            value={transactionId}
            onChange={(e) => setTransactionId(e.target.value.replace(/\D/g, '').slice(0, 12))}
            placeholder="e.g. 430128910482 (12 digits only)"
            className="w-full px-4 py-3 rounded-2xl bg-[#F6F7F9] border-[1.5px] border-slate-900 focus:border-[#2B59FF] text-sm font-mono font-bold tracking-wider text-slate-950 focus:outline-none transition-colors"
          />
          <p className="font-mono text-[11px] text-slate-500 mt-1">
            Only a 12-digit numeric UTR number is allowed (e.g. 430128910482). Transaction IDs (letters or non-12-digit numbers) are not accepted. Duplicate UTRs are rejected.
          </p>
        </div>

        {/* Upload Screenshot */}
        <div>
          <label className="block text-xs font-mono font-bold uppercase tracking-wider text-slate-700 mb-1.5">
            Upload Payment Receipt Screenshot <span className="text-red-600">*</span>
          </label>
          
          <div className="p-6 rounded-2xl border-2 border-dashed border-slate-400 hover:border-slate-900 transition-colors bg-[#F6F7F9] text-center">
            {(previewUrl || screenshotUrl) ? (
              <div className="space-y-3">
                <div className="relative max-w-xs mx-auto rounded-xl overflow-hidden border-[1.5px] border-slate-900 shadow-md bg-white">
                  <img 
                    src={previewUrl || screenshotUrl || ''} 
                    alt="Payment Receipt Preview" 
                    className="w-full max-h-56 object-contain bg-slate-50" 
                  />
                  <div className="absolute top-2 right-2">
                    <span className="font-mono text-[9px] font-black uppercase tracking-wider bg-slate-950/80 text-white px-2 py-0.5 rounded-full backdrop-blur-sm">
                      ✓ Preview
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-300 inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate max-w-[180px]">{screenshotFileName || "Receipt Selected"}</span>
                  </span>

                  {isCompressing && (
                    <span className="font-mono text-[11px] text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 animate-pulse">
                      Optimizing for upload...
                    </span>
                  )}

                  <label className="cursor-pointer text-xs font-mono font-bold text-[#2B59FF] hover:underline px-2 py-1">
                    Change Screenshot
                    <input
                      type="file"
                      accept="image/*,.heic,.heif"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setPreviewUrl(null);
                      setScreenshotUrl(null);
                      setScreenshotFileName('');
                    }}
                    className="text-xs font-mono font-bold text-red-600 hover:text-red-800 px-2 py-1"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <label className="cursor-pointer flex flex-col items-center justify-center space-y-2 py-3">
                <div className="w-14 h-14 rounded-2xl bg-white border border-slate-300 flex items-center justify-center text-slate-600 shadow-sm hover:scale-105 transition-transform">
                  <Upload className="w-7 h-7 text-[#2B59FF]" />
                </div>
                <div>
                  <span className="text-sm font-display font-bold text-slate-900 block">
                    Click to upload payment screenshot
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 block mt-0.5">
                    Supports PNG, JPG, JPEG, WEBP from your phone or gallery
                  </span>
                </div>
                <input
                  type="file"
                  accept="image/*,.heic,.heif"
                  required
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            )}
          </div>
        </div>

        {/* Verification Notice */}
        <div className="p-4 rounded-2xl bg-[#FEF08A]/40 border border-slate-900 text-xs text-slate-800 space-y-1 font-display">
          <div className="flex items-center gap-2 font-headline font-bold text-slate-950 uppercase text-[11px]">
            <Clock className="w-4 h-4 text-[#2B59FF]" />
            <span>Manual Verification Workflow:</span>
          </div>
          <p className="text-slate-700 leading-relaxed text-xs">
            Once submitted, your registration will be set to <strong>Pending Verification</strong>. The Accounts &amp; Payment Desk will manually verify the UTR and timestamp against incoming Federal Bank statements. Upon confirmation, your final QR festival badge will be dispatched to <strong>{formData.email}</strong>.
          </p>
        </div>

        {/* Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="btn-voltage w-full py-4 text-xs sm:text-sm font-bold uppercase tracking-wider justify-center shadow-solid-pop hover:-translate-y-0.5 transition-all"
          >
            <span>
              {isSubmitting ? "LOGGING PAYMENT & REGISTRATION..." : `SUBMIT PAYMENT FOR VERIFICATION (₹${amount})`}
            </span>
            <CheckCircle2 className="w-4 h-4 ml-1" />
          </button>
        </div>

      </form>
        </>
      )}

    </div>
  );
};
