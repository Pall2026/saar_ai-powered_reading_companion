/**
 * Curated Reading-Psychology & Learning-Science Knowledge Base (RAG — Option A).
 * Evidence-based strategies from trusted psychologists, universities, and educators.
 * Used to ground Sarvam's restart coach answers so suggestions are research-backed,
 * never generic filler.
 */
import { embedTexts, formatQueryForEmbedding } from "./embeddings.mjs";

export const READING_STRATEGIES = [
  {
    id: "tiny_behavior",
    title: "Tiny Habits (Start Ridiculously Small)",
    source: "BJ Fogg, Stanford Behavior Design Lab",
    sourceUrl: "https://behaviordesign.stanford.edu/",
    bestFor: "overwhelmed, low motivation, procrastination, tired, busy, can't start, putting it off",
    guidance:
      "Shrink the action until it feels effortless (one paragraph or two lines). Consistency builds identity before volume does.",
  },
  {
    id: "implementation_intention",
    title: "If-Then Planning (Implementation Intentions)",
    source: "Peter Gollwitzer, NYU Psychology",
    sourceUrl: "https://www.apa.org/science/about/psa/2018/05/goals-intentions",
    bestFor: "forget to read, no routine, busy schedule, inconsistent, keep missing days, time management",
    guidance:
      "Tie reading to an existing daily cue: 'After I finish [habit], I will read [tiny amount] at [place].' Specific cues dramatically increase follow-through.",
  },
  {
    id: "stimulus_control",
    title: "Environment Design (Remove Phone Friction)",
    source: "American Psychological Association (Attention & Habits)",
    sourceUrl: "https://www.apa.org/",
    bestFor: "phone distractions, scrolling, notifications, can't focus, noisy room, easily distracted",
    guidance:
      "Move the distracting trigger out of reach (phone face down or in another room) before opening the book. Designing the environment beats willpower.",
  },
  {
    id: "chunking_scaffolding",
    title: "Chunking & Micro-Goals",
    source: "Harvard Graduate School of Education",
    sourceUrl: "https://www.gse.harvard.edu/",
    bestFor: "thick book, too long, intimidates me, dense chapters, feels endless, losing momentum",
    guidance:
      "Break a long chapter into short visual checkpoints (1–2 pages or one subheading) so working memory stays calm and progress feels immediate.",
  },
  {
    id: "read_aloud_fluency",
    title: "Slow Read-Aloud & Phrase Pausing",
    source: "Reading Rockets (WETA Public Media)",
    sourceUrl: "https://www.readingrockets.org/",
    bestFor: "hard English, difficult language, complex sentences, slow reading, vocabulary trouble",
    guidance:
      "Read tricky sentences slowly aloud or in short phrase chunks, focusing on the main verb and who is acting before worrying about every word.",
  },
  {
    id: "skip_and_context",
    title: "Context-First Reading (Don't Stop at Every Word)",
    source: "University of Oxford / Applied Linguistics Research",
    sourceUrl: "https://www.readingrockets.org/",
    bestFor: "vocabulary, unfamiliar words, dictionary fatigue, English feels hard, translating every word",
    guidance:
      "Skip a hard word once and finish the sentence to catch its meaning from context. Only look up words that block the main idea — or ask Saar.",
  },
  {
    id: "quick_recap_anchor",
    title: "Two-Line Recap Anchor",
    source: "Roediger & Karpicke (Retrieval Practice)",
    sourceUrl: "https://www.retrievalpractice.org/",
    bestFor: "forgot the plot, forgot characters, long break, lost track, resuming after weeks or months",
    guidance:
      "Before reading new pages, skim the last paragraph or name in one line who is doing what. Re-anchoring prevents the confusion that makes people quit.",
  },
  {
    id: "self_questioning",
    title: "Active Self-Questioning",
    source: "National Reading Panel / Reading Comprehension Research",
    sourceUrl: "https://www.readingrockets.org/",
    bestFor: "eyes glazing over, mind wandering, reading without understanding, rereading same line, zoning out",
    guidance:
      "Turn the next heading or paragraph into one simple question ('What is this person trying to say?'). Reading to answer a question keeps attention locked in.",
  },
  {
    id: "dual_coding_notes",
    title: "Margin One-Word Summary",
    source: "Allan Paivio / Learning Scientists",
    sourceUrl: "https://www.learningscientists.org/",
    bestFor: "forgetting what I read, dense non-fiction, hard ideas, studying, can't remember details",
    guidance:
      "After each page, jot one short keyword or mental picture of the main idea. Active recall beats passive highlighting for retention.",
  },
  {
    id: "energy_matching",
    title: "Energy & Circadian Matching",
    source: "APA Sleep & Cognitive Fatigue Guidance",
    sourceUrl: "https://www.apa.org/",
    bestFor: "sleepy, tired after work, headaches, heavy eyes, falling asleep while reading, exhausted",
    guidance:
      "Stop reading right when eyes feel heavy instead of forcing pages. Move reading to a slightly brighter, earlier pocket of energy (like morning tea).",
  },
  {
    id: "permission_to_skim",
    title: "Strategic Skimming & Slow-Spot Reset",
    source: "Mortimer Adler (How to Read a Book) & Purdue OWL",
    sourceUrl: "https://owl.purdue.edu/",
    bestFor: "boring chapter, slow start, lost interest, dragging middle, feels like a chore",
    guidance:
      "Read the first sentence of each paragraph through a slow section to rediscover the thread — momentum matters more than reading every filler word.",
  },
  {
    id: "timebox_stop_high",
    title: "Fixed Short Timebox (Stop While It Feels Good)",
    source: "Behavioral Economics / Zeigarnik Effect",
    sourceUrl: "https://www.apa.org/",
    bestFor: "perfectionism, all-or-nothing thinking, guilt, pressure to finish a whole chapter, comparing speed",
    guidance:
      "Set a strict short timer and stop even mid-sentence when it rings. Ending before exhaustion leaves curiosity alive for tomorrow.",
  },
  {
    id: "social_noise_buffer",
    title: "Micro-Focus Bubble for Noisy Spaces",
    source: "Cognitive Load & Selective Attention Research",
    sourceUrl: "https://www.learningscientists.org/",
    bestFor: "noisy house, hostel, roommates, commute, metro, crowded place, interruptions",
    guidance:
      "Trace your finger under the line you're reading or use soft ambient sound/earplugs to shrink visual and auditory load in busy spaces.",
  },
  {
    id: "emotional_distance",
    title: "Gentle Pacing for Heavy Topics",
    source: "Trauma-Informed Reading & Emotional Regulation Practice",
    sourceUrl: "https://www.apa.org/",
    bestFor: "sad, emotional, heavy theme, anxious, stressed, overwhelming feelings, grief",
    guidance:
      "Keep sessions brief and grounded, pause after intense scenes, and stop without guilt if your mind needs a calmer break today.",
  },
  {
    id: "format_switch",
    title: "Low-Friction Starting Ritual",
    source: "James Clear (Atomic Habits — Two-Minute Rule)",
    sourceUrl: "https://jamesclear.com/two-minute-rule",
    bestFor: "can't pick up the book, inertia, haven't opened it in months, feel stuck, dread starting",
    guidance:
      "Make the ritual just opening the book to your bookmark and reading two lines — starting is the hardest friction point.",
  },
];

let cachedStrategyVectors = null;

function cosineSimilarity(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function lexicalScore(query, strategy) {
  const words = String(query || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  if (words.length === 0) return 0;
  const haystack = `${strategy.title} ${strategy.bestFor} ${strategy.guidance}`.toLowerCase();
  let hits = 0;
  for (const w of words) {
    if (haystack.includes(w)) hits += 1;
  }
  return hits;
}

/**
 * Pure lexical fallback retrieval (used in tests or if embedding call fails).
 */
export function retrieveStrategiesLexical(problem, topK = 2) {
  const scored = READING_STRATEGIES.map((s) => ({
    strategy: s,
    score: lexicalScore(problem, s),
  }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return [READING_STRATEGIES[0], READING_STRATEGIES[14]].slice(0, topK);
  }
  return scored.slice(0, topK).map((item) => item.strategy);
}

/**
 * Semantic RAG retrieval using Sarvam embeddinggemma-2 (768-dim).
 * Strategy embeddings are cached in memory once per server process (~150 tokens total).
 * Falls back cleanly to lexical matching if embeddings fail or API key is missing.
 */
export async function retrieveRelevantStrategies(
  problem,
  { topK = 2, apiKey = process.env.SARVAM_API_KEY } = {}
) {
  const cleanProblem = String(problem || "").trim();
  if (!cleanProblem) {
    return {
      strategies: [READING_STRATEGIES[0], READING_STRATEGIES[14]].slice(0, topK),
      method: "default",
      promptTokens: 0,
    };
  }

  if (!apiKey) {
    return {
      strategies: retrieveStrategiesLexical(cleanProblem, topK),
      method: "lexical",
      promptTokens: 0,
    };
  }

  try {
    let promptTokens = 0;
    if (!cachedStrategyVectors) {
      const docs = READING_STRATEGIES.map(
        (s) => `title: ${s.title} | text: Best for ${s.bestFor}. ${s.guidance}`
      );
      const docEmb = await embedTexts(docs, { apiKey });
      cachedStrategyVectors = docEmb.vectors;
      promptTokens += docEmb.promptTokens;
    }

    const qEmb = await embedTexts([formatQueryForEmbedding(cleanProblem)], { apiKey });
    promptTokens += qEmb.promptTokens;
    const qVec = qEmb.vectors[0];

    const ranked = READING_STRATEGIES.map((s, idx) => ({
      strategy: s,
      score: cosineSimilarity(qVec, cachedStrategyVectors[idx]),
    })).sort((a, b) => b.score - a.score);

    return {
      strategies: ranked.slice(0, topK).map((r) => r.strategy),
      method: "vector",
      promptTokens,
    };
  } catch {
    return {
      strategies: retrieveStrategiesLexical(cleanProblem, topK),
      method: "lexical_fallback",
      promptTokens: 0,
    };
  }
}
