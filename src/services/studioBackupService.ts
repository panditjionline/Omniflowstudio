/**
 * OmniFlow MP4 Studio — 1-Tap Local JSON Backup & Restore Service
 *
 * Exports and restores:
 * - All 3D Character DNA profiles (`characterDnaStore`)
 * - Saved Brand Profile & Visual Preset (`mp4DirectorService`)
 * - Active MP4 Studio Workspace Snapshot (`mp4StudioSessionStore`)
 * - Saved Recent Projects history (storyboards & settings, lightweight without raw video blobs)
 *
 * Keeps mobile browser cache clears from ever losing creator presets, characters, or scripts.
 */

import { CreatorBrandProfile } from '../data/creatorPresets';
import {
  CharacterDnaProfile,
  getCachedCharacterProfiles,
  initCharacterDnaStore,
  saveCharacterProfile,
} from './characterDnaStore';
import { loadSavedBrandProfile, saveBrandProfile } from './mp4DirectorService';
import {
  ActiveMp4WorkspaceSnapshot,
  listMp4HistoryProjects,
  loadActiveMp4WorkspaceSnapshot,
  Mp4StudioHistoryProject,
  saveActiveMp4WorkspaceSnapshot,
  upsertMp4HistoryProject,
} from './mp4StudioSessionStore';
import {
  loadSelfCodedAnimations,
  mergeRestoredSelfCodedAnimations,
  SelfCodedAnimationPreset,
} from './selfCodingCanvasEngine';
import {
  CustomExportPreset,
  listCustomExportPresets,
  mergeRestoredCustomExportPresets,
} from './customExportPresetStore';

export const STUDIO_BACKUP_SCHEMA_VERSION = 2;

export interface SerializableHistoryProject {
  id: string;
  createdAt: number;
  updatedAt: number;
  coverTitle: string;
  topicInput: string;
  brandName: string;
  resolution: Mp4StudioHistoryProject['resolution'];
  fps: Mp4StudioHistoryProject['fps'];
  aspectRatio: Mp4StudioHistoryProject['aspectRatio'];
  visualStyleMode: Mp4StudioHistoryProject['visualStyleMode'];
  motionTheme: Mp4StudioHistoryProject['motionTheme'];
  bgmMode: Mp4StudioHistoryProject['bgmMode'];
  voiceLabel: string;
  sceneCount: number;
  durationSec: number;
  workspaceSnapshot: ActiveMp4WorkspaceSnapshot;
}

export interface StudioBackupBundle {
  app: 'OmniFlow MP4 Studio';
  schemaVersion: number;
  exportedAt: string;
  brandProfile: CreatorBrandProfile;
  characters: CharacterDnaProfile[];
  activeWorkspace: ActiveMp4WorkspaceSnapshot | null;
  recentProjects: SerializableHistoryProject[];
  selfCodedAnimations?: SelfCodedAnimationPreset[];
  customExportPresets?: CustomExportPreset[];
}

export interface StudioBackupRestoreReport {
  charactersRestored: number;
  projectsRestored: number;
  selfCodedAnimationsRestored: number;
  customExportPresetsRestored: number;
  brandRestored: boolean;
  restoredBrand?: CreatorBrandProfile;
  restoredWorkspace?: ActiveMp4WorkspaceSnapshot | null;
  restoredProjectsList: Mp4StudioHistoryProject[];
}

export async function buildStudioBackupBundle(): Promise<StudioBackupBundle> {
  await initCharacterDnaStore();
  const characters = getCachedCharacterProfiles();
  const brandProfile = loadSavedBrandProfile();
  const activeWorkspace = loadActiveMp4WorkspaceSnapshot();
  const projects = await listMp4HistoryProjects();
  const selfCodedAnimations = loadSelfCodedAnimations();
  const customExportPresets = listCustomExportPresets();

  const serializableProjects: SerializableHistoryProject[] = projects.map((p) => ({
    id: p.id,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    coverTitle: p.coverTitle,
    topicInput: p.topicInput,
    brandName: p.brandName,
    resolution: p.resolution,
    fps: p.fps,
    aspectRatio: p.aspectRatio,
    visualStyleMode: p.visualStyleMode,
    motionTheme: p.motionTheme,
    bgmMode: p.bgmMode,
    voiceLabel: p.voiceLabel,
    sceneCount: p.sceneCount,
    durationSec: p.durationSec,
    workspaceSnapshot: p.workspaceSnapshot,
  }));

  return {
    app: 'OmniFlow MP4 Studio',
    schemaVersion: STUDIO_BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    brandProfile,
    characters,
    activeWorkspace,
    recentProjects: serializableProjects,
    selfCodedAnimations,
    customExportPresets,
  };
}

export async function exportStudioBackupToJsonFile(): Promise<{
  fileName: string;
  characterCount: number;
  projectCount: number;
  selfCodedAnimationCount: number;
  customExportPresetCount: number;
}> {
  const bundle = await buildStudioBackupBundle();
  const json = JSON.stringify(bundle, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const dateStr = new Date().toISOString().slice(0, 10);
  const fileName = `omniflow-studio-backup-${dateStr}.json`;

  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);

  return {
    fileName,
    characterCount: bundle.characters.length,
    projectCount: bundle.recentProjects.length,
    selfCodedAnimationCount: bundle.selfCodedAnimations?.length ?? 0,
    customExportPresetCount: bundle.customExportPresets?.length ?? 0,
  };
}

export async function restoreStudioBackupFromJsonFile(
  file: File,
): Promise<StudioBackupRestoreReport> {
  const rawText = await file.text();
  let parsed: Partial<StudioBackupBundle>;
  try {
    parsed = JSON.parse(rawText) as Partial<StudioBackupBundle>;
  } catch {
    throw new Error('Invalid backup file: could not parse JSON.');
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (!parsed.characters &&
      !parsed.brandProfile &&
      !parsed.recentProjects &&
      !parsed.activeWorkspace &&
      !parsed.selfCodedAnimations &&
      !parsed.customExportPresets)
  ) {
    throw new Error('Unrecognized backup format. Please pick an OmniFlow Studio .json backup file.');
  }

  await initCharacterDnaStore();

  let charactersRestored = 0;
  if (Array.isArray(parsed.characters)) {
    for (const ch of parsed.characters) {
      if (ch && typeof ch.id === 'string' && typeof ch.name === 'string') {
        await saveCharacterProfile(ch);
        charactersRestored += 1;
      }
    }
  }

  let brandRestored = false;
  let restoredBrand: CreatorBrandProfile | undefined;
  if (parsed.brandProfile && typeof parsed.brandProfile.brandName === 'string') {
    saveBrandProfile(parsed.brandProfile);
    restoredBrand = parsed.brandProfile;
    brandRestored = true;
  }

  let restoredWorkspace: ActiveMp4WorkspaceSnapshot | null = null;
  if (
    parsed.activeWorkspace &&
    typeof parsed.activeWorkspace.sessionId === 'string' &&
    typeof parsed.activeWorkspace.storyboardJson === 'string'
  ) {
    saveActiveMp4WorkspaceSnapshot(parsed.activeWorkspace);
    restoredWorkspace = parsed.activeWorkspace;
  }

  const selfCodedAnimationsRestored = Array.isArray(parsed.selfCodedAnimations)
    ? mergeRestoredSelfCodedAnimations(parsed.selfCodedAnimations).restoredCount
    : 0;
  const customExportPresetsRestored = Array.isArray(parsed.customExportPresets)
    ? mergeRestoredCustomExportPresets(parsed.customExportPresets)
    : 0;

  let projectsRestored = 0;
  let restoredProjectsList: Mp4StudioHistoryProject[] = [];
  if (Array.isArray(parsed.recentProjects)) {
    // Upsert oldest-first so newest timestamps stay at top of Recent 5 Projects
    const ordered = [...parsed.recentProjects].sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
    for (const proj of ordered) {
      if (proj && typeof proj.id === 'string' && proj.workspaceSnapshot?.storyboardJson) {
        restoredProjectsList = await upsertMp4HistoryProject(
          {
            ...proj,
            thumbnailBlob: null,
            generatedMasterAudioBlob: null,
            uploadedMasterAudioBlob: null,
            renderedMp4Blob: null,
            renderedMp4Meta: null,
          },
          restoredWorkspace?.sessionId,
        );
        projectsRestored += 1;
      }
    }
  }

  if (restoredProjectsList.length === 0) {
    restoredProjectsList = await listMp4HistoryProjects();
  }

  return {
    charactersRestored,
    projectsRestored,
    selfCodedAnimationsRestored,
    customExportPresetsRestored,
    brandRestored,
    restoredBrand,
    restoredWorkspace,
    restoredProjectsList,
  };
}
