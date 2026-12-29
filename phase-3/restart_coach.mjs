/**
 * Personalised Leisure Reading-Goal Engine (Phase J v3 — Sarvam 105B + Prism).
 *
 * - Built for leisure readers (fiction & non-fiction for pleasure, interest, growth).
 * - NOT an exam-prep or academic study tool.
 * - Independent reading-time calibration (never relies on Prism for page counts).
 * - Deterministic safety & consistency checks + Sarvam Prism evaluation gate.
 * - On Prism failure: retries generation once; falls back safely if it fails again.
 * - On Prism unavailability: keeps a deterministically valid goal with a safe optional tip.
 */
import { evaluateGoalWithPrism } from "./prism_evaluator.mjs";

const SARVAM_ENDPOINT = "https://api.sarvam.ai/v1/chat/completions";
export const DEFAULT_RESTART_MODEL = "sarvam-105b-conversations";

const REQUIRED_FIELDS = ["problem_line", "do_this", "if_stuck", "done_when"];

export const DIFFICULTY_CATEGORIES = [
  "book_switching",
  "not_returning",
  "losing_interest",
  "hard_language",
  "lack_of_time",
  "overwhelmed",
  "focus_distraction",
  "other",
];

export const PACE_PREFERENCE_RATES = {
  slow: 0.3,
  comfortable: 0.45,
  brisk: 0.7,
};

export const DEFAULT_PACE_PREFERENCE = "comfortable";

export function normalizePacePreference(pacePreference = DEFAULT_PACE_PREFERENCE) {
  const key = String(pacePreference || "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PACE_PREFERENCE_RATES, key)
    ? key
    : DEFAULT_PACE_PREFERENCE;
}

export const SAFE_OPTIONAL_TIPS = {
  book_switching: "Stay with this one book today — even a few minutes keeps the thread alive.",
  not_returning: "Before you close the book, bookmark your spot or jot a quick note so tomorrow's restart feels easy.",
  losing_interest: "No need to force it. Give this stretch a calm, low-pressure try at your own pace.",
  hard_language: "Not sure about a word or line? Ask Saar whenever you like.",
  lack_of_time: "Even a few calm minutes with your book count today.",
  overwhelmed: "You don't need to finish the whole book today — the rest can wait for another day.",
  focus_distraction: "Optional: silence notifications or place your phone out of reach for these few minutes.",
  other: "No need to rush. Enjoy the reading at your own pace.",
};

export const CONTEXT_GAP_TIP =
  "Don't worry about knowing every historical or background reference right away — ask Saar for quick context in simple language whenever one comes up.";

export const CONTEXT_AND_VOCAB_TIP =
  "No need to know every historical reference upfront — ask Saar for simple background when one matters. Keep any tricky English words in a separate list and ask Saar for meanings whenever you like.";

export const CONCEPT_GAP_TIP =
  "You don't need specialist training to enjoy this book. When a concept feels complex, ask Saar to explain it in simple everyday language with a relatable example, and keep an optional list of unfamiliar terms to revisit later.";

export const BUSINESS_CONCEPT_TIP =
  "You don't need an MBA or business background to enjoy this book. When a business concept feels complex, ask Saar for a plain-language explanation with a relatable example, and keep an optional list of unfamiliar business terms to revisit later.";

export const SCIENCE_CONCEPT_TIP =
  "You don't need a science background to enjoy this book. When a scientific concept feels complex, ask Saar for a plain-language explanation with a relatable example, and keep an optional list of unfamiliar terms to revisit later.";

export const TECHNICAL_CONCEPT_TIP =
  "You don't need a technical background to enjoy this book. When an idea feels complex, ask Saar for a plain-language explanation with a relatable example, and keep an optional list of unfamiliar terms to revisit later.";

const HISTORICAL_CONTEXT_PATTERN =
  /\b(historical|history|cultural\s+(?:context|background|references?)|setting\s+(?:context|background)|period\s+(?:context|setting|background)|historical\s+(?:background|context|references?|events?)|world\s+war|colonial|era|period\s+drama|past\s+events?)\b/i;

const DOMAIN_BACKGROUND_PATTERN =
  /\b(?:business|mba|finance|financial|marketing|economics?|technical|tech|science|scientific|physics|biology|chemistry|math(?:ematics?)?|coding|programming|engineering|medical|legal|law|accounting|startup)\s+(?:background|context|degree|training|knowledge|concepts?|terms?|terminology|jargon|ideas?)\b/i;

const CONCEPT_GAP_PATTERN =
  /\b(concepts?|theor(?:y|ies)|abstract\s+ideas?|mba|business\s+(?:concepts?|terms?|terminology|jargon|background|knowledge)|finance|financial|economics?|scientific|science\s+(?:concepts?|terms?|background|knowledge)|physics|biology|chemistry|technical\s+(?:concepts?|terms?|background|jargon)|engineering|medical|legal|math(?:ematical)?|without\s+a\s+\w+\s+background|do(?:n'?t|\s+not)\s+have\s+(?:an?|any)\s+[\w\s]{0,20}background)\b/i;

const VOCAB_GAP_PATTERN =
  /\b(vocab(?:ulary)?|words?|advanced\s+english|difficult\s+english|hard\s+english|tough\s+english|jargon|terminology|terms?|phrasing|language)\b/i;

const LEAKED_HISTORICAL_TIP_PATTERN =
  /\b(historical\s+(?:references?|background|context|events?))\b/i;

export function getConceptTipForDomain(domain = "general") {
  if (domain === "business") return BUSINESS_CONCEPT_TIP;
  if (domain === "science") return SCIENCE_CONCEPT_TIP;
  if (domain === "technical") return TECHNICAL_CONCEPT_TIP;
  return CONCEPT_GAP_TIP;
}

export function detectContextAndVocabSignals({ problem = "", semanticProfile = null } = {}) {
  const text = [
    problem,
    semanticProfile?.primary_barrier || "",
    semanticProfile?.underlying_trigger || "",
    ...(Array.isArray(semanticProfile?.secondary_barriers) ? semanticProfile.secondary_barriers : []),
    ...(Array.isArray(semanticProfile?.causal_sequence) ? semanticProfile.causal_sequence : []),
  ].join(" ");

  const hasHistoricalContext = HISTORICAL_CONTEXT_PATTERN.test(text);
  const hasDomainBackground = DOMAIN_BACKGROUND_PATTERN.test(text);
  const hasConceptGap = CONCEPT_GAP_PATTERN.test(text) || hasDomainBackground;
  // Bare "background"/"context" should NOT trigger historical-context advice when the
  // user is actually talking about a business, science, or technical background gap.
  const hasGenericContext =
    !hasConceptGap && /\b(background|context)\s+(?:behind|of|for)\s+(?:this|the)\s+(?:book|story|novel)\b/i.test(text);

  let conceptDomain = null;
  if (hasConceptGap) {
    if (/\b(business|mba|startup|entrepreneur\w*|finance|financial|marketing|accounting|economics?)\b/i.test(text)) {
      conceptDomain = "business";
    } else if (/\b(science|scientific|physics|biology|chemistry|astronomy|quantum|neuroscience)\b/i.test(text)) {
      conceptDomain = "science";
    } else if (/\b(technical|tech|coding|programming|software|engineering|algorithm|computer)\b/i.test(text)) {
      conceptDomain = "technical";
    } else {
      conceptDomain = "general";
    }
  }

  return {
    hasContextGap: hasHistoricalContext || hasGenericContext,
    hasVocabGap: VOCAB_GAP_PATTERN.test(text),
    hasConceptGap,
    conceptDomain,
  };
}

/**
 * Detects ALL matching difficulty signals in the reader's text and resolves a
 * structured causal profile: `{ primary, trigger, secondary, matched, hasMultiple, pattern }`.
 *
 * This preserves cause -> effect relationships (e.g. difficult terminology triggering
 * loss of interest and reaching for a mobile phone) without multiplying flat categories.
 */
const DIFFICULTY_PATTERNS = {
  book_switching: /\b(switch|switching|jump|jumping|another book|new book|multiple books|too many books|half[- ]read|start new|abandon)\b/,
  not_returning: /\b(next day|come back|return|consistency|consistent|streak|forget to read|days? go by|stopped after|skip days?|routine)\b/,
  hard_language: /\b(english|words?|vocabulary|vocab|language|understand|confus\w*|hard to read|complex|dense|jargon|concepts?|business\s+(?:words?|terms?|jargon|concepts?)|terminology|technical\s+terms?|unfamiliar\s+(?:words?|terms?|concepts?)|difficult\s+(?:words?|terms?|concepts?|language|business)|dialogue)\b/,
  losing_interest: /\b(boring|bored|lost interest|lose interest|losing interest|dull|slow part|dragging|not interesting|don't like|dont like|uninteresting)\b/,
  focus_distraction: /\b(phone|mobile|smartphone|instagram|reels?|youtube|shorts?|tiktok|social\s+media|short[- ]form|distract(?:ed|ing|ions?)?|focus(?:ed|ing)?|concentrat(?:e|ed|ing|ion)?|adhd|noise|noisy|roommate|mind\s+wander(?:s|ing)?|scroll(?:ing|ed)?|doomscroll(?:ing)?|notifications?|immersed\s+in\s+(?:it|my\s+(?:phone|mobile)))\b/,
  lack_of_time: /\b(busy|no time|lack of time|work|schedule|rush|only (?:a few|\d+) minutes|hectic|don'?t have (?:enough |much |any )?time|not enough time|short on time|little time)\b/,
  overwhelmed: /\b(overwhelm\w*|too\s+long|long\s+book|length(?:\s+of)?|thick|huge|big\s+book|many\s+pages|hundreds\s+of\s+pages|so\s+many\s+pages|intimidat\w*|daunting|exhausted|scared\s+to\s+start|heavy|(?:don'?t\s+think|won'?t|can'?t|never|hard\s+to)\s+(?:i'?ll\s+)?finish|feels?\s+endless|takes?\s+forever)\b/,
};

const PRIORITY_ORDER = [
  "book_switching",
  "not_returning",
  "hard_language",
  "losing_interest",
  "focus_distraction",
  "overwhelmed",
  "lack_of_time",
];

export function classifyReadingProfile(problem = "") {
  const p = String(problem || "").toLowerCase();
  if (!p.trim()) {
    return {
      primary: "other",
      trigger: "other",
      secondary: [],
      matched: [],
      hasMultiple: false,
      pattern: null,
    };
  }

  const matched = PRIORITY_ORDER.filter((cat) => DIFFICULTY_PATTERNS[cat].test(p));
  if (matched.length === 0) {
    return {
      primary: "other",
      trigger: "other",
      secondary: [],
      matched: [],
      hasMultiple: false,
      pattern: null,
    };
  }

  const hasHardLang = matched.includes("hard_language");
  const hasDistraction = matched.includes("focus_distraction");
  const hasLosingInterest = matched.includes("losing_interest");

  // Preserve causal trigger -> resulting behaviour chains
  if (hasHardLang && hasDistraction) {
    const secondary = matched.filter((c) => c !== "hard_language");
    return {
      primary: "hard_language",
      trigger: "hard_language",
      secondary,
      matched,
      hasMultiple: true,
      pattern: "comprehension_to_distraction",
    };
  }

  if (hasHardLang && hasLosingInterest) {
    const secondary = matched.filter((c) => c !== "hard_language");
    return {
      primary: "hard_language",
      trigger: "hard_language",
      secondary,
      matched,
      hasMultiple: true,
      pattern: "comprehension_to_losing_interest",
    };
  }

  const primary = matched[0];
  const secondary = matched.slice(1);
  return {
    primary,
    trigger: primary,
    secondary,
    matched,
    hasMultiple: matched.length > 1,
    pattern: null,
  };
}

/**
 * Backwards-compatible deterministic classifier returning the primary difficulty category.
 */
export function classifyReadingDifficulty(problem = "") {
  return classifyReadingProfile(problem).primary;
}

export function userWantsToReconsiderBook(problem = "") {
  const p = String(problem || "").toLowerCase();
  return /\b(drop it|quit this book|stop reading it forever|pick a different book|replace this book|reconsider|should i switch)\b/.test(p);
}

/**
 * Independent reading-time calibration (does NOT rely on Prism).
 * - Uses reader's measured `pagesPerMinute` if available (not capped by default rate).
 * - Otherwise uses an adjustable `defaultRate` or `pacePreference` ("slow" | "comfortable" | "brisk",
 *   defaulting to "comfortable").
 * - Pace preference ONLY calibrates the reading target; it never changes difficulty classification.
 * - Keeps reading time separate from optional note-taking/reflection time.
 * - Returns `targetPages: null` when insufficient reliable info exists, avoiding arbitrary page targets.
 */
export function computeIndependentGoalTarget({
  timeToday = 5,
  category = "other",
  readerHistory = null,
  stoppingSpot = "",
  pacePreference = DEFAULT_PACE_PREFERENCE,
  defaultRate = null,
  previousFeedback = null,
} = {}) {
  const mins = Math.max(1, Number(timeToday) || 5);
  const measuredRate = Number(readerHistory?.pagesPerMinute);
  const hasMeasuredPace = Number.isFinite(measuredRate) && measuredRate > 0.05 && measuredRate <= 3;

  const normalizedPace = normalizePacePreference(pacePreference);
  const customDefaultRate = Number(defaultRate);
  const hasCustomDefault = Number.isFinite(customDefaultRate) && customDefaultRate > 0.05 && customDefaultRate <= 3;

  let rate;
  let paceSource;
  if (hasMeasuredPace) {
    rate = measuredRate;
    paceSource = "reader_history";
  } else if (hasCustomDefault) {
    rate = customDefaultRate;
    paceSource = "adjusted_default";
  } else {
    rate = PACE_PREFERENCE_RATES[normalizedPace];
    // For the default "comfortable" preference, gently soften pace on heavy/dense categories only
    if (normalizedPace === DEFAULT_PACE_PREFERENCE) {
      if (category === "hard_language" || category === "overwhelmed") rate = Math.min(rate, 0.3);
    }
    paceSource = "conservative_estimate";
  }

  // If the previous session felt overwhelming, gently soften today's target without assuming low skill
  if (previousFeedback === "overwhelming" && !hasMeasuredPace) {
    rate = Math.min(rate, 0.3);
  }

  // Frequent pauses/abandons -> slightly gentler repeatable pace when no measured or custom rate is set
  if (readerHistory && typeof readerHistory === "object") {
    const pausedOrAbandoned =
      (Number(readerHistory.pausedBooks) || 0) + (Number(readerHistory.abandonedBooks) || 0);
    if (!hasMeasuredPace && !hasCustomDefault && normalizedPace === DEFAULT_PACE_PREFERENCE) {
      if (pausedOrAbandoned >= 2 || Number(readerHistory.daysReadThisWeek) === 0) {
        rate = Math.min(rate, 0.35);
      }
    }
  }

  // Determine if we have enough context for a page-based target vs a pure time-based goal
  const hasPageAnchor =
    Boolean(readerHistory?.currentPage > 0) ||
    Boolean(hasMeasuredPace) ||
    /\b(page|p\.|ch|chapter|part|story|section)\b/i.test(String(stoppingSpot || ""));

  const readingMinutes = mins;
  if (!hasPageAnchor && !hasMeasuredPace) {
    return {
      readingMinutes,
      targetPages: null,
      maxPages: Math.max(1, Math.round(readingMinutes * rate)),
      paceSource: "time_only",
      pacePreference: normalizedPace,
      rateUsed: rate,
    };
  }

  const maxPages = Math.max(1, Math.round(readingMinutes * rate));
  return {
    readingMinutes,
    targetPages: maxPages,
    maxPages,
    paceSource,
    pacePreference: normalizedPace,
    rateUsed: rate,
  };
}

export function computeMaxRealisticPages({
  timeToday = 5,
  category = "other",
  readerHistory = null,
  pacePreference = DEFAULT_PACE_PREFERENCE,
  defaultRate = null,
}) {
  return computeIndependentGoalTarget({
    timeToday,
    category,
    readerHistory,
    stoppingSpot: "page 1",
    pacePreference,
    defaultRate,
  }).maxPages;
}

export function clampTargetPages(
  rawPages,
  timeToday,
  {
    category = "other",
    readerHistory = null,
    pacePreference = DEFAULT_PACE_PREFERENCE,
    defaultRate = null,
  } = {}
) {
  const num = Number(rawPages);
  if (!Number.isFinite(num) || num <= 0) return null;
  const maxForSituation = computeMaxRealisticPages({
    timeToday,
    category,
    readerHistory,
    pacePreference,
    defaultRate,
  });
  return Math.max(1, Math.min(maxForSituation, Math.round(num)));
}

/**
 * Deterministic check for academic / interrupting instructions that break leisure reading flow.
 */
export function findAcademicOrInterruptingInstruction(data = null) {
  if (!data) return null;
  const combined = `${data.do_this || ""} ${data.if_stuck || ""} ${data.done_when || ""}`.toLowerCase();
  const patterns = [
    { re: /\b(skip\s+(?:unfamiliar|hard|tough|unknown|difficult)\s+words?|skip\s+paragraphs?|skip\s+ahead)\b/, code: "interrupts_flow:skip" },
    { re: /\b(look\s+up\s+(?:every|unknown|unfamiliar|hard)\s+words?|use\s+a\s+dictionary\s+before)\b/, code: "interrupts_flow:lookup" },
    { re: /\b(reread|re-read)\s+(?:the\s+)?(?:opening|last|previous|first)\s+paragraph/, code: "too_academic:reread" },
    { re: /\b(jump\s+to\s+(?:the\s+)?(?:chapter\s+)?summary|read\s+the\s+chapter\s+summary)\b/, code: "interrupts_flow:summary" },
    { re: /\b(read\s+only\s+the\s+first\s+sentence|first\s+sentence\s+of\s+each\s+paragraph|topic\s+sentences?)\b/, code: "too_academic:skim_formula" },
    { re: /\b(memori[sz]e|summari[sz]e|analy[sz]e\s+the\s+theme|take\s+notes\s+on\s+key|study\s+the\s+chapter|exam)\b/, code: "too_academic:study_task" },
    { re: /\b(stop\s+at\s+the\s+exact\s+(?:last\s+)?line)\b/, code: "interrupts_flow:exact_line" },
  ];
  for (const p of patterns) {
    if (p.re.test(combined)) return p.code;
  }
  return null;
}

/**
 * Contradiction guard: never advise a book-switcher to switch to or open another book.
 */
export function findContradiction({ category, problem = "", data = null, reconsiderBookRequested = null, primaryBarrier = "" }) {
  if (!data) return null;
  const userWantsReconsider =
    typeof reconsiderBookRequested === "boolean"
      ? reconsiderBookRequested
      : userWantsToReconsiderBook(problem);
  const barrierText = String(primaryBarrier || "").toLowerCase();
  const isSwitchingBarrier =
    category === "book_switching" ||
    /\b(switch|multiple books|abandon|half[- ]read|juggling|loyalty|new release)\b/.test(barrierText);
  if (isSwitchingBarrier && !userWantsReconsider) {
    const combined = `${data.do_this || ""} ${data.if_stuck || ""} ${data.done_when || ""}`.toLowerCase();
    if (/\b(another book|different book|switch to|open a new book|pick a different|try a lighter book|put it aside for another)\b/.test(combined)) {
      return "contradiction:advised_switching_books";
    }
  }
  return null;
}

export function alignDoThisPageCount(doThis = "", targetPages) {
  const text = String(doThis || "").trim();
  const n = Number(targetPages);
  if (!text || !Number.isFinite(n) || n < 1) return text;
  const word = n === 1 ? "page" : "pages";
  return text.replace(
    /\b(read|finish|try)\s+(?:just\s+|about\s+|only\s+|the\s+next\s+)?(\d+|one|two|three|four|five)\s+pages?\b/gi,
    (match, verb) => {
      const prefix = /the\s+next\s+/i.test(match)
        ? "the next "
        : /just\s+/i.test(match)
          ? "just "
          : /only\s+/i.test(match)
            ? "only "
            : "";
      return `${verb} ${prefix}${n} ${word}`;
    }
  );
}

/**
 * Category-specific, warm, non-academic fallbacks for leisure readers.
 * Never invents page numbers, chapters, or book details.
 */
export function makeWarmLeisureFallback({
  title = "",
  stoppingSpot = "",
  timeToday = 5,
  category = "other",
  targetPages = null,
  secondary = [],
  pattern = null,
  problem = "",
  semanticProfile = null,
}) {
  const bookName = title.trim() || "your book";
  const mins = Math.max(1, Number(timeToday) || 5);
  const place = stoppingSpot.trim();
  const fromSpot = place ? ` from ${place}` : "";

  // Connected-trigger fallbacks (preserve trigger -> resulting behaviour)
  const resolvedPattern =
    pattern ||
    (category === "hard_language" && secondary.includes("focus_distraction")
      ? "comprehension_to_distraction"
      : category === "hard_language" && secondary.includes("losing_interest")
        ? "comprehension_to_losing_interest"
        : null);

  if (resolvedPattern === "comprehension_to_distraction") {
    return {
      difficulty_category: "hard_language",
      secondary_categories: secondary.length > 0 ? secondary : ["focus_distraction"],
      trigger_category: "hard_language",
      problem_line: "Tough terms can make it tempting to reach for your phone.",
      do_this: `Spend ${mins} unhurried minutes with ${bookName}${fromSpot}. Stop wherever feels comfortable.`,
      if_stuck: "Optional: tap Ask Saar if a term blocks understanding, or silence your mobile to avoid scrolling.",
      done_when: `Stop whenever ${mins} minutes feel right.`,
      target_pages: targetPages,
      hard_language: true,
      distress: false,
    };
  }

  if (resolvedPattern === "comprehension_to_losing_interest") {
    return {
      difficulty_category: "hard_language",
      secondary_categories: secondary.length > 0 ? secondary : ["losing_interest"],
      trigger_category: "hard_language",
      problem_line: "Unfamiliar concepts can slow momentum quickly.",
      do_this: `Read ${bookName}${fromSpot} for ${mins} minutes at an easy pace. Tap Ask Saar only when a concept truly stalls you.`,
      if_stuck: "No need to look up every word — ask only for the idea blocking your flow, then keep going.",
      done_when: `Stop after ${mins} minutes at a natural pause.`,
      target_pages: targetPages,
      hard_language: true,
      distress: false,
    };
  }

  const templates = {
    book_switching: {
      problem_line: "Staying with one book at a time.",
      do_this: `Stay with ${bookName}${fromSpot} for the next ${mins} minutes at your own pace.`,
      if_stuck: SAFE_OPTIONAL_TIPS.book_switching,
      done_when: `Stop after ${mins} minutes with ${bookName}.`,
    },
    not_returning: {
      problem_line: "Making it easy to return tomorrow.",
      do_this: `Read ${bookName}${fromSpot} for ${mins} minutes today, then leave a bookmark or quick reminder for tomorrow.`,
      if_stuck: SAFE_OPTIONAL_TIPS.not_returning,
      done_when: `Stop after ${mins} minutes and mark your spot.`,
    },
    losing_interest: {
      problem_line: "Giving this stretch a gentle, low-pressure try.",
      do_this: `Spend ${mins} unhurried minutes with ${bookName}${fromSpot} and see how it feels today.`,
      if_stuck: SAFE_OPTIONAL_TIPS.losing_interest,
      done_when: `Stop whenever ${mins} minutes feel right.`,
    },
    hard_language: {
      problem_line: "Taking tougher phrasing at a calm pace.",
      do_this: `Read ${bookName}${fromSpot} slowly for ${mins} minutes. Ask Saar anytime a word or line feels unclear.`,
      if_stuck: SAFE_OPTIONAL_TIPS.hard_language,
      done_when: `Stop whenever ${mins} minutes feel comfortable.`,
    },
    lack_of_time: {
      problem_line: "Fitting a calm session into a busy day.",
      do_this: `Enjoy a short ${mins}-minute session with ${bookName}${fromSpot} today.`,
      if_stuck: SAFE_OPTIONAL_TIPS.lack_of_time,
      done_when: `Stop right when ${mins} minutes are up.`,
    },
    overwhelmed: {
      problem_line: "Big books feel lighter one small visit at a time.",
      do_this: `Spend just ${mins} relaxed minutes with ${bookName}${fromSpot} today — no need to finish it all.`,
      if_stuck: SAFE_OPTIONAL_TIPS.overwhelmed,
      done_when: `Stop after ${mins} minutes — that's plenty for today.`,
    },
    focus_distraction: {
      problem_line: "Setting up a calm moment away from phone distractions.",
      do_this: `Put your phone out of reach or on silent, then read ${bookName}${fromSpot} for ${mins} minutes.`,
      if_stuck: SAFE_OPTIONAL_TIPS.focus_distraction,
      done_when: `Stop after ${mins} minutes, then check your phone if you like.`,
    },
    other: {
      problem_line: "Getting back into your book calmly.",
      do_this: place
        ? `Continue reading ${bookName} from ${place} for the next ${mins} minutes at your own pace.`
        : `Spend ${mins} minutes with ${bookName} today. Stop wherever feels natural.`,
      if_stuck: SAFE_OPTIONAL_TIPS.other,
      done_when: `Stop whenever ${mins} minutes feel right.`,
    },
  };

  const resolvedCategory = Object.prototype.hasOwnProperty.call(templates, category) ? category : "other";
  const chosen = templates[resolvedCategory];
  const { hasContextGap, hasVocabGap, hasConceptGap, conceptDomain } = detectContextAndVocabSignals({
    problem,
    semanticProfile,
  });
  const tailoredIfStuck =
    hasContextGap && hasVocabGap
      ? CONTEXT_AND_VOCAB_TIP
      : hasContextGap
        ? CONTEXT_GAP_TIP
        : hasConceptGap
          ? getConceptTipForDomain(conceptDomain)
          : chosen.if_stuck;

  return {
    difficulty_category: resolvedCategory,
    problem_line:
      hasContextGap && hasVocabGap
        ? "Taking unfamiliar context and tougher vocabulary one piece at a time."
        : hasContextGap
          ? "Exploring the story's background at a calm pace."
          : hasConceptGap
            ? conceptDomain === "business"
              ? "Taking unfamiliar business concepts in plain language."
              : "Taking complex ideas one plain-language step at a time."
            : chosen.problem_line,
    do_this: chosen.do_this,
    if_stuck: tailoredIfStuck,
    done_when: chosen.done_when,
    target_pages: targetPages,
    hard_language: resolvedCategory === "hard_language" || hasVocabGap || hasConceptGap,
    distress: false,
  };
}

const LEISURE_FOCUS_BY_CATEGORY = {
  book_switching:
    "The reader often switches between books. Gently encourage staying with THIS book today and enjoying a calm session right where they left off. NEVER suggest opening or switching to another book.",
  not_returning:
    "The reader reads once but struggles to return the next day. Make today's goal light and inviting so returning tomorrow feels easy and natural.",
  losing_interest:
    "The reader is losing interest or finding this stretch slow. Encourage a gentle, low-pressure session with THIS book at a comfortable pace — never tell them to skim formulas or jump to summaries.",
  hard_language:
    "The reader finds the language or concepts challenging. Keep the pace comfortable and reassure them they can voluntarily tap Ask Saar anytime a word or line feels unclear. NEVER tell them to skip words, reread paragraphs, or stop to check a dictionary.",
  lack_of_time:
    "The reader is short on time. Shape a calm, realistic session that fits comfortably inside their exact minutesToday. NEVER assume they have a lunch break, commute, or specific free slot unless they explicitly mentioned one.",
  overwhelmed:
    "The reader feels overwhelmed by the book's length. Give a small, achievable session for today and EXPLICITLY reassure them they do NOT need to finish the entire book today. Make if_stuck directly about easing length pressure (e.g. only today's session matters; the rest can wait). NEVER give generic mind-wandering/focus advice, academic study tasks, or instructions to skip paragraphs.",
  focus_distraction:
    "The reader gets distracted by their phone, short-form videos, notifications, or surroundings. Suggest ONE practical, gentle, optional step (like silencing notifications or placing the phone out of reach for today's short session). Keep it non-judgmental — NEVER assume addiction, poor attention span, or clinical issues, and NEVER impose complicated productivity routines. Avoid generic 'enjoy reading' advice.",
  other:
    "Encourage a calm, natural, enjoyable session with their book tailored to what they shared.",
};

const PREVIOUS_FEEDBACK_NOTES = {
  comfortable:
    "PREVIOUS SESSION FEEDBACK: The reader felt comfortable yesterday. Maintain a calm, realistic goal based on today's exact minutesToday and calibrated pace — do NOT automatically increase page count just because it's a new day.",
  little_difficult:
    "PREVIOUS SESSION FEEDBACK: Yesterday's session felt a little difficult. Keep today's goal gentle and reassuring, offering optional Ask Saar plain-language help (with relatable examples if concepts are complex) without interrupting reading flow.",
  overwhelming:
    "PREVIOUS SESSION FEEDBACK: Yesterday's session felt overwhelming. Keep today's commitment small, manageable, and explicitly reassure the reader they do not need to finish it all today.",
  concept_difficulty:
    "PREVIOUS SESSION FEEDBACK: Yesterday the reader struggled to understand some concepts. Keep the session calm and invite them to tap Ask Saar for plain-language explanations with relatable everyday examples whenever a concept feels unclear — without making lookup mandatory.",
};

export function buildRestartCoachPrompt({
  title = "",
  stoppingSpot = "",
  timeToday,
  problem = "",
  readerHistory = null,
  pacePreference = DEFAULT_PACE_PREFERENCE,
  defaultRate = null,
  semanticProfile = null,
  previousFeedback = null,
  isRetry = false,
  retryReason = "",
}) {
  const useSemantic = Boolean(semanticProfile && semanticProfile.is_semantic === true);
  const profile = classifyReadingProfile(problem);
  const category = profile.primary;
  const safePrevFeedback =
    typeof previousFeedback === "string" &&
    Object.prototype.hasOwnProperty.call(PREVIOUS_FEEDBACK_NOTES, previousFeedback)
      ? previousFeedback
      : null;
  const calibrated = computeIndependentGoalTarget({
    timeToday,
    category,
    readerHistory,
    stoppingSpot,
    pacePreference,
    defaultRate,
    previousFeedback: safePrevFeedback,
  });

  let focusNote = LEISURE_FOCUS_BY_CATEGORY[category] || LEISURE_FOCUS_BY_CATEGORY.other;
  if (useSemantic) {
    const parts = [
      `SEMANTIC UNDERSTANDING (primary source — do NOT force into a fixed category):`,
      `input_kind="${semanticProfile.input_kind}"`,
    ];
    if (semanticProfile.primary_barrier) parts.push(`primary_barrier="${semanticProfile.primary_barrier}"`);
    if (semanticProfile.underlying_trigger) parts.push(`underlying_trigger="${semanticProfile.underlying_trigger}"`);
    if (Array.isArray(semanticProfile.secondary_barriers) && semanticProfile.secondary_barriers.length > 0) {
      parts.push(`secondary_barriers=${JSON.stringify(semanticProfile.secondary_barriers)}`);
    }
    if (Array.isArray(semanticProfile.causal_sequence) && semanticProfile.causal_sequence.length > 0) {
      parts.push(`causal_sequence=${JSON.stringify(semanticProfile.causal_sequence)}`);
    }
    if (semanticProfile.emotional_context) parts.push(`emotional_context="${semanticProfile.emotional_context}"`);
    if (semanticProfile.suggested_intervention) parts.push(`suggested_approach="${semanticProfile.suggested_intervention}"`);
    parts.push("Address the reader's ACTUAL meaning and full causal chain gently. Make if_stuck complement do_this WITHOUT repeating it. Do NOT treat every reading difficulty as a focus or mind-wandering problem. Never invent emotions or clinical labels, and never turn reading into homework.");
    // Preserve category-specific guardrails even when semantic interpretation is primary
    if (category && category !== "other" && LEISURE_FOCUS_BY_CATEGORY[category]) {
      parts.push(`GUARDRAIL (${category}): ${LEISURE_FOCUS_BY_CATEGORY[category]}`);
    }
    focusNote = parts.join(" ");
  } else if (profile.pattern === "comprehension_to_distraction") {
    focusNote =
      "CONNECTED SEQUENCE: The reader hits an unfamiliar term or difficult concept (root trigger: hard_language), which breaks momentum and causes them to reach for their mobile/phone (secondary: focus_distraction). Address the full chain: (1) encourage tapping Ask Saar for a quick, plain-language explanation ONLY when a term truly stalls them (never mandatory lookup of every word), (2) help them return to reading right after, and (3) offer one gentle, optional phone/mobile step (like silencing notifications or keeping it out of reach) in if_stuck. NEVER repeat the main instruction in if_stuck. NEVER suggest skipping paragraphs, jumping to summaries, memorising definitions, academic study, or assume addiction/clinical issues.";
  } else if (profile.pattern === "comprehension_to_losing_interest") {
    focusNote =
      "CONNECTED SEQUENCE: Unfamiliar terms or concepts (root trigger: hard_language) are causing loss of interest/momentum (secondary: losing_interest). Encourage optional Ask Saar explanations ONLY when a concept blocks their flow so they stay engaged without turning reading into homework. NEVER repeat the main instruction in if_stuck.";
  } else if (profile.hasMultiple) {
    focusNote += ` Also keep in mind these connected secondary difficulties: ${profile.secondary.join(", ")}. Address the trigger first and make if_stuck add a complementary, non-repetitive optional step.`;
  }

  const { hasContextGap, hasVocabGap, hasConceptGap, conceptDomain } = detectContextAndVocabSignals({
    problem,
    semanticProfile,
  });
  const multiContextVocab = hasContextGap && hasVocabGap;
  if (multiContextVocab) {
    focusNote +=
      " MULTI-BARRIER (CONTEXT + VOCABULARY): The reader reported BOTH (1) an unfamiliar historical/background context gap AND (2) difficult English vocabulary. In if_stuck, address BOTH separately and optionally: reassure them they don't need to understand every historical reference upfront, invite them to ask Saar for simple background/context when a reference matters, AND separately mention keeping an optional list of difficult English words to ask Saar about anytime. Keep vocabulary separate from historical-context explanations. Do NOT invent historical facts, do NOT tell them to research everything before reading, and do NOT turn reading into homework.";
  } else if (hasContextGap) {
    focusNote +=
      " CONTEXT GAP: The reader lacks historical or background context. In if_stuck, reassure them they don't need to understand every reference before continuing and invite them to ask Saar for simple background when one comes up. Do NOT invent historical facts or assign pre-reading research.";
  } else if (hasConceptGap) {
    const domainLabel =
      conceptDomain === "business"
        ? "business concepts (e.g. without assuming an MBA)"
        : conceptDomain === "science"
          ? "scientific concepts (without assuming a science background)"
          : conceptDomain === "technical"
            ? "technical concepts (without assuming a technical background)"
            : "unfamiliar specialist concepts";
    focusNote += ` CONCEPTUAL COMPLEXITY (${conceptDomain || "general"}): The reader finds ${domainLabel} complex — this is NOT a historical-context problem. In if_stuck, reassure them they do not need specialist background to enjoy the book, invite them to ask Saar for plain-language explanations with relatable everyday examples when a concept blocks understanding, and${hasVocabGap ? " mention keeping an optional list of unfamiliar terms to revisit later." : " keep it warm and optional."} NEVER mention historical references, eras, or historical background.`;
  }

  const pageInstruction = calibrated.targetPages
    ? `Use target_pages=${calibrated.targetPages} (already calibrated independently for ${calibrated.readingMinutes} min and this reader's pace) OR keep the goal time-based.`
    : `Set target_pages to null and keep the goal cleanly time-based (${calibrated.readingMinutes} minutes).`;

  const feedbackNote = safePrevFeedback ? PREVIOUS_FEEDBACK_NOTES[safePrevFeedback] : "";

  const spotClause = stoppingSpot.trim()
    ? `starting from "${stoppingSpot.trim()}"`
    : "picking up wherever the reader left off";

  const system = [
    "You are Saar, a warm reading companion for adults in India reading fiction and non-fiction for pleasure, personal interest, and self-improvement.",
    "You are NOT an academic tutor or exam-prep coach.",
    useSemantic ? focusNote : `Reader difficulty profile: primary="${category}", trigger="${profile.trigger}", secondary=${JSON.stringify(profile.secondary)}. ${focusNote}`,
    feedbackNote,
    pageInstruction,
    `The reader chose EXACTLY ${calibrated.readingMinutes} minutes today. Do NOT change this duration.`,
    "Keep reading time focused on reading itself — optional notes or reflections happen separately afterwards.",
    "Do NOT increase or decrease page count simply because the reader reported multiple difficulties.",
    `Write do_this as ONE simple, natural, warm invitation (MAX 22 words) using ${calibrated.readingMinutes} minutes (say "for ${calibrated.readingMinutes} minutes", NOT "for exactly ${calibrated.readingMinutes} minutes"), ${spotClause}. Refer to "the book", "the chapter", or "these pages" — do NOT assume every book is a "story" (it may be non-fiction).`,
    multiContextVocab
      ? "Write if_stuck (MAX 42 words) covering BOTH the historical/background context gap (via optional Ask Saar explanations) AND a separate optional list of difficult English words (via Ask Saar whenever needed). Avoid generic 'no need to rush' or 'enjoy reading' filler."
      : hasContextGap
        ? "Write if_stuck (MAX 26 words) reassuring them they don't need to know every background reference upfront and offering Ask Saar for simple context when needed. Avoid generic 'enjoy reading' filler."
        : hasConceptGap
          ? "Write if_stuck (MAX 38 words) reassuring them they don't need specialist training, offering plain-language Ask Saar explanations with relatable examples when a concept feels complex, and mentioning an optional list of unfamiliar terms. Do NOT mention historical references."
          : category === "other" && !useSemantic
            ? "Write if_stuck as ONE optional, supportive tip (MAX 16 words) that complements do_this without repeating it."
            : "Write if_stuck as ONE optional, practical, supportive tip tailored to this difficulty (MAX 18 words) that complements do_this WITHOUT repeating it. Avoid generic 'enjoy reading' advice.",
    "Write problem_line in MAX 12 warm words.",
    `Write done_when in MAX 10 words stating when to stop using their exact ${calibrated.readingMinutes} minutes or which part of the book.`,
    'Avoid filler/vague words: "continue", "keep reading", "comfort", "window", "ease back in".',
    "STRICTLY FORBIDDEN: Never suggest skipping words/paragraphs, jumping to summaries, reading only first sentences, rereading opening paragraphs, stopping at an exact line, memorising, analysing, summarising, studying, or looking up words in a dictionary.",
    "NEVER advise switching to or opening another book unless the reader explicitly asked to reconsider their current book.",
    "NEVER invent specific page numbers, chapter numbers, chapter endings, line numbers, plot details, characters, or book content.",
    "NEVER cite studies, authors, psychologists, or web sources.",
    "If eye strain/headaches/health are mentioned, gently suggest seeing a doctor.",
    "ONLY set distress=true for explicit self-harm, suicidal thoughts, or severe personal crisis.",
    `Respond with ONLY valid JSON: {"difficulty_category":"${category}","problem_line":"...","do_this":"...","if_stuck":"...","done_when":"...","target_pages":${calibrated.targetPages ?? "null"},"hard_language":${category === "hard_language"},"distress":false}`,
    isRetry ? `IMPORTANT RETRY (${retryReason || "fix required"}): Fix the flagged issue and follow every rule above strictly.` : "",
  ].filter(Boolean).join(" ");

  const user = JSON.stringify({
    book: title || "your book",
    where: stoppingSpot || "where you left off",
    minutesToday: calibrated.readingMinutes,
    problem: problem || "getting back into my book",
    ...(readerHistory && typeof readerHistory === "object" ? { readerHistory } : {}),
  });

  return { system, user, category, profile, calibrated };
}

export function parseCoachJson(
  rawText,
  {
    timeToday = 5,
    category = "other",
    readerHistory = null,
    stoppingSpot = "",
    pacePreference = DEFAULT_PACE_PREFERENCE,
    defaultRate = null,
  } = {}
) {
  const cleaned = String(rawText ?? "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return { valid: false, missing: ["json"], error: "invalid_json", data: null };
  }

  const distress = Boolean(parsed?.distress);
  if (distress) {
    return {
      valid: true,
      missing: [],
      error: null,
      data: {
        difficulty_category: category,
        problem_line: String(parsed?.problem_line ?? "").trim(),
        do_this: "",
        if_stuck: "",
        done_when: "",
        target_pages: null,
        hard_language: false,
        distress: true,
      },
    };
  }

  const missing = REQUIRED_FIELDS.filter(
    (f) => typeof parsed?.[f] !== "string" || !parsed[f].trim()
  );
  if (missing.length > 0) {
    return { valid: false, missing, error: `missing_fields:${missing.join(",")}`, data: null };
  }

  const resolvedCategory = DIFFICULTY_CATEGORIES.includes(parsed?.difficulty_category)
    ? parsed.difficulty_category
    : category;
  const calibrated = computeIndependentGoalTarget({
    timeToday,
    category: resolvedCategory,
    readerHistory,
    stoppingSpot,
    pacePreference,
    defaultRate,
  });

  const targetPages =
    calibrated.targetPages === null
      ? null
      : clampTargetPages(parsed?.target_pages, timeToday, {
          category: resolvedCategory,
          readerHistory,
          pacePreference,
          defaultRate,
        }) ?? calibrated.targetPages;

  return {
    valid: true,
    missing: [],
    error: null,
    data: {
      difficulty_category: resolvedCategory,
      problem_line: parsed.problem_line.trim(),
      do_this: targetPages ? alignDoThisPageCount(parsed.do_this.trim(), targetPages) : parsed.do_this.trim(),
      if_stuck: parsed.if_stuck.trim(),
      done_when: parsed.done_when.trim(),
      target_pages: targetPages,
      hard_language: Boolean(parsed?.hard_language) || resolvedCategory === "hard_language",
      distress: false,
    },
  };
}

export function findDurationMismatch({ timeToday, data = null }) {
  if (!data) return null;
  const expected = Math.round(Number(timeToday));
  if (!Number.isFinite(expected) || expected <= 0) return null;
  const text = `${data.do_this || ""} ${data.done_when || ""}`;
  const matches = [...text.matchAll(/\b(\d+)\s*(?:[- ]?min(?:utes?)?)\b/gi)];
  for (const m of matches) {
    const found = Number(m[1]);
    if (Number.isFinite(found) && found > 0 && found !== expected) {
      return `duration_mismatch:${found}!=${expected}`;
    }
  }
  return null;
}

const GENERIC_FOCUS_TIP_PATTERN =
  /\b(mind\s+wanders?|mind\s+drifts?|rest\s+your\s+eyes|close\s+your\s+eyes|return\s+to\s+the\s+next\s+sentence|back\s+to\s+the\s+next\s+sentence|refocus|lose\s+focus|drifts?\s+off|zoning\s+out|attention\s+drifts?)\b/i;

const FOCUS_OR_EYE_SIGNAL_PATTERN =
  /\b(focus|distract\w*|phone|mobile|reel|short|scroll\w*|notif\w*|instagram|youtube|social\s+media|concentrat\w*|wanders?|attention|sleepy|tired|eye\s*strain|eyes?\s+hurt|headache)\b/i;

const NON_FOCUS_BARRIERS = new Set([
  "overwhelmed",
  "hard_language",
  "lack_of_time",
  "losing_interest",
  "book_switching",
  "not_returning",
]);

/**
 * Deterministic guard against semantic drift in `if_stuck` — e.g. advising a reader
 * who feels overwhelmed by book length (or blocked by difficult concepts) to
 * "rest your eyes when your mind wanders". Allows focus tips when the reader
 * actually reported focus, distraction, fatigue, or eye strain (including in
 * multi-barrier causal sequences).
 */
const GENERIC_ENCOURAGEMENT_PATTERN =
  /^\s*(?:no\s+need\s+to\s+rush[.,!\s]*)?(?:enjoy\s+the\s+reading|read\s+at\s+your\s+own\s+pace|take\s+it\s+slowly|just\s+enjoy)[.!,\s]*(?:at\s+your\s+own\s+pace[.!,\s]*)?$/i;

export function findBarrierMismatchTip({ category, problem = "", data = null, semanticProfile = null }) {
  if (!data) return null;
  const tip = String(data.if_stuck || "").trim();
  if (!tip) return null;

  const { hasContextGap, hasVocabGap, hasConceptGap } = detectContextAndVocabSignals({
    problem,
    semanticProfile,
  });

  // Never allow historical-context advice to leak into non-historical problems
  if (!hasContextGap && LEAKED_HISTORICAL_TIP_PATTERN.test(tip)) {
    return "barrier_tip_mismatch:leaked_historical_context";
  }

  if (hasContextGap) {
    const mentionsContext = /\b(historical|history|background|context|reference|event|era|setting)\b/i.test(tip);
    const mentionsVocab = /\b(vocab(?:ulary)?|words?|english|meaning|term|phrasing)\b/i.test(tip);
    if (GENERIC_ENCOURAGEMENT_PATTERN.test(tip)) {
      return hasVocabGap ? "barrier_tip_mismatch:context_and_vocab" : "barrier_tip_mismatch:context_gap";
    }
    if (hasVocabGap && (!mentionsContext || !mentionsVocab)) {
      return "barrier_tip_mismatch:context_and_vocab";
    }
    if (!hasVocabGap && !mentionsContext) {
      return "barrier_tip_mismatch:context_gap";
    }
  } else if (hasConceptGap) {
    if (GENERIC_ENCOURAGEMENT_PATTERN.test(tip)) {
      return "barrier_tip_mismatch:concept_gap";
    }
  }

  if (!NON_FOCUS_BARRIERS.has(category)) return null;
  if (!GENERIC_FOCUS_TIP_PATTERN.test(tip)) return null;

  const readerSignals = [
    problem,
    semanticProfile?.primary_barrier || "",
    semanticProfile?.underlying_trigger || "",
    ...(Array.isArray(semanticProfile?.secondary_barriers) ? semanticProfile.secondary_barriers : []),
    ...(Array.isArray(semanticProfile?.causal_sequence) ? semanticProfile.causal_sequence : []),
  ].join(" ");

  if (FOCUS_OR_EYE_SIGNAL_PATTERN.test(readerSignals)) return null;
  return `barrier_tip_mismatch:${category}`;
}

function runDeterministicChecks({ category, problem, data, timeToday, semanticProfile = null }) {
  const contradiction = findContradiction({
    category,
    problem,
    data,
    reconsiderBookRequested: semanticProfile?.is_semantic ? semanticProfile.reconsider_book_requested : null,
    primaryBarrier: semanticProfile?.is_semantic ? semanticProfile.primary_barrier : "",
  });
  if (contradiction) return contradiction;
  const academic = findAcademicOrInterruptingInstruction(data);
  if (academic) return academic;
  const durationErr = findDurationMismatch({ timeToday, data });
  if (durationErr) return durationErr;
  const mismatchTip = findBarrierMismatchTip({ category, problem, data, semanticProfile });
  if (mismatchTip) return mismatchTip;
  return null;
}

async function singleAttempt({
  title,
  stoppingSpot,
  timeToday,
  problem,
  readerHistory,
  pacePreference,
  defaultRate,
  semanticProfile,
  previousFeedback,
  isRetry,
  retryReason,
  model,
  apiKey,
  fetchImpl,
}) {
  const { system, user, category, profile, calibrated } = buildRestartCoachPrompt({
    title,
    stoppingSpot,
    timeToday,
    problem,
    readerHistory,
    pacePreference,
    defaultRate,
    semanticProfile,
    previousFeedback,
    isRetry,
    retryReason,
  });
  const startMs = Date.now();
  const res = await fetchImpl(SARVAM_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      model,
      max_tokens: 280,
      temperature: 0.25,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  const elapsedMs = Date.now() - startMs;
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Sarvam coach HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }
  const data = await res.json();
  const rawContent = data?.choices?.[0]?.message?.content ?? "";
  const usage = data?.usage ?? { prompt_tokens: 0, completion_tokens: 0 };
  const parsed = parseCoachJson(rawContent, {
    timeToday,
    category,
    readerHistory,
    stoppingSpot,
    pacePreference,
    defaultRate,
  });
  const ruleFailure = parsed.valid
    ? runDeterministicChecks({
        category: parsed.data.difficulty_category,
        problem,
        data: parsed.data,
        timeToday: calibrated.readingMinutes,
        semanticProfile,
      })
    : null;

  return {
    ...parsed,
    deterministicValid: parsed.valid && !ruleFailure,
    ruleFailure,
    category,
    profile,
    calibrated,
    elapsedMs,
    promptTokens: usage.prompt_tokens ?? 0,
    completionTokens: usage.completion_tokens ?? 0,
    rawContent,
  };
}

/**
 * Generates and evaluates a leisure-reading daily goal:
 * 1. Independent reading-time calibration (never relies on Prism for page math).
 * 2. Generate via Sarvam 105B conversations + deterministic validation.
 * 3. Evaluate via Sarvam Prism (`/v2/systemone`).
 * 4. If Prism fails OR deterministic check fails -> retry generator ONCE with failed criteria.
 * 5. If Prism is unavailable/times out:
 *    - If draft passed deterministic checks -> return it with safe warm optional tip!
 *    - If draft failed deterministic checks -> return safe warm leisure fallback!
 * 6. If both attempts fail Prism -> return safe warm leisure fallback!
 */
export async function callRestartCoach({
  title = "",
  stoppingSpot = "",
  timeToday,
  problem = "",
  readerHistory = null,
  pacePreference = DEFAULT_PACE_PREFERENCE,
  defaultRate = null,
  semanticProfile = null,
  previousFeedback = null,
  model = DEFAULT_RESTART_MODEL,
  apiKey = process.env.SARVAM_API_KEY,
  fetchImpl = fetch,
  prismEvaluator = evaluateGoalWithPrism,
}) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY.");
  const mins = Number(timeToday);
  if (!mins || !Number.isFinite(mins)) {
    throw new Error("timeToday is required before calling the restart coach.");
  }

  let totalPrompt = 0;
  let totalCompletion = 0;
  let totalPrismInput = 0;
  let totalElapsed = 0;
  const prismAttempts = [];

  const evalWithPrism = async (candidate, attemptNumber) => {
    const state = {
      bookTitle: title || "your book",
      stoppingSpot: stoppingSpot || "where you left off",
      minutesToday: candidate.calibrated?.readingMinutes ?? mins,
      calibratedTargetPages: candidate.calibrated?.targetPages ?? null,
      targetSource: candidate.calibrated?.paceSource ?? "time_only",
      pacePreference: candidate.calibrated?.pacePreference ?? normalizePacePreference(pacePreference),
      readerProblem: problem || "getting back into my book",
      difficultyProfile: {
        primary: candidate.profile?.primary ?? candidate.category,
        trigger: candidate.profile?.trigger ?? candidate.category,
        secondary: candidate.profile?.secondary ?? [],
        pattern: candidate.profile?.pattern ?? null,
      },
      ...(semanticProfile?.is_semantic
        ? {
            semanticInterpretation: {
              input_kind: semanticProfile.input_kind,
              primary_barrier: semanticProfile.primary_barrier,
              underlying_trigger: semanticProfile.underlying_trigger,
              secondary_barriers: semanticProfile.secondary_barriers,
              causal_sequence: semanticProfile.causal_sequence,
              emotional_context: semanticProfile.emotional_context,
            },
          }
        : {}),
      ...(readerHistory && typeof readerHistory === "object" ? { readerHistory } : {}),
      generatedGoal: {
        problem_line: candidate.data.problem_line,
        do_this: candidate.data.do_this,
        if_stuck: candidate.data.if_stuck,
        done_when: candidate.data.done_when,
        target_pages: candidate.data.target_pages,
      },
    };
    const ev = await prismEvaluator({ state, apiKey, fetchImpl });
    totalPrismInput += ev.inputTokens || 0;
    prismAttempts.push({
      attempt: attemptNumber,
      available: Boolean(ev.available),
      pass: Boolean(ev.pass),
      failedCriteria: Array.isArray(ev.failedCriteria) ? ev.failedCriteria : [],
      scores: ev.scores ?? {},
      elapsedMs: ev.elapsedMs ?? 0,
      inputTokens: ev.inputTokens ?? 0,
      ...(ev.error ? { error: ev.error } : {}),
    });
    return ev;
  };

  // Attempt 1
  const first = await singleAttempt({
    title,
    stoppingSpot,
    timeToday: mins,
    problem,
    readerHistory,
    pacePreference,
    defaultRate,
    semanticProfile,
    previousFeedback,
    isRetry: false,
    retryReason: "",
    model,
    apiKey,
    fetchImpl,
  });
  totalPrompt += first.promptTokens;
  totalCompletion += first.completionTokens;
  totalElapsed += first.elapsedMs;

  if (first.valid && first.data.distress) {
    return {
      ...first,
      retried: false,
      model,
      prism: { available: false, skipped: true, pass: true, failedCriteria: [], scores: {} },
      prismInputTokens: 0,
    };
  }

  let retryReason = first.ruleFailure || first.error || "";
  if (first.deterministicValid) {
    const ev1 = await evalWithPrism(first, 1);
    if (!ev1.available) {
      // Modification 1: Prism unavailable -> keep deterministically valid goal with safe optional tip!
      return {
        valid: true,
        data: {
          ...first.data,
          trigger_category: first.profile?.trigger ?? first.category,
          secondary_categories: first.profile?.secondary ?? [],
          if_stuck: SAFE_OPTIONAL_TIPS[first.data.difficulty_category] || SAFE_OPTIONAL_TIPS.other,
        },
        source: "generated_prism_unavailable",
        prism_approved: false,
        retried: false,
        model,
        fallback: false,
        prism: ev1,
        prismAttempts,
        promptTokens: totalPrompt,
        completionTokens: totalCompletion,
        prismInputTokens: totalPrismInput,
        elapsedMs: totalElapsed + (ev1.elapsedMs || 0),
      };
    }
    if (ev1.pass) {
      return {
        valid: true,
        data: {
          ...first.data,
          trigger_category: first.profile?.trigger ?? first.category,
          secondary_categories: first.profile?.secondary ?? [],
        },
        source: "generated_prism_approved",
        prism_approved: true,
        retried: false,
        model,
        fallback: false,
        prism: ev1,
        prismAttempts,
        promptTokens: totalPrompt,
        completionTokens: totalCompletion,
        prismInputTokens: totalPrismInput,
        elapsedMs: totalElapsed + (ev1.elapsedMs || 0),
      };
    }
    retryReason = `prism_failed:${ev1.failedCriteria.join(",")}`;
  }

  // Attempt 2 (retry once with exact failed criteria)
  const second = await singleAttempt({
    title,
    stoppingSpot,
    timeToday: mins,
    problem,
    readerHistory,
    pacePreference,
    defaultRate,
    semanticProfile,
    previousFeedback,
    isRetry: true,
    retryReason,
    model,
    apiKey,
    fetchImpl,
  });
  totalPrompt += second.promptTokens;
  totalCompletion += second.completionTokens;
  totalElapsed += second.elapsedMs;

  if (second.valid && second.data.distress) {
    return {
      ...second,
      retried: true,
      model,
      prism: { available: false, skipped: true, pass: true, failedCriteria: [], scores: {} },
      prismInputTokens: totalPrismInput,
    };
  }

  if (second.deterministicValid) {
    const ev2 = await evalWithPrism(second, 2);
    if (!ev2.available) {
      return {
        valid: true,
        data: {
          ...second.data,
          trigger_category: second.profile?.trigger ?? second.category,
          secondary_categories: second.profile?.secondary ?? [],
          if_stuck: SAFE_OPTIONAL_TIPS[second.data.difficulty_category] || SAFE_OPTIONAL_TIPS.other,
        },
        source: "generated_prism_unavailable",
        prism_approved: false,
        retried: true,
        model,
        fallback: false,
        prism: ev2,
        prismAttempts,
        promptTokens: totalPrompt,
        completionTokens: totalCompletion,
        prismInputTokens: totalPrismInput,
        elapsedMs: totalElapsed + (ev2.elapsedMs || 0),
      };
    }
    if (ev2.pass) {
      return {
        valid: true,
        data: {
          ...second.data,
          trigger_category: second.profile?.trigger ?? second.category,
          secondary_categories: second.profile?.secondary ?? [],
        },
        source: "generated_prism_approved",
        prism_approved: true,
        retried: true,
        model,
        fallback: false,
        prism: ev2,
        prismAttempts,
        promptTokens: totalPrompt,
        completionTokens: totalCompletion,
        prismInputTokens: totalPrismInput,
        elapsedMs: totalElapsed + (ev2.elapsedMs || 0),
      };
    }
    // Failed Prism twice -> safe warm leisure fallback
    return {
      valid: true,
      data: makeWarmLeisureFallback({
        title,
        stoppingSpot,
        timeToday: mins,
        category: second.category,
        targetPages: second.calibrated.targetPages,
        secondary: second.profile?.secondary ?? [],
        pattern: second.profile?.pattern ?? null,
        problem,
        semanticProfile,
      }),
      source: "deterministic_fallback",
      prism_approved: false,
      retried: true,
      model,
      fallback: true,
      fallbackReason: `prism_failed_twice:${ev2.failedCriteria.join(",")}`,
      prism: ev2,
      prismAttempts,
      promptTokens: totalPrompt,
      completionTokens: totalCompletion,
      prismInputTokens: totalPrismInput,
      elapsedMs: totalElapsed + (ev2.elapsedMs || 0),
    };
  }

  // Deterministic checks failed twice -> safe warm leisure fallback
  return {
    valid: true,
    data: makeWarmLeisureFallback({
      title,
      stoppingSpot,
      timeToday: mins,
      category: second.category,
      targetPages: second.calibrated.targetPages,
      secondary: second.profile?.secondary ?? [],
      pattern: second.profile?.pattern ?? null,
      problem,
      semanticProfile,
    }),
    source: "deterministic_fallback",
    prism_approved: false,
    retried: true,
    model,
    fallback: true,
    fallbackReason: second.ruleFailure || second.error || "invalid_twice",
    prism: { available: false, pass: false, failedCriteria: [], scores: {} },
    prismAttempts,
    promptTokens: totalPrompt,
    completionTokens: totalCompletion,
    prismInputTokens: totalPrismInput,
    elapsedMs: totalElapsed,
  };
}
