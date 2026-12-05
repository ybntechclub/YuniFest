import React from 'react';
import { Link } from 'react-router-dom';
import { LogOut, QrCode, Compass, Folder, Gamepad2, Utensils, ScanLine } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import { GOOGLE_DRIVE_FOLDER_URL } from '../../lib/driveUpload';

interface AdminNavbarProps {
  onOpenLiveQR: () => void;
  onLogout: () => void;
  activeTab: 'registrations' | 'treasure-hunting' | 'gaming-tournament' | 'food-stalls' | 'events';
  setActiveTab: (tab: 'registrations' | 'treasure-hunting' | 'gaming-tournament' | 'food-stalls' | 'events') => void;
}

export const AdminNavbar: React.FC<AdminNavbarProps> = ({
  onOpenLiveQR,
  onLogout,
  activeTab,
  setActiveTab,
}) => {
  return (
    <header className="bg-white border-b-[1.5px] border-slate-900 sticky top-0 z-40 text-slate-950 shadow-sm">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">

        {/* Row 1: Brand + Cloud Badge + Action Shortcuts */}
        <div className="flex items-center justify-between gap-2 py-2.5 sm:py-3">

          {/* Left: Brand Logo, ADMIN Badge, Cloud Status */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <Link to="/" className="flex items-center gap-2 shrink-0">
              <img
                src="/Yunifest.png"
                alt="YUNIFEST 2026 Edition"
                className="h-7 sm:h-9 w-auto object-contain object-left select-none shrink-0"
              />
              <span className="font-headline font-black text-[10px] px-2 py-0.5 rounded-full bg-[#E0E7FF] text-[#2B59FF] border border-blue-200 leading-none whitespace-nowrap shrink-0">
                ADMIN
              </span>
            </Link>

            {/* Cloud Status Indicator */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-[#F6F7F9] border border-slate-300 whitespace-nowrap shrink-0">
              {isSupabaseConfigured ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <span className="text-emerald-700 hidden md:inline">Supabase Cloud Active</span>
                  <span className="text-emerald-700 md:hidden">Cloud</span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                  <span className="text-amber-700 hidden md:inline">Local Persistence Mode</span>
                  <span className="text-amber-700 md:hidden">Local</span>
                </>
              )}
            </div>
          </div>

          {/* Right: Utility Buttons (Single-line on both desktop & mobile) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Google Drive Receipts Folder Shortcut */}
            <a
              href={GOOGLE_DRIVE_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full text-xs font-display font-bold bg-white hover:bg-slate-50 text-slate-900 border border-slate-900 transition-all shadow-sm whitespace-nowrap shrink-0"
              title="Open Official Google Drive Payment Receipts Folder"
            >
              <Folder className="w-3.5 h-3.5 text-[#2B59FF] shrink-0" />
              <span className="hidden sm:inline">Receipts Drive</span>
            </a>

            {/* Gate Pass Scanner Shortcut */}
            <Link
              to="/verification"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full text-xs font-display font-bold bg-[#CCFF00] hover:bg-lime-300 text-slate-950 border border-slate-900 transition-colors shadow-sm whitespace-nowrap shrink-0"
              title="Open Gate Pass QR Verification Scanner"
            >
              <ScanLine className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Scan Pass</span>
            </Link>

            {/* Live QR Generator Action */}
            <button
              type="button"
              onClick={onOpenLiveQR}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full text-xs font-display font-bold bg-[#FEF08A] hover:bg-yellow-300 text-slate-950 border border-slate-900 transition-colors shadow-sm whitespace-nowrap shrink-0"
              title="Generate Scannable Registration Poster QR"
            >
              <QrCode className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Poster QR</span>
            </button>

            {/* Logout */}
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-display font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 transition-colors whitespace-nowrap shrink-0"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">Logout</span>
            </button>
          </div>

        </div>

        {/* Row 2: Dedicated Navigation Tabs Strip (Never overlaps or wraps onto multiple lines) */}
        <div className="border-t border-slate-200/80 py-2 overflow-x-auto">
          <nav
            aria-label="Admin sections"
            className="inline-flex items-center gap-1 bg-[#F6F7F9] p-1 rounded-full border border-slate-300 min-w-max"
          >
            <button
              type="button"
              onClick={() => setActiveTab('registrations')}
              className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-display font-bold transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'registrations'
                  ? 'bg-slate-950 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              Registrations
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('treasure-hunting')}
              className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-display font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'treasure-hunting'
                  ? 'bg-slate-950 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <Compass className="w-3.5 h-3.5 text-[#2B59FF] shrink-0" />
              <span>Treasure Hunt (6 Teams)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('gaming-tournament')}
              className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-display font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'gaming-tournament'
                  ? 'bg-slate-950 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5 text-[#2B59FF] shrink-0" />
              <span>Gaming Esports (4/Team)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('food-stalls')}
              className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-display font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'food-stalls'
                  ? 'bg-slate-950 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <Utensils className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Food Stalls (5/Dept)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('events')}
              className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-display font-bold transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'events'
                  ? 'bg-slate-950 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              Event Settings
            </button>
          </nav>
        </div>

      </div>
    </header>
  );
};
