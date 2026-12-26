/**
 * Pure recommendation filter guard (zero Next.js dependencies).
 * Only verified (is_recommendable === true), complete, same-language books may be returned.
 * Never pads with incomplete or mismatched books; if fewer than 3 match, returns fewer.
 */
export function selectRecommendableBooks(books, { lang, genres = [], preferShort = true, limit = 3 }) {
  const normalizedLang = lang === "hi" ? "hi" : "en";
  const cleanGenres = Array.isArray(genres) ? genres.filter(Boolean) : [];

  const eligible = books.filter((b) => {
    if (b.is_recommendable !== true) return false;
    if (b.language !== normalizedLang) return false;
    if (!b.summary || !String(b.summary).trim()) return false;
    if (!Number.isInteger(b.page_count) || b.page_count <= 0) return false;
    if (!Array.isArray(b.genres) || b.genres.length === 0) return false;
    if (cleanGenres.length > 0 && !b.genres.some((g) => cleanGenres.includes(g))) return false;
    return true;
  });

  eligible.sort((a, b) => {
    if (preferShort) return (a.page_count ?? 9999) - (b.page_count ?? 9999) || a.title.localeCompare(b.title);
    return a.title.localeCompare(b.title);
  });

  return eligible.slice(0, limit);
}
