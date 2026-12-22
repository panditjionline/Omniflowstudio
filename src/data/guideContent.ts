import { OMNI_BRIDGE_ONE_LINE_SNIPPET } from '../components/pc/CloudSessionWindow';
import { GuideLanguage } from '../hooks/useGuideLanguage';

export interface BilingualText {
  en: string;
  hi: string;
}

export type GuideTabId =
  | 'getting_started'
  | 'api_keys'
  | 'coding_preview'
  | 'pc_vnc'
  | 'keyboard_mouse'
  | 'media_reel'
  | 'troubleshooting';

export type QuickHelpTopicId =
  | 'chat'
  | 'files'
  | 'preview'
  | 'media'
  | 'pc'
  | 'keyboard'
  | 'keys';

export interface GuideCommandBlock {
  id: string;
  label: BilingualText;
  caption?: BilingualText;
  command: string;
}

export interface GuideStepItem {
  id: string;
  badge?: BilingualText;
  title: BilingualText;
  body: BilingualText;
  tip?: BilingualText;
  commands?: GuideCommandBlock[];
}

export interface GuideSection {
  id: GuideTabId;
  shortLabel: BilingualText;
  title: BilingualText;
  subtitle: BilingualText;
  keywords: string[];
  steps: GuideStepItem[];
}

export interface QuickHelpContent {
  topic: QuickHelpTopicId;
  guideTab: GuideTabId;
  title: BilingualText;
  summary: BilingualText;
  steps: [BilingualText, BilingualText, BilingualText];
}

export interface WalkthroughStep {
  id: string;
  targetTab?: 'chat' | 'files' | 'preview' | 'media' | 'pc' | 'keys';
  title: BilingualText;
  body: BilingualText;
  highlight: BilingualText;
}

export function t(text: BilingualText, lang: GuideLanguage): string {
  return lang === 'hi' ? text.hi : text.en;
}

export const GUIDE_UI_STRINGS = {
  modalTitle: {
    en: 'OmniFlow User Guide',
    hi: 'OmniFlow यूज़र गाइड',
  },
  modalSubtitle: {
    en: 'Step-by-step mobile handbook & copyable commands',
    hi: 'आसान स्टेप-बाय-स्टेप गाइड और 1-टैप कॉपी कमांड्स',
  },
  searchPlaceholder: {
    en: 'Search guide (e.g. Termux, VNC, API key, Reel, Keyboard)...',
    hi: 'गाइड में खोजें (जैसे Termux, VNC, API key, Reel, Keyboard)...',
  },
  copy: {
    en: 'Copy Command',
    hi: 'कमांड कॉपी करें',
  },
  copied: {
    en: 'Copied',
    hi: 'कॉपी हो गया',
  },
  proTip: {
    en: 'Pro Tip',
    hi: 'प्रो टिप',
  },
  replayTour: {
    en: 'Replay Welcome Tour',
    hi: 'वेलकम टूर फिर से देखें',
  },
  noResultsTitle: {
    en: 'No matching guide topics found',
    hi: 'कोई मिलता-जुलता विषय नहीं मिला',
  },
  noResultsBody: {
    en: 'Try searching simpler words like "VNC", "Termux", "key", "preview", or "keyboard".',
    hi: 'आसान शब्द खोजें जैसे "VNC", "Termux", "key", "preview", या "keyboard".',
  },
  clearSearch: {
    en: 'Clear Search',
    hi: 'सर्च साफ़ करें',
  },
  openFullGuide: {
    en: 'Open Full Guide',
    hi: 'पूरी गाइड खोलें',
  },
  quickHelpLabel: {
    en: 'Quick Help',
    hi: 'क्विक हेल्प',
  },
  skipTour: {
    en: 'Skip Tour',
    hi: 'स्किप करें',
  },
  nextStep: {
    en: 'Next',
    hi: 'आगे बढ़ें',
  },
  prevStep: {
    en: 'Back',
    hi: 'पीछे',
  },
  finishTour: {
    en: 'Start Using OmniFlow',
    hi: 'OmniFlow शुरू करें',
  },
  close: {
    en: 'Close',
    hi: 'बंद करें',
  },
} as const;

const OMNI_HTML_CREATE_CMD = `cp /usr/share/novnc/vnc.html /usr/share/novnc/omni.html && sed -i 's|</body>|${OMNI_BRIDGE_ONE_LINE_SNIPPET.replace(/\\/g, '\\\\').replace(/&/g, '\\&')}\\n</body>|' /usr/share/novnc/omni.html`;

export const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'getting_started',
    shortLabel: { en: 'Getting Started', hi: 'शुरुआत करें' },
    title: { en: 'Welcome to OmniFlow Studio', hi: 'OmniFlow Studio में आपका स्वागत है' },
    subtitle: {
      en: 'Learn the 6 studio workspaces, top controls, and zero-clutter mobile shortcuts in 60 seconds.',
      hi: 'सिर्फ 1 मिनट में OmniFlow के 6 मुख्य टैब, टॉप कंट्रोल्स और मोबाइल शॉर्टकट्स समझें।',
    },
    keywords: ['start', 'home', 'tabs', 'zen mode', 'normal chat', 'builder', 'tools', 'pwa', 'offline', 'backup'],
    steps: [
      {
        id: 'gs-1',
        badge: { en: 'Step 1 · Top Bar', hi: 'स्टेप 1 · टॉप बार' },
        title: { en: 'Switch between Normal Chat & Builder Mode', hi: 'Normal Chat और Builder Mode के बीच स्विच करें' },
        body: {
          en: 'Tap the pill beside OmniFlow in the top bar to toggle instantly between "Normal Chat" (pure questions, ideas, planning with no code edits) and "Builder" (AI directly creates and edits files in your project).',
          hi: 'ऊपर OmniFlow के पास वाले बटन पर टैप करके तुरंत "Normal Chat" (सामान्य सवाल-जवाब व आइडिया, बिना कोड बदले) और "Builder" (AI सीधे आपके प्रोजेक्ट की फाइलें बनाएगा व एडिट करेगा) के बीच स्विच करें।',
        },
        tip: {
          en: 'Use Zen Mode (top-right) whenever you want full screen space for coding, reading, or using the Linux PC.',
          hi: 'कोडिंग, पढ़ने या Linux PC चलाते समय पूरी स्क्रीन के लिए ऊपर दाईं ओर "Zen Mode" इस्तेमाल करें।',
        },
      },
      {
        id: 'gs-2',
        badge: { en: 'Step 2 · 6 Tabs', hi: 'स्टेप 2 · 6 टैब्स' },
        title: { en: 'Navigate the 6 Core Workspaces', hi: '6 मुख्य वर्कस्पेस को समझें' },
        body: {
          en: 'Bottom bar (mobile) or left sidebar (desktop) gives 1-tap access to: Chat (AI assistant), Files (code editor & ZIP/GitHub import), Preview (live app + error debugger), Media (Image, Voice, Reel Studio), PC (Touch OS + Local/Cloud VNC), and API Keys.',
          hi: 'नीचे के बार (मोबाइल) या बाईं साइडबार (डेस्कटॉप) से 1 टैप में खोलें: Chat (AI असिस्टेंट), Files (कोड एडिटर व ZIP/GitHub इम्पोर्ट), Preview (लाइव ऐप व बग फिक्सर), Media (इमेज, वॉइस व रील स्टूडियो), PC (टच PC + Local/Cloud VNC), और API Keys।',
        },
      },
      {
        id: 'gs-3',
        badge: { en: 'Step 3 · Tools Drawer', hi: 'स्टेप 3 · टूल्स ड्रॉअर' },
        title: { en: 'Unlock Power Tools Inside "Tools"', hi: '"Tools" ड्रॉअर के अंदर पावर फीचर्स' },
        body: {
          en: 'Open "Tools" in the top bar to switch AI presets (Bug Fixer, SEO Schema, Script Writer), toggle live Web Search, pin reusable prompts, lock a favorite AI model, manage Persistent Memory, and open Chat History backups.',
          hi: 'ऊपर "Tools" दबाकर AI मोड (Bug Fixer, SEO Schema, Script Writer) बदलें, लाइव Web Search ऑन/ऑफ करें, Pinned Prompts सेव करें, पसंदीदा मॉडल लॉक करें, और Memory व Chat History बैकअप मैनेज करें।',
        },
        tip: {
          en: 'Tell the AI "Remember that I prefer Hindi replies" or "Yaad rakhna..." — Auto-Memory saves your preference automatically.',
          hi: 'AI को चैट में बोलें "Yaad rakhna mujhe simple Hindi me jawab chahiye" — Auto-Memory अपने आप आपकी पसंद सेव कर लेगी।',
        },
      },
    ],
  },
  {
    id: 'api_keys',
    shortLabel: { en: 'API Keys', hi: 'API Keys सेटअप' },
    title: { en: 'API Keys & Free Keyless Routing', hi: 'API Keys और फ्री Keyless राउटिंग' },
    subtitle: {
      en: 'Start immediately for free or add your own Gemini, Groq, OpenRouter, ElevenLabs, and Cloudflare keys locally.',
      hi: 'बिना किसी key के तुरंत फ्री में शुरू करें, या अपनी Gemini, Groq, OpenRouter, ElevenLabs व Cloudflare keys सुरक्षित तरीके से जोड़ें।',
    },
    keywords: ['api', 'key', 'gemini', 'groq', 'openrouter', 'nvidia', 'elevenlabs', 'cloudflare', 'pollinations', 'free', '429', 'quota', 'export'],
    steps: [
      {
        id: 'ak-1',
        badge: { en: 'Zero Setup', hi: 'बिना सेटअप' },
        title: { en: 'Works Out-of-the-Box in Keyless Free Mode', hi: 'बिना API Key के भी तुरंत चलता है' },
        body: {
          en: 'You do not need an API key to try OmniFlow. With 0 keys saved, OmniFlow automatically uses free keyless Pollinations AI routing for chat and image generation.',
          hi: 'OmniFlow शुरू करने के लिए किसी API key की ज़रूरत नहीं है। 0 keys होने पर यह अपने आप फ्री Pollinations AI से चैट और इमेज जनरेशन चलाता है।',
        },
      },
      {
        id: 'ak-2',
        badge: { en: 'Recommended', hi: 'सबसे बेहतर' },
        title: { en: 'Add a Free Gemini or Groq Key for Faster Coding', hi: 'तेज़ कोडिंग के लिए फ्री Gemini या Groq Key जोड़ें' },
        body: {
          en: 'Go to the API Keys tab, pick a provider (Gemini is best all-rounder for Chat, Images, Voice & Video), paste your key, and tap "Add Key". Then press "Test" to verify latency and model list.',
          hi: 'API Keys टैब खोलें, प्रोवाइडर चुनें (Chat, Image, Voice और Video सबके लिए Gemini सबसे बेस्ट है), अपनी key पेस्ट करें और "Add Key" दबाएं। फिर "Test" दबाकर स्पीड और मॉडल चेक करें।',
        },
        tip: {
          en: 'All keys stay 100% inside your own browser localStorage — they are never uploaded to any third-party OmniFlow server.',
          hi: 'आपकी सभी API keys सिर्फ आपके फोन के ब्राउज़र (localStorage) में ही सेव रहती हैं, किसी बाहर के सर्वर पर अपलोड नहीं होतीं।',
        },
      },
      {
        id: 'ak-3',
        badge: { en: 'Auto-Fallback', hi: 'ऑटो-फॉलबैक' },
        title: { en: 'Add Backup Keys & Lock Your Favorite Model', hi: 'बैकअप Keys जोड़ें और पसंदीदा मॉडल लॉक करें' },
        body: {
          en: 'If you add 2 or more keys (for example Gemini + Groq + OpenRouter), OmniFlow automatically switches to the next healthy key if one hits a 429 rate limit. Use Export/Import JSON to back up your key pool safely.',
          hi: 'अगर आप 2 या ज़्यादा keys (जैसे Gemini + Groq + OpenRouter) जोड़ते हैं, तो एक key की लिमिट (429) पूरी होने पर OmniFlow अपने आप अगली वर्किंग key पर स्विच हो जाता है। Export/Import JSON से बैकअप भी रख सकते हैं।',
        },
      },
    ],
  },
  {
    id: 'coding_preview',
    shortLabel: { en: 'AI Coding & Preview', hi: 'AI कोडिंग व प्रीव्यू' },
    title: { en: 'AI Coding, Files & Live Preview', hi: 'AI कोडिंग, फाइल्स और लाइव प्रीव्यू' },
    subtitle: {
      en: 'Build apps with prompts, import ZIP or GitHub repos, and fix runtime errors with 1 tap.',
      hi: 'प्रॉम्प्ट से ऐप बनाएं, ZIP या GitHub प्रोजेक्ट इम्पोर्ट करें, और 1 टैप में एरर फिक्स करें।',
    },
    keywords: ['code', 'files', 'preview', 'debug', 'console', 'fix error', 'zip', 'github', 'seo', 'enhance', 'prompt'],
    steps: [
      {
        id: 'cp-1',
        badge: { en: 'Step 1 · Prompt', hi: 'स्टेप 1 · प्रॉम्प्ट' },
        title: { en: 'Describe What to Build (Use Prompt Enhancer)', hi: 'जो बनाना है वह लिखें (Prompt Enhancer इस्तेमाल करें)' },
        body: {
          en: 'Make sure top bar is in "Builder" mode. Write a short idea in Chat (even in Hinglish) and tap the Sparkles button to turn your short line into a detailed engineering prompt, then hit Send.',
          hi: 'सुनिश्चित करें कि ऊपर "Builder" मोड ऑन है। Chat में अपना छोटा सा आइडिया लिखें (Hinglish में भी चलेगा), Sparkles बटन दबाकर प्रॉम्प्ट को प्रोफेशनल बनाएं और Send दबाएं।',
        },
      },
      {
        id: 'cp-2',
        badge: { en: 'Step 2 · Files', hi: 'स्टेप 2 · फाइल्स' },
        title: { en: 'Inspect Code or Import Existing Projects', hi: 'कोड एडिट करें या ZIP / GitHub प्रोजेक्ट लोड करें' },
        body: {
          en: 'Open the Files tab to browse nested folders, edit any file manually, import a .zip project or public GitHub repository URL, or export your finished app as a single HTML or .zip package.',
          hi: 'Files टैब में जाकर आप फोल्डर ट्री देख सकते हैं, खुद कोड एडिट कर सकते हैं, कोई .zip फाइल या पब्लिक GitHub Repo इम्पोर्ट कर सकते हैं, और पूरा प्रोजेक्ट .zip में डाउनलोड कर सकते हैं।',
        },
      },
      {
        id: 'cp-3',
        badge: { en: 'Step 3 · Live Debug', hi: 'स्टेप 3 · लाइव डीबग' },
        title: { en: 'Test in Live Preview & Auto-Fix Errors', hi: 'Live Preview में टेस्ट करें और 1-टैप Auto-Fix करें' },
        body: {
          en: 'Switch to the Preview tab to test your app in Mobile (390px) or Desktop size. If any JavaScript bug appears in the built-in Console, tap "Fix Error with AI" — OmniFlow inspects the code and patches it automatically.',
          hi: 'Preview टैब में अपना ऐप Mobile (390px) या Desktop व्यू में चेक करें। अगर नीचे Console में कोई लाल एरर दिखे, तो बस "Fix Error with AI" दबाएं — AI खुद कोड पढ़कर बग ठीक कर देगा।',
        },
      },
    ],
  },
  {
    id: 'pc_vnc',
    shortLabel: { en: 'PC & VNC Bridge', hi: 'PC व VNC ब्रिज' },
    title: { en: 'Mobile Linux/PC, App Store & Universal VNC Bridge', hi: 'मोबाइल Linux/PC, App Store और यूनिवर्सल VNC ब्रिज' },
    subtitle: {
      en: 'Run Instant Touch PC, connect Termux/Debian or Cloud PCs, and copy ready-made setup commands.',
      hi: 'Instant Touch PC चलाएं, अपने फोन के Termux/Debian या Cloud PC को कनेक्ट करें — सारे कमांड्स 1-क्लिक कॉपी के साथ।',
    },
    keywords: ['pc', 'linux', 'termux', 'debian', 'vnc', 'novnc', 'omni.html', 'bridge', 'firefox', 'cloud', 'codespaces', 'app store', '6080', 'password'],
    steps: [
      {
        id: 'pc-1',
        badge: { en: 'Instant Desktop', hi: 'तुरंत डेस्कटॉप' },
        title: { en: 'Use Instant Touch PC & Built-in App Store', hi: 'Instant Touch PC और App Store इस्तेमाल करें' },
        body: {
          en: 'Open the PC tab for a ready-to-use desktop inside your browser. Open "App Store" to 1-click install VS Code Web, Photopea, Excalidraw, Wikipedia, or any custom website onto your desktop. Desktop Chrome keeps browsing inside OmniFlow with Direct Frame + Visual Reader modes.',
          hi: 'PC टैब खोलते ही ब्राउज़र में तुरंत डेस्कटॉप मिल जाता है। "App Store" से VS Code Web, Photopea, Excalidraw या अपनी पसंद की कोई भी वेबसाइट 1 क्लिक में डेस्कटॉप आइकन बना लें। Desktop Chrome में साइट्स OmniFlow के अंदर ही खुलती हैं।',
        },
      },
      {
        id: 'pc-2',
        badge: { en: 'Multi-Server Cloud PC', hi: 'मल्टी-सर्वर Cloud PC' },
        title: { en: 'Connect Local Debian (Termux) or Cloud PCs', hi: 'Local Debian (Termux) या Cloud PC कनेक्ट करें' },
        body: {
          en: 'Tap the gear icon (⚙️) in the PC top bar to open the Multi-Server Cloud PC Manager. Save multiple servers (Local Debian, Codespaces, Colab, Hugging Face) and open them simultaneously in movable windows. Enter your optional VNC password locally — it is never hardcoded.',
          hi: 'PC टॉप बार में सेटिंग्स आइकन (⚙️) दबाएं और Multi-Server Cloud PC Manager खोलें। आप एक साथ कई सर्वर (Local Debian, Codespaces, Colab, Hugging Face) सेव करके अलग-अलग विंडो में चला सकते हैं। VNC पासवर्ड सिर्फ आपके फोन में सुरक्षित सेव होता है।',
        },
      },
      {
        id: 'pc-3',
        badge: { en: 'Termux + Debian Setup', hi: 'Termux + Debian सेटअप' },
        title: { en: '1-Tap Terminal Commands for Mobile Linux + Firefox + noVNC', hi: 'मोबाइल Linux, Firefox और noVNC के 1-टैप कॉपी कमांड्स' },
        body: {
          en: 'Run these commands in Termux on Android to set up Debian Desktop with Firefox and noVNC on port 6080, then connect to http://127.0.0.1:6080/omni.html inside OmniFlow.',
          hi: 'एंड्रॉइड फोन पर Termux में नीचे दिए कमांड्स एक-एक करके कॉपी-पेस्ट करें। इससे port 6080 पर Debian Desktop + Firefox + noVNC चालू हो जाएगा, जिसे आप OmniFlow में http://127.0.0.1:6080/omni.html पर कनेक्ट कर सकते हैं।',
        },
        commands: [
          {
            id: 'cmd-termux-base',
            label: { en: '1. Termux: Update & Install proot-distro', hi: '1. Termux: अपडेट करें और proot-distro इंस्टॉल करें' },
            command: 'pkg update -y && pkg upgrade -y && pkg install -y proot-distro',
          },
          {
            id: 'cmd-debian-install',
            label: { en: '2. Termux: Install & Enter Debian Linux', hi: '2. Termux: Debian Linux इंस्टॉल करके लॉगिन करें' },
            command: 'proot-distro install debian && proot-distro login debian',
          },
          {
            id: 'cmd-debian-desktop',
            label: { en: '3. Debian: Install XFCE Desktop, TigerVNC, noVNC & Firefox', hi: '3. Debian: डेस्कटॉप, TigerVNC, noVNC और Firefox इंस्टॉल करें' },
            command: 'apt update && apt install -y xfce4 xfce4-goodies tigervnc-standalone-server novnc websockify firefox-esr dbus-x11',
          },
          {
            id: 'cmd-omni-bridge',
            label: { en: '4. Debian: Create omni.html Bridge (Enables Custom Keyboard & Mouse)', hi: '4. Debian: omni.html ब्रिज बनाएं (कस्टम कीबोर्ड व माउस के लिए)' },
            caption: {
              en: 'Copies vnc.html to omni.html and injects the universal OmniFlow postMessage listener.',
              hi: 'यह vnc.html से omni.html बनाकर उसमें यूनिवर्सल OmniFlow कीबोर्ड/माउस ब्रिज जोड़ देता है।',
            },
            command: OMNI_HTML_CREATE_CMD,
          },
          {
            id: 'cmd-start-vnc',
            label: { en: '5. Debian: Start VNC (1280×720) + noVNC on Port 6080', hi: '5. Debian: VNC (1280×720) और Port 6080 पर noVNC चालू करें' },
            caption: {
              en: 'First run asks you to choose a VNC password. Enter that same password in OmniFlow PC Connection bar.',
              hi: 'पहली बार चलाने पर यह VNC पासवर्ड सेट करने को कहेगा — वही पासवर्ड OmniFlow के PC विंडो में डालें।',
            },
            command: 'vncserver :1 -geometry 1280x720 -depth 24 && websockify --web=/usr/share/novnc 6080 localhost:5901',
          },
          {
            id: 'cmd-firefox',
            label: { en: '6. Debian Terminal: Launch Firefox Browser Inside Desktop', hi: '6. Debian टर्मिनल: डेस्कटॉप के अंदर Firefox चलाएं' },
            command: 'DISPLAY=:1 firefox-esr --no-sandbox &',
          },
        ],
        tip: {
          en: 'Inside any Cloud PC window, you can also tap the "?" Bridge button to switch between "Omni Bridge (omni.html)" and "Standard noVNC (vnc.html)" or change resolution.',
          hi: 'किसी भी Cloud PC विंडो में आप ऊपर Edit/Bridge बटन दबाकर "Omni Bridge (omni.html)" और "Standard noVNC (vnc.html)" के बीच स्विच कर सकते हैं।',
        },
      },
    ],
  },
  {
    id: 'keyboard_mouse',
    shortLabel: { en: 'Keyboard & Mouse', hi: 'कीबोर्ड व माउस' },
    title: { en: 'Custom Keyboard Switcher & Virtual Mouse Pad', hi: 'कस्टम कीबोर्ड स्विचर और वर्चुअल माउस पैड' },
    subtitle: {
      en: 'Effortlessly switch between full PC shortcut keys and your phone native keyboard + clipboard paste.',
      hi: 'कोडिंग शॉर्टकट्स के लिए PC कीबोर्ड और तेज़/हिंदी/वॉइस टाइपिंग के लिए फोन कीबोर्ड के बीच 1 टैप में स्विच करें।',
    },
    keywords: ['keyboard', 'mouse', 'trackpad', 'ctrl', 'alt', 'paste', 'phone keyboard', 'pc keys', 'voice typing', 'hindi typing', 'osk'],
    steps: [
      {
        id: 'km-1',
        badge: { en: 'Mode A · PC Keys', hi: 'मोड A · PC Keys' },
        title: { en: 'Use "⌨️ PC Keys" for Coding & Linux Shortcuts', hi: 'कोडिंग और टर्मिनल शॉर्टकट्स के लिए "⌨️ PC Keys"' },
        body: {
          en: 'Tap "PC Keys" in the keyboard top bar to display sticky Ctrl, Alt, Shift, Esc, Tab, Arrows, F1–F12, and 1-tap combos (Ctrl+C, Ctrl+V, Ctrl+S, Alt+Tab). Tap Ctrl once to latch it for the next key, or double-tap to lock.',
          hi: 'कीबोर्ड के ऊपर "PC Keys" चुनने पर आपको sticky Ctrl, Alt, Shift, Esc, Tab, Arrows, F1–F12 और 1-टैप शॉर्टकट्स (Ctrl+C, Ctrl+V, Ctrl+S) मिलते हैं। Ctrl को एक बार दबाने पर अगली key के साथ लगेगा।',
        },
      },
      {
        id: 'km-2',
        badge: { en: 'Mode B · Phone Keyboard', hi: 'मोड B · Phone Keyboard' },
        title: { en: 'Switch to "📱 Phone Keyboard" for Fast & Voice Typing', hi: 'तेज़ टाइपिंग, हिंदी और पेस्ट के लिए "📱 Phone Keyboard"' },
        body: {
          en: 'Tap "Phone Keyboard" in the switcher bar to hide the custom grid and open a clean text box with a Paste button. Your phone native keyboard (Gboard, voice dictation, Hindi/regional typing) pops up and sends text straight into the active PC window.',
          hi: '"Phone Keyboard" मोड चुनने पर कस्टम बटन छुप जाते हैं और साफ टेक्स्ट बॉक्स + Paste बटन खुलता है। इससे आपके फोन का असली कीबोर्ड (Gboard, बोलकर टाइपिंग, हिंदी टाइपिंग) सीधे Linux/Cloud PC में टाइप और पेस्ट करता है।',
        },
        tip: {
          en: 'Copied a command from this User Guide? Switch to "Phone Keyboard" and tap "Paste" to send it straight into your VM terminal.',
          hi: 'इस गाइड से कोई कमांड कॉपी की है? बस "Phone Keyboard" मोड में जाकर "Paste" बटन दबाएं — कमांड सीधे VM में पेस्ट हो जाएगी।',
        },
      },
      {
        id: 'km-3',
        badge: { en: 'Touch Mouse', hi: 'टच माउस पैड' },
        title: { en: 'Precision Trackpad & Direct Touch Controls', hi: 'प्रिसिज़न ट्रैकपैड और लेफ्ट/राइट क्लिक' },
        body: {
          en: 'Open the floating "Mouse" pad to move the cursor smoothly with one thumb, perform Left Click, Right Click, and Scroll — automatically normalized to your active PC resolution (default 1280×720).',
          hi: 'फ्लोटिंग "Mouse" पैड खोलकर एक अंगूठे से आराम से कर्सर घुमाएं, Left Click, Right Click और Scroll करें — यह अपने आप आपके PC के रेज़ोल्यूशन (डिफ़ॉल्ट 1280×720) के हिसाब से सटीक क्लिक भेजता है।',
        },
      },
    ],
  },
  {
    id: 'media_reel',
    shortLabel: { en: 'Media & Reel Studio', hi: 'मीडिया व रील स्टूडियो' },
    title: { en: 'Image, Voiceover, Motion & MP4 Reel Studio', hi: 'इमेज, वॉइसओवर, मोशन और MP4 रील स्टूडियो' },
    subtitle: {
      en: 'Create thumbnails, natural voiceovers, CSS animations, and vertical MP4 reels completely in your browser.',
      hi: 'अपने मोबाइल ब्राउज़र में ही थंबनेल, वॉइसओवर, एनीमेशन और MP4 रील्स बनाएं।',
    },
    keywords: ['media', 'image', 'thumbnail', 'voice', 'tts', 'elevenlabs', 'reel', 'video', 'mp4', 'motion', 'animation', 'clone'],
    steps: [
      {
        id: 'mr-1',
        badge: { en: '1. Image Studio', hi: '1. इमेज स्टूडियो' },
        title: { en: 'Generate & Edit Images on Canvas', hi: 'AI इमेज बनाएं और कैनवास पर एडिट करें' },
        body: {
          en: 'In Media → Image, generate visuals using Pollinations (Free), Gemini, or Cloudflare Flux. Add text overlays, adjust framing, and tap "Send to Reel Studio" to use your artwork as a video scene.',
          hi: 'Media → Image में फ्री Pollinations, Gemini या Cloudflare Flux से इमेज बनाएं। उस पर टेक्स्ट लिखें और "Send to Reel Studio" दबाकर सीधे वीडियो सीन में भेजें।',
        },
      },
      {
        id: 'mr-2',
        badge: { en: '2. Voice & Audio', hi: '2. वॉइस व ऑडियो' },
        title: { en: 'Turn Scripts into Voiceovers & Send to Video', hi: 'स्क्रिप्ट से वॉइसओवर बनाएं और वीडियो में जोड़ें' },
        body: {
          en: 'Write a script in Chat (Script Writer mode) and tap "Send to Voice Studio", or type directly in Media → Voice & Audio. Generate audio with browser TTS, Gemini, or ElevenLabs, then send the audio clip directly into Reel & Video.',
          hi: 'Chat के Script Writer मोड से स्क्रिप्ट लिखकर "Send to Voice Studio" दबाएं, या सीधे Media → Voice & Audio में लिखें। वॉइसओवर जनरेट करके 1 क्लिक में Reel & Video स्टूडियो में भेजें।',
        },
      },
      {
        id: 'mr-3',
        badge: { en: '3. Reel & Motion', hi: '3. रील व मोशन' },
        title: { en: 'Export Vertical MP4 Reels & Motion CSS', hi: 'MP4 रील्स और Motion CSS एक्सपोर्ट करें' },
        body: {
          en: 'Combine your scenes and voiceover inside Media → Reel & Video to render downloadable MP4 reels. Use Motion CSS to design animated UI banners and save them directly to your coding workspace.',
          hi: 'Media → Reel & Video में अपनी इमेज और वॉइसओवर को मिलाकर MP4 रील रेंडर व डाउनलोड करें। Motion CSS से एनिमेटेड बैनर बनाकर सीधे प्रोजेक्ट फाइल्स में सेव करें।',
        },
      },
      {
        id: 'mr-4',
        badge: { en: '4. MP4 Studio', hi: '4. MP4 स्टूडियो' },
        title: { en: 'MP4 Studio AI Director, Custom SVG & Visual Skills', hi: 'MP4 स्टूडियो AI डायरेक्टर, कस्टम SVG व विज़ुअल स्किल्स' },
        body: {
          en: 'Use 🎬 MP4 Studio Director mode in Chat or open Media → MP4 Studio to build 60fps browser-native H.264 MP4 videos with auto-matched 6-mood BGM, Auto-SFX, and saved Brand Presets. Use the AI Custom Visual & Skill Studio to restyle any shot via Hindi/English prompts, generate animated SVG overlays, upload .svg/.png/.webp graphics, or import reusable .md/.json Visual Skill profiles saved in IndexedDB.',
          hi: 'Chat में 🎬 MP4 Studio Director मोड चुनें या Media → MP4 Studio खोलें और बिना किसी लोकल सर्वर के सीधे ब्राउज़र में 60fps MP4 वीडियो बनाएं। AI Custom Visual & Skill Studio से हिंदी/अंग्रेज़ी निर्देश देकर शॉट का रंग, ज़ूम, या एनिमेटेड SVG बदलें, अपने .svg/.png/.webp ग्राफिक्स अपलोड करें, और .md/.json विज़ुअल स्किल फाइल्स को IndexedDB व Backup Vault में सेव करें।',
        },
      },
    ],
  },
  {
    id: 'troubleshooting',
    shortLabel: { en: 'Troubleshooting', hi: 'समस्या समाधान' },
    title: { en: 'Quick Troubleshooting & Fixes', hi: 'आम समस्याओं का तुरंत समाधान' },
    subtitle: {
      en: 'Fast solutions for VNC connection issues, blank previews, API rate limits, and data backups.',
      hi: 'VNC कनेक्शन, खाली प्रीव्यू, API लिमिट और डेटा बैकअप से जुड़ी समस्याओं के आसान हल।',
    },
    keywords: ['error', 'fix', 'blank', 'blocked', 'cors', '429', 'vnc', 'disconnected', 'not working', 'backup', 'reset', 'help'],
    steps: [
      {
        id: 'tr-1',
        badge: { en: 'VNC / Local PC', hi: 'VNC / लोकल PC' },
        title: { en: 'Local Debian PC Not Connecting on Port 6080?', hi: 'Port 6080 पर Local Debian PC कनेक्ट नहीं हो रहा?' },
        body: {
          en: 'Make sure Termux is running in the background and websockify is active on port 6080. If your browser blocks http://127.0.0.1 inside an https:// page (mixed content), open the Cloud PC link via "Open External" or use a free HTTPS tunnel (like cloudflared / ngrok) pointing to localhost:6080.',
          hi: 'चेक करें कि Termux बैकग्राउंड में चल रहा है और port 6080 पर websockify चालू है। अगर HTTPS पेज में http://127.0.0.1 ब्लॉक हो रहा है (Mixed Content), तो cloudflared/ngrok का फ्री HTTPS लिंक इस्तेमाल करें या "Open External" बटन दबाएं।',
        },
        commands: [
          {
            id: 'cmd-check-vnc',
            label: { en: 'Check Active VNC Sessions & Restart Port 6080', hi: 'चल रहे VNC सेशन चेक करें और Port 6080 रीस्टार्ट करें' },
            command: 'vncserver -list && pkill websockify; websockify --web=/usr/share/novnc 6080 localhost:5901 &',
          },
        ],
      },
      {
        id: 'tr-2',
        badge: { en: 'AI & Keys', hi: 'AI और Keys' },
        title: { en: 'Seeing 429 Rate Limit or Slow Replies?', hi: '429 Rate Limit या धीमा जवाब मिल रहा है?' },
        body: {
          en: 'Open API Keys → tap "Test All" to see which keys are healthy. Unlock any sticky locked model inside Tools so Auto-Fallback can switch to a backup key or free Pollinations route automatically.',
          hi: 'API Keys में जाकर "Test All" दबाएं ताकि पता चले कौन सी key सही चल रही है। Tools में अगर कोई मॉडल लॉक है तो उसे Unlock कर दें, जिससे Auto-Fallback दूसरी वर्किंग key पर स्विच हो सके।',
        },
      },
      {
        id: 'tr-3',
        badge: { en: 'Preview & Backup', hi: 'प्रीव्यू व बैकअप' },
        title: { en: 'Blank Preview or Switching Devices?', hi: 'प्रीव्यू खाली है या दूसरा फोन बदल रहे हैं?' },
        body: {
          en: 'In Preview, tap "Reload" and check the Console drawer — if any red error appears, tap "Fix Error with AI". Before clearing browser data, export your Chats/Memory/Skills (via Chats drawer) and API Keys (via API Keys tab) as JSON backups.',
          hi: 'Preview में "Reload" दबाएं और नीचे Console खोलकर देखें — लाल एरर दिखने पर "Fix Error with AI" दबाएं। ब्राउज़र डेटा क्लियर करने से पहले Chats ड्रॉअर से बैकअप JSON और API Keys से Keys JSON डाउनलोड करके रख लें।',
        },
      },
    ],
  },
];

export const QUICK_HELP_MAP: Record<QuickHelpTopicId, QuickHelpContent> = {
  chat: {
    topic: 'chat',
    guideTab: 'getting_started',
    title: { en: 'AI Chat & Tools', hi: 'AI चैट व टूल्स' },
    summary: {
      en: 'Chat with AI, enhance prompts, attach files, or build apps directly in your workspace.',
      hi: 'AI से सवाल पूछें, प्रॉम्प्ट बेहतर बनाएं, फाइलें जोड़ें या सीधे ऐप कोड बनवाएं।',
    },
    steps: [
      {
        en: 'Use the top pill to switch between Normal Chat (ideas) and Builder (edits your code files).',
        hi: 'ऊपर के बटन से Normal Chat (बातचीत) और Builder (कोड बनाना) के बीच स्विच करें।',
      },
      {
        en: 'Tap Sparkles (✨) beside the prompt box to upgrade a short idea into a rich prompt.',
        hi: 'छोटे आइडिया को बढ़िया प्रॉम्प्ट बनाने के लिए Sparkles (✨) बटन दबाएं।',
      },
      {
        en: 'Open "Tools" in the top bar for Web Search, Model Lock, Memory, and Chat History.',
        hi: 'Web Search, Model Lock, Memory और History के लिए ऊपर "Tools" खोलें।',
      },
    ],
  },
  files: {
    topic: 'files',
    guideTab: 'coding_preview',
    title: { en: 'Code Workspace & Files', hi: 'कोड एडिटर व फाइल मैनेजर' },
    summary: {
      en: 'Browse folders, edit code, import ZIP or GitHub repos, and download your finished project.',
      hi: 'फोल्डर देखें, कोड एडिट करें, ZIP या GitHub प्रोजेक्ट इम्पोर्ट करें और अपना ऐप डाउनलोड करें।',
    },
    steps: [
      {
        en: 'Tap "New" to create nested files (like src/app.js) or tap any file in the tree to edit.',
        hi: '"New" दबाकर नई फाइल (जैसे src/app.js) बनाएं या किसी भी फाइल पर टैप कर एडिट करें।',
      },
      {
        en: 'Use "Import Project (.zip)" or the GitHub button to load an existing multi-file codebase.',
        hi: 'पुराना प्रोजेक्ट लाने के लिए "Import Project (.zip)" या GitHub बटन का इस्तेमाल करें।',
      },
      {
        en: 'Export your work anytime as a .zip bundle — all edits save automatically in your browser.',
        hi: 'आपका कोड अपने आप सेव होता है; कभी भी .zip में एक्सपोर्ट करके डाउनलोड कर सकते हैं।',
      },
    ],
  },
  preview: {
    topic: 'preview',
    guideTab: 'coding_preview',
    title: { en: 'Live Preview & Auto-Debugger', hi: 'लाइव प्रीव्यू और ऑटो-डीबगर' },
    summary: {
      en: 'Run your workspace app safely in a mobile/desktop sandbox with live console error tracking.',
      hi: 'अपने ऐप को मोबाइल या डेस्कटॉप साइज़ में लाइव चलाएं और कंसोल एरर तुरंत पकड़ें।',
    },
    steps: [
      {
        en: 'Toggle Mobile (390px) and Desktop buttons to test responsive layouts instantly.',
        hi: 'Mobile (390px) और Desktop बटन से स्क्रीन रिस्पॉन्सिवनेस चेक करें।',
      },
      {
        en: 'Tap "Reload" to re-run the sandbox cleanly and check logs in the Console panel below.',
        hi: 'ऐप को फिर से चलाने के लिए "Reload" दबाएं और नीचे Console में लॉग्स देखें।',
      },
      {
        en: 'If red errors appear, tap "Fix Error with AI" to auto-inspect and patch the bug.',
        hi: 'लाल एरर दिखने पर "Fix Error with AI" दबाएं — AI खुद कोड ठीक कर देगा।',
      },
    ],
  },
  media: {
    topic: 'media',
    guideTab: 'media_reel',
    title: { en: 'Media & Reel Studio', hi: 'मीडिया और रील स्टूडियो' },
    summary: {
      en: 'Create AI images, voiceovers, CSS animations, and vertical MP4 reels right on your phone.',
      hi: 'फोन पर ही AI इमेज, वॉइसओवर, एनीमेशन और MP4 रील्स बनाएं।',
    },
    steps: [
      {
        en: 'Generate or edit artwork in "Image", then send it straight to "Reel & Video".',
        hi: '"Image" में फोटो/थंबनेल बनाएं और सीधे "Reel & Video" में भेजें।',
      },
      {
        en: 'Create narration in "Voice & Audio" (Free TTS, Gemini, or ElevenLabs) and attach it to your reel.',
        hi: '"Voice & Audio" में वॉइसओवर बनाकर अपनी रील में जोड़ें।',
      },
      {
        en: 'Render downloadable MP4 reels in "Reel & Video" or export UI animations from "Motion CSS".',
        hi: '"Reel & Video" से MP4 डाउनलोड करें या "Motion CSS" से एनिमेशन कोड सेव करें।',
      },
    ],
  },
  pc: {
    topic: 'pc',
    guideTab: 'pc_vnc',
    title: { en: 'Instant PC & Remote VNC Bridge', hi: 'Instant PC और रिमोट VNC ब्रिज' },
    summary: {
      en: 'Use browser-native desktop apps, App Store, or connect Local Debian & Cloud PCs over noVNC.',
      hi: 'ब्राउज़र डेस्कटॉप, App Store चलाएं या अपने Termux/Debian व Cloud PC को noVNC से जोड़ें।',
    },
    steps: [
      {
        en: 'Open App Store or Desktop Chrome on the Instant Touch PC for zero-setup desktop tools.',
        hi: 'बिना किसी सेटअप के Instant Touch PC पर App Store और Desktop Chrome इस्तेमाल करें।',
      },
      {
        en: 'Tap the gear icon (⚙️) to add & launch multiple Cloud PC / Local Debian VNC windows.',
        hi: 'ऊपर सेटिंग्स (⚙️) दबाकर Local Debian या Cloud PC लिंक जोड़ें और एक साथ कई विंडो चलाएं।',
      },
      {
        en: 'Open Full Guide below for 1-tap copy commands to set up Termux, Debian, Firefox & omni.html.',
        hi: 'Termux, Debian, Firefox और omni.html सेटअप के कॉपी कमांड्स के लिए नीचे पूरी गाइड खोलें।',
      },
    ],
  },
  keyboard: {
    topic: 'keyboard',
    guideTab: 'keyboard_mouse',
    title: { en: 'Keyboard Mode Switcher', hi: 'कीबोर्ड मोड स्विचर' },
    summary: {
      en: 'Switch seamlessly between PC coding shortcuts and your phone native keyboard with 1-tap Paste.',
      hi: 'PC कोडिंग शॉर्टकट्स और फोन के असली कीबोर्ड + पेस्ट के बीच 1 टैप में बदलें।',
    },
    steps: [
      {
        en: 'Choose "⌨️ PC Keys" for sticky Ctrl, Alt, Shift, Esc, Arrows, F1–F12, and Ctrl+C/V combos.',
        hi: 'Ctrl, Alt, Esc, Arrows और F1–F12 शॉर्टकट्स के लिए "⌨️ PC Keys" चुनें।',
      },
      {
        en: 'Choose "📱 Phone Keyboard" to type fast with Gboard, voice typing, or Hindi/regional input.',
        hi: 'Gboard, हिंदी या बोलकर टाइपिंग के लिए "📱 Phone Keyboard" मोड चुनें।',
      },
      {
        en: 'Tap "Paste" in Phone Keyboard mode to send copied commands directly into the active PC window.',
        hi: 'कॉपी की हुई कमांड को सीधे PC विंडो में भेजने के लिए "Paste" बटन दबाएं।',
      },
    ],
  },
  keys: {
    topic: 'keys',
    guideTab: 'api_keys',
    title: { en: 'Local API Keys & Auto-Fallback', hi: 'लोकल API Keys और ऑटो-फॉलबैक' },
    summary: {
      en: 'Manage Gemini, Groq, OpenRouter, ElevenLabs & Cloudflare keys securely in your own browser.',
      hi: 'अपनी Gemini, Groq, OpenRouter, ElevenLabs और Cloudflare keys को सुरक्षित रूप से मैनेज करें।',
    },
    steps: [
      {
        en: 'No key is required to start — free Pollinations AI works automatically with 0 keys.',
        hi: 'शुरू करने के लिए key ज़रूरी नहीं है — 0 keys पर फ्री Pollinations AI अपने आप चलता है।',
      },
      {
        en: 'Add a Gemini or Groq key and tap "Test" to unlock fast coding, images, voice, and auto-failover.',
        hi: 'तेज़ कोडिंग और इमेज के लिए Gemini या Groq key जोड़कर "Test" दबाएं।',
      },
      {
        en: 'Keys never leave your device; use Export/Import JSON to move your setup to another phone.',
        hi: 'Keys सिर्फ आपके ब्राउज़र में रहती हैं; दूसरे फोन पर ले जाने के लिए Export JSON इस्तेमाल करें।',
      },
    ],
  },
};

export const WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    id: 'wt-1',
    targetTab: 'chat',
    title: {
      en: 'Welcome to OmniFlow Studio',
      hi: 'OmniFlow Studio में आपका स्वागत है',
    },
    body: {
      en: 'Everything you need to chat with AI, code live apps, make reels, and run a Linux/Cloud PC fits cleanly on your phone. Use the top pill to switch between Normal Chat and Builder mode anytime.',
      hi: 'AI चैट, ऐप कोडिंग, रील बनाना और Linux/Cloud PC — सब कुछ आपके फोन पर ही तैयार है। ऊपर के बटन से कभी भी Normal Chat और Builder मोड के बीच स्विच करें।',
    },
    highlight: {
      en: 'Top Bar · Normal Chat / Builder · Tools · Zen Mode',
      hi: 'टॉप बार · Normal Chat / Builder · Tools · Zen Mode',
    },
  },
  {
    id: 'wt-2',
    targetTab: 'files',
    title: {
      en: '6 Workspaces at Your Thumb',
      hi: 'आपके अंगूठे पर 6 पूरा स्टूडियो टैब्स',
    },
    body: {
      en: 'Switch effortlessly between Chat, Files (code + ZIP/GitHub import), Live Preview (with 1-tap AI error fix), Media Studio (Image, Voice, Reels), Windows/Linux PC, and API Keys from the navigation bar.',
      hi: 'नेविगेशन बार से तुरंत Chat, Files (कोड + ZIP/GitHub इम्पोर्ट), Live Preview (1-टैप AI एरर फिक्स), Media Studio (इमेज, वॉइस, रील), PC और API Keys पर जाएं।',
    },
    highlight: {
      en: 'Bottom Bar (Mobile) · Left Sidebar (Desktop)',
      hi: 'नीचे का बार (मोबाइल) · बाईं साइडबार (डेस्कटॉप)',
    },
  },
  {
    id: 'wt-3',
    targetTab: 'keys',
    title: {
      en: 'Start Free or Plug In Your API Keys',
      hi: 'फ्री शुरू करें या अपनी API Keys जोड़ें',
    },
    body: {
      en: 'OmniFlow works immediately with 0 keys using keyless free routing. Whenever you want faster speed, add your own Gemini, Groq, OpenRouter, or ElevenLabs keys in the API Keys tab — saved strictly on your device.',
      hi: 'बिना किसी key के भी OmniFlow तुरंत फ्री में चलता है। ज़्यादा स्पीड के लिए API Keys टैब में अपनी Gemini, Groq या ElevenLabs key जोड़ें — यह सिर्फ आपके डिवाइस में सेव रहती है।',
    },
    highlight: {
      en: 'API Keys Tab · Auto-Fallback · 100% Local Privacy',
      hi: 'API Keys टैब · ऑटो-फॉलबैक · 100% लोकल प्राइवेसी',
    },
  },
  {
    id: 'wt-4',
    targetTab: 'pc',
    title: {
      en: 'PC, Keyboard Switcher & Instant Help',
      hi: 'PC, कीबोर्ड स्विचर और हर जगह "?" हेल्प',
    },
    body: {
      en: 'Run Instant Touch PC, connect Termux/Debian or Cloud PCs, and switch between PC Keys and Phone Keyboard. Tap the Book icon (📖) in the top bar or any "?" icon anytime for English/Hindi guides and 1-tap copy commands.',
      hi: 'Instant Touch PC या Termux/Debian व Cloud PC चलाएं, और PC Keys व Phone Keyboard स्विच करें। कभी भी मदद या कॉपी कमांड्स के लिए ऊपर 📖 गाइड या किसी भी "?" बटन पर टैप करें।',
    },
    highlight: {
      en: '📖 Full Guide + "?" Quick Help on Every Panel',
      hi: '📖 पूरी गाइड + हर पैनल पर "?" क्विक हेल्प',
    },
  },
];
