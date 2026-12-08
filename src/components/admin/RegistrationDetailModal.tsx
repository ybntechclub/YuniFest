import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  RegistrationRecord,
  RegistrationStatus,
  ParticipantType,
  EventItem,
} from '../../types/database';
import { 
  X, CheckCircle, Clock, XCircle, AlertCircle, User, Building, Phone, Mail, 
  Award, ShieldCheck, Sparkles, CreditCard, FileImage, ExternalLink, Folder, 
  Trash2, Calendar, Gamepad2, Palette, Shirt, Pencil, Save
} from 'lucide-react';
import { isGoogleDriveUrl, getDriveDirectImageUrl, getDrivePreviewUrl, getDriveViewUrl, GOOGLE_DRIVE_FOLDER_URL } from '../../lib/driveUpload';
import { sendRegistrationConfirmationEmail } from '../../lib/emailService';
import {
  extractRegistrationEvents,
  RegistrationUpdateInput,
} from '../../lib/registrationStore';
import { INITIAL_EVENTS } from '../../data/initialEvents';

interface RegistrationDetailModalProps {
  registration: RegistrationRecord | null;
  events?: EventItem[];
  initialEditMode?: boolean;
  onClose: () => void;
  onStatusUpdate: (regId: string, newStatus: RegistrationStatus) => Promise<void>;
  onSaveDetails?: (
    regIdOrCode: string,
    updates: RegistrationUpdateInput
  ) => Promise<{ success: boolean; data?: RegistrationRecord; error?: string }>;
  onDelete?: (regId: string) => Promise<void>;
}

export const RegistrationDetailModal: React.FC<RegistrationDetailModalProps> = ({
  registration,
  events = INITIAL_EVENTS,
  initialEditMode = false,
  onClose,
  onStatusUpdate,
  onSaveDetails,
  onDelete,
}) => {
  if (!registration) return null;

  const [currentStatus, setCurrentStatus] = useState<RegistrationStatus>(registration.registration_status);
  const [isUpdating, setIsUpdating] = useState(false);
  const [verifiedNotice, setVerifiedNotice] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'image' | 'iframe'>('image');
  const [imgFailed, setImgFailed] = useState(false);
  const [isSendingMail, setIsSendingMail] = useState(false);
  const [emailSentNotice, setEmailSentNotice] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const [isEditing, setIsEditing] = useState<boolean>(initialEditMode);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Catalog partitioned by festival day for Event Day dropdowns
  const day1Options = useMemo(() => events.filter((e) => e.event_day === 'day_1'), [events]);
  const day2Options = useMemo(() => events.filter((e) => e.event_day === 'day_2'), [events]);
  const day3Options = useMemo(() => events.filter((e) => e.event_day === 'day_3'), [events]);
  const otherOptions = useMemo(
    () =>
      events.filter(
        (e) => e.event_day !== 'day_1' && e.event_day !== 'day_2' && e.event_day !== 'day_3'
      ),
    [events]
  );

  // Edit Form Fields
  const [editFullName, setEditFullName] = useState('');
  const [editStudentId, setEditStudentId] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editParticipantType, setEditParticipantType] = useState<ParticipantType>('ybn_student');
  const [editInstitutionName, setEditInstitutionName] = useState('');
  const [editInstitutionLocation, setEditInstitutionLocation] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editCourse, setEditCourse] = useState('');
  const [editAcademicYear, setEditAcademicYear] = useState('1st Year');

  const [editDay1Id, setEditDay1Id] = useState('');
  const [editDay2Id, setEditDay2Id] = useState('');
  const [editDay3Id, setEditDay3Id] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editTeamName, setEditTeamName] = useState('');
  const [editTeamDetails, setEditTeamDetails] = useState('');

  // Event-specific details
  const [editQuizTeamName, setEditQuizTeamName] = useState('');
  const [editFoodStallDept, setEditFoodStallDept] = useState('');
  const [editGameChoice, setEditGameChoice] = useState('BGMI (Battlegrounds Mobile)');
  const [editGameIgn, setEditGameIgn] = useState('');
  const [editGameId, setEditGameId] = useState('');
  const [editFaceArtCategory, setEditFaceArtCategory] = useState('Face Painting');
  const [editModelPartnerName, setEditModelPartnerName] = useState('');
  const [editIksFormat, setEditIksFormat] = useState('Working / Static 3D Model');
  const [editRampWalkTheme, setEditRampWalkTheme] = useState('Waste to Wow (Eco / Upcycled Couture)');

  // Payment & status fields
  const [editStatus, setEditStatus] = useState<RegistrationStatus>(registration.registration_status);
  const [editPaymentMethod, setEditPaymentMethod] = useState<'upi' | 'cash'>(
    registration.payment_method || 'upi'
  );
  const [editAmountInr, setEditAmountInr] = useState<string>(
    String(registration.amount_inr || (registration.participant_type === 'ybn_student' ? 399 : 499))
  );
  const [editTransactionId, setEditTransactionId] = useState<string>(registration.transaction_id || '');

  // Prevent background scroll and bind Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  // Populate edit fields from registration record + extracted 3-day itinerary
  const hydrateEditForm = (reg: RegistrationRecord) => {
    const summary = extractRegistrationEvents(reg, events);
    const resolveSelectValue = (entryId?: string, entrySlug?: string): string => {
      if (!entryId && !entrySlug) return '';
      const matched = events.find(
        (e) =>
          (entryId && (e.id === entryId || e.slug === entryId)) ||
          (entrySlug && e.slug === entrySlug)
      );
      return matched ? matched.id : entryId || '';
    };

    const sp = reg.event_specific_data || {};
    setEditFullName(reg.full_name || '');
    setEditStudentId(reg.student_id_number || '');
    setEditEmail(reg.email || '');
    setEditMobile(reg.mobile || '');
    setEditParticipantType(reg.participant_type);
    setEditInstitutionName(reg.institution_name || '');
    setEditInstitutionLocation(reg.institution_location || '');
    setEditDepartment(reg.department || '');
    setEditCourse(reg.course || '');
    setEditAcademicYear(reg.academic_year || '1st Year');

    setEditDay1Id(resolveSelectValue(summary.day1Event?.id, summary.day1Event?.slug));
    setEditDay2Id(resolveSelectValue(summary.day2Event?.id, summary.day2Event?.slug));
    setEditDay3Id(resolveSelectValue(summary.day3Event?.id, summary.day3Event?.slug));
    setEditCategory(reg.participation_category || '');
    setEditTeamName(reg.team_name || '');
    setEditTeamDetails(reg.team_details || '');

    setEditQuizTeamName(sp.quizTeamName || '');
    setEditFoodStallDept(sp.foodStallDepartment || '');
    setEditGameChoice(sp.gameChoice || 'BGMI (Battlegrounds Mobile)');
    setEditGameIgn(sp.gameIgn || '');
    setEditGameId(sp.gameId || '');
    setEditFaceArtCategory(sp.faceArtCategory || reg.face_art_category || 'Face Painting');
    setEditModelPartnerName(sp.modelPartnerName || '');
    setEditIksFormat(sp.iksFormat || reg.iks_presentation_format || 'Working / Static 3D Model');
    setEditRampWalkTheme(sp.rampWalkTheme || reg.ramp_walk_theme || 'Waste to Wow (Eco / Upcycled Couture)');

    setEditStatus(reg.registration_status);
    setEditPaymentMethod(reg.payment_method || 'upi');
    setEditAmountInr(String(reg.amount_inr || (reg.participant_type === 'ybn_student' ? 399 : 499)));
    setEditTransactionId(reg.transaction_id || '');
    setEditError(null);
  };

  // Keep internal status & edit form synced if parent registration or initialEditMode changes
  useEffect(() => {
    setCurrentStatus(registration.registration_status);
    hydrateEditForm(registration);
  }, [registration, events]);

  useEffect(() => {
    setIsEditing(initialEditMode);
    setEditError(null);
  }, [initialEditMode, registration.id]);

  const handleSaveEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveDetails || isSavingEdit) return;

    setIsSavingEdit(true);
    setEditError(null);
    setVerifiedNotice(null);

    try {
      const day1Obj = events.find((ev) => ev.id === editDay1Id);
      const day2Obj = events.find((ev) => ev.id === editDay2Id);
      const day3Obj = events.find((ev) => ev.id === editDay3Id);

      const updates: RegistrationUpdateInput = {
        full_name: editFullName.trim(),
        student_id_number: editStudentId.trim(),
        email: editEmail.trim(),
        mobile: editMobile.replace(/\D/g, '').slice(0, 10),
        participant_type: editParticipantType,
        institution_name:
          editParticipantType === 'ybn_student'
            ? editInstitutionName.trim() || 'YBN University, Ranchi'
            : editInstitutionName.trim(),
        institution_location:
          editParticipantType === 'outside_student' ? editInstitutionLocation.trim() : null,
        department: editParticipantType === 'ybn_student' ? editDepartment.trim() : editDepartment.trim() || null,
        course: editCourse.trim(),
        academic_year: editAcademicYear,
        day_1_event_id: editDay1Id || null,
        day_2_event_id: editDay2Id || null,
        day_3_event_id: editDay3Id || null,
        participation_category: editCategory.trim() || null,
        team_name: editTeamName.trim() || null,
        team_details: editTeamDetails.trim() || null,
        registration_status: editStatus,
        payment_method: editPaymentMethod,
        amount_inr: Number(editAmountInr),
        transaction_id: editPaymentMethod === 'cash' ? null : editTransactionId.trim() || null,
        event_specific_data: {
          quizTeamName: day1Obj?.slug === 'quiz-competition' ? editQuizTeamName.trim() || undefined : undefined,
          foodStallDepartment:
            day1Obj?.slug === 'food-fest-flea-market' ? editFoodStallDept.trim() || editDepartment.trim() || undefined : undefined,
          gameChoice: day1Obj?.slug === 'gaming-tournament' ? editGameChoice : undefined,
          gameIgn: day1Obj?.slug === 'gaming-tournament' ? editGameIgn.trim() || undefined : undefined,
          gameId: day1Obj?.slug === 'gaming-tournament' ? editGameId.trim() || undefined : undefined,
          faceArtCategory: day1Obj?.slug === 'face-painting' ? editFaceArtCategory : undefined,
          modelPartnerName: day1Obj?.slug === 'face-painting' ? editModelPartnerName.trim() || undefined : undefined,
          iksFormat:
            day1Obj?.slug === 'model-presentation' || day1Obj?.slug === 'poster-making'
              ? editIksFormat
              : undefined,
          rampWalkTheme: day3Obj?.slug === 'ramp-walk-fashion-show' ? editRampWalkTheme : undefined,
          // Also keep Day 2 team_name clear in view
          ...(day2Obj ? {} : {}),
        },
      };

      const res = await onSaveDetails(registration.registration_code || registration.id, updates);
      if (res.success) {
        setCurrentStatus(res.data?.registration_status || editStatus);
        setIsEditing(false);
        setVerifiedNotice(
          `Saved changes for ${res.data?.registration_code || registration.registration_code} and synced to database.`
        );
      } else {
        setEditError(res.error || 'Could not save changes.');
      }
    } catch (err: any) {
      setEditError(err?.message || 'Unexpected error saving changes.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const isDrive = isGoogleDriveUrl(registration.payment_screenshot_url);
  const directImgUrl = isDrive ? getDriveDirectImageUrl(registration.payment_screenshot_url) : registration.payment_screenshot_url;
  const driveEmbedUrl = isDrive ? getDrivePreviewUrl(registration.payment_screenshot_url) : '';
  const driveViewUrl = isDrive ? (getDriveViewUrl(registration.payment_screenshot_url) || registration.payment_screenshot_url) : registration.payment_screenshot_url;

  const handleStatusChange = async (status: RegistrationStatus) => {
    setIsUpdating(true);
    await onStatusUpdate(registration.id, status);
    setCurrentStatus(status);
    setIsUpdating(false);
  };

  // Wheel listener on outer card to guarantee smooth mouse-wheel scrolling even if cursor hovers over header
  const handleCardWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (scrollContainerRef.current && !scrollContainerRef.current.contains(e.target as Node)) {
      scrollContainerRef.current.scrollTop += e.deltaY;
    }
  };

  // 3-Day Itinerary Data Resolution
  const eventData = registration.event_specific_data || {};
  const extractedSummary = extractRegistrationEvents(registration, events);

  const day1Name =
    extractedSummary.day1Event?.name ||
    'General Visitor / Internal Attendance (No Competition)';
  const day2Name =
    extractedSummary.day2Event?.name ||
    'General Visitor / Internal Attendance (No Competition)';
  const day3Name =
    extractedSummary.day3Event?.name ||
    'Grand Runway & EDM DJ Concert (Audience Entry)';

  // Check whether participant actually selected the corresponding events across the 3 days
  const isGaming = Boolean(
    extractedSummary.day1Event?.slug?.toLowerCase().includes('gaming') ||
    extractedSummary.day1Event?.name?.toLowerCase().includes('gaming')
  );

  const isRampWalk = Boolean(
    extractedSummary.day3Event?.slug?.toLowerCase().includes('ramp') ||
    extractedSummary.day3Event?.name?.toLowerCase().includes('ramp')
  );

  const isIksOrModel = Boolean(
    extractedSummary.day1Event?.slug?.toLowerCase().includes('model') ||
    extractedSummary.day1Event?.slug?.toLowerCase().includes('poster') ||
    extractedSummary.day1Event?.slug?.toLowerCase().includes('iks') ||
    extractedSummary.day1Event?.name?.toLowerCase().includes('model') ||
    extractedSummary.day1Event?.name?.toLowerCase().includes('poster')
  );

  const isFaceArt = Boolean(
    extractedSummary.day1Event?.slug?.toLowerCase().includes('face') ||
    extractedSummary.day1Event?.slug?.toLowerCase().includes('tattoo') ||
    extractedSummary.day1Event?.name?.toLowerCase().includes('face')
  );

  const squadMembers = isGaming ? eventData.squadMembers : null;
  const isDuo = isGaming && (eventData.gamingFormat === 'duo' || (Array.isArray(squadMembers) && squadMembers.length === 2));
  const rampWalkTheme = isRampWalk ? (eventData.rampWalkTheme || registration.ramp_walk_theme) : null;
  const iksFormat = isIksOrModel ? (eventData.iksFormat || registration.iks_presentation_format) : null;
  const faceArtCategory = isFaceArt ? (eventData.faceArtCategory || registration.face_art_category) : null;
  const modelPartnerName = isFaceArt ? eventData.modelPartnerName : null;

  const editingDay1Obj = events.find((e) => e.id === editDay1Id);
  const editingDay3Obj = events.find((e) => e.id === editDay3Id);

  return (
    <div 
      data-lenis-prevent="true"
      onClick={onClose}
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 md:p-6 animate-fadeIn"
      role="dialog"
      aria-modal="true"
    >
      {/* Outer Card with flex layout: Sticky Header, Smooth Mouse-Scrollable Body, Clean Footer */}
      <div 
        data-lenis-prevent="true"
        onClick={(e) => e.stopPropagation()}
        onWheel={handleCardWheel}
        className="relative w-full max-w-2xl bg-white border-[1.5px] sm:border-[2px] border-slate-900 rounded-[24px] sm:rounded-[32px] shadow-solid-pop-lg text-slate-950 my-auto max-h-[94vh] sm:max-h-[90vh] flex flex-col overflow-hidden"
      >
        
        {/* Pinned Header */}
        <div className="p-4 sm:p-6 md:p-7 pb-3 sm:pb-4 shrink-0 border-b-[1.5px] border-slate-900/10 bg-white relative z-10">
          <div className="absolute top-3.5 right-3.5 sm:top-5 sm:right-5 flex items-center gap-2 z-20">
            {onSaveDetails && (
              <button
                type="button"
                onClick={() => {
                  if (isEditing) {
                    hydrateEditForm(registration);
                    setIsEditing(false);
                  } else {
                    hydrateEditForm(registration);
                    setIsEditing(true);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] font-mono font-bold border border-slate-900 shadow-sm transition-colors ${
                  isEditing
                    ? 'bg-amber-100 hover:bg-amber-200 text-slate-950'
                    : 'bg-[#CCFF00] hover:bg-lime-300 text-slate-950'
                }`}
              >
                <Pencil className="w-3 h-3" />
                <span>{isEditing ? 'Cancel Edit' : 'Edit Data'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 sm:p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-950 border border-slate-900 shadow-sm transition-transform hover:scale-105"
              aria-label="Close modal"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 mb-2 pr-28 sm:pr-36 flex-wrap">
            <span className="font-mono text-xs sm:text-sm font-black text-[#2B59FF] px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 select-all">
              {registration.registration_code}
            </span>
            <span className={`text-[10px] sm:text-[11px] font-mono font-bold uppercase tracking-wider px-2 sm:px-2.5 py-0.5 rounded-full border ${
              registration.participant_type === 'ybn_student'
                ? 'bg-[#FEF08A] text-slate-950 border-slate-900'
                : 'bg-[#E0E7FF] text-[#2B59FF] border-blue-300'
            }`}>
              {registration.participant_type === 'ybn_student' ? "YBN Internal Student" : "Visitor (Outside Student)"}
            </span>
            <span className={`text-[9px] sm:text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
              currentStatus === 'confirmed'
                ? 'bg-emerald-100 text-emerald-950 border-emerald-400'
                : 'bg-amber-100 text-amber-950 border-amber-400'
            }`}>
              {currentStatus === 'confirmed' ? "● VERIFIED & CONFIRMED" : `○ ${currentStatus.toUpperCase()}`}
            </span>
          </div>

          <h2 className="font-headline font-black text-xl sm:text-2xl md:text-3xl text-slate-950 truncate">
            {isEditing ? `Editing ${registration.registration_code}` : registration.full_name}
          </h2>
          <p className="font-mono text-[11px] sm:text-xs text-slate-500 mt-1">
            Student ID / Roll No: <strong className="text-slate-900">{registration.student_id_number}</strong>
          </p>
        </div>

        {/* Scrollable Modal Content: Fully responsive to standard mouse wheel scrolling */}
        <div 
          ref={scrollContainerRef}
          data-lenis-prevent="true"
          onWheel={(e) => e.stopPropagation()}
          className="overflow-y-auto p-4 sm:p-6 md:p-7 pt-3 sm:pt-4 space-y-3.5 sm:space-y-4 flex-1 overscroll-contain"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {isEditing && onSaveDetails ? (
            <form onSubmit={handleSaveEdits} className="space-y-4 font-mono text-xs">
              {editError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-400 text-red-900 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{editError}</span>
                </div>
              )}

              {/* 1. Edit 3-Day Festival Events */}
              <div className="p-4 rounded-2xl bg-[#E0E7FF]/40 border-[1.5px] border-slate-900 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase text-[#2B59FF] flex items-center gap-1.5">
                    <Calendar className="w-4 h-4" />
                    <span>1. Edit 3-Day Events (by Day)</span>
                  </span>
                  <span className="text-[10px] text-slate-600">Reg Code: {registration.registration_code}</span>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">
                    Day 1 Event (Dec 10 — Technical &amp; Innovation Day)
                  </label>
                  <select
                    value={editDay1Id}
                    onChange={(e) => setEditDay1Id(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border-[1.5px] border-slate-900 text-xs font-bold text-slate-950 focus:outline-none focus:border-[#2B59FF]"
                  >
                    <option value="">None / General Attendance (No Day 1 Competition)</option>
                    {day1Options.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name}{ev.eligible_participant_types === 'ybn_only' ? ' [YBN Only]' : ''}
                      </option>
                    ))}
                    {otherOptions.length > 0 && (
                      <optgroup label="Other / Special">
                        {otherOptions.map((ev) => (
                          <option key={ev.id} value={ev.id}>{ev.name}</option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">
                    Day 2 Event (Dec 11 — Cultural Showcase &amp; Competitions)
                  </label>
                  <select
                    value={editDay2Id}
                    onChange={(e) => setEditDay2Id(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border-[1.5px] border-slate-900 text-xs font-bold text-slate-950 focus:outline-none focus:border-[#2B59FF]"
                  >
                    <option value="">None / General Attendance (No Day 2 Competition)</option>
                    {day2Options.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name}{ev.eligible_participant_types === 'ybn_only' ? ' [YBN Only]' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">
                    Day 3 Event (Dec 12 — Grand Runway &amp; Finale)
                  </label>
                  <select
                    value={editDay3Id}
                    onChange={(e) => setEditDay3Id(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-white border-[1.5px] border-slate-900 text-xs font-bold text-slate-950 focus:outline-none focus:border-[#2B59FF]"
                  >
                    <option value="">None / General Attendance (Audience for Runway &amp; DJ Night)</option>
                    {day3Options.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.name}{ev.eligible_participant_types === 'ybn_only' ? ' [YBN Only]' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 2. Edit Team & Event-Specific Details */}
              <div className="p-4 rounded-2xl bg-[#FEF08A]/35 border-[1.5px] border-slate-900 space-y-3">
                <span className="font-bold uppercase text-slate-950 block">
                  2. Team, Category &amp; Event Details
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">
                      Team / Squad / Stall / Project Name
                    </label>
                    <input
                      type="text"
                      value={editTeamName}
                      onChange={(e) => setEditTeamName(e.target.value)}
                      placeholder="Leave blank if Solo / None"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950 focus:outline-none focus:border-[#2B59FF]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">
                      Participation Category
                    </label>
                    <input
                      type="text"
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      placeholder="Solo / Duo / Group / Team / Multi"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950 focus:outline-none focus:border-[#2B59FF]"
                    />
                  </div>
                </div>

                {editingDay1Obj?.slug === 'quiz-competition' && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">
                      Quiz Team Name (Day 1 Current Affairs)
                    </label>
                    <input
                      type="text"
                      value={editQuizTeamName}
                      onChange={(e) => setEditQuizTeamName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950 focus:outline-none focus:border-[#2B59FF]"
                    />
                  </div>
                )}

                {editingDay1Obj?.slug === 'food-fest-flea-market' && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">
                      Food Stall Department Name
                    </label>
                    <input
                      type="text"
                      value={editFoodStallDept}
                      onChange={(e) => setEditFoodStallDept(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950 focus:outline-none focus:border-[#2B59FF]"
                    />
                  </div>
                )}

                {editingDay1Obj?.slug === 'gaming-tournament' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">Game</label>
                      <select
                        value={editGameChoice}
                        onChange={(e) => setEditGameChoice(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                      >
                        <option value="BGMI (Battlegrounds Mobile)">BGMI</option>
                        <option value="Free Fire Max">Free Fire Max</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">Player IGN</label>
                      <input
                        type="text"
                        value={editGameIgn}
                        onChange={(e) => setEditGameIgn(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">Player UID</label>
                      <input
                        type="text"
                        value={editGameId}
                        onChange={(e) => setEditGameId(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                      />
                    </div>
                  </div>
                )}

                {editingDay1Obj?.slug === 'face-painting' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">Body Art Format</label>
                      <select
                        value={editFaceArtCategory}
                        onChange={(e) => setEditFaceArtCategory(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                      >
                        <option value="Face Painting">Face Painting</option>
                        <option value="Tattoo Making (Temporary Body Art)">Tattoo Making</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">Model Companion</label>
                      <input
                        type="text"
                        value={editModelPartnerName}
                        onChange={(e) => setEditModelPartnerName(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                      />
                    </div>
                  </div>
                )}

                {editingDay3Obj?.slug === 'ramp-walk-fashion-show' && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">
                      Ramp Walk Theme
                    </label>
                    <select
                      value={editRampWalkTheme}
                      onChange={(e) => setEditRampWalkTheme(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                    >
                      <option value="Waste to Wow (Eco / Upcycled Couture)">Waste to Wow (Eco / Upcycled Couture)</option>
                      <option value="Divas and Beasts (Avant-Garde & Fantasy Glamour)">Divas and Beasts (Avant-Garde &amp; Fantasy Glamour)</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-700 mb-1">
                    Team Members / Event Notes
                  </label>
                  <textarea
                    rows={2}
                    value={editTeamDetails}
                    onChange={(e) => setEditTeamDetails(e.target.value)}
                    placeholder="Optional teammate names or performance notes"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs text-slate-950 resize-none focus:outline-none focus:border-[#2B59FF]"
                  />
                </div>
              </div>

              {/* 3. Edit Participant Identity & Academic Info */}
              <div className="p-4 rounded-2xl bg-[#F6F7F9] border border-slate-300 space-y-3">
                <span className="font-bold uppercase text-slate-950 block">
                  3. Participant Profile &amp; Department
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={editFullName}
                      onChange={(e) => setEditFullName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Student ID / Roll No *</label>
                    <input
                      type="text"
                      required
                      value={editStudentId}
                      onChange={(e) => setEditStudentId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Email *</label>
                    <input
                      type="email"
                      required
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Mobile (10 digits) *</label>
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      value={editMobile}
                      onChange={(e) => setEditMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Participant Type</label>
                    <select
                      value={editParticipantType}
                      onChange={(e) => setEditParticipantType(e.target.value as ParticipantType)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                    >
                      <option value="ybn_student">YBN Internal Student</option>
                      <option value="outside_student">Visiting College Student</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Department / Faculty</label>
                    <input
                      type="text"
                      value={editDepartment}
                      onChange={(e) => setEditDepartment(e.target.value)}
                      placeholder="e.g. Department of Pharmacy"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Institution</label>
                    <input
                      type="text"
                      value={editInstitutionName}
                      onChange={(e) => setEditInstitutionName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Course &amp; Year</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={editCourse}
                        onChange={(e) => setEditCourse(e.target.value)}
                        placeholder="Course"
                        className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                      />
                      <input
                        type="text"
                        value={editAcademicYear}
                        onChange={(e) => setEditAcademicYear(e.target.value)}
                        placeholder="Year"
                        className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* 4. Edit Status & Payment */}
              <div className="p-4 rounded-2xl bg-white border border-slate-300 space-y-3">
                <span className="font-bold uppercase text-slate-950 block">
                  4. Status &amp; Payment Details
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Status</label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as RegistrationStatus)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                    >
                      <option value="confirmed">Confirmed</option>
                      <option value="pending">Pending</option>
                      <option value="waitlisted">Waitlisted</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Payment Method</label>
                    <select
                      value={editPaymentMethod}
                      onChange={(e) => setEditPaymentMethod(e.target.value as 'upi' | 'cash')}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                    >
                      <option value="upi">Online UPI</option>
                      <option value="cash">Cash Counter</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">Amount (INR) *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={editAmountInr}
                      onChange={(e) => setEditAmountInr(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                    />
                  </div>
                  {editPaymentMethod === 'upi' && (
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">UTR / Transaction ID</label>
                      <input
                        type="text"
                        value={editTransactionId}
                        onChange={(e) => setEditTransactionId(e.target.value)}
                        placeholder="12-digit UTR number"
                        className="w-full px-3 py-2 rounded-xl bg-white border border-slate-400 text-xs font-bold text-slate-950"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Save / Cancel Actions */}
              <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    hydrateEditForm(registration);
                    setIsEditing(false);
                  }}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold border border-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-display font-bold border border-slate-900 shadow-sm"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingEdit ? 'Saving to Database...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          ) : (
            <>
              {verifiedNotice && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-400 text-emerald-950 text-xs font-mono font-bold">
                  ✓ {verifiedNotice}
                </div>
              )}

              {/* 3-DAY FESTIVAL ITINERARY BREAKDOWN */}
          <div className="p-3.5 sm:p-5 rounded-2xl bg-gradient-to-br from-[#F6F7F9] to-white border-[1.5px] border-slate-900 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-1.5">
              <span className="font-mono text-[11px] sm:text-xs font-black uppercase text-[#2B59FF] flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#2B59FF]" />
                <span>3-DAY FESTIVAL ITINERARY BREAKDOWN</span>
              </span>
              <span className="font-mono text-[9px] sm:text-[10px] font-bold px-2 sm:px-2.5 py-0.5 rounded-full bg-[#FEF08A] text-slate-950 border border-slate-900">
                PAY ONCE • 3 DAYS ACCESS
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5 font-mono text-xs">
              {/* Day 1 */}
              <div className="p-2.5 sm:p-3 rounded-xl bg-white border border-slate-300 space-y-1 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-400 font-black uppercase">DAY 01 // DEC 10</span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-blue-100 text-blue-900 font-bold">TECH</span>
                </div>
                <span className="font-headline font-bold text-xs text-slate-950 block leading-snug">
                  {day1Name}
                </span>
                <span className="text-[10px] text-slate-500 block truncate">
                  Technical &amp; Innovation Day
                </span>
              </div>

              {/* Day 2 */}
              <div className="p-2.5 sm:p-3 rounded-xl bg-white border border-slate-300 space-y-1 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-400 font-black uppercase">DAY 02 // DEC 11</span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-100 text-purple-900 font-bold">CULTURAL</span>
                </div>
                <span className="font-headline font-bold text-xs text-slate-950 block leading-snug">
                  {day2Name}
                </span>
                <span className="text-[10px] text-slate-500 block truncate">
                  Showcase &amp; Competitions
                </span>
              </div>

              {/* Day 3 */}
              <div className="p-2.5 sm:p-3 rounded-xl bg-white border border-slate-300 space-y-1 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-slate-400 font-black uppercase">DAY 03 // DEC 12</span>
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-pink-100 text-pink-900 font-bold">FINALE</span>
                </div>
                <span className="font-headline font-bold text-xs text-slate-950 block leading-snug">
                  {day3Name}
                </span>
                <span className="text-[10px] text-slate-500 block truncate">
                  Runway &amp; DJ Concert
                </span>
              </div>
            </div>

            {/* Event Specific Sub-Details */}
            {(rampWalkTheme || iksFormat || faceArtCategory || modelPartnerName || (eventData.quizTeamName && eventData.quizTeamName !== registration.team_name)) && (
              <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
                {eventData.quizTeamName && eventData.quizTeamName !== registration.team_name && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                    <span className="text-[10px] text-amber-800 font-bold block uppercase">
                      Buzzer Round Quiz Team (Current Affairs):
                    </span>
                    <strong className="text-amber-950 text-xs mt-0.5 block">{eventData.quizTeamName}</strong>
                  </div>
                )}
                {rampWalkTheme && (
                  <div className="p-2.5 rounded-lg bg-purple-50 border border-purple-200">
                    <span className="text-[10px] text-purple-800 font-bold block uppercase flex items-center gap-1">
                      <Shirt className="w-3 h-3" />
                      <span>Ramp Walk Runway Theme:</span>
                    </span>
                    <strong className="text-purple-950 text-xs mt-0.5 block">{rampWalkTheme}</strong>
                  </div>
                )}

                {iksFormat && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    <span className="text-[10px] text-emerald-800 font-bold block uppercase flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      <span>IKS Presentation Medium:</span>
                    </span>
                    <strong className="text-emerald-950 text-xs mt-0.5 block">{iksFormat}</strong>
                  </div>
                )}

                {(faceArtCategory || modelPartnerName) && (
                  <div className="p-2.5 rounded-lg bg-pink-50 border border-pink-200">
                    <span className="text-[10px] text-pink-800 font-bold block uppercase flex items-center gap-1">
                      <Palette className="w-3 h-3" />
                      <span>Face Art &amp; Canvas Companion:</span>
                    </span>
                    <strong className="text-pink-950 text-xs mt-0.5 block">
                      {faceArtCategory || 'Face Painting'}{modelPartnerName ? ` • Companion: ${modelPartnerName}` : ''}
                    </strong>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Academic & Affiliation Profile */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-[#F6F7F9] border border-slate-300 space-y-2 text-xs font-mono">
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-bold">Institution / College:</span>
              <span className="font-bold text-slate-950 text-xs sm:text-sm">{registration.institution_name}</span>
            </div>
            {registration.department && (
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Department / Faculty:</span>
                <span className="font-bold text-slate-950 text-xs">{registration.department}</span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200">
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Course / Degree:</span>
                <span className="font-bold text-slate-950 text-xs">{registration.course}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Academic Year:</span>
                <span className="font-bold text-slate-950 text-xs">{registration.academic_year}</span>
              </div>
            </div>
          </div>

          {/* Contact Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 text-xs font-mono">
            <div className="p-3 rounded-xl bg-white border border-slate-300">
              <span className="text-slate-500 block text-[10px] uppercase font-bold">EMAIL:</span>
              <span className="font-bold text-slate-950 break-all block mt-0.5">{registration.email}</span>
            </div>
            <div className="p-3 rounded-xl bg-white border border-slate-300">
              <span className="text-slate-500 block text-[10px] uppercase font-bold">PHONE / WHATSAPP:</span>
              <span className="font-bold text-slate-950 truncate block mt-0.5">{registration.mobile}</span>
            </div>
          </div>

          {/* Esports Gaming Squad Credentials */}
          {isGaming && (
            <div className="p-3.5 sm:p-4 rounded-2xl bg-[#E0E7FF]/60 border border-blue-300 space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between">
                <span className="text-blue-950 uppercase font-black flex items-center gap-1.5 text-xs">
                  <Gamepad2 className="w-4 h-4 text-[#2B59FF]" />
                  <span>ESPORTS SQUAD REGISTRATION (4 PLAYERS ROSTER)</span>
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-blue-100 text-blue-900 border border-blue-300 font-bold">
                  {eventData.gameChoice || 'Battle Royale'}
                </span>
              </div>

              {registration.team_name && (
                <div className="flex items-center justify-between bg-white p-2.5 rounded-xl border border-blue-200">
                  <div>
                    <span className="text-slate-500 text-[10px] block uppercase font-bold">Official Squad / Clan Name:</span>
                    <strong className="text-slate-950 text-sm font-headline">{registration.team_name}</strong>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold">
                    {registration.participant_type === 'outside_student' || eventData.gamingFormat === 'visitor_full_squad' || registration.amount_inr === 1499
                      ? 'Full Team Paid (₹1,499)'
                      : eventData.isSquadFounder || registration.participation_category?.includes('Captain')
                      ? '👑 Squad Captain (Founder)'
                      : 'Squad Member (Individual Pass)'}
                  </span>
                </div>
              )}

              {/* Player In-Game Credentials (Single Registration) */}
              {(!squadMembers || !Array.isArray(squadMembers) || squadMembers.length === 0) && (eventData.gameIgn || eventData.gameId) && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-xl bg-white border border-blue-200">
                    <span className="text-[10px] text-slate-500 uppercase block font-bold">In-Game Name (IGN):</span>
                    <span className="font-bold text-[#2B59FF] text-xs">{eventData.gameIgn || 'N/A'}</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white border border-blue-200">
                    <span className="text-[10px] text-slate-500 uppercase block font-bold">Player Character UID:</span>
                    <span className="font-bold text-slate-950 text-xs">{eventData.gameId || 'N/A'}</span>
                  </div>
                </div>
              )}

              {/* Full 4-Player Visitor Squad Roster */}
              {squadMembers && Array.isArray(squadMembers) && squadMembers.length > 0 && (
                <div className="pt-2 border-t border-blue-200/80 space-y-2">
                  <span className="text-[10px] text-slate-500 uppercase font-bold block">
                    Full 4-Player Squad Roster (Paid Together):
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {squadMembers.map((m: any, idx: number) => (
                      <div key={idx} className="p-2.5 rounded-xl bg-white border border-blue-200 text-[11px]">
                        <div className="font-bold text-slate-950">
                          {idx + 1}. {m.name || `Player ${idx + 1}`}
                        </div>
                        <div className="text-slate-600 text-[10px] mt-0.5">
                          IGN: <strong className="text-[#2B59FF]">{m.ign || 'N/A'}</strong> • UID: <strong className="text-slate-900">{m.uid || 'N/A'}</strong>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Team / Project details if non-gaming */}
          {(registration.team_name || registration.team_details) && (!squadMembers || squadMembers.length === 0) && (
            <div className="p-3.5 sm:p-4 rounded-2xl bg-[#FEF08A]/40 border border-slate-900 text-xs font-mono">
              {registration.team_name && (
                <>
                  <span className="text-slate-700 uppercase font-bold block text-[10px]">TEAM / PROJECT / BAND TITLE:</span>
                  <span className="font-bold text-slate-950 text-sm">{registration.team_name}</span>
                </>
              )}
              {registration.team_details && (
                <div className={`${registration.team_name ? 'mt-2' : ''} text-slate-800 whitespace-pre-wrap text-[11px] bg-white/80 p-2.5 rounded-xl border border-slate-300`}>
                  <span className="text-slate-500 font-bold block text-[10px] mb-1 uppercase">MEMBERS / PARTICIPANTS LIST:</span>
                  {registration.team_details}
                </div>
              )}
            </div>
          )}

          {/* Payment Verification Review (Manual Verification by Payment Head) */}
          <div className="p-3.5 sm:p-5 rounded-2xl bg-[#FEF08A]/30 border-[1.5px] border-slate-900 space-y-3 font-mono text-xs">
            <div className="flex items-center justify-between">
              <span className="font-headline font-bold uppercase text-slate-950 flex items-center gap-1.5 text-xs">
                <CreditCard className="w-4 h-4 text-[#2B59FF]" />
                <span>Payment Verification Review</span>
              </span>
              <span className={`px-2 sm:px-2.5 py-0.5 rounded-full font-bold text-[9px] sm:text-[10px] uppercase border ${
                currentStatus === 'confirmed' 
                  ? 'bg-emerald-100 text-emerald-900 border-emerald-400' 
                  : 'bg-amber-100 text-amber-900 border-amber-400'
              }`}>
                {currentStatus === 'confirmed' ? "Verified & Paid" : "Pending Verification"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:gap-3 bg-white p-3 rounded-xl border border-slate-300">
              <div>
                <span className="text-slate-400 block text-[10px]">FEE AMOUNT &amp; MODE:</span>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-headline font-black text-slate-950 text-sm sm:text-base">
                    ₹{registration.amount_inr || (registration.participant_type === 'ybn_student' ? 399 : 499)}
                  </span>
                  <span className={`px-2 py-0.5 rounded font-mono text-[9px] font-black uppercase border ${
                    registration.payment_method === 'cash'
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                      : 'bg-blue-50 text-[#2B59FF] border-blue-200'
                  }`}>
                    {registration.payment_method === 'cash' ? 'CASH' : 'ONLINE UPI'}
                  </span>
                </div>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">
                  {registration.payment_method === 'cash' ? 'PAYMENT REFERENCE:' : 'TRANSACTION / UTR ID:'}
                </span>
                <span className="font-bold text-slate-950 select-all text-xs break-all">
                  {registration.payment_method === 'cash'
                    ? (registration.payment_verified_by || 'Cash Counter (PIN Verified)')
                    : (registration.transaction_id || "Not submitted")}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-400 block text-[10px]">PAYMENT DATE &amp; TIME:</span>
                <span className="font-bold text-slate-950 text-xs">
                  {registration.payment_timestamp 
                    ? new Date(registration.payment_timestamp).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
                    : new Date(registration.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                </span>
              </div>
            </div>

            {/* Receipt Screenshot Preview & Google Drive View */}
            {registration.payment_screenshot_url && (
              <div className="space-y-3 p-3 sm:p-3.5 rounded-2xl bg-white border border-slate-300">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-slate-900 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                    <FileImage className="w-4 h-4 text-[#2B59FF]" />
                    <span>Receipt Screenshot</span>
                  </span>

                  {isDrive ? (
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="inline-flex rounded-lg border border-slate-300 p-0.5 bg-slate-100 text-[10px] sm:text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => setPreviewTab('image')}
                          className={`px-2 sm:px-2.5 py-1 rounded-md transition-colors ${previewTab === 'image' && !imgFailed ? 'bg-white shadow text-slate-950' : 'text-slate-600 hover:text-slate-950'}`}
                        >
                          Photo View
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewTab('iframe')}
                          className={`px-2 sm:px-2.5 py-1 rounded-md transition-colors ${previewTab === 'iframe' || imgFailed ? 'bg-white shadow text-[#2B59FF]' : 'text-slate-600 hover:text-slate-950'}`}
                        >
                          Drive Player
                        </button>
                      </div>

                      <a
                        href={driveViewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-bold px-2 sm:px-2.5 py-1 rounded-lg bg-blue-50 text-[#2B59FF] hover:bg-blue-100 border border-blue-200 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Drive ↗</span>
                      </a>
                    </div>
                  ) : (
                    <a
                      href={registration.payment_screenshot_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:text-slate-950 border border-slate-300"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Image ↗</span>
                    </a>
                  )}
                </div>

                {/* Display Area — always inline in the panel, no redirect */}
                {isDrive ? (
                  (previewTab === 'iframe' || imgFailed) ? (
                    <div className="rounded-xl overflow-hidden border border-slate-300 bg-slate-900 shadow-inner">
                      <iframe
                        src={driveEmbedUrl}
                        title="Google Drive Receipt Preview"
                        className="w-full h-64 sm:h-72 border-0"
                        allow="autoplay"
                      />
                    </div>
                  ) : (
                    <div className="rounded-xl overflow-hidden border border-slate-300 bg-slate-50 flex items-center justify-center p-1">
                      <img
                        src={directImgUrl}
                        alt="Payment receipt preview"
                        referrerPolicy="no-referrer"
                        className="max-h-64 sm:max-h-80 w-full object-contain bg-white rounded-lg select-none"
                        onError={() => setImgFailed(true)}
                      />
                    </div>
                  )
                ) : (
                  <div className="rounded-xl overflow-hidden border border-slate-300 bg-slate-50 flex items-center justify-center p-1">
                    <img
                      src={registration.payment_screenshot_url}
                      alt="Payment receipt preview"
                      className="max-h-64 sm:max-h-80 w-full object-contain bg-white rounded-lg select-none"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between text-slate-500 text-[10px] pt-1">
                  <span>
                    Google Drive Status: <strong className="text-slate-900">{isDrive ? 'Stored in Cloud Folder' : 'Base64 Local'}</strong>
                  </span>
                  <a
                    href={GOOGLE_DRIVE_FOLDER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[#2B59FF] hover:underline"
                  >
                    <Folder className="w-3.5 h-3.5" />
                    <span>Open Drive Folder ↗</span>
                  </a>
                </div>
              </div>
            )}

            {/* Verification Button */}
            {currentStatus === 'pending' && (
              <div className="pt-2">
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={async () => {
                    await handleStatusChange('confirmed');
                    setVerifiedNotice(`Payment verified! Official pass confirmed & confirmation email sent to ${registration.email}.`);
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-headline font-bold text-xs uppercase tracking-wider transition-colors shadow-sm flex items-center justify-center gap-2"
                >
                  <CheckCircle className="w-4 h-4" />
                  <span>Verify Payment &amp; Confirm Pass</span>
                </button>
              </div>
            )}

            {verifiedNotice && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-mono">
                ✓ {verifiedNotice}
              </div>
            )}
          </div>

          {/* Status Controls */}
          <div className="pt-3 border-t border-slate-200">
            <label className="block text-xs font-mono font-bold uppercase tracking-wider text-slate-700 mb-2">
              Update Registration Status:
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['confirmed', 'pending', 'waitlisted', 'rejected'] as RegistrationStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={isUpdating}
                  onClick={() => handleStatusChange(st)}
                  className={`py-2 px-2 rounded-xl text-xs font-mono font-bold uppercase transition-all border ${
                    currentStatus === st
                      ? 'bg-slate-950 text-white border-slate-950 shadow-sm'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Send / Resend Confirmation Email Button (Only allowed for Confirmed registrations) */}
          <div className="pt-3 border-t border-slate-200">
            <button
              type="button"
              disabled={isSendingMail || currentStatus !== 'confirmed'}
              onClick={async () => {
                if (currentStatus !== 'confirmed') {
                  setEmailSentNotice('Blocked: Only confirmed registrations can receive confirmation emails.');
                  return;
                }
                setIsSendingMail(true);
                setEmailSentNotice(null);
                try {
                  const res = await sendRegistrationConfirmationEmail(
                    { ...registration, registration_status: currentStatus },
                    { forceResend: true }
                  );
                  setEmailSentNotice(
                    res.success
                      ? (res.message || `Confirmation email scheduled for ${registration.email}!`)
                      : (res.error || 'Confirmation email blocked.')
                  );
                } catch (e: any) {
                  setEmailSentNotice(`Failed: ${e.message}`);
                } finally {
                  setIsSendingMail(false);
                }
              }}
              className={`w-full py-2.5 px-3 rounded-xl border font-mono text-xs font-bold transition-colors flex items-center justify-center gap-1.5 ${
                currentStatus === 'confirmed'
                  ? 'border-blue-300 bg-blue-50 hover:bg-blue-100 text-[#2B59FF]'
                  : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>
                {currentStatus !== 'confirmed'
                  ? 'Confirm Registration to Enable Email'
                  : isSendingMail
                  ? 'Sending Confirmation Email...'
                  : 'Send Official Confirmation Email'}
              </span>
            </button>
            {emailSentNotice && (
              <p className={`font-mono text-[11px] text-center mt-1.5 font-bold ${
                emailSentNotice.startsWith('Blocked:') || emailSentNotice.startsWith('Failed:')
                  ? 'text-red-600'
                  : 'text-emerald-700'
              }`}>
                {emailSentNotice}
              </p>
            )}
          </div>

          {/* Delete Action (Organizer) */}
          {onDelete && (
            <div className="pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => onDelete(registration.id)}
                className="w-full py-2.5 px-3 rounded-xl border border-red-300 bg-red-50 hover:bg-red-100 text-red-700 font-mono text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Registration Record</span>
              </button>
            </div>
          )}
            </>
          )}

        </div>

      </div>
    </div>
  );
};
