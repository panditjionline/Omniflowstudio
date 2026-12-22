import {
  Bookmark,
  Brain,
  Check,
  Download,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import { ChatSession, CustomSkill, MemoryItem } from '../types/studio';

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  sessions: ChatSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onRenameSession: (id: string, title: string) => void;
  onDeleteSession: (id: string) => void;
  memoriesCount: number;
  skillsCount: number;
  onOpenMemory: () => void;
  onOpenSkills: () => void;
  onExportBackup: () => void;
  onImportBackup: (rawJson: string) => Promise<{ ok: boolean; text: string }>;
}

function formatShortTime(ts: number): string {
  const diffMs = Date.now() - ts;
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function HistoryDrawer({
  open,
  onClose,
  sessions,
  activeSessionId,
  onSelectSession,
  onNewSession,
  onRenameSession,
  onDeleteSession,
  memoriesCount,
  skillsCount,
  onOpenMemory,
  onOpenSkills,
  onExportBackup,
  onImportBackup,
}: HistoryDrawerProps) {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [backupNotice, setBackupNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredSessions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter((s) => {
      if (s.title.toLowerCase().includes(q)) return true;
      return s.messages.some((m) => m.content.toLowerCase().includes(q));
    });
  }, [sessions, query]);

  if (!open) return null;

  const commitRename = (id: string) => {
    const cleaned = draftTitle.trim();
    if (cleaned) onRenameSession(id, cleaned);
    setEditingId(null);
  };

  const handleImportChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await onImportBackup(text);
      setBackupNotice(res);
    } catch {
      setBackupNotice({ ok: false, text: 'Could not read selected backup file.' });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      <button
        type="button"
        aria-label="Close history drawer"
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
      />

      <aside className="relative z-10 flex h-full w-[86vw] max-w-[340px] flex-col border-r border-zinc-800 bg-zinc-950 text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold tracking-tight text-zinc-100">Chat History</h2>
            <span className="font-mono text-xs tabular-nums text-zinc-500">
              {sessions.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* New Chat + Memory/Skills Shortcuts */}
        <div className="space-y-2.5 border-b border-zinc-800/90 p-3.5">
          <button
            type="button"
            onClick={() => {
              onNewSession();
              onClose();
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            <span>New Chat</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMemory();
              }}
              className="flex min-h-[42px] items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-900"
            >
              <span className="flex items-center gap-1.5">
                <Brain className="h-3.5 w-3.5 text-emerald-400" />
                <span>Memory</span>
              </span>
              <span className="font-mono tabular-nums text-zinc-500">{memoriesCount}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSkills();
              }}
              className="flex min-h-[42px] items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-900"
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                <span>Skills</span>
              </span>
              <span className="font-mono tabular-nums text-zinc-500">{skillsCount}</span>
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search chats & messages..."
              className="min-h-[40px] w-full rounded-xl border border-zinc-800 bg-zinc-900/80 py-2 pr-3 pl-9 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Session List */}
        <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
          {filteredSessions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 px-4 py-8 text-center text-xs text-zinc-500">
              {query.trim() ? 'No matching chats found.' : 'No saved chats yet.'}
            </div>
          ) : (
            filteredSessions.map((session) => {
              const active = session.id === activeSessionId;
              const isEditing = editingId === session.id;

              return (
                <div
                  key={session.id}
                  className={`group rounded-xl border transition-colors ${
                    active
                      ? 'border-emerald-500/45 bg-emerald-500/10'
                      : 'border-zinc-800/80 bg-zinc-900/35 hover:border-zinc-700 hover:bg-zinc-900/70'
                  }`}
                >
                  {isEditing ? (
                    <div className="flex items-center gap-1.5 p-2">
                      <input
                        type="text"
                        autoFocus
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename(session.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => commitRename(session.id)}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950"
                        aria-label="Save title"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-zinc-300"
                        aria-label="Cancel rename"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 p-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSession(session.id);
                          onClose();
                        }}
                        className="min-w-0 flex-1 px-2 py-1.5 text-left"
                      >
                        <div
                          className={`truncate text-xs font-medium ${
                            active ? 'text-emerald-300' : 'text-zinc-200'
                          }`}
                        >
                          {session.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10.5px] tabular-nums text-zinc-500">
                          <span>{session.messages.length} msg</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatShortTime(session.updatedAt)}</span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(session.id);
                          setDraftTitle(session.title);
                        }}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                        title="Rename chat"
                        aria-label="Rename chat"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSession(session.id)}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-rose-950/60 hover:text-rose-400"
                        title="Delete chat"
                        aria-label="Delete chat"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Unified Backup Footer */}
        <div className="space-y-2 border-t border-zinc-800 p-3.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-500">
            <span>IndexedDB + Local Backup</span>
            <span>History · Memory · Skills</span>
          </div>

          {backupNotice && (
            <p
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                backupNotice.ok
                  ? 'border-emerald-500/35 bg-emerald-950/25 text-emerald-300'
                  : 'border-rose-500/35 bg-rose-950/25 text-rose-300'
              }`}
            >
              {backupNotice.text}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportChange}
              className="hidden"
            />
          </div>
        </div>
      </aside>
    </div>
  );
}

interface MemoryManagerModalProps {
  open: boolean;
  onClose: () => void;
  memories: MemoryItem[];
  onChangeMemories: (next: MemoryItem[]) => void;
}

const MEMORY_CATEGORIES: Array<{ id: MemoryItem['category']; label: string }> = [
  { id: 'preference', label: 'Preference' },
  { id: 'project', label: 'Project' },
  { id: 'rule', label: 'Rule' },
  { id: 'fact', label: 'Fact' },
];

export function MemoryManagerModal({
  open,
  onClose,
  memories,
  onChangeMemories,
}: MemoryManagerModalProps) {
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryItem['category']>('preference');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  if (!open) return null;

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = content.trim();
    if (!cleaned) return;
    const item: MemoryItem = {
      id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      content: cleaned,
      category,
      enabled: true,
      createdAt: Date.now(),
    };
    onChangeMemories([item, ...memories]);
    setContent('');
  };

  const handleSaveEdit = (id: string) => {
    const cleaned = editDraft.trim();
    if (cleaned) {
      onChangeMemories(memories.map((m) => (m.id === id ? { ...m, content: cleaned } : m)));
    }
    setEditingId(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-zinc-800 bg-zinc-950 text-zinc-100 sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Brain className="h-4.5 w-4.5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Persistent AI Memory</h2>
              <p className="text-xs text-zinc-400">
                Active items auto-inject across Gemini, Groq, OpenRouter &amp; Custom models.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
            aria-label="Close Memory Manager"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <form onSubmit={handleAdd} className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3.5">
            <textarea
              rows={2}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder='Add a memory (e.g. "हमेशा सरल हिंदी/हिंग्लिश में समझाएं" or "Prefer dark minimal Tailwind UI")'
              className="w-full resize-none rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {MEMORY_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
                      category === c.id
                        ? 'bg-zinc-800 text-emerald-300'
                        : 'bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={!content.trim()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>Save Memory</span>
              </button>
            </div>
          </form>

          <p className="text-xs text-zinc-500">
            Tip: In Chat, say <span className="font-mono text-zinc-300">&quot;याद रखो ...&quot;</span> or{' '}
            <span className="font-mono text-zinc-300">&quot;Remember this: ...&quot;</span> to save automatically.
          </p>

          {memories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 px-4 py-8 text-center text-xs text-zinc-500">
              No saved memories yet. Add your language, coding style, or project facts above.
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/80 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/35">
              {memories.map((mem) => (
                <div
                  key={mem.id}
                  className={`flex flex-col gap-2 p-3.5 ${mem.enabled ? 'opacity-100' : 'opacity-50'}`}
                >
                  {editingId === mem.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        autoFocus
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveEdit(mem.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="min-h-[38px] flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-zinc-100 focus:border-emerald-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(mem.id)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950"
                        aria-label="Save memory edit"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm leading-relaxed text-zinc-200">{mem.content}</p>
                        <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-500">
                          <span className="uppercase">{mem.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{mem.enabled ? 'Active' : 'Paused'}</span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onChangeMemories(
                              memories.map((m) =>
                                m.id === mem.id ? { ...m, enabled: !m.enabled } : m,
                              ),
                            )
                          }
                          className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-medium ${
                            mem.enabled
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                          }`}
                        >
                          {mem.enabled ? 'On' : 'Off'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(mem.id);
                            setEditDraft(mem.content);
                          }}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                          aria-label="Edit memory"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeMemories(memories.filter((m) => m.id !== mem.id))}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-950/60 hover:text-rose-400"
                          aria-label="Delete memory"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface SkillsManagerModalProps {
  open: boolean;
  onClose: () => void;
  skills: CustomSkill[];
  activeSkillId: string | null;
  onSelectActiveSkill: (id: string | null) => void;
  onChangeSkills: (next: CustomSkill[]) => void;
}

export function SkillsManagerModal({
  open,
  onClose,
  skills,
  activeSkillId,
  onSelectActiveSkill,
  onChangeSkills,
}: SkillsManagerModalProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [roleTrigger, setRoleTrigger] = useState('');
  const [instructions, setInstructions] = useState('');
  const [outputFormat, setOutputFormat] = useState('');
  const [pinned, setPinned] = useState(true);

  if (!open) return null;

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setRoleTrigger('');
    setInstructions('');
    setOutputFormat('');
    setPinned(true);
  };

  const handleEditStart = (skill: CustomSkill) => {
    setEditingId(skill.id);
    setName(skill.name);
    setRoleTrigger(skill.roleTrigger);
    setInstructions(skill.instructions);
    setOutputFormat(skill.outputFormat);
    setPinned(skill.pinned);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !instructions.trim()) return;

    if (editingId) {
      onChangeSkills(
        skills.map((s) =>
          s.id === editingId
            ? {
                ...s,
                name: name.trim(),
                roleTrigger: roleTrigger.trim() || name.trim(),
                instructions: instructions.trim(),
                outputFormat: outputFormat.trim(),
                pinned,
              }
            : s,
        ),
      );
    } else {
      const created: CustomSkill = {
        id: `skill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim(),
        roleTrigger: roleTrigger.trim() || name.trim(),
        instructions: instructions.trim(),
        outputFormat: outputFormat.trim(),
        pinned,
        createdAt: Date.now(),
      };
      onChangeSkills([created, ...skills]);
    }
    resetForm();
  };

  const handleDelete = (id: string) => {
    if (activeSkillId === id) onSelectActiveSkill(null);
    onChangeSkills(skills.filter((s) => s.id !== id));
    if (editingId === id) resetForm();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-zinc-800 bg-zinc-950 text-zinc-100 sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4.5 w-4.5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Custom Skills &amp; Pinning</h2>
              <p className="text-xs text-zinc-400">
                Pin reusable instructions to your Chat header for one-tap activation.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
            aria-label="Close Skills Manager"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          {/* Create / Edit Skill Form */}
          <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">
                {editingId ? 'Edit Skill' : 'Create New Skill'}
              </span>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs text-zinc-400 hover:text-zinc-200"
                >
                  Cancel edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Skill Name (e.g. Hindi SEO Writer)"
                className="min-h-[42px] rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
              <input
                type="text"
                value={roleTrigger}
                onChange={(e) => setRoleTrigger(e.target.value)}
                placeholder="Role / Trigger (e.g. Blog & YouTube SEO)"
                className="min-h-[42px] rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <textarea
              rows={3}
              required
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Core instructions the AI must strictly follow when this skill is active..."
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />

            <input
              type="text"
              value={outputFormat}
              onChange={(e) => setOutputFormat(e.target.value)}
              placeholder="Optional Output Format (e.g. Bullet summary + Ready code block)"
              className="min-h-[42px] w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={pinned}
                  onChange={(e) => setPinned(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
                <span>Pin to Chat quick bar</span>
              </label>

              <button
                type="submit"
                disabled={!name.trim() || !instructions.trim()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
                <span>{editingId ? 'Update Skill' : 'Save Skill'}</span>
              </button>
            </div>
          </form>

          {/* Existing Skills */}
          <div className="space-y-2.5">
            {skills.map((skill) => {
              const isActive = activeSkillId === skill.id;
              return (
                <div
                  key={skill.id}
                  className={`rounded-xl border p-3.5 transition-colors ${
                    isActive
                      ? 'border-emerald-500/45 bg-emerald-500/10'
                      : 'border-zinc-800 bg-zinc-900/35'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-100">{skill.name}</span>
                        {skill.pinned && (
                          <span className="font-mono text-[10.5px] text-emerald-400">Pinned</span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400">{skill.roleTrigger}</p>
                      <p className="line-clamp-2 text-xs leading-relaxed text-zinc-300">
                        {skill.instructions}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectActiveSkill(isActive ? null : skill.id)}
                        className={`min-h-[36px] rounded-lg border px-3 text-xs font-medium ${
                          isActive
                            ? 'border-emerald-500 bg-emerald-500 text-zinc-950'
                            : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-emerald-500/50'
                        }`}
                      >
                        {isActive ? 'Active' : 'Use'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onChangeSkills(
                            skills.map((s) =>
                              s.id === skill.id ? { ...s, pinned: !s.pinned } : s,
                            ),
                          )
                        }
                        className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${
                          skill.pinned
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                        }`}
                        title={skill.pinned ? 'Unpin from Chat' : 'Pin to Chat'}
                        aria-label={skill.pinned ? 'Unpin skill' : 'Pin skill'}
                      >
                        {skill.pinned ? (
                          <Pin className="h-3.5 w-3.5" />
                        ) : (
                          <PinOff className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleEditStart(skill)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100"
                        aria-label="Edit skill"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(skill.id)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:bg-rose-950/60 hover:text-rose-400"
                        aria-label="Delete skill"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
