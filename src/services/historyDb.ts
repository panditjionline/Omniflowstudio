import { ChatMessage, ChatSession } from '../types/studio';

const DB_NAME = 'omniflow_studio_db_v1';
const DB_VERSION = 1;
const STORE_SESSIONS = 'chat_sessions';
const LEGACY_MESSAGES_KEY = 'omniflow_chat_messages_v1';

export function sanitizeMessagesForPersistence(messages: ChatMessage[]): ChatMessage[] {
  return messages.slice(-120).map((msg) => {
    const cleanMsg: ChatMessage = msg.autoRenderMp4InChat
      ? { ...msg, autoRenderMp4InChat: false }
      : { ...msg };
    if (!cleanMsg.attachments || cleanMsg.attachments.length === 0) return cleanMsg;
    return {
      ...cleanMsg,
      attachments: cleanMsg.attachments.map((att) => ({
        id: att.id,
        name: att.name,
        mimeType: att.mimeType,
        sizeBytes: att.sizeBytes,
        kind: att.kind,
        truncated: att.truncated,
        compressedFromBytes: att.compressedFromBytes,
        fromZipName: att.fromZipName,
      })),
    };
  });
}

export function deriveSmartSessionTitle(firstPrompt: string): string {
  const cleaned = firstPrompt
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'New Chat';
  return cleaned.length > 44 ? `${cleaned.slice(0, 44).trim()}...` : cleaned;
}

export function createEmptySession(title = 'New Chat'): ChatSession {
  const now = Date.now();
  return {
    id: `sess_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function openHistoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        const store = db.createObjectStore(STORE_SESSIONS, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function loadAllSessionsFromDb(): Promise<ChatSession[]> {
  try {
    const db = await openHistoryDb();
    const sessions = await new Promise<ChatSession[]>((resolve, reject) => {
      const tx = db.transaction(STORE_SESSIONS, 'readonly');
      const store = tx.objectStore(STORE_SESSIONS);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as ChatSession[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (sessions.length > 0) {
      return sessions
        .map((session) => ({
          ...session,
          messages: (session.messages || []).map((m) =>
            m.autoRenderMp4InChat ? { ...m, autoRenderMp4InChat: false } : m,
          ),
        }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    }

    // One-time automatic migration from legacy single-chat localStorage key
    const legacyRaw = window.localStorage.getItem(LEGACY_MESSAGES_KEY);
    if (legacyRaw) {
      try {
        const parsed = JSON.parse(legacyRaw) as ChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const firstUser = parsed.find((m) => m.role === 'user');
          const migrated: ChatSession = {
            id: `sess_migrated_${Date.now()}`,
            title: deriveSmartSessionTitle(firstUser?.content || 'Previous Session'),
            createdAt: parsed[0].createdAt || Date.now(),
            updatedAt: parsed[parsed.length - 1].createdAt || Date.now(),
            messages: sanitizeMessagesForPersistence(parsed),
          };
          await saveSessionToDb(migrated);
          window.localStorage.removeItem(LEGACY_MESSAGES_KEY);
          return [migrated];
        }
      } catch {
        // Ignore corrupt legacy JSON
      }
    }

    return [];
  } catch {
    return [];
  }
}

export async function saveSessionToDb(session: ChatSession): Promise<void> {
  try {
    const db = await openHistoryDb();
    const sanitized: ChatSession = {
      ...session,
      messages: sanitizeMessagesForPersistence(session.messages),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SESSIONS, 'readwrite');
      tx.objectStore(STORE_SESSIONS).put(sanitized);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful no-op if browser blocks storage in strict private mode
  }
}

export async function saveMultipleSessionsToDb(sessions: ChatSession[]): Promise<void> {
  try {
    const db = await openHistoryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SESSIONS, 'readwrite');
      const store = tx.objectStore(STORE_SESSIONS);
      for (const s of sessions) {
        store.put({
          ...s,
          messages: sanitizeMessagesForPersistence(s.messages),
        });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage block
  }
}

export async function deleteSessionFromDb(sessionId: string): Promise<void> {
  try {
    const db = await openHistoryDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SESSIONS, 'readwrite');
      tx.objectStore(STORE_SESSIONS).delete(sessionId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage block
  }
}
