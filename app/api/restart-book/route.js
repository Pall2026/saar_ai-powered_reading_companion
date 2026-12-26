import { NextResponse } from "next/server";
import pg from "pg";
import { cookies } from "next/headers";
import { filterPii } from "../../../phase-2/pii_filter.mjs";
import { detectDistress } from "../../../phase-2/distress_filter.mjs";
import { SESSION_COOKIE_NAME, verifySessionToken } from "../../../phase-2/lib/auth.mjs";

export async function POST(req) {
  let session = null;
  try {
    const store = await cookies();
    session = verifySessionToken(store.get(SESSION_COOKIE_NAME)?.value);
  } catch {
    session = null;
  }
  if (!session?.userId) {
    return NextResponse.json({ error: "Not logged in." }, { status: 401 });
  }

  const {
    existingBookId = null,
    title: rawTitle,
    stoppingSpot: rawSpot = "",
    author: rawAuthor = "",
    coverId = null,
    pageCount = null,
  } = (await req.json()) ?? {};

  const title = filterPii(rawTitle).sanitized.trim();
  const stoppingSpot = filterPii(rawSpot).sanitized.trim() || null;
  const author = filterPii(rawAuthor).sanitized.trim() || "";
  const safeCoverId = Number.isInteger(Number(coverId)) && Number(coverId) > 0 ? Number(coverId) : null;
  const safePages = Number.isInteger(Number(pageCount)) && Number(pageCount) > 0 ? Number(pageCount) : null;

  if (!title) {
    return NextResponse.json({ error: "Book title is required." }, { status: 400 });
  }

  const distressCheck = detectDistress(`${title} ${stoppingSpot ?? ""} ${author}`);
  if (distressCheck.distress) {
    return NextResponse.json({
      distress: true,
      emergency: distressCheck.emergency,
      helpline: distressCheck.helpline,
      supportMessage: distressCheck.message.en,
    });
  }

  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });
  try {
    await client.connect();

    let bookId = null;
    let isPrivate = false;

    // Editing an existing book on the reader's shelf
    if (existingBookId) {
      const owned = await client.query(
        `SELECT id, owner_id FROM books WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2) LIMIT 1`,
        [existingBookId, session.userId]
      );
      if (owned.rowCount > 0) {
        bookId = owned.rows[0].id;
        if (owned.rows[0].owner_id === session.userId) {
          isPrivate = true;
          await client.query(
            `UPDATE books SET title = $1, author = $2, cover_id = COALESCE($3, cover_id), page_count = COALESCE($4, page_count)
             WHERE id = $5 AND owner_id = $6`,
            [title, author, safeCoverId, safePages, bookId, session.userId]
          );
        }
      }
    }

    if (!bookId) {
      const existing = await client.query(
        `SELECT id, owner_id FROM books
         WHERE (owner_id IS NULL OR owner_id = $1) AND lower(title) = lower($2)
         ORDER BY (owner_id IS NULL) DESC
         LIMIT 1`,
        [session.userId, title]
      );
      if (existing.rowCount > 0) {
        bookId = existing.rows[0].id;
        isPrivate = existing.rows[0].owner_id === session.userId;
      } else {
        const created = await client.query(
          `INSERT INTO books (owner_id, title, author, language, format, source, is_recommendable, cover_id, page_count)
           VALUES ($1, $2, $3, 'en', 'physical', 'user_added', false, $4, $5)
           RETURNING id`,
          [session.userId, title, author, safeCoverId, safePages]
        );
        bookId = created.rows[0].id;
        isPrivate = true;
      }
    }

    const parsedPage = stoppingSpot ? Number((stoppingSpot.match(/\d+/) ?? [])[0]) : null;
    await client.query(
      `INSERT INTO user_books (user_id, book_id, status, current_page, stopping_spot, started_at)
       VALUES ($1, $2, 'reading', $3, $4, now())
       ON CONFLICT (user_id, book_id)
       DO UPDATE SET
         status = 'reading',
         current_page = COALESCE(EXCLUDED.current_page, user_books.current_page),
         stopping_spot = COALESCE(EXCLUDED.stopping_spot, user_books.stopping_spot),
         started_at = COALESCE(user_books.started_at, now())`,
      [session.userId, bookId, Number.isInteger(parsedPage) ? parsedPage : 0, stoppingSpot]
    );

    return NextResponse.json({ ok: true, bookId, isPrivate, title, author, stoppingSpot });
  } catch (err) {
    return NextResponse.json({ error: err?.message || "Could not save restart book." }, { status: 500 });
  } finally {
    await client.end().catch(() => {});
  }
}
