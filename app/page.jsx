"use client";

import { useEffect, useRef, useState } from "react";

function capitalizeFirst(str) {
  const s = String(str ?? "").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}
import { filterPii } from "../phase-2/pii_filter.mjs";
import { detectDistress } from "../phase-2/distress_filter.mjs";
import {
  COOKIE_TOTAL_PIECES,
  DROP_REASONS,
  FINISH_FEELINGS,
  computeCookiePieces,
  countCookiesInJar,
  getIstDateString,
  getReflectionQuestion,
  shouldShowDailyChallenge,
} from "../phase-2/lib/goals.mjs";

function CookieProgressSvg({ filledPieces = 0, size = 48 }) {
  const cx = 24;
  const cy = 24;
  const r = 20;
  const slices = Array.from({ length: COOKIE_TOTAL_PIECES }, (_, i) => {
    const startAngle = (i * 45 - 90) * (Math.PI / 180);
    const endAngle = ((i + 1) * 45 - 90) * (Math.PI / 180);
    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(endAngle);
    const y2 = cy + r * Math.sin(endAngle);
    const filled = i < filledPieces;
    const chipAngle = ((i + 0.5) * 45 - 90) * (Math.PI / 180);
    const chipX = cx + 11.5 * Math.cos(chipAngle);
    const chipY = cy + 11.5 * Math.sin(chipAngle);
    return (
      <g key={i}>
        <path
          d={`M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`}
          fill={filled ? "#c9883b" : "#efe6d4"}
          stroke="#fffdf8"
          strokeWidth="1.4"
        />
        {filled && <circle cx={chipX.toFixed(2)} cy={chipY.toFixed(2)} r="1.7" fill="#5b3719" />}
      </g>
    );
  });
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={`${filledPieces} of ${COOKIE_TOTAL_PIECES} cookie pieces filled`}>
      {slices}
    </svg>
  );
}
import { isDisplayableAuthor } from "../phase-2/lib/search_matches.mjs";

const PAPER = "#f8f3e8";
const CARD = "#fffdf8";
const INK = "#1e1b16";
const MUTED = "#655c50";
const BORDER = "#e3d9c6";
const MARIGOLD = "#9A5B0E";
const MARIGOLD_SOFT = "#fdf0d5";

const AVOID_OPTIONS = [
  { id: "violence", label: "Violence" },
  { id: "death", label: "Death" },
  { id: "illness", label: "Illness" },
  { id: "abuse", label: "Abuse" },
  { id: "suicide", label: "Suicide" },
  { id: "war", label: "War" },
];

const QUESTIONS = {
  putDown: {
    step: 2,
    prompt: "When do you usually put a book down?",
    options: [
      { value: "before_begin", label: "I buy it but don't start" },
      { value: "first_pages", label: "In the first few pages" },
      { value: "slow_hard", label: "At a slow or hard part" },
      { value: "halfway", label: "Halfway" },
      { value: "after_break", label: "After a break" },
      { value: "not_sure", label: "Not sure" },
    ],
  },
  want: {
    step: 3,
    prompt: "What do you want from your next book?",
    options: [
      { value: "relax", label: "To relax", genre: "light_fiction" },
      { value: "feel_something", label: "To feel something", genre: "biography" },
      { value: "learn_something", label: "To learn something", genre: "self_growth" },
      { value: "get_hooked", label: "To get hooked", genre: "thriller" },
    ],
  },
  time: {
    step: 5,
    prompt: "How long can you read on a normal day?",
    options: [
      { value: 5, label: "5 min" },
      { value: 15, label: "15 min" },
      { value: 30, label: "30 min" },
      { value: 10, label: "It changes" },
    ],
  },
};

const SHELF_GROUPS = [
  { key: "want_to_read", label: "Want to read" },
  { key: "reading", label: "Reading" },
  { key: "paused", label: "Paused" },
  { key: "completed", label: "Finished" },
  { key: "abandoned", label: "Dropped" },
];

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
      data-testid="cover-fallback"
      style={{
        width,
        height,
        borderRadius: 10,
        border: `1.5px solid ${MARIGOLD}`,
        background: `linear-gradient(160deg, ${MARIGOLD_SOFT} 0%, ${CARD} 100%)`,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 8,
        boxSizing: "border-box",
        flexShrink: 0,
      }}
    >
      <div
        style={{
          fontSize: width >= 76 ? 11 : 9,
          fontWeight: 700,
          color: INK,
          lineHeight: 1.2,
          display: "-webkit-box",
          WebkitLineClamp: 3,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
        }}
      >
        {book?.title ?? "Untitled"}
      </div>
      <div
        style={{
          fontSize: width >= 76 ? 9 : 8,
          color: MUTED,
          borderTop: `1px solid ${BORDER}`,
          paddingTop: 4,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {book?.author ?? ""}
      </div>
    </div>
  );
}

const HABIT_CUES = [
  "After morning chai",
  "On my commute",
  "After dinner",
  "Before bed",
];

function getCalmGreeting(username) {
  const hour = new Date().getHours();
  const part = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
  return username ? `${part}, ${username}` : part;
}

function NavIcon({ name, active }) {
  const stroke = active ? "#9A5B0E" : "#625749";
  const fill = active ? "#9A5B0E" : "none";
  if (name === "home") {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 10.5L12 4L20 10.5V19C20 19.83 19.33 20.5 18.5 20.5H14.5V14.5H9.5V20.5H5.5C4.67 20.5 4 19.83 4 19V10.5Z"
          fill={fill}
          fillOpacity={active ? 0.16 : 0}
          stroke={stroke}
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (name === "library") {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M5 4.5H9.5V19.5H5V4.5ZM10.5 4.5H14.5V19.5H10.5V4.5ZM16 6.2L19.8 5.2L22 19L18.2 20L16 6.2Z"
          fill={fill}
          fillOpacity={active ? 0.16 : 0}
          stroke={stroke}
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (name === "saved") {
    return (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M6.5 4.5C6.5 3.95 6.95 3.5 7.5 3.5H16.5C17.05 3.5 17.5 3.95 17.5 4.5V20.5L12 17L6.5 20.5V4.5Z"
          fill={fill}
          fillOpacity={active ? 0.2 : 0}
          stroke={stroke}
          strokeWidth="1.85"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle
        cx="12"
        cy="8.5"
        r="3.5"
        fill={fill}
        fillOpacity={active ? 0.2 : 0}
        stroke={stroke}
        strokeWidth="1.85"
      />
      <path
        d="M5 19.5C5.8 16.2 8.6 14.5 12 14.5C15.4 14.5 18.2 16.2 19 19.5"
        stroke={stroke}
        strokeWidth="1.85"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function SaarApp() {
  // screen: "welcome" | "q1" | "restart" | "restart_done" | "q2" | "q3" | "q4" | "q5" | "q6" | "results" | "home" | "library" | "saved" | "profile"
  const [screen, setScreen] = useState("welcome");

  // Auth & shelf state
  const [user, setUser] = useState(null);
  const [shelf, setShelf] = useState([]);
  const [savedNotes, setSavedNotes] = useState([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [readToday, setReadToday] = useState(false);
  const [daysReadThisWeek, setDaysReadThisWeek] = useState(0);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState("signup");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isAdult, setIsAdult] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [pendingBook, setPendingBook] = useState(null);
  const [pendingRestart, setPendingRestart] = useState(null);
  const [savingId, setSavingId] = useState(null);

  // Home daily goal, reflection, finish & drop state
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalUnitDraft, setGoalUnitDraft] = useState("pages");
  const [goalTargetDraft, setGoalTargetDraft] = useState(2);
  const [reflectionPromptIdx, setReflectionPromptIdx] = useState(0);
  const [showReflection, setShowReflection] = useState(false);
  const [reflectionText, setReflectionText] = useState("");
  const [reflectionSaved, setReflectionSaved] = useState(false);
  const [editingCue, setEditingCue] = useState(false);
  const [habitCues, setHabitCues] = useState({});
  const [cueDraft, setCueDraft] = useState("");
  const [finishModalBook, setFinishModalBook] = useState(null);
  const [dropModalBook, setDropModalBook] = useState(null);

  // Restart path state
  const [restartTitle, setRestartTitle] = useState("");
  const [restartAuthor, setRestartAuthor] = useState("");
  const [restartCoverId, setRestartCoverId] = useState(null);
  const [restartCoverUrl, setRestartCoverUrl] = useState(null);
  const [restartPages, setRestartPages] = useState(null);
  const [restartSpot, setRestartSpot] = useState("");
  const [restartOther, setRestartOther] = useState("");
  const [restartTimeToday, setRestartTimeToday] = useState(null);
  const [restartCustomTime, setRestartCustomTime] = useState("");
  const [restartSavedBookId, setRestartSavedBookId] = useState(null);
  const [restartDoneToday, setRestartDoneToday] = useState(false);
  const [showPushback, setShowPushback] = useState(false);
  const [restartEditingId, setRestartEditingId] = useState(null);
  const [searchMatches, setSearchMatches] = useState([]);
  const [searchingBooks, setSearchingBooks] = useState(false);
  const [searchDone, setSearchDone] = useState(false);
  const [coachResult, setCoachResult] = useState(null);
  const [coachLoading, setCoachLoading] = useState(false);
  const [followupDraft, setFollowupDraft] = useState("");
  const [pushbackDraft, setPushbackDraft] = useState("");
  // "English is hard" sentence explainer state
  const [sentenceInput, setSentenceInput] = useState("");
  const [explainResult, setExplainResult] = useState(null);
  const [explainLoading, setExplainLoading] = useState(false);
  const [explainError, setExplainError] = useState(null);
  const [explainDone, setExplainDone] = useState(false);
  const [explainSheetOpen, setExplainSheetOpen] = useState(false);
  const [showExplainHindi, setShowExplainHindi] = useState(false);
  const [stillHardLoading, setStillHardLoading] = useState(false);
  const [pagePromptOpen, setPagePromptOpen] = useState(false);
  const [pageInputDraft, setPageInputDraft] = useState("");
  const [totalPagesDraft, setTotalPagesDraft] = useState("");
  const [totalPagesOverrides, setTotalPagesOverrides] = useState({});
  const [challengeAcceptedDay, setChallengeAcceptedDay] = useState("");
  const [celebrationMsg, setCelebrationMsg] = useState("");

  // 6-step discovery answers
  const [putDown, setPutDown] = useState("");
  const [q2Other, setQ2Other] = useState("");
  const [want, setWant] = useState("");
  const [genres, setGenres] = useState([]);
  const [q3Other, setQ3Other] = useState("");
  const [enjoyed, setEnjoyed] = useState("");
  const [tasteTag, setTasteTag] = useState(null); // { title, type, confidence, qualities, fallback }
  const [tasteLoading, setTasteLoading] = useState(false);
  const [tasteWhatLiked, setTasteWhatLiked] = useState("");
  const [tasteEditing, setTasteEditing] = useState(false);
  const [tasteDistress, setTasteDistress] = useState(null);
  const tasteLastCheckedRef = useRef("");
  const [dailyMinutes, setDailyMinutes] = useState(15);
  const [q5Other, setQ5Other] = useState("");
  const [avoid, setAvoid] = useState([]);
  const [q6Other, setQ6Other] = useState("");

  // Results state
  const [picks, setPicks] = useState([]);
  const [dismissedIds, setDismissedIds] = useState([]);
  const [dismissFeedback, setDismissFeedback] = useState({});
  const [dailyGoalPages, setDailyGoalPages] = useState(3);
  const [goalReason, setGoalReason] = useState("");
  const [noCloseMatch, setNoCloseMatch] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [distress, setDistress] = useState(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("saar_habit_cues_v1");
      if (raw) setHabitCues(JSON.parse(raw));
      const rawPages = window.localStorage.getItem("saar_total_pages_v1");
      if (rawPages) setTotalPagesOverrides(JSON.parse(rawPages));
      const rawAccepted = window.localStorage.getItem("saar_challenge_accepted_day_v1");
      if (rawAccepted) setChallengeAcceptedDay(rawAccepted);
    } catch {
      // Ignore storage errors
    }
  }, []);

  function saveHabitCue(bookId, cueText) {
    const clean = String(cueText ?? "").trim();
    setHabitCues((prev) => {
      const next = { ...prev, [bookId]: clean };
      try {
        window.localStorage.setItem("saar_habit_cues_v1", JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    setEditingCue(false);
    setCueDraft("");
  }

  async function refreshSavedNotes() {
    setSavedLoading(true);
    try {
      const res = await fetch("/api/reflections");
      if (!res.ok) return;
      const data = await res.json();
      setSavedNotes(data.reflections ?? []);
    } finally {
      setSavedLoading(false);
    }
  }

  async function refreshShelf() {
    const res = await fetch("/api/shelf");
    if (!res.ok) return;
    const data = await res.json();
    setShelf(data.books ?? []);
    setReadToday(Boolean(data.readToday));
    setDaysReadThisWeek(data.daysReadThisWeek ?? 0);
  }

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const res = await fetch("/api/auth");
        if (!res.ok) return;
        const data = await res.json();
        if (active && data.user) {
          setUser(data.user);
          await refreshShelf();
          setScreen("home");
        }
      } catch {
        // Ignore gracefully
      }
    }
    restore();
    return () => {
      active = false;
    };
  }, []);

  async function saveBookToShelf(bookId, status = "want_to_read", extra = {}) {
    setSavingId(bookId);
    try {
      const res = await fetch("/api/shelf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId, status, ...extra }),
      });
      if (!res.ok) return false;
      await refreshShelf();
      return true;
    } finally {
      setSavingId(null);
    }
  }

  async function saveRestartToShelf(payload) {
    const res = await fetch("/api/restart-book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.distress) {
      setDistress({
        emergency: data.emergency || "112",
        helpline: data.helpline || "14416",
        message: data.supportMessage,
      });
      setScreen("results");
      return false;
    }
    if (!res.ok) return false;
    await refreshShelf();
    return true;
  }

  async function handleSearchRestartBook() {
    if (!restartTitle.trim()) return;
    setSearchingBooks(true);
    setSearchDone(false);
    try {
      const res = await fetch("/api/search-book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: restartTitle }),
      });
      const data = await res.json();
      if (data.distress) {
        setDistress({
          emergency: data.emergency || "112",
          helpline: data.helpline || "14416",
          message: data.supportMessage,
        });
        setScreen("results");
        return;
      }
      setSearchMatches(data.matches ?? []);
      setSearchDone(true);
    } finally {
      setSearchingBooks(false);
    }
  }

  // Search-as-you-type for the restart book title (debounced 350ms)
  useEffect(() => {
    if (screen !== "restart") return;
    const q = restartTitle.trim();
    if (q.length < 3 || restartAuthor) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchingBooks(true);
      try {
        const res = await fetch("/api/search-book", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: q }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (data.distress) {
          setDistress({
            emergency: data.emergency || "112",
            helpline: data.helpline || "14416",
            message: data.supportMessage,
          });
          setScreen("results");
          return;
        }
        setSearchMatches(data.matches ?? []);
        setSearchDone(true);
      } finally {
        if (!cancelled) setSearchingBooks(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [screen, restartTitle, restartAuthor]);

  function applyRestartChoice(choice) {
    if (choice) {
      setRestartTitle(choice.title);
      setRestartAuthor(choice.author || "");
      setRestartCoverId(choice.cover_id ?? null);
      setRestartCoverUrl(choice.coverUrl ?? null);
      setRestartPages(choice.page_count ?? null);
    } else {
      setRestartAuthor("");
      setRestartCoverId(null);
      setRestartCoverUrl(null);
      setRestartPages(null);
    }
    setSearchMatches([]);
    setSearchDone(false);
  }

  async function callCoach({ followupReply = "", pushbackReply = "" } = {}) {
    if (!restartTimeToday) return;
    setCoachLoading(true);
    setShowPushback(false);
    setScreen("restart_done");
    try {
      const res = await fetch("/api/restart-coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: restartTitle,
          stoppingSpot: restartSpot,
          timeToday: restartTimeToday,
          problem: restartOther,
          followupReply,
          pushbackReply,
        }),
      });
      const data = await res.json();
      if (data.distress) {
        setDistress({
          emergency: data.emergency || "112",
          helpline: data.helpline || "14416",
          message: data.supportMessage,
        });
        setCoachResult(null);
        setScreen("results");
        return;
      }
      setCoachResult(data);
    } catch {
      setCoachResult({
        fallback: true,
        fallbackNotice: "AI is unavailable — here is a simple 2-page step.",
        problem_line: "Pick up where you stopped.",
        steps: ["Open your book.", "Read 2 pages.", "Close it when done."],
        amount: 2,
        unit: "pages",
        follow_up_question: null,
      });
    } finally {
      setCoachLoading(false);
    }
  }

  async function saveRestartToShelf(payload) {
    const res = await fetch("/api/restart-book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (data.distress) {
      setDistress({
        emergency: data.emergency || "112",
        helpline: data.helpline || "14416",
        message: data.supportMessage,
      });
      setScreen("results");
      return null;
    }
    if (!res.ok) return null;
    await refreshShelf();
    return data.bookId ?? null;
  }

  async function handleExplainSentence() {
    const clean = sentenceInput.trim();
    if (!clean) return;
    const wordCount = clean.split(/\s+/).length;
    if (wordCount > 60) {
      setExplainError("Please keep it under 60 words.");
      return;
    }
    setExplainLoading(true);
    setExplainError(null);
    setExplainResult(null);
    setExplainDone(false);
    setShowExplainHindi(false);
    try {
      const res = await fetch("/api/explain-sentence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sentence: clean }),
      });
      const data = await res.json();
      if (data.distress) {
        setDistress({
          emergency: data.emergency || "112",
          helpline: data.helpline || "14416",
          message: data.supportMessage,
        });
        setExplainSheetOpen(false);
        setScreen("results");
        return;
      }
      if (!res.ok) throw new Error(data.error || "Could not explain that right now.");
      setExplainResult(data);
    } catch (err) {
      setExplainError(err.message);
    } finally {
      setExplainLoading(false);
    }
  }

  async function handleStillHard() {
    setStillHardLoading(true);
    try {
      const res = await fetch("/api/restart-coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: restartTitle.trim(),
          stoppingSpot: restartSpot.trim(),
          timeToday: 2,
          problem: `The previous step felt too hard. Give one much smaller step (just 1 paragraph or 2 lines). Original problem: ${restartOther.trim() || "hard to get started"}`,
        }),
      });
      const data = await res.json();
      if (res.ok && data.do_this) {
        setCoachResult((prev) => ({
          ...(prev || {}),
          ...data,
        }));
        return;
      }
    } catch {
      // Fallback below
    } finally {
      setStillHardLoading(false);
    }
    setCoachResult((prev) => ({
      ...(prev || {}),
      do_this: "Open to your page and read just the first 2 lines. Stop whenever you like.",
    }));
  }

  async function handleAddRestartToShelf() {
    const payload = {
      existingBookId: restartEditingId,
      title: restartTitle.trim() || "Untitled book",
      author: restartAuthor,
      coverId: restartCoverId,
      pageCount: restartPages,
      stoppingSpot: restartSpot.trim(),
    };
    if (!user) {
      setPendingRestart(payload);
      setPendingBook(null);
      setAuthError(null);
      setAuthMode("signup");
      setIsAdult(false);
      setAuthModalOpen(true);
      return;
    }
    const savedId = await saveRestartToShelf(payload);
    if (savedId) {
      setRestartSavedBookId(savedId);
      setRestartEditingId(null);
    }
  }

  function triggerCelebration(message) {
    setCelebrationMsg(message);
    window.setTimeout(() => {
      setCelebrationMsg((cur) => (cur === message ? "" : cur));
    }, 2600);
  }

  async function handleGoalAction(book, action, unit = goalUnitDraft, target = goalTargetDraft, currentPage = null) {
    const res = await fetch("/api/goals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        bookId: book.book_id,
        goalUnit: unit,
        goalTarget: Number(target) || 2,
        currentPage,
      }),
    });
    if (!res.ok) return;
    setEditingGoal(false);
    await refreshShelf();
    if (action === "complete") {
      setReflectionPromptIdx((i) => i + 1);
      setReflectionText("");
      setReflectionSaved(false);
      setShowReflection(true);
    }
  }

  async function handleSaveReflection(book) {
    if (!reflectionText.trim()) return;
    const res = await fetch("/api/reflections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bookId: book.book_id,
        chapterOrPage: book.stopping_spot || (book.current_page ? `Page ${book.current_page}` : null),
        userText: reflectionText,
        lang: "en",
        saveOnly: true,
      }),
    });
    const data = await res.json();
    if (data.distress) {
      setShowReflection(false);
      setDistress({
        emergency: data.emergency || "112",
        helpline: data.helpline || "14416",
        message: data.supportMessage,
      });
      setScreen("results");
      return;
    }
    if (res.ok) {
      setReflectionSaved(true);
      setReflectionText("");
    }
  }

  async function handleAddToShelf(book) {
    if (!user) {
      setPendingBook(book);
      setAuthError(null);
      setAuthMode("signup");
      setIsAdult(false);
      setAuthModalOpen(true);
      return;
    }
    const ok = await saveBookToShelf(book.id, "want_to_read");
    if (ok) setScreen("home");
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    if (authMode === "signup" && !isAdult) {
      setAuthError("Please confirm that you are 18 or older to create a shelf.");
      return;
    }
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: authMode, username, password, isAdult }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not sign in.");
      setUser(data.user);
      setAuthModalOpen(false);
      setPassword("");
      if (pendingRestart) {
        const target = pendingRestart;
        setPendingRestart(null);
        await saveRestartToShelf(target);
      } else if (pendingBook) {
        const target = pendingBook;
        setPendingBook(null);
        await saveBookToShelf(target.id, "want_to_read");
      } else {
        await refreshShelf();
      }
      setScreen("home");
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    setUser(null);
    setShelf([]);
    setReadToday(false);
    setScreen("q1");
  }

  async function handleReadToday() {
    const res = await fetch("/api/read-today", { method: "POST" });
    if (res.ok) setReadToday(true);
  }

  function toggleAvoid(id) {
    setAvoid((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function clearRestartState() {
    setRestartTitle("");
    setRestartAuthor("");
    setRestartCoverId(null);
    setRestartCoverUrl(null);
    setRestartPages(null);
    setRestartSpot("");
    setRestartOther("");
    setRestartTimeToday(null);
    setRestartCustomTime("");
    setRestartSavedBookId(null);
    setRestartDoneToday(false);
    setShowPushback(false);
    setRestartEditingId(null);
    setSearchMatches([]);
    setSearchDone(false);
    setCoachResult(null);
    setFollowupDraft("");
    setPushbackDraft("");
    setExplainSheetOpen(false);
    setShowExplainHindi(false);
    setExplainResult(null);
    setExplainError(null);
    setSentenceInput("");
  }

  function resetFlow() {
    clearRestartState();
    setScreen("q1");
    setPutDown("");
    setQ2Other("");
    setWant("");
    setGenres([]);
    setQ3Other("");
    setEnjoyed("");
    setTasteTag(null);
    setTasteLoading(false);
    setTasteWhatLiked("");
    setTasteEditing(false);
    setTasteDistress(null);
    tasteLastCheckedRef.current = "";
    setDailyMinutes(15);
    setQ5Other("");
    setAvoid([]);
    setQ6Other("");
    setPicks([]);
    setDismissedIds([]);
    setDismissFeedback({});
    setDistress(null);
    setError(null);
  }

  async function checkEnjoyedTaste(overrideText) {
    const trimmed = String(overrideText ?? enjoyed).trim();
    if (!trimmed) {
      setTasteTag(null);
      setTasteDistress(null);
      tasteLastCheckedRef.current = "";
      return;
    }
    const normalizedKey = trimmed.toLowerCase();
    // Don't call the AI for the same text twice
    if (tasteLastCheckedRef.current === normalizedKey) return;
    tasteLastCheckedRef.current = normalizedKey;

    setTasteLoading(true);
    setTasteDistress(null);
    try {
      const res = await fetch("/api/taste-extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user?.id ?? null, text: trimmed }),
      });
      const text = await res.text();
      const data = text ? JSON.parse(text) : {};
      if (data.distress) {
        setTasteDistress({
          emergency: data.emergency || "112",
          helpline: data.helpline || "14416",
          message: data.supportMessage,
        });
        setTasteTag(null);
        return;
      }
      setTasteTag({
        title: data.title || trimmed,
        type: data.type || "unknown",
        confidence: data.confidence || "low",
        qualities: Array.isArray(data.qualities) ? data.qualities.map(capitalizeFirst).filter(Boolean) : [],
        fallback: Boolean(data.fallback),
      });
      setTasteEditing(false);
    } catch {
      // Graceful fallback: continue with what the reader typed
      setTasteTag({
        title: trimmed,
        type: "unknown",
        confidence: "low",
        qualities: [],
        fallback: true,
      });
    } finally {
      setTasteLoading(false);
    }
  }

  // Screen 4: automatically check after a short typing pause
  useEffect(() => {
    if (screen !== "q4") return;
    const trimmed = enjoyed.trim();
    if (trimmed.length < 2) return;
    if (tasteLastCheckedRef.current === trimmed.toLowerCase()) return;
    const timer = setTimeout(() => {
      checkEnjoyedTaste(trimmed);
    }, 650);
    return () => clearTimeout(timer);
  }, [screen, enjoyed]);

  async function loadPicks(extraExcludeIds = dismissedIds) {
    setLoading(true);
    setError(null);
    setDistress(null);
    setScreen("results");

    const enjoyedMeta =
      tasteTag && tasteTag.title
        ? {
            title: tasteTag.title,
            type: tasteTag.type,
            confidence: tasteTag.confidence,
            qualities: tasteTag.qualities,
            whatLiked: tasteWhatLiked.trim(),
          }
        : enjoyed.trim()
          ? {
              title: enjoyed.trim(),
              type: "unknown",
              confidence: "low",
              qualities: [],
              whatLiked: tasteWhatLiked.trim(),
            }
          : null;

    const combinedNote = [
      q2Other,
      q3Other,
      enjoyedMeta?.qualities?.length ? enjoyedMeta.qualities.join(", ") : "",
      enjoyedMeta?.whatLiked || "",
      enjoyed.trim(),
      q5Other,
      q6Other,
    ]
      .map((s) => String(s || "").trim())
      .filter(Boolean)
      .join(". ");

    try {
      const res = await fetch("/api/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user?.id ?? null,
          lang: "en",
          friction: putDown || "not_sure",
          feeling: want || "relax",
          genres,
          dailyMinutes,
          avoid,
          excludeIds: extraExcludeIds,
          note: combinedNote,
          enjoyedMeta,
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
      setNoCloseMatch(Boolean(data.noCloseMatch));
      if (data.dailyGoalPages) setDailyGoalPages(data.dailyGoalPages);
      if (data.goalReason) setGoalReason(data.goalReason);
    } catch (err) {
      setError(err.message || "Something went wrong. Please retry.");
    } finally {
      setLoading(false);
    }
  }

  function markNotForMe(bookId, reason) {
    setDismissedIds((prev) => [...prev, bookId]);
    setDismissFeedback((prev) => ({ ...prev, [bookId]: reason }));
  }

  function isOnShelf(bookId) {
    return shelf.some((b) => b.book_id === bookId);
  }

  const visiblePicks = picks.filter((b) => !dismissedIds.includes(b.id));
  const currentBook =
    shelf.find((b) => b.status === "reading") ??
    shelf.find((b) => b.status === "want_to_read") ??
    shelf[0] ??
    null;

  const isRestartFlow = ["restart", "restart_problem", "restart_time"].includes(screen);
  const stepNumber = isRestartFlow
    ? screen === "restart" ? 1 : screen === "restart_problem" ? 2 : 3
    : screen === "q1" ? 1 :
      screen === "q2" ? 2 :
      screen === "q3" ? 3 :
      screen === "q4" ? 4 :
      screen === "q5" ? 5 : 6;
  const totalSteps = isRestartFlow ? 3 : 6;
  const progressPct = Math.round((stepNumber / totalSteps) * 100);

  return (
    <div className="saar-shell">
      <main className="saar-page">
        {/* Minimal header (hidden on animated Welcome screen) */}
        {screen !== "welcome" && (
        <header style={s.header}>
          <span className="saar-brand">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 3C7.5 7 5 11.2 5 14.5C5 18.1 8.1 21 12 21C15.9 21 19 18.1 19 14.5C19 11.2 16.5 7 12 3Z"
                fill="#fdf0d4"
                stroke="#9a5b0e"
                strokeWidth="1.6"
              />
              <path d="M12 8V19" stroke="#3b5946" strokeWidth="1.4" strokeLinecap="round" />
              <path d="M12 13L8.8 11.2M12 15.6L15.2 13.8" stroke="#3b5946" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            Saar
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {user && screen !== "home" && (
              <button type="button" onClick={() => setScreen("home")} style={s.skipBtn}>
                My shelf
              </button>
            )}
            {user && screen === "home" && (
              <span style={{ fontSize: 13, color: MUTED, fontWeight: 500 }}>
                {getCalmGreeting(user.username)}
              </span>
            )}
            {screen !== "results" && screen !== "restart_done" && screen !== "restart" && screen !== "restart_time" && screen !== "home" && screen !== "library" && screen !== "saved" && screen !== "profile" && (
              <button
                type="button"
                onClick={() => {
                  if (screen === "q1") setScreen("q2");
                  else if (screen === "restart_problem") setScreen("restart_time");
                  else if (screen === "q2") setScreen("q3");
                  else if (screen === "q3") setScreen("q4");
                  else if (screen === "q4") setScreen("q5");
                  else if (screen === "q5") setScreen("q6");
                  else loadPicks([]);
                }}
                style={s.skipBtn}
              >
                Skip question
              </button>
            )}
          </div>
        </header>
        )}

        {screen !== "welcome" && screen !== "results" && screen !== "restart_done" && screen !== "home" && screen !== "library" && screen !== "saved" && screen !== "profile" && (
          <div style={s.progressTrack}>
            <div style={{ ...s.progressFill, width: `${progressPct}%` }} />
          </div>
        )}

        {/* ANIMATED WELCOME SCREEN */}
        {screen === "welcome" && (
          <section
            style={{
              minHeight: "calc(100vh - 96px)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              alignItems: "center",
              textAlign: "center",
              padding: "24px 12px",
            }}
          >
            <div
              className="saar-welcome-mark"
              style={{
                width: 68,
                height: 68,
                borderRadius: 22,
                background: MARIGOLD_SOFT,
                border: `1.5px solid rgba(154, 91, 14, 0.25)`,
                display: "grid",
                placeItems: "center",
                boxShadow: "0 12px 28px rgba(154, 91, 14, 0.14)",
                marginBottom: 22,
              }}
            >
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 3C7.5 7 5 11.2 5 14.5C5 18.1 8.1 21 12 21C15.9 21 19 18.1 19 14.5C19 11.2 16.5 7 12 3Z"
                  fill="#fffdf8"
                  stroke="#9a5b0e"
                  strokeWidth="1.6"
                />
                <path d="M12 8V19" stroke="#3b5946" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M12 13L8.8 11.2M12 15.6L15.2 13.8" stroke="#3b5946" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
            </div>
            <h1
              className="saar-welcome-title"
              style={{
                margin: 0,
                fontFamily: "var(--font-serif), Georgia, serif",
                fontSize: 31,
                fontWeight: 600,
                color: INK,
                letterSpacing: "-0.02em",
              }}
            >
              Welcome to Saar.
            </h1>
            <p
              className="saar-welcome-sub"
              style={{
                margin: "12px 0 0",
                fontSize: 15,
                lineHeight: 1.5,
                color: MUTED,
                maxWidth: 260,
              }}
            >
              Finish the books you buy, a few calm pages at a time.
            </p>
            <button
              type="button"
              className="saar-welcome-cta"
              onClick={() => setScreen("q1")}
              style={{ ...s.primaryBtn, marginTop: 32, minWidth: 160 }}
            >
              Begin
            </button>
          </section>
        )}

        {/* HOME */}
        {screen === "home" && (
          <section style={{ ...s.block, paddingBottom: 88 }}>
            {currentBook ? (
              <div style={s.heroCard}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <p style={{ ...s.stepLabel, margin: 0 }}>
                    Current book
                    {daysReadThisWeek > 0
                      ? ` · ${daysReadThisWeek} ${daysReadThisWeek === 1 ? "day" : "days"} this week`
                      : ""}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setRestartEditingId(currentBook.book_id);
                      setRestartTitle(currentBook.title);
                      setRestartAuthor(isDisplayableAuthor(currentBook.author) ? currentBook.author : "");
                      setRestartCoverId(currentBook.cover_id ?? null);
                      setRestartCoverUrl(currentBook.coverUrl ?? null);
                      setRestartPages(currentBook.page_count ?? null);
                      setRestartSpot(currentBook.stopping_spot ?? "");
                      setSearchMatches([]);
                      setSearchDone(false);
                      setScreen("restart");
                    }}
                    style={{ ...s.skipBtn, padding: "2px 4px", fontSize: 13 }}
                  >
                    Edit
                  </button>
                </div>
                <div style={{ display: "flex", gap: 14 }}>
                  <BookCover book={currentBook} width={78} height={114} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h1 style={{ margin: 0, fontSize: 20, lineHeight: 1.25 }}>{currentBook.title}</h1>
                    {isDisplayableAuthor(currentBook.author) && (
                      <p style={{ margin: "4px 0 0", fontSize: 13, color: MUTED }}>
                        {currentBook.author}{currentBook.page_count ? ` · ${currentBook.page_count}p` : ""}
                      </p>
                    )}
                    <p style={{ margin: "8px 0 0", fontSize: 13, color: MUTED }}>
                      {currentBook.stopping_spot
                        ? `Left off: ${currentBook.stopping_spot}`
                        : currentBook.current_page > 0
                        ? `Page ${currentBook.current_page}`
                        : "Starting fresh"}
                    </p>
                    {!editingCue ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCueDraft(habitCues[currentBook.book_id] ?? "");
                          setEditingCue(true);
                        }}
                        style={{ ...s.skipBtn, padding: "4px 0 0", fontSize: 12, color: MARIGOLD, fontWeight: 600 }}
                      >
                        {habitCues[currentBook.book_id]
                          ? `When: ${habitCues[currentBook.book_id]}`
                          : "+ Add a reading cue (e.g. after chai)"}
                      </button>
                    ) : (
                      <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                          {HABIT_CUES.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => saveHabitCue(currentBook.book_id, c)}
                              style={{ ...s.dismissBtn, fontSize: 11, minHeight: 28 }}
                            >
                              {c}
                            </button>
                          ))}
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <input
                            type="text"
                            value={cueDraft}
                            onChange={(e) => setCueDraft(e.target.value)}
                            placeholder="Or write your own..."
                            style={{ ...s.input, flex: 1, minHeight: 34, padding: "4px 8px", fontSize: 12 }}
                          />
                          <button
                            type="button"
                            onClick={() => saveHabitCue(currentBook.book_id, cueDraft)}
                            style={{ ...s.dismissBtn, background: MARIGOLD, color: "#fff", borderColor: MARIGOLD, minHeight: 34 }}
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 8-piece cookie progress + cookie jar + once-a-day challenge card */}
                {(() => {
                  const jarCount = countCookiesInJar(shelf);
                  const bookTotalPages = totalPagesOverrides[currentBook.book_id] ?? currentBook.page_count ?? 0;
                  const filledPieces = computeCookiePieces(currentBook.current_page, bookTotalPages);
                  const activeGoal = currentBook.todayGoal ?? {
                    goal_unit: currentBook.goalSuggestion?.unit ?? "pages",
                    goal_target: currentBook.goalSuggestion?.target ?? 2,
                    completed: false,
                    skipped: false,
                  };
                  const todayKey = getIstDateString();
                  const showChallenge =
                    shouldShowDailyChallenge(currentBook.todayGoal) &&
                    challengeAcceptedDay !== todayKey &&
                    !readToday;

                  return (
                    <>
                      <div
                        style={{
                          marginTop: 14,
                          padding: 12,
                          borderRadius: 14,
                          background: PAPER,
                          border: `1px solid ${BORDER}`,
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                        }}
                      >
                        <CookieProgressSvg filledPieces={filledPieces} size={50} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: INK }}>
                            {filledPieces} / {COOKIE_TOTAL_PIECES} cookie pieces
                          </p>
                          <p style={{ margin: "2px 0 0", fontSize: 12, color: MUTED }}>
                            {bookTotalPages > 0
                              ? `Page ${currentBook.current_page || 0} of ${bookTotalPages}`
                              : `Page ${currentBook.current_page || 0} · tap I did it to set total pages`}
                          </p>
                        </div>
                        <div
                          style={{
                            textAlign: "center",
                            padding: "6px 10px",
                            borderRadius: 12,
                            background: MARIGOLD_SOFT,
                            border: `1px solid rgba(154, 91, 14, 0.2)`,
                          }}
                        >
                          <div style={{ fontSize: 15, fontWeight: 700, color: MARIGOLD, lineHeight: 1 }}>
                            {jarCount}
                          </div>
                          <div style={{ fontSize: 10, color: MUTED, marginTop: 2 }}>
                            {jarCount === 1 ? "cookie" : "cookies"}
                          </div>
                        </div>
                      </div>

                      {celebrationMsg && (
                        <div
                          className="saar-celebrate"
                          role="status"
                          style={{
                            marginTop: 10,
                            padding: "9px 12px",
                            borderRadius: 12,
                            background: "#eef6ee",
                            border: "1px solid #b9d7bc",
                            color: "#2f5737",
                            fontSize: 13,
                            fontWeight: 600,
                            textAlign: "center",
                          }}
                        >
                          {celebrationMsg}
                        </div>
                      )}

                      {/* Once-a-day challenge card (Accept / Make it smaller / Not today) */}
                      {showChallenge && (
                        <div
                          style={{
                            marginTop: 12,
                            padding: 12,
                            borderRadius: 14,
                            background: MARIGOLD_SOFT,
                            border: `1px solid rgba(154, 91, 14, 0.28)`,
                          }}
                        >
                          <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: INK }}>
                            Today&apos;s challenge:{" "}
                            {activeGoal.goal_unit === "chapter"
                              ? "1 chapter"
                              : `${activeGoal.goal_target} ${activeGoal.goal_unit}`}
                          </p>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                            <button
                              type="button"
                              onClick={() => {
                                handleGoalAction(currentBook, "upsert", activeGoal.goal_unit, activeGoal.goal_target);
                                setChallengeAcceptedDay(todayKey);
                                try {
                                  window.localStorage.setItem("saar_challenge_accepted_day_v1", todayKey);
                                } catch {}
                              }}
                              style={{
                                ...s.dismissBtn,
                                background: MARIGOLD,
                                color: "#fff",
                                borderColor: MARIGOLD,
                                fontWeight: 600,
                              }}
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const smaller = Math.max(1, (Number(activeGoal.goal_target) || 2) - 1);
                                handleGoalAction(currentBook, "upsert", activeGoal.goal_unit, smaller);
                                setChallengeAcceptedDay(todayKey);
                                try {
                                  window.localStorage.setItem("saar_challenge_accepted_day_v1", todayKey);
                                } catch {}
                              }}
                              style={s.dismissBtn}
                            >
                              Make it smaller
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleGoalAction(currentBook, "skip", activeGoal.goal_unit, activeGoal.goal_target)
                              }
                              style={s.dismissBtn}
                            >
                              Not today
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Compact current goal line (no repeated goal suggestion text) */}
                      {!showChallenge && (
                        <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: PAPER, border: `1px solid ${BORDER}` }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                            <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>
                              {activeGoal.skipped
                                ? "Resting today"
                                : activeGoal.goal_unit === "chapter"
                                ? "1 chapter today"
                                : `${activeGoal.goal_target} ${activeGoal.goal_unit} today`}
                            </p>
                            {!editingGoal && !activeGoal.skipped && (
                              <button
                                type="button"
                                onClick={() => {
                                  setGoalUnitDraft(activeGoal.goal_unit);
                                  setGoalTargetDraft(activeGoal.goal_target);
                                  setEditingGoal(true);
                                }}
                                style={{ ...s.skipBtn, fontSize: 12, padding: 0, color: MARIGOLD, fontWeight: 600 }}
                              >
                                Edit
                              </button>
                            )}
                          </div>
                          {editingGoal && (
                            <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                              <input
                                type="number"
                                min={1}
                                max={60}
                                value={goalTargetDraft}
                                onChange={(e) => setGoalTargetDraft(Number(e.target.value))}
                                style={{ ...s.input, width: 70, minHeight: 38, padding: "6px 8px" }}
                              />
                              <select
                                value={goalUnitDraft}
                                onChange={(e) => setGoalUnitDraft(e.target.value)}
                                style={{ ...s.input, flex: 1, minHeight: 38, padding: "6px 8px" }}
                              >
                                <option value="pages">pages</option>
                                <option value="minutes">minutes</option>
                                <option value="chapter">1 chapter</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => handleGoalAction(currentBook, "upsert", goalUnitDraft, goalUnitDraft === "chapter" ? 1 : goalTargetDraft)}
                                style={{ ...s.dismissBtn, background: MARIGOLD, color: "#fff", borderColor: MARIGOLD }}
                              >
                                Save
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {/* "I did it" -> asks "Which page are you on?" + editable total pages */}
                      {pagePromptOpen ? (
                        <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: PAPER, border: `1px solid ${BORDER}` }}>
                          <p style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 600 }}>Which page are you on?</p>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                            <div>
                              <label style={{ display: "block", fontSize: 11, color: MUTED, marginBottom: 4 }}>Current page</label>
                              <input
                                type="number"
                                min={0}
                                value={pageInputDraft}
                                onChange={(e) => setPageInputDraft(e.target.value)}
                                placeholder="e.g. 24"
                                style={{ ...s.input, minHeight: 40, padding: "6px 10px" }}
                              />
                            </div>
                            <div>
                              <label style={{ display: "block", fontSize: 11, color: MUTED, marginBottom: 4 }}>Total pages</label>
                              <input
                                type="number"
                                min={1}
                                value={totalPagesDraft}
                                onChange={(e) => setTotalPagesDraft(e.target.value)}
                                placeholder="e.g. 200"
                                style={{ ...s.input, minHeight: 40, padding: "6px 10px" }}
                              />
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                            <button
                              type="button"
                              onClick={() => setPagePromptOpen(false)}
                              style={s.dismissBtn}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const parsedPage = Math.max(0, Math.round(Number(pageInputDraft) || 0));
                                const parsedTotal = Math.round(Number(totalPagesDraft) || 0);
                                if (parsedTotal > 0) {
                                  const nextOverrides = { ...totalPagesOverrides, [currentBook.book_id]: parsedTotal };
                                  setTotalPagesOverrides(nextOverrides);
                                  try {
                                    window.localStorage.setItem("saar_total_pages_v1", JSON.stringify(nextOverrides));
                                  } catch {}
                                }
                                await handleGoalAction(
                                  currentBook,
                                  "complete",
                                  activeGoal.goal_unit,
                                  activeGoal.goal_target,
                                  parsedPage
                                );
                                setPagePromptOpen(false);
                                if (parsedTotal > 0 && parsedPage >= parsedTotal) {
                                  triggerCelebration("You finished the book! A cookie was added to your jar.");
                                } else {
                                  triggerCelebration("Nice reading! Your cookie grew a little.");
                                }
                              }}
                              style={{ ...s.dismissBtn, flex: 1, background: MARIGOLD, color: "#fff", borderColor: MARIGOLD, fontWeight: 600 }}
                            >
                              Save page
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPageInputDraft(String(currentBook.current_page || ""));
                            setTotalPagesDraft(String(bookTotalPages || ""));
                            setPagePromptOpen(true);
                          }}
                          disabled={readToday || currentBook.todayGoal?.completed}
                          style={{
                            ...s.primaryBtn,
                            width: "100%",
                            marginTop: 12,
                            background: readToday || currentBook.todayGoal?.completed ? "#4a6b53" : MARIGOLD,
                          }}
                        >
                          {readToday || currentBook.todayGoal?.completed ? "Done for today" : "I did it"}
                        </button>
                      )}
                    </>
                  );
                })()}

                {/* Rotating skippable reflection (saves to DB, zero AI call) */}
                {showReflection && (
                  <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${BORDER}` }}>
                    {reflectionSaved ? (
                      <p style={{ margin: 0, fontSize: 13, color: "#4a6b53" }}>Saved to your reflections.</p>
                    ) : (
                      <>
                        <p style={{ margin: "0 0 6px", fontSize: 14, fontWeight: 600 }}>
                          {getReflectionQuestion(reflectionPromptIdx)}
                        </p>
                        <textarea
                          rows={2}
                          value={reflectionText}
                          onChange={(e) => setReflectionText(e.target.value)}
                          placeholder="Optional — write a quick line..."
                          style={{ ...s.input, minHeight: 68 }}
                        />
                        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                          <button type="button" onClick={() => setShowReflection(false)} style={s.dismissBtn}>
                            Skip
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveReflection(currentBook)}
                            style={{ ...s.dismissBtn, background: MARIGOLD, color: "#fff", borderColor: MARIGOLD }}
                          >
                            Save note
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div style={s.heroCard}>
                <h1 style={{ ...s.heading, fontSize: 22, marginBottom: 8 }}>Your shelf is empty.</h1>
                <p style={{ margin: 0, fontSize: 14, color: MUTED, lineHeight: 1.5 }}>
                  Pick one gentle book to get started — no pressure to finish fast.
                </p>
              </div>
            )}

            {/* Exclude current book from shelf list; single status dropdown per row */}
            <div style={{ marginTop: 24, display: "grid", gap: 10 }}>
              {(() => {
                const otherShelfBooks = shelf.filter((b) => b.book_id !== currentBook?.book_id);
                if (otherShelfBooks.length === 0) return null;
                return (
                  <>
                    <p style={s.subLabel}>On your shelf ({otherShelfBooks.length})</p>
                    {otherShelfBooks.map((book) => (
                      <article key={book.book_id} style={s.otherCard}>
                        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                          <BookCover book={book} width={48} height={70} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <h3 style={{ margin: 0, fontSize: 15 }}>{book.title}</h3>
                            {isDisplayableAuthor(book.author) && (
                              <p style={{ margin: "2px 0 0", fontSize: 12, color: MUTED }}>{book.author}</p>
                            )}
                            <select
                              aria-label={`Status for ${book.title}`}
                              value={book.status}
                              onChange={(e) => {
                                const next = e.target.value;
                                if (next === "completed") setFinishModalBook(book);
                                else if (next === "abandoned") setDropModalBook(book);
                                else saveBookToShelf(book.book_id, next);
                              }}
                              style={{ ...s.input, marginTop: 8, minHeight: 38, padding: "6px 10px", fontSize: 13 }}
                            >
                              {SHELF_GROUPS.map((st) => (
                                <option key={st.key} value={st.key}>{st.label}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </article>
                    ))}
                  </>
                );
              })()}
            </div>
            <button
              type="button"
              onClick={resetFlow}
              style={{ ...s.skipBtn, marginTop: 16, fontSize: 13, alignSelf: "center", color: MUTED, textDecoration: "underline" }}
            >
              Find me another book
            </button>
          </section>
        )}

        {/* LIBRARY (M3 Tab) */}
        {screen === "library" && (
          <section style={{ ...s.block, paddingBottom: 88 }}>
            <h1 className="saar-heading" style={{ margin: "0 0 14px" }}>Library</h1>
            {shelf.length === 0 ? (
              <div style={s.heroCard}>
                <p style={{ margin: 0, fontSize: 15, color: MUTED, lineHeight: 1.5 }}>
                  Your library is empty. Save a book to track it here.
                </p>
                <button type="button" onClick={resetFlow} style={{ ...s.primaryBtn, width: "100%", marginTop: 14 }}>
                  Find a book
                </button>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 16 }}>
                {SHELF_GROUPS.map(({ key, label }) => {
                  const items = shelf.filter((b) => b.status === key);
                  if (items.length === 0) return null;
                  return (
                    <div key={key}>
                      <p style={s.subLabel}>{label} ({items.length})</p>
                      <div style={{ display: "grid", gap: 10 }}>
                        {items.map((book) => (
                          <article key={book.book_id} style={s.otherCard}>
                            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                              <BookCover book={book} width={48} height={70} />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <h3 style={{ margin: 0, fontSize: 15 }}>{book.title}</h3>
                                {isDisplayableAuthor(book.author) && (
                                  <p style={{ margin: "2px 0 0", fontSize: 12, color: MUTED }}>{book.author}</p>
                                )}
                                <select
                                  aria-label={`Status for ${book.title}`}
                                  value={book.status}
                                  onChange={(e) => {
                                    const next = e.target.value;
                                    if (next === "completed") setFinishModalBook(book);
                                    else if (next === "abandoned") setDropModalBook(book);
                                    else saveBookToShelf(book.book_id, next);
                                  }}
                                  style={{ ...s.input, marginTop: 8, minHeight: 38, padding: "6px 10px", fontSize: 13 }}
                                >
                                  {SHELF_GROUPS.map((st) => (
                                    <option key={st.key} value={st.key}>{st.label}</option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* SAVED NOTES & QUOTES (M3 Tab) */}
        {screen === "saved" && (
          <section style={{ ...s.block, paddingBottom: 88 }}>
            <h1 className="saar-heading" style={{ margin: "0 0 14px" }}>Saved notes</h1>
            {savedLoading ? (
              <div style={s.otherCard}>
                <p style={{ margin: 0, fontSize: 14, color: MUTED }}>Loading your notes...</p>
              </div>
            ) : savedNotes.length === 0 ? (
              <div style={s.heroCard}>
                <p style={{ margin: 0, fontSize: 15, color: MUTED, lineHeight: 1.5 }}>
                  No saved notes yet. After you tap &ldquo;I did it&rdquo;, leave a short thought or quote here.
                </p>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 12 }}>
                {savedNotes.map((n) => (
                  <article key={n.id} style={s.otherCard}>
                    <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: INK }}>
                      &ldquo;{n.user_text}&rdquo;
                    </p>
                    <p style={{ margin: "8px 0 0", fontSize: 12, color: MARIGOLD, fontWeight: 600 }}>
                      {n.book_title}
                      {n.chapter_or_page ? ` · ${n.chapter_or_page}` : ""}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* PROFILE (M3 Tab) */}
        {screen === "profile" && (
          <section style={{ ...s.block, paddingBottom: 88 }}>
            <h1 className="saar-heading" style={{ margin: "0 0 14px" }}>Profile</h1>
            <div style={s.heroCard}>
              <p style={{ margin: 0, fontSize: 18, fontWeight: 700, color: INK }}>
                {user?.username ?? "Reader"}
              </p>
              <p style={{ margin: "6px 0 0", fontSize: 13, color: MUTED }}>
                {shelf.length} {shelf.length === 1 ? "book" : "books"} on your shelf
                {daysReadThisWeek > 0 ? ` · ${daysReadThisWeek} ${daysReadThisWeek === 1 ? "day" : "days"} read this week` : ""}
              </p>
              <div style={{ display: "grid", gap: 10, marginTop: 18 }}>
                <button type="button" onClick={resetFlow} style={s.primaryBtn}>
                  Find a new book
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearRestartState();
                    setScreen("restart");
                  }}
                  style={s.optionBtn}
                >
                  Restart a book I left
                </button>
                <button type="button" onClick={handleLogout} style={s.backBtn}>
                  Log out
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Q1 (clean binary choice — no redundant "Something else" box) */}
        {screen === "q1" && (
          <section style={s.block}>
            <p style={s.stepLabel}>1 of 6</p>
            <h1 style={s.heading}>Where shall we start?</h1>
            <div style={s.options}>
              <button
                type="button"
                onClick={() => {
                  clearRestartState();
                  setScreen("restart");
                }}
                style={s.optionBtn}
              >
                Finish a book I left
              </button>
              <button type="button" onClick={() => setScreen("q2")} style={s.optionBtn}>
                Find something new
              </button>
            </div>
          </section>
        )}

        {/* RESTART STEP 1 of 3: Book (search as you type) and stopping place */}
        {screen === "restart" && (
          <section style={s.block}>
            <p style={s.stepLabel}>1 of 3 · {restartEditingId ? "Edit your book" : "Your book"}</p>
            <h1 style={s.heading}>
              {restartEditingId ? "Update your book details" : "Which book are you picking back up?"}
            </h1>
            <label style={s.otherLabel}>Book title</label>
            <input
              type="text"
              value={restartTitle}
              onChange={(e) => {
                setRestartTitle(e.target.value);
                setRestartAuthor("");
                setRestartCoverId(null);
                setRestartCoverUrl(null);
                setSearchDone(false);
              }}
              placeholder="Start typing a title..."
              style={s.input}
            />
            {searchingBooks && (
              <p style={{ margin: "6px 0 0", fontSize: 12, color: MUTED }}>Searching Open Library...</p>
            )}

            {searchDone && (
              <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
                {searchMatches.map((m, idx) => (
                  <button
                    key={`${m.title}-${idx}`}
                    type="button"
                    onClick={() => applyRestartChoice(m)}
                    style={{ ...s.optionBtn, display: "flex", alignItems: "center", gap: 10, padding: 10, minHeight: 50 }}
                  >
                    <BookCover book={m} width={38} height={54} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{m.title}</div>
                      {m.author && <div style={{ fontSize: 12, color: MUTED }}>{m.author}</div>}
                    </div>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => applyRestartChoice(null)}
                  style={{ ...s.dismissBtn, textAlign: "center", minHeight: 40, fontWeight: 600 }}
                >
                  Keep what I typed
                </button>
              </div>
            )}

            {(restartAuthor || restartCoverUrl) && (
              <div style={{ marginTop: 12, padding: 10, borderRadius: 12, background: MARIGOLD_SOFT, display: "flex", gap: 10, alignItems: "center" }}>
                <BookCover book={{ title: restartTitle, author: restartAuthor, coverUrl: restartCoverUrl }} width={36} height={52} />
                <div style={{ fontSize: 13 }}>
                  <strong>{restartTitle}</strong>
                  {isDisplayableAuthor(restartAuthor) && <div style={{ color: MUTED }}>{restartAuthor}</div>}
                </div>
              </div>
            )}

            <label style={s.otherLabel}>Where did you leave off? (optional)</label>
            <input
              type="text"
              value={restartSpot}
              onChange={(e) => setRestartSpot(e.target.value)}
              placeholder="e.g. Chapter 3, page 40, or not sure"
              style={s.input}
            />

            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen(restartEditingId ? "home" : "q1")} style={s.backBtn}>Back</button>
              <button
                type="button"
                disabled={!restartTitle.trim()}
                onClick={() => setScreen("restart_problem")}
                style={{
                  ...s.primaryBtn,
                  flex: 1,
                  ...(restartTitle.trim()
                    ? {}
                    : { background: "#e9dec9", color: "#574c3e", boxShadow: "none", cursor: "not-allowed" }),
                }}
              >
                {restartTitle.trim() ? "Next" : "Enter a book title"}
              </button>
            </div>
          </section>
        )}

        {/* RESTART STEP 2 of 3: What made you stop? */}
        {screen === "restart_problem" && (
          <section style={s.block}>
            <p style={s.stepLabel}>2 of 3 · Your snag</p>
            <h1 style={s.heading}>What made you stop?</h1>
            <textarea
              rows={4}
              value={restartOther}
              onChange={(e) => setRestartOther(e.target.value)}
              placeholder="Write in your own words — e.g. English felt hard, phone kept buzzing, lost interest..."
              style={{ ...s.input, minHeight: 112 }}
            />
            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("restart")} style={s.backBtn}>Back</button>
              <button
                type="button"
                onClick={() => setScreen("restart_time")}
                style={{ ...s.primaryBtn, flex: 1 }}
              >
                Next
              </button>
            </div>
          </section>
        )}

        {/* RESTART STEP 3 of 3: Time today (3, 5, 10, 15 min or own) */}
        {screen === "restart_time" && (
          <section style={s.block}>
            <p style={s.stepLabel}>3 of 3 · Today&apos;s time</p>
            <h1 style={s.heading}>How much time do you have today?</h1>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
              {[3, 5, 10, 15].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setRestartTimeToday(m);
                    setRestartCustomTime("");
                  }}
                  style={{
                    ...s.dismissBtn,
                    minHeight: 50,
                    borderRadius: 12,
                    fontSize: 15,
                    fontWeight: 600,
                    borderColor: restartTimeToday === m && !restartCustomTime ? MARIGOLD : BORDER,
                    background: restartTimeToday === m && !restartCustomTime ? MARIGOLD_SOFT : CARD,
                  }}
                >
                  {m}m
                </button>
              ))}
            </div>

            <label style={s.otherLabel}>Or enter your own minutes</label>
            <input
              type="number"
              min={1}
              max={60}
              value={restartCustomTime}
              onChange={(e) => {
                setRestartCustomTime(e.target.value);
                const val = Number(e.target.value);
                setRestartTimeToday(Number.isFinite(val) && val > 0 ? Math.min(60, Math.round(val)) : null);
              }}
              placeholder="e.g. 7"
              style={s.input}
            />

            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("restart_problem")} style={s.backBtn}>Back</button>
              <button
                type="button"
                disabled={!restartTimeToday}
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
                  setFollowupDraft("");
                  setPushbackDraft("");
                  callCoach();
                }}
                style={{
                  ...s.primaryBtn,
                  flex: 1,
                  ...(restartTimeToday
                    ? {}
                    : { background: "#e9dec9", color: "#574c3e", boxShadow: "none", cursor: "not-allowed" }),
                }}
              >
                {restartTimeToday ? "Show my step" : "Pick a time above"}
              </button>
            </div>
          </section>
        )}

        {/* ENGLISH IS HARD: one sentence explainer (max 60 words) */}
        {screen === "english_help" && (
          <section style={s.block}>
            <button type="button" onClick={() => setScreen("restart")} style={{ ...s.skipBtn, alignSelf: "flex-start", paddingLeft: 0, marginBottom: 8 }}>
              ← Back
            </button>
            <h1 style={s.heading}>Paste one sentence</h1>
            <p style={{ margin: "-10px 0 14px", fontSize: 13, color: MUTED }}>
              Max 60 words. Saar explains only this sentence — never the chapter.
            </p>
            <textarea
              rows={3}
              value={sentenceInput}
              onChange={(e) => setSentenceInput(e.target.value)}
              placeholder="Type or paste one tricky sentence..."
              style={{ ...s.input, minHeight: 90 }}
            />
            <p style={{ margin: "6px 0 0", fontSize: 12, color: MUTED, textAlign: "right" }}>
              {sentenceInput.trim() ? sentenceInput.trim().split(/\s+/).length : 0} / 60 words
            </p>
            {explainError && <p style={{ margin: "8px 0 0", fontSize: 13, color: "#a12f2f" }}>{explainError}</p>}
            <button
              type="button"
              disabled={explainLoading || !sentenceInput.trim()}
              onClick={handleExplainSentence}
              style={{ ...s.primaryBtn, width: "100%", marginTop: 10 }}
            >
              {explainLoading ? "Explaining..." : "Explain this sentence"}
            </button>

            {explainResult && (
              <div style={{ ...s.heroCard, marginTop: 16 }}>
                <p style={{ margin: 0, fontSize: 12, color: MARIGOLD, fontWeight: 700 }}>
                  {explainResult.mode === "word" ? "Meaning" : "Easy English"}
                </p>
                <p style={{ margin: "4px 0 0", fontSize: 15, lineHeight: 1.45 }}>{explainResult.easy_english}</p>

                <p style={{ margin: "12px 0 0", fontSize: 12, color: MARIGOLD, fontWeight: 700 }}>Hindi</p>
                <p style={{ margin: "4px 0 0", fontSize: 15, lineHeight: 1.45 }}>{explainResult.hindi}</p>

                {Array.isArray(explainResult.hard_words) && explainResult.hard_words.length > 0 && (
                  <>
                    <p style={{ margin: "12px 0 6px", fontSize: 12, color: MARIGOLD, fontWeight: 700 }}>2 hard words</p>
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, display: "grid", gap: 4 }}>
                      {explainResult.hard_words.map((hw, idx) => (
                        <li key={idx}><strong>{hw.word}:</strong> {hw.meaning}</li>
                      ))}
                    </ul>
                  </>
                )}

                <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setSentenceInput("");
                      setExplainResult(null);
                      setExplainError(null);
                      setExplainDone(false);
                    }}
                    style={s.optionBtn}
                  >
                    Try the next paragraph
                  </button>
                  <button
                    type="button"
                    disabled={explainDone}
                    onClick={async () => {
                      if (user) {
                        await fetch("/api/read-today", { method: "POST" });
                        await refreshShelf();
                      }
                      setExplainDone(true);
                    }}
                    style={{
                      ...s.primaryBtn,
                      width: "100%",
                      background: explainDone ? "#4a6b53" : MARIGOLD,
                    }}
                  >
                    {explainDone ? "Saved as read today" : "I'm done"}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* RESTART RESULT: compact single-screen layout + bottom explain panel */}
        {screen === "restart_done" && (
          <section style={{ ...s.block, paddingBottom: 8 }}>
            <button
              type="button"
              onClick={() => setScreen("restart")}
              style={{ ...s.skipBtn, alignSelf: "flex-start", paddingLeft: 0, marginBottom: 6 }}
            >
              ← Back
            </button>

            {/* 1. Book and chapter */}
            <h1 style={{ ...s.heading, marginBottom: 2, fontSize: 22 }}>
              {restartTitle.trim() ? restartTitle.trim() : "Your book"}
            </h1>
            {restartSpot.trim() && (
              <p style={{ margin: "0 0 14px", fontSize: 14, color: MUTED }}>{restartSpot.trim()}</p>
            )}

            {coachLoading ? (
              <div style={s.heroCard}>
                <p style={{ margin: 0, fontSize: 15, color: MUTED }}>Putting your step together...</p>
              </div>
            ) : coachResult ? (
              <div style={{ ...s.heroCard, padding: 18 }}>
                {coachResult.fallback && coachResult.fallbackNotice && (
                  <p style={{ margin: "0 0 8px", fontSize: 12, color: MARIGOLD, fontWeight: 600 }}>
                    {coachResult.fallbackNotice}
                  </p>
                )}

                {/* Today's step (max 2 lines) */}
                <p style={{ margin: "0 0 6px", fontSize: 12, color: MARIGOLD, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase" }}>
                  Today&apos;s step
                </p>
                <p
                  style={{
                    margin: 0,
                    fontSize: 16,
                    lineHeight: 1.45,
                    color: INK,
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }}
                >
                  {coachResult.do_this}
                </p>

                {/* Open bottom explain panel */}
                <button
                  type="button"
                  onClick={() => {
                    setExplainError(null);
                    setShowExplainHindi(false);
                    setExplainSheetOpen(true);
                  }}
                  style={{
                    ...s.optionBtn,
                    width: "100%",
                    marginTop: 16,
                    minHeight: 44,
                    padding: "10px 14px",
                    fontSize: 14,
                    textAlign: "center",
                    fontWeight: 600,
                    color: MARIGOLD,
                    borderColor: MARIGOLD,
                    background: MARIGOLD_SOFT,
                  }}
                >
                  Explain a word or line
                </button>

                {/* Primary + Still hard row */}
                <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                  <button
                    type="button"
                    disabled={restartDoneToday}
                    onClick={async () => {
                      const payload = {
                        existingBookId: restartEditingId,
                        title: restartTitle.trim() || "Untitled book",
                        author: restartAuthor,
                        coverId: restartCoverId,
                        pageCount: restartPages,
                        stoppingSpot: restartSpot.trim(),
                      };
                      if (!user) {
                        setPendingRestart(payload);
                        setPendingBook(null);
                        setAuthError(null);
                        setAuthMode("signup");
                        setIsAdult(false);
                        setAuthModalOpen(true);
                        return;
                      }
                      const savedId = restartSavedBookId || (await saveRestartToShelf(payload));
                      if (savedId) {
                        setRestartSavedBookId(savedId);
                        await fetch("/api/read-today", { method: "POST" });
                        await refreshShelf();
                        setRestartDoneToday(true);
                        setShowReflection(true);
                        setReflectionSaved(false);
                        setReflectionText("");
                      }
                    }}
                    style={{
                      ...s.primaryBtn,
                      flex: 1,
                      minHeight: 46,
                      background: restartDoneToday ? "#4a6b53" : MARIGOLD,
                    }}
                  >
                    {restartDoneToday ? "Saved" : "I read it"}
                  </button>
                  <button
                    type="button"
                    disabled={stillHardLoading || restartDoneToday}
                    onClick={handleStillHard}
                    style={{
                      ...s.backBtn,
                      flex: 0.85,
                      minHeight: 46,
                      fontWeight: 600,
                      textAlign: "center",
                    }}
                  >
                    {stillHardLoading ? "Making smaller..." : "Still hard"}
                  </button>
                </div>

                {/* Skippable reflection after "I read it" */}
                {showReflection && restartDoneToday && (
                  <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${BORDER}` }}>
                    {reflectionSaved ? (
                      <p style={{ margin: 0, fontSize: 13, color: "#4a6b53" }}>Saved to your reflections.</p>
                    ) : (
                      <>
                        <p style={{ margin: "0 0 6px", fontSize: 14, fontWeight: 600 }}>What stayed with you?</p>
                        <textarea
                          rows={2}
                          value={reflectionText}
                          onChange={(e) => setReflectionText(e.target.value)}
                          placeholder="Optional — write a quick line..."
                          style={{ ...s.input, minHeight: 58 }}
                        />
                        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                          <button type="button" onClick={() => setShowReflection(false)} style={s.dismissBtn}>
                            Skip
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveReflection({ book_id: restartSavedBookId, stopping_spot: restartSpot })}
                            style={{ ...s.dismissBtn, background: MARIGOLD, color: "#fff", borderColor: MARIGOLD }}
                          >
                            Save note
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            ) : null}

            {/* Bottom panel for "Explain a word or line" */}
            {explainSheetOpen && (
              <div
                style={{
                  position: "fixed",
                  inset: 0,
                  background: "rgba(30, 25, 20, 0.4)",
                  display: "flex",
                  justifyContent: "center",
                  alignItems: "flex-end",
                  zIndex: 60,
                }}
                onClick={() => setExplainSheetOpen(false)}
              >
                <div
                  style={{
                    width: "100%",
                    maxWidth: 390,
                    background: CARD,
                    borderTopLeftRadius: 24,
                    borderTopRightRadius: 24,
                    padding: "16px 18px 24px",
                    boxShadow: "0 -12px 32px rgba(30, 25, 20, 0.18)",
                    maxHeight: "82dvh",
                    overflowY: "auto",
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div style={{ width: 36, height: 4, borderRadius: 999, background: BORDER, margin: "0 auto 14px" }} />
                  <textarea
                    rows={2}
                    value={sentenceInput}
                    onChange={(e) => {
                      setSentenceInput(e.target.value);
                      if (explainError) setExplainError(null);
                    }}
                    placeholder="Type a word or line"
                    style={{ ...s.input, minHeight: 68 }}
                  />
                  {explainError && (
                    <p style={{ margin: "6px 0 0", fontSize: 13, color: "#a12f2f" }}>{explainError}</p>
                  )}
                  <button
                    type="button"
                    disabled={explainLoading || !sentenceInput.trim()}
                    onClick={handleExplainSentence}
                    style={{
                      ...s.primaryBtn,
                      width: "100%",
                      marginTop: 10,
                      minHeight: 46,
                    }}
                  >
                    {explainLoading ? "Explaining..." : "Explain"}
                  </button>

                  {explainResult && (
                    <div
                      style={{
                        marginTop: 14,
                        padding: 14,
                        borderRadius: 14,
                        background: PAPER,
                        border: `1px solid ${BORDER}`,
                        fontSize: 15,
                        lineHeight: 1.5,
                        color: INK,
                      }}
                    >
                      <p style={{ margin: 0 }}>
                        <strong>{explainResult.mode === "word" ? "Meaning:" : "Easy English:"}</strong>{" "}
                        {explainResult.easy_english}
                      </p>
                      {explainResult.mode === "word" && explainResult.example && (
                        <p style={{ margin: "8px 0 0", fontSize: 14, color: MUTED }}>
                          <strong>Example:</strong> {explainResult.example}
                        </p>
                      )}
                      {showExplainHindi && explainResult.hindi && (
                        <p style={{ margin: "10px 0 0", paddingTop: 10, borderTop: `1px solid ${BORDER}`, fontSize: 14 }}>
                          {explainResult.hindi}
                        </p>
                      )}
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                    {explainResult?.hindi && (
                      <button
                        type="button"
                        onClick={() => setShowExplainHindi((v) => !v)}
                        style={{
                          ...s.optionBtn,
                          flex: 1,
                          minHeight: 44,
                          padding: "10px 12px",
                          fontSize: 14,
                          textAlign: "center",
                          fontWeight: 600,
                          color: MARIGOLD,
                          borderColor: MARIGOLD,
                          background: MARIGOLD_SOFT,
                        }}
                      >
                        {showExplainHindi ? "Hide Hindi" : "Show in Hindi"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExplainSheetOpen(false)}
                      style={{
                        ...s.backBtn,
                        flex: 1,
                        minHeight: 44,
                        fontWeight: 600,
                        textAlign: "center",
                      }}
                    >
                      Back to reading
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Q2 */}
        {screen === "q2" && (
          <section style={s.block}>
            <p style={s.stepLabel}>2 of 6</p>
            <h1 style={s.heading}>{QUESTIONS.putDown.prompt}</h1>
            <div style={s.options}>
              {QUESTIONS.putDown.options.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setPutDown(opt.value);
                    setScreen("q3");
                  }}
                  style={{ ...s.optionBtn, ...(putDown === opt.value ? s.optionSelected : {}) }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <label style={s.otherLabel}>Something else</label>
            <input
              type="text"
              value={q2Other}
              onChange={(e) => setQ2Other(e.target.value)}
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

        {/* Q3 */}
        {screen === "q3" && (
          <section style={s.block}>
            <p style={s.stepLabel}>3 of 6</p>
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
                  style={{ ...s.optionBtn, ...(want === opt.value ? s.optionSelected : {}) }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <label style={s.otherLabel}>Or tell us in your words</label>
            <input
              type="text"
              value={q3Other}
              onChange={(e) => setQ3Other(e.target.value)}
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

        {/* Q4 — clean taste lookup without "Something else" */}
        {screen === "q4" && (
          <section style={s.block}>
            <p style={s.stepLabel}>4 of 6</p>
            <h1 style={s.heading}>What have you enjoyed lately?</h1>
            <p style={{ margin: "-10px 0 14px", fontSize: 14, color: MUTED }}>
              A show, film, video or book
            </p>
            <input
              type="text"
              value={enjoyed}
              onChange={(e) => {
                const next = e.target.value;
                setEnjoyed(next);
                if (next.trim().toLowerCase() !== tasteLastCheckedRef.current) {
                  setTasteTag(null);
                  setTasteDistress(null);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && enjoyed.trim()) {
                  e.preventDefault();
                  checkEnjoyedTaste(enjoyed);
                }
              }}
              placeholder="e.g. Panchayat, Dark, Atomic Habits"
              style={s.input}
            />
            {tasteLoading && (
              <p style={{ margin: "8px 0 0", fontSize: 13, color: MUTED }}>
                Looking that up...
              </p>
            )}

            {tasteDistress && (
              <div style={{ ...s.card, marginTop: 14, borderColor: "#B3261E" }}>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{tasteDistress.message}</p>
                <p style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 600 }}>
                  Emergency: {tasteDistress.emergency} · Tele-MANAS: {tasteDistress.helpline}
                </p>
              </div>
            )}

            {tasteTag && (
              <div style={{ ...s.card, marginTop: 14, padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, minWidth: 0 }}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "5px 10px",
                        borderRadius: 999,
                        background: MARIGOLD_SOFT,
                        color: MARIGOLD,
                        fontSize: 13,
                        fontWeight: 600,
                      }}
                    >
                      {tasteTag.title} · {tasteTag.type}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTasteEditing((v) => !v)}
                    style={{ ...s.skipBtn, fontSize: 13, color: MARIGOLD, padding: 0, fontWeight: 600 }}
                  >
                    {tasteEditing ? "Done" : "Edit"}
                  </button>
                </div>

                {tasteEditing && (
                  <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
                    <input
                      type="text"
                      value={tasteTag.title}
                      onChange={(e) => setTasteTag({ ...tasteTag, title: e.target.value })}
                      placeholder="Title"
                      style={s.input}
                    />
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {["book", "series", "film", "video", "unknown"].map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() =>
                            setTasteTag({
                              ...tasteTag,
                              type: t,
                              confidence: "high",
                              qualities: t === "unknown" ? [] : tasteTag.qualities,
                            })
                          }
                          style={{
                            ...s.dismissBtn,
                            textTransform: "capitalize",
                            border: `1px solid ${tasteTag.type === t ? MARIGOLD : BORDER}`,
                            background: tasteTag.type === t ? MARIGOLD_SOFT : CARD,
                            color: tasteTag.type === t ? MARIGOLD : INK,
                            fontWeight: tasteTag.type === t ? 600 : 500,
                          }}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {tasteTag.type !== "unknown" && tasteTag.confidence !== "high" && !tasteEditing && (
                  <div style={{ marginTop: 12 }}>
                    <p style={{ margin: "0 0 8px", fontSize: 13, color: MUTED }}>
                      Not quite sure which kind — which one is it?
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {["book", "series", "film", "video"].map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTasteTag({ ...tasteTag, type: t, confidence: "high" })}
                          style={{
                            ...s.dismissBtn,
                            textTransform: "capitalize",
                            border: `1px solid ${tasteTag.type === t ? MARIGOLD : BORDER}`,
                            background: tasteTag.type === t ? MARIGOLD_SOFT : CARD,
                            color: tasteTag.type === t ? MARIGOLD : INK,
                            fontWeight: tasteTag.type === t ? 600 : 500,
                          }}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {tasteTag.qualities.length > 0 && (
                  <div style={{ marginTop: 12 }}>
                    <p style={{ margin: "0 0 8px", fontSize: 13, color: MUTED }}>
                      What did you like? Remove what doesn&apos;t fit.
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {tasteTag.qualities.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() =>
                            setTasteTag({
                              ...tasteTag,
                              qualities: tasteTag.qualities.filter((x) => x !== q),
                            })
                          }
                          title="Tap to remove"
                          style={{
                            ...s.dismissBtn,
                            padding: "4px 10px",
                            fontSize: 12,
                            background: "#F5F0E6",
                            border: `1px solid ${BORDER}`,
                            color: INK,
                          }}
                        >
                          {capitalizeFirst(q)} ×
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {tasteTag.type === "unknown" && (
                  <div style={{ marginTop: 12 }}>
                    <label style={{ ...s.otherLabel, marginTop: 0 }}>
                      {tasteTag.fallback
                        ? "Couldn't check just now — what did you like about it?"
                        : "We don't know this one. What did you like about it?"}
                    </label>
                    <input
                      type="text"
                      value={tasteWhatLiked}
                      onChange={(e) => setTasteWhatLiked(e.target.value)}
                      placeholder="e.g. warm humor, fast mystery, short stories"
                      style={s.input}
                    />
                  </div>
                )}
              </div>
            )}

            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("q3")} style={s.backBtn}>Back</button>
              <button type="button" onClick={() => setScreen("q5")} style={{ ...s.primaryBtn, flex: 1 }}>
                Next
              </button>
            </div>
          </section>
        )}

        {/* Q5 */}
        {screen === "q5" && (
          <section style={s.block}>
            <p style={s.stepLabel}>5 of 6</p>
            <h1 style={s.heading}>{QUESTIONS.time.prompt}</h1>
            <div style={s.options}>
              {QUESTIONS.time.options.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => {
                    setDailyMinutes(opt.value);
                    setScreen("q6");
                  }}
                  style={{ ...s.optionBtn, ...(dailyMinutes === opt.value ? s.optionSelected : {}) }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("q4")} style={s.backBtn}>Back</button>
              <button type="button" onClick={() => setScreen("q6")} style={{ ...s.primaryBtn, flex: 1 }}>
                Next
              </button>
            </div>
          </section>
        )}

        {/* Q6 */}
        {screen === "q6" && (
          <section style={s.block}>
            <p style={s.stepLabel}>6 of 6</p>
            <h1 style={s.heading}>Anything you'd rather avoid?</h1>
            <p style={{ margin: "-10px 0 14px", fontSize: 14, color: MUTED }}>Pick any, or none</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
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
            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("q5")} style={s.backBtn}>Back</button>
              <button type="button" onClick={() => loadPicks([])} style={{ ...s.primaryBtn, flex: 1 }}>
                Show my picks
              </button>
            </div>
          </section>
        )}

        {/* RESULTS */}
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
                <h1 style={s.heading}>{noCloseMatch ? "Closest picks for you" : "Your top pick"}</h1>
                {noCloseMatch && (
                  <p style={{ margin: "-6px 0 14px", fontSize: 14, color: MUTED }}>
                    We don't have an exact match yet. Here are the closest picks we have.
                  </p>
                )}

                {visiblePicks[0] && (
                  <article style={s.heroCard}>
                    <div style={{ display: "flex", gap: 14 }}>
                      <BookCover book={visiblePicks[0]} width={84} height={124} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span style={s.mainTag}>
                          {visiblePicks[0].matchType === "something_different" ? "Something different" : "Main pick"}
                        </span>
                        <h2 style={{ margin: "6px 0 2px", fontSize: 19, lineHeight: 1.25 }}>
                          {visiblePicks[0].title}
                        </h2>
                        <p style={{ margin: 0, fontSize: 13, color: MUTED }}>
                          {visiblePicks[0].author}
                          {visiblePicks[0].page_count ? ` · ${visiblePicks[0].page_count}p` : ""}
                        </p>
                      </div>
                    </div>
                    {visiblePicks[0].summary && (
                      <p style={s.reasonText}>{visiblePicks[0].summary}</p>
                    )}
                    {visiblePicks[0].reason && (
                      <p style={{ margin: "6px 0 0", fontSize: 13, lineHeight: 1.4, color: MUTED }}>
                        {visiblePicks[0].reason}
                      </p>
                    )}
                    {visiblePicks[0].content_note && (
                      <span style={s.noteBadge}>Content note: {visiblePicks[0].content_note}</span>
                    )}
                    <button
                      type="button"
                      disabled={savingId === visiblePicks[0].id}
                      onClick={() => handleAddToShelf(visiblePicks[0])}
                      style={{ ...s.primaryBtn, width: "100%", marginTop: 14 }}
                    >
                      {isOnShelf(visiblePicks[0].id) ? "On my shelf — Open Home" : "Add to my shelf"}
                    </button>
                    <div style={s.dismissRow}>
                      <span style={s.dismissLabel}>Not for me:</span>
                      <button type="button" onClick={() => markNotForMe(visiblePicks[0].id, "too_long")} style={s.dismissBtn}>Too long</button>
                      <button type="button" onClick={() => markNotForMe(visiblePicks[0].id, "not_my_mood")} style={s.dismissBtn}>Not my mood</button>
                      <button type="button" onClick={() => markNotForMe(visiblePicks[0].id, "already_tried")} style={s.dismissBtn}>Already tried</button>
                    </div>
                  </article>
                )}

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
                              {book.matchType === "something_different" && (
                                <span style={{ ...s.mainTag, marginTop: 4 }}>Something different</span>
                              )}
                              <p style={{ margin: "2px 0 0", fontSize: 13, color: MUTED }}>
                                {book.author}{book.page_count ? ` · ${book.page_count}p` : ""}
                              </p>
                              {book.summary && (
                                <p style={{ ...s.reasonText, marginTop: 6, fontSize: 13 }}>{book.summary}</p>
                              )}
                              {book.reason && (
                                <p style={{ margin: "4px 0 0", fontSize: 12, lineHeight: 1.4, color: MUTED }}>
                                  {book.reason}
                                </p>
                              )}
                              {book.content_note && (
                                <span style={s.noteBadge}>Content note: {book.content_note}</span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={savingId === book.id}
                            onClick={() => handleAddToShelf(book)}
                            style={{ ...s.optionBtn, width: "100%", marginTop: 10, minHeight: 44, padding: "10px 14px", fontSize: 14, textAlign: "center", fontWeight: 600 }}
                          >
                            {isOnShelf(book.id) ? "On my shelf — Open Home" : "Add to my shelf"}
                          </button>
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

        {/* Finish modal */}
        {finishModalBook && (
          <div style={s.modalBackdrop} onClick={() => setFinishModalBook(null)}>
            <div style={s.modalCard} onClick={(e) => e.stopPropagation()}>
              <h2 style={{ margin: "0 0 6px", fontSize: 20 }}>Finished: {finishModalBook.title}</h2>
              <p style={{ margin: "0 0 12px", fontSize: 13, color: MUTED }}>
                Days taken: {finishModalBook.daysTaken ?? 1} · How did it feel?
              </p>
              <div style={{ display: "grid", gap: 8 }}>
                {FINISH_FEELINGS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={async () => {
                      await saveBookToShelf(finishModalBook.book_id, "completed", { finishFeeling: f.label });
                      setFinishModalBook(null);
                    }}
                    style={s.optionBtn}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => { setFinishModalBook(null); resetFlow(); }} style={{ ...s.primaryBtn, width: "100%", marginTop: 12 }}>
                Find my next book
              </button>
            </div>
          </div>
        )}

        {/* Drop modal */}
        {dropModalBook && (
          <div style={s.modalBackdrop} onClick={() => setDropModalBook(null)}>
            <div style={s.modalCard} onClick={(e) => e.stopPropagation()}>
              <h2 style={{ margin: "0 0 6px", fontSize: 20 }}>Dropping: {dropModalBook.title}</h2>
              <p style={{ margin: "0 0 12px", fontSize: 13, color: MUTED }}>
                Totally okay — what made it hard to keep going?
              </p>
              <div style={{ display: "grid", gap: 8 }}>
                {DROP_REASONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={async () => {
                      await saveBookToShelf(dropModalBook.book_id, "abandoned", { abandonReason: r.label });
                      setDropModalBook(null);
                      resetFlow();
                    }}
                    style={s.optionBtn}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setDropModalBook(null)} style={{ ...s.skipBtn, width: "100%", marginTop: 8 }}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Material Design 3 Expressive Bottom Navigation Bar (logged-in views) */}
        {user && ["home", "library", "saved", "profile"].includes(screen) && (
          <nav className="saar-m3-nav" aria-label="Main navigation">
            {[
              { id: "home", label: "Home" },
              { id: "library", label: "Library" },
              { id: "saved", label: "Saved" },
              { id: "profile", label: "Profile" },
            ].map((item) => {
              const active = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="saar-m3-nav-item"
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    setScreen(item.id);
                    if (item.id === "saved") refreshSavedNotes();
                    if (item.id === "home" || item.id === "library") refreshShelf();
                  }}
                >
                  <span className="saar-m3-nav-pill">
                    <NavIcon name={item.id} active={active} />
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Username + password modal (NO email, NO phone; required 18+ checkbox on signup) */}
        {authModalOpen && (
          <div style={s.modalBackdrop} onClick={() => setAuthModalOpen(false)}>
            <form style={s.modalCard} onClick={(e) => e.stopPropagation()} onSubmit={handleAuthSubmit}>
              <h2 style={{ margin: "0 0 6px", fontSize: 20 }}>
                {authMode === "signup" ? "Save to your shelf" : "Welcome back"}
              </h2>
              <p style={{ margin: "0 0 14px", fontSize: 13, color: MUTED }}>
                Pick a username and password — no email or phone needed.
              </p>
              {pendingBook && (
                <p style={{ margin: "0 0 12px", fontSize: 13, padding: "8px 10px", borderRadius: 10, background: MARIGOLD_SOFT }}>
                  Saving: <strong>{pendingBook.title}</strong>
                </p>
              )}
              <label style={{ ...s.otherLabel, marginTop: 0 }}>Username</label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. quiet_reader"
                style={s.input}
              />
              <label style={{ ...s.otherLabel, marginTop: 12 }}>Password</label>
              <input
                type="password"
                required
                autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                style={s.input}
              />
              {authMode === "signup" && (
                <>
                  <p style={{ margin: "8px 0 0", fontSize: 12, color: MUTED }}>
                    We can't recover a lost password.
                  </p>
                  <label style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12, fontSize: 14, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      required
                      checked={isAdult}
                      onChange={(e) => setIsAdult(e.target.checked)}
                      style={{ width: 18, height: 18 }}
                    />
                    I am 18 or older
                  </label>
                </>
              )}
              {authError && <p style={{ margin: "10px 0 0", fontSize: 13, color: "#a12f2f" }}>{authError}</p>}
              <button type="submit" disabled={authLoading} style={{ ...s.primaryBtn, width: "100%", marginTop: 14 }}>
                {authLoading ? "..." : authMode === "signup" ? "Create shelf & save" : "Log in & save"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === "signup" ? "login" : "signup");
                  setAuthError(null);
                }}
                style={{ ...s.skipBtn, width: "100%", marginTop: 10, textAlign: "center" }}
              >
                {authMode === "signup" ? "Already have a shelf? Log in" : "New here? Create a shelf"}
              </button>
            </form>
          </div>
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
    maxWidth: 390,
    minHeight: "100vh",
    background: PAPER,
    padding: "20px 18px 32px",
    boxSizing: "border-box",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
    paddingTop: 6,
  },
  brand: { fontSize: 24, fontWeight: 800, letterSpacing: -0.5, color: INK },
  skipBtn: {
    border: "none",
    background: "transparent",
    color: MUTED,
    fontSize: 14,
    padding: "8px 4px",
    cursor: "pointer",
    fontFamily: "inherit",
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
  block: { display: "flex", flexDirection: "column", animation: "saarFadeUp 0.28s ease both" },
  stepLabel: { margin: "0 0 8px", fontSize: 12, fontWeight: 700, color: MARIGOLD, letterSpacing: 0.4, textTransform: "uppercase" },
  heading: { margin: "0 0 18px", fontSize: 25, lineHeight: 1.24, fontWeight: 600, color: INK, fontFamily: "var(--font-serif), Georgia, serif" },
  options: { display: "grid", gap: 12 },
  optionBtn: {
    minHeight: 56,
    textAlign: "left",
    padding: "14px 18px",
    borderRadius: 15,
    border: `1.5px solid ${BORDER}`,
    background: CARD,
    color: INK,
    fontSize: 15.5,
    fontWeight: 500,
    cursor: "pointer",
    fontFamily: "inherit",
    boxShadow: "0 3px 10px rgba(46, 33, 18, 0.05)",
  },
  optionSelected: { borderColor: MARIGOLD, background: MARIGOLD_SOFT },
  subLabel: { margin: "0 0 10px", fontSize: 14, fontWeight: 600, color: INK },
  otherLabel: { display: "block", marginTop: 18, marginBottom: 6, fontSize: 13, fontWeight: 600, color: MUTED },
  input: {
    width: "100%",
    minHeight: 48,
    padding: "12px 14px",
    borderRadius: 13,
    border: `1.5px solid ${BORDER}`,
    background: CARD,
    color: INK,
    fontSize: 15,
    boxSizing: "border-box",
    boxShadow: "inset 0 1px 2px rgba(46, 33, 18, 0.04)",
  },
  avoidChip: {
    minHeight: 44,
    padding: "10px 16px",
    borderRadius: 999,
    border: `1.5px solid ${BORDER}`,
    color: INK,
    fontSize: 15,
    cursor: "pointer",
  },
  footerRow: { display: "flex", alignItems: "center", gap: 12, marginTop: 22 },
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
    background: "linear-gradient(180deg, #b46d16 0%, #9a5b0e 100%)",
    color: "#fff",
    fontSize: 15.5,
    fontWeight: 700,
    cursor: "pointer",
    fontFamily: "inherit",
    boxShadow: "0 6px 16px rgba(154, 91, 14, 0.28), inset 0 1px 0 rgba(255,255,255,0.18)",
  },
  heroCard: {
    background: CARD,
    border: `1.5px solid rgba(154, 91, 14, 0.35)`,
    borderTop: `3.5px solid ${MARIGOLD}`,
    borderRadius: 20,
    padding: 18,
    boxShadow: "0 12px 28px rgba(46, 33, 18, 0.08), 0 2px 6px rgba(46, 33, 18, 0.04)",
  },
  otherCard: {
    background: CARD,
    border: `1px solid ${BORDER}`,
    borderRadius: 16,
    padding: 14,
    boxShadow: "0 4px 12px rgba(46, 33, 18, 0.05)",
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
  reasonText: { margin: "12px 0 0", fontSize: 14, lineHeight: 1.45, color: INK },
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
    fontFamily: "inherit",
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
  modalBackdrop: {
    position: "fixed",
    inset: 0,
    background: "rgba(30, 27, 22, 0.45)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    zIndex: 100,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    background: CARD,
    border: `1.5px solid rgba(154, 91, 14, 0.35)`,
    borderTop: `3.5px solid ${MARIGOLD}`,
    borderRadius: 22,
    padding: 22,
    boxSizing: "border-box",
    boxShadow: "0 20px 50px rgba(30, 25, 20, 0.24)",
  },
};
