export function buildCoverUrl(coverId) {
  if (!coverId || Number(coverId) <= 0) return null;
  return `https://covers.openlibrary.org/b/id/${Number(coverId)}-M.jpg?default=false`;
}

export function isDisplayableAuthor(author) {
  const clean = String(author ?? "").trim().toLowerCase();
  return Boolean(clean && clean !== "unknown" && clean !== "unknown author");
}

export function mapSearchMatches(docs = []) {
  return (Array.isArray(docs) ? docs : [])
    .filter((d) => d && d.title)
    .slice(0, 3)
    .map((d) => {
      const coverId = Number.isInteger(d.cover_i) && d.cover_i > 0 ? d.cover_i : null;
      const rawAuthor = Array.isArray(d.author_name) && d.author_name[0] ? d.author_name[0].trim() : "";
      return {
        title: String(d.title).trim(),
        author: isDisplayableAuthor(rawAuthor) ? rawAuthor : "",
        cover_id: coverId,
        coverUrl: buildCoverUrl(coverId),
        page_count:
          Number.isInteger(d.number_of_pages_median) && d.number_of_pages_median > 0
            ? d.number_of_pages_median
            : null,
      };
    });
}
