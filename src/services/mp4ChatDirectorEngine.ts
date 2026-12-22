/**
 * Browser-Native MP4 Studio AI Director Chat Engine
 *
 * Powers:
 *  1. Beginner-friendly Hindi/Hinglish/English natural-language intent detection
 *  2. 3 quick 1-tap starter topic chips when a beginner hasn't specified a topic yet
 *  3. Direct Chat media attachment routing (Audio -> BGM/Voiceover, Image/SVG -> Shot/Backdrop/Custom Graphic, Video -> Shot Video Layer)
 *  4. Non-destructive iterative edits on the active MP4 Studio storyboard (untouched shots remain 100% intact)
 *  5. Auto-detection of 1-Click 2D Scene Templates & 2D Articulated Character Rigs from casual prompts
 */

import { CreatorBrandProfile } from '../data/creatorPresets';
import {
  ApiKeyEntry,
  ChatAttachment,
  KeyHealthStatus,
  Mp4DirectorAutoConfig,
  QuickTopicChip,
} from '../types/studio';
import {
  classifyEditIntentBucket,
  recordEditIntentSignal,
  recordStylePreferenceSignal,
} from './adaptiveStyleMemory';
import {
  applyScene2dTemplateToStoryboard,
  CharacterGesture2d,
  CharacterRig2dId,
  getScene2dTemplateById,
  SCENE_2D_TEMPLATES,
  Scene2dTemplateId,
} from './characterRig2dEngine';
import {
  processUploadedGraphicFile,
  saveCustomGraphic,
} from './customVisualSkillStore';
import { modifyShotAnimationWithAi } from './llmClient';
import {
  applyAiMasterBlueprintEdit,
  MasterBlueprintGlobalPatch,
} from './masterBlueprintAiEngine';
import {
  detectExplicitLanguageRequest,
  detectVoicePersonaFromScript,
  isFollowUpRefinementMessage,
  looksLikeBlueprintJsonPayload,
  NormalizedStoryboardDoc,
  ShotCustomAnimationSpec,
  validateAndRepairStoryboardJson,
} from './mp4DirectorService';

const LIVE_STUDIO_SNAPSHOT_KEY = 'omniflow_live_mp4_storyboard_v1';

export interface LiveMp4ProjectSnapshot {
  storyboard: NormalizedStoryboardDoc;
  topicHint: string;
  aspectRatio: '9:16' | '16:9' | '1:1' | '4:5';
  bgmMode: string;
  updatedAt: number;
}

export function saveLiveMp4ProjectSnapshot(snapshot: LiveMp4ProjectSnapshot): void {
  try {
    // Strip massive base64 image dataUrls if localStorage quota is tight, keeping shot structure intact
    const safeCopy: LiveMp4ProjectSnapshot = {
      ...snapshot,
      storyboard: {
        ...snapshot.storyboard,
        scenes: snapshot.storyboard.scenes.map((sc) => ({
          ...sc,
          imageUrl:
            sc.imageUrl && sc.imageUrl.length > 350_000 ? undefined : sc.imageUrl,
        })),
      },
    };
    window.localStorage.setItem(LIVE_STUDIO_SNAPSHOT_KEY, JSON.stringify(safeCopy));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadLiveMp4ProjectSnapshot(): LiveMp4ProjectSnapshot | null {
  try {
    const raw = window.localStorage.getItem(LIVE_STUDIO_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveMp4ProjectSnapshot;
    if (!parsed?.storyboard?.scenes?.length) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const BEGINNER_QUICK_TOPIC_CHIPS: QuickTopicChip[] = [
  {
    label: '📖 2D Moral Story (मेहनत की कहानी)',
    prompt: 'एक प्रेरणादायक 2D कहानी वाली वीडियो बनाओ: छोटी शुरुआत और लगातार मेहनत से बड़ी सफलता कैसे मिलती है',
    badge: '2D Story',
  },
  {
    label: '🪔 शनि दोष और सरल उपाय (Vedic)',
    prompt: 'शनि दोष के 3 बड़े संकेत और शनिवार का सरल पीपल दीपक उपाय पर 45 सेकंड की वैदिक शॉर्ट वीडियो बनाओ',
    badge: 'Vedic',
  },
  {
    label: '📊 3 Business & Money Rules (Explainer)',
    prompt: 'Create a 2D explainer infographic short on 3 simple money habits that grow business savings every month',
    badge: 'Explainer',
  },
];

export type DirectorChatIntentKind =
  | 'conversational_or_script_only'
  | 'missing_topic'
  | 'render_mp4_now'
  | 'edit_or_media_existing'
  | 'new_video_topic';

export interface DirectorChatIntentResult {
  kind: DirectorChatIntentKind;
  wantsDirectMp4Render: boolean;
  isScriptOnlyRequest?: boolean;
  requestedTemplateId?: Scene2dTemplateId;
  targetShotIndices: number[] | 'all' | 'middle' | 'first' | 'last' | 'global_bg' | 'custom_graphic';
}

/**
 * Detects whether the user explicitly asked to create/make/generate/render/apply a video or MP4
 * (including follow-up handoff commands after a script like "mp4 do", "ok mp4 apply karo",
 * "apply karo mp4 me", "mp4 me apply karo", "ise studio me bhejo", "video banao", "reel banao",
 * "render mp4", "make video").
 */
export function detectsExplicitVideoCreationRequest(text: string): boolean {
  const lower = text.toLowerCase();
  return /(video\s*(banao|bana\s*do|banado|banani|banwana|banake|bana\s*kar|create|make|generate|render|export|do|de\s*do|dedo|chahiye)|reel\s*(banao|bana\s*do|banado|banani|create|make|generate|render|export|do|de\s*do|dedo|chahiye)|short[s]?\s*(banao|bana\s*do|banado|banani|create|make|generate|render|export|do|de\s*do)|generate\s*(a\s*|an\s*|the\s*|this\s*)?(mp4|video|reel|short)|render\s*(a\s*|an\s*|the\s*|this\s*)?(mp4|video|reel|short)|export\s*(a\s*|an\s*|the\s*|this\s*)?(mp4|video|reel|short)|create\s*(a\s*|an\s*|the\s*|this\s*)?(mp4|video|reel|short)|make\s*(a\s*|an\s*|the\s*|this\s*)?(mp4|video|reel|short)|convert\s*(this\s*|it\s*|script\s*)?(to|into)\s*(mp4|video|reel|short)|mp4\s*(do|de\s*do|dedo|banao|bana\s*do|banado|banake|bana\s*kar|render|export|generate|create|make|chahiye|ready|convert|apply(\s*(karo|kar\s*do|kardo|kr\s*do|krdo|kro))?|bhejo|bhej\s*do|dalo|daal\s*do|daalo|open|kholo|studio\s*(me|mein|m)?\s*(bhejo|bhej\s*do|apply|dalo|daal\s*do|open|kholo))|mp4\s*(studio\s*)?(me|mein|m|par|pe)\s*(apply|bhejo|bhej\s*do|dalo|daal\s*do|daalo|set|load|convert|open|kholo|le\s*jao|shift|transfer)|apply\s*(karo|kar\s*do|kardo|kr\s*do|krdo|kro|this|it|script)?\s*(to|in|into|on)?\s*(mp4(\s*studio)?|video\s*studio|studio)|apply\s*(karo|kar\s*do|kardo|kr\s*do|krdo|kro)\s+mp4(\s*(me|mein|m|studio|par|pe))?|\bapply\s*(this\s*)?script\b|(?:isko|ise|isey|is\s*script\s*ko)\s*apply\s*(karo|kar\s*do|kardo|kr\s*do|krdo|kro)(?:\s*(mp4\s*(me|mein|m|studio)?|in\s*mp4|to\s*mp4))?|(?:ise|isey|isko|is\s*script\s*ko|script\s*ko)?\s*(mp4\s*)?studio\s*(me|mein|m)\s*(bhejo|bhej\s*do|apply|dalo|daal\s*do|daalo|open|kholo|load|set|le\s*jao)|send\s*(this\s*|it\s*|script\s*)?(to|in)\s*(mp4(\s*studio)?|studio)|open\s*(this\s*|it\s*)?(in\s*)?mp4\s*studio|(?:iska|iski|iske|is\s*script\s*(?:ka|ki|par|pe|se))\s*(mp4|video|reel|short)|script\s*ko\s*(mp4|video|reel|studio)\s*(me|mein|m|banao|bana\s*do|convert|bhejo|apply)|वीडियो\s*(बनाओ|बना\s*दो|बनानी|बनाकर|रेंडर|एक्सपोर्ट|दो|दे\s*दो)|रील\s*(बनाओ|बना\s*दो|बनानी|रेंडर|दो|दे\s*दो)|शॉर्ट\s*(बनाओ|बना\s*दो|बनानी)|एमपी4\s*(दो|दे\s*दो|बनाओ|बना\s*दो|रेंडर|अप्लाई|में\s*(अप्लाई|भेजो|डालो))|स्टूडियो\s*में\s*(भेजो|अप्लाई|डालो|खोलो)|par\s+(ek\s+)?(video|reel|short|mp4)\s*(banao|bana\s*do|banani|chahiye|do|de\s*do)?|पर\s+(एक\s+)?(वीडियो|रील|शॉर्ट|एमपी4))/.test(
    lower,
  );
}

/**
 * Detects whether the user asked ONLY for a script (without creating/rendering/applying to MP4/video).
 */
export function detectsScriptOnlyRequest(text: string): boolean {
  const lower = text.toLowerCase();
  const asksScript =
    /((\bnew|\bnaya|\bnai|\bnayi|\bek\s*aur|\bdusri|\bdoosri|\bfresh|\banother)?\s*script\s*(do|de\s*do|batao|bata\s*do|likho|likh\s*do|chahiye|write|generate|banake\s*do|banao|please|plz)?\b|sirf\s*script|only\s*script|write\s*(a\s*)?(new\s*)?script|give\s*(me\s*)?(a\s*)?(new\s*)?script|dialogue\s*(do|likho|batao)|narration\s*(do|likho|batao)|स्क्रिप्ट\s*(दो|बताओ|लिखो|लिख\s*दो|दे\s*दो|चाहिए|बनाओ)?|नई\s*स्क्रिप्ट|केवल\s*स्क्रिप्ट|सिर्फ\s*स्क्रिप्ट)/.test(
      lower,
    );
  return asksScript && !detectsExplicitVideoCreationRequest(text) && !detectsDirectMp4RenderRequest(text);
}

/**
 * Detects conversational Q&A, review, advice, or explanation requests that should stay pure text in Chat.
 */
export function detectsConversationalQaRequest(text: string): boolean {
  const lower = text.toLowerCase();
  const hasQuestionOrReviewIntent =
    /(\?\s*$|\b(isko\s*dekho|ye\s*dekho|ise\s*dekho|isey\s*dekho|batao|bataiye|btaiye|btao|kya|kaise|kyu|kyun|review|dekho|dekhna|check\s*karo|samjhao|explain|suggest|sujhav|advice|tips|ideas?|report|compare|difference|fayda|kaisa\s*hai|theek\s*hai|audit|analyze|feedback|opinion|brainstorm|plan\s*karn[ai]|discuss|angles?|fact[- ]?check|pros\s*(?:and|&|\/)\s*cons|evaluat(?:e|ion)|madad\s*karo|lock\s*karenge)\b|इसको\s*देखो|यह\s*देखो|बताओ|बताइए|क्या|कैसे|क्यों|रिव्यू|देखो|समझाओ|सुझाव|आइडिया|फायदा|कैसा\s*है|ठीक\s*है|प्लान\s*करन|सुझाओ|मदद\s*करो)/.test(
      lower,
    );
  return hasQuestionOrReviewIntent && !detectsExplicitVideoCreationRequest(text) && !detectsDirectMp4RenderRequest(text);
}

/**
 * Detects whether the user explicitly asked to produce/apply/render an MP4 card right in Chat.
 */
export function detectsDirectMp4RenderRequest(text: string): boolean {
  const lower = text.toLowerCase();
  return /(mp4\s*(do|de\s*do|dedo|bana|banake|bana\s*kar|render|export|generate|create|make|chahiye|ready|download|apply(\s*(karo|kar\s*do|kardo|kr\s*do|krdo|kro))?|bhejo|bhej\s*do|dalo|daal\s*do|open|kholo)|mp4\s*(studio\s*)?(me|mein|m|par|pe)\s*(apply|bhejo|bhej\s*do|dalo|daal\s*do|daalo|open|kholo|load|set)|apply\s*(karo|kar\s*do|kardo|kr\s*do|krdo|kro)?\s*(to|in|into|on)?\s*mp4(\s*(me|mein|m|studio))?|\bapply\s*(this\s*)?script\b|(?:isko|ise|isey|is\s*script\s*ko)\s*apply\s*(karo|kar\s*do|kardo|kr\s*do|krdo|kro)(?:\s*(mp4\s*(me|mein|m|studio)?|in\s*mp4|to\s*mp4))?|(?:ise|isey|isko|is\s*script\s*ko)?\s*(mp4\s*)?studio\s*(me|mein|m)\s*(bhejo|bhej\s*do|apply|dalo|daal\s*do|daalo|open|kholo|load|set)|send\s*(this\s*|it\s*|script\s*)?(to|in)\s*(mp4(\s*studio)?|studio)|render\s*(a\s*|the\s*|this\s*)?(mp4|video|reel|short)\s*(now|here|kar|karo|kr\s*do)?|video\s*(bana\s*kar\s*de\s*do|render\s*kar|export\s*kar|download\s*karne\s*layak|banao|bana\s*do)|reel\s*(banao|bana\s*do|render\s*kar)|direct\s*mp4|ab\s*mp4\s*(do|bana|apply)|final\s*mp4|एमपी4\s*(दो|दे\s*दो|बनाओ|रेंडर|अप्लाई|में\s*(अप्लाई|भेजो|डालो))|स्टूडियो\s*में\s*(भेजो|अप्लाई|डालो|खोलो))/.test(
    lower,
  );
}

/**
 * Detects concise MP4/Apply handoff commands ("mp4 do", "ok mp4 apply karo", "apply karo mp4 me",
 * "mp4 me apply karo", "video banao", "reel banao", "render mp4", "ise studio me bhejo")
 * meant to immediately package the latest Chat script into the interactive MP4 Studio Configuration Ready card.
 */
export function detectsMp4ApplyOrSendCommand(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  if (!detectsExplicitVideoCreationRequest(clean) && !detectsDirectMp4RenderRequest(clean)) {
    return false;
  }
  const lower = clean.toLowerCase();
  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  const introducesBrandNewTopic =
    wordCount > 10 ||
    /\b(par\s+(?:ek\s+)?(?:naya|new)?\s*(?:video|reel|short|mp4)|about\s+\w+|topic\s*:|new\s+topic|naya\s+topic|naya\s+video|new\s+video)\b/i.test(
      lower,
    ) ||
    /(पर\s+(?:एक\s+)?(?:वीडियो|रील|शॉर्ट|एमपी4)|नया\s+वीडियो|नयी\s+वीडियो)/.test(clean);
  return !introducesBrandNewTopic;
}

/**
 * Extracts the latest active script text from Chat history so follow-up MP4 commands
 * ("mp4 do", "ok mp4 apply karo", "apply karo mp4 me", "mp4 me apply karo", "ise studio me bhejo",
 * "video banao", "reel banao", "render mp4", etc.) convert THAT exact script into the
 * MP4 Studio Configuration Ready card.
 */
export function extractLatestChatScriptFromHistory(
  messages: Array<{
    role: string;
    content: string;
    isError?: boolean;
    mp4DirectorConfig?: Mp4DirectorAutoConfig;
  }>,
): {
  scriptText: string;
  isNewerThanLastMp4Card: boolean;
} | null {
  if (!messages || messages.length === 0) return null;

  let seenMp4Card = false;
  let fallbackScript: string | null = null;

  const isSystemOrMetaMessage = (text: string): boolean => {
    const t = text.trim();
    if (t.length < 55) return true;
    if (/^✅\s*\*\*Active Skill Rulebook Loaded:/i.test(t)) return true;
    if (/^नमस्ते!\s*🎬\s*MP4 Studio Director तैयार है/i.test(t)) return true;
    // Skip any stale refusal / desktop CLI instruction reply so we always grab the REAL script
    if (
      /(?:cannot|can't|unable\s+to|not\s+able\s+to)\s+(?:directly\s+)?(?:generate|create|render|export|produce)\s+(?:an?\s+)?mp4/i.test(
        t,
      ) ||
      /(?:i\s+don't\s+have\s+the\s+ability\s+to\s+(?:create|generate|render)\s+(?:video|mp4)|run\s+(?:this|the)\s+(?:command|script)\s+in\s+(?:your\s+)?terminal|```(?:bash|sh|shell|python|py|node)\b)/i.test(
        t,
      )
    ) {
      return true;
    }
    return false;
  };

  const hasDialogueOrStructuredScript = (text: string): boolean => {
    return (
      /\[\s*(?:female|male|swara|madhur)\s*\]/i.test(text) ||
      /"(?:scenes|shots)"\s*:\s*\[/i.test(text) ||
      (/"(?:audio|narration|voiceover)"\s*:/i.test(text) && /"(?:visual|screen_text|caption)"\s*:/i.test(text)) ||
      /(?:^|\n)\s*(?:\*\*|__)?(?:female|male|swara|madhur|visual|sfx|voiceover|narrator|hook|scene\s*\d|shot\s*\d|\d{1,2}:\d{2})(?:\*\*|__)?\s*[:\-–—]/im.test(
        text,
      )
    );
  };

  const looksLikeScriptContent = (text: string, role: string): boolean => {
    if (isSystemOrMetaMessage(text)) return false;
    // Any message (User OR AI) containing [female]/[male] tags or structured script markers is ALWAYS a valid script!
    if (hasDialogueOrStructuredScript(text) && text.length >= 60) {
      return true;
    }
    // Assistant replies containing a script, narration, hook, or structured scenes
    if (role === 'assistant') {
      return (
        text.length >= 90 ||
        /(hook|cta|shot|scene|voiceover|narration|script|स्क्रिप्ट|हुक|सीन|शॉट|वॉइसओवर|0:|\[|।)/i.test(
          text,
        )
      );
    }
    // User pasted their own script in chat (skip short MP4 action commands only — never skip long pasted scripts!)
    return (
      text.length >= 70 &&
      !detectsMp4ApplyOrSendCommand(text) &&
      (text.length >= 160 || !detectsExplicitVideoCreationRequest(text.slice(0, 60)))
    );
  };

  // Pass 1: Look for the most recent structured or [female]/[male] dialogue script (User OR AI)
  // before falling back to generic long replies — so user-pasted scripts are NEVER ignored!
  let firstGenericMatch: { scriptText: string; isNewerThanLastMp4Card: boolean } | null = null;

  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!msg || typeof msg.content !== 'string' || msg.isError) continue;

    if (msg.mp4DirectorConfig) {
      seenMp4Card = true;
      continue;
    }

    const trimmed = msg.content.trim();
    if (!looksLikeScriptContent(trimmed, msg.role)) continue;

    const maxSliceLen = looksLikeBlueprintJsonPayload(trimmed) ? 250_000 : 24_000;

    if (hasDialogueOrStructuredScript(trimmed)) {
      return {
        scriptText: trimmed.slice(0, maxSliceLen),
        isNewerThanLastMp4Card: !seenMp4Card,
      };
    }

    if (!firstGenericMatch) {
      firstGenericMatch = {
        scriptText: trimmed.slice(0, maxSliceLen),
        isNewerThanLastMp4Card: !seenMp4Card,
      };
    }

    if (!seenMp4Card) {
      // Keep scanning slightly back (up to 4 messages) in case user just pasted a [female]/[male] script right before a short assistant comment
      continue;
    }
    if (!fallbackScript) {
      fallbackScript = trimmed.slice(0, maxSliceLen);
    }
  }

  if (firstGenericMatch) {
    return firstGenericMatch;
  }

  if (fallbackScript) {
    return {
      scriptText: fallbackScript,
      isNewerThanLastMp4Card: false,
    };
  }
  return null;
}

/**
 * Detects if casual Hindi/English prompt requests one of the 5 One-Click 2D Scene Templates.
 */
export function detectRequested2dTemplate(text: string): Scene2dTemplateId | undefined {
  const lower = text.toLowerCase();
  if (/(anime|एनीमे|dramatic\s*2d|ड्रामैटिक|speed\s*line|action\s*2d|manga|शोनेन|shonen)/.test(lower)) {
    return 'anime_dramatic_2d';
  }
  if (/(कहानी|स्टोरी|moral\s*story|kids\s*story|storytelling|2d\s*kahani|kahani\s*wali|2d\s*story)/.test(lower)) {
    return 'character_storytelling';
  }
  if (/(explainer|infographic|शिक्षा|समझाओ|tutorial|science|study|lesson|एक्सप्लेनर)/.test(lower)) {
    return 'explainer_infographic';
  }
  if (/(documentary|डॉक्यूमेंट्री|business|finance|startup|बिज़नेस|पैसा|economy|history|इतिहास)/.test(lower)) {
    return 'editorial_documentary';
  }
  if (/(वैदिक|ज्योतिष|कुंडली|शनि|मंगल|पूजा|मंत्र|भक्ति|उपाय|vedic|jyotish|devotional|spiritual)/.test(lower)) {
    return 'devotional_vedic';
  }
  if (/(मोटिवेशन|motivation|quote|सफलता|मेहनत|संघर्ष|journey|inspire|mindset)/.test(lower)) {
    return 'motivational_journey';
  }
  return undefined;
}

/**
 * Parses casual Hindi/Hinglish/English shot references like "shot 2", "beech me", "pehla", "all shots".
 */
export function parseTargetShotFromText(
  text: string,
  totalShots: number,
): DirectorChatIntentResult['targetShotIndices'] {
  const lower = text.toLowerCase();

  if (/(custom\s*graphic|sticker|स्टिकर|save\s*graphic|overlay\s*save|ग्राफिक\s*सेव)/.test(lower)) {
    return 'custom_graphic';
  }
  if (/(all\s*shots?|sabhi\s*shots?|sab\s*shots?|सभी\s*शॉट|पूरे\s*वीडियो|pure\s*video|har\s*shot)/.test(lower)) {
    return 'all';
  }
  if (/(global\s*back|background\s*me|बैकग्राउंड\s*में|peeche\s*laga|पीछे\s*लगा)/.test(lower) && !/shot\s*\d|शॉट\s*\d/.test(lower)) {
    return 'global_bg';
  }

  // Explicit numeric shot mentions ("shot 2", "scene 3", "शॉट 3", "2nd shot")
  const indices: number[] = [];
  const numRegex = /(?:shot|scene|शॉट|सीन)\s*#?\s*(\d+)/gi;
  let m: RegExpExecArray | null;
  while ((m = numRegex.exec(lower)) !== null) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n >= 1 && n <= Math.max(1, totalShots)) {
      indices.push(n - 1);
    }
  }
  if (indices.length > 0) return Array.from(new Set(indices));

  if (/(beech\s*me|bich\s*me|बीच\s*में|middle|center\s*shot)/.test(lower)) {
    return 'middle';
  }
  if (/(pehla|pehle|first|शुरुआत|पहला|पहले|start\s*me|intro)/.test(lower)) {
    return 'first';
  }
  if (/(aakhri|akhri|last|आखिरी|अंत|end\s*me|outro)/.test(lower)) {
    return 'last';
  }
  return [0];
}

export function resolveConcreteShotIndices(
  target: DirectorChatIntentResult['targetShotIndices'],
  totalShots: number,
): number[] {
  const safeTotal = Math.max(1, totalShots);
  if (Array.isArray(target)) {
    return target.filter((i) => i >= 0 && i < safeTotal);
  }
  if (target === 'all') {
    return Array.from({ length: safeTotal }, (_, i) => i);
  }
  if (target === 'middle') {
    return [Math.floor(safeTotal / 2)];
  }
  if (target === 'last') {
    return [safeTotal - 1];
  }
  return [0];
}

/**
 * Classifies a beginner's casual Chat message in MP4 Studio Director mode.
 * Strict Chat Safety:
 *  - General Q&A (batao, kya, kaise, review, dekho) and Script-Only requests (script batao, script likho)
 *    route to `conversational_or_script_only` so they reply with clean formatted text/script in Chat
 *    WITHOUT triggering the MP4 Studio config card or starting TTS/rendering.
 *  - Explicit video/reel/MP4 action phrases ("mp4 do", "apply karo mp4 me", "mp4 me apply karo",
 *    "video banao", "reel banao", "render mp4", "studio me bhejo", "make video") ALWAYS trigger
 *    the structured MP4 Studio Configuration Ready card (converting the latest chat script if present).
 */
export function classifyDirectorChatIntent(params: {
  text: string;
  attachments?: ChatAttachment[];
  hasExistingStoryboard: boolean;
  existingShotCount: number;
  hasLatestChatScript?: boolean;
  hasNewerChatScriptThanLastCard?: boolean;
}): DirectorChatIntentResult {
  const clean = params.text.trim();
  const lower = clean.toLowerCase();
  // Never count .zip-extracted items as video shot media
  const hasMedia = Boolean(
    params.attachments?.some(
      (a) =>
        !a.fromZipName && (a.kind === 'image' || a.kind === 'audio' || a.kind === 'video'),
    ),
  );
  const hasAnyAttachment = Boolean(params.attachments && params.attachments.length > 0);
  const wantsExplicitVideo = detectsExplicitVideoCreationRequest(clean);
  const wantsDirectMp4Render = detectsDirectMp4RenderRequest(clean);
  const isScriptOnly = detectsScriptOnlyRequest(clean);
  const isConversationalQa = detectsConversationalQaRequest(clean);
  const requestedTemplateId = detectRequested2dTemplate(clean);
  const targetShotIndices = parseTargetShotFromText(clean, Math.max(1, params.existingShotCount));
  const hasChatScriptContext = Boolean(params.hasLatestChatScript);
  const hasFreshScriptToConvert = Boolean(params.hasNewerChatScriptThanLastCard);

  // 0. Script-Only Mode ("New script do", "script do", "script batao", "script likho")
  // or Review/Conversational Q&A ("isko dekho", "batao", "review")
  // ALWAYS stays pure text in Chat unless the user explicitly requested video/reel/MP4 creation/rendering!
  if (!wantsExplicitVideo && !wantsDirectMp4Render) {
    if (isScriptOnly) {
      return {
        kind: 'conversational_or_script_only',
        wantsDirectMp4Render: false,
        isScriptOnlyRequest: true,
        targetShotIndices,
      };
    }

    const looksLikeShotEditOnly =
      params.hasExistingStoryboard &&
      /(shot\s*\d|scene\s*\d|शॉट\s*\d|change\s*shot|edit\s*shot|color\s*badal|bgm\s*badal|sfx\s*add|laga\s*do|लगा\s*दो|badal\s*do|बदल\s*दो)/.test(
        lower,
      );

    if (isConversationalQa && !looksLikeShotEditOnly) {
      return {
        kind: 'conversational_or_script_only',
        wantsDirectMp4Render: false,
        isScriptOnlyRequest: false,
        targetShotIndices,
      };
    }
  }

  // 0b. If there is a script in Chat (e.g., user just got or pasted a script and now says
  // "mp4 do", "ok mp4 apply karo", "apply karo mp4 me", "mp4 me apply karo", "ise studio me bhejo",
  // "video banao", "reel banao", "render mp4"), ALWAYS route to build the MP4 Studio Config Card!
  if (
    (hasFreshScriptToConvert || (hasChatScriptContext && detectsMp4ApplyOrSendCommand(clean))) &&
    (wantsExplicitVideo || wantsDirectMp4Render)
  ) {
    return {
      kind: 'new_video_topic',
      wantsDirectMp4Render: false,
      requestedTemplateId,
      targetShotIndices,
    };
  }

  // 1. Missing topic check (e.g., user only typed "hi", "hello", "video bana do", "help" with no attachments,
  // no existing project, and no script in Chat yet)
  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  const isLanguageOrTopicFollowUp =
    !hasAnyAttachment &&
    (detectExplicitLanguageRequest(clean) !== null || isFollowUpRefinementMessage(clean));
  const isVagueGreetingOrEmpty =
    !hasAnyAttachment &&
    !isLanguageOrTopicFollowUp &&
    (!clean ||
      /^(hi|hello|hey|namaste|नमस्ते|help|मदद|video\s*bana\s*do|ek\s*video\s*banao|वीडियो\s*बना\s*दो|mp4\s*banao|start|शुरू\s*करो)[\s!.?]*$/i.test(
        clean,
      ));

  if (isVagueGreetingOrEmpty && !params.hasExistingStoryboard && !hasChatScriptContext) {
    return {
      kind: 'missing_topic',
      wantsDirectMp4Render: false,
      targetShotIndices,
    };
  }

  // 1b. Explicit language/script regeneration follow-up (only if it mentions video/reel OR follows an active video draft with language switch)
  if (
    isLanguageOrTopicFollowUp &&
    (wantsExplicitVideo || params.hasExistingStoryboard) &&
    !/(shot\s*\d|scene\s*\d|शॉट\s*\d|color|रंग|bgm|sfx|bell|घंटी|zoom|ज़ूम)/.test(lower)
  ) {
    return {
      kind: 'new_video_topic',
      wantsDirectMp4Render: false,
      requestedTemplateId,
      targetShotIndices,
    };
  }

  // 2. Direct MP4 card command on existing project (when there is NO newer chat script waiting to be converted)
  const isPureRenderCommand =
    (wantsDirectMp4Render || wantsExplicitVideo) &&
    params.hasExistingStoryboard &&
    !hasFreshScriptToConvert &&
    !hasMedia &&
    wordCount <= 8 &&
    !/(par\s+video|about|topic|पर\s+वीडियो|कहानी\s+बनाओ|new\s*video|naya\s*video)/.test(lower);

  if (isPureRenderCommand) {
    return {
      kind: 'render_mp4_now',
      wantsDirectMp4Render: false,
      requestedTemplateId,
      targetShotIndices,
    };
  }

  // 3. Editing existing MP4 Studio project OR attaching media to existing project
  const looksLikeEditCommand =
    params.hasExistingStoryboard &&
    (hasMedia ||
      /(?:shot\s*#?\d|scene\s*#?\d|शॉट\s*#?\d|only\s*shot|change\s*shot|edit\s*shot|patch\s*shot|fix\s*(?:the\s*)?(?:middle|first|last|shot|scene|\d)|\b\d{1,2}:\d{2}\b|\b\d+\s*(?:s|sec|secs|second|seconds|सेकंड)\s*(?:to|-|–|से)\s*\d+|middle\s*\d+\s*(?:sec|second)|first\s*\d+\s*(?:sec|second)|last\s*\d+\s*(?:sec|second)|stickman|cartoon|illustrated|pose|expression|action|walking|pointing|thinking|waving|meditating|celebrating|temple\s*background|study\s*room|cosmos|classroom|finance\s*desk|nature\s*park|city\s*night|minimal\s*studio|prop|scroll|book|chart|kundali|diya|lotus|coin\s*stack|lightbulb|rocket|checklist|comparison|diagram|camera\s*move|zoom[\s_-]*in|zoom[\s_-]*out|pan[\s_-]*left|pan[\s_-]*right|beat[\s_-]*pulse|pacing|duration|caption\s*style|aspect\s*ratio|color|रंग|केसरिया|saffron|emerald|crimson|dark|गहरा|maroon|मरून|zoom|ज़ूम|slow|धीमा|fast|तेज़|bell|घंटी|sfx|bgm|music|संगीत|character|किरदार|rig|educator|founder|seeker|student|sage|beech\s*me|बीच\s*में|photo|फोटो|laga\s*do|लगा\s*दो|badal\s*do|बदल\s*दो|template|टेम्पलेट|thoda\s*dark|थोड़ा\s*डार्क|anime|एनीमे|dramatic|ड्रामैटिक)/i.test(
        lower,
      )) &&
    !/(new\s*video|naya\s*video|नया\s*वीडियो|नयी\s*वीडियो|topic\s*:|create\s*a\s*new)/i.test(lower);

  if (looksLikeEditCommand) {
    return {
      kind: 'edit_or_media_existing',
      wantsDirectMp4Render: false,
      requestedTemplateId,
      targetShotIndices,
    };
  }

  // 4. Explicit video/MP4 creation or script-handoff request -> trigger MP4 Studio configuration card
  if (wantsExplicitVideo || wantsDirectMp4Render || hasMedia) {
    return {
      kind: 'new_video_topic',
      wantsDirectMp4Render: false,
      requestedTemplateId,
      targetShotIndices,
    };
  }

  // 5. Default safe fallback: general text/Q&A stays conversational in Chat (never triggers MP4 card unexpectedly)
  return {
    kind: 'conversational_or_script_only',
    wantsDirectMp4Render: false,
    isScriptOnlyRequest: isScriptOnly,
    targetShotIndices,
  };
}

export interface RoutedChatMediaResult {
  storyboard: NormalizedStoryboardDoc;
  routedBgmFile?: File;
  routedVoiceoverFile?: File;
  routedGlobalBackdropUrl?: string;
  badges: string[];
  notes: string[];
}

/**
 * Routes attached Audio (.mp3/.wav/.m4a), Images (.png/.jpg/.webp/.svg), and Video Clips (.mp4/.webm)
 * directly into the storyboard or MP4 Studio audio/background slots.
 */
export async function routeChatMediaAttachmentsToStoryboard(params: {
  storyboard: NormalizedStoryboardDoc;
  attachments: ChatAttachment[];
  instruction: string;
}): Promise<RoutedChatMediaResult> {
  const { instruction, attachments } = params;
  const lower = instruction.toLowerCase();
  const nextScenes = params.storyboard.scenes.map((s) => ({
    ...s,
    customAnim: s.customAnim ? { ...s.customAnim } : undefined,
  }));
  const badges: string[] = [];
  const notes: string[] = [];
  let routedBgmFile: File | undefined;
  let routedVoiceoverFile: File | undefined;
  let routedGlobalBackdropUrl: string | undefined;

  const target = parseTargetShotFromText(instruction, nextScenes.length);
  const shotIndices = resolveConcreteShotIndices(target, nextScenes.length);

  for (const att of attachments) {
    // 1. Audio Attachment -> Custom BGM (default) OR Custom Voiceover (if requested)
    if (att.kind === 'audio' && att.rawFile) {
      const wantsVoiceover =
        /(voice|voiceover|vo\b|awaaz|awaz|आवाज़|आवाज|narration|bolna|मेरी\s*आवाज़|dubbing)/.test(
          lower,
        );
      if (wantsVoiceover) {
        routedVoiceoverFile = att.rawFile;
        badges.push(`🎙️ Voiceover: ${att.name}`);
        notes.push(`"${att.name}" ko Custom Voiceover track ke roop me MP4 Studio me route kiya gaya hai.`);
      } else {
        routedBgmFile = att.rawFile;
        badges.push(`🎵 Custom BGM (Auto-Duck): ${att.name}`);
        notes.push(`"${att.name}" ko MP4 Studio Section 3 Custom BGM (auto-ducking ON) me set kiya gaya hai.`);
      }
      continue;
    }

    // 2. Image / SVG Attachment -> Target shot(s), Global Backdrop, or IndexedDB Custom Graphic
    // NEVER paste internal ZIP/skill reference sheets (style-sheet.png, diagrams, docs) into video shots!
    if (att.kind === 'image') {
      const isFromSkillOrZip =
        Boolean(att.fromZipName) ||
        /(?:style[-_ ]?sheet|reference|diagram|wireframe|mockup|readme|skill|guide)/i.test(att.name || '');
      if (isFromSkillOrZip) {
        continue;
      }
      const imgUrl =
        att.previewUrl ||
        (att.base64Data ? `data:${att.mimeType};base64,${att.base64Data}` : undefined);
      if (!imgUrl) continue;

      if (target === 'custom_graphic' && att.rawFile) {
        try {
          const processed = await processUploadedGraphicFile(att.rawFile);
          const graphicId = `gfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          await saveCustomGraphic({
            id: graphicId,
            name: att.name.replace(/\.[^.]+$/, ''),
            mimeType: processed.mimeType,
            dataUrl: processed.dataUrl,
            motionPreset: 'float',
            triggerKeywords: [],
            scale: 1,
            opacity: 1,
            createdAt: new Date().toISOString(),
          });
          const idx = shotIndices[0] ?? 0;
          if (nextScenes[idx]) {
            nextScenes[idx].customAnim = {
              ...(nextScenes[idx].customAnim || {}),
              customGraphicId: graphicId,
            };
          }
          badges.push(`✨ Saved Custom Graphic: ${att.name}`);
          notes.push(`"${att.name}" ko IndexedDB Custom Graphics me save karke Shot ${idx + 1} par laga diya gaya hai.`);
        } catch {
          const idx = shotIndices[0] ?? 0;
          if (nextScenes[idx]) nextScenes[idx].imageUrl = imgUrl;
          badges.push(`🖼️ Shot ${idx + 1} Photo: ${att.name}`);
        }
      } else if (target === 'global_bg') {
        routedGlobalBackdropUrl = imgUrl;
        badges.push(`🌄 Global Backdrop: ${att.name}`);
        notes.push(`"${att.name}" ko poore video ke Global Backdrop me set kar diya gaya hai.`);
      } else {
        for (const idx of shotIndices) {
          if (nextScenes[idx]) {
            nextScenes[idx].imageUrl = imgUrl;
            nextScenes[idx].videoUrl = undefined;
          }
        }
        const label =
          target === 'all'
            ? 'All Shots'
            : shotIndices.map((i) => `Shot ${i + 1}`).join(', ');
        badges.push(`🖼️ ${label} Photo (2.5D Ken Burns)`);
        notes.push(`"${att.name}" ko ${label} me 2.5D Ken Burns motion ke saath laga diya gaya hai.`);
      }
      continue;
    }

    // 3. Video Clip Attachment (.mp4 / .webm) -> Shot Video Background Layer
    if (att.kind === 'video') {
      const vidUrl =
        att.objectUrl ||
        (att.rawFile ? URL.createObjectURL(att.rawFile) : undefined) ||
        (att.base64Data ? `data:${att.mimeType};base64,${att.base64Data}` : undefined);
      if (!vidUrl) continue;

      for (const idx of shotIndices) {
        if (nextScenes[idx]) {
          nextScenes[idx].videoUrl = vidUrl;
        }
      }
      const label =
        target === 'all'
          ? 'All Shots'
          : shotIndices.map((i) => `Shot ${i + 1}`).join(', ');
      badges.push(`🎥 ${label} Video Clip: ${att.name}`);
      notes.push(`Video clip "${att.name}" ko ${label} ke background layer me HarfBuzz captions ke neeche attach kar diya gaya hai.`);
    }
  }

  const dedupedBadges = Array.from(new Set(badges.map((b) => b.trim()).filter(Boolean)));
  const dedupedNotes = Array.from(new Set(notes.map((n) => n.trim()).filter(Boolean)));

  if (dedupedBadges.length > 0) {
    recordEditIntentSignal('media_route');
  }

  return {
    storyboard: {
      ...params.storyboard,
      scenes: nextScenes,
    },
    routedBgmFile,
    routedVoiceoverFile,
    routedGlobalBackdropUrl,
    badges: dedupedBadges,
    notes: dedupedNotes,
  };
}

/**
 * Applies a natural-language iterative edit from Chat onto the existing storyboard
 * WITHOUT resetting untouched shots.
 */
export async function applyIterativeChatEditToStoryboard(params: {
  storyboard: NormalizedStoryboardDoc;
  instruction: string;
  brand: CreatorBrandProfile;
  keys: ApiKeyEntry[];
  preferredKeyId?: string | null;
  signal?: AbortSignal;
  onKeyHealthUpdate: (
    keyId: string,
    status: KeyHealthStatus,
    latencyMs?: number,
    detail?: string,
  ) => void;
}): Promise<{
  storyboard: NormalizedStoryboardDoc;
  summary: string;
  recommendedBgmMode?: string;
  badges: string[];
  patchedShotIndices: number[];
  isSurgicalPatch: boolean;
  narrationChanged: boolean;
  globalPatches?: MasterBlueprintGlobalPatch;
}> {
  const { instruction, brand, keys, preferredKeyId, signal, onKeyHealthUpdate } = params;
  const lower = instruction.toLowerCase();
  let working: NormalizedStoryboardDoc = {
    ...params.storyboard,
    scenes: [...params.storyboard.scenes],
  };
  const badges: string[] = [];
  const changes: string[] = [];
  let recommendedBgmMode: string | undefined;

  // Record lightweight non-sensitive pattern counter (never stores raw user text)
  recordEditIntentSignal(classifyEditIntentBucket(instruction));

  // 1. Check if user explicitly asked to switch a global 2D Scene Template
  const requestedTpl = detectRequested2dTemplate(instruction);
  if (
    requestedTpl &&
    /(template|टेम्पलेट|2d\s*character\s*template|कहानी\s*वाला\s*टेम्पलेट|vedic\s*look|anime|एनीमे|dramatic|ड्रामैटिक)/.test(
      lower,
    ) &&
    !/(only\s*shot|shot\s*#?\d|scene\s*#?\d|\d{1,2}:\d{2}|middle\s*\d+)/i.test(lower)
  ) {
    working = applyScene2dTemplateToStoryboard(working, requestedTpl);
    const meta = getScene2dTemplateById(requestedTpl);
    if (meta) {
      recommendedBgmMode = meta.recommendedBgmMode;
      recordStylePreferenceSignal({
        templateId: requestedTpl,
        theme: meta.preferredMotionTheme,
        bgmMode: meta.recommendedBgmMode,
      });
      badges.push(`🎨 Template: ${meta.name}`);
      changes.push(`2D Scene Template "${meta.name}" apply kiya gaya.`);
    }
  }

  // 2. Run Master Blueprint AI Surgical Patch Engine (handles shot numbers, timestamp ranges like
  //    "0:05 to 0:10" / "middle 5 seconds", characters/poses/actions, backgrounds, props, camera moves,
  //    pacing, and global style/format/audio — strictly preserving untouched shots & voiceover!)
  const bpEdit = await applyAiMasterBlueprintEdit({
    instruction,
    storyboard: working,
    brand,
    keys,
    preferredKeyId,
    signal,
    onKeyHealthUpdate,
  });

  working = bpEdit.storyboard;
  badges.push(...bpEdit.badges);
  if (bpEdit.summary) changes.push(bpEdit.summary);
  if (bpEdit.globalPatches.audio?.bgmMode) {
    recommendedBgmMode = bpEdit.globalPatches.audio.bgmMode;
  }

  // 3. Apply optional SFX cues, legacy 2D character rig/gesture, or custom SVG emblem requests
  //    ONLY onto the patched shot indices (never mutating untouched shots!)
  const targetIndices = bpEdit.patchedShotIndices;
  const extraPatch: Partial<ShotCustomAnimationSpec> = {};
  if (/(temple\s*bell|मंदिर\s*घंटी|घंटी|ghanti|bell\s*sfx)/.test(lower)) {
    extraPatch.sfxCue = 'bell';
    badges.push('🔔 Temple Bell SFX');
  } else if (/(whoosh|वूश|swoosh)/.test(lower)) {
    extraPatch.sfxCue = 'whoosh';
    badges.push('💨 Whoosh SFX');
  } else if (/(chime|चाइम|pop\s*sound)/.test(lower)) {
    extraPatch.sfxCue = 'chime';
    badges.push('✨ Chime SFX');
  }

  let rigPatch: CharacterRig2dId | undefined;
  if (/(educator|teacher|शिक्षक|narrator)/.test(lower)) rigPatch = 'educator';
  else if (/(founder|business\s*man|बिज़नेस|ceo)/.test(lower)) rigPatch = 'founder';
  else if (/(student|लड़का|विद्यार्थी|kid|learner)/.test(lower)) rigPatch = 'student';
  else if (/(sage|guru|आचार्य|ऋषि|पंडित)/.test(lower)) rigPatch = 'sage';
  else if (/(seeker|traveler|यात्री|साधक)/.test(lower)) rigPatch = 'seeker';
  if (rigPatch) extraPatch.characterRig = rigPatch;

  let gesturePatch: CharacterGesture2d | undefined;
  if (/(pointing|इशारा|point)/.test(lower)) gesturePatch = 'pointing';
  else if (/(walking|चलते|walk)/.test(lower)) gesturePatch = 'walking';
  else if (/(meditating|ध्यान|meditate)/.test(lower)) gesturePatch = 'meditating';
  else if (/(explaining|समझाते|explain)/.test(lower)) gesturePatch = 'explaining';
  if (gesturePatch) extraPatch.characterGesture = gesturePatch;

  // If the user specifically requested an SVG vector symbol (e.g., Sudarshan Chakra / Trishul / Om),
  // attach the SVG overlay strictly onto targetIndices
  const wantsCustomSvgSymbol = /(सुदर्शन|sudarshan|त्रिशूल|trishul|ॐ|ओम|svg\s*icon|custom\s*symbol)/i.test(
    lower,
  );
  if (wantsCustomSvgSymbol && targetIndices.length > 0 && working.scenes[targetIndices[0]]) {
    try {
      const aiMod = await modifyShotAnimationWithAi({
        instruction,
        scene: working.scenes[targetIndices[0]],
        brand,
        keys,
        preferredKeyId,
        signal,
        onKeyHealthUpdate,
      });
      if (aiMod.spec.svgOverlayDataUrl) {
        extraPatch.svgOverlayDataUrl = aiMod.spec.svgOverlayDataUrl;
        extraPatch.svgMotionPreset = aiMod.spec.svgMotionPreset || 'float';
        badges.push('🎨 AI Animated SVG Overlay');
      }
    } catch {
      // ignore optional SVG failure; Blueprint 2D patch already succeeded
    }
  }

  if (Object.keys(extraPatch).length > 0 && targetIndices.length > 0) {
    const patchSet = new Set(targetIndices);
    working = {
      ...working,
      scenes: working.scenes.map((sc, idx) =>
        patchSet.has(idx)
          ? {
              ...sc,
              customAnim: {
                ...(sc.customAnim || {}),
                ...extraPatch,
              },
            }
          : sc,
      ),
    };
  }

  return {
    storyboard: working,
    summary: changes.join(' '),
    recommendedBgmMode,
    badges: Array.from(new Set(badges)),
    patchedShotIndices: bpEdit.patchedShotIndices,
    isSurgicalPatch: bpEdit.isSurgicalPatch || bpEdit.hasGlobalPatch,
    narrationChanged: bpEdit.narrationChanged,
    globalPatches: bpEdit.hasGlobalPatch ? bpEdit.globalPatches : undefined,
  };
}

/**
 * Helper to package any updated NormalizedStoryboardDoc back into an Mp4DirectorAutoConfig
 * so Chat cards and In-Chat MP4 Renderers always stay in perfect sync.
 */
export function buildDirectorConfigFromStoryboard(params: {
  storyboard: NormalizedStoryboardDoc;
  brand: CreatorBrandProfile;
  topicHint: string;
  aspectRatio?: '9:16' | '16:9' | '1:1' | '4:5';
  recommendedBgmMode?: string;
  summaryNote?: string;
  rawSourceScript?: string;
}): Mp4DirectorAutoConfig {
  const repaired = validateAndRepairStoryboardJson(
    JSON.stringify(params.storyboard),
    params.brand,
  );
  const doc = repaired.normalized;
  const ratio: '9:16' | '16:9' | '1:1' | '4:5' = params.aspectRatio || doc.format?.aspectRatio || '9:16';
  const totalSec = doc.scenes.reduce((s, sc) => s + (sc.durationSec || 4), 0);
  const scriptLength: Mp4DirectorAutoConfig['scriptLength'] =
    totalSec > 90 ? 'long_3m' : totalSec > 42 ? 'reel_60s' : 'short_30s';

  const matchedTpl = SCENE_2D_TEMPLATES.find((t) => t.visualPreset === doc.preset);
  const speakerMarkersFromScenes = doc.scenes
    .map((sc) => (sc.speaker ? `[${sc.speaker}]` : ''))
    .filter(Boolean)
    .join(' ');
  const detectedPersona = detectVoicePersonaFromScript(
    `${params.rawSourceScript || ''}\n${speakerMarkersFromScenes}\n${doc.elevenlabs_script || ''}`,
  );

  return {
    brandPresetId:
      params.brand.visualPreset === 'vedic_astrology'
        ? 'pandit_ji_online'
        : params.brand.language === 'hindi_devanagari'
          ? 'hindi_explainer'
          : 'universal_starter',
    brandPresetLabel: params.brand.brandName || 'Creator Studio',
    brandName: params.brand.brandName || doc.brand.name,
    websiteCta: params.brand.websiteCta || doc.brand.cta,
    language: doc.language,
    languageLabel: doc.language === 'hindi_devanagari' ? 'Hindi (Devanagari)' : doc.language,
    visualPreset: doc.preset,
    visualPresetLabel: matchedTpl?.name || doc.preset,
    tone: params.brand.tone,
    toneLabel: doc.tone,
    directorStylePrompt: params.topicHint,
    topic: params.topicHint || doc.title,
    scriptLength,
    scriptLengthLabel:
      scriptLength === 'long_3m'
        ? 'Long (~3 min)'
        : scriptLength === 'reel_60s'
          ? 'Reel (~60s)'
          : 'Short (~30s)',
    aspectRatio: ratio,
    formatLabel:
      ratio === '16:9'
        ? '16:9 YouTube Landscape'
        : ratio === '1:1'
          ? '1:1 Square Feed'
          : ratio === '4:5'
            ? '4:5 Portrait Feed'
            : '9:16 Reels / Shorts',
    sceneCount: doc.scenes.length,
    storyboardJson: JSON.stringify(doc, null, 2),
    narration: doc.narration,
    elevenlabsScript: doc.elevenlabs_script,
    recommendedBgmMode: params.recommendedBgmMode || matchedTpl?.recommendedBgmMode || 'auto',
    voicePersona: detectedPersona.voicePersona,
    voicePersonaLabel: detectedPersona.voicePersonaLabel,
    summaryNote: params.summaryNote,
  };
}
