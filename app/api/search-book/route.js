import { NextResponse } from "next/server";
import { filterPii } from "../../../phase-2/pii_filter.mjs";
import { detectDistress } from "../../../phase-2/distress_filter.mjs";
import { mapSearchMatches } from "../../../phase-2/lib/search_matches.mjs";
export { mapSearchMatches } from "../../../phase-2/lib/search_matches.mjs";

const USER_AGENT =
  process.env.OPEN_LIBRARY_USER_AGENT ||
  "SaarReadingCompanion/0.1 (restart-book-search; contact: team@saar.local)";

export async function POST(req) {
  const { query = "" } = (await req.json()) ?? {};
  const pii = filterPii(query);
  const clean = pii.sanitized.trim();
  if (!clean) {
    return NextResponse.json({ matches: [] });
  }

  const distress = detectDistress(clean);
  if (distress.distress) {
    return NextResponse.json({
      distress: true,
      emergency: distress.emergency,
      helpline: distress.helpline,
      supportMessage: distress.message.en,
      matches: [],
    });
  }

  try {
    const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(clean)}&limit=3&fields=title,author_name,cover_i,number_of_pages_median`;
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) {
      return NextResponse.json({ matches: [] });
    }
    const data = await res.json();
    return NextResponse.json({ matches: mapSearchMatches(data.docs) });
  } catch {
    return NextResponse.json({ matches: [] });
  }
}
