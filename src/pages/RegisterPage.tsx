import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ParticipantType, EventItem } from '../types/database';
import {
  registrationStore,
  RegistrationModeConfig,
  DEFAULT_REGISTRATION_MODE_CONFIG,
  resolveRegistrationRules,
} from '../lib/registrationStore';
import { StudentTypeSelector } from '../components/registration/StudentTypeSelector';
import { RegistrationForm } from '../components/registration/RegistrationForm';
import { RegistrationProgressBar, RegistrationStep } from '../components/registration/RegistrationProgressBar';
import { Sparkles, Lock, Ticket, FileText } from 'lucide-react';

export const RegisterPage: React.FC = () => {
  const [participantType, setParticipantType] = useState<ParticipantType | null>(null);
  const [currentStep, setCurrentStep] = useState<RegistrationStep>(1);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [regModeConfig, setRegModeConfig] = useState<RegistrationModeConfig>(() =>
    registrationStore.getRegistrationModeConfig()
  );
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchEventsAndConfig = async () => {
      setIsLoading(true);
      const [data, cfg] = await Promise.all([
        registrationStore.getEvents(),
        registrationStore.fetchRegistrationModeConfig(),
      ]);
      setEvents(data);
      setRegModeConfig(cfg);
      setIsLoading(false);
    };
    fetchEventsAndConfig();
  }, []);

  const modeRules = resolveRegistrationRules(regModeConfig);

  const handleSelectParticipantType = (type: ParticipantType) => {
    setParticipantType(type);
    setCurrentStep(2);
    window.scrollTo({ top: 200, behavior: 'smooth' });
  };

  const handleStepClick = (step: RegistrationStep) => {
    if (step === 1) {
      setCurrentStep(1);
    } else if (step === 2 && participantType) {
      setCurrentStep(2);
    } else if (step === 3 && participantType && !modeRules.isPassOnly) {
      setCurrentStep(3);
    }
  };

  const participantLabel = participantType
    ? participantType === 'ybn_student'
      ? 'YBN Student (₹399)'
      : 'Outside College (₹499)'
    : undefined;

  return (
    <div className="min-h-screen pt-28 pb-20 bg-[#F6F7F9] text-slate-950 relative">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Page Header */}
        <div className="text-center max-w-3xl mx-auto mb-8 sm:mb-10">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white border-[1.5px] border-slate-900 text-xs font-mono font-bold text-slate-900 uppercase tracking-wider mb-4 shadow-sm">
            <Sparkles className="w-3.5 h-3.5 text-[#2B59FF]" />
            <span>
              {modeRules.isClosed
                ? 'Registration Status Notice'
                : modeRules.isPassOnly
                ? 'Pass-Only Admission'
                : 'Official Festival Admission'}
            </span>
            <span className="text-slate-500">•</span>
            <span className="text-[#2B59FF] font-bold">
              {modeRules.isClosed
                ? 'Registration Closed'
                : modeRules.isPassOnly && !modeRules.allowOnline
                ? 'Cash Counter Only (PIN)'
                : modeRules.isPassOnly && !modeRules.allowCash
                ? 'Online UPI Only'
                : 'Pay Once • 3 Days Access'}
            </span>
          </div>
          <h1 className="font-headline font-extrabold text-3xl sm:text-5xl text-slate-950 tracking-tight mb-3">
            FESTIVAL{' '}
            <span className="font-editorial italic font-normal text-[#2B59FF] tracking-normal block sm:inline text-[1.05em]">
              Registration &amp; Pass
            </span>
          </h1>
          <p className="font-display text-slate-600 text-xs sm:text-sm leading-relaxed max-w-xl mx-auto">
            Admission Fee:{' '}
            <strong className="text-slate-950 font-bold bg-[#FEF08A] px-2 py-0.5 rounded border border-slate-900 font-mono">
              ₹399 (YBN Internal)
            </strong>{' '}
            •{' '}
            <strong className="text-slate-950 font-bold bg-[#E0E7FF] px-2 py-0.5 rounded border border-blue-400 font-mono">
              ₹499 (Visitors)
            </strong>
          </p>
        </div>

        {isLoading ? (
          <div className="p-12 text-center text-slate-500 text-xs font-mono">
            Checking festival registration status...
          </div>
        ) : modeRules.isClosed ? (
          /* Full Registration Closed Card */
          <div className="max-w-2xl mx-auto rounded-[32px] border-[1.5px] border-slate-900 bg-white p-8 sm:p-12 shadow-solid-pop text-center space-y-5 animate-fadeIn">
            <div className="w-16 h-16 rounded-2xl bg-red-100 border-[1.5px] border-slate-900 flex items-center justify-center mx-auto text-red-600">
              <Lock className="w-8 h-8" />
            </div>
            <div>
              <span className="font-mono text-xs font-black uppercase tracking-widest text-red-600 block mb-1">
                [ REGISTRATIONS CLOSED ]
              </span>
              <h2 className="font-headline font-black text-2xl sm:text-3xl text-slate-950 uppercase">
                Festival Registration Is Currently Closed
              </h2>
              <p className="font-display text-xs sm:text-sm text-slate-600 mt-2 max-w-lg mx-auto leading-relaxed">
                New online and cash registrations have been closed by the YUNIFEST 2026 Organizing Committee. Already registered participants can view or download their official pass below.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <Link
                to="/my-pass"
                className="btn-voltage px-6 py-3 text-xs font-bold inline-flex items-center gap-2 w-full sm:w-auto justify-center"
              >
                <Ticket className="w-4 h-4" />
                <span>View My Pass</span>
              </Link>
              <Link
                to="/regulations"
                className="px-6 py-3 rounded-full border-[1.5px] border-slate-900 bg-[#F6F7F9] hover:bg-slate-200 text-slate-900 font-display text-xs font-bold inline-flex items-center gap-2 w-full sm:w-auto justify-center transition-colors"
              >
                <FileText className="w-4 h-4" />
                <span>View Rules &amp; Helpdesk</span>
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Step Progress Bar */}
            <RegistrationProgressBar
              currentStep={currentStep}
              onStepClick={handleStepClick}
              participantTypeLabel={participantLabel}
              isPassOnlyMode={modeRules.isPassOnly}
            />

            {/* Step 1: Select Affiliation Type */}
            {currentStep === 1 && (
              <div className="animate-fadeIn">
                <StudentTypeSelector
                  selectedType={participantType}
                  onSelect={handleSelectParticipantType}
                />
              </div>
            )}

            {/* Steps 2, 3, 4: Registration Form */}
            {currentStep >= 2 && participantType && (
              <div className="animate-fadeIn">
                <RegistrationForm
                  participantType={participantType}
                  events={events}
                  currentStep={currentStep}
                  setCurrentStep={setCurrentStep}
                  regModeConfig={regModeConfig || DEFAULT_REGISTRATION_MODE_CONFIG}
                  onBackToAffiliation={() => {
                    setCurrentStep(1);
                  }}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
export default RegisterPage;
