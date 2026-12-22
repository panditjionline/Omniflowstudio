import { Grid2x2, Sparkles, UserCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  ACTIVE_CUSTOM_CHARACTER_ENABLED_KEY,
  ALL_CUSTOM_LIBRARY_AUTO_ID,
  CUSTOM_CHARACTER_LIBRARY_STORAGE_KEY,
  CUSTOM_CHARACTER_OVERRIDE_EVENT,
  GroupedSavedCustomCharacter,
  listGroupedSavedCustomCharacters,
  loadCustomCharacterLibraryOverrideEnabled,
  loadSelectedCustomCharacterBaseId,
  saveActiveCustomCharacterOverrideId,
  saveCustomCharacterLibraryOverrideEnabled,
  subscribeCustomCharacterLibrary,
} from '../../services/customCharacterLibrary';
import { CharacterDnaStudioModal } from './CharacterDnaStudioModal';

interface SavedCustomCharacterSelectorProps {
  compact?: boolean;
  className?: string;
}

/**
 * Reusable Saved Custom Character Library ON/OFF override control & selector synced
 * across Chat Pre-Production, MP4 Director, Simple Mode, Pro Mode, and Reel Studio.
 *
 * - ON: Force-injects selected Custom Character Library Base ID (or Auto/Multi across
 *   all saved library characters) into every shot and blocks unsolicited Acharya fallback.
 * - OFF: Disables library override so MP4 Studio strictly uses characters (or
 *   character-free scenes) defined in the JSON/script.
 */
export function SavedCustomCharacterSelector({
  compact = false,
  className = '',
}: SavedCustomCharacterSelectorProps) {
  const [characters, setCharacters] = useState<GroupedSavedCustomCharacter[]>(() =>
    listGroupedSavedCustomCharacters(),
  );
  const [overrideEnabled, setOverrideEnabled] = useState<boolean>(() =>
    loadCustomCharacterLibraryOverrideEnabled(),
  );
  const [selectedId, setSelectedId] = useState<string>(
    () => loadSelectedCustomCharacterBaseId() || ALL_CUSTOM_LIBRARY_AUTO_ID,
  );
  const [sheetModalOpen, setSheetModalOpen] = useState(false);

  const syncFromStorage = useCallback(() => {
    const grouped = listGroupedSavedCustomCharacters();
    setCharacters(grouped);
    const enabled = loadCustomCharacterLibraryOverrideEnabled();
    setOverrideEnabled(enabled);
    const savedBaseId = loadSelectedCustomCharacterBaseId();
    if (
      savedBaseId &&
      savedBaseId !== ALL_CUSTOM_LIBRARY_AUTO_ID &&
      !grouped.some((c) => c.baseId.toLowerCase() === savedBaseId.toLowerCase())
    ) {
      setSelectedId(grouped.length > 1 ? ALL_CUSTOM_LIBRARY_AUTO_ID : grouped[0]?.baseId || ALL_CUSTOM_LIBRARY_AUTO_ID);
    } else if (savedBaseId) {
      setSelectedId(savedBaseId);
    } else {
      setSelectedId(grouped.length > 1 ? ALL_CUSTOM_LIBRARY_AUTO_ID : grouped[0]?.baseId || ALL_CUSTOM_LIBRARY_AUTO_ID);
    }
  }, []);

  useEffect(() => {
    syncFromStorage();
    const unsubLibrary = subscribeCustomCharacterLibrary(syncFromStorage);
    const handleOverrideEvent = () => syncFromStorage();
    const handleStorage = (event: StorageEvent) => {
      if (
        !event.key ||
        event.key === CUSTOM_CHARACTER_LIBRARY_STORAGE_KEY ||
        event.key === ACTIVE_CUSTOM_CHARACTER_ENABLED_KEY ||
        event.key.includes('custom_char')
      ) {
        syncFromStorage();
      }
    };
    window.addEventListener(CUSTOM_CHARACTER_OVERRIDE_EVENT, handleOverrideEvent);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', handleOverrideEvent);
    return () => {
      unsubLibrary();
      window.removeEventListener(CUSTOM_CHARACTER_OVERRIDE_EVENT, handleOverrideEvent);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleOverrideEvent);
    };
  }, [syncFromStorage]);

  const isAutoMulti = selectedId === ALL_CUSTOM_LIBRARY_AUTO_ID;
  const activeCharacter =
    !isAutoMulti
      ? characters.find((c) => c.baseId.toLowerCase() === selectedId.toLowerCase()) || null
      : null;
  const isOverrideLive = overrideEnabled && characters.length > 0;
  const previewThumbUrl = activeCharacter?.previewUrl || characters[0]?.previewUrl || '';

  const handleToggleOverride = (nextEnabled: boolean) => {
    setOverrideEnabled(nextEnabled);
    if (nextEnabled) {
      const targetId =
        selectedId &&
        (selectedId === ALL_CUSTOM_LIBRARY_AUTO_ID ||
          characters.some((c) => c.baseId.toLowerCase() === selectedId.toLowerCase()))
          ? selectedId
          : characters.length > 1
            ? ALL_CUSTOM_LIBRARY_AUTO_ID
            : characters[0]?.baseId || ALL_CUSTOM_LIBRARY_AUTO_ID;
      setSelectedId(targetId);
      saveActiveCustomCharacterOverrideId(targetId);
    } else {
      saveCustomCharacterLibraryOverrideEnabled(false);
    }
  };

  const handleSelectChange = (nextId: string) => {
    const trimmed = nextId.trim();
    if (!trimmed) {
      setOverrideEnabled(false);
      saveCustomCharacterLibraryOverrideEnabled(false);
      return;
    }
    setSelectedId(trimmed);
    setOverrideEnabled(true);
    saveActiveCustomCharacterOverrideId(trimmed);
  };

  if (compact) {
    return (
      <>
        <div
          className={`inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition-colors ${
            isOverrideLive
              ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-100'
              : 'border-zinc-700/90 bg-zinc-900/90 text-zinc-300'
          } ${className}`}
        >
          {isOverrideLive && previewThumbUrl ? (
            <img
              src={previewThumbUrl}
              alt={activeCharacter?.name || 'Custom Library'}
              className="h-5 w-5 shrink-0 rounded border border-emerald-400/40 bg-zinc-950/90 object-contain"
            />
          ) : (
            <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          )}

          <span className="shrink-0 text-[10.5px] font-semibold text-zinc-300">
            Saved Host/Cast:
          </span>

          {/* Explicit ON / OFF Toggle */}
          <div className="inline-flex shrink-0 items-center rounded-md border border-zinc-700/90 bg-zinc-950 p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => handleToggleOverride(true)}
              title="ON: Use selected Custom Library sprite as Host/Cast on presenter slots (never overwrites story animals/creatures/named cast)"
              className={`rounded px-1.5 py-0.5 font-bold transition-colors ${
                overrideEnabled
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              ON
            </button>
            <button
              type="button"
              onClick={() => handleToggleOverride(false)}
              title="OFF: Match Custom Library sprites ONLY when a character's characterId or name explicitly matches a saved pack"
              className={`rounded px-1.5 py-0.5 font-bold transition-colors ${
                !overrideEnabled
                  ? 'bg-zinc-700 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              OFF
            </button>
          </div>

          <label className="sr-only" htmlFor="omniflow-compact-custom-char-select">
            Select Saved Custom Character
          </label>
          <select
            id="omniflow-compact-custom-char-select"
            value={overrideEnabled ? selectedId : ''}
            onChange={(e) => handleSelectChange(e.target.value)}
            title="Pick a saved Custom Character Base ID for Host/Cast or keep OFF for exact Name/ID matching only"
            className="max-w-[175px] truncate bg-transparent text-[11px] font-semibold text-inherit outline-none sm:max-w-[220px]"
          >
            <option value="" className="bg-zinc-900 text-zinc-300">
              OFF (Match by Name/ID Only)
            </option>
            {characters.length > 0 && (
              <option value={ALL_CUSTOM_LIBRARY_AUTO_ID} className="bg-zinc-900 text-emerald-300">
                Use My Saved Cast ({characters.length} chars)
              </option>
            )}
            {characters.map((ch) => (
              <option key={ch.baseId} value={ch.baseId} className="bg-zinc-900 text-white">
                {ch.name} [{ch.baseId}] ({ch.poseCount > 1 ? `${ch.poseCount} poses` : 'PNG'})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setSheetModalOpen(true)}
            title="Open Custom Character Library to import or manage 4/8-pose character sheets"
            className="inline-flex shrink-0 items-center gap-1 rounded border border-cyan-500/45 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/25 hover:text-white whitespace-nowrap"
          >
            <Grid2x2 className="h-3 w-3" />
            <span>Import 4/8-Pose Sheet</span>
          </button>
        </div>

        {sheetModalOpen && (
          <CharacterDnaStudioModal
            open={sheetModalOpen}
            onClose={() => {
              setSheetModalOpen(false);
              syncFromStorage();
            }}
            initialTab="custom_2d_library"
            initialUploadMode="sheet"
          />
        )}
      </>
    );
  }

  return (
    <>
      <div
        className={`space-y-2.5 rounded-xl border p-3 ${
          isOverrideLive
            ? 'border-emerald-500/40 bg-emerald-500/[0.06]'
            : 'border-zinc-800 bg-zinc-950/80'
        } ${className}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span className="text-[11.5px] font-semibold text-zinc-100">
              Custom Library Characters
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                isOverrideLive
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : overrideEnabled
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {isOverrideLive
                ? 'ON · Override Active'
                : overrideEnabled
                  ? 'ON · Add Characters'
                  : 'OFF · Strictly JSON/Script'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isOverrideLive && (
              <span className="hidden items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 sm:inline-flex">
                <Sparkles className="h-2.5 w-2.5" />
                {isAutoMulti
                  ? `Auto/Multi · ${characters.length} saved`
                  : `${activeCharacter?.name} · ${activeCharacter?.poseCount || 1} ${(activeCharacter?.poseCount || 1) === 1 ? 'pose' : 'poses'}`}
              </span>
            )}
            <div className="inline-flex shrink-0 items-center rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => handleToggleOverride(true)}
                className={`min-h-[28px] rounded-md px-2.5 font-bold transition-colors ${
                  overrideEnabled
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                ON
              </button>
              <button
                type="button"
                onClick={() => handleToggleOverride(false)}
                className={`min-h-[28px] rounded-md px-2.5 font-bold transition-colors ${
                  !overrideEnabled
                    ? 'bg-zinc-700 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                OFF
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOverrideLive && previewThumbUrl && (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-emerald-400/45 bg-zinc-900 p-0.5">
              <img
                src={previewThumbUrl}
                alt={activeCharacter?.name || 'Custom Library'}
                className="h-full w-full object-contain"
              />
            </div>
          )}

          <select
            value={overrideEnabled ? selectedId : ''}
            onChange={(e) => handleSelectChange(e.target.value)}
            className="min-h-[36px] min-w-[180px] flex-1 rounded-lg border border-zinc-700/90 bg-zinc-900 px-2.5 text-xs text-white outline-none focus:border-emerald-500"
          >
            <option value="">OFF — Strictly Use JSON / Script Characters (No Override)</option>
            {characters.length > 0 && (
              <option value={ALL_CUSTOM_LIBRARY_AUTO_ID}>
                All Saved Library Characters — Auto / Multi ({characters.length} characters)
              </option>
            )}
            {characters.map((ch) => (
              <option key={ch.baseId} value={ch.baseId}>
                {ch.name} [{ch.baseId}] (
                {ch.poseCount > 1 ? `${ch.poseCount}-Pose Sprite Pack` : 'Custom PNG Sprite'})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setSheetModalOpen(true)}
            title="Import a 4-pose or 8-pose character sheet with auto-slicer and background eraser"
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-2.5 text-[11px] font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/25 hover:text-white whitespace-nowrap"
          >
            <Grid2x2 className="h-3.5 w-3.5" />
            <span>Import 4/8-Pose Sheet</span>
          </button>
        </div>

        {isOverrideLive ? (
          <p className="text-[10.5px] leading-snug text-emerald-200/85">
            {isAutoMulti ? (
              <>
                <span className="font-semibold text-white">Auto/Multi Library Override ON:</span>{' '}
                Automatically maps saved characters ({characters.map((c) => c.baseId).join(', ')})
                into every shot and blocks built-in Acharya fallbacks.
              </>
            ) : (
              <>
                <span className="font-semibold text-white">{activeCharacter?.name}</span> (
                <code className="text-emerald-100">{activeCharacter?.baseId}</code>) is force-applied
                across every shot with automatic pose switching.
              </>
            )}
          </p>
        ) : overrideEnabled && characters.length === 0 ? (
          <p className="text-[10.5px] leading-snug text-amber-200/85">
            Custom Library override is ON, but no sprites are saved yet. Click &quot;Import 4/8-Pose
            Sheet&quot; to upload your character PNGs.
          </p>
        ) : (
          <p className="text-[10.5px] leading-snug text-zinc-400">
            Override is <span className="font-semibold text-zinc-200">OFF</span>: MP4 Studio
            strictly renders whatever characters (or character-free scenes) are defined in your JSON
            or script. Switch <span className="font-semibold text-emerald-300">ON</span> to force
            your Custom Character Library sprites across all shots.
          </p>
        )}
      </div>

      {sheetModalOpen && (
        <CharacterDnaStudioModal
          open={sheetModalOpen}
          onClose={() => {
            setSheetModalOpen(false);
            syncFromStorage();
          }}
          initialTab="custom_2d_library"
          initialUploadMode="sheet"
        />
      )}
    </>
  );
}
