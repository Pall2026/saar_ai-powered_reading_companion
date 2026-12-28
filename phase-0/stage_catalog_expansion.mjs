/**
 * Read-only metadata staging script for Saar Priority 1–4 catalogue expansion.
 * - Fetches verified bibliographic & synopsis metadata from Open Library and Wikipedia.
 * - Checks for duplicates against the existing 154-book catalogue backup.
 * - Explicitly marks missing fields as null (never fabricates).
 * - Does NOT write to Postgres and does NOT generate embeddings.
 */
import fs from "node:fs";
import path from "node:path";

const UA =
  process.env.OPEN_LIBRARY_USER_AGENT ||
  "SaarReadingCompanion/0.1 (catalog-metadata-staging; contact: team@saar.local)";

const CANDIDATES = [
  // Priority 1: Espionage, spy fiction & counter-terrorism
  {
    priority: 1,
    gap_category: "espionage_spy_counter_terrorism",
    title: "The Spy Who Came in from the Cold",
    author: "John le Carré",
    primary_genre: "thriller",
    subgenre: "Cold War espionage fiction",
    core_theme: "espionage and moral ambiguity in intelligence work",
    secondary_themes: ["betrayal", "Cold War intrigue", "double agents", "sacrifice"],
    narrative_premise: "A burnt-out British intelligence officer takes on one final covert assignment in East Germany, posing as a defector.",
    emotional_tone: "tense, bleak, suspenseful",
    content_warnings: ["violence", "death", "betrayal"],
    thematic_fit_review: "TRUE SPY FICTION — classic undercover intelligence operation and double-agent tradecraft (not a domestic psychological thriller).",
  },
  {
    priority: 1,
    gap_category: "espionage_spy_counter_terrorism",
    title: "Tinker Tailor Soldier Spy",
    author: "John le Carré",
    primary_genre: "thriller",
    subgenre: "espionage intelligence thriller",
    core_theme: "espionage, mole-hunting, and counter-intelligence",
    secondary_themes: ["loyalty", "betrayal", "institutional paranoia", "Cold War"],
    narrative_premise: "Retired spymaster George Smiley is recalled to uncover a Soviet double agent hidden at the top of British intelligence.",
    emotional_tone: "methodical, taut, atmospheric",
    content_warnings: ["violence", "death", "betrayal"],
    thematic_fit_review: "TRUE SPY FICTION — pure counter-intelligence investigation inside an agency.",
  },
  {
    priority: 1,
    gap_category: "espionage_spy_counter_terrorism",
    title: "The Day of the Jackal",
    author: "Frederick Forsyth",
    primary_genre: "thriller",
    subgenre: "espionage and assassination thriller",
    core_theme: "counter-terrorism and manhunt against a covert assassin",
    secondary_themes: ["cat-and-mouse chase", "intelligence work", "political violence"],
    narrative_premise: "A French detective leads a frantic covert manhunt to stop an anonymous professional assassin hired to kill President Charles de Gaulle.",
    emotional_tone: "gripping, urgent, procedural",
    content_warnings: ["violence", "murder", "assassination"],
    thematic_fit_review: "TRUE COUNTER-TERRORISM / ASSASSINATION MANHUNT — high-stakes operational pursuit, not domestic suspense.",
  },
  {
    priority: 1,
    gap_category: "espionage_spy_counter_terrorism",
    title: "The Bourne Identity",
    author: "Robert Ludlum",
    primary_genre: "thriller",
    subgenre: "espionage action thriller",
    core_theme: "covert operations, secret agents, and identity",
    secondary_themes: ["amnesia", "espionage", "assassins", "survival"],
    narrative_premise: "A man pulled from the sea with bullet wounds and no memory discovers he has the skills of a lethal covert operative and is hunted by killers.",
    emotional_tone: "fast-paced, tense, action-driven",
    content_warnings: ["violence", "death", "gunfire"],
    thematic_fit_review: "TRUE SPY ACTION THRILLER — covert operative premise and espionage chase.",
  },
  {
    priority: 1,
    gap_category: "espionage_spy_counter_terrorism",
    title: "I Am Pilgrim",
    author: "Terry Hayes",
    primary_genre: "thriller",
    subgenre: "counter-terrorism espionage thriller",
    core_theme: "counter-terrorism and global intelligence",
    secondary_themes: ["bioterrorism", "forensics", "covert investigation", "global chase"],
    narrative_premise: "A retired intelligence operative is pulled back in to stop a sophisticated global terrorist plot before a deadly pathogen is unleashed.",
    emotional_tone: "intense, sprawling, urgent",
    content_warnings: ["violence", "terrorism", "graphic crime scenes"],
    thematic_fit_review: "TRUE COUNTER-TERRORISM THRILLER — direct thematic match to counter-terrorism and intelligence ops.",
  },
  {
    priority: 1,
    gap_category: "espionage_spy_counter_terrorism",
    title: "Red Sparrow",
    author: "Jason Matthews",
    primary_genre: "thriller",
    subgenre: "modern espionage spy thriller",
    core_theme: "espionage, undercover seduction, and CIA-Russian intelligence",
    secondary_themes: ["double agents", "loyalty", "tradecraft", "betrayal"],
    narrative_premise: "A Russian intelligence officer trained at Sparrow School crosses paths with a veteran CIA handler, igniting a dangerous game of espionage.",
    emotional_tone: "tense, sleek, high-stakes",
    content_warnings: ["violence", "torture", "sexual coercion"],
    thematic_fit_review: "TRUE MODERN SPY FICTION — authentic intelligence agency tradecraft.",
  },
  {
    priority: 1,
    gap_category: "espionage_spy_counter_terrorism",
    title: "The Night Manager",
    author: "John le Carré",
    primary_genre: "thriller",
    subgenre: "undercover infiltration espionage thriller",
    core_theme: "undercover infiltration and arms trafficking intelligence",
    secondary_themes: ["revenge", "covert ops", "corruption", "risk"],
    narrative_premise: "A former soldier working as a luxury hotel night manager is recruited by intelligence to infiltrate the inner circle of an international arms dealer.",
    emotional_tone: "tense, suspenseful, atmospheric",
    content_warnings: ["violence", "death", "arms trafficking"],
    thematic_fit_review: "TRUE UNDERCOVER INFILTRATION — strongest direct parallel to infiltrating a hostile network.",
  },
  {
    priority: 1,
    gap_category: "espionage_spy_counter_terrorism",
    title: "Eye of the Needle",
    author: "Ken Follett",
    primary_genre: "thriller",
    subgenre: "wartime espionage thriller",
    core_theme: "wartime espionage and undercover survival",
    secondary_themes: ["World War II", "double identity", "cat-and-mouse chase"],
    narrative_premise: "A ruthless German spy operating undercover in Britain discovers the Allies' D-Day deception and races to deliver the secret to Berlin.",
    emotional_tone: "tense, fast-paced, suspenseful",
    content_warnings: ["violence", "murder", "wartime tension"],
    thematic_fit_review: "TRUE SPY FICTION — bridges espionage and WWII military intelligence.",
  },
  {
    priority: 1,
    gap_category: "espionage_spy_counter_terrorism",
    title: "The Spy and the Traitor",
    author: "Ben Macintyre",
    primary_genre: "biography",
    subgenre: "non-fiction espionage history",
    core_theme: "real-life double-agent espionage and exfiltration",
    secondary_themes: ["Cold War", "KGB", "MI6", "courage under pressure"],
    narrative_premise: "The true story of KGB officer Oleg Gordievsky, who secretly spied for Britain for over a decade before a dramatic Cold War escape.",
    emotional_tone: "gripping, taut, suspenseful",
    content_warnings: ["Cold War tension", "arrest", "violence"],
    thematic_fit_review: "TRUE ESPIONAGE NON-FICTION — real-life undercover agent narrative.",
  },
  {
    priority: 1,
    gap_category: "espionage_spy_counter_terrorism",
    title: "Escape to Nowhere",
    author: "Amar Bhushan",
    primary_genre: "thriller",
    subgenre: "Indian intelligence espionage fiction",
    core_theme: "Indian espionage and covert intelligence operations",
    secondary_themes: ["RAW", "defection", "double agents", "national security"],
    narrative_premise: "Written by a former Indian intelligence chief, this novel follows a fictionalized account of a senior spy's dramatic defection and the agency's response.",
    emotional_tone: "grounded, procedural, tense",
    content_warnings: ["espionage tension", "betrayal"],
    thematic_fit_review: "TRUE INDIAN ESPIONAGE FICTION — directly closes the Indian intelligence/espionage gap.",
  },

  // Priority 2: Political thrillers & geopolitics
  {
    priority: 2,
    gap_category: "political_thriller_geopolitics",
    title: "All the President's Men",
    author: "Carl Bernstein",
    primary_genre: "history_science",
    subgenre: "political investigative non-fiction",
    core_theme: "political conspiracy and investigative journalism",
    secondary_themes: ["Watergate", "power", "corruption", "accountability"],
    narrative_premise: "Two Washington Post reporters uncover the Watergate break-in and follow the trail of conspiracy to the highest levels of the U.S. government.",
    emotional_tone: "investigative, tense, urgent",
    content_warnings: null,
    thematic_fit_review: "TRUE POLITICAL CONSPIRACY — distinct from spy action; focuses on political cover-up and journalism.",
  },
  {
    priority: 2,
    gap_category: "political_thriller_geopolitics",
    title: "The Hunt for Red October",
    author: "Tom Clancy",
    primary_genre: "thriller",
    subgenre: "military geopolitical techno-thriller",
    core_theme: "Cold War geopolitical brinkmanship and defection",
    secondary_themes: ["submarines", "naval strategy", "intelligence analysis"],
    narrative_premise: "When a Soviet captain steers an advanced stealth submarine toward the U.S., CIA analyst Jack Ryan races to prove he wants to defect before war erupts.",
    emotional_tone: "tense, technical, high-stakes",
    content_warnings: ["military conflict", "violence"],
    thematic_fit_review: "TRUE GEOPOLITICAL / MILITARY THRILLER — bridges geopolitical crisis and intelligence analysis.",
  },
  {
    priority: 2,
    gap_category: "political_thriller_geopolitics",
    title: "The Sympathizer",
    author: "Viet Thanh Nguyen",
    primary_genre: "literary_fiction",
    subgenre: "literary political espionage fiction",
    core_theme: "dual identity, war aftermath, and undercover political loyalty",
    secondary_themes: ["Vietnam War", "exile", "double agent", "dark satire"],
    narrative_premise: "A half-French, half-Vietnamese Communist mole escapes to America with a South Vietnamese general, spying on the diaspora community while torn between worlds.",
    emotional_tone: "sharp, ironic, intense",
    content_warnings: ["war violence", "torture", "sexual assault"],
    thematic_fit_review: "TRUE POLITICAL + SPY FICTION — literary depth combined with double-agent premise.",
  },
  {
    priority: 2,
    gap_category: "political_thriller_geopolitics",
    title: "The Manchurian Candidate",
    author: "Richard Condon",
    primary_genre: "thriller",
    subgenre: "political conspiracy thriller",
    core_theme: "political conspiracy and psychological manipulation",
    secondary_themes: ["Cold War paranoia", "brainwashing", "assassination"],
    narrative_premise: "A Korean War veteran returns home seemingly a hero, unaware he has been conditioned as an unwitting pawn in a political assassination plot.",
    emotional_tone: "paranoiac, taut, darkly satirical",
    content_warnings: ["violence", "assassination", "war trauma"],
    thematic_fit_review: "TRUE POLITICAL THRILLER — distinct from domestic murder thrillers; revolves around state power and conspiracy.",
  },

  // Priority 3: Women's empowerment & female self-discovery (strictly filtered!)
  {
    priority: 3,
    gap_category: "womens_empowerment_self_discovery",
    title: "The Henna Artist",
    author: "Alka Joshi",
    primary_genre: "historical_fiction",
    subgenre: "Indian female empowerment historical fiction",
    core_theme: "women's independence, self-reliance, and ambition",
    secondary_themes: ["sisterhood", "class barriers", "reinvention", "1950s Jaipur"],
    narrative_premise: "After escaping an abusive marriage, a young woman builds an independent life as Jaipur's most sought-after henna artist until her past catches up with her.",
    emotional_tone: "rich, resilient, empowering",
    content_warnings: ["domestic abuse", "miscarriage"],
    thematic_fit_review: "TRUE WOMEN'S EMPOWERMENT (Indian setting) — strong thematic match for English Vinglish / Queen readers.",
  },
  {
    priority: 3,
    gap_category: "womens_empowerment_self_discovery",
    title: "Lessons in Chemistry",
    author: "Bonnie Garmus",
    primary_genre: "light_fiction",
    subgenre: "feminist comedy-drama fiction",
    core_theme: "women's empowerment, challenging gender norms, and self-respect",
    secondary_themes: ["science", "single motherhood", "workplace sexism", "warm humor"],
    narrative_premise: "A brilliant 1960s chemist pushed out of her lab becomes the reluctant host of a beloved cooking show, teaching women chemistry and self-belief.",
    emotional_tone: "witty, warm, empowering",
    content_warnings: ["sexism", "sexual assault", "grief"],
    thematic_fit_review: "TRUE WOMEN'S EMPOWERMENT + WARM HUMOR — very close tonal and thematic match to English Vinglish.",
  },
  {
    priority: 3,
    gap_category: "womens_empowerment_self_discovery",
    title: "Convenience Store Woman",
    author: "Sayaka Murata",
    primary_genre: "literary_fiction",
    subgenre: "contemporary Japanese character study",
    core_theme: "female identity and resisting societal expectations",
    secondary_themes: ["neurodivergence", "belonging", "work", "independence"],
    narrative_premise: "A 36-year-old woman who finds quiet peace working at a Tokyo convenience store pushes back against relentless pressure to marry and conform.",
    emotional_tone: "quirky, deadpan, liberating",
    content_warnings: ["social alienation"],
    thematic_fit_review: "TRUE FEMALE IDENTITY / AUTONOMY — not generic 'female protagonist'; explicitly interrogates social pressure on women.",
  },
  {
    priority: 3,
    gap_category: "womens_empowerment_self_discovery",
    title: "A Room of One's Own",
    author: "Virginia Woolf",
    primary_genre: "literary_fiction",
    subgenre: "feminist literary essay",
    core_theme: "women's creative freedom and economic independence",
    secondary_themes: ["gender equality", "education", "literature"],
    narrative_premise: "An extended essay arguing that a woman must have financial independence and a private space of her own in order to write and think freely.",
    emotional_tone: "incisive, witty, inspiring",
    content_warnings: null,
    thematic_fit_review: "TRUE WOMEN'S EMPOWERMENT CLASSIC — foundational text on female independence.",
  },
  {
    priority: 3,
    gap_category: "war_and_family_historical_drama",
    title: "Half of a Yellow Sun",
    author: "Chimamanda Ngozi Adichie",
    primary_genre: "historical_fiction",
    subgenre: "war and family historical drama",
    core_theme: "war, love, loyalty, and human resilience",
    secondary_themes: ["Biafran War", "colonialism", "sisterhood", "class"],
    narrative_premise: "Set during the 1960s Nigerian Civil War, the novel traces the intertwined lives of twin sisters, a professor, and a young houseboy as conflict tears their world apart.",
    emotional_tone: "sweeping, poignant, harrowing",
    content_warnings: ["war violence", "famine", "sexual assault"],
    thematic_fit_review: "RECLASSIFIED HONESTLY — primarily War & Family Historical Drama (not light empowerment).",
  },

  // Priority 4: Warm contemporary / family / friendship & travel fiction
  {
    priority: 4,
    gap_category: "warm_contemporary_family_fiction",
    title: "A Gentleman in Moscow",
    author: "Amor Towles",
    primary_genre: "historical_fiction",
    subgenre: "warm character-driven literary fiction",
    core_theme: "grace under constraint, chosen family, and quiet resilience",
    secondary_themes: ["friendship", "fatherhood", "history", "wit"],
    narrative_premise: "Sentenced to lifelong house arrest inside a grand Moscow hotel in 1922, a charming aristocrat builds a rich life of friendship, purpose, and love within its walls.",
    emotional_tone: "warm, witty, graceful",
    content_warnings: ["political imprisonment", "death"],
    thematic_fit_review: "TRUE WARM CHOSEN-FAMILY / RESILIENCE — fills the warm literary fiction gap.",
  },
  {
    priority: 4,
    gap_category: "warm_contemporary_family_fiction",
    title: "Before the Coffee Gets Cold",
    author: "Toshikazu Kawaguchi",
    primary_genre: "light_fiction",
    subgenre: "warm Japanese magical realism",
    core_theme: "forgiveness, family love, and second chances",
    secondary_themes: ["grief", "closure", "quiet empathy", "community"],
    narrative_premise: "In a tucked-away Tokyo café, patrons can briefly travel back in time to speak to loved ones — as long as they return before their coffee goes cold.",
    emotional_tone: "gentle, bittersweet, heartwarming",
    content_warnings: ["grief", "terminal illness"],
    thematic_fit_review: "TRUE WARM FAMILY / EMOTIONAL CONNECTION — gentle magical realism, not dark drama.",
  },
  {
    priority: 4,
    gap_category: "warm_contemporary_family_fiction",
    title: "The Storied Life of A. J. Fikry",
    author: "Gabrielle Zevin",
    primary_genre: "light_fiction",
    subgenre: "warm contemporary bookshop fiction",
    core_theme: "second chances, found family, and love of books",
    secondary_themes: ["fatherhood", "community", "grief recovery", "humor"],
    narrative_premise: "A grieving, curmudgeonly island bookseller's life transforms unexpectedly when a toddler is left abandoned in his bookstore.",
    emotional_tone: "warm, tender, hopeful",
    content_warnings: ["grief", "illness", "abandonment"],
    thematic_fit_review: "TRUE WARM FOUND-FAMILY FICTION — fills the cozy warm contemporary gap (similar appeal to Eleanor Oliphant / Morisaki Bookshop).",
  },
  {
    priority: 4,
    gap_category: "friendship_and_travel_self_discovery",
    title: "Wild",
    author: "Cheryl Strayed",
    primary_genre: "biography",
    subgenre: "travel and self-discovery memoir",
    core_theme: "self-discovery, grief recovery, and solo physical journey",
    secondary_themes: ["independence", "resilience", "nature", "forgiveness"],
    narrative_premise: "Devastated by her mother's death and a broken marriage, Cheryl Strayed hikes over a thousand miles of the Pacific Crest Trail alone to rebuild herself.",
    emotional_tone: "raw, honest, uplifting",
    content_warnings: ["grief", "substance use", "sexual content"],
    thematic_fit_review: "TRUE TRAVEL + FEMALE SELF-DISCOVERY — the journey itself drives the transformation (not incidental travel).",
  },
  {
    priority: 4,
    gap_category: "warm_contemporary_family_fiction",
    title: "The Secret Garden",
    author: "Frances Hodgson Burnett",
    primary_genre: "light_fiction",
    subgenre: "classic warm friendship and healing fiction",
    core_theme: "friendship, emotional healing, and belonging",
    secondary_themes: ["nature", "family reconciliation", "growth"],
    narrative_premise: "A lonely orphaned girl sent to live at her uncle's manor discovers a locked garden and brings it back to life alongside new friends.",
    emotional_tone: "warm, restorative, hopeful",
    content_warnings: ["bereavement"],
    thematic_fit_review: "TRUE WARM FRIENDSHIP / BELONGING — restorative, gentle classic.",
  },
];

function normKey(title, author) {
  const clean = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return `${clean(title)}::${clean(author).split(" ").pop() || ""}`;
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyCandidate(item) {
  const sourceUrls = [];
  const unresolvedFields = [];

  // 1. Open Library lookup
  const olUrl = `https://openlibrary.org/search.json?title=${encodeURIComponent(item.title)}&author=${encodeURIComponent(item.author)}&limit=3&fields=key,title,author_name,first_publish_year,number_of_pages_median,isbn,cover_i`;
  const ol = await fetchJson(olUrl);
  const olDoc = Array.isArray(ol?.docs) && ol.docs.length > 0 ? ol.docs[0] : null;

  const isbn13 = olDoc?.isbn?.find((x) => String(x).length === 13) ?? null;
  const isbn10 = olDoc?.isbn?.find((x) => String(x).length === 10) ?? null;
  const pageCount = Number.isFinite(Number(olDoc?.number_of_pages_median)) ? Number(olDoc.number_of_pages_median) : null;
  const coverId = Number.isInteger(olDoc?.cover_i) ? olDoc.cover_i : null;
  const firstPublishYear = Number.isInteger(olDoc?.first_publish_year) ? olDoc.first_publish_year : null;
  const verifiedAuthor = olDoc?.author_name?.[0] ?? null;

  if (olDoc?.key) sourceUrls.push(`https://openlibrary.org${olDoc.key}`);

  // 2. Wikipedia REST summary lookup
  const wikiTitle = item.title.replace(/\s+/g, "_");
  let wiki = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle)}`);
  if (wiki?.type === "disambiguation" || !wiki?.extract) {
    const ws = await fetchJson(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(`${item.title} ${item.author} book`)}&gsrlimit=2&prop=extracts|info&inprop=url&exintro=1&explaintext=1&exchars=650&format=json`
    );
    const pages = ws?.query?.pages ? Object.values(ws.query.pages) : [];
    const hit = pages[0];
    if (hit?.extract) {
      wiki = {
        extract: hit.extract,
        content_urls: { desktop: { page: hit.fullurl || null } },
      };
    }
  }
  const synopsis = wiki?.extract ? String(wiki.extract).trim().slice(0, 700) : null;
  const wikiUrl = wiki?.content_urls?.desktop?.page ?? null;
  if (wikiUrl) sourceUrls.push(wikiUrl);

  if (!isbn10 && !isbn13) unresolvedFields.push("isbn");
  if (!pageCount) unresolvedFields.push("page_count");
  if (!coverId) unresolvedFields.push("cover_id");
  if (!synopsis) unresolvedFields.push("synopsis");
  if (!verifiedAuthor) unresolvedFields.push("verified_author");

  const confidence =
    sourceUrls.length >= 2 && synopsis && pageCount
      ? "high"
      : sourceUrls.length >= 1 && synopsis
        ? "medium"
        : "low";

  return {
    priority: item.priority,
    gap_category: item.gap_category,
    title: item.title,
    author: verifiedAuthor || item.author,
    author_verified_against_ol: Boolean(verifiedAuthor),
    isbn13,
    isbn10,
    page_count: pageCount,
    cover_id: coverId,
    first_publish_year: firstPublishYear,
    synopsis,
    primary_genre: item.primary_genre,
    subgenre: item.subgenre,
    core_theme: item.core_theme,
    secondary_themes: item.secondary_themes,
    narrative_premise: item.narrative_premise,
    emotional_tone: item.emotional_tone,
    content_warnings: item.content_warnings,
    thematic_fit_review: item.thematic_fit_review,
    source_urls: sourceUrls,
    metadata_confidence: confidence,
    unresolved_fields: unresolvedFields,
    retrieved_at: new Date().toISOString().slice(0, 10),
  };
}

const backupPath = path.resolve("phase-0/backups/books_dev_b1_backup.json");
const existing = JSON.parse(fs.readFileSync(backupPath, "utf8"));
const existingList = Array.isArray(existing) ? existing : existing.books || Object.values(existing);
const existingKeys = new Set(existingList.map((b) => normKey(b.title, b.author)));

const results = [];
const duplicates = [];

for (const item of CANDIDATES) {
  const isDup = existingKeys.has(normKey(item.title, item.author));
  if (isDup) {
    duplicates.push({ title: item.title, author: item.author });
    continue;
  }
  const staged = await verifyCandidate(item);
  results.push(staged);
}

const summary = {
  generated_at: new Date().toISOString(),
  mode: "read_only_staging_no_db_write_no_embeddings",
  existing_catalog_count: existingList.length,
  candidate_input_count: CANDIDATES.length,
  duplicates_skipped: duplicates,
  staged_count: results.length,
  confidence_counts: {
    high: results.filter((r) => r.metadata_confidence === "high").length,
    medium: results.filter((r) => r.metadata_confidence === "medium").length,
    low: results.filter((r) => r.metadata_confidence === "low").length,
  },
  by_gap_category: results.reduce((acc, r) => {
    acc[r.gap_category] = (acc[r.gap_category] || 0) + 1;
    return acc;
  }, {}),
  excluded_during_thematic_review: [
    {
      title: "Where the Crawdads Sing",
      author: "Delia Owens",
      reason: "Primarily survival/loneliness/murder trial with a female protagonist — does not directly address uplifting women's empowerment or self-discovery themes.",
    },
    {
      title: "A Time to Kill",
      author: "John Grisham",
      reason: "Legal/courtroom thriller rather than political or geopolitical conspiracy thriller.",
    },
  ],
  candidates: results,
};

const outPath = path.resolve("phase-0/backups/catalog_expansion_staged_v1.json");
fs.writeFileSync(outPath, JSON.stringify(summary, null, 2));
console.log("Wrote:", outPath);
console.log("Summary:", JSON.stringify({
  existing_catalog_count: summary.existing_catalog_count,
  duplicates_skipped: summary.duplicates_skipped,
  staged_count: summary.staged_count,
  confidence_counts: summary.confidence_counts,
  by_gap_category: summary.by_gap_category,
}, null, 2));
for (const r of results) {
  console.log(`- [P${r.priority}][${r.metadata_confidence}] ${r.title} (${r.author}) | pages=${r.page_count} isbn13=${r.isbn13} | missing=[${r.unresolved_fields.join(",")}]`);
}
