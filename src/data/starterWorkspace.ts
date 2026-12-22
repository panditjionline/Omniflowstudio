import { ProviderId, SeoFormState, VirtualFile } from '../types/studio';

export interface ProviderPreset {
  id: ProviderId;
  name: string;
  shortName: string;
  endpointHint: string;
  keyPrefixHint: string;
  defaultModel: string;
  models: string[];
  freeTierNote: string;
  keyUrl: string;
}

export const PROVIDER_PRESETS: Record<ProviderId, ProviderPreset> = {
  gemini: {
    id: 'gemini',
    name: 'Google AI Studio (Gemini)',
    shortName: 'Gemini',
    endpointHint: 'https://generativelanguage.googleapis.com/v1beta/models',
    keyPrefixHint: 'AIza...',
    defaultModel: 'gemini-3-flash-preview',
    models: [
      'gemini-3-flash-preview',
      'gemini-3.1-pro-preview',
      'gemini-3.1-flash-lite-preview',
      'gemini-2.0-flash',
    ],
    freeTierNote: 'Direct browser CORS supported via v1beta REST API.',
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  groq: {
    id: 'groq',
    name: 'Groq Cloud',
    shortName: 'Groq',
    endpointHint: 'https://api.groq.com/openai/v1/chat/completions',
    keyPrefixHint: 'gsk_...',
    defaultModel: 'llama-3.3-70b-versatile',
    models: [
      'llama-3.3-70b-versatile',
      'deepseek-r1-distill-llama-70b',
      'qwen/qwen3-32b',
      'qwen-qwq-32b',
      'meta-llama/llama-4-scout-17b-16e-instruct',
      'llama-3.1-8b-instant',
      'gemma2-9b-it',
    ],
    freeTierNote: 'Ultra-low latency free API with /models auto-discovery for Llama 3.3 70B, Qwen & DeepSeek.',
    keyUrl: 'https://console.groq.com/keys',
  },
  nvidia: {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    shortName: 'NVIDIA NIM',
    endpointHint: 'https://integrate.api.nvidia.com/v1/chat/completions',
    keyPrefixHint: 'nvapi-...',
    defaultModel: 'qwen/qwen2.5-coder-32b-instruct',
    models: [
      'qwen/qwen2.5-coder-32b-instruct',
      'deepseek-ai/deepseek-r1',
      'deepseek-ai/deepseek-v3',
      'meta/llama-3.3-70b-instruct',
      'qwen/qwen3-235b-a22b',
      'nvidia/llama-3.1-nemotron-70b-instruct',
    ],
    freeTierNote: 'Free NVIDIA NIM developer credits for Qwen 2.5 Coder, DeepSeek R1/V3 & Llama 3.3 70B.',
    keyUrl: 'https://build.nvidia.com',
  },
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    shortName: 'OpenRouter',
    endpointHint: 'https://openrouter.ai/api/v1/chat/completions',
    keyPrefixHint: 'sk-or-v1-...',
    defaultModel: 'qwen/qwen-2.5-coder-32b-instruct:free',
    models: [
      'qwen/qwen-2.5-coder-32b-instruct:free',
      'deepseek/deepseek-chat-v3:free',
      'meta-llama/llama-3.3-70b-instruct:free',
      'nvidia/nemotron-3-ultra:free',
      'deepseek/deepseek-r1:free',
      'google/gemma-3-27b-it:free',
      'mistralai/mistral-small-3.1-24b-instruct:free',
    ],
    freeTierNote: 'Access dozens of :free models with automatic Referer & X-Title headers.',
    keyUrl: 'https://openrouter.ai/keys',
  },
  custom: {
    id: 'custom',
    name: 'Custom OpenAI-Compatible',
    shortName: 'Custom',
    endpointHint: 'https://your-provider.example/v1/chat/completions',
    keyPrefixHint: 'sk-...',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'llama3.1', 'qwen2.5-coder', 'mistral-small-latest'],
    freeTierNote: 'Any CORS-enabled OpenAI Chat Completions endpoint (Cerebras, Mistral, Together, local proxy).',
    keyUrl: '',
  },
  pollinations: {
    id: 'pollinations',
    name: 'Pollinations AI',
    shortName: 'Pollinations',
    endpointHint: 'https://gen.pollinations.ai/image & https://text.pollinations.ai/openai',
    keyPrefixHint: 'pk_... or sk_... (bypasses free anonymous limits)',
    defaultModel: 'flux',
    models: ['flux', 'turbo', 'openai', 'mistral'],
    freeTierNote:
      'Add your Pollinations API key to bypass anonymous image rate limits in Image & Video Studio and power text chat.',
    keyUrl: 'https://enter.pollinations.ai',
  },
  huggingface: {
    id: 'huggingface',
    name: 'Hugging Face Image (FLUX.1-schnell)',
    shortName: 'Hugging Face',
    endpointHint: 'https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell',
    keyPrefixHint: 'hf_...',
    defaultModel: 'black-forest-labs/FLUX.1-schnell',
    models: ['black-forest-labs/FLUX.1-schnell'],
    freeTierNote:
      'Dedicated Hugging Face Inference Router key for high-speed FLUX.1-schnell image generation in Media > Image and Video (.mp4).',
    keyUrl: 'https://huggingface.co/settings/tokens',
  },
};

export function inferLanguageFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.jsx')) return 'javascript';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.json') || lower.endsWith('.jsonld')) return 'json';
  if (lower.endsWith('.xml')) return 'xml';
  if (lower.endsWith('.svg')) return 'svg';
  if (lower.endsWith('.md')) return 'markdown';
  if (/\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i.test(lower)) return 'image';
  return 'text';
}

const now = Date.now();

export const STARTER_WORKSPACE_FILES: VirtualFile[] = [
  {
    path: 'index.html',
    language: 'html',
    updatedAt: now,
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Pulse Focus Timer</title>
  <meta name="description" content="A crisp, distraction-free mobile focus timer built in OmniFlow." />
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="shell">
    <header class="top">
      <h1>Pulse Focus</h1>
      <span id="session-count" class="meta">0 sessions</span>
    </header>

    <section class="timer-panel" aria-label="Countdown timer">
      <div class="mode-row" role="tablist">
        <button class="mode-btn active" data-minutes="25" type="button">Focus 25m</button>
        <button class="mode-btn" data-minutes="5" type="button">Short 5m</button>
        <button class="mode-btn" data-minutes="15" type="button">Long 15m</button>
      </div>

      <div id="clock" class="clock">25:00</div>

      <div class="controls">
        <button id="toggle-btn" class="primary-btn" type="button">Start Focus</button>
        <button id="reset-btn" class="secondary-btn" type="button">Reset</button>
      </div>
    </section>

    <section class="tasks" aria-label="Session goals">
      <form id="task-form" class="task-form">
        <input id="task-input" type="text" placeholder="Add a focus goal..." autocomplete="off" />
        <button type="submit">Add</button>
      </form>
      <ul id="task-list" class="task-list"></ul>
    </section>
  </main>
  <script src="app.js"></script>
</body>
</html>`,
  },
  {
    path: 'style.css',
    language: 'css',
    updatedAt: now,
    content: `:root {
  color-scheme: dark;
  --bg: #0b0d12;
  --surface: #141821;
  --border: #252b38;
  --text: #f3f5f8;
  --muted: #8b95a7;
  --accent: #10b981;
}

* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  min-height: 100vh;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  display: flex;
  justify-content: center;
  padding: 20px 16px;
}

.shell {
  width: 100%;
  max-width: 420px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  border-bottom: 1px solid var(--border);
  padding-bottom: 12px;
}

.top h1 {
  font-size: 1.15rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.meta {
  font-size: 0.8rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.timer-panel {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 24px 20px;
  text-align: center;
}

.mode-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  background: var(--bg);
  padding: 4px;
  border-radius: 10px;
  margin-bottom: 24px;
}

.mode-btn {
  background: transparent;
  border: none;
  color: var(--muted);
  font-size: 0.8rem;
  font-weight: 600;
  padding: 10px 6px;
  border-radius: 8px;
  cursor: pointer;
}

.mode-btn.active {
  background: #1f2633;
  color: var(--text);
}

.clock {
  font-size: 4rem;
  font-weight: 700;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
  margin: 8px 0 28px;
}

.controls {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 10px;
}

.primary-btn,
.secondary-btn {
  min-height: 46px;
  border-radius: 10px;
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
  padding: 0 18px;
}

.primary-btn {
  background: var(--accent);
  color: #041b13;
}

.secondary-btn {
  background: transparent;
  border-color: var(--border);
  color: var(--text);
}

.task-form {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}

.task-form input {
  flex: 1;
  min-height: 44px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  color: var(--text);
  padding: 0 12px;
  font-size: 0.9rem;
}

.task-form button {
  min-height: 44px;
  padding: 0 16px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: #1f2633;
  color: var(--text);
  font-weight: 600;
  cursor: pointer;
}

.task-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.task-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  font-size: 0.9rem;
}

.task-item.done span {
  text-decoration: line-through;
  color: var(--muted);
}

.task-item button {
  background: transparent;
  border: none;
  color: var(--muted);
  font-size: 0.8rem;
  cursor: pointer;
  padding: 4px 8px;
}`,
  },
  {
    path: 'app.js',
    language: 'javascript',
    updatedAt: now,
    content: `const clockEl = document.getElementById('clock');
const toggleBtn = document.getElementById('toggle-btn');
const resetBtn = document.getElementById('reset-btn');
const sessionEl = document.getElementById('session-count');
const modeButtons = document.querySelectorAll('.mode-btn');
const taskForm = document.getElementById('task-form');
const taskInput = document.getElementById('task-input');
const taskList = document.getElementById('task-list');

let baseSeconds = 25 * 60;
let remainingSeconds = baseSeconds;
let intervalId = null;
let sessionsCompleted = 0;

const tasks = [
  { id: 1, text: 'Draft responsive landing page', done: false },
  { id: 2, text: 'Verify mobile touch ergonomics', done: true },
];

function formatClock(totalSeconds) {
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const secs = String(totalSeconds % 60).padStart(2, '0');
  return mins + ':' + secs;
}

function renderClock() {
  clockEl.textContent = formatClock(remainingSeconds);
  sessionEl.textContent = sessionsCompleted + (sessionsCompleted === 1 ? ' session' : ' sessions');
}

function stopTimer() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  toggleBtn.textContent = 'Start Focus';
}

toggleBtn.addEventListener('click', () => {
  if (intervalId) {
    stopTimer();
    console.log('Timer paused at', formatClock(remainingSeconds));
    return;
  }
  toggleBtn.textContent = 'Pause';
  console.log('Timer started:', formatClock(remainingSeconds));
  intervalId = setInterval(() => {
    remainingSeconds -= 1;
    if (remainingSeconds <= 0) {
      remainingSeconds = 0;
      sessionsCompleted += 1;
      stopTimer();
      console.log('Session complete! Total:', sessionsCompleted);
    }
    renderClock();
  }, 1000);
});

resetBtn.addEventListener('click', () => {
  stopTimer();
  remainingSeconds = baseSeconds;
  renderClock();
});

modeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    modeButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    stopTimer();
    baseSeconds = Number(btn.dataset.minutes) * 60;
    remainingSeconds = baseSeconds;
    renderClock();
  });
});

function renderTasks() {
  taskList.innerHTML = '';
  tasks.forEach((task) => {
    const li = document.createElement('li');
    li.className = 'task-item' + (task.done ? ' done' : '');
    const label = document.createElement('span');
    label.textContent = task.text;
    label.style.cursor = 'pointer';
    label.addEventListener('click', () => {
      task.done = !task.done;
      renderTasks();
    });
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', () => {
      const idx = tasks.findIndex((t) => t.id === task.id);
      if (idx !== -1) tasks.splice(idx, 1);
      renderTasks();
    });
    li.append(label, removeBtn);
    taskList.appendChild(li);
  });
}

taskForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = taskInput.value.trim();
  if (!text) return;
  tasks.unshift({ id: Date.now(), text, done: false });
  taskInput.value = '';
  renderTasks();
  console.log('Added focus goal:', text);
});

renderClock();
renderTasks();
console.log('Pulse Focus initialized cleanly.');`,
  },
  {
    path: 'robots.txt',
    language: 'text',
    updatedAt: now,
    content: `User-agent: *
Allow: /

Sitemap: https://example.com/sitemap.xml`,
  },
  {
    path: 'sitemap.xml',
    language: 'xml',
    updatedAt: now,
    content: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://example.com/</loc>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`,
  },
];

export const DEFAULT_SEO_FORM: SeoFormState = {
  siteName: 'Pulse Focus Timer',
  pageTitle: 'Pulse Focus — Minimalist Mobile Pomodoro & Goal Timer',
  description:
    'Stay in flow on mobile and desktop with distraction-free 25-minute focus intervals and lightweight daily session goals.',
  canonicalUrl: 'https://example.com/',
  authorName: 'OmniFlow Creator',
  ogImageUrl: 'https://example.com/og-preview.png',
  schemaType: 'WebApplication',
  applicationCategory: 'ProductivityApplication',
  price: '0',
  currency: 'USD',
  sitemapPaths: '/\n/about\n/changelog',
  allowAllRobots: true,
  disallowPaths: '/admin\n/private',
};
