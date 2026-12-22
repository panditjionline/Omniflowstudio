import { WinAppId } from '../../services/windowsProfileStore';

interface IconProps {
  className?: string;
}

/** Iconic Windows 11 4-pane blue Start Logo */
export function WindowsStartLogo({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="w11StartGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#60cdff" />
          <stop offset="100%" stopColor="#0078d4" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="9.3" height="9.3" rx="1.2" fill="url(#w11StartGrad)" />
      <rect x="12.7" y="2" width="9.3" height="9.3" rx="1.2" fill="url(#w11StartGrad)" />
      <rect x="2" y="12.7" width="9.3" height="9.3" rx="1.2" fill="url(#w11StartGrad)" />
      <rect x="12.7" y="12.7" width="9.3" height="9.3" rx="1.2" fill="url(#w11StartGrad)" />
    </svg>
  );
}

/** Classic Windows 11 Blue Monitor for This PC */
export function ThisPcFluentIcon({ className = 'h-10 w-10' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="pcScreen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#60cdff" />
          <stop offset="55%" stopColor="#0078d4" />
          <stop offset="100%" stopColor="#004578" />
        </linearGradient>
        <linearGradient id="pcStand" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#d4d4d8" />
          <stop offset="100%" stopColor="#71717a" />
        </linearGradient>
      </defs>
      <rect x="5" y="7" width="38" height="27" rx="3.5" fill="#1f2937" stroke="#94a3b8" strokeWidth="1.4" />
      <rect x="8" y="10" width="32" height="21" rx="1.8" fill="url(#pcScreen)" />
      <path d="M8 22 C16 14, 30 16, 40 24 L40 31 L8 31 Z" fill="#93c5fd" opacity="0.28" />
      <rect x="20" y="34" width="8" height="5" fill="url(#pcStand)" />
      <rect x="14" y="38.5" width="20" height="3" rx="1.5" fill="#cbd5e1" />
    </svg>
  );
}

/** Authentic Red / Yellow / Green / Blue Google Chrome Icon */
export function ChromeFluentIcon({ className = 'h-10 w-10' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <circle cx="24" cy="24" r="20" fill="#fff" />
      {/* Red top arc */}
      <path d="M24 4 A20 20 0 0 1 41.32 14 L24 14 A10 10 0 0 0 15.34 19 L7.1 13.4 A20 20 0 0 1 24 4 Z" fill="#ea4335" />
      {/* Yellow right arc */}
      <path d="M41.32 14 A20 20 0 0 1 24 44 L32.66 29 A10 10 0 0 0 24 14 Z" fill="#fbbc05" />
      {/* Green left arc */}
      <path d="M24 44 A20 20 0 0 1 7.1 13.4 L15.34 19 A10 10 0 0 0 32.66 29 Z" fill="#34a853" />
      <circle cx="24" cy="24" r="9.5" fill="#ffffff" />
      <circle cx="24" cy="24" r="7.2" fill="#1a73e8" />
    </svg>
  );
}

/** Authentic Windows PowerShell Blue/Black Console Icon */
export function PowerShellFluentIcon({ className = 'h-10 w-10' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="psBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1e40af" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
      </defs>
      <rect x="5" y="9" width="38" height="30" rx="5" fill="url(#psBg)" stroke="#60a5fa" strokeWidth="1.5" />
      <path d="M5 14 C5 11.2 7.2 9 10 9 L38 9 C40.8 9 43 11.2 43 14 L43 16 L5 16 Z" fill="#2563eb" opacity="0.65" />
      <path d="M13 21 L22 26.5 L13 32" fill="none" stroke="#f8fafc" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="25" y1="32" x2="35" y2="32" stroke="#38bdf8" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  );
}

/** Authentic Windows 11 Blue Notepad Icon */
export function NotepadFluentIcon({ className = 'h-10 w-10' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="npTop" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
      </defs>
      <rect x="9" y="7" width="30" height="35" rx="4" fill="#f8fafc" stroke="#93c5fd" strokeWidth="1.2" />
      <path d="M9 11 C9 8.8 10.8 7 13 7 L35 7 C37.2 7 39 8.8 39 11 L39 15 L9 15 Z" fill="url(#npTop)" />
      <rect x="14" y="4.5" width="3.5" height="6" rx="1.5" fill="#0369a1" />
      <rect x="22.25" y="4.5" width="3.5" height="6" rx="1.5" fill="#0369a1" />
      <rect x="30.5" y="4.5" width="3.5" height="6" rx="1.5" fill="#0369a1" />
      <line x1="14" y1="21" x2="34" y2="21" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="14" y1="27" x2="34" y2="27" stroke="#60a5fa" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="14" y1="33" x2="27" y2="33" stroke="#93c5fd" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** Authentic Windows 11 Task Manager Pulse Icon */
export function TaskManagerFluentIcon({ className = 'h-10 w-10' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect x="6" y="9" width="36" height="30" rx="5" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.6" />
      <path d="M11 26 L18 26 L21.5 16 L26.5 32 L30 22 L37 22" fill="none" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="37" cy="22" r="2.2" fill="#7dd3fc" />
    </svg>
  );
}

/** Authentic Windows 11 Brushed Metallic Settings Gear Icon */
export function SettingsFluentIcon({ className = 'h-10 w-10' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="gearMetal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e2e8f0" />
          <stop offset="55%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
      </defs>
      <path
        d="M21 6 L27 6 L28.4 11.2 C29.8 11.6 31.1 12.2 32.3 13 L37 10.4 L41.2 14.6 L38.6 19.3 C39.4 20.5 40 21.8 40.4 23.2 L45.5 24.6 L45.5 30.6 L40.4 32 C40 33.4 39.4 34.7 38.6 35.9 L41.2 40.6 L37 44.8 L32.3 42.2 C31.1 43 29.8 43.6 28.4 44 L27 49 L21 49 L19.6 44 C18.2 43.6 16.9 43 15.7 42.2 L11 44.8 L6.8 40.6 L9.4 35.9 C8.6 34.7 8 33.4 7.6 32 L2.5 30.6 L2.5 24.6 L7.6 23.2 C8 21.8 8.6 20.5 9.4 19.3 L6.8 14.6 L11 10.4 L15.7 13 C16.9 12.2 18.2 11.6 19.6 11.2 Z"
        transform="translate(0 -3.5) scale(0.96)"
        fill="url(#gearMetal)"
      />
      <circle cx="23" cy="24" r="8" fill="#0078d4" stroke="#bae6fd" strokeWidth="2" />
    </svg>
  );
}

/** Authentic Windows 11 Calculator Icon */
export function CalculatorFluentIcon({ className = 'h-10 w-10' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect x="9" y="5" width="30" height="38" rx="5" fill="#1e293b" stroke="#64748b" strokeWidth="1.4" />
      <rect x="13" y="9" width="22" height="8" rx="2" fill="#38bdf8" />
      <rect x="13" y="21" width="6" height="5" rx="1.5" fill="#cbd5e1" />
      <rect x="21" y="21" width="6" height="5" rx="1.5" fill="#cbd5e1" />
      <rect x="29" y="21" width="6" height="5" rx="1.5" fill="#94a3b8" />
      <rect x="13" y="28" width="6" height="5" rx="1.5" fill="#cbd5e1" />
      <rect x="21" y="28" width="6" height="5" rx="1.5" fill="#cbd5e1" />
      <rect x="29" y="28" width="6" height="11" rx="1.5" fill="#0078d4" />
      <rect x="13" y="35" width="14" height="4.5" rx="1.5" fill="#cbd5e1" />
    </svg>
  );
}

/** Authentic Windows 11 Translucent Glass Recycle Bin Icon */
export function RecycleBinFluentIcon({
  className = 'h-10 w-10',
  hasItems = false,
}: IconProps & { hasItems?: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="binGlass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.92" />
          <stop offset="50%" stopColor="#7dd3fc" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#0284c7" stopOpacity="0.82" />
        </linearGradient>
      </defs>
      {hasItems && (
        <>
          <circle cx="20" cy="14" r="4.5" fill="#f8fafc" />
          <circle cx="27" cy="13" r="4" fill="#e2e8f0" />
          <circle cx="24" cy="16" r="4.2" fill="#ffffff" />
        </>
      )}
      <path d="M11 13 L37 13 L34 40 C33.8 41.8 32.3 43 30.5 43 L17.5 43 C15.7 43 14.2 41.8 14 40 Z" fill="url(#binGlass)" stroke="#bae6fd" strokeWidth="1.4" />
      <ellipse cx="24" cy="13" rx="13" ry="3.2" fill="#e0f2fe" stroke="#7dd3fc" strokeWidth="1.2" />
      <path d="M19 25 L24 21 L29 25 M27 32 L21 32 L24 27" fill="none" stroke="#0c4a6e" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" opacity="0.8" />
    </svg>
  );
}

/** Authentic Windows 11 Media & PDF Viewer Icon */
export function MediaViewerFluentIcon({ className = 'h-10 w-10' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="mvBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="52%" stopColor="#2563eb" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
      </defs>
      <rect x="6" y="8" width="36" height="32" rx="6" fill="url(#mvBg)" stroke="#bae6fd" strokeWidth="1.4" />
      <circle cx="16.5" cy="17.5" r="3.4" fill="#fde047" />
      <path d="M9 35 L19.5 24.5 L27 31.5 L32 26.5 L39 35 Z" fill="#e0f2fe" opacity="0.92" />
      <rect x="28" y="12" width="10" height="7" rx="2" fill="#ef4444" />
      <text x="33" y="17.2" textAnchor="middle" fill="#ffffff" fontSize="4.6" fontWeight="700" fontFamily="system-ui,sans-serif">PDF</text>
    </svg>
  );
}

/** Authentic Windows 11 Microsoft Store / Software Center Icon */
export function AppStoreFluentIcon({ className = 'h-10 w-10' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="storeBag" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="55%" stopColor="#0078d4" />
          <stop offset="100%" stopColor="#1e3a8a" />
        </linearGradient>
      </defs>
      <path
        d="M17 14 V11 C17 7.7 19.7 5 23 5 H25 C28.3 5 31 7.7 31 11 V14"
        fill="none"
        stroke="#bae6fd"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <rect x="7" y="13" width="34" height="29" rx="5.5" fill="url(#storeBag)" stroke="#7dd3fc" strokeWidth="1.4" />
      <rect x="16" y="21" width="7.2" height="7.2" rx="1.4" fill="#f97316" />
      <rect x="24.8" y="21" width="7.2" height="7.2" rx="1.4" fill="#22c55e" />
      <rect x="16" y="29.8" width="7.2" height="7.2" rx="1.4" fill="#38bdf8" />
      <rect x="24.8" y="29.8" width="7.2" height="7.2" rx="1.4" fill="#facc15" />
    </svg>
  );
}

export function WindowsAppIcon({
  appId,
  className = 'h-10 w-10',
  recycleHasItems = false,
}: {
  appId: WinAppId;
  className?: string;
  recycleHasItems?: boolean;
}) {
  switch (appId) {
    case 'this_pc':
      return <ThisPcFluentIcon className={className} />;
    case 'chrome':
      return <ChromeFluentIcon className={className} />;
    case 'app_store':
      return <AppStoreFluentIcon className={className} />;
    case 'terminal':
      return <PowerShellFluentIcon className={className} />;
    case 'notepad':
      return <NotepadFluentIcon className={className} />;
    case 'media_viewer':
      return <MediaViewerFluentIcon className={className} />;
    case 'task_manager':
      return <TaskManagerFluentIcon className={className} />;
    case 'settings':
      return <SettingsFluentIcon className={className} />;
    case 'calculator':
      return <CalculatorFluentIcon className={className} />;
    case 'recycle_bin':
      return <RecycleBinFluentIcon className={className} hasItems={recycleHasItems} />;
  }
}
