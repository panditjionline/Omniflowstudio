import { ArrowRight, KeyRound, Lock, RefreshCw, ShieldCheck, User, Users } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import {
  createDefaultProfile,
  generateRandomWindowsUsername,
  getIsolatedProfileKey,
  loadIsolatedProfileFromIdbFallback,
  loadWindowsProfileIndex,
  sanitizeWindowsUsername,
  saveIsolatedWindowsProfile,
  WIN_WALLPAPERS,
  WindowsProfileData,
  WindowsProfileSummary,
} from '../../services/windowsProfileStore';

interface WindowsLockScreenProps {
  onUnlock: (profile: WindowsProfileData) => void;
}

export function WindowsLockScreen({ onUnlock }: WindowsLockScreenProps) {
  const [now, setNow] = useState(() => new Date());
  const [profiles, setProfiles] = useState<WindowsProfileSummary[]>(() =>
    loadWindowsProfileIndex(),
  );
  const [username, setUsername] = useState(() => {
    const existing = loadWindowsProfileIndex();
    return existing[0]?.username || generateRandomWindowsUsername();
  });
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const selectedSummary = profiles.find(
    (p) => p.username.toLowerCase() === sanitizeWindowsUsername(username).toLowerCase(),
  );
  const previewNamespace = getIsolatedProfileKey(username || 'User_1001');

  const timeString = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const dateString = now.toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const handleGenerateRandom = () => {
    setUsername(generateRandomWindowsUsername());
    setPin('');
    setErrorMsg(null);
  };

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    if (unlocking) return;
    const cleanUser = sanitizeWindowsUsername(username);
    const cleanPin = pin.replace(/\D/g, '').slice(0, 4);

    if (!cleanUser) {
      setErrorMsg('Please enter a valid username.');
      return;
    }
    if (cleanPin.length > 0 && cleanPin.length < 4) {
      setErrorMsg('Session PIN must be exactly 4 digits (or leave blank).');
      return;
    }

    setUnlocking(true);
    setErrorMsg(null);

    try {
      const existing = await loadIsolatedProfileFromIdbFallback(cleanUser);
      if (existing) {
        if (existing.pin && existing.pin !== cleanPin) {
          setErrorMsg('Incorrect 4-digit PIN for this isolated profile.');
          setUnlocking(false);
          return;
        }
        const refreshed: WindowsProfileData = {
          ...existing,
          lastLoginAt: Date.now(),
        };
        saveIsolatedWindowsProfile(refreshed);
        setProfiles(loadWindowsProfileIndex());
        onUnlock(refreshed);
      } else {
        const fresh = createDefaultProfile(cleanUser, cleanPin);
        saveIsolatedWindowsProfile(fresh);
        setProfiles(loadWindowsProfileIndex());
        onUnlock(fresh);
      }
    } finally {
      setUnlocking(false);
    }
  };

  return (
    <div
      className="relative flex h-full w-full flex-col items-center justify-between overflow-y-auto px-4 py-8 sm:py-10"
      style={{ background: WIN_WALLPAPERS[0].backgroundCss }}
    >
      {/* Top Windows 11 Lock Clock & Date */}
      <div className="flex flex-col items-center text-center select-none">
        <div className="font-sans text-5xl font-semibold tracking-tight text-white drop-shadow-[0_3px_14px_rgba(0,0,0,0.5)] tabular-nums sm:text-7xl">
          {timeString}
        </div>
        <div className="mt-1.5 text-sm font-medium text-white/90 drop-shadow sm:text-base">
          {dateString}
        </div>
      </div>

      {/* Center Windows 11 Acrylic Sign-In Card */}
      <div
        style={{ backdropFilter: 'blur(22px)' }}
        className="my-6 w-full max-w-md rounded-2xl border border-white/20 bg-[#101a2e]/74 p-5 shadow-2xl sm:p-6"
      >
        <div className="flex flex-col items-center text-center">
          <div
            className="flex h-16 w-16 items-center justify-center rounded-full border border-white/25 text-xl font-bold text-white shadow-lg"
            style={{ backgroundColor: selectedSummary?.accentColor || '#0078d4' }}
          >
            {(sanitizeWindowsUsername(username).slice(0, 2) || 'US').toUpperCase()}
          </div>
          <h2 className="mt-3 text-lg font-semibold text-white">Windows 11 Workstation Sign-In</h2>
          <p className="mt-1 text-xs text-sky-100/75">
            Strict multi-user session isolation — files, browser, and Cloud PC URLs never clash.
          </p>
        </div>

        <form onSubmit={(e) => void handleSignIn(e)} className="mt-5 space-y-3.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="win-login-user" className="text-xs font-medium text-sky-100/90">
                Username
              </label>
              <button
                type="button"
                onClick={handleGenerateRandom}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#60cdff] transition-colors hover:text-sky-200"
              >
                <RefreshCw className="h-3 w-3" />
                <span>1-Tap Random Username</span>
              </button>
            </div>
            <div className="relative">
              <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                id="win-login-user"
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="e.g. Guest_4921 or Dev_3104"
                maxLength={24}
                autoComplete="username"
                className="min-h-[44px] w-full rounded-xl border border-white/15 bg-black/40 pr-3.5 pl-10 text-sm text-white placeholder:text-zinc-400 focus:border-[#60cdff] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="win-login-pin" className="flex items-center justify-between text-xs font-medium text-sky-100/90">
              <span>4-Digit Session PIN {selectedSummary?.hasPin ? '(Required)' : '(Optional)'}</span>
              {selectedSummary?.hasPin && (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Lock className="h-3 w-3" />
                  <span>PIN Protected</span>
                </span>
              )}
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                id="win-login-pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setErrorMsg(null);
                }}
                placeholder={selectedSummary?.hasPin ? 'Enter 4-digit PIN' : 'Optional 4-digit PIN'}
                className="min-h-[44px] w-full rounded-xl border border-white/15 bg-black/40 pr-3.5 pl-10 font-mono text-sm tracking-[0.25em] text-white placeholder:tracking-normal placeholder:text-zinc-400 focus:border-[#60cdff] focus:outline-none"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={unlocking}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0078d4] px-4 text-sm font-semibold text-white shadow-lg transition-colors hover:bg-[#1988dd] active:bg-[#0066b4] disabled:opacity-60"
          >
            <span>{unlocking ? 'Signing In...' : selectedSummary ? 'Unlock Desktop' : 'Create Profile & Sign In'}</span>
            <ArrowRight className="h-4 w-4" />
          </button>

          <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-sky-100/70">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#60cdff]" />
            <span className="truncate font-mono">{previewNamespace}</span>
          </div>
        </form>

        {/* Quick-Select Existing Isolated Profiles */}
        {profiles.length > 0 && (
          <div className="mt-5 border-t border-white/12 pt-3.5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-sky-100/75">
              <Users className="h-3.5 w-3.5 text-[#60cdff]" />
              <span>Saved Isolated Profiles ({profiles.length})</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {profiles.slice(0, 6).map((p) => {
                const active =
                  p.username.toLowerCase() === sanitizeWindowsUsername(username).toLowerCase();
                return (
                  <button
                    key={p.username}
                    type="button"
                    onClick={() => {
                      setUsername(p.username);
                      setPin('');
                      setErrorMsg(null);
                    }}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border-[#60cdff]/70 bg-[#0078d4]/30 text-white'
                        : 'border-white/15 bg-black/30 text-zinc-200 hover:border-white/30'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: p.accentColor || '#0078d4' }}
                    />
                    <span>{p.username}</span>
                    {p.hasPin && <Lock className="h-3 w-3 text-amber-300" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Quiet Footer Info */}
      <div className="text-center text-xs text-white/75 drop-shadow">
        Windows 11 Touch Workstation · Instant Touch PC · Cloud Windows 10/11 · Offline x86 Runner
      </div>
    </div>
  );
}
