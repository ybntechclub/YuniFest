import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield, LogOut, QrCode, Globe, CheckCircle2, AlertTriangle, Settings, Compass, Folder, Gamepad2, Utensils, ScanLine } from 'lucide-react';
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
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          
          {/* Brand & Badge */}
          <div className="flex items-center gap-4">
            <Link to="/" className="flex items-center gap-2">
              <img
                src="/Yunifest.png"
                alt="YUNIFEST 2026 Edition"
                className="h-8 sm:h-9 w-auto object-contain object-left select-none"
              />
              <span className="font-headline font-black text-[10px] px-2 py-0.5 rounded-full bg-[#E0E7FF] text-[#2B59FF] border border-blue-200 leading-none">
                ADMIN
              </span>
            </Link>

            {/* Cloud Status Indicator */}
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-mono font-bold bg-[#F6F7F9] border border-slate-300">
              {isSupabaseConfigured ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-emerald-700">Supabase Cloud Active</span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  <span className="text-amber-700">Local Persistence Mode</span>
                </>
              )}
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-2">
            <div className="bg-[#F6F7F9] p-1 rounded-full border border-slate-300 flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('registrations')}
                className={`px-4 py-1.5 rounded-full text-xs font-display font-bold transition-all ${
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
                className={`px-4 py-1.5 rounded-full text-xs font-display font-bold transition-all flex items-center gap-1.5 ${
                  activeTab === 'treasure-hunting'
                    ? 'bg-slate-950 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <Compass className="w-3 h-3 text-[#2B59FF]" />
                <span>Treasure Hunt (6 Teams)</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('gaming-tournament')}
                className={`px-4 py-1.5 rounded-full text-xs font-display font-bold transition-all flex items-center gap-1.5 ${
                  activeTab === 'gaming-tournament'
                    ? 'bg-slate-950 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <Gamepad2 className="w-3 h-3 text-[#2B59FF]" />
                <span>Gaming Esports (4/Team)</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('food-stalls')}
                className={`px-4 py-1.5 rounded-full text-xs font-display font-bold transition-all flex items-center gap-1.5 ${
                  activeTab === 'food-stalls'
                    ? 'bg-slate-950 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <Utensils className="w-3 h-3 text-amber-600" />
                <span>Food Stalls (5/Dept)</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('events')}
                className={`px-4 py-1.5 rounded-full text-xs font-display font-bold transition-all ${
                  activeTab === 'events'
                    ? 'bg-slate-950 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                Event Settings
              </button>
            </div>

            {/* Google Drive Receipts Folder Shortcut */}
            <a
              href={GOOGLE_DRIVE_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-display font-bold bg-white hover:bg-slate-50 text-slate-900 border border-slate-900 transition-all shadow-sm ml-2"
              title="Open Official Google Drive Payment Receipts Folder"
            >
              <Folder className="w-3.5 h-3.5 text-[#2B59FF]" />
              <span>Receipts Drive</span>
            </a>

            {/* Gate Pass Scanner Shortcut */}
            <Link
              to="/verification"
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-display font-bold bg-[#CCFF00] hover:bg-lime-300 text-slate-950 border border-slate-900 transition-colors shadow-sm ml-2"
              title="Open Gate Pass QR Verification Scanner"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>Scan Pass</span>
            </Link>

            {/* Live QR Generator Action */}
            <button
              type="button"
              onClick={onOpenLiveQR}
              className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-display font-bold bg-[#FEF08A] hover:bg-yellow-300 text-slate-950 border border-slate-900 transition-colors shadow-sm ml-2"
              title="Generate Scannable Registration Poster QR"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Poster QR</span>
            </button>

            {/* Logout */}
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-display font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 transition-colors ml-2"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>

        </div>
      </div>
    </header>
  );
};
