"use client";

import { useState } from "react";
import { filterPii } from "../phase-2/pii_filter.mjs";
import { detectDistress } from "../phase-2/distress_filter.mjs";

const PAPER = "#f8f3e8";
const CARD = "#fffdf8";
const INK = "#1e1b16";
const MUTED = "#655c50";
const BORDER = "#e3d9c6";
const MARIGOLD = "#d98218";
const MARIGOLD_SOFT = "#fdf0d5";

const AVOID_OPTIONS = [
  { id: "violence", label: "Violence" },
  { id: "suicide", label: "Suicide / self-harm" },
  { id: "abuse", label: "Abuse" },
  { id: "illness", label: "Illness" },
  { id: "death", label: "Death / grief" },
  { id: "war", label: "War / persecution" },
];

const QUESTIONS = {
  stuck: {
    step: 2,
    prompt: "Where do you get stuck?",
    options: [
      { value: "focus", label: "Phone & distractions win" },
      { value: "slow_book", label: "The book feels slow or dense" },
      { value: "sleepy", label: "Eye strain or sleepiness" },
      { value: "guilt", label: "Guilt about unfinished books" },
    ],
  },
  want: {
    step: 3,
    prompt: "What do you want from a book now?",
    options: [
      { value: "comfort", label: "Comfort & calm", genre: "light_fiction" },
      { value: "page_turner", label: "A fast page-turner", genre: "thriller" },
      { value: "short_win", label: "A short, easy win", genre: "short_stories" },
      { value: "real_life", label: "An inspiring real-life story", genre: "biography" },
      { value: "habits", label: "Focus & better habits", genre: "self_growth" },
    ],
  },
  hook: {
    step: 4,
    prompt: "Something you couldn't stop watching or reading?",
    options: [
      { value: "Cozy slice-of-life drama", label: "Cozy slice-of-life drama" },
      { value: "Fast murder mystery or thriller", label: "Fast mystery or thriller" },
      { value: "Heartwarming everyday Indian stories", label: "Everyday Indian stories" },
      { value: "True documentary or inspiring memoir", label: "Documentary or memoir" },
    ],
  },
};

function BookCover({ book, width = 76, height = 112 }) {
  const [broken, setBroken] = useState(false);
  if (book?.coverUrl && !broken) {
    return (
      <img
        src={book.coverUrl}
        alt={book.title}
        width={width}
        height={height}
        onError={() => setBroken(true)}
        style={{
          width,
          height,
          objectFit: "cover",
          borderRadius: 10,
          border: `1px solid ${BORDER}`,
          background: MARIGOLD_SOFT,
          flexShrink: 0,
        }}
      />
    );
  }
  return (
    <div
      style={{
        width,
        height,
        borderRadius: 10,
        border: `1px solid ${BORDER}`,
        background: MARIGOLD_SOFT,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 10,
        boxSizing: "border-box",
        flexShrink: 0,
      }}
    >
      <span style={{ fontSize: 22, fontWeight: 700, color: MARIGOLD }}>
        {(book?.title ?? "S").slice(0, 1).toUpperCase()}
      </span>
      <span style={{ fontSize: 10, color: INK, lineHeight: 1.25 }}>
        {(book?.title ?? "").slice(0, 26)}
      </span>
    </div>
  );
}

export default function SaarFirstFlow() {
  // screen: "q1" | "restart" | "restart_done" | "q2" | "q3" | "q4" | "q5" | "results"
  const [screen, setScreen] = useState("q1");

  // Restart path state (never invents details about their book)
  const [restartTitle, setRestartTitle] = useState("");
  const [restartSpot, setRestartSpot] = useState("");
  const [restartOther, setRestartOther] = useState("");

  // Discovery answers
  const [stuck, setStuck] = useState("");
  const [stuckOther, setStuckOther] = useState("");
  const [want, setWant] = useState("");
  const [genres, setGenres] = useState([]);
  const [wantOther, setWantOther] = useState("");
  const [hook, setHook] = useState("");
  const [hookOther, setHookOther] = useState("");
  const [dailyMinutes, setDailyMinutes] = useState(10);
  const [avoid, setAvoid] = useState([]);
  const [q5Other, setQ5Other] = useState("");

  // Results state
  const [picks, setPicks] = useState([]);
  const [dismissedIds, setDismissedIds] = useState([]);
  const [dismissFeedback, setDismissFeedback] = useState({});
  const [dailyGoalPages, setDailyGoalPages] = useState(3);
  const [goalReason, setGoalReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [distress, setDistress] = useState(null);

  function toggleAvoid(id) {
    setAvoid((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function resetFlow() {
    setScreen("q1");
    setStuck("");
    setStuckOther("");
    setWant("");
    setGenres([]);
    setWantOther("");
    setHook("");
    setHookOther("");
    setDailyMinutes(10);
    setAvoid([]);
    setQ5Other("");
    setPicks([]);
    setDismissedIds([]);
    setDismissFeedback({});
    setDistress(null);
    setError(null);
  }

  async function loadPicks(extraExcludeIds = dismissedIds) {
    setLoading(true);
    setError(null);
    setDistress(null);
    setScreen("results");

    const combinedNote = [stuckOther, wantOther, hook, hookOther, q5Other]
      .map((s) => String(s || "").trim())
      .filter(Boolean)
      .join(". ");

    try {
      const res = await fetch("/api/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lang: "en",
          friction: stuck || "focus",
          feeling: want || "comfort",
          genres,
          dailyMinutes,
          avoid,
          excludeIds: extraExcludeIds,
          note: combinedNote,
        }),
      });
      const text = await res.text();
      const data = text ? JSON.parse(text) : {};
      if (!res.ok) throw new Error(data.error || "Could not load recommendations.");

      if (data.distress) {
        setDistress({
          emergency: data.emergency || "112",
          helpline: data.helpline || "14416",
          message: data.supportMessage,
        });
        setPicks([]);
        return;
      }

      setPicks(data.picks ?? []);
      if (data.dailyGoalPages) setDailyGoalPages(data.dailyGoalPages);
      if (data.goalReason) setGoalReason(data.goalReason);
    } catch (err) {
      setError(err.message || "Something went wrong. Please retry.");
    } finally {
      setLoading(false);
    }
  }

  function markNotForMe(bookId, reason) {
    const nextDismissed = [...dismissedIds, bookId];
    setDismissedIds(nextDismissed);
    setDismissFeedback((prev) => ({ ...prev, [bookId]: reason }));
  }

  const visiblePicks = picks.filter((b) => !dismissedIds.includes(b.id));
  const stepNumber =
    screen === "q1" || screen === "restart" ? 1 :
    screen === "q2" ? 2 :
    screen === "q3" ? 3 :
    screen === "q4" ? 4 :
    screen === "q5" ? 5 : 5;

  const progressPct = Math.round((stepNumber / 5) * 100);

  return (
    <div style={s.shell}>
      <main style={s.page}>
        {/* Minimal header */}
        <header style={s.header}>
          <span style={s.brand}>Saar</span>
          {screen !== "results" && screen !== "restart_done" && (
            <button
              type="button"
              onClick={() => {
                if (screen === "q1" || screen === "restart") setScreen("q2");
                else if (screen === "q2") setScreen("q3");
                else if (screen === "q3") setScreen("q4");
                else if (screen === "q4") setScreen("q5");
                else loadPicks([]);
              }}
              style={s.skipBtn}
            >
              Skip
            </button>
          )}
        </header>

        {screen !== "results" && screen !== "restart_done" && (
          <div style={s.progressTrack}>
            <div style={{ ...s.progressFill, width: `${progressPct}%` }} />
          </div>
        )}

        {/* SCREEN 1: Restart or Find a new one */}
        {screen === "q1" && (
          <section style={s.block}>
            <p style={s.stepLabel}>1 of 5</p>
            <h1 style={s.heading}>Restart a book you left, or find a new one?</h1>
            <div style={s.options}>
              <button type="button" onClick={() => setScreen("restart")} style={s.optionBtn}>
                Restart a book I left
              </button>
              <button type="button" onClick={() => setScreen("q2")} style={s.optionBtn}>
                Find a new book
              </button>
            </div>
            <label style={s.otherLabel}>Something else</label>
            <input
              type="text"
              value={restartOther}
              onChange={(e) => setRestartOther(e.target.value)}
              placeholder="Write in your own words..."
              style={s.input}
            />
            {restartOther.trim() && (
              <button type="button" onClick={() => setScreen("q2")} style={s.primaryBtn}>
                Continue
              </button>
            )}
          </section>
        )}

        {/* RESTART PATH: user's unfinished book (never invent details) */}
        {screen === "restart" && (
          <section style={s.block}>
            <p style={s.stepLabel}>Your unfinished book</p>
            <h1 style={s.heading}>Which book are you picking back up?</h1>
            <label style={s.otherLabel}>Book title</label>
            <input
              type="text"
              value={restartTitle}
              onChange={(e) => setRestartTitle(e.target.value)}
              placeholder="e.g. The book on your nightstand"
              style={s.input}
            />
            <label style={s.otherLabel}>Where did you leave off? (optional)</label>
            <input
              type="text"
              value={restartSpot}
              onChange={(e) => setRestartSpot(e.target.value)}
              placeholder="e.g. Chapter 3, page 40, or not sure"
              style={s.input}
            />
            <label style={s.otherLabel}>Something else</label>
            <input
              type="text"
              value={restartOther}
              onChange={(e) => setRestartOther(e.target.value)}
              placeholder="Anything making it hard to open?"
              style={s.input}
            />
            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("q1")} style={s.backBtn}>Back</button>
              <button
                type="button"
                onClick={() => {
                  const combined = [restartTitle, restartSpot, restartOther].join(" ");
                  const pii = filterPii(combined);
                  const d = detectDistress(pii.sanitized);
                  if (d.distress) {
                    setDistress({
                      emergency: d.emergency || "112",
                      helpline: d.helpline || "14416",
                      message: d.message.en,
                    });
                    setScreen("results");
                    return;
                  }
                  setRestartTitle(filterPii(restartTitle).sanitized);
                  setRestartSpot(filterPii(restartSpot).sanitized);
                  setRestartOther(filterPii(restartOther).sanitized);
                  setScreen("restart_done");
                }}
                style={{ ...s.primaryBtn, flex: 1 }}
              >
                Give me one tiny step
              </button>
            </div>
          </section>
        )}

        {/* RESTART RESULT: tiny step only, zero invented facts */}
        {screen === "restart_done" && (
          <section style={s.block}>
            <p style={s.stepLabel}>Your tiny next step</p>
            <h1 style={s.heading}>
              {restartTitle.trim() ? restartTitle.trim() : "Your unfinished book"}
            </h1>
            <div style={s.heroCard}>
              <p style={{ margin: 0, fontSize: 16, lineHeight: 1.55, color: INK }}>
                {restartSpot.trim()
                  ? `Open it near "${restartSpot.trim()}" and read just 2 pages today.`
                  : "Open it wherever your bookmark sits and read just 2 pages today."}
              </p>
              <p style={{ margin: "12px 0 0", fontSize: 13, color: MUTED, lineHeight: 1.45 }}>
                Stop right after 2 pages — even if you feel like reading more. No catching up, no guilt.
              </p>
            </div>
            <div style={{ display: "grid", gap: 10, marginTop: 20 }}>
              <button type="button" onClick={() => setScreen("q2")} style={s.optionBtn}>
                Also show me a fresh book idea
              </button>
              <button type="button" onClick={resetFlow} style={s.backBtn}>
                Start over
              </button>
            </div>
          </section>
        )}

        {/* SCREEN 2: Where do you get stuck? */}
        {screen === "q2" && (
          <section style={s.block}>
            <p style={s.stepLabel}>2 of 5</p>
            <h1 style={s.heading}>{QUESTIONS.stuck.prompt}</h1>
            <div style={s.options}>
              {QUESTIONS.stuck.options.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setStuck(opt.value);
                    setScreen("q3");
                  }}
                  style={{
                    ...s.optionBtn,
                    ...(stuck === opt.value ? s.optionSelected : {}),
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <label style={s.otherLabel}>Something else</label>
            <input
              type="text"
              value={stuckOther}
              onChange={(e) => setStuckOther(e.target.value)}
              placeholder="Write in your own words..."
              style={s.input}
            />
            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("q1")} style={s.backBtn}>Back</button>
              <button type="button" onClick={() => setScreen("q3")} style={{ ...s.primaryBtn, flex: 1 }}>
                Next
              </button>
            </div>
          </section>
        )}

        {/* SCREEN 3: What do you want from a book now? */}
        {screen === "q3" && (
          <section style={s.block}>
            <p style={s.stepLabel}>3 of 5</p>
            <h1 style={s.heading}>{QUESTIONS.want.prompt}</h1>
            <div style={s.options}>
              {QUESTIONS.want.options.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setWant(opt.value);
                    setGenres([opt.genre]);
                    setScreen("q4");
                  }}
                  style={{
                    ...s.optionBtn,
                    ...(want === opt.value ? s.optionSelected : {}),
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <label style={s.otherLabel}>Something else</label>
            <input
              type="text"
              value={wantOther}
              onChange={(e) => setWantOther(e.target.value)}
              placeholder="Describe the feeling you want..."
              style={s.input}
            />
            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("q2")} style={s.backBtn}>Back</button>
              <button type="button" onClick={() => setScreen("q4")} style={{ ...s.primaryBtn, flex: 1 }}>
                Next
              </button>
            </div>
          </section>
        )}

        {/* SCREEN 4: Something you couldn't stop watching or reading? */}
        {screen === "q4" && (
          <section style={s.block}>
            <p style={s.stepLabel}>4 of 5</p>
            <h1 style={s.heading}>{QUESTIONS.hook.prompt}</h1>
            <div style={s.options}>
              {QUESTIONS.hook.options.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setHook(opt.value);
                    setScreen("q5");
                  }}
                  style={{
                    ...s.optionBtn,
                    ...(hook === opt.value ? s.optionSelected : {}),
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <label style={s.otherLabel}>Something else</label>
            <input
              type="text"
              value={hookOther}
              onChange={(e) => setHookOther(e.target.value)}
              placeholder="Name a show, movie, or book you loved..."
              style={s.input}
            />
            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("q3")} style={s.backBtn}>Back</button>
              <button type="button" onClick={() => setScreen("q5")} style={{ ...s.primaryBtn, flex: 1 }}>
                Next
              </button>
            </div>
          </section>
        )}

        {/* SCREEN 5: Easy time per day, and things to avoid */}
        {screen === "q5" && (
          <section style={s.block}>
            <p style={s.stepLabel}>5 of 5</p>
            <h1 style={s.heading}>Easy time per day, and things to avoid</h1>

            <p style={s.subLabel}>Easy time on a busy day</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
              {[5, 10, 20].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDailyMinutes(m)}
                  style={{
                    ...s.chipBtn,
                    ...(dailyMinutes === m ? s.optionSelected : {}),
                  }}
                >
                  {m} min
                </button>
              ))}
            </div>

            <p style={{ ...s.subLabel, marginTop: 22 }}>Anything you'd rather avoid? (optional)</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {AVOID_OPTIONS.map((opt) => {
                const active = avoid.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleAvoid(opt.id)}
                    style={{
                      ...s.avoidChip,
                      background: active ? MARIGOLD_SOFT : CARD,
                      borderColor: active ? MARIGOLD : BORDER,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <label style={{ ...s.otherLabel, marginTop: 20 }}>Something else</label>
            <input
              type="text"
              value={q5Other}
              onChange={(e) => setQ5Other(e.target.value)}
              placeholder="Anything else to keep in mind..."
              style={s.input}
            />

            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("q4")} style={s.backBtn}>Back</button>
              <button type="button" onClick={() => loadPicks([])} style={{ ...s.primaryBtn, flex: 1 }}>
                Show my picks
              </button>
            </div>
          </section>
        )}

        {/* RESULTS: 1 main pick + 2 others (or fewer) */}
        {screen === "results" && (
          <section style={s.block}>
            {loading ? (
              <div style={s.heroCard}>
                <p style={{ margin: 0, fontSize: 15, color: MUTED }}>Finding your best match...</p>
              </div>
            ) : distress ? (
              <div style={{ ...s.heroCard, borderColor: "#d99b9b", background: "#fff8f6" }}>
                <h1 style={{ ...s.heading, fontSize: 22, marginBottom: 10 }}>We care about you</h1>
                <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55 }}>{distress.message}</p>
                <div style={s.helplineBox}>
                  <div><strong>Tele-MANAS:</strong> {distress.helpline} (24×7, toll-free)</div>
                  <div style={{ marginTop: 4 }}><strong>Emergency:</strong> {distress.emergency}</div>
                </div>
                <button type="button" onClick={resetFlow} style={{ ...s.optionBtn, marginTop: 14 }}>
                  Go back
                </button>
              </div>
            ) : error ? (
              <div style={s.heroCard}>
                <p style={{ margin: 0, color: "#a12f2f", fontSize: 14 }}>{error}</p>
                <button type="button" onClick={() => loadPicks()} style={{ ...s.primaryBtn, marginTop: 14 }}>
                  Retry
                </button>
              </div>
            ) : visiblePicks.length === 0 ? (
              <div style={s.heroCard}>
                <h1 style={{ ...s.heading, fontSize: 21, marginBottom: 8 }}>
                  No strong matches right now.
                </h1>
                <p style={{ margin: 0, fontSize: 14, color: MUTED, lineHeight: 1.5 }}>
                  We'd rather show fewer books than force a weak match. Try adjusting what you'd like or what to avoid.
                </p>
                <button type="button" onClick={resetFlow} style={{ ...s.primaryBtn, marginTop: 16 }}>
                  Try again
                </button>
              </div>
            ) : (
              <>
                <p style={s.stepLabel}>Daily goal: {dailyGoalPages} pages</p>
                <h1 style={s.heading}>Your top pick</h1>
                {goalReason && <p style={{ margin: "-6px 0 16px", fontSize: 14, color: MUTED }}>{goalReason}</p>}

                {/* Main pick */}
                {visiblePicks[0] && (
                  <article style={s.heroCard}>
                    <div style={{ display: "flex", gap: 14 }}>
                      <BookCover book={visiblePicks[0]} width={84} height={124} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span style={s.mainTag}>Main pick</span>
                        <h2 style={{ margin: "6px 0 2px", fontSize: 19, lineHeight: 1.25 }}>
                          {visiblePicks[0].title}
                        </h2>
                        <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                          {visiblePicks[0].author}
                          {visiblePicks[0].page_count ? ` · ${visiblePicks[0].page_count}p` : ""}
                        </p>
                      </div>
                    </div>
                    {visiblePicks[0].reason && (
                      <p style={s.reasonText}>{visiblePicks[0].reason}</p>
                    )}
                    {visiblePicks[0].content_note && (
                      <span style={s.noteBadge}>Content note: {visiblePicks[0].content_note}</span>
                    )}
                    <div style={s.dismissRow}>
                      <span style={s.dismissLabel}>Not for me:</span>
                      <button type="button" onClick={() => markNotForMe(visiblePicks[0].id, "too_long")} style={s.dismissBtn}>Too long</button>
                      <button type="button" onClick={() => markNotForMe(visiblePicks[0].id, "not_my_mood")} style={s.dismissBtn}>Not my mood</button>
                      <button type="button" onClick={() => markNotForMe(visiblePicks[0].id, "already_tried")} style={s.dismissBtn}>Already tried</button>
                    </div>
                  </article>
                )}

                {/* Up to 2 other picks */}
                {visiblePicks.length > 1 && (
                  <div style={{ marginTop: 18 }}>
                    <p style={s.subLabel}>
                      {visiblePicks.length === 2 ? "1 more option" : "2 more options"}
                    </p>
                    <div style={{ display: "grid", gap: 12 }}>
                      {visiblePicks.slice(1, 3).map((book) => (
                        <article key={book.id} style={s.otherCard}>
                          <div style={{ display: "flex", gap: 12 }}>
                            <BookCover book={book} width={60} height={88} />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <h3 style={{ margin: 0, fontSize: 16 }}>{book.title}</h3>
                              <p style={{ margin: "2px 0 0", fontSize: 13, color: MUTED }}>
                                {book.author}{book.page_count ? ` · ${book.page_count}p` : ""}
                              </p>
                              {book.reason && (
                                <p style={{ ...s.reasonText, marginTop: 6, fontSize: 13 }}>{book.reason}</p>
                              )}
                              {book.content_note && (
                                <span style={s.noteBadge}>Content note: {book.content_note}</span>
                              )}
                            </div>
                          </div>
                          <div style={s.dismissRow}>
                            <span style={s.dismissLabel}>Not for me:</span>
                            <button type="button" onClick={() => markNotForMe(book.id, "too_long")} style={s.dismissBtn}>Too long</button>
                            <button type="button" onClick={() => markNotForMe(book.id, "not_my_mood")} style={s.dismissBtn}>Not my mood</button>
                            <button type="button" onClick={() => markNotForMe(book.id, "already_tried")} style={s.dismissBtn}>Already tried</button>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ display: "grid", gap: 10, marginTop: 22, paddingBottom: 32 }}>
                  {Object.keys(dismissFeedback).length > 0 && (
                    <button type="button" onClick={() => loadPicks(dismissedIds)} style={s.primaryBtn}>
                      Refresh picks
                    </button>
                  )}
                  <button type="button" onClick={resetFlow} style={s.backBtn}>
                    Start over
                  </button>
                </div>
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

const s = {
  shell: {
    minHeight: "100vh",
    background: "#eee6d4",
    display: "flex",
    justifyContent: "center",
    fontFamily: "system-ui, -apple-system, sans-serif",
    color: INK,
  },
  page: {
    width: "100%",
    maxWidth: 420,
    minHeight: "100vh",
    background: PAPER,
    padding: "20px 20px 32px",
    boxSizing: "border-box",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  brand: {
    fontSize: 24,
    fontWeight: 800,
    letterSpacing: -0.5,
    color: INK,
  },
  skipBtn: {
    border: "none",
    background: "transparent",
    color: MUTED,
    fontSize: 15,
    padding: "8px 4px",
    cursor: "pointer",
  },
  progressTrack: {
    height: 5,
    borderRadius: 999,
    background: "#e5dac5",
    overflow: "hidden",
    marginBottom: 26,
  },
  progressFill: {
    height: "100%",
    background: MARIGOLD,
    borderRadius: 999,
    transition: "width 0.25s ease",
  },
  block: { display: "flex", flexDirection: "column" },
  stepLabel: {
    margin: "0 0 8px",
    fontSize: 13,
    fontWeight: 600,
    color: MARIGOLD,
    letterSpacing: 0.2,
  },
  heading: {
    margin: "0 0 18px",
    fontSize: 25,
    lineHeight: 1.25,
    fontWeight: 700,
    color: INK,
  },
  options: { display: "grid", gap: 12 },
  optionBtn: {
    minHeight: 54,
    textAlign: "left",
    padding: "14px 18px",
    borderRadius: 14,
    border: `1.5px solid ${BORDER}`,
    background: CARD,
    color: INK,
    fontSize: 16,
    fontWeight: 500,
    cursor: "pointer",
  },
  optionSelected: {
    borderColor: MARIGOLD,
    background: MARIGOLD_SOFT,
  },
  subLabel: {
    margin: "0 0 10px",
    fontSize: 14,
    fontWeight: 600,
    color: INK,
  },
  otherLabel: {
    display: "block",
    marginTop: 18,
    marginBottom: 6,
    fontSize: 13,
    fontWeight: 600,
    color: MUTED,
  },
  input: {
    width: "100%",
    minHeight: 48,
    padding: "12px 14px",
    borderRadius: 12,
    border: `1.5px solid ${BORDER}`,
    background: CARD,
    color: INK,
    fontSize: 15,
    boxSizing: "border-box",
  },
  chipBtn: {
    minHeight: 52,
    borderRadius: 12,
    border: `1.5px solid ${BORDER}`,
    background: CARD,
    color: INK,
    fontSize: 15,
    fontWeight: 600,
    cursor: "pointer",
  },
  avoidChip: {
    minHeight: 42,
    padding: "8px 14px",
    borderRadius: 999,
    border: `1.5px solid ${BORDER}`,
    color: INK,
    fontSize: 14,
    cursor: "pointer",
  },
  footerRow: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    marginTop: 22,
  },
  backBtn: {
    minHeight: 50,
    padding: "0 16px",
    borderRadius: 12,
    border: `1.5px solid ${BORDER}`,
    background: "transparent",
    color: MUTED,
    fontSize: 15,
    fontWeight: 600,
    cursor: "pointer",
  },
  primaryBtn: {
    minHeight: 52,
    padding: "14px 18px",
    borderRadius: 14,
    border: "none",
    background: MARIGOLD,
    color: "#fff",
    fontSize: 16,
    fontWeight: 700,
    cursor: "pointer",
  },
  heroCard: {
    background: CARD,
    border: `1.5px solid ${MARIGOLD}`,
    borderRadius: 18,
    padding: 16,
  },
  otherCard: {
    background: CARD,
    border: `1px solid ${BORDER}`,
    borderRadius: 16,
    padding: 14,
  },
  mainTag: {
    display: "inline-block",
    padding: "3px 9px",
    borderRadius: 999,
    background: MARIGOLD_SOFT,
    color: "#8f5209",
    fontSize: 11,
    fontWeight: 700,
  },
  reasonText: {
    margin: "12px 0 0",
    fontSize: 14,
    lineHeight: 1.45,
    color: INK,
  },
  noteBadge: {
    display: "inline-block",
    marginTop: 8,
    padding: "3px 9px",
    borderRadius: 999,
    background: "#f3ead8",
    color: "#6b4f21",
    fontSize: 11,
    fontWeight: 600,
  },
  dismissRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    paddingTop: 10,
    borderTop: `1px solid ${BORDER}`,
  },
  dismissLabel: { fontSize: 12, color: MUTED, marginRight: 2 },
  dismissBtn: {
    minHeight: 34,
    padding: "4px 10px",
    borderRadius: 999,
    border: `1px solid ${BORDER}`,
    background: PAPER,
    color: INK,
    fontSize: 12,
    cursor: "pointer",
  },
  helplineBox: {
    marginTop: 14,
    padding: "12px 14px",
    borderRadius: 12,
    background: "#fff",
    border: "1px solid #d99b9b",
    fontSize: 15,
    lineHeight: 1.45,
  },
};
