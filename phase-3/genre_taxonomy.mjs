/**
 * Canonical Fiction & Non-Fiction genre and sub-genre taxonomy for Saar.
 * Every book is sorted into one exact `form`, `primary_genre`, `primary_subgenre`,
 * and an optional `secondary_subgenre` from this taxonomy.
 */

export const GENRE_TAXONOMY = {
  fiction: {
    "Thriller & Suspense": {
      "Psychological Thriller": "Focuses on unstable mental states, manipulation, paranoia, and unreliable narrators.",
      "Crime Thriller": "Follows criminals, law enforcement, or investigators trying to stop a crime or catch a perpetrator.",
      "Legal Thriller": "Centers on courtroom drama, attorneys, and legal battles with high stakes.",
      "Medical Thriller": "Revolves around outbreaks, dangerous experiments, hospital conspiracies, or deadly medical errors.",
      "Spy / Espionage": "Involves intelligence agencies, secret agents, double crosses, and global political intrigue.",
      "Political Thriller": "Centers on government conspiracies, geopolitics, power struggles, elections, or state intrigue.",
      "Techno-Thriller": "Blends suspense with advanced technology, cyber warfare, AI, or scientific breakthroughs.",
      "Domestic Thriller": "Explores dark secrets, lies, and danger hidden within families, marriages, or quiet neighborhoods.",
      "Action / Adventure Thriller": "Heavy on physical chases, combat, survival scenarios, and nonstop momentum.",
    },
    Mystery: {
      "Cozy Mystery": "Lighthearted mysteries with an amateur sleuth, small-town setting, and minimal graphic violence.",
      Whodunit: "Classic puzzle-style mystery focused on identifying the culprit among a clear set of suspects.",
      "Police Procedural": "Realistic portrayal of how law enforcement investigates crimes using forensics, interviews, and protocol.",
      "Hardboiled / Noir": "Gritty, cynical stories featuring world-weary detectives in corrupt urban environments.",
      "Locked-Room Mystery": "A crime committed under seemingly impossible circumstances.",
      "Historical Mystery": "A crime or puzzle solved within a specific past era using period-accurate details.",
    },
    Fantasy: {
      "High / Epic Fantasy": "Set in an invented world with deep lore, complex magic systems, and world-altering stakes.",
      "Urban Fantasy": "Places magical creatures, spells, or secret societies in a modern, real-world city.",
      "Low Fantasy": "Minimal or subtle magic woven into an otherwise realistic world.",
      "Dark Fantasy": "Combines fantasy elements with horror, bleak themes, and morally gray characters.",
      Grimdark: "Cynical, violent, morally ambiguous fantasy where traditional heroes rarely exist.",
      Romantasy: "Blends a central romantic relationship with high-stakes fantasy plots and world-building.",
      "Cozy Fantasy": "Low-stakes, comforting stories focused on daily life, friendship, and gentle magic.",
      "Portal Fantasy": "Ordinary characters travel from the real world into a magical realm.",
    },
    "Science Fiction (Sci-Fi)": {
      "Hard Sci-Fi": "Emphasizes strict scientific accuracy, physics, engineering, and technical plausibility.",
      "Soft Sci-Fi": "Focuses more on social sciences—psychology, politics, and culture.",
      "Space Opera": "Grand adventures set across galaxies with empires, space battles, and intergalactic politics.",
      Cyberpunk: "High tech, low life—dystopian futures dominated by mega-corporations, AI, and cybernetics.",
      Dystopian: "Depicts oppressive, controlled, or collapsed societies critiquing real-world issues.",
      "Post-Apocalyptic": "Follows survivors navigating the aftermath of a catastrophic global event.",
      "Time Travel": "Explores the mechanics, paradoxes, and emotional consequences of moving through time.",
      Steampunk: "Retro-futuristic fiction powered by steam engines, clockwork, and Victorian aesthetics.",
    },
    Romance: {
      "Contemporary Romance": "Set in the present day reflecting modern relationships, careers, and lifestyles.",
      "Historical Romance": "Set in past eras with period social rules and courtship.",
      "Paranormal Romance": "Love stories involving supernatural beings like vampires, werewolves, or ghosts.",
      "Romantic Suspense": "Combines a developing romance with a thriller or mystery plot.",
      "Sports Romance": "Centered around athletes, coaches, or competitive sports.",
      "Small-Town Romance": "Warm, community-driven stories set in close-knit rural or suburban towns.",
    },
    Horror: {
      "Supernatural Horror": "Involves ghosts, demons, curses, haunted houses, or forces beyond natural law.",
      "Psychological Horror": "Builds terror through mental instability, isolation, gaslighting, and fear of one's mind.",
      "Gothic Horror": "Moody tales set in decaying castles or manors blending dread with mystery.",
      "Cosmic Horror": "Explores the terror of the unknown and incomprehensible forces.",
      "Body Horror": "Focuses on disturbing transformations, mutations, or decay of the human body.",
      "Folk Horror": "Rooted in rural isolation, ancient traditions, pagan rituals, and eerie legends.",
      Slasher: "Centers on a killer stalking and murdering a group of people.",
    },
    "Historical Fiction": {
      "Biographical Fiction": "Fictionalized accounts closely based on a real historical figure.",
      "Military / War Fiction": "Focuses on experiences of soldiers, civilians, or leaders during major conflicts.",
      "Alternate History": "Changes a major historical event and imagines the resulting world.",
      "Historical Saga": "Sweeping multi-generational stories tracking a family or community through major eras.",
    },
    "Literary & General Fiction": {
      "Contemporary Fiction": "Realistic modern stories exploring everyday relationships, grief, or identity.",
      "Coming-of-Age": "Follows a protagonist's psychological and moral growth from youth to adulthood.",
      "Family Saga": "Explores complex dynamics, secrets, and evolution of a family over time.",
      Satire: "Uses humor, irony, and exaggeration to criticize society, politics, or human flaws.",
      "Magical Realism": "Realistic, everyday settings where small magical elements are treated as normal.",
    },
    "Poetry & Drama": {
      Poetry: "Verse collections exploring emotion, nature, identity, spirituality, or human experience.",
      "Play / Drama": "Theatrical works written for performance, driven by dialogue and dramatic conflict.",
      "Verse Novel": "A full-length narrative story told through connected poems or poetic structure.",
    },
  },
  non_fiction: {
    "Biography & Memoir": {
      Biography: "A comprehensive account of a person's life written by someone else.",
      Autobiography: "A chronological account of a person's entire life written by themselves.",
      Memoir: "A personal story focused on a specific theme, memory, or turning point in the author's life.",
      "True Crime": "Journalistic accounts of real crimes, investigations, trials, and psychology.",
    },
    "History & Society": {
      "World / Regional History": "Deep dives into specific eras, empires, wars, or geographic regions.",
      Microhistory: "Focuses on a specific event, object, or small community to illuminate a broader era.",
      "Sociology & Culture": "Analyzes human behavior, social structures, trends, and cultural shifts.",
      "Politics & Current Affairs": "Explores government systems, policy, geopolitics, and global issues.",
    },
    "Self-Help & Personal Development": {
      "Productivity & Habits": "Strategies for time management, focus, goal-setting, and building routines.",
      "Mental Health & Wellness": "Guides on managing anxiety, stress, mindfulness, and emotional well-being.",
      "Personal Finance": "Practical advice on budgeting, saving, investing, and building wealth.",
      "Relationships & Communication": "Tools for healthier romantic, family, or workplace connections.",
    },
    "Science, Tech & Nature": {
      "Popular Science": "Translates complex physics, biology, or astronomy concepts for general readers.",
      "Psychology & Neuroscience": "Explores how the human brain works, decision-making, bias, and behavior.",
      "Nature & Environment": "Writes about wildlife, ecosystems, climate change, and conservation.",
      "Business & Economics": "Covers entrepreneurship, leadership, market forces, and company case studies.",
    },
  },
};

export function buildTaxonomyPromptList() {
  const lines = [];
  for (const [form, genres] of Object.entries(GENRE_TAXONOMY)) {
    lines.push(`${form === "fiction" ? "FICTION" : "NON-FICTION"} (${form}):`);
    for (const [genre, subs] of Object.entries(genres)) {
      lines.push(`  - ${genre}: ${Object.keys(subs).join(" | ")}`);
    }
  }
  return lines.join("\n");
}

export function findSubgenreLocation(subgenreName) {
  const target = String(subgenreName || "").trim().toLowerCase();
  if (!target) return null;
  for (const [form, genres] of Object.entries(GENRE_TAXONOMY)) {
    for (const [genre, subs] of Object.entries(genres)) {
      for (const sub of Object.keys(subs)) {
        if (sub.toLowerCase() === target) {
          return { form, primary_genre: genre, subgenre: sub };
        }
      }
    }
  }
  return null;
}

export function isValidTaxonomyEntry({ form, primary_genre, primary_subgenre }) {
  const f = GENRE_TAXONOMY[form];
  if (!f) return false;
  const g = f[primary_genre];
  if (!g) return false;
  return Boolean(g[primary_subgenre]);
}
