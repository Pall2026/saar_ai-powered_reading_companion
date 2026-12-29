"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

function capitalizeFirst(str) {
  const s = String(str ?? "").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}
import { detectBlockedSensitiveContent, filterPii } from "../phase-2/pii_filter.mjs";
import { detectDistress } from "../phase-2/distress_filter.mjs";
import {
  CHALLENGE_TROUBLE_REASONS,
  COOKIE_TOTAL_PIECES,
  DROP_REASONS,
  FINISH_FEELINGS,
  TIME_PRESETS,
  adjustPagesForPreviousFeeling,
  adjustPlanForTrouble,
  computeChallengeRange,
  computeCookieProgress,
  countCookiesInJar,
  estimatePagesFromMinutes,
  getChipDisplay,
  getBookCompletionKey,
  getChipPositions,
  getIstDateString,
  getReflectionQuestion,
  isBookDoneToday,
  shouldShowDailyChallenge,
  suggestNextTimePreset,
} from "../phase-2/lib/goals.mjs";

function HalfOrFullCookieSvg({ full = false, size = 68 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden="true">
      <defs>
        <clipPath id="saar-half-cookie">
          <rect x="0" y="0" width="40" height="80" />
        </clipPath>
      </defs>
      <circle cx="40" cy="40" r="32" fill="#f3e6cb" stroke="#d5b384" strokeWidth="2.5" />
      <g clipPath={full ? undefined : "url(#saar-half-cookie)"}>
        <circle cx="40" cy="40" r="32" fill="#d89643" stroke="#9e621c" strokeWidth="2.5" />
        <circle cx="26" cy="28" r="3.6" fill="#532e16" />
        <circle cx="23" cy="48" r="3.2" fill="#532e16" />
        <circle cx="35" cy="56" r="2.8" fill="#532e16" />
        <circle cx="52" cy="27" r="3.4" fill="#532e16" />
        <circle cx="55" cy="46" r="3.8" fill="#532e16" />
        <circle cx="43" cy="39" r="3.1" fill="#532e16" />
      </g>
    </svg>
  );
}

function ReadingJarSvg({ cookies = 0, halfCookie = false, inProgressCount = 0, width = 76, height = 92 }) {
  const filledCount = Math.min(5, Math.max(0, Math.round(Number(cookies) || 0)));
  const bakingCount = Math.min(5 - filledCount, Math.max(0, Math.round(Number(inProgressCount) || 0)));
  const positions = [
    { cx: 30, cy: 76, r: 9 },
    { cx: 48, cy: 76, r: 9 },
    { cx: 39, cy: 65, r: 9 },
    { cx: 29, cy: 55, r: 8.5 },
    { cx: 49, cy: 55, r: 8.5 },
  ];
  return (
    <svg width={width} height={height} viewBox="0 0 80 100" aria-hidden="true">
      {/* Soft shelf shadow */}
      <ellipse cx="40" cy="94" rx="24" ry="3.5" fill="rgba(46, 33, 18, 0.08)" />
      {/* Warm cork lid */}
      <rect x="20" y="6" width="40" height="10" rx="4" fill="#c98e46" stroke="#966122" strokeWidth="1.4" />
      <rect x="23" y="8" width="12" height="2" rx="1" fill="rgba(255,255,255,0.28)" />
      <rect x="24" y="15" width="32" height="5" rx="2" fill="#e5be82" />
      {/* Jar glass */}
      <path
        d="M22 20 H58 C64 20 68 25 68 33 V78 C68 85 62 90 54 90 H26 C18 90 12 85 12 78 V33 C12 25 16 20 22 20 Z"
        fill="rgba(255, 253, 248, 0.82)"
        stroke="#c9bda8"
        strokeWidth="1.8"
      />
      {/* Glass reflections */}
      <path d="M19 30 V75" stroke="rgba(255,255,255,0.92)" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M61 36 V62" stroke="rgba(255,255,255,0.55)" strokeWidth="1.8" strokeLinecap="round" />
      {/* Dotted cookie outlines for books currently in progress ("baking") */}
      {positions.slice(filledCount, filledCount + bakingCount).map((p, idx) => (
        <g key={`baking-${idx}`}>
          <circle
            cx={p.cx}
            cy={p.cy}
            r={p.r - 0.5}
            fill="rgba(216, 150, 67, 0.14)"
            stroke="rgba(154, 91, 14, 0.42)"
            strokeWidth="1.3"
            strokeDasharray="2.5 2.5"
          />
          <circle cx={p.cx - 2.5} cy={p.cy - 1.5} r="1" fill="rgba(154, 91, 14, 0.45)" />
          <circle cx={p.cx + 2.5} cy={p.cy + 1.5} r="1" fill="rgba(154, 91, 14, 0.45)" />
        </g>
      ))}
      {/* Half cookie preview */}
      {filledCount === 0 && bakingCount === 0 && halfCookie && (
        <g>
          <path d="M31 82 A9 9 0 0 1 49 82 Z" fill="#d89643" stroke="#9e621c" strokeWidth="1.4" />
          <circle cx="37" cy="79" r="1.4" fill="#532e16" />
          <circle cx="44" cy="79" r="1.3" fill="#532e16" />
        </g>
      )}
      {/* Stacked full cookies */}
      {positions.slice(0, filledCount).map((p, idx) => (
        <g key={idx}>
          <circle cx={p.cx} cy={p.cy} r={p.r} fill="#d89643" stroke="#9e621c" strokeWidth="1.4" />
          <circle cx={p.cx - 3} cy={p.cy - 2} r="1.3" fill="#532e16" />
          <circle cx={p.cx + 3} cy={p.cy + 1} r="1.4" fill="#532e16" />
          <circle cx={p.cx} cy={p.cy + 4} r="1.2" fill="#532e16" />
        </g>
      ))}
    </svg>
  );
}

function getTimeGreeting(name = "") {
  const hour = new Date().getHours();
  const base = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const clean = String(name ?? "").trim();
  return clean ? `${base}, ${clean}` : base;
}

function RoundCookieSvg({ progress = 0, chipCount = 0, celebrating = false, size = 224 }) {
  const cx = 110;
  const cy = 110;
  const r = celebrating ? 74 : 88;
  const clamped = Math.max(0, Math.min(1, Number(progress) || 0));
  const { count, showNumber, visibleDots } = getChipDisplay(chipCount);
  const chips = getChipPositions(visibleDots, cx, cy, celebrating ? 50 : 60);

  let wedgePath = "";
  if (!celebrating && clamped > 0 && clamped < 1) {
    const angleDeg = clamped * 360;
    const angleRad = ((angleDeg - 90) * Math.PI) / 180;
    const x = cx + r * Math.cos(angleRad);
    const y = cy + r * Math.sin(angleRad);
    const largeArc = angleDeg > 180 ? 1 : 0;
    wedgePath = `M ${cx} ${cy} L ${cx} ${cy - r} A ${r} ${r} 0 ${largeArc} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`;
  }

  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * 45 - 90) * (Math.PI / 180);
    const r1 = 87;
    const r2 = i % 2 === 0 ? 104 : 99;
    return {
      x1: cx + r1 * Math.cos(a),
      y1: cy + r1 * Math.sin(a),
      x2: cx + r2 * Math.cos(a),
      y2: cy + r2 * Math.sin(a),
    };
  });

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 220 220"
      role="img"
      aria-label={
        celebrating
          ? `Cookie celebration with ${count} ${count === 1 ? "chip" : "chips"}`
          : `Cookie dough ${Math.round(clamped * 100)}% filled with ${count} ${count === 1 ? "chip" : "chips"}`
      }
      style={{ display: "block", margin: "0 auto" }}
    >
      {celebrating && (
        <g>
          {rays.map((ray, idx) => (
            <line
              key={idx}
              x1={ray.x1.toFixed(1)}
              y1={ray.y1.toFixed(1)}
              x2={ray.x2.toFixed(1)}
              y2={ray.y2.toFixed(1)}
              stroke="#df9e2e"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
          ))}
        </g>
      )}

      {celebrating ? (
        <circle cx={cx} cy={cy} r={r} fill="#dca25b" stroke="#a66c26" strokeWidth="4" />
      ) : (
        <>
          <circle cx={cx} cy={cy} r={r} fill="#f2e6ca" />
          {clamped >= 1 ? (
            <circle cx={cx} cy={cy} r={r} fill="#ca8f46" />
          ) : (
            wedgePath && <path d={wedgePath} fill="#ca8f46" />
          )}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="#b57d39"
            strokeWidth="4"
            strokeDasharray="6 7"
          />
        </>
      )}

      {showNumber ? (
        <g>
          <rect x={cx - 28} y={cy - 18} width="56" height="36" rx="18" fill="#532e16" />
          <text
            x={cx}
            y={cy + 6}
            textAnchor="middle"
            fill="#fff8e8"
            fontSize="18"
            fontWeight="700"
          >
            {count}
          </text>
        </g>
      ) : (
        chips.map((ch, idx) => {
          const isNewest = celebrating && idx === chips.length - 1;
          return (
            <g
              key={idx}
              transform={`translate(${ch.x} ${ch.y}) rotate(${ch.rot})`}
            >
              {isNewest && (
                <ellipse cx="0" cy="0" rx={ch.rx + 4} ry={ch.ry + 4} fill="#fdf3df" />
              )}
              <ellipse cx="0" cy="0" rx={ch.rx} ry={ch.ry} fill="#532e16" />
            </g>
          );
        })
      )}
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
const SAGE = "#3b5946";
const MARIGOLD_SOFT = "#fdf0d5";

const QUESTIONS = {
  putDown: {
    step: 2,
    prompt: "What usually makes it difficult for you to stick with reading?",
    options: [
      { value: "find_time", label: "I struggle to find time" },
      { value: "distracted", label: "I get distracted easily" },
      { value: "lose_interest", label: "I lose interest after starting" },
      { value: "pick_book", label: "I don't know which book to pick" },
      { value: "routine", label: "I struggle to make reading a routine" },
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
    step: 4,
    prompt: "How much time can you realistically dedicate to reading?",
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

const PROFILE_GENRE_OPTIONS = [
  { value: "light_fiction", label: "Light fiction" },
  { value: "literary_fiction", label: "Literary fiction" },
  { value: "thriller", label: "Thriller & mystery" },
  { value: "short_stories", label: "Short stories" },
  { value: "historical_fiction", label: "Historical" },
  { value: "fantasy_scifi", label: "Fantasy & sci-fi" },
  { value: "romance", label: "Romance" },
  { value: "self_growth", label: "Self-growth" },
  { value: "biography", label: "Biography" },
  { value: "business", label: "Business" },
  { value: "history_science", label: "History & science" },
  { value: "food_travel_arts", label: "Travel & arts" },
];

const PROFILE_MOOD_OPTIONS = [
  { value: "warm_light", label: "Warm & light" },
  { value: "emotional", label: "Emotional" },
  { value: "thoughtful", label: "Thoughtful" },
  { value: "fast_paced", label: "Fast-paced" },
  { value: "calm_hopeful", label: "Calm & hopeful" },
];

const REMINDER_DAYS = [
  { value: "mon", short: "M", label: "Monday" },
  { value: "tue", short: "T", label: "Tuesday" },
  { value: "wed", short: "W", label: "Wednesday" },
  { value: "thu", short: "T", label: "Thursday" },
  { value: "fri", short: "F", label: "Friday" },
  { value: "sat", short: "S", label: "Saturday" },
  { value: "sun", short: "S", label: "Sunday" },
];

function formatReminderTime(hhmm) {
  const parts = String(hhmm || "20:00").split(":");
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "8:00 PM";
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}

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

function PhotoCropModal({ file, label = "Crop the text area", onCancel, onConfirm }) {
  const [imgUrl, setImgUrl] = useState(null);
  const [crop, setCrop] = useState({ x: 0.08, y: 0.2, w: 0.84, h: 0.5 });
  const [applying, setApplying] = useState(false);
  const stageRef = useRef(null);
  const imgRef = useRef(null);
  const dragRef = useRef(null);

  useEffect(() => {
    if (!file) {
      setImgUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setImgUrl(url);
    setCrop({ x: 0.08, y: 0.2, w: 0.84, h: 0.5 });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (!file || !imgUrl) return null;

  const MIN_SIZE = 0.12;

  const startDrag = (mode, e) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      rectW: rect.width,
      rectH: rect.height,
      orig: { ...crop },
    };
  };

  const onMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    e.preventDefault();
    const dx = (e.clientX - d.startX) / d.rectW;
    const dy = (e.clientY - d.startY) / d.rectH;
    const { orig, mode } = d;
    let { x, y, w, h } = orig;

    if (mode === "move") {
      x = Math.max(0, Math.min(1 - w, orig.x + dx));
      y = Math.max(0, Math.min(1 - h, orig.y + dy));
    } else {
      if (mode.includes("e")) {
        w = Math.max(MIN_SIZE, Math.min(1 - orig.x, orig.w + dx));
      }
      if (mode.includes("s")) {
        h = Math.max(MIN_SIZE, Math.min(1 - orig.y, orig.h + dy));
      }
      if (mode.includes("w")) {
        const nextX = Math.max(0, Math.min(orig.x + orig.w - MIN_SIZE, orig.x + dx));
        w = orig.w + (orig.x - nextX);
        x = nextX;
      }
      if (mode.includes("n")) {
        const nextY = Math.max(0, Math.min(orig.y + orig.h - MIN_SIZE, orig.y + dy));
        h = orig.h + (orig.y - nextY);
        y = nextY;
      }
    }
    setCrop({ x, y, w, h });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleCropAndUse = async () => {
    const imgEl = imgRef.current;
    if (!imgEl || !imgEl.naturalWidth || !imgEl.naturalHeight) {
      onConfirm(file);
      return;
    }
    setApplying(true);
    try {
      const sx = Math.round(crop.x * imgEl.naturalWidth);
      const sy = Math.round(crop.y * imgEl.naturalHeight);
      const sw = Math.max(1, Math.round(crop.w * imgEl.naturalWidth));
      const sh = Math.max(1, Math.round(crop.h * imgEl.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, sw, sh);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
      if (!blob) {
        onConfirm(file);
        return;
      }
      const croppedFile = new File([blob], "cropped-page.jpg", { type: "image/jpeg" });
      onConfirm(croppedFile);
    } catch {
      onConfirm(file);
    } finally {
      setApplying(false);
    }
  };

  const handleStyle = (pos) => ({
    position: "absolute",
    width: 28,
    height: 28,
    display: "flex",
    alignItems: pos.includes("n") ? "flex-start" : "flex-end",
    justifyContent: pos.includes("w") ? "flex-start" : "flex-end",
    cursor: `${pos}-resize`,
    touchAction: "none",
    ...(pos === "nw" ? { top: -4, left: -4 } : {}),
    ...(pos === "ne" ? { top: -4, right: -4 } : {}),
    ...(pos === "sw" ? { bottom: -4, left: -4 } : {}),
    ...(pos === "se" ? { bottom: -4, right: -4 } : {}),
  });

  const bracketStyle = (pos) => ({
    width: 16,
    height: 16,
    borderColor: "#f7c772",
    borderStyle: "solid",
    borderWidth: 0,
    ...(pos.includes("n") ? { borderTopWidth: 3.5 } : { borderBottomWidth: 3.5 }),
    ...(pos.includes("w") ? { borderLeftWidth: 3.5 } : { borderRightWidth: 3.5 }),
    borderRadius: 2,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1200,
        background: "rgba(30, 22, 14, 0.72)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 14,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 420,
          background: "#fffdf8",
          borderRadius: 20,
          border: "1px solid #e4d7c1",
          boxShadow: "0 18px 44px rgba(30, 22, 14, 0.28)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          maxHeight: "90vh",
        }}
      >
        <div
          style={{
            padding: "13px 16px",
            borderBottom: "1px solid #e4d7c1",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <div>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "#1e1914" }}>{label}</p>
            <p style={{ margin: "2px 0 0", fontSize: 12, color: "#625749" }}>
              Drag the box or corners to pick just the lines you want Saar to read.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel crop"
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              border: "1px solid #e4d7c1",
              background: "#faf4e8",
              color: "#625749",
              fontSize: 16,
              fontWeight: 700,
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            ×
          </button>
        </div>

        <div
          style={{
            padding: 12,
            background: "#1c1611",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            flex: 1,
          }}
        >
          <div
            ref={stageRef}
            onPointerMove={onMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{
              position: "relative",
              display: "inline-block",
              maxWidth: "100%",
              maxHeight: "56vh",
              userSelect: "none",
              touchAction: "none",
              overflow: "hidden",
              borderRadius: 8,
            }}
          >
            <img
              ref={imgRef}
              src={imgUrl}
              alt="Captured book page to crop"
              draggable={false}
              style={{
                display: "block",
                maxWidth: "100%",
                maxHeight: "56vh",
                width: "auto",
                height: "auto",
                pointerEvents: "none",
              }}
            />
            <div
              onPointerDown={(e) => startDrag("move", e)}
              style={{
                position: "absolute",
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.w * 100}%`,
                height: `${crop.h * 100}%`,
                border: "2px solid #f7c772",
                boxShadow: "0 0 0 9999px rgba(18, 12, 8, 0.58)",
                cursor: "move",
                touchAction: "none",
              }}
            >
              {["nw", "ne", "sw", "se"].map((pos) => (
                <div key={pos} onPointerDown={(e) => startDrag(pos, e)} style={handleStyle(pos)}>
                  <div style={bracketStyle(pos)} />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div
          style={{
            padding: "12px 14px",
            borderTop: "1px solid #e4d7c1",
            display: "flex",
            gap: 8,
            background: "#fffdf8",
          }}
        >
          <button
            type="button"
            disabled={applying}
            onClick={() => onConfirm(file)}
            style={{
              minHeight: 42,
              padding: "0 14px",
              borderRadius: 12,
              border: "1px solid #e4d7c1",
              background: "#faf4e8",
              color: "#625749",
              fontSize: 13.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Use full photo
          </button>
          <button
            type="button"
            disabled={applying}
            onClick={handleCropAndUse}
            style={{
              flex: 1,
              minHeight: 42,
              padding: "0 16px",
              borderRadius: 12,
              border: "none",
              background: "#9a5b0e",
              color: "#fff",
              fontSize: 14,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {applying ? "Cropping..." : "Crop & scan"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function SaarApp() {
  // screen: "welcome" | "q1" | "restart" | "restart_done" | "q2" | "q3" | "q4" | "q5" | "results" | "home" | "library" | "saved" | "profile"
  const [screen, setScreen] = useState("welcome");

  // Auth & shelf state
  const [user, setUser] = useState(null);
  const [shelf, setShelf] = useState([]);
  const [savedNotes, setSavedNotes] = useState([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [readToday, setReadToday] = useState(false);
  const [daysReadThisWeek, setDaysReadThisWeek] = useState(0);
  const [totalDaysRead, setTotalDaysRead] = useState(0);
  const [celebrationCard, setCelebrationCard] = useState(null); // { title, subtitle, page, startPage, totalPages, chips, daysThisWeek, finished, bookId, bookTitle, bookAuthor }
  const [completionReflection, setCompletionReflection] = useState("");
  const [completionQuotes, setCompletionQuotes] = useState([{ id: "q-0", text: "", page: "" }]);
  const [activeQuoteIdx, setActiveQuoteIdx] = useState(0);
  const [showCompletionQuote, setShowCompletionQuote] = useState(false);
  const [completionSaving, setCompletionSaving] = useState(false);
  const [quoteInputMode, setQuoteInputMode] = useState("type"); // "type" | "photo" | "voice"
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [photoLines, setPhotoLines] = useState([]);
  const [photoSelectedIdx, setPhotoSelectedIdx] = useState([]);
  const [photoRemaining, setPhotoRemaining] = useState(null);
  const [voiceTarget, setVoiceTarget] = useState(null); // "quote" | "reflection" | null
  const [voiceSecondsLeft, setVoiceSecondsLeft] = useState(30);
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [voiceRemaining, setVoiceRemaining] = useState(null);
  const quotePhotoInputRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const voiceTimerRef = useRef(null);
  const voiceChunksRef = useRef([]);
  const [savedTab, setSavedTab] = useState("quotes"); // "quotes" | "reflections"
  const [profileAvatarUrl, setProfileAvatarUrl] = useState(null);
  const profilePhotoInputRef = useRef(null);
  const [selectedCollectionKey, setSelectedCollectionKey] = useState(null); // null | "__general__" | book_id / legacy key
  const [collectionTab, setCollectionTab] = useState("quotes"); // "quotes" | "reflections"
  const [collectionSearch, setCollectionSearch] = useState("");
  const [rediscoverQuery, setRediscoverQuery] = useState("");
  const [rediscoverLoading, setRediscoverLoading] = useState(false);
  const [rediscoverError, setRediscoverError] = useState(null);
  const [rediscoverMatches, setRediscoverMatches] = useState([]);
  const [rediscoverSearched, setRediscoverSearched] = useState(false);
  const [rediscoverEmptyMsg, setRediscoverEmptyMsg] = useState(null);
  const [rediscoverMode, setRediscoverMode] = useState(null);
  const [showNewReflection, setShowNewReflection] = useState(false);
  const [newReflectionText, setNewReflectionText] = useState("");
  const [newReflectionBook, setNewReflectionBook] = useState("");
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
  const [restartTimeToday, setRestartTimeToday] = useState(5);
  const [readingPace, setReadingPace] = useState("comfortable");
  const [restartCustomTime, setRestartCustomTime] = useState("");
  const [restartShowOtherTime, setRestartShowOtherTime] = useState(false);
  const [restartSavedBookId, setRestartSavedBookId] = useState(null);
  const [restartDoneByBook, setRestartDoneByBook] = useState({});
  const [dailySessionFeedback, setDailySessionFeedback] = useState({});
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
  const [showIfStuckTip, setShowIfStuckTip] = useState(false);
  const [askExpanded, setAskExpanded] = useState(false);
  const [askMessages, setAskMessages] = useState([]);
  const [piiPopupMessage, setPiiPopupMessage] = useState(null);
  const [askPhotoLoading, setAskPhotoLoading] = useState(false);
  const [cropDraft, setCropDraft] = useState(null); // { file, label }
  const cropConfirmRef = useRef(null);
  function openPhotoCrop(file, onConfirm, label = "Crop the text area") {
    if (!file) return;
    cropConfirmRef.current = onConfirm;
    setCropDraft({ file, label });
  }
  const askDragStartYRef = useRef(null);
  const askScrollRef = useRef(null);
  const askPhotoInputRef = useRef(null);
  const [showExplainHindi, setShowExplainHindi] = useState(false);
  const [stillHardLoading, setStillHardLoading] = useState(false);
  const [quoteDraft, setQuoteDraft] = useState("");
  const [restartQuoteMode, setRestartQuoteMode] = useState("type"); // "type" | "photo" | "voice"
  const [restartQuotePage, setRestartQuotePage] = useState("");
  const [captureTab, setCaptureTab] = useState("quote"); // "quote" | "reflection"
  const [restartReflectionDraft, setRestartReflectionDraft] = useState("");
  const [restartReflectionSavedMsg, setRestartReflectionSavedMsg] = useState("");
  const [quoteSavedMsg, setQuoteSavedMsg] = useState("");
  const [showQuoteBox, setShowQuoteBox] = useState(false);
  const [pagePromptOpen, setPagePromptOpen] = useState(false);
  const [pageInputDraft, setPageInputDraft] = useState("");
  const [totalPagesDraft, setTotalPagesDraft] = useState("");
  const [totalPagesOverrides, setTotalPagesOverrides] = useState({});
  const [challengeAcceptedDay, setChallengeAcceptedDay] = useState("");
  const [celebrationMsg, setCelebrationMsg] = useState("");
  const [readerName, setReaderName] = useState("");
  const [loginMode, setLoginMode] = useState("password");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [justAddedTitle, setJustAddedTitle] = useState("");
  const [justAddedBook, setJustAddedBook] = useState(null);
  const [libraryFilter, setLibraryFilter] = useState("all");
  const [primaryChallengeId, setPrimaryChallengeId] = useState(null);
  const [troubleOpen, setTroubleOpen] = useState(false);
  const [troubleMessage, setTroubleMessage] = useState("");
  const [addingTheme, setAddingTheme] = useState(false);
  const [newThemeDraft, setNewThemeDraft] = useState("");
  const [showBellToast, setShowBellToast] = useState(false);

  // 5-step discovery answers
  const [bookKind, setBookKind] = useState("");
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
  const tasteReqIdRef = useRef(0);
  const [dailyMinutes, setDailyMinutes] = useState(null);
  const [q5Other, setQ5Other] = useState("");
  const [preferredMood, setPreferredMood] = useState("");

  // Profile: reading reminders (connected to active challenge) & minimal settings
  const [reminders, setReminders] = useState({
    enabled: false,
    time: "20:00",
    mode: "every_day", // "every_day" | "selected_days"
    days: ["mon", "tue", "wed", "thu", "fri"],
  });
  const [editingPrefs, setEditingPrefs] = useState(false);
  const [prefsSavedFlash, setPrefsSavedFlash] = useState(false);
  const [editingProfileName, setEditingProfileName] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState("");
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const remindersCardRef = useRef(null);

  // Results state
  const [picks, setPicks] = useState([]);
  const [dismissedIds, setDismissedIds] = useState([]);
  const [dismissFeedback, setDismissFeedback] = useState({});
  const [expandedSummaries, setExpandedSummaries] = useState({});
  const [dailyGoalPages, setDailyGoalPages] = useState(3);
  const [goalReason, setGoalReason] = useState("");
  const [noCloseMatch, setNoCloseMatch] = useState(false);
  const [recLang, setRecLang] = useState("en");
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
      const rawFeel = window.localStorage.getItem("saar_daily_feeling_v1");
      if (rawFeel) setDailySessionFeedback(JSON.parse(rawFeel));
      const rawName = window.localStorage.getItem("saar_reader_name_v1");
      if (rawName) setReaderName(rawName);
      const rawLocalShelf = window.localStorage.getItem("saar_local_shelf_v1");
      if (rawLocalShelf) {
        const parsed = JSON.parse(rawLocalShelf);
        if (Array.isArray(parsed) && parsed.length > 0) setShelf(parsed);
      }
      const rawReminders = window.localStorage.getItem("saar_reading_reminders_v1");
      if (rawReminders) {
        const parsed = JSON.parse(rawReminders);
        if (parsed && typeof parsed === "object") {
          setReminders((prev) => ({
            enabled: Boolean(parsed.enabled),
            time: typeof parsed.time === "string" && parsed.time ? parsed.time : prev.time,
            mode: parsed.mode === "selected_days" ? "selected_days" : "every_day",
            days: Array.isArray(parsed.days) && parsed.days.length > 0 ? parsed.days : prev.days,
          }));
        }
      }
      const rawPrefs = window.localStorage.getItem("saar_reader_prefs_v1");
      const rawAvatar = window.localStorage.getItem("saar_profile_avatar_v1");
      if (rawAvatar && rawAvatar.startsWith("data:image/")) setProfileAvatarUrl(rawAvatar);
      if (rawPrefs) {
        const parsed = JSON.parse(rawPrefs);
        if (parsed && typeof parsed === "object") {
          if (Array.isArray(parsed.genres)) setGenres(parsed.genres);
          if (typeof parsed.preferredMood === "string") setPreferredMood(parsed.preferredMood);
          if (["slow", "comfortable", "brisk"].includes(parsed.readingPace)) {
            setReadingPace(parsed.readingPace);
          }
          if (Number.isFinite(Number(parsed.dailyMinutes)) && Number(parsed.dailyMinutes) > 0) {
            setDailyMinutes(Number(parsed.dailyMinutes));
          }
          if (typeof parsed.want === "string") setWant(parsed.want);
          if (typeof parsed.q3Other === "string") setQ3Other(parsed.q3Other);
          if (parsed.bookLang === "hi" || parsed.bookLang === "en") {
            setRecLang(parsed.bookLang);
          }
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  function updateReminders(patch) {
    setReminders((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem("saar_reading_reminders_v1", JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function persistBookLang(nextLang) {
    const clean = nextLang === "hi" ? "hi" : "en";
    setRecLang(clean);
    try {
      const raw = window.localStorage.getItem("saar_reader_prefs_v1");
      const existing = raw ? JSON.parse(raw) : {};
      window.localStorage.setItem(
        "saar_reader_prefs_v1",
        JSON.stringify({
          ...(existing && typeof existing === "object" ? existing : {}),
          bookLang: clean,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }

  function saveReaderPreferences() {
    const safeBookLang = recLang === "hi" ? "hi" : "en";
    try {
      const raw = window.localStorage.getItem("saar_reader_prefs_v1");
      const existing = raw ? JSON.parse(raw) : {};
      window.localStorage.setItem(
        "saar_reader_prefs_v1",
        JSON.stringify({
          ...(existing && typeof existing === "object" ? existing : {}),
          genres,
          preferredMood,
          readingPace,
          dailyMinutes: dailyMinutes ?? 15,
          want,
          q3Other: q3Other.trim(),
          bookLang: safeBookLang,
        })
      );
    } catch {
      // Ignore storage errors
    }
    setEditingPrefs(false);
    setPrefsSavedFlash(true);
    window.setTimeout(() => setPrefsSavedFlash(false), 2200);
  }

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
    setTotalDaysRead(data.totalDaysRead ?? data.daysReadThisWeek ?? 0);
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

  function persistLocalShelf(nextShelf) {
    setShelf(nextShelf);
    try {
      window.localStorage.setItem("saar_local_shelf_v1", JSON.stringify(nextShelf));
    } catch {}
  }

  function upsertLocalBook(entry) {
    setShelf((prev) => {
      const idx = prev.findIndex((b) => b.book_id === entry.book_id);
      const next = idx >= 0
        ? prev.map((b, i) => (i === idx ? { ...b, ...entry } : b))
        : [entry, ...prev];
      try {
        window.localStorage.setItem("saar_local_shelf_v1", JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  async function saveBookToShelf(bookId, status = "want_to_read", extra = {}) {
    if (!user) {
      setShelf((prev) => {
        const next = prev.map((b) =>
          b.book_id === bookId ? { ...b, status, ...extra } : b
        );
        try {
          window.localStorage.setItem("saar_local_shelf_v1", JSON.stringify(next));
        } catch {}
        return next;
      });
      return true;
    }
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
    setShowReflection(false);
    setReflectionSaved(false);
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

  async function handleExplainSentence(overrideText) {
    const clean = String(overrideText ?? sentenceInput).trim();
    if (!clean) return;
    const wordCount = clean.split(/\s+/).length;
    if (wordCount > 60) {
      setExplainError("Please keep it under 60 words.");
      return;
    }
    // Check BEFORE adding the message to chat or calling the API
    const localSensitiveCheck = detectBlockedSensitiveContent(clean);
    if (localSensitiveCheck.blocked) {
      setSentenceInput("");
      setExplainError(null);
      setPiiPopupMessage(localSensitiveCheck.message);
      return;
    }
    const userMsg = { id: `u-${Date.now()}`, role: "user", text: clean };
    setAskMessages((prev) => [...prev, userMsg]);
    setSentenceInput("");
    setExplainLoading(true);
    setExplainError(null);
    setExplainResult(null);
    setExplainDone(false);
    setShowExplainHindi(false);
    setTimeout(() => {
      if (askScrollRef.current) {
        askScrollRef.current.scrollTop = askScrollRef.current.scrollHeight;
      }
    }, 30);
    const lastMsg = askMessages[askMessages.length - 1];
    const previousTurn =
      lastMsg && lastMsg.role === "assistant" && lastMsg.intent === "clarify" && lastMsg.origUserMessage
        ? {
            intent: "clarify",
            userMessage: lastMsg.origUserMessage,
            assistantQuestion: lastMsg.text || "",
          }
        : null;
    try {
      const res = await fetch("/api/ask-saar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: clean,
          lang: "en",
          bookContext: {
            title: restartTitle || currentBook?.title || "",
            stoppingSpot: restartSpot || "",
            timeToday: Number(restartTimeToday) || 15,
            pacePreference: readingPace,
            genres,
          },
          ...(previousTurn ? { previousTurn } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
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
      if (data.piiBlocked) {
        setAskMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
        setPiiPopupMessage(
          data.message ||
            "For your privacy, please don't share personal details like PAN, Aadhaar, phone numbers, emails, passwords, or ID photos here. Ask Saar is only for explaining words, lines, and pages from your book."
        );
        return;
      }
      if (!res.ok) throw new Error(data.error || "Could not handle that right now.");
      const intent = data.intent || "explain";
      let assistantMsg;
      if (intent === "explain" && data.data) {
        setExplainResult(data.data);
        assistantMsg = {
          id: `a-${Date.now()}`,
          role: "assistant",
          intent: "explain",
          mode: data.data.mode || "line",
          text: data.data.easy_english || "",
          example: data.data.example || "",
          hindi: data.data.hindi || "",
          showHindi: false,
          kannada: data.data.kannada || "",
          showKannada: false,
        };
      } else if (intent === "goal_help" && data.data) {
        assistantMsg = {
          id: `a-${Date.now()}`,
          role: "assistant",
          intent: "goal_help",
          goalData: data.data,
        };
      } else if (intent === "recommend" && data.data) {
        assistantMsg = {
          id: `a-${Date.now()}`,
          role: "assistant",
          intent: "recommend",
          picks: Array.isArray(data.data.picks) ? data.data.picks : [],
          followUp: data.clarification_question || null,
        };
      } else if (intent === "clarify") {
        assistantMsg = {
          id: `a-${Date.now()}`,
          role: "assistant",
          intent: "clarify",
          text: data.clarification_question || "Could you share a little more about what you need help with?",
          origUserMessage: clean,
        };
      } else {
        assistantMsg = {
          id: `a-${Date.now()}`,
          role: "assistant",
          intent: "general_reading",
          text: data.data?.reply || "I'm here whenever you want to chat about your reading.",
        };
      }
      setAskMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setExplainError(err.message);
    } finally {
      setExplainLoading(false);
      setTimeout(() => {
        if (askScrollRef.current) {
          askScrollRef.current.scrollTop = askScrollRef.current.scrollHeight;
        }
      }, 40);
    }
  }

  async function handleAskPhotoUpload(file) {
    if (!file || askPhotoLoading || explainLoading) return;
    setExplainError(null);
    setAskPhotoLoading(true);
    try {
      const uploadFile = await shrinkPhotoForUpload(file);
      const fd = new FormData();
      fd.append("file", uploadFile);
      fd.append("language", "en-IN");
      if (user?.id) fd.append("userId", String(user.id));
      const res = await fetch("/api/quote-photo", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (typeof data.remainingToday === "number") setPhotoRemaining(data.remainingToday);
      if (!res.ok) {
        setExplainError(data.error || "Couldn't read that photo. Try again or type the line.");
        return;
      }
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
      const extracted = String(data.text || "").trim();
      if (!extracted) {
        setExplainError("No readable text found on that photo. Try a sharper, well-lit page.");
        return;
      }
      const words = extracted.split(/\s+/).filter(Boolean);
      const clipped = words.slice(0, 60).join(" ");
      setAskPhotoLoading(false);
      await handleExplainSentence(clipped);
    } catch {
      setExplainError("Network issue while reading that photo. You can type the line instead.");
    } finally {
      setAskPhotoLoading(false);
      if (askPhotoInputRef.current) askPhotoInputRef.current.value = "";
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
      const localId = restartEditingId || `local-${Date.now()}`;
      upsertLocalBook({
        book_id: localId,
        title: payload.title,
        author: payload.author || "",
        cover_id: payload.coverId ?? null,
        coverUrl: restartCoverUrl ?? null,
        page_count: payload.pageCount ?? null,
        stopping_spot: payload.stoppingSpot || "",
        status: "reading",
        current_page: 0,
      });
      setRestartSavedBookId(localId);
      setRestartEditingId(null);
      setScreen("home");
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
    if (!user) {
      const completed = action === "complete";
      const skipped = action === "skip";
      const todayKey = getIstDateString();
      setShelf((prev) => {
        const next = prev.map((b) =>
          b.book_id === book.book_id
            ? {
                ...b,
                current_page: Number.isFinite(Number(currentPage)) && currentPage !== null ? Number(currentPage) : b.current_page,
                todayGoal: {
                  goal_day_ist: todayKey,
                  goal_unit: unit,
                  goal_target: Number(target) || 2,
                  completed: completed || (b.todayGoal?.goal_day_ist === todayKey && Boolean(b.todayGoal?.completed)),
                  skipped,
                },
              }
            : b
        );
        try {
          window.localStorage.setItem("saar_local_shelf_v1", JSON.stringify(next));
        } catch {}
        return next;
      });
      if (completed) {
        if (!readToday) {
          setReadToday(true);
          setDaysReadThisWeek((d) => Math.min(7, d + 1));
          setTotalDaysRead((d) => d + 1);
        }
      }
      setEditingGoal(false);
      return;
    }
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
    const startTarget = Number(dailyGoalPages) || estimatePagesFromMinutes(dailyMinutes || 5);
    setJustAddedTitle(book.title || "Your book");
    setJustAddedBook({
      book_id: book.id,
      title: book.title,
      author: book.author || "",
      cover_id: book.cover_id ?? null,
      coverUrl: book.coverUrl ?? null,
      page_count: book.page_count ?? null,
    });
    if (!user) {
      upsertLocalBook({
        book_id: book.id,
        title: book.title,
        author: book.author || "",
        cover_id: book.cover_id ?? null,
        coverUrl: book.coverUrl ?? null,
        page_count: book.page_count ?? null,
        summary: book.summary ?? "",
        content_note: book.content_note ?? null,
        status: "want_to_read",
        current_page: 0,
        todayGoal: {
          goal_day_ist: getIstDateString(),
          goal_unit: "pages",
          goal_target: startTarget,
          completed: false,
          skipped: false,
        },
      });
      setScreen("book_added");
      return;
    }
    const ok = await saveBookToShelf(book.id, "want_to_read");
    if (ok) {
      await handleGoalAction({ book_id: book.id }, "upsert", "pages", startTarget);
      setScreen("book_added");
    }
  }

  async function handleAddToShelfInChat(book) {
    if (!book?.id || isOnShelf(book.id) || savingId === book.id) return;
    setExplainError(null);
    const startTarget = Number(dailyGoalPages) || estimatePagesFromMinutes(dailyMinutes || 5);
    try {
      if (!user) {
        upsertLocalBook({
          book_id: book.id,
          title: book.title,
          author: book.author || "",
          cover_id: book.cover_id ?? null,
          coverUrl: book.coverUrl ?? null,
          page_count: book.page_count ?? null,
          summary: book.summary ?? "",
          content_note: book.content_note ?? null,
          status: "want_to_read",
          current_page: 0,
          todayGoal: {
            goal_day_ist: getIstDateString(),
            goal_unit: "pages",
            goal_target: startTarget,
            completed: false,
            skipped: false,
          },
        });
        return;
      }
      const ok = await saveBookToShelf(book.id, "want_to_read");
      if (!ok) {
        setExplainError("Couldn't add that book to your shelf. Please try again.");
      }
    } catch {
      setExplainError("Couldn't add that book to your shelf. Please try again.");
    }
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
    try {
      await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "logout" }),
      });
    } catch {
      // Clear local session state even if the network request fails
    } finally {
      setUser(null);
      setShelf([]);
      setSavedNotes([]);
      setSelectedCollectionKey(null);
      setRediscoverMatches([]);
      setRediscoverSearched(false);
      setReadToday(false);
      setScreen("profile_intro");
    }
  }

  async function handleReadToday() {
    const res = await fetch("/api/read-today", { method: "POST" });
    if (res.ok) setReadToday(true);
  }

  function clearRestartState() {
    setRestartTitle("");
    setRestartAuthor("");
    setRestartCoverId(null);
    setRestartCoverUrl(null);
    setRestartPages(null);
    setRestartSpot("");
    setRestartOther("");
    setRestartTimeToday(5);
    setRestartCustomTime("");
    setRestartShowOtherTime(false);
    setRestartSavedBookId(null);
    setShowReflection(false);
    setReflectionSaved(false);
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

  async function toggleRestartVoice(target = "restart") {
    setVoiceError("");
    if (voiceTarget === target) {
      if (voiceTimerRef.current) {
        clearInterval(voiceTimerRef.current);
        voiceTimerRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try { mediaRecorderRef.current.stop(); } catch {}
      }
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError("Your browser doesn't support voice recording here. You can type instead.");
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try { mediaRecorderRef.current.stop(); } catch {}
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const denied = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
      setVoiceError(
        denied
          ? "Microphone access is blocked. Allow mic permission in your browser, or just type instead."
          : "Couldn't open the microphone. You can type instead."
      );
      return;
    }
    mediaStreamRef.current = stream;
    voiceChunksRef.current = [];
    const recorder = new MediaRecorder(stream);
    mediaRecorderRef.current = recorder;
    setVoiceTarget(target);
    setVoiceSecondsLeft(30);

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) voiceChunksRef.current.push(e.data);
    };
    recorder.onstop = async () => {
      if (voiceTimerRef.current) {
        clearInterval(voiceTimerRef.current);
        voiceTimerRef.current = null;
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      const cleanMime = String(recorder.mimeType || "audio/webm").split(";")[0].trim().toLowerCase() || "audio/webm";
      const ext = cleanMime.includes("mp4") ? "mp4" : cleanMime.includes("ogg") ? "ogg" : cleanMime.includes("wav") ? "wav" : "webm";
      const blob = new Blob(voiceChunksRef.current, { type: cleanMime });
      voiceChunksRef.current = [];
      setVoiceTarget(null);
      if (blob.size === 0) {
        setVoiceError("Nothing was recorded. Try again or type instead.");
        return;
      }
      setVoiceLoading(true);
      try {
        const fd = new FormData();
        fd.append("file", blob, `voice.${ext}`);
        fd.append("languageCode", "hi-IN");
        fd.append("mode", "codemix");
        if (user?.id) fd.append("userId", String(user.id));
        const res = await fetch("/api/voice-transcribe", { method: "POST", body: fd });
        const data = await res.json().catch(() => ({}));
        if (typeof data.remainingToday === "number") setVoiceRemaining(data.remainingToday);
        if (!res.ok) {
          setVoiceError(data.error || "Couldn't transcribe that clip. You can type instead.");
          return;
        }
        if (data.distress) {
          setDistress({
            emergency: data.emergency || "112",
            helpline: data.helpline || "14416",
            message: data.supportMessage,
          });
          setScreen("results");
          return;
        }
        const heard = String(data.transcript || "").trim();
        if (!heard) {
          setVoiceError("Couldn't catch clear words. Try speaking closer to the mic or type instead.");
          return;
        }
        if (target === "restart_quote") {
          setQuoteDraft((prev) => (prev.trim() ? `${prev.trim()} ${heard}` : heard));
        } else if (target === "restart_reflection") {
          setRestartReflectionDraft((prev) => (prev.trim() ? `${prev.trim()} ${heard}` : heard).slice(0, 280));
        } else {
          setRestartOther((prev) => (prev.trim() ? `${prev.trim()} ${heard}` : heard));
        }
      } catch {
        setVoiceError("Network issue while transcribing voice. You can type instead.");
      } finally {
        setVoiceLoading(false);
      }
    };

    recorder.start();
    let remaining = 30;
    voiceTimerRef.current = setInterval(() => {
      remaining -= 1;
      setVoiceSecondsLeft(Math.max(0, remaining));
      if (remaining <= 0) {
        if (voiceTimerRef.current) {
          clearInterval(voiceTimerRef.current);
          voiceTimerRef.current = null;
        }
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
          try { mediaRecorderRef.current.stop(); } catch {}
        }
      }
    }, 1000);
  }

  async function shrinkPhotoForUpload(file, { maxDim = 1600, quality = 0.82 } = {}) {
    if (!file || typeof document === "undefined" || file.size <= 350 * 1024) return file;
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          URL.revokeObjectURL(url);
          const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || 1) * ratio));
          const h = Math.max(1, Math.round((img.height || 1) * ratio));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) return resolve(file);
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob(
            (blob) => {
              if (!blob || blob.size >= file.size) return resolve(file);
              resolve(new File([blob], "page.jpg", { type: "image/jpeg" }));
            },
            "image/jpeg",
            quality
          );
        } catch {
          resolve(file);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(file);
      };
      img.src = url;
    });
  }

  function resetFlow() {
    clearRestartState();
    setScreen("q1");
    setBookKind("");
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
    const reqId = ++tasteReqIdRef.current;

    setTasteLoading(true);
    setTasteDistress(null);
    try {
      const res = await fetch("/api/taste-extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user?.id ?? null, text: trimmed }),
      });
      const text = await res.text();
      // Ignore stale responses if the user kept typing
      if (reqId !== tasteReqIdRef.current) return;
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
        setting: data.setting || "",
        primary_genre: data.primary_genre || "",
        subgenre: data.subgenre || "",
        core_theme: data.core_theme || "",
        narrative_premise: data.narrative_premise || "",
        qualities: Array.isArray(data.qualities) ? data.qualities.map(capitalizeFirst).filter(Boolean) : [],
        themes: Array.isArray(data.themes) ? data.themes.filter(Boolean) : [],
        emotional_tone: data.emotional_tone || "",
        character_journey: data.character_journey || "",
        storytelling_style: data.storytelling_style || "",
        needs_follow_up: Boolean(data.needs_follow_up),
        follow_up_question: data.follow_up_question || null,
        imageUrl: data.imageUrl || null,
        metadataSource: data.metadataSource || "none",
        fallback: Boolean(data.fallback),
      });
      setTasteEditing(false);
    } catch {
      if (reqId !== tasteReqIdRef.current) return;
      // Graceful fallback: continue with what the reader typed
      setTasteTag({
        title: trimmed,
        type: "unknown",
        confidence: "low",
        qualities: [],
        fallback: true,
      });
    } finally {
      if (reqId === tasteReqIdRef.current) {
        setTasteLoading(false);
      }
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
    }, 900);
    return () => clearTimeout(timer);
  }, [screen, enjoyed]);

  async function loadPicks(extraExcludeIds = dismissedIds) {
    setLoading(true);
    setError(null);
    setDistress(null);
    setScreen("results");

    const unselectedThemes = Array.isArray(tasteTag?.unselectedThemes) ? tasteTag.unselectedThemes : [];
    const unselectedQualities = Array.isArray(tasteTag?.unselectedQualities) ? tasteTag.unselectedQualities : [];
    const enjoyedMeta =
      tasteTag && tasteTag.title
        ? {
            title: tasteTag.title,
            type: tasteTag.type,
            confidence: tasteTag.confidence,
            setting: tasteTag.setting || "",
            primary_genre: tasteTag.primary_genre || "",
            subgenre: tasteTag.subgenre || "",
            core_theme: tasteTag.core_theme || "",
            narrative_premise: tasteTag.narrative_premise || "",
            qualities: (Array.isArray(tasteTag.qualities) ? tasteTag.qualities : []).filter(
              (q) => !unselectedQualities.includes(q)
            ),
            themes: (Array.isArray(tasteTag.themes) ? tasteTag.themes : []).filter(
              (t) => !unselectedThemes.includes(t)
            ),
            emotional_tone: tasteTag.emotional_tone || "",
            character_journey: tasteTag.character_journey || "",
            storytelling_style: tasteTag.storytelling_style || "",
            metadata_sufficient: typeof tasteTag.metadata_sufficient === "boolean" ? tasteTag.metadata_sufficient : undefined,
            preference_sufficient: typeof tasteTag.preference_sufficient === "boolean" ? tasteTag.preference_sufficient : undefined,
            whatLiked: tasteWhatLiked.trim(),
          }
        : enjoyed.trim()
          ? {
              title: enjoyed.trim(),
              type: "unknown",
              confidence: "low",
              qualities: [],
              themes: [],
              whatLiked: tasteWhatLiked.trim(),
            }
          : null;

    const moodLabel = PROFILE_MOOD_OPTIONS.find((m) => m.value === preferredMood)?.label || "";
    const hasStructuredTaste =
      Boolean(enjoyedMeta?.themes?.length) ||
      Boolean(enjoyedMeta?.character_journey) ||
      Boolean(enjoyedMeta?.qualities?.length);
    const combinedNote = [
      q2Other,
      moodLabel ? `Preferred mood: ${moodLabel}` : "",
      q3Other,
      enjoyedMeta?.themes?.length ? `Themes: ${enjoyedMeta.themes.join(", ")}` : "",
      enjoyedMeta?.character_journey ? `Character arc: ${enjoyedMeta.character_journey}` : "",
      enjoyedMeta?.emotional_tone ? `Tone: ${enjoyedMeta.emotional_tone}` : "",
      enjoyedMeta?.qualities?.length ? enjoyedMeta.qualities.join(", ") : "",
      enjoyedMeta?.whatLiked || "",
      !hasStructuredTaste ? enjoyed.trim() : "",
      q5Other,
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
          lang: recLang === "hi" ? "hi" : "en",
          friction: putDown || "not_sure",
          feeling: want || "relax",
          genres,
          dailyMinutes: dailyMinutes ?? 15,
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
  // Active Reading Challenges: ONLY books the user explicitly started (status === "reading").
  // Want-to-read, paused, abandoned, and completed books live in Library and never clutter Home.
  const activeChallenges = shelf.filter((b) => b.status === "reading");
  const currentBook =
    activeChallenges.find((b) => b.book_id === primaryChallengeId) ??
    activeChallenges[0] ??
    null;

  const isRestartFlow = ["restart", "restart_problem", "restart_time"].includes(screen);
  const stepNumber = isRestartFlow
    ? screen === "restart" ? 1 : screen === "restart_problem" ? 2 : 3
    : screen === "q1" || screen === "q_kind" ? 1 :
      screen === "q3" ? 2 :
      screen === "q4" ? 3 : 4;
  const totalSteps = isRestartFlow ? 3 : 4;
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
            {screen === "home" && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, position: "relative" }}>
                <button
                  type="button"
                  aria-label="Reminders"
                  onClick={() => {
                    setShowBellToast((v) => !v);
                  }}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    border: `1px solid ${BORDER}`,
                    background: CARD,
                    display: "grid",
                    placeItems: "center",
                    cursor: "pointer",
                    position: "relative",
                    padding: 0,
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                  <span
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      top: 7,
                      right: 7,
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      background: MARIGOLD,
                      border: `1.5px solid ${CARD}`,
                    }}
                  />
                </button>
                <button
                  type="button"
                  aria-label="Profile"
                  onClick={() => {
                    setShowBellToast(false);
                    setScreen("profile");
                  }}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    border: `1px solid rgba(154,91,14,0.28)`,
                    background: MARIGOLD_SOFT,
                    display: "grid",
                    placeItems: "center",
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={MARIGOLD} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
                  </svg>
                </button>
                {showBellToast && (
                  <div
                    role="status"
                    style={{
                      position: "absolute",
                      top: 44,
                      right: 0,
                      width: 220,
                      padding: "10px 12px",
                      borderRadius: 12,
                      background: CARD,
                      border: `1px solid ${BORDER}`,
                      boxShadow: "0 10px 26px rgba(46,33,18,0.14)",
                      fontSize: 12,
                      color: INK,
                      lineHeight: 1.4,
                      zIndex: 50,
                    }}
                  >
                    <strong>Today&apos;s reminder</strong>
                    <p style={{ margin: "4px 0 0", color: MUTED }}>
                      A few calm pages keep your habit growing.
                    </p>
                  </div>
                )}
              </div>
            )}
            {/* Skip question intentionally omitted across all onboarding paths */}
          </div>
        </header>
        )}

        {screen !== "welcome" && screen !== "profile_intro" && screen !== "q1" && screen !== "book_added" && screen !== "results" && screen !== "restart_done" && screen !== "home" && screen !== "library" && screen !== "saved" && screen !== "profile" && (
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
                fontFamily: "var(--font-lora), Georgia, serif",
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
              onClick={() => setScreen("profile_intro")}
              style={{ ...s.primaryBtn, marginTop: 32, minWidth: 160 }}
            >
              Begin
            </button>
          </section>
        )}

        {/* PROFILE INTRO — Attractive preview Sign-In screen (name only required for now) */}
        {screen === "profile_intro" && (
          <section
            style={{
              minHeight: "calc(100vh - 96px)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              padding: "20px 4px 28px",
            }}
          >
            <div style={{ textAlign: "center", marginBottom: 20 }}>
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 16,
                  background: MARIGOLD_SOFT,
                  border: "1.5px solid rgba(154, 91, 14, 0.22)",
                  display: "grid",
                  placeItems: "center",
                  boxShadow: "0 8px 20px rgba(154, 91, 14, 0.12)",
                  margin: "0 auto 14px",
                }}
              >
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M12 3C7.5 7 5 11.2 5 14.5C5 18.1 8.1 21 12 21C15.9 21 19 18.1 19 14.5C19 11.2 16.5 7 12 3Z"
                    fill="#fffdf8"
                    stroke="#9a5b0e"
                    strokeWidth="1.7"
                  />
                  <path d="M12 8V19" stroke="#3b5946" strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M12 13L8.8 11.2M12 15.6L15.2 13.8" stroke="#3b5946" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
              </div>
              <h1
                style={{
                  margin: 0,
                  fontFamily: "var(--font-lora), Georgia, serif",
                  fontSize: 27,
                  fontWeight: 600,
                  color: INK,
                  letterSpacing: "-0.02em",
                }}
              >
                Sign in to Saar
              </h1>
              <p style={{ margin: "6px 0 0", fontSize: 13.5, color: MUTED, lineHeight: 1.45 }}>
                Pick up right where you left off, a few calm pages at a time.
              </p>
            </div>

            <div
              style={{
                background: CARD,
                borderRadius: 20,
                border: `1px solid ${BORDER}`,
                boxShadow: "inset 0 3px 0 #9a5b0e, 0 12px 32px rgba(46, 33, 18, 0.08)",
                padding: "18px 18px 20px",
                overflow: "hidden",
              }}
            >
              {/* Segmented mode toggle: Sign in | OTP */}
              <div
                role="tablist"
                aria-label="Sign in method"
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 6,
                  padding: 4,
                  borderRadius: 12,
                  background: "#f3ece0",
                  marginBottom: 16,
                }}
              >
                {[
                  { id: "password", label: "Sign in" },
                  { id: "otp", label: "OTP" },
                ].map((tab) => {
                  const active = loginMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setLoginMode(tab.id);
                        setLoginError("");
                      }}
                      style={{
                        border: "none",
                        borderRadius: 9,
                        padding: "8px 10px",
                        fontSize: 13.5,
                        fontWeight: active ? 700 : 500,
                        background: active ? CARD : "transparent",
                        color: active ? INK : MUTED,
                        boxShadow: active ? "0 1px 4px rgba(46, 33, 18, 0.1)" : "none",
                        cursor: "pointer",
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {loginMode === "password" ? (
                <div style={{ display: "grid", gap: 13 }}>
                  <div>
                    <label
                      htmlFor="welcome-reader-name"
                      style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: INK, marginBottom: 6 }}
                    >
                      Username
                    </label>
                    <input
                      id="welcome-reader-name"
                      type="text"
                      value={readerName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setReaderName(val);
                        if (loginError) setLoginError("");
                        try {
                          window.localStorage.setItem("saar_reader_name_v1", val);
                        } catch {}
                      }}
                      placeholder="Enter your username"
                      style={{ ...s.input, minHeight: 48, fontSize: 15 }}
                      autoComplete="username"
                    />
                  </div>

                  <div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                      <label
                        htmlFor="welcome-reader-password"
                        style={{ fontSize: 12.5, fontWeight: 700, color: INK }}
                      >
                        Password
                      </label>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: MARIGOLD,
                          background: MARIGOLD_SOFT,
                          padding: "2px 7px",
                          borderRadius: 999,
                        }}
                      >
                        Optional
                      </span>
                    </div>
                    <input
                      id="welcome-reader-password"
                      type="password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Not required right now"
                      style={{ ...s.input, minHeight: 48, fontSize: 15 }}
                      autoComplete="current-password"
                    />
                    <p style={{ margin: "5px 0 0", fontSize: 11.5, color: MUTED, lineHeight: 1.4 }}>
                      Preview mode — just enter your username to explore Saar.
                    </p>
                  </div>

                  {loginError && (
                    <p style={{ margin: 0, fontSize: 12.5, color: "#9c2f24", fontWeight: 600 }}>
                      {loginError}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const clean = readerName.trim();
                      if (!clean) {
                        setLoginError("Please enter your username to continue.");
                        return;
                      }
                      setReaderName(clean);
                      try {
                        window.localStorage.setItem("saar_reader_name_v1", clean);
                      } catch {}
                      setLoginError("");
                      setScreen("q1");
                    }}
                    style={{ ...s.primaryBtn, width: "100%", minHeight: 50, marginTop: 4 }}
                  >
                    Sign in
                  </button>
                </div>
              ) : (
                <div style={{ display: "grid", gap: 13 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                      <label
                        htmlFor="welcome-reader-otp"
                        style={{ fontSize: 12.5, fontWeight: 700, color: INK }}
                      >
                        Mobile number or email
                      </label>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: MUTED,
                          background: "#f0e8da",
                          padding: "2px 7px",
                          borderRadius: 999,
                        }}
                      >
                        Coming soon
                      </span>
                    </div>
                    <input
                      id="welcome-reader-otp"
                      type="text"
                      disabled
                      placeholder="OTP login will be enabled at launch"
                      style={{
                        ...s.input,
                        minHeight: 48,
                        fontSize: 14.5,
                        background: "#f6f1e8",
                        color: MUTED,
                        cursor: "not-allowed",
                      }}
                    />
                    <p style={{ margin: "6px 0 0", fontSize: 12, color: MUTED, lineHeight: 1.45 }}>
                      For this preview, switch back to <strong>Sign in</strong> and enter just your username — no password or OTP needed yet.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLoginMode("password")}
                    style={{ ...s.primaryBtn, width: "100%", minHeight: 48 }}
                  >
                    Continue with username only
                  </button>
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  margin: "16px 0 12px",
                  color: MUTED,
                  fontSize: 11.5,
                }}
              >
                <span style={{ flex: 1, height: 1, background: BORDER }} />
                <span>or</span>
                <span style={{ flex: 1, height: 1, background: BORDER }} />
              </div>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setScreen("welcome")}
                  style={{
                    background: "none",
                    border: "none",
                    color: MUTED,
                    fontSize: 13,
                    fontWeight: 600,
                    padding: "4px 2px",
                    cursor: "pointer",
                  }}
                >
                  ← Back
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode((m) => (m === "password" ? "otp" : "password"));
                    setLoginError("");
                  }}
                  style={{
                    background: "none",
                    border: "none",
                    color: MARIGOLD,
                    fontSize: 13,
                    fontWeight: 700,
                    padding: "4px 2px",
                    cursor: "pointer",
                  }}
                >
                  {loginMode === "password" ? "Try OTP sign-in" : "Use username & password"}
                </button>
              </div>
            </div>

            <p style={{ margin: "14px 0 0", textAlign: "center", fontSize: 11.5, color: MUTED, lineHeight: 1.45 }}>
              Full password &amp; OTP verification will be turned on at launch.
            </p>
          </section>
        )}

        {/* ADDED TO LIBRARY — Ask whether to start a Reading Challenge or just keep in Library */}
        {screen === "book_added" && (() => {
          const addedBook = justAddedBook ?? shelf[0] ?? null;
          const startChallengeForAdded = async () => {
            if (!addedBook) {
              setScreen("home");
              return;
            }
            if (!user) {
              upsertLocalBook({ ...addedBook, status: "reading" });
            } else {
              await saveBookToShelf(addedBook.book_id, "reading");
            }
            setPrimaryChallengeId(addedBook.book_id);
            setScreen("home");
          };
          return (
            <section style={{ ...s.block, alignItems: "center", textAlign: "center", paddingTop: 22 }}>
              <div style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 18 }}>
                <div
                  style={{
                    borderRadius: 10,
                    borderWidth: 1,
                    borderStyle: "solid",
                    borderColor: "rgba(30, 27, 22, 0.1)",
                    boxShadow: "0 10px 26px rgba(46, 33, 18, 0.14)",
                    overflow: "hidden",
                    background: CARD,
                    lineHeight: 0,
                  }}
                >
                  {addedBook ? (
                    <BookCover book={addedBook} width={108} height={158} />
                  ) : (
                    <div style={{ width: 108, height: 158, background: MARIGOLD_SOFT }} />
                  )}
                </div>
                <span
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    right: -10,
                    bottom: -8,
                    width: 32,
                    height: 32,
                    borderRadius: "50%",
                    background: MARIGOLD,
                    color: "#fff",
                    borderWidth: 3,
                    borderStyle: "solid",
                    borderColor: PAPER,
                    display: "grid",
                    placeItems: "center",
                    fontSize: 15,
                    fontWeight: 700,
                    boxShadow: "0 4px 12px rgba(154, 91, 14, 0.3)",
                  }}
                >
                  ✓
                </span>
              </div>

              <h1 className="saar-heading" style={{ margin: 0, fontSize: 25, lineHeight: 1.2 }}>
                Added to your Library!
              </h1>
              <p style={{ margin: "6px 0 22px", fontSize: 14, color: MUTED, lineHeight: 1.5, maxWidth: 290 }}>
                Do you want to start a reading challenge with <strong style={{ color: INK }}>{addedBook?.title || "this book"}</strong>?
              </p>

              <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 12 }}>
                <button
                  type="button"
                  onClick={startChallengeForAdded}
                  style={{
                    width: "100%",
                    padding: "14px 14px",
                    borderRadius: 14,
                    borderWidth: 1.5,
                    borderStyle: "solid",
                    borderColor: "rgba(154, 91, 14, 0.38)",
                    background: MARIGOLD_SOFT,
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    textAlign: "left",
                    cursor: "pointer",
                    boxShadow: "0 2px 8px rgba(154, 91, 14, 0.08)",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 12,
                      background: MARIGOLD,
                      color: "#fffdf8",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" />
                      <circle cx="12" cy="12" r="5" />
                      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
                    </svg>
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: INK, lineHeight: 1.25 }}>
                      Yes, start a challenge
                    </p>
                    <p style={{ margin: "3px 0 0", fontSize: 12, color: MUTED, lineHeight: 1.35 }}>
                      Daily reading goals right on your Home screen.
                    </p>
                  </div>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={MARIGOLD} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>

                <button
                  type="button"
                  onClick={() => setScreen("library")}
                  style={{
                    width: "100%",
                    padding: "14px 14px",
                    borderRadius: 14,
                    borderWidth: 1,
                    borderStyle: "solid",
                    borderColor: BORDER,
                    background: CARD,
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    textAlign: "left",
                    cursor: "pointer",
                    boxShadow: "0 1px 4px rgba(46, 33, 18, 0.04)",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 12,
                      background: PAPER,
                      borderWidth: 1,
                      borderStyle: "solid",
                      borderColor: BORDER,
                      color: MUTED,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                    </svg>
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: INK, lineHeight: 1.25 }}>
                      No, just keep in Library
                    </p>
                    <p style={{ margin: "3px 0 0", fontSize: 12, color: MUTED, lineHeight: 1.35 }}>
                      Saved for later. Start or pause anytime.
                    </p>
                  </div>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={MUTED} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setScreen("results")}
                style={{
                  ...s.skipBtn,
                  marginTop: 20,
                  fontSize: 13,
                  color: MUTED,
                  textDecoration: "underline",
                  textUnderlineOffset: 3,
                }}
              >
                Add another book from picks
              </button>
            </section>
          );
        })()}

        {/* HOME — Reading Challenge & Reading Jar dashboard (matches middle & right mockups) */}
        {screen === "home" && (
          <section style={{ ...s.block, paddingBottom: 92 }}>
            {celebrationCard ? (() => {
              const pct = celebrationCard.totalPages > 0
                ? Math.max(1, Math.min(100, Math.round((celebrationCard.page / celebrationCard.totalPages) * 100)))
                : 0;
              const progressRatio = computeCookieProgress(celebrationCard.page, celebrationCard.totalPages);
              const rangeLabel =
                celebrationCard.startPage && celebrationCard.page && celebrationCard.startPage < celebrationCard.page
                  ? `pages ${celebrationCard.startPage}–${celebrationCard.page}`
                  : celebrationCard.page > 0
                    ? `page ${celebrationCard.page}`
                    : "today's reading";
              const chapterOrPageLabel =
                celebrationCard.startPage && celebrationCard.page && celebrationCard.startPage < celebrationCard.page
                  ? `Pages ${celebrationCard.startPage}–${celebrationCard.page}`
                  : celebrationCard.page > 0
                    ? `Page ${celebrationCard.page}`
                    : null;
              const safeActiveQuoteIdx = Math.min(activeQuoteIdx, Math.max(0, completionQuotes.length - 1));
              const nonEmptyQuotes = completionQuotes.filter((q) => q.text.trim().length > 0);
              const quoteOverLimit = nonEmptyQuotes.some(
                (q) => q.text.trim().split(/\s+/).filter(Boolean).length > 100
              );
              const hasDraft = Boolean(
                completionReflection.trim() || (nonEmptyQuotes.length > 0 && !quoteOverLimit)
              );
              const updateQuoteAt = (idx, patch) => {
                setCompletionQuotes((prev) =>
                  prev.map((q, i) => (i === idx ? { ...q, ...patch } : q))
                );
              };
              const addQuoteBox = () => {
                setCompletionQuotes((prev) => {
                  const lastPage = prev[prev.length - 1]?.page || (celebrationCard.page > 0 ? String(celebrationCard.page) : "");
                  const next = [...prev, { id: `q-${Date.now()}-${prev.length}`, text: "", page: lastPage }];
                  setActiveQuoteIdx(next.length - 1);
                  return next;
                });
              };
              const removeQuoteBox = (idx) => {
                setCompletionQuotes((prev) => {
                  if (prev.length <= 1) return [{ id: "q-0", text: "", page: "" }];
                  const next = prev.filter((_, i) => i !== idx);
                  setActiveQuoteIdx((cur) => Math.min(cur, next.length - 1));
                  return next;
                });
              };
              const bookTitleLabel = celebrationCard.bookTitle || currentBook?.title || "Your book";
              const bookAuthorLabel = celebrationCard.bookAuthor ?? currentBook?.author ?? null;
              const stopActiveRecording = () => {
                if (voiceTimerRef.current) {
                  clearInterval(voiceTimerRef.current);
                  voiceTimerRef.current = null;
                }
                if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
                  try { mediaRecorderRef.current.stop(); } catch {}
                }
                if (mediaStreamRef.current) {
                  mediaStreamRef.current.getTracks().forEach((t) => t.stop());
                  mediaStreamRef.current = null;
                }
              };
              const closeCelebration = () => {
                stopActiveRecording();
                setCompletionReflection("");
                setCompletionQuotes([{ id: "q-0", text: "", page: "" }]);
                setActiveQuoteIdx(0);
                setShowCompletionQuote(false);
                setCompletionSaving(false);
                setQuoteInputMode("type");
                setPhotoLoading(false);
                setPhotoError("");
                setPhotoLines([]);
                setPhotoSelectedIdx([]);
                setVoiceTarget(null);
                setVoiceLoading(false);
                setVoiceError("");
                setVoiceSecondsLeft(30);
                setCelebrationCard(null);
              };
              const handleQuotePhotoUpload = async (file) => {
                if (!file) return;
                setPhotoError("");
                setPhotoLines([]);
                setPhotoSelectedIdx([]);
                setPhotoLoading(true);
                try {
                  const uploadFile = await shrinkPhotoForUpload(file);
                  const fd = new FormData();
                  fd.append("file", uploadFile);
                  fd.append("language", "en-IN");
                  if (user?.id) fd.append("userId", String(user.id));
                  const res = await fetch("/api/quote-photo", { method: "POST", body: fd });
                  const data = await res.json().catch(() => ({}));
                  if (typeof data.remainingToday === "number") setPhotoRemaining(data.remainingToday);
                  if (!res.ok) {
                    setPhotoError(data.error || "Couldn't read that photo. You can type your quote instead.");
                    return;
                  }
                  if (data.distress) {
                    setDistress({
                      emergency: data.emergency || "112",
                      helpline: data.helpline || "14416",
                      message: data.supportMessage,
                    });
                    closeCelebration();
                    setScreen("results");
                    return;
                  }
                  const lines = Array.isArray(data.lines) ? data.lines : [];
                  if (lines.length === 0) {
                    setPhotoError("No readable text found on this photo. Try a clearer page or type instead.");
                    return;
                  }
                  setPhotoLines(lines);
                  const allIdx = lines.map((_, i) => i);
                  setPhotoSelectedIdx(allIdx);
                  updateQuoteAt(safeActiveQuoteIdx, { text: lines.join("\n") });
                } catch {
                  setPhotoError("Network issue while reading the photo. You can type your quote instead.");
                } finally {
                  setPhotoLoading(false);
                  if (quotePhotoInputRef.current) quotePhotoInputRef.current.value = "";
                }
              };
              const togglePhotoLine = (idx) => {
                setPhotoSelectedIdx((prev) => {
                  const next = prev.includes(idx)
                    ? prev.filter((i) => i !== idx)
                    : [...prev, idx].sort((a, b) => a - b);
                  const joined = next.map((i) => photoLines[i]).filter(Boolean).join("\n");
                  updateQuoteAt(safeActiveQuoteIdx, { text: joined });
                  return next;
                });
              };
              const startVoiceRecording = async (target) => {
                setVoiceError("");
                if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
                  setVoiceError("Your browser doesn't support voice recording here. You can type instead.");
                  return;
                }
                if (voiceTarget === target) {
                  stopActiveRecording();
                  return;
                }
                stopActiveRecording();
                let stream;
                try {
                  stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                } catch (err) {
                  const denied = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
                  setVoiceError(
                    denied
                      ? "Microphone access is blocked. Allow mic permission in your browser, or just type instead."
                      : "Couldn't open the microphone. You can type instead."
                  );
                  return;
                }
                mediaStreamRef.current = stream;
                voiceChunksRef.current = [];
                const recorder = new MediaRecorder(stream);
                mediaRecorderRef.current = recorder;
                setVoiceTarget(target);
                setVoiceSecondsLeft(30);

                recorder.ondataavailable = (e) => {
                  if (e.data && e.data.size > 0) voiceChunksRef.current.push(e.data);
                };
                recorder.onstop = async () => {
                  if (voiceTimerRef.current) {
                    clearInterval(voiceTimerRef.current);
                    voiceTimerRef.current = null;
                  }
                  if (mediaStreamRef.current) {
                    mediaStreamRef.current.getTracks().forEach((t) => t.stop());
                    mediaStreamRef.current = null;
                  }
                  const cleanMime = String(recorder.mimeType || "audio/webm").split(";")[0].trim().toLowerCase() || "audio/webm";
                  const ext = cleanMime.includes("mp4") ? "mp4" : cleanMime.includes("ogg") ? "ogg" : cleanMime.includes("wav") ? "wav" : "webm";
                  const blob = new Blob(voiceChunksRef.current, { type: cleanMime });
                  voiceChunksRef.current = [];
                  setVoiceTarget(null);
                  if (blob.size === 0) {
                    setVoiceError("Nothing was recorded. Try again or type instead.");
                    return;
                  }
                  setVoiceLoading(true);
                  try {
                    const fd = new FormData();
                    fd.append("file", blob, `voice.${ext}`);
                    fd.append("languageCode", "hi-IN");
                    fd.append("mode", "codemix");
                    if (user?.id) fd.append("userId", String(user.id));
                    const res = await fetch("/api/voice-transcribe", { method: "POST", body: fd });
                    const data = await res.json().catch(() => ({}));
                    if (typeof data.remainingToday === "number") setVoiceRemaining(data.remainingToday);
                    if (!res.ok) {
                      setVoiceError(data.error || "Couldn't transcribe that clip. You can type instead.");
                      return;
                    }
                    if (data.distress) {
                      setDistress({
                        emergency: data.emergency || "112",
                        helpline: data.helpline || "14416",
                        message: data.supportMessage,
                      });
                      closeCelebration();
                      setScreen("results");
                      return;
                    }
                    const heard = String(data.transcript || "").trim();
                    if (!heard) {
                      setVoiceError("Couldn't catch clear words. Try speaking closer to the mic or type instead.");
                      return;
                    }
                    if (target === "reflection") {
                      setCompletionReflection((prev) => (prev.trim() ? `${prev.trim()} ${heard}` : heard).slice(0, 280));
                    } else {
                      setShowCompletionQuote(true);
                      setCompletionQuotes((prev) =>
                        prev.map((q, i) =>
                          i === safeActiveQuoteIdx
                            ? { ...q, text: (q.text.trim() ? `${q.text.trim()} ${heard}` : heard) }
                            : q
                        )
                      );
                    }
                  } catch {
                    setVoiceError("Network issue while transcribing voice. You can type instead.");
                  } finally {
                    setVoiceLoading(false);
                  }
                };

                recorder.start();
                let remaining = 30;
                voiceTimerRef.current = setInterval(() => {
                  remaining -= 1;
                  setVoiceSecondsLeft(Math.max(0, remaining));
                  if (remaining <= 0) stopActiveRecording();
                }, 1000);
              };
              const saveCompletionNotes = async () => {
                if (!hasDraft || completionSaving) return;
                const combinedRaw = [
                  completionReflection,
                  ...nonEmptyQuotes.map((q) => q.text),
                ]
                  .filter(Boolean)
                  .join("\n");
                const checkPii = filterPii(combinedRaw);
                const d = detectDistress(checkPii.sanitized);
                if (d.distress) {
                  setDistress({
                    emergency: d.emergency || "112",
                    helpline: d.helpline || "14416",
                    message: d.message.en,
                  });
                  closeCelebration();
                  setScreen("results");
                  return;
                }
                setCompletionSaving(true);
                const nowIso = new Date().toISOString();
                const newNotes = [];
                if (completionReflection.trim()) {
                  const cleanRefl = filterPii(completionReflection.trim()).sanitized.trim();
                  if (cleanRefl) {
                    newNotes.push({
                      id: `reflection-${Date.now()}-r`,
                      entry_type: "reflection",
                      book_title: bookTitleLabel,
                      book_author: isDisplayableAuthor(bookAuthorLabel) ? bookAuthorLabel : null,
                      chapter_or_page: chapterOrPageLabel,
                      user_text: cleanRefl,
                      created_at: nowIso,
                    });
                  }
                }
                nonEmptyQuotes.forEach((q, idx) => {
                  const cleanQuote = filterPii(q.text.trim()).sanitized.trim();
                  const rawPageNum = String(q.page || "").trim();
                  const quotePageLabel = rawPageNum
                    ? /^page\b/i.test(rawPageNum)
                      ? rawPageNum
                      : `Page ${rawPageNum}`
                    : chapterOrPageLabel;
                  if (cleanQuote) {
                    newNotes.push({
                      id: `quote-${Date.now()}-${idx}-q`,
                      entry_type: "quote",
                      book_title: bookTitleLabel,
                      book_author: isDisplayableAuthor(bookAuthorLabel) ? bookAuthorLabel : null,
                      chapter_or_page: quotePageLabel,
                      user_text: cleanQuote,
                      created_at: nowIso,
                    });
                  }
                });
                if (newNotes.length > 0) {
                  setSavedNotes((prev) => [...newNotes, ...prev]);
                  try {
                    const existing = JSON.parse(window.localStorage.getItem("saar_local_quotes_v1") || "[]");
                    window.localStorage.setItem("saar_local_quotes_v1", JSON.stringify([...newNotes, ...existing]));
                  } catch {}
                  if (user && (celebrationCard.bookId || currentBook?.book_id)) {
                    const targetBookId = celebrationCard.bookId || currentBook.book_id;
                    for (const noteItem of newNotes) {
                      await fetch("/api/reflections", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          bookId: targetBookId,
                          chapterOrPage: noteItem.chapter_or_page,
                          userText: noteItem.user_text,
                          saveOnly: true,
                        }),
                      }).catch(() => {});
                    }
                  }
                }
                closeCelebration();
              };

              return (
                <div className="saar-celebrate" style={{ width: "100%", display: "flex", flexDirection: "column", gap: 14 }}>
                  {/* Header with check badge */}
                  <div style={{ textAlign: "center", paddingTop: 4 }}>
                    <div
                      aria-hidden="true"
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: "50%",
                        background: MARIGOLD,
                        color: "#fffdf8",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 22,
                        fontWeight: 700,
                        marginBottom: 10,
                        boxShadow: "0 4px 12px rgba(154, 91, 14, 0.22)",
                      }}
                    >
                      ✓
                    </div>
                    <h1 className="saar-heading" style={{ margin: 0, fontSize: 24 }}>
                      {celebrationCard.finished ? "You finished a book!" : "Nice progress!"}
                    </h1>
                    <p style={{ margin: "4px 0 0", fontSize: 14, color: MUTED }}>
                      {celebrationCard.finished
                        ? `${bookTitleLabel} is complete.`
                        : `You've read ${rangeLabel}.`}
                    </p>
                  </div>

                  {/* Compact Cookie & Tomorrow strip */}
                  <div
                    style={{
                      ...s.otherCard,
                      padding: "12px 14px",
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    <RoundCookieSvg
                      progress={celebrationCard.finished ? 1 : progressRatio}
                      chipCount={celebrationCard.chips}
                      celebrating={Boolean(celebrationCard.finished)}
                      size={50}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: INK }}>
                        {celebrationCard.finished
                          ? "Earned 1 full cookie in your jar"
                          : celebrationCard.totalPages > 0
                            ? `${pct}% of your cookie · ${celebrationCard.daysThisWeek} ${celebrationCard.daysThisWeek === 1 ? "day" : "days"} this week`
                            : `${celebrationCard.daysThisWeek} ${celebrationCard.daysThisWeek === 1 ? "day" : "days"} this week`}
                      </p>
                      {!celebrationCard.finished && celebrationCard.nextRange ? (
                        <p style={{ margin: "2px 0 0", fontSize: 12, fontWeight: 600, color: MARIGOLD }}>
                          Next up: Pages {celebrationCard.nextRange.startPage}–{celebrationCard.nextRange.endPage}
                        </p>
                      ) : celebrationCard.finished ? (
                        <p style={{ margin: "2px 0 0", fontSize: 12, color: MUTED }}>
                          {countCookiesInJar(shelf)} / 5 books in your Reading Jar
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Immediate post-completion reading feedback */}
                  {!celebrationCard.finished && (() => {
                    const celBookId = celebrationCard.bookId || currentBook?.book_id;
                    const celDayIst = currentBook?.todayGoal?.goal_day_ist || getIstDateString();
                    const celKey = `${user?.id || "anon"}::${celBookId}::${celDayIst}`;
                    const celSaved =
                      (currentBook?.book_id === celBookId && currentBook?.todayGoal?.session_feedback) ||
                      (!user ? dailySessionFeedback[celKey] : dailySessionFeedback[celKey]) ||
                      null;
                    const celLabels = {
                      comfortable: "Comfortable",
                      little_difficult: "A little difficult",
                      overwhelming: "Overwhelming",
                      concept_difficulty: "I struggled to understand some concepts",
                    };
                    const saveCelFeedback = async (feedbackId) => {
                      setDailySessionFeedback((prev) => {
                        const next = { ...prev, [celKey]: feedbackId };
                        try {
                          window.localStorage.setItem("saar_daily_feeling_v1", JSON.stringify(next));
                        } catch {
                          // Ignore storage errors
                        }
                        return next;
                      });
                      if (user && celBookId) {
                        try {
                          const res = await fetch("/api/goals", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              action: "feedback",
                              bookId: celBookId,
                              goalDayIst: celDayIst,
                              sessionFeedback: feedbackId,
                            }),
                          });
                          if (res.ok) {
                            await refreshShelf();
                          }
                        } catch {
                          // Keep local fallback
                        }
                      }
                    };
                    return (
                      <div style={{ ...s.heroCard, padding: 16 }}>
                        {!celSaved ? (
                          <>
                            <p style={{ margin: "0 0 8px", fontSize: 14.5, fontWeight: 700, color: INK }}>
                              How did today&apos;s reading feel?{" "}
                              <span style={{ fontWeight: 400, color: MUTED, fontSize: 12 }}>(optional)</span>
                            </p>
                            <div style={{ display: "grid", gap: 6 }}>
                              {[
                                { id: "comfortable", label: "Comfortable" },
                                { id: "little_difficult", label: "A little difficult" },
                                { id: "overwhelming", label: "Overwhelming" },
                                { id: "concept_difficulty", label: "I struggled to understand some concepts" },
                              ].map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => saveCelFeedback(opt.id)}
                                  style={{
                                    ...s.optionBtn,
                                    minHeight: 40,
                                    padding: "8px 12px",
                                    fontSize: 13.5,
                                    textAlign: "left",
                                  }}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              onClick={() => saveCelFeedback("skipped")}
                              style={{
                                ...s.skipBtn,
                                width: "100%",
                                marginTop: 8,
                                fontSize: 12.5,
                                color: MUTED,
                                textAlign: "center",
                              }}
                            >
                              Skip for now
                            </button>
                          </>
                        ) : (
                          <p style={{ margin: 0, fontSize: 13.5, color: SAGE, fontWeight: 600, textAlign: "center" }}>
                            {celSaved === "skipped"
                              ? "All set for today. See you tomorrow."
                              : `Noted ("${celLabels[celSaved] || celSaved}"). See you tomorrow.`}
                          </p>
                        )}
                      </div>
                    );
                  })()}

                  {/* Reflection card */}
                  <div style={{ ...s.heroCard, padding: 16 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <label
                        htmlFor="saar-completion-reflection"
                        style={{ display: "block", fontSize: 16, fontWeight: 700, color: INK }}
                      >
                        What stayed with you?
                      </label>
                      <button
                        type="button"
                        onClick={() => startVoiceRecording("reflection")}
                        disabled={voiceLoading && voiceTarget !== "reflection"}
                        aria-label={voiceTarget === "reflection" ? "Stop recording voice reflection" : "Record voice reflection"}
                        title={voiceTarget === "reflection" ? "Stop recording" : "Speak your reflection (max 30s)"}
                        style={{
                          minWidth: voiceTarget === "reflection" ? 86 : 38,
                          height: 38,
                          padding: voiceTarget === "reflection" ? "0 12px" : 0,
                          borderRadius: 999,
                          borderWidth: 1.5,
                          borderStyle: "solid",
                          borderColor: voiceTarget === "reflection" ? "#b33a3a" : "rgba(154, 91, 14, 0.3)",
                          background: voiceTarget === "reflection" ? "#fff1ef" : MARIGOLD_SOFT,
                          color: voiceTarget === "reflection" ? "#9e2f2f" : MARIGOLD,
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                          whiteSpace: "nowrap",
                          boxShadow: voiceTarget === "reflection"
                            ? "0 0 0 3px rgba(179, 58, 58, 0.14)"
                            : "0 1px 2px rgba(46, 33, 18, 0.06)",
                          transition: "all 150ms ease",
                        }}
                      >
                        {voiceTarget === "reflection" ? (
                          <>
                            <span
                              aria-hidden="true"
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: 2,
                                background: "#b33a3a",
                                display: "inline-block",
                              }}
                            />
                            <span>0:{String(voiceSecondsLeft).padStart(2, "0")}</span>
                          </>
                        ) : (
                          <svg
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <rect x="9" y="2" width="6" height="12" rx="3" />
                            <path d="M5 10a7 7 0 0 0 14 0" />
                            <line x1="12" y1="17" x2="12" y2="21" />
                            <line x1="8" y1="21" x2="16" y2="21" />
                          </svg>
                        )}
                      </button>
                    </div>
                    <p style={{ margin: "3px 0 10px", fontSize: 13, color: MUTED, lineHeight: 1.4 }}>
                      A thought, idea, or feeling from what you just read.
                    </p>
                    <textarea
                      id="saar-completion-reflection"
                      value={completionReflection}
                      onChange={(e) => setCompletionReflection(e.target.value.slice(0, 280))}
                      placeholder={"Not sure what to write?\n• What surprised or moved you?\n• Any character or moment you liked?"}
                      rows={4}
                      maxLength={280}
                      style={{
                        ...s.input,
                        width: "100%",
                        minHeight: 106,
                        padding: "10px 12px",
                        fontSize: 13.5,
                        lineHeight: 1.5,
                        resize: "vertical",
                        fontFamily: "inherit",
                      }}
                    />
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 6 }}>
                      <p style={{ margin: 0, fontSize: 11, color: MUTED }}>
                        {voiceLoading ? "Transcribing voice note..." : voiceRemaining !== null ? `${voiceRemaining} voice notes left today` : "Max 30s voice · edit before saving"}
                      </p>
                      <p style={{ margin: 0, fontSize: 11, color: MUTED }}>
                        {completionReflection.length} / 280
                      </p>
                    </div>
                    {voiceError && (
                      <p style={{ margin: "8px 0 0", fontSize: 12, color: "#9e2f2f", lineHeight: 1.4 }}>
                        {voiceError}
                      </p>
                    )}
                  </div>

                  {/* Divider */}
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ flex: 1, height: 1, background: BORDER }} />
                    <span style={{ fontSize: 12, color: MUTED, fontWeight: 500 }}>or</span>
                    <div style={{ flex: 1, height: 1, background: BORDER }} />
                  </div>

                  {/* Add a quote card */}
                  <div
                    style={{
                      ...s.otherCard,
                      padding: 16,
                      background: showCompletionQuote ? CARD : MARIGOLD_SOFT,
                      border: `1px solid ${showCompletionQuote ? BORDER : "rgba(154, 91, 14, 0.22)"}`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setShowCompletionQuote((prev) => !prev)}
                      aria-expanded={showCompletionQuote}
                      style={{
                        width: "100%",
                        borderWidth: 0,
                        background: "transparent",
                        padding: 0,
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 999,
                          background: showCompletionQuote ? MARIGOLD_SOFT : CARD,
                          borderWidth: 1,
                          borderStyle: "solid",
                          borderColor: "rgba(154, 91, 14, 0.25)",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: MARIGOLD,
                          flexShrink: 0,
                        }}
                      >
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M7.17 17c.51 0 .98-.29 1.2-.74l1.42-2.84c.14-.28.21-.58.21-.89V8c0-.55-.45-1-1-1H5c-.55 0-1 .45-1 1v4c0 .55.45 1 1 1h2l-1.03 2.06c-.45.89.2 1.94 1.2 1.94zm10 0c.51 0 .98-.29 1.2-.74l1.42-2.84c.14-.28.21-.58.21-.89V8c0-.55-.45-1-1-1h-4c-.55 0-1 .45-1 1v4c0 .55.45 1 1 1h2l-1.03 2.06c-.45.89.2 1.94 1.2 1.94z" />
                        </svg>
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: INK }}>
                          {nonEmptyQuotes.length > 1 ? `Add quotes (${nonEmptyQuotes.length})` : "Add a quote"}
                        </p>
                        <p style={{ margin: "2px 0 0", fontSize: 12, color: MUTED }}>
                          Save one or more lines from this page.
                        </p>
                      </div>
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke={MARIGOLD}
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        style={{
                          transform: showCompletionQuote ? "rotate(180deg)" : "rotate(0deg)",
                          transition: "transform 160ms ease",
                          flexShrink: 0,
                        }}
                      >
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>

                    {showCompletionQuote && (
                      <div style={{ marginTop: 14 }}>
                        {/* Unified segmented control: Type | Take a photo | Say it */}
                        <div
                          role="tablist"
                          aria-label="Quote input mode"
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                            gap: 4,
                            padding: 4,
                            borderRadius: 11,
                            background: PAPER,
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: BORDER,
                            marginBottom: 12,
                          }}
                        >
                          {[
                            {
                              id: "type",
                              label: "Type",
                              icon: (
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="M12 20h9" />
                                  <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                                </svg>
                              ),
                            },
                            {
                              id: "photo",
                              label: "Photo",
                              icon: (
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
                                  <circle cx="12" cy="13" r="3" />
                                </svg>
                              ),
                            },
                            {
                              id: "voice",
                              label: "Say it",
                              icon: (
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <rect x="9" y="2" width="6" height="12" rx="3" />
                                  <path d="M5 10a7 7 0 0 0 14 0" />
                                  <line x1="12" y1="17" x2="12" y2="21" />
                                </svg>
                              ),
                            },
                          ].map((m) => {
                            const active = quoteInputMode === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() => {
                                  setQuoteInputMode(m.id);
                                  setPhotoError("");
                                  setVoiceError("");
                                }}
                                style={{
                                  minHeight: 36,
                                  padding: "6px 6px",
                                  borderRadius: 8,
                                  borderWidth: 0,
                                  background: active ? CARD : "transparent",
                                  color: active ? MARIGOLD : MUTED,
                                  fontSize: 12,
                                  fontWeight: active ? 700 : 500,
                                  cursor: "pointer",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  gap: 5,
                                  boxShadow: active ? "0 1px 3px rgba(46, 33, 18, 0.08)" : "none",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {m.icon}
                                <span>{m.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        {quoteInputMode === "photo" && (
                          <div style={{ marginBottom: 10 }}>
                            <input
                              ref={quotePhotoInputRef}
                              type="file"
                              accept="image/*"
                              capture="environment"
                              style={{ display: "none" }}
                              onChange={(e) => {
                                const picked = e.target.files?.[0];
                                e.target.value = "";
                                if (picked) openPhotoCrop(picked, handleQuotePhotoUpload, "Crop quote area");
                              }}
                            />
                            <button
                              type="button"
                              disabled={photoLoading}
                              onClick={() => quotePhotoInputRef.current?.click()}
                              style={{
                                width: "100%",
                                minHeight: 42,
                                borderRadius: 10,
                                borderWidth: 1.5,
                                borderStyle: "dashed",
                                borderColor: "rgba(154, 91, 14, 0.4)",
                                background: PAPER,
                                color: MARIGOLD,
                                fontSize: 13,
                                fontWeight: 600,
                                cursor: photoLoading ? "wait" : "pointer",
                              }}
                            >
                              {photoLoading ? "Reading page..." : "Choose or take 1 page photo"}
                            </button>
                            <p style={{ margin: "4px 0 0", fontSize: 11, color: MUTED }}>
                              Photo is not stored · private to you
                              {photoRemaining !== null ? ` · ${photoRemaining} scans left today` : " · max 5/day"}
                            </p>
                            {photoError && (
                              <p style={{ margin: "6px 0 0", fontSize: 12, color: "#9e2f2f", lineHeight: 1.4 }}>
                                {photoError}
                              </p>
                            )}
                            {photoLines.length > 0 && (
                              <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                                <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: INK }}>
                                  Pick the lines you want to save:
                                </p>
                                {photoLines.map((line, idx) => {
                                  const checked = photoSelectedIdx.includes(idx);
                                  return (
                                    <label
                                      key={`${idx}-${line.slice(0, 16)}`}
                                      style={{
                                        display: "flex",
                                        alignItems: "flex-start",
                                        gap: 8,
                                        padding: "7px 9px",
                                        borderRadius: 9,
                                        background: checked ? MARIGOLD_SOFT : PAPER,
                                        borderWidth: 1,
                                        borderStyle: "solid",
                                        borderColor: checked ? "rgba(154, 91, 14, 0.35)" : BORDER,
                                        fontSize: 12,
                                        color: INK,
                                        lineHeight: 1.4,
                                        cursor: "pointer",
                                      }}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => togglePhotoLine(idx)}
                                        style={{ marginTop: 2 }}
                                      />
                                      <span>{line}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {quoteInputMode === "voice" && (
                          <div style={{ marginBottom: 10 }}>
                            <button
                              type="button"
                              disabled={voiceLoading && voiceTarget !== "quote"}
                              onClick={() => startVoiceRecording("quote")}
                              style={{
                                width: "100%",
                                minHeight: 44,
                                borderRadius: 10,
                                borderWidth: 1.5,
                                borderStyle: "solid",
                                borderColor: voiceTarget === "quote" ? "#b33a3a" : "rgba(154, 91, 14, 0.35)",
                                background: voiceTarget === "quote" ? "#fff1ef" : PAPER,
                                color: voiceTarget === "quote" ? "#9e2f2f" : MARIGOLD,
                                fontSize: 13,
                                fontWeight: 600,
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: 8,
                              }}
                            >
                              {voiceTarget === "quote" ? (
                                <>
                                  <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 2, background: "#b33a3a", display: "inline-block" }} />
                                  <span>Stop recording (0:{String(voiceSecondsLeft).padStart(2, "0")})</span>
                                </>
                              ) : (
                                <>
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <rect x="9" y="2" width="6" height="12" rx="3" />
                                    <path d="M5 10a7 7 0 0 0 14 0" />
                                    <line x1="12" y1="17" x2="12" y2="21" />
                                    <line x1="8" y1="21" x2="16" y2="21" />
                                  </svg>
                                  <span>{voiceLoading ? "Transcribing..." : "Record up to 30 seconds"}</span>
                                </>
                              )}
                            </button>
                            <p style={{ margin: "4px 0 0", fontSize: 11, color: MUTED }}>
                              Audio is not stored · private to you
                              {voiceRemaining !== null ? ` · ${voiceRemaining} voice notes left today` : " · max 10/day"}
                            </p>
                            {voiceError && (
                              <p style={{ margin: "6px 0 0", fontSize: 12, color: "#9e2f2f", lineHeight: 1.4 }}>
                                {voiceError}
                              </p>
                            )}
                          </div>
                        )}

                        {/* One or many quote boxes on the same page */}
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                          {completionQuotes.map((qItem, idx) => {
                            const wc = qItem.text.trim()
                              ? qItem.text.trim().split(/\s+/).filter(Boolean).length
                              : 0;
                            const over = wc > 100;
                            const isFocused = idx === safeActiveQuoteIdx;
                            return (
                              <div
                                key={qItem.id}
                                onClick={() => setActiveQuoteIdx(idx)}
                                style={{
                                  padding: 10,
                                  borderRadius: 12,
                                  background: isFocused ? CARD : PAPER,
                                  borderWidth: 1,
                                  borderStyle: "solid",
                                  borderColor: over
                                    ? "#d69c9c"
                                    : isFocused && completionQuotes.length > 1
                                      ? "rgba(154, 91, 14, 0.35)"
                                      : BORDER,
                                }}
                              >
                                {completionQuotes.length > 1 && (
                                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                                    <span style={{ fontSize: 11, fontWeight: 700, color: MARIGOLD, letterSpacing: "0.02em" }}>
                                      Quote {idx + 1}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        removeQuoteBox(idx);
                                      }}
                                      aria-label={`Remove quote ${idx + 1}`}
                                      style={{
                                        borderWidth: 0,
                                        background: "transparent",
                                        color: MUTED,
                                        fontSize: 15,
                                        lineHeight: 1,
                                        cursor: "pointer",
                                        padding: "0 4px",
                                      }}
                                    >
                                      ×
                                    </button>
                                  </div>
                                )}
                                <textarea
                                  aria-label={`Quote ${idx + 1} from this reading`}
                                  value={qItem.text}
                                  onFocus={() => setActiveQuoteIdx(idx)}
                                  onChange={(e) => updateQuoteAt(idx, { text: e.target.value })}
                                  placeholder="Exact words from this page..."
                                  rows={2}
                                  style={{
                                    ...s.input,
                                    width: "100%",
                                    minHeight: 72,
                                    padding: "10px 12px",
                                    fontSize: 14,
                                    lineHeight: 1.45,
                                    resize: "vertical",
                                    fontFamily: "var(--font-lora), Georgia, serif",
                                    fontStyle: qItem.text ? "italic" : "normal",
                                  }}
                                />
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 8 }}>
                                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                    <label htmlFor={`saar-quote-page-${qItem.id}`} style={{ fontSize: 12, color: MUTED, whiteSpace: "nowrap" }}>
                                      Page
                                    </label>
                                    <input
                                      id={`saar-quote-page-${qItem.id}`}
                                      type="text"
                                      inputMode="numeric"
                                      value={qItem.page}
                                      onChange={(e) => updateQuoteAt(idx, { page: e.target.value.slice(0, 12) })}
                                      placeholder={celebrationCard.page > 0 ? String(celebrationCard.page) : "e.g. 12"}
                                      style={{
                                        ...s.input,
                                        width: 74,
                                        minHeight: 32,
                                        padding: "4px 8px",
                                        fontSize: 13,
                                      }}
                                    />
                                  </div>
                                  <p style={{ margin: 0, fontSize: 11, color: over ? "#9e2f2f" : MUTED, fontWeight: over ? 700 : 400 }}>
                                    {wc} / 100 words
                                  </p>
                                </div>
                                {over && (
                                  <p style={{ margin: "6px 0 0", fontSize: 12, color: "#9e2f2f" }}>
                                    Quotes can be up to 100 words. Trim {wc - 100} {wc - 100 === 1 ? "word" : "words"} before saving.
                                  </p>
                                )}
                              </div>
                            );
                          })}

                          {/* Add another quote box (+) */}
                          <button
                            type="button"
                            onClick={addQuoteBox}
                            style={{
                              width: "100%",
                              minHeight: 40,
                              borderRadius: 10,
                              borderWidth: 1.5,
                              borderStyle: "dashed",
                              borderColor: "rgba(154, 91, 14, 0.35)",
                              background: PAPER,
                              color: MARIGOLD,
                              fontSize: 13,
                              fontWeight: 600,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 6,
                            }}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <line x1="12" y1="5" x2="12" y2="19" />
                              <line x1="5" y1="12" x2="19" y2="12" />
                            </svg>
                            <span>Add another quote</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <button
                    type="button"
                    disabled={!hasDraft || completionSaving}
                    onClick={saveCompletionNotes}
                    style={{
                      ...s.primaryBtn,
                      width: "100%",
                      minHeight: 50,
                      fontSize: 16,
                      background: hasDraft ? MARIGOLD : "#cbbba5",
                      color: "#fffdf8",
                      cursor: hasDraft && !completionSaving ? "pointer" : "not-allowed",
                      opacity: 1,
                    }}
                  >
                    {completionSaving ? "Saving..." : "Save and continue"}
                  </button>
                  <button
                    type="button"
                    onClick={closeCelebration}
                    style={{
                      borderWidth: 0,
                      background: "transparent",
                      color: MUTED,
                      fontSize: 14,
                      fontWeight: 500,
                      textDecoration: "underline",
                      textUnderlineOffset: 3,
                      padding: "4px 8px",
                      cursor: "pointer",
                      alignSelf: "center",
                    }}
                  >
                    Maybe later
                  </button>
                </div>
              );
            })() : currentBook ? (
              (() => {
                const bookTotalPages = totalPagesOverrides[currentBook.book_id] ?? currentBook.page_count ?? 0;
                const currentPage = Number(currentBook.current_page) || 0;
                const chipCount = totalDaysRead || daysReadThisWeek || 0;
                const jarCount = countCookiesInJar(shelf);
                const todayIst = getIstDateString();
                const isTodayGoalRow =
                  currentBook.todayGoal &&
                  (!currentBook.todayGoal.goal_day_ist || currentBook.todayGoal.goal_day_ist === todayIst);
                const activeGoal = isTodayGoalRow
                  ? currentBook.todayGoal
                  : {
                      goal_day_ist: todayIst,
                      goal_unit: currentBook.goalSuggestion?.unit ?? "pages",
                      goal_target: currentBook.goalSuggestion?.target ?? (Number(dailyGoalPages) || 2),
                      completed: false,
                      skipped: false,
                    };
                const targetPages =
                  activeGoal.goal_unit === "minutes"
                    ? estimatePagesFromMinutes(activeGoal.goal_target)
                    : Math.max(1, Math.round(Number(activeGoal.goal_target) || 3));
                const range = computeChallengeRange(currentPage, targetPages, bookTotalPages);
                const isBookComplete = bookTotalPages > 0 && currentPage >= bookTotalPages;
                const todayDayIst = activeGoal.goal_day_ist || getIstDateString();
                const todayKey = `${user?.id || "anon"}::${currentBook.book_id}::${todayDayIst}`;
                const savedTodayFeeling =
                  activeGoal.session_feedback || dailySessionFeedback[todayKey] || null;
                const feedbackLabels = {
                  comfortable: "Comfortable",
                  little_difficult: "A little difficult",
                  overwhelming: "Overwhelming",
                  concept_difficulty: "I struggled to understand some concepts",
                };
                const saveTodayFeeling = async (feedbackId, targetDayIst = todayDayIst) => {
                  const targetKey = `${user?.id || "anon"}::${currentBook.book_id}::${targetDayIst}`;
                  setDailySessionFeedback((prev) => {
                    const next = { ...prev, [targetKey]: feedbackId };
                    try {
                      window.localStorage.setItem("saar_daily_feeling_v1", JSON.stringify(next));
                    } catch {
                      // Ignore storage errors
                    }
                    return next;
                  });
                  if (user && currentBook.book_id) {
                    try {
                      const res = await fetch("/api/goals", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          action: "feedback",
                          bookId: currentBook.book_id,
                          goalDayIst: targetDayIst,
                          sessionFeedback: feedbackId,
                        }),
                      });
                      if (res.ok) {
                        await refreshShelf();
                      }
                    } catch {
                      // Keep local fallback
                    }
                  }
                };

                const challengeLabel = activeGoal.completed
                  ? "Done for today ✓"
                  : "Your reading challenge";
                const challengeHeadline = isBookComplete
                  ? "Book complete!"
                  : activeGoal.completed
                    ? "Today's goal complete"
                    : range.startPage === range.endPage
                      ? `Read page ${range.startPage}`
                      : `Read pages ${range.startPage}–${range.endPage}`;
                const challengeSub = activeGoal.completed && !isBookComplete
                  ? "See you tomorrow for the next part."
                  : `${range.count} ${range.count === 1 ? "page" : "pages"}`;

                return (
                  <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 14 }}>
                    <div>
                      <h1 className="saar-heading" style={{ margin: 0, fontSize: 25 }}>
                        {getTimeGreeting(readerName)}
                      </h1>
                      <p style={{ margin: "3px 0 0", fontSize: 14, color: MUTED }}>
                        {activeGoal.completed && !isBookComplete
                          ? "Nice work today."
                          : isBookComplete
                            ? "You finished a book!"
                            : "Ready for today's reading?"}
                      </p>
                    </div>

                    {/* Your reading challenge card */}
                    <div
                      style={{
                        ...s.heroCard,
                        padding: 16,
                        ...(activeGoal.completed || isBookComplete
                          ? {
                              borderTopWidth: 1,
                              borderTopStyle: "solid",
                              borderTopColor: "rgba(74, 107, 83, 0.25)",
                              boxShadow: "inset 0 3px 0 #4a6b53, 0 8px 24px rgba(46, 33, 18, 0.06)",
                              background: "linear-gradient(180deg, rgba(74, 107, 83, 0.06) 0%, #fffdf8 42%)",
                              overflow: "hidden",
                            }
                          : {}),
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        {(activeGoal.completed || isBookComplete) && (
                          <span
                            aria-hidden="true"
                            style={{
                              width: 18,
                              height: 18,
                              borderRadius: 999,
                              background: SAGE,
                              color: "#fff",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: 11,
                              fontWeight: 700,
                              flexShrink: 0,
                            }}
                          >
                            ✓
                          </span>
                        )}
                        <p
                          style={{
                            margin: 0,
                            fontSize: 13,
                            fontWeight: 700,
                            color: activeGoal.completed || isBookComplete ? SAGE : MARIGOLD,
                          }}
                        >
                          {activeGoal.completed && !isBookComplete ? "Done for today" : challengeLabel}
                        </p>
                      </div>
                      <p style={{ margin: "6px 0 0", fontSize: 22, fontWeight: 700, color: INK, lineHeight: 1.25 }}>
                        {challengeHeadline}
                      </p>
                      <p style={{ margin: "2px 0 12px", fontSize: 13, color: MUTED }}>
                        {challengeSub}
                      </p>
                      {!activeGoal.completed &&
                        !isBookComplete &&
                        currentBook.previousFeedback?.feedback &&
                        ["little_difficult", "overwhelming", "concept_difficulty"].includes(
                          currentBook.previousFeedback.feedback
                        ) &&
                        currentBook.goalSuggestion?.suggestionText && (
                          <p
                            style={{
                              margin: "-6px 0 12px",
                              fontSize: 12.5,
                              color: SAGE,
                              fontWeight: 500,
                              lineHeight: 1.4,
                            }}
                          >
                            {currentBook.goalSuggestion.suggestionText}
                          </p>
                        )}

                      {troubleMessage && (
                        <div
                          style={{
                            marginBottom: 12,
                            padding: "8px 12px",
                            borderRadius: 10,
                            background: MARIGOLD_SOFT,
                            border: "1px solid rgba(154, 91, 14, 0.25)",
                            color: INK,
                            fontSize: 13,
                            lineHeight: 1.4,
                          }}
                        >
                          {troubleMessage}
                        </div>
                      )}

                      <div
                        style={{
                          display: "flex",
                          gap: 12,
                          alignItems: "center",
                          padding: 10,
                          borderRadius: 12,
                          background: PAPER,
                          border: "1px solid " + BORDER,
                        }}
                      >
                        <BookCover book={currentBook} width={44} height={64} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: INK }}>
                            {currentBook.title}
                          </p>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 2 }}>
                            <p style={{ margin: 0, fontSize: 12, color: MUTED, fontVariantNumeric: "tabular-nums" }}>
                              {bookTotalPages > 0
                                ? `Page ${Math.max(1, currentPage || 1)} of ${bookTotalPages}`
                                : `Page ${Math.max(1, currentPage || 1)}`}
                            </p>
                            {bookTotalPages > 0 && (
                              <span style={{ fontSize: 11.5, fontWeight: 700, color: activeGoal.completed ? SAGE : MARIGOLD, fontVariantNumeric: "tabular-nums" }}>
                                {Math.min(100, Math.round((Math.max(1, currentPage || 1) / bookTotalPages) * 100))}%
                              </span>
                            )}
                          </div>
                          {bookTotalPages > 0 && (
                            <div
                              style={{
                                marginTop: 6,
                                height: 4,
                                borderRadius: 999,
                                background: "rgba(46, 33, 18, 0.08)",
                                overflow: "hidden",
                              }}
                            >
                              <div
                                style={{
                                  width: `${Math.min(100, Math.max(2, Math.round((Math.max(1, currentPage || 1) / bookTotalPages) * 100)))}%`,
                                  height: "100%",
                                  borderRadius: 999,
                                  background: activeGoal.completed || isBookComplete ? SAGE : MARIGOLD,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      {activeGoal.completed && !isBookComplete ? (
                        <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid " + BORDER }}>
                          {/* Calm 7-day reading rhythm strip */}
                          <div
                            aria-label="Reading rhythm this week"
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 4,
                              marginBottom: 12,
                              padding: "8px 10px",
                              borderRadius: 10,
                              background: "rgba(74, 107, 83, 0.06)",
                            }}
                          >
                            {["M", "T", "W", "T", "F", "S", "S"].map((lbl, idx) => {
                              const todayIdx = (new Date().getDay() + 6) % 7; // Mon=0..Sun=6
                              const isToday = idx === todayIdx;
                              const filled = isToday;
                              return (
                                <div key={`${lbl}-${idx}`} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, flex: 1 }}>
                                  <span style={{ fontSize: 10, fontWeight: isToday ? 700 : 500, color: isToday ? SAGE : MUTED }}>
                                    {lbl}
                                  </span>
                                  <span
                                    style={{
                                      width: 10,
                                      height: 10,
                                      borderRadius: 999,
                                      background: filled ? SAGE : "rgba(46, 33, 18, 0.12)",
                                    }}
                                  />
                                </div>
                              );
                            })}
                          </div>

                          {!savedTodayFeeling ? (
                            <>
                              <p style={{ margin: "0 0 8px", fontSize: 13.5, fontWeight: 600, color: INK }}>
                                How did today&apos;s reading feel? <span style={{ fontWeight: 400, color: MUTED, fontSize: 12 }}>(optional)</span>
                              </p>
                              <div style={{ display: "grid", gap: 6 }}>
                                {[
                                  { id: "comfortable", label: "Comfortable" },
                                  { id: "little_difficult", label: "A little difficult" },
                                  { id: "overwhelming", label: "Overwhelming" },
                                  { id: "concept_difficulty", label: "I struggled to understand some concepts" },
                                ].map((feeling) => (
                                  <button
                                    key={feeling.id}
                                    type="button"
                                    onClick={() => saveTodayFeeling(feeling.id)}
                                    style={{
                                      ...s.optionBtn,
                                      minHeight: 40,
                                      padding: "8px 12px",
                                      fontSize: 13.5,
                                      textAlign: "left",
                                    }}
                                  >
                                    {feeling.label}
                                  </button>
                                ))}
                              </div>
                              <button
                                type="button"
                                onClick={() => saveTodayFeeling("skipped")}
                                style={{
                                  ...s.skipBtn,
                                  width: "100%",
                                  marginTop: 8,
                                  fontSize: 12.5,
                                  color: MUTED,
                                  textAlign: "center",
                                }}
                              >
                                Skip for now
                              </button>
                            </>
                          ) : (
                            <div style={{ display: "grid", gap: 10 }}>
                              <p style={{ margin: 0, fontSize: 13, color: SAGE, fontWeight: 600, textAlign: "center", lineHeight: 1.45 }}>
                                {savedTodayFeeling === "comfortable"
                                  ? "Glad today felt comfortable — nice rhythm."
                                  : savedTodayFeeling === "little_difficult"
                                    ? "Tomorrow will be lighter — today felt tough."
                                    : savedTodayFeeling === "overwhelming"
                                      ? "We'll shrink tomorrow's goal so it feels calm and easy."
                                      : savedTodayFeeling === "concept_difficulty"
                                        ? "Ask Saar anytime a concept feels tricky — tomorrow will stay light."
                                        : "All set for today. See you tomorrow."}
                              </p>
                              {!isBookComplete && (() => {
                                const tomorrowAdjusted = adjustPagesForPreviousFeeling(
                                  targetPages,
                                  savedTodayFeeling === "skipped" ? null : savedTodayFeeling
                                );
                                const tomorrowRange = computeChallengeRange(
                                  currentPage,
                                  tomorrowAdjusted.targetPages,
                                  bookTotalPages
                                );
                                if (tomorrowRange.count <= 0) return null;
                                const isLighter = tomorrowAdjusted.adjusted;
                                const tomorrowHeadline =
                                  tomorrowRange.startPage === tomorrowRange.endPage
                                    ? `Read page ${tomorrowRange.startPage}`
                                    : `Read pages ${tomorrowRange.startPage}–${tomorrowRange.endPage}`;
                                return (
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 10,
                                      padding: "10px 12px",
                                      borderRadius: 12,
                                      background: isLighter ? "rgba(74, 107, 83, 0.06)" : "#f7f2e7",
                                      border: isLighter
                                        ? "1px solid rgba(74, 107, 83, 0.18)"
                                        : `1px solid ${BORDER}`,
                                    }}
                                  >
                                    <div
                                      aria-hidden="true"
                                      style={{
                                        width: 30,
                                        height: 30,
                                        borderRadius: 9,
                                        background: isLighter ? "rgba(74, 107, 83, 0.12)" : MARIGOLD_SOFT,
                                        display: "grid",
                                        placeItems: "center",
                                        flexShrink: 0,
                                      }}
                                    >
                                      <svg
                                        width="15"
                                        height="15"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke={isLighter ? SAGE : MARIGOLD}
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                      >
                                        <rect x="3" y="4" width="18" height="18" rx="2" />
                                        <line x1="16" y1="2" x2="16" y2="6" />
                                        <line x1="8" y1="2" x2="8" y2="6" />
                                        <line x1="3" y1="10" x2="21" y2="10" />
                                      </svg>
                                    </div>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <p
                                        style={{
                                          margin: 0,
                                          fontSize: 10.5,
                                          fontWeight: 700,
                                          color: MUTED,
                                          letterSpacing: "0.04em",
                                          textTransform: "uppercase",
                                        }}
                                      >
                                        Tomorrow&apos;s goal
                                      </p>
                                      <p style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 700, color: INK }}>
                                        {tomorrowHeadline}
                                      </p>
                                      {isLighter && (
                                        <p style={{ margin: "2px 0 0", fontSize: 11.5, color: SAGE, lineHeight: 1.35 }}>
                                          {`Trimmed from ${targetPages} ${targetPages === 1 ? "page" : "pages"} based on today.`}
                                        </p>
                                      )}
                                    </div>
                                    <span
                                      style={{
                                        fontSize: 11,
                                        fontWeight: 700,
                                        color: isLighter ? SAGE : MUTED,
                                        background: isLighter ? "rgba(74, 107, 83, 0.12)" : "rgba(46, 33, 18, 0.06)",
                                        padding: "3px 8px",
                                        borderRadius: 999,
                                        whiteSpace: "nowrap",
                                        flexShrink: 0,
                                      }}
                                    >
                                      {`${tomorrowRange.count}p · ${isLighter ? "lighter" : "steady"}`}
                                    </span>
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      ) : troubleOpen ? (
                        <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid " + BORDER }}>
                          <p style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 600, color: INK }}>
                            What happened today?
                          </p>
                          <div style={{ display: "grid", gap: 6 }}>
                            {CHALLENGE_TROUBLE_REASONS.map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={async () => {
                                  const plan = adjustPlanForTrouble(r.id, targetPages);
                                  setTroubleMessage(plan.message);
                                  setTroubleOpen(false);
                                  await handleGoalAction(currentBook, "upsert", "pages", plan.nextTarget, currentPage);
                                }}
                                style={{
                                  ...s.optionBtn,
                                  minHeight: 42,
                                  padding: "8px 12px",
                                  fontSize: 14,
                                  textAlign: "left",
                                }}
                              >
                                {r.label}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => setTroubleOpen(false)}
                            style={{ ...s.skipBtn, marginTop: 8, fontSize: 13, color: MUTED, paddingLeft: 0 }}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              const wasAlreadyReadToday = readToday || Boolean(currentBook.todayGoal?.completed);
                              const newPage = range.endPage;
                              const finishedBook = range.isLastChunk;
                              setTroubleMessage("");
                              await handleGoalAction(currentBook, "complete", "pages", targetPages, newPage);
                              if (finishedBook) {
                                await saveBookToShelf(currentBook.book_id, "completed");
                              }
                              const nextRange = finishedBook
                                ? null
                                : computeChallengeRange(newPage, targetPages, bookTotalPages);
                              const nextChips = wasAlreadyReadToday ? Math.max(1, chipCount) : chipCount + 1;
                              const nextWeekDays = wasAlreadyReadToday
                                ? Math.max(1, daysReadThisWeek)
                                : Math.min(7, daysReadThisWeek + 1);
                              setCelebrationCard({
                                title: finishedBook ? "You finished a book!" : "Today's reading done!",
                                subtitle: finishedBook ? "Added to your jar." : "You earned ½ a cookie!",
                                startPage: range.startPage,
                                page: newPage,
                                totalPages: bookTotalPages,
                                nextRange,
                                chips: nextChips,
                                daysThisWeek: nextWeekDays,
                                finished: finishedBook,
                                bookId: currentBook.book_id,
                                bookTitle: currentBook.title,
                                bookAuthor: currentBook.author || null,
                              });
                            }}
                            style={{ ...s.primaryBtn, width: "100%", marginTop: 12, minHeight: 48, fontSize: 16 }}
                          >
                            {"Complete today's goal"}
                          </button>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 14,
                              marginTop: 10,
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setRestartSavedBookId(currentBook?.book_id || null);
                                setRestartTitle(currentBook?.title || "");
                                setRestartAuthor(currentBook?.author || "");
                                setRestartCoverId(currentBook?.cover_id || null);
                                setRestartCoverUrl(currentBook?.coverUrl || null);
                                setRestartSpot(
                                  currentBook?.current_page
                                    ? `page ${currentBook.current_page}`
                                    : currentBook?.stopping_spot || ""
                                );
                                setScreen("restart_time");
                              }}
                              style={{
                                ...s.skipBtn,
                                fontSize: 13,
                                color: MARIGOLD,
                                fontWeight: 600,
                              }}
                            >
                              Change today&apos;s time
                            </button>
                            <span aria-hidden="true" style={{ color: BORDER }}>·</span>
                            <button
                              type="button"
                              onClick={() => setTroubleOpen(true)}
                              style={{
                                ...s.skipBtn,
                                fontSize: 13,
                                color: MUTED,
                              }}
                            >
                              I&apos;ll continue tomorrow
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Tomorrow's challenge preview card */}
                    {!activeGoal.completed && !range.isLastChunk && (() => {
                      const next = computeChallengeRange(range.endPage, targetPages, bookTotalPages);
                      return (
                        <div
                          style={{
                            ...s.heroCard,
                            padding: "12px 14px",
                            display: "flex",
                            alignItems: "center",
                            gap: 12,
                          }}
                        >
                          <div
                            aria-hidden="true"
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 10,
                              background: MARIGOLD_SOFT,
                              display: "grid",
                              placeItems: "center",
                              flexShrink: 0,
                            }}
                          >
                            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={MARIGOLD} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="3" y="4" width="18" height="18" rx="2" />
                              <line x1="16" y1="2" x2="16" y2="6" />
                              <line x1="8" y1="2" x2="8" y2="6" />
                              <line x1="3" y1="10" x2="21" y2="10" />
                            </svg>
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ margin: 0, fontSize: 11, fontWeight: 600, color: MUTED }}>
                              Tomorrow&apos;s challenge
                            </p>
                            <p style={{ margin: "2px 0 0", fontSize: 15, fontWeight: 700, color: INK }}>
                              {next.startPage === next.endPage
                                ? `Read page ${next.startPage}`
                                : `Read pages ${next.startPage}–${next.endPage}`}
                            </p>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Other active challenges (when user has 2+ active) */}
                    {activeChallenges.length > 1 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        <p style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 700, color: INK }}>
                          Other active challenges ({activeChallenges.length - 1})
                        </p>
                        {activeChallenges
                          .filter((b) => b.book_id !== currentBook.book_id)
                          .map((b) => {
                            const bTotal = totalPagesOverrides[b.book_id] ?? b.page_count ?? 0;
                            const bPage = Number(b.current_page) || 0;
                            const bPct = bTotal > 0 ? Math.min(100, Math.round((bPage / bTotal) * 100)) : 0;
                            return (
                              <div
                                key={b.book_id}
                                style={{
                                  ...s.otherCard,
                                  padding: 12,
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 12,
                                }}
                              >
                                <BookCover book={b} width={40} height={58} />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: INK, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                    {b.title}
                                  </p>
                                  <p style={{ margin: "2px 0 6px", fontSize: 12, color: MUTED }}>
                                    {bTotal > 0 ? `Page ${bPage} of ${bTotal} · ${bPct}%` : `Page ${bPage}`}
                                  </p>
                                  <div style={{ height: 5, borderRadius: 999, background: BORDER, overflow: "hidden" }}>
                                    <div style={{ width: `${bPct}%`, height: "100%", background: MARIGOLD, borderRadius: 999 }} />
                                  </div>
                                </div>
                                <div style={{ display: "flex", flexDirection: "column", gap: 6, flexShrink: 0 }}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPrimaryChallengeId(b.book_id);
                                      setTroubleOpen(false);
                                      setTroubleMessage("");
                                      setCelebrationCard(null);
                                      try {
                                        window.scrollTo({ top: 0, behavior: "smooth" });
                                      } catch {
                                        // Ignore scroll errors
                                      }
                                    }}
                                    style={{
                                      padding: "6px 10px",
                                      borderRadius: 8,
                                      borderWidth: 1,
                                      borderStyle: "solid",
                                      borderColor: MARIGOLD,
                                      background: MARIGOLD_SOFT,
                                      color: MARIGOLD,
                                      fontSize: 12,
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    Open
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => saveBookToShelf(b.book_id, "paused")}
                                    style={{
                                      padding: "4px 8px",
                                      borderWidth: 0,
                                      background: "transparent",
                                      color: MUTED,
                                      fontSize: 11,
                                      fontWeight: 600,
                                      cursor: "pointer",
                                    }}
                                  >
                                    Pause
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    )}

                    {/* Add another challenge from Library */}
                    <button
                      type="button"
                      onClick={() => setScreen("library")}
                      style={{
                        width: "100%",
                        minHeight: 42,
                        borderRadius: 12,
                        borderWidth: 1.5,
                        borderStyle: "dashed",
                        borderColor: "rgba(154, 91, 14, 0.35)",
                        background: CARD,
                        color: MARIGOLD,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      + Start another challenge from Library
                    </button>

                    {/* Unified Your Reading Jar hero card (combines jar + progress cleanly) */}
                    {(() => {
                      const inProgressCount = shelf.filter((b) => b.status === "reading").length;
                      return (
                        <div
                          style={{
                            padding: "16px 16px 14px",
                            borderRadius: 18,
                            background: "linear-gradient(180deg, #faf1de 0%, #f5e8cc 100%)",
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: "rgba(154, 91, 14, 0.2)",
                            boxShadow: "0 6px 20px rgba(154, 91, 14, 0.08)",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <p
                                style={{
                                  margin: 0,
                                  fontFamily: "var(--font-lora), Georgia, serif",
                                  fontSize: 18,
                                  fontWeight: 700,
                                  color: INK,
                                }}
                              >
                                Your Reading Jar
                              </p>
                              <p style={{ margin: "3px 0 0", fontSize: 13, color: MUTED, lineHeight: 1.4 }}>
                                {jarCount > 0
                                  ? `${jarCount} of 5 cookies earned — keep going!`
                                  : inProgressCount > 0
                                    ? `${inProgressCount} ${inProgressCount === 1 ? "book" : "books"} baking. Finish one to drop your first cookie!`
                                    : "Finish a book to drop your first cookie!"}
                              </p>
                              {/* 5-cookie progress strip */}
                              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10 }}>
                                {[0, 1, 2, 3, 4].map((slot) => {
                                  const isDone = slot < jarCount;
                                  const isBaking = !isDone && slot < jarCount + inProgressCount;
                                  return (
                                    <span
                                      key={slot}
                                      aria-hidden="true"
                                      style={{
                                        width: 14,
                                        height: 14,
                                        borderRadius: 999,
                                        background: isDone
                                          ? "#d89643"
                                          : isBaking
                                            ? "rgba(216, 150, 67, 0.22)"
                                            : "rgba(46, 33, 18, 0.08)",
                                        borderWidth: isBaking ? 1.2 : 0,
                                        borderStyle: "dashed",
                                        borderColor: "rgba(154, 91, 14, 0.5)",
                                      }}
                                    />
                                  );
                                })}
                                <span style={{ marginLeft: 4, fontSize: 12, fontWeight: 700, color: INK, fontVariantNumeric: "tabular-nums" }}>
                                  {jarCount} / 5
                                </span>
                              </div>
                            </div>
                            <ReadingJarSvg cookies={jarCount} halfCookie={false} inProgressCount={inProgressCount} width={72} height={90} />
                          </div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              marginTop: 12,
                              paddingTop: 10,
                              borderTopWidth: 1,
                              borderTopStyle: "solid",
                              borderTopColor: "rgba(154, 91, 14, 0.14)",
                            }}
                          >
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: MUTED, fontWeight: 500 }}>
                              {jarCount === 0 && inProgressCount > 0 ? (
                                <>
                                  <span
                                    aria-hidden="true"
                                    style={{
                                      width: 10,
                                      height: 10,
                                      borderRadius: 999,
                                      background: "rgba(216, 150, 67, 0.22)",
                                      borderWidth: 1.2,
                                      borderStyle: "dashed",
                                      borderColor: "rgba(154, 91, 14, 0.55)",
                                    }}
                                  />
                                  In progress
                                </>
                              ) : (
                                "Goal: 5 books finished"
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                const text = `I've finished ${jarCount} of 5 books in my Saar Reading Jar (${inProgressCount} in progress). Read a little every day with Saar!`;
                                try {
                                  if (navigator.share) {
                                    await navigator.share({ title: "My Saar Reading Jar", text });
                                  } else if (navigator.clipboard) {
                                    await navigator.clipboard.writeText(text);
                                    setPrefsSavedFlash(true);
                                    setTimeout(() => setPrefsSavedFlash(false), 2000);
                                  }
                                } catch {}
                              }}
                              style={{
                                padding: "4px 10px",
                                borderRadius: 999,
                                borderWidth: 1,
                                borderStyle: "solid",
                                borderColor: "rgba(154, 91, 14, 0.25)",
                                background: CARD,
                                color: MARIGOLD,
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              Share jar
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })()
            ) : (() => {
              const jarCount = countCookiesInJar(shelf);
              return (
                <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 14 }}>
                  <div>
                    <h1 className="saar-heading" style={{ margin: 0, fontSize: 25 }}>
                      {getTimeGreeting(readerName)}
                    </h1>
                    <p style={{ margin: "3px 0 0", fontSize: 14, color: MUTED }}>
                      Ready for today&apos;s reading?
                    </p>
                  </div>

                  <div style={{ ...s.heroCard, padding: 20, textAlign: "center" }}>
                    <h2 style={{ ...s.heading, fontSize: 20, marginBottom: 8 }}>
                      No active challenge right now
                    </h2>
                    <p style={{ margin: 0, fontSize: 14, color: MUTED, lineHeight: 1.5 }}>
                      {shelf.length > 0
                        ? `You have ${shelf.length} ${shelf.length === 1 ? "book" : "books"} in your Library. Pick one to start a daily challenge.`
                        : "Add a book to your Library and choose when to start a reading challenge."}
                    </p>
                    <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
                      {shelf.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setScreen("library")}
                          style={{ ...s.primaryBtn, width: "100%" }}
                        >
                          Choose from Library
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={resetFlow}
                        style={shelf.length > 0 ? { ...s.optionBtn, textAlign: "center", fontWeight: 600 } : { ...s.primaryBtn, width: "100%" }}
                      >
                        Find a book
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: 16,
                      borderRadius: 16,
                      background: MARIGOLD_SOFT,
                      borderWidth: 1,
                      borderStyle: "solid",
                      borderColor: "rgba(154, 91, 14, 0.2)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 16, fontWeight: 700, color: INK }}>Your Reading Jar</p>
                      <p style={{ margin: "4px 0 0", fontSize: 12, color: MUTED }}>
                        {jarCount} / 5 books completed
                      </p>
                    </div>
                    <ReadingJarSvg cookies={jarCount} halfCookie={false} width={60} height={72} />
                  </div>
                </div>
              );
            })()}
          </section>
        )}

        {/* LIBRARY — Every book lives here; start or pause challenges anytime */}
        {screen === "library" && (() => {
          const filterTabs = [
            { id: "all", label: `All (${shelf.length})` },
            { id: "reading", label: `Active (${shelf.filter((b) => b.status === "reading").length})` },
            { id: "want_to_read", label: `To read (${shelf.filter((b) => b.status === "want_to_read").length})` },
            { id: "paused", label: `Paused (${shelf.filter((b) => b.status === "paused").length})` },
            { id: "completed", label: `Done (${shelf.filter((b) => b.status === "completed").length})` },
          ];
          const filteredBooks =
            libraryFilter === "all"
              ? shelf
              : shelf.filter((b) => b.status === libraryFilter);

          return (
            <section style={{ ...s.block, paddingBottom: 92 }}>
              <div style={{ marginBottom: 12 }}>
                <h1 className="saar-heading" style={{ margin: 0 }}>Library</h1>
                <p style={{ margin: "3px 0 0", fontSize: 13, color: MUTED }}>
                  All your books in one place. Start or pause a challenge anytime.
                </p>
              </div>

              {shelf.length === 0 ? (
                <div style={s.heroCard}>
                  <p style={{ margin: 0, fontSize: 15, color: MUTED, lineHeight: 1.5 }}>
                    Your library is empty. Save a book to keep it here.
                  </p>
                  <button type="button" onClick={resetFlow} style={{ ...s.primaryBtn, width: "100%", marginTop: 14 }}>
                    Find a book
                  </button>
                </div>
              ) : (
                <>
                  {/* Filter pills */}
                  <div
                    style={{
                      display: "flex",
                      gap: 6,
                      overflowX: "auto",
                      paddingBottom: 6,
                      marginBottom: 12,
                      WebkitOverflowScrolling: "touch",
                    }}
                  >
                    {filterTabs.map((t) => {
                      const active = libraryFilter === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setLibraryFilter(t.id)}
                          style={{
                            padding: "6px 12px",
                            borderRadius: 999,
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: active ? MARIGOLD : BORDER,
                            background: active ? MARIGOLD_SOFT : CARD,
                            color: active ? MARIGOLD : MUTED,
                            fontSize: 12,
                            fontWeight: active ? 700 : 500,
                            whiteSpace: "nowrap",
                            cursor: "pointer",
                            flexShrink: 0,
                          }}
                        >
                          {t.label}
                        </button>
                      );
                    })}
                  </div>

                  {filteredBooks.length === 0 ? (
                    <div style={{ ...s.otherCard, textAlign: "center", padding: 18 }}>
                      <p style={{ margin: 0, fontSize: 14, color: MUTED }}>
                        No books in this view yet.
                      </p>
                    </div>
                  ) : (
                    <div style={{ display: "grid", gap: 10 }}>
                      {filteredBooks.map((book) => {
                        const isActiveChallenge = book.status === "reading";
                        const isPausedOrDropped = book.status === "paused" || book.status === "abandoned";
                        const isDone = book.status === "completed";
                        const bTotal = totalPagesOverrides[book.book_id] ?? book.page_count ?? 0;
                        const bPage = Number(book.current_page) || 0;
                        return (
                          <article key={book.book_id} style={{ ...s.otherCard, padding: 12 }}>
                            <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                              <BookCover book={book} width={48} height={70} />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <h3 style={{ margin: 0, fontSize: 15, color: INK, lineHeight: 1.3 }}>
                                  {book.title}
                                </h3>
                                {isDisplayableAuthor(book.author) && (
                                  <p style={{ margin: "2px 0 0", fontSize: 12, color: MUTED }}>
                                    {book.author}
                                    {bTotal > 0 ? ` · ${bPage}/${bTotal}p` : ""}
                                  </p>
                                )}
                                <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                                  {isActiveChallenge ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setPrimaryChallengeId(book.book_id);
                                          setScreen("home");
                                        }}
                                        style={{
                                          padding: "5px 10px",
                                          borderRadius: 999,
                                          borderWidth: 1,
                                          borderStyle: "solid",
                                          borderColor: "rgba(154, 91, 14, 0.35)",
                                          background: MARIGOLD_SOFT,
                                          color: MARIGOLD,
                                          fontSize: 11,
                                          fontWeight: 700,
                                          cursor: "pointer",
                                        }}
                                      >
                                        Active challenge ›
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => saveBookToShelf(book.book_id, "paused")}
                                        style={{
                                          padding: "5px 10px",
                                          borderRadius: 999,
                                          borderWidth: 1,
                                          borderStyle: "solid",
                                          borderColor: BORDER,
                                          background: PAPER,
                                          color: MUTED,
                                          fontSize: 11,
                                          fontWeight: 600,
                                          cursor: "pointer",
                                        }}
                                      >
                                        Pause
                                      </button>
                                    </>
                                  ) : isDone ? (
                                    <span
                                      style={{
                                        padding: "4px 10px",
                                        borderRadius: 999,
                                        background: MARIGOLD_SOFT,
                                        color: MARIGOLD,
                                        fontSize: 11,
                                        fontWeight: 700,
                                      }}
                                    >
                                      Completed ✓
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        saveBookToShelf(book.book_id, "reading");
                                        setPrimaryChallengeId(book.book_id);
                                        setScreen("home");
                                      }}
                                      style={{
                                        padding: "6px 11px",
                                        borderRadius: 999,
                                        borderWidth: 1,
                                        borderStyle: "solid",
                                        borderColor: MARIGOLD,
                                        background: MARIGOLD,
                                        color: "#fffdf8",
                                        fontSize: 11,
                                        fontWeight: 700,
                                        cursor: "pointer",
                                      }}
                                    >
                                      {isPausedOrDropped ? "Resume challenge" : "Start challenge"}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={resetFlow}
                    style={{ ...s.primaryBtn, width: "100%", marginTop: 14 }}
                  >
                    + Add a book
                  </button>
                </>
              )}
            </section>
          );
        })()}

        {/* SAVED — Rediscover (semantic search) + Book-wise Collections + Quotes & Reflections */}
        {screen === "saved" && (() => {
          const quoteItems = savedNotes.filter((n) => (n.entry_type || "quote") === "quote");
          const reflectionItems = savedNotes.filter((n) => n.entry_type === "reflection");
          const activeItems = savedTab === "quotes" ? quoteItems : reflectionItems;

          const formatSavedDate = (iso) => {
            if (!iso) return null;
            const d = new Date(iso);
            if (Number.isNaN(d.getTime())) return null;
            return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
          };

          const getCollectionKey = (n) => {
            if (n.book_id) return String(n.book_id);
            const title = String(n.book_title || "").trim();
            if (!title) return "__general__";
            // Fallback for legacy localStorage items that lacked book_id
            const shelfMatch = shelf.find((b) => String(b.title || "").trim().toLowerCase() === title.toLowerCase());
            if (shelfMatch?.book_id) return String(shelfMatch.book_id);
            return `legacy:${title.toLowerCase()}`;
          };

          const lookupShelfBook = (key, title) => {
            if (!key || key === "__general__") return null;
            const byId = shelf.find((b) => String(b.book_id) === String(key));
            if (byId) return byId;
            if (title) {
              return shelf.find((b) => String(b.title || "").trim().toLowerCase() === String(title).trim().toLowerCase()) || null;
            }
            return null;
          };

          // Build accurate book-wise collections keyed by stable book_id (General Reflections kept separate)
          const collectionMap = new Map();
          const generalReflections = [];
          for (const item of savedNotes) {
            const key = getCollectionKey(item);
            if (key === "__general__") {
              generalReflections.push(item);
              continue;
            }
            if (!collectionMap.has(key)) {
              const shelfBook = lookupShelfBook(key, item.book_title);
              collectionMap.set(key, {
                key,
                book_id: shelfBook?.book_id || item.book_id || null,
                title: item.book_title || shelfBook?.title || "Untitled Book",
                author: item.book_author || shelfBook?.author || null,
                coverUrl: item.coverUrl || shelfBook?.coverUrl || null,
                cover_id: item.cover_id || shelfBook?.cover_id || null,
                quotes: [],
                reflections: [],
              });
            }
            const col = collectionMap.get(key);
            if (!col.coverUrl && item.coverUrl) col.coverUrl = item.coverUrl;
            if (!col.author && item.book_author) col.author = item.book_author;
            if ((item.entry_type || "quote") === "quote") col.quotes.push(item);
            else col.reflections.push(item);
          }
          const bookCollections = Array.from(collectionMap.values()).sort(
            (a, b) => (b.quotes.length + b.reflections.length) - (a.quotes.length + a.reflections.length)
          );

          const openCollection = (key, initialTab = "quotes") => {
            setSelectedCollectionKey(key);
            setCollectionTab(key === "__general__" ? "reflections" : initialTab);
            setCollectionSearch("");
          };

          const runRediscover = async (e) => {
            if (e) e.preventDefault();
            const q = rediscoverQuery.trim();
            if (!q) return;
            setRediscoverLoading(true);
            setRediscoverError(null);
            setRediscoverSearched(true);
            setRediscoverEmptyMsg(null);
            try {
              const res = await fetch("/api/rediscover", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({ query: q, localItems: savedNotes }),
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || "Could not search right now.");
              setRediscoverMatches(Array.isArray(data.matches) ? data.matches : []);
              setRediscoverMode(data.mode || null);
              setRediscoverEmptyMsg(data.emptyMessage || null);
            } catch (err) {
              setRediscoverError(err.message || "Could not search right now.");
              setRediscoverMatches([]);
            } finally {
              setRediscoverLoading(false);
            }
          };

          const saveStandaloneReflection = async () => {
            const raw = newReflectionText.trim();
            if (!raw) return;
            const pii = filterPii(raw);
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
            const cleanText = pii.sanitized.trim();
            if (!cleanText) return;
            const linkedBook = newReflectionBook
              ? shelf.find((b) => String(b.book_id) === String(newReflectionBook))
              : null;
            const entry = {
              id: `reflection-${Date.now()}`,
              entry_type: "reflection",
              book_id: linkedBook ? String(linkedBook.book_id) : null,
              book_title: linkedBook ? linkedBook.title : null,
              book_author: linkedBook && isDisplayableAuthor(linkedBook.author) ? linkedBook.author : null,
              coverUrl: linkedBook?.coverUrl || null,
              chapter_or_page: null,
              user_text: cleanText,
              created_at: new Date().toISOString(),
            };
            setSavedNotes((prev) => [entry, ...prev]);
            try {
              const existing = JSON.parse(window.localStorage.getItem("saar_local_quotes_v1") || "[]");
              window.localStorage.setItem("saar_local_quotes_v1", JSON.stringify([entry, ...existing]));
            } catch {}
            setNewReflectionText("");
            setNewReflectionBook("");
            setShowNewReflection(false);
          };

          // --- Dedicated Book Collection / General Reflections View ---
          if (selectedCollectionKey) {
            const isGeneral = selectedCollectionKey === "__general__";
            const col = isGeneral ? null : collectionMap.get(selectedCollectionKey) || null;
            const colQuotes = isGeneral ? [] : col?.quotes || [];
            const colReflections = isGeneral ? generalReflections : col?.reflections || [];
            const qLower = collectionSearch.trim().toLowerCase();
            const filterFn = (n) =>
              !qLower ||
              String(n.user_text || "").toLowerCase().includes(qLower) ||
              String(n.chapter_or_page || "").toLowerCase().includes(qLower);
            const shownQuotes = colQuotes.filter(filterFn);
            const shownReflections = colReflections.filter(filterFn);
            const activeColTab = isGeneral ? "reflections" : collectionTab;

            return (
              <section style={{ ...s.block, paddingBottom: 92 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 14 }}>
                  <button
                    type="button"
                    data-testid="collection-back-btn"
                    onClick={() => setSelectedCollectionKey(null)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "6px 12px",
                      borderRadius: 999,
                      borderWidth: 1,
                      borderStyle: "solid",
                      borderColor: BORDER,
                      background: CARD,
                      color: INK,
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    ← Your Reading Collections
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCollectionKey(null);
                      setTimeout(() => {
                        document.getElementById("saar-rediscover-input")?.focus();
                      }, 50);
                    }}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 999,
                      borderWidth: 1,
                      borderStyle: "solid",
                      borderColor: "rgba(154, 91, 14, 0.28)",
                      background: MARIGOLD_SOFT,
                      color: MARIGOLD,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Rediscover
                  </button>
                </div>

                {/* Collection header */}
                <div style={{ ...s.heroCard, padding: 16, marginBottom: 14, display: "flex", gap: 14, alignItems: "center" }}>
                  {isGeneral ? (
                    <div
                      style={{
                        width: 58,
                        height: 82,
                        borderRadius: 10,
                        background: MARIGOLD_SOFT,
                        borderWidth: 1,
                        borderStyle: "solid",
                        borderColor: "rgba(154, 91, 14, 0.22)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 22,
                        color: MARIGOLD,
                        flexShrink: 0,
                      }}
                    >
                      ✎
                    </div>
                  ) : (
                    <BookCover
                      book={{ title: col?.title || "Book", author: col?.author || "", coverUrl: col?.coverUrl || null }}
                      width={58}
                      height={84}
                    />
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h1 className="saar-heading" style={{ margin: 0, fontSize: 20, lineHeight: 1.25 }}>
                      {isGeneral ? "General Reflections" : col?.title || "Book Collection"}
                    </h1>
                    {!isGeneral && isDisplayableAuthor(col?.author) && (
                      <p style={{ margin: "3px 0 0", fontSize: 13, color: MUTED }}>{col.author}</p>
                    )}
                    <p style={{ margin: "6px 0 0", fontSize: 12.5, color: MARIGOLD, fontWeight: 600 }}>
                      {isGeneral
                        ? `${colReflections.length} ${colReflections.length === 1 ? "Reflection" : "Reflections"}`
                        : `${colQuotes.length} ${colQuotes.length === 1 ? "Quote" : "Quotes"} · ${colReflections.length} ${colReflections.length === 1 ? "Reflection" : "Reflections"}`}
                    </p>
                  </div>
                </div>

                {/* Search within collection */}
                <input
                  type="search"
                  data-testid="collection-search-input"
                  value={collectionSearch}
                  onChange={(e) => setCollectionSearch(e.target.value)}
                  placeholder={isGeneral ? "Search within General Reflections..." : `Search within ${col?.title || "this book"}...`}
                  style={{ ...s.input, marginBottom: 12, fontSize: 13.5, minHeight: 40 }}
                />

                {/* Tabs for book collections */}
                {!isGeneral && (
                  <div
                    role="tablist"
                    aria-label="Collection sections"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 6,
                      padding: 4,
                      borderRadius: 12,
                      background: MARIGOLD_SOFT,
                      borderWidth: 1,
                      borderStyle: "solid",
                      borderColor: "rgba(154, 91, 14, 0.18)",
                      marginBottom: 14,
                    }}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeColTab === "quotes"}
                      onClick={() => setCollectionTab("quotes")}
                      style={{
                        minHeight: 36,
                        borderRadius: 9,
                        borderWidth: 0,
                        background: activeColTab === "quotes" ? CARD : "transparent",
                        color: activeColTab === "quotes" ? INK : MUTED,
                        fontSize: 13.5,
                        fontWeight: activeColTab === "quotes" ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      Quotes ({shownQuotes.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeColTab === "reflections"}
                      onClick={() => setCollectionTab("reflections")}
                      style={{
                        minHeight: 36,
                        borderRadius: 9,
                        borderWidth: 0,
                        background: activeColTab === "reflections" ? CARD : "transparent",
                        color: activeColTab === "reflections" ? INK : MUTED,
                        fontSize: 13.5,
                        fontWeight: activeColTab === "reflections" ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      Reflections ({shownReflections.length})
                    </button>
                  </div>
                )}

                {activeColTab === "quotes" ? (
                  shownQuotes.length === 0 ? (
                    <div style={s.otherCard}>
                      <p style={{ margin: 0, fontSize: 14, color: MUTED }}>
                        {qLower ? "No matching quotes in this book." : "No quotes saved from this book yet."}
                      </p>
                    </div>
                  ) : (
                    <div style={{ display: "grid", gap: 10 }}>
                      {shownQuotes.map((n) => (
                        <article key={n.id} style={s.otherCard}>
                          <p
                            style={{
                              margin: 0,
                              fontFamily: "var(--font-lora), Georgia, serif",
                              fontStyle: "italic",
                              fontSize: 15,
                              lineHeight: 1.55,
                              color: INK,
                            }}
                          >
                            &ldquo;{n.user_text}&rdquo;
                          </p>
                          <p style={{ margin: "8px 0 0", fontSize: 12, color: MUTED }}>
                            {[n.chapter_or_page, formatSavedDate(n.created_at)].filter(Boolean).join(" · ")}
                          </p>
                        </article>
                      ))}
                    </div>
                  )
                ) : shownReflections.length === 0 ? (
                  <div style={s.otherCard}>
                    <p style={{ margin: 0, fontSize: 14, color: MUTED }}>
                      {qLower ? "No matching reflections found." : "No reflections saved here yet."}
                    </p>
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: 10 }}>
                    {shownReflections.map((n) => (
                      <article key={n.id} style={s.otherCard}>
                        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: INK }}>
                          {n.user_text}
                        </p>
                        <p style={{ margin: "8px 0 0", fontSize: 12, color: MUTED }}>
                          {[n.chapter_or_page, formatSavedDate(n.created_at)].filter(Boolean).join(" · ")}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            );
          }

          // Group Rediscover matches by book_id / legacy title / General Reflections
          const groupedMatches = [];
          const matchGroupIdx = new Map();
          for (const m of rediscoverMatches) {
            const key = getCollectionKey(m);
            if (!matchGroupIdx.has(key)) {
              const shelfBook = lookupShelfBook(key, m.book_title);
              matchGroupIdx.set(key, groupedMatches.length);
              groupedMatches.push({
                key,
                isGeneral: key === "__general__",
                title: key === "__general__" ? "General Reflections" : m.book_title || shelfBook?.title || "Untitled Book",
                author: key === "__general__" ? null : m.book_author || shelfBook?.author || null,
                coverUrl: key === "__general__" ? null : m.coverUrl || shelfBook?.coverUrl || null,
                items: [],
              });
            }
            groupedMatches[matchGroupIdx.get(key)].items.push(m);
          }

          return (
            <section style={{ ...s.block, paddingBottom: 92 }}>
              <h1 className="saar-heading" style={{ margin: "0 0 12px" }}>Saved</h1>

              {/* FEATURE 1: Rediscover — AI Semantic Search */}
              <div
                data-testid="rediscover-section"
                style={{
                  ...s.heroCard,
                  padding: 16,
                  marginBottom: 18,
                  borderWidth: 1,
                  borderStyle: "solid",
                  borderColor: "rgba(154, 91, 14, 0.24)",
                }}
              >
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: INK }}>
                  Rediscover a thought
                </h2>
                <p style={{ margin: "4px 0 10px", fontSize: 13, color: MUTED, lineHeight: 1.45 }}>
                  You don&apos;t have to remember the exact words. Just describe what you remember.
                </p>
                <form onSubmit={runRediscover} style={{ display: "flex", gap: 8 }}>
                  <input
                    id="saar-rediscover-input"
                    data-testid="rediscover-input"
                    type="text"
                    value={rediscoverQuery}
                    onChange={(e) => setRediscoverQuery(e.target.value)}
                    placeholder="I'm looking for a quote about loneliness that I saved..."
                    style={{ ...s.input, flex: 1, minHeight: 42, fontSize: 13.5 }}
                  />
                  <button
                    type="submit"
                    data-testid="rediscover-submit"
                    disabled={rediscoverLoading || !rediscoverQuery.trim()}
                    style={{
                      ...s.primaryBtn,
                      width: "auto",
                      minHeight: 42,
                      padding: "0 16px",
                      fontSize: 13.5,
                      flexShrink: 0,
                      background: rediscoverQuery.trim() ? MARIGOLD : "#cbbba5",
                      cursor: rediscoverQuery.trim() && !rediscoverLoading ? "pointer" : "not-allowed",
                    }}
                  >
                    {rediscoverLoading ? "Searching..." : "Search"}
                  </button>
                </form>

                {rediscoverError && (
                  <p style={{ margin: "10px 0 0", fontSize: 13, color: "#9c2f2f" }}>{rediscoverError}</p>
                )}

                {rediscoverSearched && !rediscoverLoading && !rediscoverError && (
                  <div style={{ marginTop: 12 }}>
                    {groupedMatches.length === 0 ? (
                      <p style={{ margin: 0, fontSize: 13.5, color: MUTED, lineHeight: 1.5 }}>
                        {rediscoverEmptyMsg || "I couldn't find a close match in your saved quotes and reflections."}
                      </p>
                    ) : (
                      <div style={{ display: "grid", gap: 10 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                          <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>
                            {rediscoverMatches.length} {rediscoverMatches.length === 1 ? "match" : "matches"} found
                            {rediscoverMode === "keyword_fallback" ? " (keyword match)" : ""}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRediscoverSearched(false);
                              setRediscoverMatches([]);
                              setRediscoverQuery("");
                              setRediscoverEmptyMsg(null);
                            }}
                            style={{ background: "none", borderWidth: 0, color: MARIGOLD, fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                          >
                            Clear
                          </button>
                        </div>
                        {groupedMatches.map((grp) => (
                          <div
                            key={grp.key}
                            style={{
                              padding: 12,
                              borderRadius: 12,
                              background: PAPER,
                              borderWidth: 1,
                              borderStyle: "solid",
                              borderColor: BORDER,
                            }}
                          >
                            {/* Clickable book cover & title header -> opens that collection */}
                            <button
                              type="button"
                              onClick={() => openCollection(grp.key, grp.isGeneral ? "reflections" : grp.items[0]?.entry_type === "reflection" ? "reflections" : "quotes")}
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 10,
                                width: "100%",
                                textAlign: "left",
                                background: "none",
                                borderWidth: 0,
                                padding: 0,
                                marginBottom: 10,
                                cursor: "pointer",
                              }}
                            >
                              {grp.isGeneral ? (
                                <div
                                  style={{
                                    width: 34,
                                    height: 46,
                                    borderRadius: 6,
                                    background: MARIGOLD_SOFT,
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    fontSize: 15,
                                    color: MARIGOLD,
                                    flexShrink: 0,
                                  }}
                                >
                                  ✎
                                </div>
                              ) : (
                                <BookCover
                                  book={{ title: grp.title, author: grp.author || "", coverUrl: grp.coverUrl }}
                                  width={34}
                                  height={48}
                                />
                              )}
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700, color: INK }}>{grp.title}</p>
                                {isDisplayableAuthor(grp.author) && (
                                  <p style={{ margin: "1px 0 0", fontSize: 12, color: MUTED }}>{grp.author}</p>
                                )}
                              </div>
                              <span style={{ fontSize: 12, color: MARIGOLD, fontWeight: 600, flexShrink: 0 }}>Open →</span>
                            </button>

                            <div style={{ display: "grid", gap: 8 }}>
                              {grp.items.map((m) => (
                                <article
                                  key={m.id}
                                  style={{
                                    padding: "10px 12px",
                                    borderRadius: 10,
                                    background: CARD,
                                    borderWidth: 1,
                                    borderStyle: "solid",
                                    borderColor: BORDER,
                                  }}
                                >
                                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
                                    <span
                                      style={{
                                        padding: "2px 8px",
                                        borderRadius: 999,
                                        background: MARIGOLD_SOFT,
                                        color: MARIGOLD,
                                        fontSize: 11,
                                        fontWeight: 700,
                                      }}
                                    >
                                      {m.entry_type === "reflection" ? "Reflection" : "Quote"}
                                    </span>
                                    <span
                                      style={{
                                        padding: "2px 8px",
                                        borderRadius: 999,
                                        background: m.relevance === "Strong match" ? "rgba(63, 125, 78, 0.12)" : PAPER,
                                        color: m.relevance === "Strong match" ? "#2f6b3e" : MUTED,
                                        fontSize: 11,
                                        fontWeight: 600,
                                      }}
                                    >
                                      {m.relevance}
                                    </span>
                                  </div>
                                  <p
                                    style={{
                                      margin: 0,
                                      fontFamily: m.entry_type === "quote" ? "var(--font-lora), Georgia, serif" : "inherit",
                                      fontStyle: m.entry_type === "quote" ? "italic" : "normal",
                                      fontSize: 14,
                                      lineHeight: 1.5,
                                      color: INK,
                                    }}
                                  >
                                    {m.entry_type === "quote" ? `\u201C${m.user_text}\u201D` : m.user_text}
                                  </p>
                                  {(m.chapter_or_page || m.created_at) && (
                                    <p style={{ margin: "6px 0 0", fontSize: 11.5, color: MUTED }}>
                                      {[m.chapter_or_page, formatSavedDate(m.created_at)].filter(Boolean).join(" · ")}
                                    </p>
                                  )}
                                </article>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* FEATURE 2: Your Reading Collections */}
              <div data-testid="reading-collections-section" style={{ marginBottom: 20 }}>
                <h2 style={{ margin: "0 0 10px", fontSize: 16, fontWeight: 700, color: INK }}>
                  Your Reading Collections
                </h2>
                {savedLoading ? (
                  <div style={s.otherCard}>
                    <p style={{ margin: 0, fontSize: 14, color: MUTED }}>Loading your collections...</p>
                  </div>
                ) : bookCollections.length === 0 && generalReflections.length === 0 ? (
                  <div style={s.otherCard}>
                    <p style={{ margin: 0, fontSize: 13.5, color: MUTED, lineHeight: 1.5 }}>
                      Save a quote or reflection from any book and it will appear here automatically.
                    </p>
                  </div>
                ) : (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
                      gap: 10,
                    }}
                  >
                    {bookCollections.map((col) => (
                      <button
                        key={col.key}
                        type="button"
                        data-testid={`collection-card-${col.key}`}
                        onClick={() => openCollection(col.key, col.quotes.length > 0 ? "quotes" : "reflections")}
                        style={{
                          ...s.otherCard,
                          padding: 12,
                          textAlign: "left",
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                          cursor: "pointer",
                        }}
                      >
                        <BookCover
                          book={{ title: col.title, author: col.author || "", coverUrl: col.coverUrl }}
                          width={56}
                          height={82}
                        />
                        <div>
                          <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700, color: INK, lineHeight: 1.3 }}>
                            {col.title}
                          </p>
                          {isDisplayableAuthor(col.author) && (
                            <p style={{ margin: "2px 0 0", fontSize: 11.5, color: MUTED }}>{col.author}</p>
                          )}
                          <p style={{ margin: "6px 0 0", fontSize: 11.5, color: MARIGOLD, fontWeight: 600 }}>
                            {col.quotes.length} {col.quotes.length === 1 ? "Quote" : "Quotes"} · {col.reflections.length} {col.reflections.length === 1 ? "Reflection" : "Reflections"}
                          </p>
                        </div>
                      </button>
                    ))}
                    {generalReflections.length > 0 && (
                      <button
                        type="button"
                        data-testid="collection-card-general"
                        onClick={() => openCollection("__general__", "reflections")}
                        style={{
                          ...s.otherCard,
                          padding: 12,
                          textAlign: "left",
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                          cursor: "pointer",
                        }}
                      >
                        <div
                          style={{
                            width: 56,
                            height: 82,
                            borderRadius: 10,
                            background: MARIGOLD_SOFT,
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: "rgba(154, 91, 14, 0.22)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 22,
                            color: MARIGOLD,
                          }}
                        >
                          ✎
                        </div>
                        <div>
                          <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700, color: INK, lineHeight: 1.3 }}>
                            General Reflections
                          </p>
                          <p style={{ margin: "6px 0 0", fontSize: 11.5, color: MARIGOLD, fontWeight: 600 }}>
                            {generalReflections.length} {generalReflections.length === 1 ? "Reflection" : "Reflections"}
                          </p>
                        </div>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Standalone reflection composer (quotes & reflections live inside their book collections) */}
              <div style={{ marginBottom: 14 }}>
                {!showNewReflection ? (
                  <button
                    type="button"
                    onClick={() => setShowNewReflection(true)}
                    style={{
                      width: "100%",
                      minHeight: 44,
                      borderRadius: 12,
                      borderWidth: 1.5,
                      borderStyle: "dashed",
                      borderColor: "rgba(154, 91, 14, 0.35)",
                      background: CARD,
                      color: MARIGOLD,
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    + Add a reflection
                  </button>
                ) : (
                  <div style={{ ...s.heroCard, padding: 14 }}>
                    <label htmlFor="saar-new-reflection" style={{ display: "block", fontSize: 14, fontWeight: 700, color: INK }}>
                      What&apos;s on your mind?
                    </label>
                    <p style={{ margin: "2px 0 8px", fontSize: 12, color: MUTED }}>
                      Your own thought, opinion, question, or realisation.
                    </p>
                    <textarea
                      id="saar-new-reflection"
                      value={newReflectionText}
                      onChange={(e) => setNewReflectionText(e.target.value.slice(0, 280))}
                      placeholder="Write a reflection..."
                      rows={3}
                      maxLength={280}
                      style={{
                        ...s.input,
                        width: "100%",
                        minHeight: 80,
                        padding: "10px 12px",
                        fontSize: 14,
                        lineHeight: 1.45,
                        resize: "vertical",
                        fontFamily: "inherit",
                      }}
                    />
                    <select
                      aria-label="Link to a book (optional)"
                      value={newReflectionBook}
                      onChange={(e) => setNewReflectionBook(e.target.value)}
                      style={{ ...s.input, marginTop: 8, minHeight: 38, padding: "6px 10px", fontSize: 13 }}
                    >
                      <option value="">No book (general reflection)</option>
                      {shelf.map((b) => (
                        <option key={b.book_id} value={b.book_id}>{b.title}</option>
                      ))}
                    </select>
                    <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                      <button
                        type="button"
                        onClick={() => {
                          setShowNewReflection(false);
                          setNewReflectionText("");
                          setNewReflectionBook("");
                        }}
                        style={{ ...s.backBtn, minHeight: 40, padding: "0 14px", fontSize: 13 }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={!newReflectionText.trim()}
                        onClick={saveStandaloneReflection}
                        style={{
                          ...s.primaryBtn,
                          flex: 1,
                          minHeight: 40,
                          fontSize: 14,
                          background: newReflectionText.trim() ? MARIGOLD : "#cbbba5",
                          cursor: newReflectionText.trim() ? "pointer" : "not-allowed",
                        }}
                      >
                        Save reflection
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          );
        })()}

        {/* PROFILE (M3 Tab — connected to Home challenge, Reading Jar, Library, Saved, Reminders & Preferences) */}
        {screen === "profile" && (() => {
          const displayName = (readerName || user?.username || "Reader").trim() || "Reader";
          const initial = displayName.charAt(0).toUpperCase();
          const completedBooks = shelf.filter((b) => b.status === "completed");
          const readingBooks = shelf.filter((b) => b.status === "reading");
          const wantBooks = shelf.filter((b) => b.status === "want_to_read");
          const pausedBooks = shelf.filter((b) => b.status === "paused");
          const droppedBooks = shelf.filter((b) => b.status === "abandoned");
          const hasActiveChallenge = readingBooks.length > 0;
          const jarCount = countCookiesInJar(shelf);
          const jarPct = Math.min(100, Math.round((jarCount / 5) * 100));
          const activeTotalPages = currentBook
            ? (totalPagesOverrides[currentBook.book_id] ?? currentBook.page_count ?? 0)
            : 0;
          const activeCurrentPage = currentBook ? (Number(currentBook.current_page) || 0) : 0;
          const activeGoal = currentBook?.todayGoal ?? {
            goal_unit: currentBook?.goalSuggestion?.unit ?? "pages",
            goal_target: currentBook?.goalSuggestion?.target ?? (Number(dailyGoalPages) || 2),
            completed: false,
            skipped: false,
          };
          const activeTargetPages =
            activeGoal.goal_unit === "minutes"
              ? estimatePagesFromMinutes(activeGoal.goal_target)
              : Math.max(1, Math.round(Number(activeGoal.goal_target) || 3));
          const activeRange = currentBook
            ? computeChallengeRange(activeCurrentPage, activeTargetPages, activeTotalPages)
            : null;
          const shelfCounts = [
            { label: "Reading", count: readingBooks.length },
            { label: "Want to read", count: wantBooks.length },
            { label: "Paused", count: pausedBooks.length },
            { label: "Dropped", count: droppedBooks.length },
          ];
          const paceLabel =
            readingPace === "slow" ? "Slow" : readingPace === "brisk" ? "Brisk" : "Comfortable";
          const moodLabel = PROFILE_MOOD_OPTIONS.find((m) => m.value === preferredMood)?.label || "";
          const wantLabel = QUESTIONS.want.options.find((o) => o.value === want)?.label || "";
          const visibleGenreLabels = genres
            .map((g) => PROFILE_GENRE_OPTIONS.find((opt) => opt.value === g)?.label)
            .filter(Boolean);
          const reminderStatusLabel = !reminders.enabled
            ? "Off"
            : !hasActiveChallenge
              ? "Paused"
              : `${formatReminderTime(reminders.time)}`;
          const selectedDayCount = reminders.days.length;

          return (
            <section style={{ ...s.block, paddingBottom: 96 }}>
              <h1 className="saar-heading" style={{ margin: "0 0 14px" }}>Profile</h1>

              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {/* Identity header (editable name & photo) */}
                <div style={{ ...s.heroCard, padding: "18px 16px" }}>
                  <input
                    ref={profilePhotoInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const dataUrl = typeof reader.result === "string" ? reader.result : null;
                        if (dataUrl && dataUrl.startsWith("data:image/")) {
                          setProfileAvatarUrl(dataUrl);
                          try {
                            window.localStorage.setItem("saar_profile_avatar_v1", dataUrl);
                          } catch {}
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <button
                      type="button"
                      onClick={() => profilePhotoInputRef.current?.click()}
                      aria-label="Change profile photo"
                      title="Change profile photo"
                      style={{
                        position: "relative",
                        width: 60,
                        height: 60,
                        padding: 0,
                        borderRadius: "50%",
                        background: MARIGOLD_SOFT,
                        borderWidth: 1.5,
                        borderStyle: "solid",
                        borderColor: "rgba(154, 91, 14, 0.28)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontFamily: "var(--font-lora), Georgia, serif",
                        fontSize: 23,
                        fontWeight: 700,
                        color: MARIGOLD,
                        flexShrink: 0,
                        cursor: "pointer",
                      }}
                    >
                      {profileAvatarUrl ? (
                        <img
                          src={profileAvatarUrl}
                          alt={displayName}
                          style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }}
                        />
                      ) : (
                        initial
                      )}
                      <span
                        aria-hidden="true"
                        style={{
                          position: "absolute",
                          right: -2,
                          bottom: -2,
                          width: 22,
                          height: 22,
                          borderRadius: "50%",
                          background: CARD,
                          borderWidth: 1,
                          borderStyle: "solid",
                          borderColor: BORDER,
                          color: MARIGOLD,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          boxShadow: "0 1px 4px rgba(46, 33, 18, 0.14)",
                        }}
                      >
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
                          <circle cx="12" cy="13" r="3" />
                        </svg>
                      </span>
                    </button>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {editingProfileName ? (
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <input
                            type="text"
                            value={profileNameDraft}
                            onChange={(e) => setProfileNameDraft(e.target.value.slice(0, 32))}
                            placeholder="Your name"
                            autoFocus
                            style={{ ...s.input, minHeight: 36, padding: "6px 10px", fontSize: 14, flex: 1 }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const clean = profileNameDraft.trim();
                              if (clean) {
                                setReaderName(clean);
                                try {
                                  window.localStorage.setItem("saar_reader_name_v1", clean);
                                } catch {}
                              }
                              setEditingProfileName(false);
                            }}
                            style={{
                              padding: "0 12px",
                              minHeight: 36,
                              borderRadius: 10,
                              borderWidth: 0,
                              background: MARIGOLD,
                              color: "#fff",
                              fontSize: 12.5,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProfileName(false)}
                            style={{
                              padding: "0 8px",
                              minHeight: 36,
                              borderWidth: 0,
                              background: "none",
                              color: MUTED,
                              fontSize: 12.5,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <p
                            style={{
                              margin: 0,
                              fontFamily: "var(--font-lora), Georgia, serif",
                              fontSize: 20,
                              fontWeight: 700,
                              color: INK,
                              lineHeight: 1.25,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {displayName}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setProfileNameDraft(displayName);
                              setEditingProfileName(true);
                            }}
                            style={{
                              borderWidth: 0,
                              background: "none",
                              color: MARIGOLD,
                              fontSize: 12.5,
                              fontWeight: 700,
                              cursor: "pointer",
                              flexShrink: 0,
                            }}
                          >
                            Edit
                          </button>
                        </div>
                      )}
                      <p
                        style={{
                          margin: "3px 0 0",
                          fontSize: 13,
                          color: MUTED,
                          lineHeight: 1.35,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {shelf.length} {shelf.length === 1 ? "book" : "books"}
                        {dailyMinutes ? ` · ${dailyMinutes} min/day` : ` · ${paceLabel} pace`}
                      </p>
                      {profileAvatarUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setProfileAvatarUrl(null);
                            try {
                              window.localStorage.removeItem("saar_profile_avatar_v1");
                            } catch {}
                          }}
                          style={{
                            marginTop: 4,
                            padding: 0,
                            borderWidth: 0,
                            background: "none",
                            color: MUTED,
                            fontSize: 11.5,
                            cursor: "pointer",
                            textDecoration: "underline",
                          }}
                        >
                          Remove photo
                        </button>
                      )}
                    </div>
                  </div>
                  {(readToday || daysReadThisWeek > 0) && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                      {readToday && (
                        <span
                          style={{
                            padding: "4px 10px",
                            borderRadius: 999,
                            background: MARIGOLD_SOFT,
                            color: MARIGOLD,
                            fontSize: 12,
                            fontWeight: 600,
                          }}
                        >
                          Read today
                        </span>
                      )}
                      {daysReadThisWeek > 0 && (
                        <span
                          style={{
                            padding: "4px 10px",
                            borderRadius: 999,
                            background: PAPER,
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: BORDER,
                            color: MUTED,
                            fontSize: 12,
                            fontWeight: 600,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {daysReadThisWeek} {daysReadThisWeek === 1 ? "day" : "days"} this week
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* 3-stat snapshot linked to Library & Saved */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setScreen("library")}
                    style={{
                      ...s.otherCard,
                      padding: "13px 8px",
                      textAlign: "center",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 2,
                    }}
                  >
                    <span style={{ fontSize: 20, fontWeight: 700, color: INK, fontVariantNumeric: "tabular-nums", lineHeight: 1.15 }}>
                      {completedBooks.length}
                    </span>
                    <span style={{ fontSize: 11.5, color: MUTED, fontWeight: 500 }}>Completed</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScreen("library")}
                    style={{
                      ...s.otherCard,
                      padding: "13px 8px",
                      textAlign: "center",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 2,
                    }}
                  >
                    <span style={{ fontSize: 20, fontWeight: 700, color: INK, fontVariantNumeric: "tabular-nums", lineHeight: 1.15 }}>
                      {shelf.length}
                    </span>
                    <span style={{ fontSize: 11.5, color: MUTED, fontWeight: 500 }}>On shelf</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScreen("saved")}
                    style={{
                      ...s.otherCard,
                      padding: "13px 8px",
                      textAlign: "center",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 2,
                    }}
                  >
                    <span style={{ fontSize: 20, fontWeight: 700, color: INK, fontVariantNumeric: "tabular-nums", lineHeight: 1.15 }}>
                      {savedNotes.length}
                    </span>
                    <span style={{ fontSize: 11.5, color: MUTED, fontWeight: 500 }}>Saved notes</span>
                  </button>
                </div>

                {/* Connected Reading Challenge & Jar card */}
                <div style={{ ...s.otherCard, padding: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: MARIGOLD }}>
                        Reading challenge
                      </p>
                      <p style={{ margin: "3px 0 0", fontSize: 16, fontWeight: 700, color: INK, fontVariantNumeric: "tabular-nums" }}>
                        {jarCount} of 5 books finished
                      </p>
                      <p style={{ margin: "3px 0 0", fontSize: 12.5, color: MUTED, lineHeight: 1.35 }}>
                        {totalDaysRead > 0
                          ? `${totalDaysRead} total reading ${totalDaysRead === 1 ? "day" : "days"} logged`
                          : "Every finished book adds a cookie to your jar"}
                      </p>
                    </div>
                    <ReadingJarSvg cookies={jarCount} halfCookie={false} width={54} height={64} />
                  </div>

                  <div
                    role="progressbar"
                    aria-valuenow={jarCount}
                    aria-valuemin={0}
                    aria-valuemax={5}
                    aria-label="Reading challenge progress"
                    style={{
                      width: "100%",
                      height: 6,
                      borderRadius: 999,
                      background: BORDER,
                      overflow: "hidden",
                      marginTop: 12,
                    }}
                  >
                    <div
                      style={{
                        width: `${jarPct}%`,
                        height: "100%",
                        borderRadius: 999,
                        background: MARIGOLD,
                        transition: "width 240ms ease",
                      }}
                    />
                  </div>

                  {currentBook ? (
                    <button
                      type="button"
                      onClick={() => setScreen("home")}
                      style={{
                        marginTop: 12,
                        width: "100%",
                        padding: 10,
                        borderRadius: 12,
                        background: PAPER,
                        borderWidth: 1,
                        borderStyle: "solid",
                        borderColor: BORDER,
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      <BookCover book={currentBook} width={38} height={54} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 11, fontWeight: 600, color: MARIGOLD }}>
                          {activeGoal.completed ? "Tomorrow's step" : "Up next on Home"}
                        </p>
                        <p style={{ margin: "2px 0 0", fontSize: 14, fontWeight: 700, color: INK, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {currentBook.title}
                        </p>
                        <p style={{ margin: "2px 0 0", fontSize: 12, color: MUTED, fontVariantNumeric: "tabular-nums" }}>
                          {activeRange
                            ? activeRange.startPage === activeRange.endPage
                              ? `Page ${activeRange.startPage}`
                              : `Pages ${activeRange.startPage}–${activeRange.endPage}`
                            : "Open challenge"}
                          {activeTotalPages > 0 ? ` of ${activeTotalPages}` : ""}
                        </p>
                      </div>
                      <span style={{ fontSize: 16, color: MARIGOLD, fontWeight: 700 }} aria-hidden="true">›</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setScreen("home")}
                      style={{
                        marginTop: 12,
                        padding: "6px 0 0",
                        borderWidth: 0,
                        background: "transparent",
                        color: MARIGOLD,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Start a reading challenge ›
                    </button>
                  )}
                </div>

                {/* Reading reminders (simple & tied to active reading challenge) */}
                <div ref={remindersCardRef} style={{ ...s.otherCard, padding: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: INK, lineHeight: 1.25 }}>
                        Reading reminders
                      </h2>
                      <p style={{ margin: "2px 0 0", fontSize: 12.5, color: MUTED, lineHeight: 1.35 }}>
                        Remind me to read
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={reminders.enabled}
                      aria-label="Remind me to read"
                      onClick={() => updateReminders({ enabled: !reminders.enabled })}
                      style={{
                        width: 46,
                        height: 28,
                        borderRadius: 999,
                        padding: 3,
                        borderWidth: 1,
                        borderStyle: "solid",
                        borderColor: reminders.enabled ? MARIGOLD : BORDER,
                        background: reminders.enabled ? MARIGOLD : PAPER,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: reminders.enabled ? "flex-end" : "flex-start",
                        cursor: "pointer",
                        flexShrink: 0,
                        transition: "background 180ms ease, border-color 180ms ease",
                      }}
                    >
                      <span
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: "50%",
                          background: reminders.enabled ? "#fff" : CARD,
                          borderWidth: reminders.enabled ? 0 : 1,
                          borderStyle: "solid",
                          borderColor: BORDER,
                          boxShadow: "0 1px 2px rgba(46, 33, 18, 0.16)",
                          display: "block",
                        }}
                      />
                    </button>
                  </div>

                  {/* Challenge connection notice */}
                  {hasActiveChallenge ? (
                    <p
                      style={{
                        margin: "10px 0 0",
                        fontSize: 12,
                        color: SAGE,
                        fontWeight: 600,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      Active challenge · {currentBook?.title || readingBooks[0]?.title}
                    </p>
                  ) : (
                    <div
                      style={{
                        marginTop: 10,
                        padding: "9px 11px",
                        borderRadius: 10,
                        background: PAPER,
                        borderWidth: 1,
                        borderStyle: "solid",
                        borderColor: BORDER,
                      }}
                    >
                      <p style={{ margin: 0, fontSize: 12.5, color: MUTED, lineHeight: 1.4 }}>
                        No active challenge right now. Reminders pause automatically until you start or resume a book.
                      </p>
                    </div>
                  )}

                  {reminders.enabled ? (
                    <div
                      style={{
                        marginTop: 12,
                        paddingTop: 12,
                        borderTopWidth: 1,
                        borderTopStyle: "solid",
                        borderTopColor: BORDER,
                        display: "flex",
                        flexDirection: "column",
                        gap: 12,
                        opacity: hasActiveChallenge ? 1 : 0.65,
                      }}
                    >
                      {/* Preferred time */}
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                        <label htmlFor="saar-reminder-time" style={{ fontSize: 13.5, fontWeight: 600, color: INK }}>
                          Preferred time
                        </label>
                        <input
                          id="saar-reminder-time"
                          type="time"
                          value={reminders.time}
                          onChange={(e) => updateReminders({ time: e.target.value || "20:00" })}
                          style={{
                            padding: "7px 10px",
                            borderRadius: 10,
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: BORDER,
                            background: PAPER,
                            color: INK,
                            fontSize: 13.5,
                            fontWeight: 600,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        />
                      </div>

                      {/* Days selector */}
                      <div>
                        <p style={{ margin: "0 0 8px", fontSize: 13.5, fontWeight: 600, color: INK }}>
                          Days
                        </p>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                          {[
                            { value: "every_day", label: "Every day" },
                            { value: "selected_days", label: "Selected days" },
                          ].map((opt) => {
                            const active = reminders.mode === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                aria-pressed={active}
                                onClick={() => updateReminders({ mode: opt.value })}
                                style={{
                                  minHeight: 38,
                                  padding: "0 10px",
                                  borderRadius: 10,
                                  borderWidth: 1.5,
                                  borderStyle: "solid",
                                  borderColor: active ? MARIGOLD : BORDER,
                                  background: active ? MARIGOLD_SOFT : PAPER,
                                  color: active ? MARIGOLD : MUTED,
                                  fontSize: 13,
                                  fontWeight: active ? 700 : 600,
                                  cursor: "pointer",
                                }}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>

                        {reminders.mode === "selected_days" && (
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 6, marginTop: 10 }}>
                            {REMINDER_DAYS.map((d) => {
                              const picked = reminders.days.includes(d.value);
                              return (
                                <button
                                  key={d.value}
                                  type="button"
                                  aria-label={d.label}
                                  aria-pressed={picked}
                                  onClick={() => {
                                    const nextDays = picked
                                      ? reminders.days.filter((x) => x !== d.value)
                                      : [...reminders.days, d.value];
                                    if (nextDays.length > 0) updateReminders({ days: nextDays });
                                  }}
                                  style={{
                                    height: 36,
                                    borderRadius: 999,
                                    borderWidth: 1,
                                    borderStyle: "solid",
                                    borderColor: picked ? MARIGOLD : BORDER,
                                    background: picked ? MARIGOLD : PAPER,
                                    color: picked ? "#fff" : MUTED,
                                    fontSize: 12.5,
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    padding: 0,
                                  }}
                                >
                                  {d.short}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <p style={{ margin: 0, fontSize: 12, color: MUTED, lineHeight: 1.4 }}>
                        {hasActiveChallenge
                          ? `One gentle nudge at ${formatReminderTime(reminders.time)} on ${
                              reminders.mode === "every_day"
                                ? "every day"
                                : `${selectedDayCount} selected ${selectedDayCount === 1 ? "day" : "days"}`
                            }. You can turn this off anytime.`
                          : "Saved for when you resume reading. We won't nudge you while paused."}
                      </p>
                    </div>
                  ) : (
                    <p style={{ margin: "8px 0 0", fontSize: 12.5, color: MUTED, lineHeight: 1.4 }}>
                      Reminders are off. Turn on whenever you want a gentle nudge for an active book.
                    </p>
                  )}
                </div>

                {/* Your reading preferences (review & edit) */}
                <div style={{ ...s.otherCard, padding: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
                    <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: INK }}>
                      Your reading preferences
                    </h2>
                    <button
                      type="button"
                      onClick={() => setEditingPrefs((prev) => !prev)}
                      style={{
                        borderWidth: 0,
                        background: "transparent",
                        color: MARIGOLD,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                        padding: "2px 4px",
                      }}
                    >
                      {editingPrefs ? "Done" : "Edit"}
                    </button>
                  </div>

                  {prefsSavedFlash && !editingPrefs && (
                    <p style={{ margin: "0 0 10px", fontSize: 12.5, fontWeight: 600, color: SAGE }}>
                      Preferences saved for future recommendations.
                    </p>
                  )}

                  {!editingPrefs ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                        <span style={{ fontSize: 12.5, color: MUTED, flexShrink: 0 }}>Favourite genres</span>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK, textAlign: "right", lineHeight: 1.35 }}>
                          {visibleGenreLabels.length > 0
                            ? visibleGenreLabels.slice(0, 3).join(", ") + (visibleGenreLabels.length > 3 ? ` +${visibleGenreLabels.length - 3}` : "")
                            : "Not set yet"}
                        </span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                        <span style={{ fontSize: 12.5, color: MUTED }}>Preferred mood</span>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK, textAlign: "right" }}>
                          {moodLabel || "Not set yet"}
                        </span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                        <span style={{ fontSize: 12.5, color: MUTED }}>Reading pace</span>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                          {paceLabel}{dailyMinutes ? ` · ${dailyMinutes} min/day` : ""}
                        </span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                        <span style={{ fontSize: 12.5, color: MUTED, flexShrink: 0 }}>What you want</span>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK, textAlign: "right", lineHeight: 1.35 }}>
                          {wantLabel || q3Other.trim() || "Not set yet"}
                        </span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                        <span style={{ fontSize: 12.5, color: MUTED }}>Book language</span>
                        <span style={{ fontSize: 13, fontWeight: 600, color: INK, textAlign: "right" }}>
                          {recLang === "hi" ? "हिन्दी (Hindi)" : "English"}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      {/* Book language */}
                      <div>
                        <p style={{ margin: "0 0 8px", fontSize: 12.5, fontWeight: 600, color: MUTED }}>
                          What language do you prefer reading books in?
                        </p>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {[
                            { value: "en", label: "English" },
                            { value: "hi", label: "हिन्दी (Hindi)" },
                          ].map((opt) => {
                            const selected = recLang === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                data-testid={`profile-book-lang-${opt.value}`}
                                aria-pressed={selected}
                                onClick={() => persistBookLang(opt.value)}
                                style={{
                                  padding: "6px 12px",
                                  borderRadius: 999,
                                  borderWidth: 1,
                                  borderStyle: "solid",
                                  borderColor: selected ? MARIGOLD : BORDER,
                                  background: selected ? MARIGOLD_SOFT : PAPER,
                                  color: selected ? MARIGOLD : INK,
                                  fontSize: 12,
                                  fontWeight: selected ? 700 : 500,
                                  cursor: "pointer",
                                }}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                        <p style={{ margin: "6px 0 0", fontSize: 11.5, color: MUTED }}>
                          You can change this preference anytime.
                        </p>
                      </div>

                      {/* Favourite genres */}
                      <div>
                        <p style={{ margin: "0 0 8px", fontSize: 12.5, fontWeight: 600, color: MUTED }}>
                          Favourite genres
                        </p>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {PROFILE_GENRE_OPTIONS.map((g) => {
                            const selected = genres.includes(g.value);
                            return (
                              <button
                                key={g.value}
                                type="button"
                                aria-pressed={selected}
                                onClick={() =>
                                  setGenres((prev) =>
                                    prev.includes(g.value)
                                      ? prev.filter((item) => item !== g.value)
                                      : [...prev, g.value]
                                  )
                                }
                                style={{
                                  padding: "6px 10px",
                                  borderRadius: 999,
                                  borderWidth: 1,
                                  borderStyle: "solid",
                                  borderColor: selected ? MARIGOLD : BORDER,
                                  background: selected ? MARIGOLD_SOFT : PAPER,
                                  color: selected ? MARIGOLD : INK,
                                  fontSize: 12,
                                  fontWeight: selected ? 700 : 500,
                                  cursor: "pointer",
                                }}
                              >
                                {g.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Preferred reading mood */}
                      <div>
                        <p style={{ margin: "0 0 8px", fontSize: 12.5, fontWeight: 600, color: MUTED }}>
                          Preferred reading mood
                        </p>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {PROFILE_MOOD_OPTIONS.map((m) => {
                            const selected = preferredMood === m.value;
                            return (
                              <button
                                key={m.value}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => setPreferredMood(selected ? "" : m.value)}
                                style={{
                                  padding: "6px 10px",
                                  borderRadius: 999,
                                  borderWidth: 1,
                                  borderStyle: "solid",
                                  borderColor: selected ? MARIGOLD : BORDER,
                                  background: selected ? MARIGOLD_SOFT : PAPER,
                                  color: selected ? MARIGOLD : INK,
                                  fontSize: 12,
                                  fontWeight: selected ? 700 : 500,
                                  cursor: "pointer",
                                }}
                              >
                                {m.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Reading pace + daily time */}
                      <div>
                        <p style={{ margin: "0 0 8px", fontSize: 12.5, fontWeight: 600, color: MUTED }}>
                          Reading pace
                        </p>
                        <div role="radiogroup" aria-label="Reading pace" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
                          {[
                            { value: "slow", label: "Slow" },
                            { value: "comfortable", label: "Comfortable" },
                            { value: "brisk", label: "Brisk" },
                          ].map((opt) => {
                            const active = readingPace === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => setReadingPace(opt.value)}
                                style={{
                                  minHeight: 36,
                                  padding: "0 6px",
                                  borderRadius: 10,
                                  borderWidth: 1.5,
                                  borderStyle: "solid",
                                  borderColor: active ? MARIGOLD : BORDER,
                                  background: active ? MARIGOLD_SOFT : PAPER,
                                  color: active ? MARIGOLD : INK,
                                  fontSize: 12.5,
                                  fontWeight: active ? 700 : 500,
                                  cursor: "pointer",
                                }}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6, marginTop: 8 }}>
                          {[5, 15, 30].map((mins) => {
                            const active = (dailyMinutes ?? 15) === mins;
                            return (
                              <button
                                key={mins}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setDailyMinutes(mins)}
                                style={{
                                  minHeight: 34,
                                  borderRadius: 10,
                                  borderWidth: 1,
                                  borderStyle: "solid",
                                  borderColor: active ? MARIGOLD : BORDER,
                                  background: active ? MARIGOLD_SOFT : PAPER,
                                  color: active ? MARIGOLD : MUTED,
                                  fontSize: 12.5,
                                  fontWeight: active ? 700 : 500,
                                  cursor: "pointer",
                                  fontVariantNumeric: "tabular-nums",
                                }}
                              >
                                {mins} min/day
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* What they want from books */}
                      <div>
                        <p style={{ margin: "0 0 8px", fontSize: 12.5, fontWeight: 600, color: MUTED }}>
                          What you want from books
                        </p>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                          {QUESTIONS.want.options.map((opt) => {
                            const active = want === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setWant(opt.value)}
                                style={{
                                  minHeight: 38,
                                  padding: "6px 8px",
                                  borderRadius: 10,
                                  borderWidth: 1.5,
                                  borderStyle: "solid",
                                  borderColor: active ? MARIGOLD : BORDER,
                                  background: active ? MARIGOLD_SOFT : PAPER,
                                  color: active ? MARIGOLD : INK,
                                  fontSize: 12.5,
                                  fontWeight: active ? 700 : 500,
                                  cursor: "pointer",
                                }}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          type="text"
                          value={q3Other}
                          onChange={(e) => setQ3Other(e.target.value)}
                          placeholder="Anything else you look for in a book..."
                          style={{ ...s.input, marginTop: 8, padding: "10px 12px", fontSize: 13 }}
                        />
                      </div>

                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => setEditingPrefs(false)}
                          style={{ ...s.backBtn, minHeight: 42, padding: "0 14px", fontSize: 13.5 }}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={saveReaderPreferences}
                          style={{ ...s.primaryBtn, flex: 1, minHeight: 42, fontSize: 14 }}
                        >
                          Save preferences
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Completed books section */}
                <div style={{ ...s.otherCard, padding: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
                    <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: INK, fontVariantNumeric: "tabular-nums" }}>
                      Completed books ({completedBooks.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setScreen("library")}
                      style={{
                        borderWidth: 0,
                        background: "transparent",
                        color: MARIGOLD,
                        fontSize: 12.5,
                        fontWeight: 600,
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      See library ›
                    </button>
                  </div>

                  {completedBooks.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: MUTED, lineHeight: 1.5 }}>
                      Books you finish will show up here along with each cookie you earn in your Reading Jar.
                    </p>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {completedBooks.map((book) => {
                        const pages = totalPagesOverrides[book.book_id] ?? book.page_count ?? 0;
                        return (
                          <div
                            key={book.book_id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 12,
                              padding: 10,
                              borderRadius: 12,
                              background: PAPER,
                              borderWidth: 1,
                              borderStyle: "solid",
                              borderColor: BORDER,
                            }}
                          >
                            <BookCover book={book} width={42} height={60} />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: INK, lineHeight: 1.3 }}>
                                {book.title}
                              </p>
                              {isDisplayableAuthor(book.author) && (
                                <p style={{ margin: "2px 0 0", fontSize: 12, color: MUTED }}>
                                  {book.author}
                                  {pages > 0 ? ` · ${pages}p` : ""}
                                </p>
                              )}
                              {!isDisplayableAuthor(book.author) && pages > 0 && (
                                <p style={{ margin: "2px 0 0", fontSize: 12, color: MUTED }}>{pages}p</p>
                              )}
                            </div>
                            <span
                              style={{
                                padding: "4px 9px",
                                borderRadius: 999,
                                background: MARIGOLD_SOFT,
                                color: MARIGOLD,
                                fontSize: 11,
                                fontWeight: 700,
                                flexShrink: 0,
                              }}
                            >
                              Done ✓
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Shelf breakdown linked to Library */}
                <button
                  type="button"
                  onClick={() => setScreen("library")}
                  style={{
                    ...s.otherCard,
                    padding: 16,
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                    <span style={{ fontSize: 15.5, fontWeight: 700, color: INK }}>Your shelf</span>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: MARIGOLD }}>Manage ›</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
                    {shelfCounts.map((item) => (
                      <div
                        key={item.label}
                        style={{
                          padding: "9px 11px",
                          borderRadius: 10,
                          background: PAPER,
                          borderWidth: 1,
                          borderStyle: "solid",
                          borderColor: BORDER,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <span style={{ fontSize: 12.5, color: MUTED }}>{item.label}</span>
                        <span style={{ fontSize: 13, fontWeight: 700, color: INK, fontVariantNumeric: "tabular-nums" }}>{item.count}</span>
                      </div>
                    ))}
                  </div>
                </button>

                {/* Primary reading actions */}
                <div style={{ display: "grid", gap: 10 }}>
                  <button type="button" onClick={resetFlow} style={s.primaryBtn}>
                    Find a new book
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearRestartState();
                      setScreen("restart");
                    }}
                    style={{
                      minHeight: 48,
                      width: "100%",
                      padding: "0 18px",
                      borderRadius: 12,
                      borderWidth: 1.5,
                      borderStyle: "solid",
                      borderColor: "rgba(154, 91, 14, 0.35)",
                      background: MARIGOLD_SOFT,
                      color: MARIGOLD,
                      fontSize: 15,
                      fontWeight: 600,
                      textAlign: "center",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                    }}
                  >
                    <span>Restart a book I left</span>
                  </button>
                </div>

                {/* Minimal Account & app settings */}
                <div style={{ ...s.otherCard, padding: 0, overflow: "hidden" }}>
                  <div style={{ padding: "14px 16px 8px" }}>
                    <h2 style={{ margin: 0, fontSize: 13, fontWeight: 700, color: MUTED, letterSpacing: "0.02em" }}>
                      Account &amp; settings
                    </h2>
                  </div>

                  {/* Edit profile name */}
                  <div style={{ borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: BORDER }}>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileNameDraft(displayName);
                        setEditingProfileName((prev) => !prev);
                      }}
                      style={{
                        width: "100%",
                        padding: "13px 16px",
                        borderWidth: 0,
                        background: "transparent",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <span style={{ fontSize: 14, fontWeight: 500, color: INK }}>Edit profile name</span>
                      <span style={{ fontSize: 12.5, color: MUTED, maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {displayName} ›
                      </span>
                    </button>
                    {editingProfileName && (
                      <div style={{ padding: "0 16px 14px", display: "flex", gap: 8 }}>
                        <input
                          type="text"
                          value={profileNameDraft}
                          onChange={(e) => setProfileNameDraft(e.target.value)}
                          placeholder="Your name"
                          aria-label="Profile name"
                          style={{ ...s.input, flex: 1, padding: "9px 12px", fontSize: 14 }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const clean = profileNameDraft.trim();
                            if (clean) {
                              setReaderName(clean);
                              try {
                                window.localStorage.setItem("saar_reader_name_v1", clean);
                              } catch {
                                // Ignore storage errors
                              }
                            }
                            setEditingProfileName(false);
                          }}
                          style={{ ...s.primaryBtn, minHeight: 40, padding: "0 14px", fontSize: 13.5 }}
                        >
                          Save
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Notification preferences */}
                  <div style={{ borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: BORDER }}>
                    <button
                      type="button"
                      onClick={() => remindersCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
                      style={{
                        width: "100%",
                        padding: "13px 16px",
                        borderWidth: 0,
                        background: "transparent",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <span style={{ fontSize: 14, fontWeight: 500, color: INK }}>Notification preferences</span>
                      <span style={{ fontSize: 12.5, color: MUTED, fontVariantNumeric: "tabular-nums" }}>
                        {reminderStatusLabel} ›
                      </span>
                    </button>
                  </div>

                  {/* Privacy / data settings */}
                  <div style={{ borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: BORDER }}>
                    <button
                      type="button"
                      onClick={() => setPrivacyOpen((prev) => !prev)}
                      style={{
                        width: "100%",
                        padding: "13px 16px",
                        borderWidth: 0,
                        background: "transparent",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <span style={{ fontSize: 14, fontWeight: 500, color: INK }}>Privacy &amp; data</span>
                      <span style={{ fontSize: 12.5, color: MUTED }}>{privacyOpen ? "Hide" : "View ›"}</span>
                    </button>
                    {privacyOpen && (
                      <div style={{ padding: "0 16px 14px" }}>
                        <p style={{ margin: 0, fontSize: 12.5, color: MUTED, lineHeight: 1.5 }}>
                          Your saved quotes and reflections stay private. Photos and voice notes are processed for text only and are never stored. Reminders and reading preferences are saved on this device.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Invite a reading buddy (quiet organic referral) */}
                  <div style={{ borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: BORDER }}>
                    <button
                      type="button"
                      onClick={async () => {
                        const text = "I'm reading a few calm pages every day with Saar. Try it out with me!";
                        try {
                          if (navigator.share) {
                            await navigator.share({ title: "Read with Saar", text, url: window.location.origin });
                          } else if (navigator.clipboard) {
                            await navigator.clipboard.writeText(`${text} ${window.location.origin}`);
                            setPrefsSavedFlash(true);
                            setTimeout(() => setPrefsSavedFlash(false), 2000);
                          }
                        } catch {}
                      }}
                      style={{
                        width: "100%",
                        padding: "13px 16px",
                        borderWidth: 0,
                        background: "transparent",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <div>
                        <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: INK }}>
                          Invite a reading buddy
                        </span>
                        <span style={{ display: "block", fontSize: 12, color: MUTED, marginTop: 1 }}>
                          Share Saar with someone who wants to read a little every day.
                        </span>
                      </div>
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: MARIGOLD, flexShrink: 0, marginLeft: 8 }}>
                        Share ›
                      </span>
                    </button>
                  </div>

                  {/* Log out */}
                  <div style={{ borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: BORDER }}>
                    <button
                      type="button"
                      onClick={handleLogout}
                      style={{
                        width: "100%",
                        padding: "13px 16px",
                        borderWidth: 0,
                        background: "transparent",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#8e3a2b" }}>Log out</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>
          );
        })()}

        {/* Q1 (clean binary fork — no step count until user chooses their path) */}
        {screen === "q1" && (
          <section style={s.block}>
            <p style={s.stepLabel}>Getting started</p>
            <h1 style={s.heading}>Where shall we start?</h1>
            <div style={s.options}>
              {[
                {
                  label: "Finish a book I left",
                  sub: "Pick up where you stopped",
                  onClick: () => {
                    clearRestartState();
                    setScreen("restart");
                  },
                },
                {
                  label: "Find something new",
                  sub: "Get picks matched to your taste",
                  onClick: () => setScreen("q_kind"),
                },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={opt.onClick}
                  style={{
                    ...s.optionBtn,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "16px 16px",
                    textAlign: "left",
                  }}
                >
                  <div>
                    <div style={{ fontSize: 15.5, fontWeight: 700, color: INK, lineHeight: 1.3 }}>
                      {opt.label}
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 400, color: MUTED, marginTop: 3, lineHeight: 1.35 }}>
                      {opt.sub}
                    </div>
                  </div>
                  <span aria-hidden="true" style={{ fontSize: 20, color: MARIGOLD, fontWeight: 500, flexShrink: 0 }}>
                    ›
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* FIRST QUESTION IN "FIND SOMETHING NEW" */}
        {screen === "q_kind" && (
          <section style={s.block}>
            <p style={s.stepLabel}>1 of 4</p>
            <h1 style={s.heading}>What kind of books do you enjoy reading?</h1>
            <div style={s.options}>
              {[
                {
                  value: "fiction",
                  label: "Fiction (novels, fantasy, mystery, romance)",
                  genres: ["light_fiction", "thriller", "short_stories", "mythology_epic", "historical_fiction", "fantasy_scifi", "romance", "dystopian", "horror", "action_adventure", "magical_realism", "literary_fiction", "poetry_drama", "graphic_novels_manga", "political_satire", "hindi_classics"],
                },
                {
                  value: "non_fiction",
                  label: "Non-fiction (psychology, history, biographies, self-growth)",
                  genres: ["self_growth", "biography", "business", "history_science", "food_travel_arts"],
                },
                {
                  value: "mix",
                  label: "A mix of both",
                  genres: [],
                },
                {
                  value: "open",
                  label: "I'm open to exploring something new",
                  genres: [],
                },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setBookKind(opt.value);
                    setGenres(opt.genres);
                  }}
                  style={{ ...s.optionBtn, ...(bookKind === opt.value ? s.optionSelected : {}) }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div
              data-testid="rec-lang-selector"
              role="group"
              aria-label="What language do you prefer reading books in?"
              style={{
                marginTop: 20,
                paddingTop: 18,
                borderTopWidth: 1,
                borderTopStyle: "solid",
                borderTopColor: BORDER,
              }}
            >
              <p style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 700, color: INK, lineHeight: 1.35 }}>
                What language do you prefer reading books in?
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {[
                  { value: "en", label: "English" },
                  { value: "hi", label: "हिन्दी (Hindi)" },
                ].map((opt) => {
                  const active = recLang === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      data-testid={`rec-lang-${opt.value}`}
                      aria-pressed={active}
                      onClick={() => persistBookLang(opt.value)}
                      style={{
                        minHeight: 48,
                        borderWidth: active ? 1.5 : 1,
                        borderStyle: "solid",
                        borderColor: active ? MARIGOLD : BORDER,
                        borderRadius: 12,
                        padding: "0 14px",
                        fontSize: 14.5,
                        fontWeight: active ? 700 : 500,
                        background: active ? MARIGOLD_SOFT : CARD,
                        color: active ? INK : MUTED,
                        cursor: "pointer",
                        boxShadow: active ? "none" : "0 1px 2px rgba(46, 33, 18, 0.04)",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p style={{ margin: "8px 0 0", fontSize: 12.5, color: MUTED }}>
                You can change this preference anytime.
              </p>
            </div>
            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("q1")} style={s.backBtn}>Back</button>
              <button type="button" onClick={() => setScreen("q3")} style={{ ...s.primaryBtn, flex: 1 }}>
                Next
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
            <div style={{ position: "relative" }}>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke={MUTED}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: 13,
                  top: "50%",
                  transform: "translateY(-50%)",
                  pointerEvents: "none",
                }}
              >
                <circle cx="11" cy="11" r="7" />
                <line x1="20" y1="20" x2="16.65" y2="16.65" />
              </svg>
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
                style={{ ...s.input, paddingLeft: 38 }}
              />
            </div>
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

            <label style={s.otherLabel}>Where did you leave off?</label>
            <input
              type="text"
              value={restartSpot}
              onChange={(e) => setRestartSpot(e.target.value)}
              placeholder="e.g. Chapter 3, page 40, or not sure"
              style={s.input}
            />

            <div style={{ ...s.footerRow, marginTop: 22 }}>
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
                Next
              </button>
            </div>
          </section>
        )}

        {/* RESTART STEP 2 of 3: What made you stop? */}
        {screen === "restart_problem" && (
          <section style={s.block}>
            <p style={s.stepLabel}>2 of 3 · Your snag</p>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <h1 style={{ ...s.heading, margin: 0 }}>What made you stop?</h1>
              <button
                type="button"
                onClick={toggleRestartVoice}
                disabled={voiceLoading && voiceTarget !== "restart"}
                aria-label={voiceTarget === "restart" ? "Stop recording" : "Speak what made you stop"}
                title={voiceTarget === "restart" ? "Stop recording" : "Speak your answer (max 30s)"}
                style={{
                  minWidth: voiceTarget === "restart" ? 86 : 40,
                  height: 40,
                  padding: voiceTarget === "restart" ? "0 12px" : 0,
                  borderRadius: 999,
                  borderWidth: 1.5,
                  borderStyle: "solid",
                  borderColor: voiceTarget === "restart" ? "#b33a3a" : "rgba(154, 91, 14, 0.3)",
                  background: voiceTarget === "restart" ? "#fff1ef" : MARIGOLD_SOFT,
                  color: voiceTarget === "restart" ? "#9e2f2f" : MARIGOLD,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  flexShrink: 0,
                  boxShadow: voiceTarget === "restart"
                    ? "0 0 0 3px rgba(179, 58, 58, 0.14)"
                    : "0 1px 2px rgba(46, 33, 18, 0.06)",
                }}
              >
                {voiceTarget === "restart" ? (
                  <>
                    <span
                      aria-hidden="true"
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 2,
                        background: "#b33a3a",
                        display: "inline-block",
                      }}
                    />
                    <span>0:{String(voiceSecondsLeft).padStart(2, "0")}</span>
                  </>
                ) : (
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="9" y="2" width="6" height="12" rx="3" />
                    <path d="M5 10a7 7 0 0 0 14 0" />
                    <line x1="12" y1="17" x2="12" y2="21" />
                    <line x1="8" y1="21" x2="16" y2="21" />
                  </svg>
                )}
              </button>
            </div>
            <textarea
              rows={4}
              value={restartOther}
              onChange={(e) => setRestartOther(e.target.value)}
              placeholder="Write or speak — e.g. English felt hard, phone kept buzzing, lost interest..."
              style={{ ...s.input, minHeight: 112, marginTop: 12 }}
            />
            <p style={{ margin: "6px 0 0", fontSize: 11, color: MUTED }}>
              {voiceLoading
                ? "Transcribing your voice note..."
                : voiceRemaining !== null
                  ? `${voiceRemaining} voice notes left today · edit before continuing`
                  : "Tap the mic to speak (max 30s, Hinglish/Hindi/English/Kannada) or type."}
            </p>
            {voiceError && (
              <p style={{ margin: "6px 0 0", fontSize: 12, color: "#9e2f2f", lineHeight: 1.4 }}>
                {voiceError}
              </p>
            )}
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

        {/* RESTART STEP 3 of 3: Today's time (5, 15, 30 min, Other — preselect 5 min, no AI call) */}
        {screen === "restart_time" && (() => {
          const activeMinutes =
            restartShowOtherTime && Number(restartCustomTime) > 0
              ? Math.min(180, Math.round(Number(restartCustomTime)))
              : Number(restartTimeToday) || 5;
          const estPages = estimatePagesFromMinutes(activeMinutes);
          const matchingPreviewBook = shelf.find(
            (b) =>
              (restartEditingId && b.book_id === restartEditingId) ||
              (restartTitle.trim() && String(b.title || "").toLowerCase() === restartTitle.trim().toLowerCase())
          );
          const feelingAdjustedPreview = adjustPagesForPreviousFeeling(
            estPages,
            matchingPreviewBook?.previousFeedback?.feedback || null
          );
          const nextPreset = suggestNextTimePreset(activeMinutes, totalDaysRead || daysReadThisWeek || 0);

          return (
            <section style={s.block}>
              <p style={s.stepLabel}>3 of 3 · Today&apos;s time</p>
              <h1 style={s.heading}>How much time can you realistically give reading today?</h1>
              <p style={{ margin: "-8px 0 14px", fontSize: 14, color: MUTED, lineHeight: 1.45 }}>
                Choose what feels manageable. You can always adjust your goal.
              </p>

              <div style={{ display: "grid", gap: 10 }}>
                {[
                  { value: 5, label: "5 min", sub: "A little time" },
                  { value: 15, label: "15 min", sub: "A short session" },
                  { value: 30, label: "30 min", sub: "More time today" },
                ].map((opt) => {
                  const selected = !restartShowOtherTime && activeMinutes === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setRestartShowOtherTime(false);
                        setRestartTimeToday(opt.value);
                        setRestartCustomTime("");
                      }}
                      style={{
                        width: "100%",
                        padding: "13px 15px",
                        borderRadius: 14,
                        borderWidth: 1.5,
                        borderStyle: "solid",
                        borderColor: selected ? MARIGOLD : BORDER,
                        background: selected ? MARIGOLD_SOFT : CARD,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        textAlign: "left",
                        cursor: "pointer",
                        boxShadow: selected ? "0 2px 8px rgba(154, 91, 14, 0.1)" : "0 1px 2px rgba(46, 33, 18, 0.04)",
                      }}
                    >
                      <div>
                        <p style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: selected ? MARIGOLD : INK }}>
                          {opt.label}
                        </p>
                        <p style={{ margin: "2px 0 0", fontSize: 12.5, color: MUTED }}>
                          {opt.sub}
                        </p>
                      </div>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: "50%",
                          borderWidth: 2,
                          borderStyle: "solid",
                          borderColor: selected ? MARIGOLD : BORDER,
                          background: selected ? MARIGOLD : "transparent",
                          boxShadow: selected ? "inset 0 0 0 4px #fdf0d5" : "none",
                          flexShrink: 0,
                        }}
                      />
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setRestartShowOtherTime(true);
                    if (!restartCustomTime) setRestartCustomTime(String(activeMinutes));
                  }}
                  style={{
                    width: "100%",
                    padding: "13px 15px",
                    borderRadius: 14,
                    borderWidth: 1.5,
                    borderStyle: "solid",
                    borderColor: restartShowOtherTime ? MARIGOLD : BORDER,
                    background: restartShowOtherTime ? MARIGOLD_SOFT : CARD,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    textAlign: "left",
                    cursor: "pointer",
                    boxShadow: restartShowOtherTime ? "0 2px 8px rgba(154, 91, 14, 0.1)" : "0 1px 2px rgba(46, 33, 18, 0.04)",
                  }}
                >
                  <div>
                    <p style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: restartShowOtherTime ? MARIGOLD : INK }}>
                      Other
                    </p>
                    <p style={{ margin: "2px 0 0", fontSize: 12.5, color: MUTED }}>
                      Set your own time
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: "50%",
                      borderWidth: 2,
                      borderStyle: "solid",
                      borderColor: restartShowOtherTime ? MARIGOLD : BORDER,
                      background: restartShowOtherTime ? MARIGOLD : "transparent",
                      boxShadow: restartShowOtherTime ? "inset 0 0 0 4px #fdf0d5" : "none",
                      flexShrink: 0,
                    }}
                  />
                </button>
              </div>

              {restartShowOtherTime && (
                <div style={{ marginTop: 12 }}>
                  <label style={s.otherLabel}>Enter minutes</label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={restartCustomTime}
                    onChange={(e) => {
                      setRestartCustomTime(e.target.value);
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val > 0) {
                        setRestartTimeToday(Math.min(180, Math.round(val)));
                      }
                    }}
                    placeholder="e.g. 20"
                    style={s.input}
                  />
                </div>
              )}

              <div style={{ marginTop: 16 }}>
                <p style={{ margin: "0 0 8px", fontSize: 12.5, fontWeight: 700, color: MUTED, letterSpacing: "0.02em" }}>
                  Comfortable reading pace
                </p>
                <div role="radiogroup" aria-label="Reading pace" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {[
                    { value: "slow", label: "Slow" },
                    { value: "comfortable", label: "Comfortable" },
                    { value: "brisk", label: "Brisk" },
                  ].map((paceOpt) => {
                    const isPaceSelected = readingPace === paceOpt.value;
                    return (
                      <button
                        key={paceOpt.value}
                        type="button"
                        role="radio"
                        aria-checked={isPaceSelected}
                        onClick={() => setReadingPace(paceOpt.value)}
                        style={{
                          padding: "9px 8px",
                          borderRadius: 12,
                          borderWidth: 1.5,
                          borderStyle: "solid",
                          borderColor: isPaceSelected ? MARIGOLD : BORDER,
                          background: isPaceSelected ? MARIGOLD_SOFT : CARD,
                          color: isPaceSelected ? MARIGOLD : INK,
                          fontSize: 13,
                          fontWeight: isPaceSelected ? 700 : 500,
                          cursor: "pointer",
                        }}
                      >
                        {paceOpt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <p style={{ margin: "14px 0 0", fontSize: 13.5, color: MUTED, lineHeight: 1.45 }}>
                {feelingAdjustedPreview.adjusted
                  ? `Suggested today: ~${feelingAdjustedPreview.targetPages} ${feelingAdjustedPreview.targetPages === 1 ? "page" : "pages"} (${feelingAdjustedPreview.reason}).`
                  : "Your reading goal will consider your available time, current progress and reading pace."}
              </p>

              {nextPreset && (
                <button
                  type="button"
                  onClick={() => {
                    setRestartShowOtherTime(false);
                    setRestartTimeToday(nextPreset);
                    setRestartCustomTime("");
                  }}
                  style={{
                    ...s.dismissBtn,
                    marginTop: 10,
                    alignSelf: "flex-start",
                    background: MARIGOLD_SOFT,
                    borderColor: "rgba(154, 91, 14, 0.28)",
                    color: MARIGOLD,
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  You&apos;ve read 3 days — try {nextPreset} min?
                </button>
              )}

              <div style={s.footerRow}>
                <button type="button" onClick={() => setScreen("restart_problem")} style={s.backBtn}>Back</button>
                <button
                  type="button"
                  onClick={async () => {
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
                    const cleanTitle = filterPii(restartTitle).sanitized;
                    const cleanSpot = filterPii(restartSpot).sanitized;
                    const cleanProblem = filterPii(restartOther).sanitized;
                    setRestartTimeToday(activeMinutes);
                    setRestartTitle(cleanTitle);
                    setRestartSpot(cleanSpot);
                    setRestartOther(cleanProblem);
                    setFollowupDraft("");
                    setPushbackDraft("");
                    setShowIfStuckTip(false);
                    setShowReflection(false);
                    setReflectionSaved(false);
                    const basePages = estimatePagesFromMinutes(activeMinutes);
                    setCoachLoading(true);
                    setCoachResult(null);
                    setScreen("restart_done");
                    try {
                      const matchingBook = shelf.find(
                        (b) =>
                          (restartEditingId && b.book_id === restartEditingId) ||
                          (cleanTitle.trim() && String(b.title || "").toLowerCase() === cleanTitle.trim().toLowerCase())
                      );
                      const readerHistory = {
                        daysReadThisWeek,
                        totalDaysRead,
                        usualMinutes: Number(dailyMinutes) || 15,
                        activeBooks: shelf.filter((b) => b.status === "reading").length,
                        pausedBooks: shelf.filter((b) => b.status === "paused").length,
                        abandonedBooks: shelf.filter((b) => b.status === "abandoned").length,
                        completedBooks: shelf.filter((b) => b.status === "completed").length,
                        currentPage: Number(matchingBook?.current_page) || 0,
                      };
                      const res = await fetch("/api/restart-coach", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          title: cleanTitle.trim(),
                          stoppingSpot: cleanSpot.trim(),
                          timeToday: activeMinutes,
                          problem: cleanProblem.trim(),
                          readerHistory,
                          pacePreference: readingPace,
                          previousFeedback: matchingBook?.previousFeedback?.feedback || null,
                        }),
                      });
                      const data = await res.json().catch(() => ({}));
                      if (data.distress) {
                        setDistress({
                          emergency: data.emergency || "112",
                          helpline: data.helpline || "14416",
                          message: data.supportMessage,
                        });
                        setScreen("results");
                        return;
                      }
                      const hasServerTargetPages =
                        data.target_pages !== null &&
                        data.target_pages !== undefined &&
                        Number.isFinite(Number(data.target_pages)) &&
                        Number(data.target_pages) >= 1;
                      const tailoredPages = hasServerTargetPages
                        ? Math.max(1, Math.round(Number(data.target_pages)))
                        : null;
                      if (res.ok && data.do_this) {
                        setCoachResult({ ...data, target_pages: tailoredPages });
                      } else {
                        setCoachResult({
                          problem_line: cleanProblem.trim() || "Getting back into your book calmly.",
                          do_this: cleanSpot.trim()
                            ? `Continue reading ${cleanTitle.trim() || "your book"} from ${cleanSpot.trim()} for the next ${activeMinutes} minutes at your own pace.`
                            : `Spend ${activeMinutes} minutes with ${cleanTitle.trim() || "your book"} today. Stop wherever feels natural.`,
                          if_stuck: "No need to rush. Enjoy the reading at your own pace.",
                          done_when: `Stop whenever ${activeMinutes} minutes feel right.`,
                          target_pages: null,
                          hard_language: false,
                          distress: false,
                          fallback: true,
                        });
                      }
                      if (user && restartSavedBookId) {
                        if (tailoredPages !== null) {
                          await handleGoalAction(
                            { book_id: restartSavedBookId },
                            "upsert",
                            "pages",
                            tailoredPages
                          );
                        } else {
                          await handleGoalAction(
                            { book_id: restartSavedBookId },
                            "upsert",
                            "minutes",
                            activeMinutes
                          );
                        }
                      }
                    } catch {
                      setCoachResult({
                        problem_line: cleanProblem.trim() || "Getting back into your book calmly.",
                        do_this: cleanSpot.trim()
                          ? `Continue reading ${cleanTitle.trim() || "your book"} from ${cleanSpot.trim()} for the next ${activeMinutes} minutes at your own pace.`
                          : `Spend ${activeMinutes} minutes with ${cleanTitle.trim() || "your book"} today. Stop wherever feels natural.`,
                        if_stuck: "No need to rush. Enjoy the reading at your own pace.",
                        done_when: `Stop whenever ${activeMinutes} minutes feel right.`,
                        target_pages: null,
                        hard_language: false,
                        distress: false,
                        fallback: true,
                      });
                    } finally {
                      setCoachLoading(false);
                    }
                  }}
                  style={{ ...s.primaryBtn, flex: 1 }}
                >
                  Start reading
                </button>
              </div>
            </section>
          );
        })()}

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

        {/* RESTART RESULT — Notion/Google/Sarvam-crafted Your reading goal screen */}
        {screen === "restart_done" && (() => {
          const todayIst = getIstDateString();
          const restartDoneToday = isBookDoneToday({
            bookId: restartSavedBookId,
            todayIst,
            shelf,
            localDoneMap: restartDoneByBook,
          });
          const goalMins = Number(restartTimeToday) || 5;
          const hasPageTarget =
            coachResult?.target_pages !== null &&
            coachResult?.target_pages !== undefined &&
            Number.isFinite(Number(coachResult?.target_pages)) &&
            Number(coachResult?.target_pages) >= 1;
          const goalPages = hasPageTarget ? Math.max(1, Math.round(Number(coachResult.target_pages))) : null;
          const baseGoalPages = estimatePagesFromMinutes(goalMins);
          const isTailoredPace = (goalPages !== null && goalPages !== baseGoalPages) || Boolean(coachResult?.hard_language);
          const donePages = goalPages !== null && restartDoneToday ? goalPages : 0;
          const doneMins = restartDoneToday ? goalMins : 0;
          const progressPctGoal = restartDoneToday ? 100 : 0;
          const qWords = quoteDraft.trim() ? quoteDraft.trim().split(/\s+/).filter(Boolean).length : 0;
          const qOver = qWords > 100;

          return (
            <section style={{ ...s.block, paddingTop: 6, paddingBottom: 24 }}>
              {/* Top header with circular back button */}
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
                <button
                  type="button"
                  onClick={() => setScreen("restart")}
                  aria-label="Back"
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    borderWidth: 1,
                    borderStyle: "solid",
                    borderColor: BORDER,
                    background: CARD,
                    color: INK,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    flexShrink: 0,
                    boxShadow: "0 1px 2px rgba(46, 33, 18, 0.05)",
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <line x1="19" y1="12" x2="5" y2="12" />
                    <polyline points="12 19 5 12 12 5" />
                  </svg>
                </button>
                <div style={{ minWidth: 0 }}>
                  <h1 className="saar-heading" style={{ margin: 0, fontSize: 22, lineHeight: 1.2 }}>
                    Your reading goal
                  </h1>
                </div>
              </div>

              {coachLoading ? (
                <div style={{ ...s.otherCard, padding: 18 }}>
                  <p style={{ margin: 0, fontSize: 15, color: MUTED }}>Putting your reading goal together...</p>
                </div>
              ) : coachResult ? (
                <div style={{ display: "grid", gap: 16 }}>
                  {coachResult.fallback && coachResult.fallbackNotice && (
                    <p style={{ margin: 0, fontSize: 12, color: MARIGOLD, fontWeight: 600 }}>
                      {coachResult.fallbackNotice}
                    </p>
                  )}

                  {coachResult.needs_clarification && coachResult.clarification_question && (
                    <div
                      style={{
                        padding: "11px 13px",
                        borderRadius: 12,
                        background: MARIGOLD_SOFT,
                        borderWidth: 1,
                        borderStyle: "solid",
                        borderColor: "rgba(154, 91, 14, 0.24)",
                      }}
                    >
                      <p style={{ margin: 0, fontSize: 12.5, fontWeight: 700, color: MARIGOLD }}>
                        Optional check-in
                      </p>
                      <p style={{ margin: "3px 0 0", fontSize: 13, color: INK, lineHeight: 1.4 }}>
                        {coachResult.clarification_question}
                      </p>
                    </div>
                  )}

                  {/* Book context card */}
                  <button
                    type="button"
                    onClick={() => setScreen("restart")}
                    style={{
                      ...s.otherCard,
                      width: "100%",
                      padding: 12,
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <div
                      style={{
                        borderRadius: 8,
                        borderWidth: 1,
                        borderStyle: "solid",
                        borderColor: "rgba(30, 27, 22, 0.09)",
                        boxShadow: "0 4px 10px rgba(46, 33, 18, 0.1)",
                        overflow: "hidden",
                        lineHeight: 0,
                        flexShrink: 0,
                      }}
                    >
                      <BookCover
                        book={{
                          title: restartTitle.trim() || "Your book",
                          author: restartAuthor || "",
                          cover_id: restartCoverId ?? null,
                          coverUrl: restartCoverUrl ?? null,
                        }}
                        width={50}
                        height={72}
                      />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: INK, lineHeight: 1.25 }}>
                        {restartTitle.trim() || "Your book"}
                      </p>
                      {isDisplayableAuthor(restartAuthor) && (
                        <p style={{ margin: "2px 0 0", fontSize: 12, color: MUTED }}>
                          {restartAuthor}
                        </p>
                      )}
                      {restartSpot.trim() && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            marginTop: 6,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: MARIGOLD_SOFT,
                            color: MARIGOLD,
                            fontSize: 11,
                            fontWeight: 600,
                          }}
                        >
                          {restartSpot.trim()}
                        </span>
                      )}
                    </div>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={MUTED} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>

                  {/* Hero Today's goal card — clean editorial focal display */}
                  <div
                    style={{
                      padding: "16px 18px 18px",
                      borderRadius: 18,
                      background: "linear-gradient(145deg, #fff8eb 0%, #f7ebd2 100%)",
                      borderWidth: 1,
                      borderStyle: "solid",
                      borderColor: "rgba(154, 91, 14, 0.26)",
                      boxShadow: "0 6px 18px rgba(154, 91, 14, 0.1)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={MARIGOLD} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="9" />
                          <circle cx="12" cy="12" r="5" />
                          <circle cx="12" cy="12" r="1.5" fill={MARIGOLD} />
                        </svg>
                        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: MARIGOLD }}>
                          Today&apos;s goal
                        </span>
                      </div>
                      {isTailoredPace ? (
                        <span
                          style={{
                            padding: "3px 9px",
                            borderRadius: 999,
                            background: "rgba(154, 91, 14, 0.12)",
                            color: MARIGOLD,
                            fontSize: 11,
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                          }}
                        >
                          Tailored to you
                        </span>
                      ) : donePages > 0 || doneMins > 0 ? (
                        <span
                          style={{
                            padding: "3px 9px",
                            borderRadius: 999,
                            background: CARD,
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: "rgba(154, 91, 14, 0.2)",
                            color: restartDoneToday ? "#2f5737" : MARIGOLD,
                            fontSize: 11.5,
                            fontWeight: 700,
                            fontVariantNumeric: "tabular-nums",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {goalPages !== null
                            ? `${donePages} / ${goalPages} ${goalPages === 1 ? "page" : "pages"}`
                            : `${doneMins} / ${goalMins} min`}
                        </span>
                      ) : null}
                    </div>

                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
                      <div
                        style={{
                          fontFamily: "var(--font-lora), Georgia, serif",
                          fontSize: 34,
                          fontWeight: 700,
                          color: INK,
                          lineHeight: 1.08,
                          letterSpacing: "-0.02em",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {goalPages !== null
                          ? `${goalPages} ${goalPages === 1 ? "page" : "pages"}`
                          : `${goalMins} ${goalMins === 1 ? "minute" : "minutes"}`}
                      </div>
                      {goalPages !== null && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "5px 11px",
                            borderRadius: 999,
                            background: CARD,
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: "rgba(154, 91, 14, 0.25)",
                            color: INK,
                            fontSize: 13,
                            fontWeight: 600,
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={MARIGOLD} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="9" />
                            <polyline points="12 7 12 12 15 14" />
                          </svg>
                          ~{goalMins} min
                        </span>
                      )}
                    </div>

                    <p style={{ margin: "12px 0 0", fontSize: 14, lineHeight: 1.5, color: INK }}>
                      {coachResult.do_this || "Take it slowly — pause whenever you need a break."}
                    </p>

                    {(() => {
                      const tipText = String(coachResult.if_stuck || "").trim();
                      const isGenericTip = !tipText || /^no need to rush\.\s*enjoy the reading at your own pace\.?$/i.test(tipText);
                      if (isGenericTip) return null;
                      return (
                        <div
                          style={{
                            marginTop: 14,
                            padding: "11px 13px",
                            borderRadius: 12,
                            background: "rgba(255, 253, 248, 0.88)",
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: "rgba(154, 91, 14, 0.18)",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                            <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: MARIGOLD, letterSpacing: "0.01em" }}>
                              A little help for today
                            </p>
                            <span
                              style={{
                                padding: "2px 7px",
                                borderRadius: 999,
                                background: MARIGOLD_SOFT,
                                color: MARIGOLD,
                                fontSize: 10.5,
                                fontWeight: 600,
                              }}
                            >
                              Optional
                            </span>
                          </div>
                          <p style={{ margin: "6px 0 0", fontSize: 13.5, lineHeight: 1.48, color: INK }}>
                            {tipText}
                          </p>
                          <p style={{ margin: "6px 0 0", fontSize: 11.5, color: MUTED, lineHeight: 1.35 }}>
                            Skip if it doesn&apos;t fit your day.
                          </p>
                        </div>
                      );
                    })()}

                    {(() => {
                      const barrierSignal = `${coachResult?.difficulty_category || ""} ${coachResult?.interpretation?.primary_barrier || ""} ${coachResult?.interpretation?.underlying_trigger || ""} ${restartOther || ""}`;
                      const isBusyLongGoal =
                        goalMins >= 20 &&
                        /\b(lack_of_time|busy|no time|short on time|hectic|packed schedule|tight schedule|little time|office hours)\b/i.test(barrierSignal);
                      if (!isBusyLongGoal) return null;
                      return (
                        <div style={{ marginTop: 10, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 12, color: MUTED }}>
                            {goalMins} min feels heavy on a busy day?
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRestartTimeToday(10);
                              setRestartCustomTime("10");
                              setRestartShowOtherTime(true);
                              setScreen("restart_time");
                            }}
                            style={{
                              padding: "4px 10px",
                              borderRadius: 999,
                              borderWidth: 1,
                              borderStyle: "solid",
                              borderColor: "rgba(154, 91, 14, 0.3)",
                              background: CARD,
                              color: MARIGOLD,
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            Switch to 10 min
                          </button>
                        </div>
                      );
                    })()}

                    <div style={{ height: 8, borderRadius: 999, background: "rgba(154, 91, 14, 0.14)", marginTop: 14, overflow: "hidden" }}>
                      <div
                        style={{
                          height: "100%",
                          width: `${progressPctGoal}%`,
                          background: restartDoneToday ? "#4a6b53" : MARIGOLD,
                          borderRadius: 999,
                          transition: "width 0.35s ease",
                        }}
                      />
                    </div>
                  </div>

                {/* Primary "Mark done" + AI "Ask Saar" side-by-side */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <button
                    type="button"
                    onClick={async () => {
                      const payload = {
                        existingBookId: restartEditingId,
                        title: restartTitle.trim() || "Untitled book",
                        author: restartAuthor,
                        coverId: restartCoverId,
                        pageCount: restartPages,
                        stoppingSpot: restartSpot.trim(),
                      };
                      const chosenPages = goalPages;
                      const totalPages = Number(restartPages) || 0;
                      const range = computeChallengeRange(0, chosenPages, totalPages);
                      const nextRange = range.isLastChunk
                        ? null
                        : computeChallengeRange(range.endPage, chosenPages, totalPages);
                      const wasAlreadyReadToday = readToday;
                      const nextWeekDays = wasAlreadyReadToday
                        ? Math.max(1, daysReadThisWeek)
                        : Math.min(7, daysReadThisWeek + 1);
                      const nextChips = wasAlreadyReadToday
                        ? Math.max(1, totalDaysRead || daysReadThisWeek || 1)
                        : (totalDaysRead || daysReadThisWeek || 0) + 1;

                      if (!user) {
                        const localId = restartSavedBookId || restartEditingId || `local-${Date.now()}`;
                        upsertLocalBook({
                          book_id: localId,
                          title: payload.title,
                          author: payload.author || "",
                          cover_id: payload.coverId ?? null,
                          coverUrl: restartCoverUrl ?? null,
                          page_count: payload.pageCount ?? null,
                          stopping_spot: payload.stoppingSpot || "",
                          status: range.isLastChunk ? "completed" : "reading",
                          current_page: range.endPage,
                          todayGoal: {
                            goal_day_ist: getIstDateString(),
                            goal_unit: "pages",
                            goal_target: chosenPages,
                            completed: true,
                            skipped: false,
                          },
                        });
                        setRestartSavedBookId(localId);
                        if (!wasAlreadyReadToday) {
                          setReadToday(true);
                          setDaysReadThisWeek(nextWeekDays);
                          setTotalDaysRead(nextChips);
                        }
                        const doneKey = getBookCompletionKey(localId, getIstDateString());
                        if (doneKey) {
                          setRestartDoneByBook((prev) => ({ ...prev, [doneKey]: true }));
                        }
                        setCelebrationCard({
                          title: range.isLastChunk ? "You finished a book!" : "Today's reading done!",
                          subtitle: range.isLastChunk ? "Added to your jar." : "Nice work showing up today.",
                          startPage: range.startPage,
                          page: range.endPage,
                          totalPages,
                          nextRange,
                          chips: nextChips,
                          daysThisWeek: nextWeekDays,
                          finished: range.isLastChunk,
                          bookId: restartSavedBookId || null,
                          bookTitle: restartTitle.trim() || "Your book",
                          bookAuthor: restartAuthor.trim() || null,
                        });
                        setScreen("home");
                        return;
                      }
                      const savedId = restartSavedBookId || (await saveRestartToShelf(payload));
                      if (savedId) {
                        setRestartSavedBookId(savedId);
                        await handleGoalAction({ book_id: savedId }, "complete", "pages", chosenPages, range.endPage);
                        if (range.isLastChunk) {
                          await saveBookToShelf(savedId, "completed");
                        }
                        await refreshShelf();
                        const doneKey = getBookCompletionKey(savedId, getIstDateString());
                        if (doneKey) {
                          setRestartDoneByBook((prev) => ({ ...prev, [doneKey]: true }));
                        }
                        setCelebrationCard({
                          title: range.isLastChunk ? "You finished a book!" : "Today's reading done!",
                          subtitle: range.isLastChunk ? "Added to your jar." : "Nice work showing up today.",
                          startPage: range.startPage,
                          page: range.endPage,
                          totalPages,
                          nextRange,
                          chips: nextChips,
                          daysThisWeek: nextWeekDays,
                          finished: range.isLastChunk,
                          bookId: savedId,
                          bookTitle: restartTitle.trim() || "Your book",
                          bookAuthor: restartAuthor.trim() || null,
                        });
                        setScreen("home");
                      }
                    }}
                    style={{
                      ...s.primaryBtn,
                      minHeight: 48,
                      padding: "0 14px",
                      fontSize: 15,
                      fontWeight: 600,
                      background: restartDoneToday ? "#4a6b53" : MARIGOLD,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 7,
                      whiteSpace: "nowrap",
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    <span>{restartDoneToday ? "Done today" : "Mark as done"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExplainError(null);
                      setShowExplainHindi(false);
                      setExplainSheetOpen(true);
                    }}
                    style={{
                      minHeight: 48,
                      padding: "0 14px",
                      borderRadius: 12,
                      borderWidth: 1.5,
                      borderStyle: "solid",
                      borderColor: "rgba(154, 91, 14, 0.3)",
                      background: MARIGOLD_SOFT,
                      color: MARIGOLD,
                      fontSize: 15,
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 7,
                      whiteSpace: "nowrap",
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3Z" />
                    </svg>
                    <span>Ask Saar</span>
                  </button>
                </div>

                {/* Reassuring hint linking forward to the post-completion Quote & Reflection screen */}
                <p style={{ margin: "2px 4px 4px", fontSize: 12.5, color: MUTED, textAlign: "center", lineHeight: 1.45 }}>
                  Finished reading? Tap <strong>Mark as done</strong> to save a quote or reflection.
                </p>

                {/* Need to change your goal? card */}
                <button
                  type="button"
                  onClick={() => setScreen("restart_time")}
                  style={{
                    ...s.otherCard,
                    padding: "13px 15px",
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 11,
                      background: MARIGOLD_SOFT,
                      display: "grid",
                      placeItems: "center",
                      flexShrink: 0,
                    }}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={MARIGOLD} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="4" y1="21" x2="4" y2="14" />
                      <line x1="4" y1="10" x2="4" y2="3" />
                      <line x1="12" y1="21" x2="12" y2="12" />
                      <line x1="12" y1="8" x2="12" y2="3" />
                      <line x1="20" y1="21" x2="20" y2="16" />
                      <line x1="20" y1="12" x2="20" y2="3" />
                      <line x1="1" y1="14" x2="7" y2="14" />
                      <line x1="9" y1="8" x2="15" y2="8" />
                      <line x1="17" y1="16" x2="23" y2="16" />
                    </svg>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: INK }}>
                      Need to change your goal?
                    </p>
                    <p style={{ margin: "2px 0 0", fontSize: 12.5, color: MUTED }}>
                      You can adjust your daily reading target anytime.
                    </p>
                  </div>
                  <span style={{ fontSize: 18, color: MUTED }}>&rsaquo;</span>
                </button>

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

            {/* In-context Ask Saar: portaled to body so bottom sheet (mobile) and right-side drawer (desktop) never clip */}
            {explainSheetOpen && typeof document !== "undefined" && createPortal(
              <div
                className="saar-ask-backdrop"
                onClick={() => setExplainSheetOpen(false)}
              >
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Ask Saar reading assistant"
                  className={`saar-ask-panel${askExpanded ? " saar-ask-expanded" : ""}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Drag handle (mobile only — tap or drag up/down to expand, collapse, or close) */}
                  <div
                    className="saar-ask-handle"
                    onClick={() => setAskExpanded((v) => !v)}
                    onPointerDown={(e) => {
                      askDragStartYRef.current = e.clientY;
                    }}
                    onPointerUp={(e) => {
                      if (askDragStartYRef.current === null) return;
                      const delta = e.clientY - askDragStartYRef.current;
                      askDragStartYRef.current = null;
                      if (delta < -40) {
                        setAskExpanded(true);
                      } else if (delta > 50) {
                        if (askExpanded) setAskExpanded(false);
                        else setExplainSheetOpen(false);
                      }
                    }}
                    title={askExpanded ? "Drag down to collapse" : "Drag up to expand"}
                  >
                    <div style={{ width: 40, height: 4, borderRadius: 999, background: BORDER }} />
                  </div>

                  {/* Sticky header */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "10px 16px 12px",
                      borderBottomWidth: 1,
                      borderBottomStyle: "solid",
                      borderBottomColor: BORDER,
                      flexShrink: 0,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 10,
                          background: MARIGOLD_SOFT,
                          borderWidth: 1,
                          borderStyle: "solid",
                          borderColor: "rgba(154, 91, 14, 0.24)",
                          color: MARIGOLD,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3Z" />
                        </svg>
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: INK, lineHeight: 1.2 }}>
                          Ask Saar
                        </p>
                        <p style={{ margin: "2px 0 0", fontSize: 11.5, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {restartTitle.trim() ? `Reading ${restartTitle.trim()}` : "Your reading companion"}
                        </p>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="saar-ask-expand-btn"
                        onClick={() => setAskExpanded((v) => !v)}
                        aria-label={askExpanded ? "Collapse sheet" : "Expand sheet"}
                        title={askExpanded ? "Collapse" : "Expand"}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 999,
                          borderWidth: 1,
                          borderStyle: "solid",
                          borderColor: BORDER,
                          background: PAPER,
                          color: MUTED,
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          {askExpanded ? (
                            <>
                              <polyline points="4 14 10 14 10 20" />
                              <polyline points="20 10 14 10 14 4" />
                              <line x1="14" y1="10" x2="21" y2="3" />
                              <line x1="3" y1="21" x2="10" y2="14" />
                            </>
                          ) : (
                            <>
                              <polyline points="15 3 21 3 21 9" />
                              <polyline points="9 21 3 21 3 15" />
                              <line x1="21" y1="3" x2="14" y2="10" />
                              <line x1="3" y1="21" x2="10" y2="14" />
                            </>
                          )}
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => setExplainSheetOpen(false)}
                        aria-label="Close Ask Saar"
                        title="Close"
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 999,
                          borderWidth: 1,
                          borderStyle: "solid",
                          borderColor: BORDER,
                          background: PAPER,
                          color: INK,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                        }}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <line x1="18" y1="6" x2="6" y2="18" />
                          <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  {/* Scrollable chat conversation */}
                  <div
                    ref={askScrollRef}
                    style={{
                      flex: 1,
                      overflowY: "auto",
                      padding: "14px 16px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                      background: "linear-gradient(180deg, #fffdf8 0%, #faf4e8 100%)",
                    }}
                  >
                    {/* Welcome bubble */}
                    <div
                      style={{
                        alignSelf: "flex-start",
                        maxWidth: "88%",
                        padding: "10px 13px",
                        borderRadius: "14px 14px 14px 4px",
                        background: PAPER,
                        borderWidth: 1,
                        borderStyle: "solid",
                        borderColor: BORDER,
                        fontSize: 13.5,
                        lineHeight: 1.48,
                        color: INK,
                      }}
                    >
                      Stuck on a word, tricky line, or page? Paste, type it below, or tap the camera to snap a photo — I&apos;ll explain it simply in English, Hindi, or Kannada.
                    </div>

                    {askMessages.length === 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
                        <button
                          type="button"
                          disabled={askPhotoLoading || explainLoading}
                          onClick={() => askPhotoInputRef.current?.click()}
                          style={{
                            padding: "6px 11px",
                            borderRadius: 999,
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: "rgba(154, 91, 14, 0.35)",
                            background: CARD,
                            color: MARIGOLD,
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Snap a photo
                        </button>
                        {["What does \"pivot\" mean?", "Break down a tough sentence"].map((sample) => (
                          <button
                            key={sample}
                            type="button"
                            onClick={() => setSentenceInput(sample.replace(/^What does "([^"]+)" mean\?$/, "$1"))}
                            style={{
                              padding: "6px 11px",
                              borderRadius: 999,
                              borderWidth: 1,
                              borderStyle: "solid",
                              borderColor: "rgba(154, 91, 14, 0.28)",
                              background: MARIGOLD_SOFT,
                              color: MARIGOLD,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: "pointer",
                            }}
                          >
                            {sample}
                          </button>
                        ))}
                      </div>
                    )}

                    {askMessages.map((msg) =>
                      msg.role === "user" ? (
                        <div
                          key={msg.id}
                          style={{
                            alignSelf: "flex-end",
                            maxWidth: "84%",
                            padding: "10px 13px",
                            borderRadius: "14px 14px 4px 14px",
                            background: MARIGOLD,
                            color: "#fffdf8",
                            fontSize: 13.5,
                            lineHeight: 1.45,
                            boxShadow: "0 2px 8px rgba(154, 91, 14, 0.2)",
                          }}
                        >
                          {msg.text}
                        </div>
                      ) : (
                        <div
                          key={msg.id}
                          style={{
                            alignSelf: "flex-start",
                            maxWidth: "92%",
                            padding: "11px 13px",
                            borderRadius: "14px 14px 14px 4px",
                            background: CARD,
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: BORDER,
                            fontSize: 13.5,
                            lineHeight: 1.5,
                            color: INK,
                            boxShadow: "0 2px 6px rgba(46, 33, 18, 0.04)",
                          }}
                        >
                          {msg.intent === "goal_help" && msg.goalData ? (
                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                              <p style={{ margin: 0, fontSize: 11.5, fontWeight: 700, color: MARIGOLD }}>
                                Reading goal suggestion
                                {msg.goalData.target_pages ? ` · ${msg.goalData.target_pages} pages` : ""}
                              </p>
                              <p style={{ margin: 0 }}>{msg.goalData.do_this}</p>
                              {msg.goalData.if_stuck && (
                                <p style={{ margin: 0, fontSize: 12.5, color: MUTED, paddingTop: 6, borderTop: `1px solid ${BORDER}` }}>
                                  <strong style={{ color: MARIGOLD }}>A little help:</strong> {msg.goalData.if_stuck}
                                </p>
                              )}
                            </div>
                          ) : msg.intent === "recommend" ? (
                            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                              <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: MARIGOLD }}>
                                {msg.picks?.length ? "Books you might enjoy" : "No close match found yet"}
                              </p>
                              {msg.followUp && (
                                <p style={{ margin: 0, fontSize: 12.5, color: MUTED }}>{msg.followUp}</p>
                              )}
                              {(msg.picks || []).slice(0, 3).map((b) => {
                                const alreadySaved = Boolean(b.id && isOnShelf(b.id));
                                const isSaving = Boolean(b.id && savingId === b.id);
                                return (
                                  <div
                                    key={b.id || b.title}
                                    style={{
                                      display: "flex",
                                      flexDirection: "column",
                                      gap: 7,
                                      padding: 8,
                                      borderRadius: 10,
                                      background: PAPER,
                                      border: `1px solid ${BORDER}`,
                                    }}
                                  >
                                    <div style={{ display: "flex", gap: 9, alignItems: "flex-start" }}>
                                      <BookCover book={b} width={38} height={54} />
                                      <div style={{ flex: 1, minWidth: 0 }}>
                                        <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: INK }}>{b.title}</p>
                                        <p style={{ margin: "2px 0 0", fontSize: 11.5, color: MUTED }}>
                                          {b.author}{b.page_count ? ` · ${b.page_count}p` : ""}
                                        </p>
                                        {b.reason && (
                                          <p style={{ margin: "4px 0 0", fontSize: 12, color: INK, lineHeight: 1.4 }}>{b.reason}</p>
                                        )}
                                      </div>
                                    </div>
                                    {b.id && (
                                      <button
                                        type="button"
                                        disabled={alreadySaved || isSaving}
                                        onClick={() => handleAddToShelfInChat(b)}
                                        style={{
                                          width: "100%",
                                          minHeight: 34,
                                          padding: "0 10px",
                                          borderRadius: 9,
                                          borderWidth: 1,
                                          borderStyle: "solid",
                                          borderColor: alreadySaved ? "rgba(59, 89, 70, 0.35)" : "rgba(154, 91, 14, 0.35)",
                                          background: alreadySaved ? "rgba(59, 89, 70, 0.1)" : MARIGOLD_SOFT,
                                          color: alreadySaved ? SAGE : MARIGOLD,
                                          fontSize: 12,
                                          fontWeight: 700,
                                          cursor: alreadySaved || isSaving ? "default" : "pointer",
                                        }}
                                      >
                                        {alreadySaved ? "Saved to shelf ✓" : isSaving ? "Saving..." : "Add to shelf"}
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : msg.intent === "clarify" || msg.intent === "general_reading" ? (
                            <p style={{ margin: 0 }}>{msg.text}</p>
                          ) : (
                            <>
                              <p style={{ margin: 0 }}>
                                <strong style={{ color: MARIGOLD }}>
                                  {msg.mode === "word" ? "Meaning:" : "Simple meaning:"}
                                </strong>{" "}
                                {msg.text}
                              </p>
                              {msg.mode === "word" && msg.example && (
                                <p style={{ margin: "7px 0 0", fontSize: 13, color: MUTED }}>
                                  <strong>Example:</strong> {msg.example}
                                </p>
                              )}
                              {msg.showHindi && msg.hindi && (
                                <p
                                  style={{
                                    margin: "9px 0 0",
                                    paddingTop: 9,
                                    borderTopWidth: 1,
                                    borderTopStyle: "solid",
                                    borderTopColor: BORDER,
                                    fontSize: 13.5,
                                    color: INK,
                                  }}
                                >
                                  {msg.hindi}
                                </p>
                              )}
                              {msg.showKannada && msg.kannada && (
                                <p
                                  style={{
                                    margin: "9px 0 0",
                                    paddingTop: 9,
                                    borderTopWidth: 1,
                                    borderTopStyle: "solid",
                                    borderTopColor: BORDER,
                                    fontSize: 13.5,
                                    color: INK,
                                  }}
                                >
                                  {msg.kannada}
                                </p>
                              )}
                              {(msg.hindi || msg.kannada) && (
                                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 9 }}>
                                  {msg.hindi && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setAskMessages((prev) =>
                                          prev.map((m) =>
                                            m.id === msg.id ? { ...m, showHindi: !m.showHindi } : m
                                          )
                                        )
                                      }
                                      style={{
                                        padding: "4px 10px",
                                        borderRadius: 999,
                                        borderWidth: 1,
                                        borderStyle: "solid",
                                        borderColor: "rgba(154, 91, 14, 0.3)",
                                        background: MARIGOLD_SOFT,
                                        color: MARIGOLD,
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                        cursor: "pointer",
                                      }}
                                    >
                                      {msg.showHindi ? "Hide Hindi" : "Show in Hindi"}
                                    </button>
                                  )}
                                  {msg.kannada && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setAskMessages((prev) =>
                                          prev.map((m) =>
                                            m.id === msg.id ? { ...m, showKannada: !m.showKannada } : m
                                          )
                                        )
                                      }
                                      style={{
                                        padding: "4px 10px",
                                        borderRadius: 999,
                                        borderWidth: 1,
                                        borderStyle: "solid",
                                        borderColor: "rgba(154, 91, 14, 0.3)",
                                        background: MARIGOLD_SOFT,
                                        color: MARIGOLD,
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                        cursor: "pointer",
                                      }}
                                    >
                                      {msg.showKannada ? "Hide Kannada" : "Show in Kannada"}
                                    </button>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )
                    )}

                    {explainLoading && (
                      <div
                        style={{
                          alignSelf: "flex-start",
                          padding: "9px 13px",
                          borderRadius: "14px 14px 14px 4px",
                          background: PAPER,
                          borderWidth: 1,
                          borderStyle: "solid",
                          borderColor: BORDER,
                          fontSize: 13,
                          color: MUTED,
                        }}
                      >
                        Saar is thinking...
                      </div>
                    )}

                    {explainError && (
                      <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#9e2f2f" }}>
                        {explainError}
                      </p>
                    )}
                  </div>

                  {/* Sticky composer footer */}
                  <div
                    style={{
                      padding: "10px 14px max(14px, env(safe-area-inset-bottom))",
                      borderTopWidth: 1,
                      borderTopStyle: "solid",
                      borderTopColor: BORDER,
                      background: CARD,
                      flexShrink: 0,
                    }}
                  >
                    <input
                      ref={askPhotoInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const picked = e.target.files?.[0];
                        e.target.value = "";
                        if (picked) openPhotoCrop(picked, handleAskPhotoUpload, "Crop text for Saar");
                      }}
                    />
                    <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
                      <button
                        type="button"
                        disabled={askPhotoLoading || explainLoading}
                        onClick={() => askPhotoInputRef.current?.click()}
                        aria-label="Snap a book page for Saar to explain"
                        title="Snap a physical book page (max 5 scans/day)"
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 999,
                          borderWidth: 1.5,
                          borderStyle: "solid",
                          borderColor: "rgba(154, 91, 14, 0.3)",
                          background: MARIGOLD_SOFT,
                          color: MARIGOLD,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: askPhotoLoading || explainLoading ? "wait" : "pointer",
                          flexShrink: 0,
                        }}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
                          <circle cx="12" cy="13" r="3" />
                        </svg>
                      </button>
                      <textarea
                        rows={1}
                        value={sentenceInput}
                        onChange={(e) => {
                          setSentenceInput(e.target.value);
                          if (explainError) setExplainError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            handleExplainSentence();
                          }
                        }}
                        placeholder={askPhotoLoading ? "Reading page photo..." : "Type or snap a page to explain..."}
                        style={{
                          ...s.input,
                          flex: 1,
                          minHeight: 42,
                          maxHeight: 110,
                          padding: "10px 12px",
                          fontSize: 14,
                          lineHeight: 1.4,
                          resize: "none",
                        }}
                      />
                      <button
                        type="button"
                        disabled={explainLoading || askPhotoLoading || !sentenceInput.trim()}
                        onClick={() => handleExplainSentence()}
                        aria-label="Ask Saar"
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 999,
                          borderWidth: 0,
                          background: !explainLoading && !askPhotoLoading && sentenceInput.trim() ? MARIGOLD : "#cbbba5",
                          color: "#fffdf8",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: !explainLoading && !askPhotoLoading && sentenceInput.trim() ? "pointer" : "not-allowed",
                          flexShrink: 0,
                        }}
                      >
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <line x1="22" y1="2" x2="11" y2="13" />
                          <polygon points="22 2 15 22 11 13 2 9 22 2" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              </div>,
              document.body
            )}
            </section>
          );
        })()}

        {/* Q2 (step 5 of 5 — final step before Show my books) */}
        {screen === "q2" && (
          <section style={s.block}>
            <p style={s.stepLabel}>5 of 5</p>
            <h1 style={s.heading}>{QUESTIONS.putDown.prompt}</h1>
            <div style={s.options}>
              {QUESTIONS.putDown.options.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setPutDown(opt.value);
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
              <button type="button" onClick={() => setScreen("q5")} style={s.backBtn}>Back</button>
              <button type="button" onClick={() => loadPicks([])} style={{ ...s.primaryBtn, flex: 1 }}>
                Show my books
              </button>
            </div>
          </section>
        )}

        {/* Q3 (step 2 of 4) */}
        {screen === "q3" && (
          <section style={s.block}>
            <p style={s.stepLabel}>2 of 4</p>
            <h1 style={s.heading}>{QUESTIONS.want.prompt}</h1>
            <div style={s.options}>
              {QUESTIONS.want.options.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setWant(opt.value);
                    setGenres([opt.genre]);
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
              <button type="button" onClick={() => setScreen("q_kind")} style={s.backBtn}>Back</button>
              <button type="button" onClick={() => setScreen("q4")} style={{ ...s.primaryBtn, flex: 1 }}>
                Next
              </button>
            </div>
          </section>
        )}

        {/* Q4 — clean taste lookup matching reference mockup */}
        {screen === "q4" && (
          <section style={s.block}>
            <p style={s.stepLabel}>3 of 4</p>
            <h1 style={s.heading}>What have you enjoyed lately?</h1>
            <p style={{ margin: "-10px 0 14px", fontSize: 14, color: MUTED, lineHeight: 1.45 }}>
              We&apos;ll use this to understand your taste and find books you might enjoy.
            </p>
            <div style={{ position: "relative" }}>
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke={MUTED}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                style={{ position: "absolute", left: 13, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}
              >
                <circle cx="11" cy="11" r="7" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                value={enjoyed}
                onChange={(e) => {
                  const next = e.target.value;
                  setEnjoyed(next);
                  if (next.trim().toLowerCase() !== tasteLastCheckedRef.current) {
                    setTasteTag(null);
                    setTasteDistress(null);
                    setAddingTheme(false);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && enjoyed.trim()) {
                    e.preventDefault();
                    checkEnjoyedTaste(enjoyed);
                  }
                }}
                placeholder="Search a show, film, video or book"
                style={{ ...s.input, paddingLeft: 40 }}
              />
            </div>
            {tasteLoading && (
              <p style={{ margin: "8px 0 0", fontSize: 13, color: MUTED }}>
                Looking that up...
              </p>
            )}

            {tasteDistress && (
              <div style={{ ...s.card, marginTop: 14, border: "1px solid #B3261E" }}>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{tasteDistress.message}</p>
                <p style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 600 }}>
                  Emergency: {tasteDistress.emergency} · Tele-MANAS: {tasteDistress.helpline}
                </p>
              </div>
            )}

            {tasteTag && (
              <>
                {/* Matched title card */}
                <div style={{ ...s.heroCard, marginTop: 14, padding: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div
                      style={{
                        width: 48,
                        height: 64,
                        borderRadius: 10,
                        background: MARIGOLD_SOFT,
                        border: "1px solid rgba(154,91,14,0.22)",
                        display: "grid",
                        placeItems: "center",
                        flexShrink: 0,
                        fontSize: 22,
                        overflow: "hidden",
                      }}
                    >
                      {tasteTag.imageUrl ? (
                        <img
                          src={tasteTag.imageUrl}
                          alt={tasteTag.title}
                          onError={() => setTasteTag((prev) => (prev ? { ...prev, imageUrl: null } : prev))}
                          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                        />
                      ) : tasteTag.type === "series"
                        ? "📺"
                        : tasteTag.type === "film"
                          ? "🎬"
                          : tasteTag.type === "video"
                            ? "▶️"
                            : tasteTag.type === "book"
                              ? "📖"
                              : "✨"}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: INK, lineHeight: 1.25 }}>
                        {tasteTag.title}
                      </p>
                      <span
                        style={{
                          display: "inline-block",
                          marginTop: 5,
                          padding: "3px 9px",
                          borderRadius: 999,
                          background: MARIGOLD_SOFT,
                          color: MARIGOLD,
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      >
                        {tasteTag.type === "series"
                          ? "TV Series"
                          : tasteTag.type === "film"
                            ? "Film"
                            : tasteTag.type === "video"
                              ? "Video / Channel"
                              : tasteTag.type === "book"
                                ? "Book"
                                : "Unknown"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTasteEditing((v) => !v)}
                      title="Edit title or type"
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: "50%",
                        border: `1px solid ${BORDER}`,
                        background: MARIGOLD_SOFT,
                        color: MARIGOLD,
                        display: "grid",
                        placeItems: "center",
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: "pointer",
                        flexShrink: 0,
                        padding: 0,
                      }}
                    >
                      {tasteEditing ? "×" : "✓"}
                    </button>
                  </div>

                  {tasteEditing && (
                    <div style={{ marginTop: 10, display: "grid", gap: 8, paddingTop: 10, borderTop: `1px solid ${BORDER}` }}>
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
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${BORDER}` }}>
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
                </div>

                {/* Themes & story card */}
                {tasteTag.type !== "unknown" && (() => {
                  const themeChips = Array.isArray(tasteTag.themes) && tasteTag.themes.length > 0
                    ? tasteTag.themes
                    : [];
                  const vibeChips = Array.isArray(tasteTag.qualities) && tasteTag.qualities.length > 0
                    ? tasteTag.qualities.filter(
                        (q) => !themeChips.some((t) => t.toLowerCase() === q.toLowerCase())
                      )
                    : [];
                  const unselectedThemes = Array.isArray(tasteTag.unselectedThemes) ? tasteTag.unselectedThemes : [];
                  const unselectedQualities = Array.isArray(tasteTag.unselectedQualities) ? tasteTag.unselectedQualities : [];
                  const toggleTheme = (t) => {
                    const isOff = unselectedThemes.includes(t);
                    setTasteTag({
                      ...tasteTag,
                      unselectedThemes: isOff
                        ? unselectedThemes.filter((x) => x !== t)
                        : [...unselectedThemes, t],
                    });
                  };
                  const toggleQuality = (q) => {
                    const isOff = unselectedQualities.includes(q);
                    setTasteTag({
                      ...tasteTag,
                      unselectedQualities: isOff
                        ? unselectedQualities.filter((x) => x !== q)
                        : [...unselectedQualities, q],
                    });
                  };
                  const chipStyle = (selected) => ({
                    ...s.dismissBtn,
                    padding: "5px 11px",
                    fontSize: 12,
                    fontWeight: selected ? 600 : 500,
                    background: selected ? MARIGOLD_SOFT : PAPER,
                    border: `1px solid ${selected ? "rgba(154,91,14,0.32)" : BORDER}`,
                    color: selected ? INK : MUTED,
                  });
                  return (
                    <div style={{ ...s.heroCard, marginTop: 12, padding: 14 }}>
                      <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: INK }}>
                        Is this what you enjoyed about it?
                      </p>
                      <p style={{ margin: "2px 0 10px", fontSize: 12, color: MUTED }}>
                        Tap any chip to select or unselect it.
                      </p>

                      {(tasteTag.primary_genre || tasteTag.subgenre) && (
                        <p
                          style={{
                            margin: "0 0 8px",
                            padding: "8px 10px",
                            borderRadius: 10,
                            background: MARIGOLD_SOFT,
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: "rgba(154, 91, 14, 0.22)",
                            fontSize: 12.5,
                            color: INK,
                            lineHeight: 1.4,
                          }}
                        >
                          {tasteTag.primary_genre && (
                            <>
                              <span style={{ fontWeight: 700, color: MARIGOLD }}>Genre: </span>
                              {capitalizeFirst(tasteTag.primary_genre)}
                            </>
                          )}
                          {tasteTag.primary_genre && tasteTag.subgenre ? " · " : ""}
                          {tasteTag.subgenre && (
                            <>
                              <span style={{ fontWeight: 700, color: MARIGOLD }}>Sub-genre: </span>
                              {capitalizeFirst(tasteTag.subgenre)}
                            </>
                          )}
                        </p>
                      )}

                      {tasteTag.character_journey && (
                        <p
                          style={{
                            margin: "0 0 10px",
                            padding: "8px 10px",
                            borderRadius: 10,
                            background: PAPER,
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: BORDER,
                            fontSize: 12.5,
                            color: INK,
                            lineHeight: 1.4,
                          }}
                        >
                          <span style={{ fontWeight: 600, color: MARIGOLD }}>Story arc: </span>
                          {capitalizeFirst(tasteTag.character_journey)}
                        </p>
                      )}

                      <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                        {themeChips.map((t) => {
                          const selected = !unselectedThemes.includes(t);
                          return (
                            <button
                              key={`theme-${t}`}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleTheme(t)}
                              title={selected ? "Tap to unselect" : "Tap to select"}
                              style={chipStyle(selected)}
                            >
                              {capitalizeFirst(t)} {selected ? "✓" : "+"}
                            </button>
                          );
                        })}
                        {vibeChips.map((q) => {
                          const selected = !unselectedQualities.includes(q);
                          return (
                            <button
                              key={`qual-${q}`}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleQuality(q)}
                              title={selected ? "Tap to unselect" : "Tap to select"}
                              style={chipStyle(selected)}
                            >
                              {capitalizeFirst(q)} {selected ? "✓" : "+"}
                            </button>
                          );
                        })}
                      </div>

                      {addingTheme ? (
                        <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                          <input
                            type="text"
                            value={newThemeDraft}
                            onChange={(e) => setNewThemeDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && newThemeDraft.trim()) {
                                e.preventDefault();
                                const clean = capitalizeFirst(newThemeDraft.trim());
                                const existing = Array.isArray(tasteTag.themes) ? tasteTag.themes : [];
                                if (clean && !existing.some((x) => x.toLowerCase() === clean.toLowerCase())) {
                                  setTasteTag({ ...tasteTag, themes: [...existing, clean] });
                                }
                                setNewThemeDraft("");
                                setAddingTheme(false);
                              }
                            }}
                            placeholder="e.g. Women empowerment"
                            style={{ ...s.input, flex: 1, minHeight: 36, padding: "6px 10px", fontSize: 13 }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const clean = capitalizeFirst(newThemeDraft.trim());
                              const existing = Array.isArray(tasteTag.themes) ? tasteTag.themes : [];
                              if (clean && !existing.some((x) => x.toLowerCase() === clean.toLowerCase())) {
                                setTasteTag({ ...tasteTag, themes: [...existing, clean] });
                              }
                              setNewThemeDraft("");
                              setAddingTheme(false);
                            }}
                            style={{ ...s.dismissBtn, background: MARIGOLD, color: "#fff", borderColor: MARIGOLD, fontWeight: 600 }}
                          >
                            Add
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAddingTheme(true)}
                          style={{
                            ...s.dismissBtn,
                            marginTop: 10,
                            padding: "5px 12px",
                            fontSize: 12,
                            color: MUTED,
                            borderStyle: "dashed",
                          }}
                        >
                          + Add another theme
                        </button>
                      )}
                    </div>
                  );
                })()}

                {tasteTag.type === "unknown" && (
                  <div style={{ ...s.heroCard, marginTop: 12, padding: 14 }}>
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
              </>
            )}

            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("q3")} style={s.backBtn}>Back</button>
              <button type="button" onClick={() => setScreen("q5")} style={{ ...s.primaryBtn, flex: 1 }}>
                Next
              </button>
            </div>
          </section>
        )}

        {/* Q5 (step 4 of 4 — time & pace, matching restart_time, leads directly to Show my books) */}
        {screen === "q5" && (
          <section style={s.block}>
            <p style={s.stepLabel}>4 of 4 · TODAY&apos;S TIME</p>
            <h1 style={s.heading}>How much time can you realistically give reading today?</h1>
            <p style={{ margin: "-8px 0 14px", fontSize: 13.5, color: MUTED, lineHeight: 1.45 }}>
              Choose what feels manageable. You can always adjust your goal.
            </p>
            <div style={s.options}>
              {[
                { value: 5, label: "5 min", sub: "A little time" },
                { value: 15, label: "15 min", sub: "A short session" },
                { value: 30, label: "30 min", sub: "More time today" },
              ].map((opt) => {
                const selected = (dailyMinutes ?? 15) === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDailyMinutes(opt.value)}
                    style={{
                      ...s.optionBtn,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      ...(selected ? s.optionSelected : {}),
                    }}
                  >
                    <div style={{ textAlign: "left" }}>
                      <div style={{ fontWeight: 700, fontSize: 15, color: INK }}>{opt.label}</div>
                      <div style={{ fontSize: 12.5, color: MUTED, marginTop: 2 }}>{opt.sub}</div>
                    </div>
                    <span
                      aria-hidden="true"
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 999,
                        borderWidth: selected ? 6 : 1.5,
                        borderStyle: "solid",
                        borderColor: selected ? MARIGOLD : BORDER,
                        background: PAPER,
                        flexShrink: 0,
                      }}
                    />
                  </button>
                );
              })}
            </div>
            <div style={{ marginTop: 16 }}>
              <p style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 600, color: INK }}>
                Comfortable reading pace
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                {[
                  { value: "slow", label: "Slow" },
                  { value: "comfortable", label: "Comfortable" },
                  { value: "brisk", label: "Brisk" },
                ].map((p) => {
                  const active = readingPace === p.value;
                  return (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => setReadingPace(p.value)}
                      style={{
                        minHeight: 40,
                        borderRadius: 12,
                        borderWidth: 1.5,
                        borderStyle: "solid",
                        borderColor: active ? MARIGOLD : BORDER,
                        background: active ? MARIGOLD_SOFT : CARD,
                        color: active ? MARIGOLD : INK,
                        fontSize: 13.5,
                        fontWeight: active ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <p style={{ margin: "12px 0 0", fontSize: 12.5, color: MUTED, lineHeight: 1.45 }}>
              Your reading goal will consider your available time and reading pace.
            </p>
            <div style={s.footerRow}>
              <button type="button" onClick={() => setScreen("q4")} style={s.backBtn}>Back</button>
              <button
                type="button"
                onClick={() => {
                  if (dailyMinutes === null) setDailyMinutes(15);
                  loadPicks([]);
                }}
                style={{ ...s.primaryBtn, flex: 1 }}
              >
                Show my books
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
              <div style={{ ...s.heroCard, border: "1.5px solid #d99b9b", borderTop: "3.5px solid #d99b9b", background: "#fff8f6" }}>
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
                  We'd rather show fewer books than force a weak match. Try adjusting what you'd like to read.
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
                          {visiblePicks[0].matchType === "exact_match"
                            ? "Exact match"
                            : visiblePicks[0].matchType === "something_different"
                              ? "Something different"
                              : "Closely related"}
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
                    {visiblePicks[0].summary && (() => {
                      const summaryText = String(visiblePicks[0].summary).trim();
                      const isExpanded = Boolean(expandedSummaries[visiblePicks[0].id]);
                      const canExpand = summaryText.length > 140;
                      return (
                        <div style={{ marginTop: 12 }}>
                          <p
                            style={{
                              ...s.reasonText,
                              margin: 0,
                              lineHeight: 1.5,
                              ...(isExpanded
                                ? {}
                                : {
                                    display: "-webkit-box",
                                    WebkitLineClamp: 3,
                                    WebkitBoxOrient: "vertical",
                                    overflow: "hidden",
                                  }),
                            }}
                          >
                            {summaryText}
                          </p>
                          {canExpand && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSummaries((prev) => ({
                                  ...prev,
                                  [visiblePicks[0].id]: !isExpanded,
                                }))
                              }
                              style={{
                                marginTop: 4,
                                padding: 0,
                                borderWidth: 0,
                                background: "transparent",
                                color: MARIGOLD,
                                fontSize: 12.5,
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              {isExpanded ? "Show less" : "Read more"}
                            </button>
                          )}
                        </div>
                      );
                    })()}
                    {visiblePicks[0].reason && (
                      <div
                        style={{
                          marginTop: 10,
                          padding: "10px 12px",
                          borderRadius: 12,
                          background: MARIGOLD_SOFT,
                          borderWidth: 1,
                          borderStyle: "solid",
                          borderColor: "rgba(154, 91, 14, 0.2)",
                        }}
                      >
                        <p style={{ margin: 0, fontSize: 11.5, fontWeight: 700, color: MARIGOLD, letterSpacing: "0.02em" }}>
                          Why we picked this
                        </p>
                        <p style={{ margin: "4px 0 0", fontSize: 13, lineHeight: 1.45, color: INK }}>
                          {visiblePicks[0].reason}
                        </p>
                      </div>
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
                      <span style={s.dismissLabel}>Not for me</span>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, width: "100%" }}>
                        <button type="button" onClick={() => markNotForMe(visiblePicks[0].id, "too_long")} style={{ ...s.dismissBtn, textAlign: "center", whiteSpace: "nowrap", padding: "4px 6px" }}>Too long</button>
                        <button type="button" onClick={() => markNotForMe(visiblePicks[0].id, "not_my_mood")} style={{ ...s.dismissBtn, textAlign: "center", whiteSpace: "nowrap", padding: "4px 6px" }}>Not my mood</button>
                        <button type="button" onClick={() => markNotForMe(visiblePicks[0].id, "already_tried")} style={{ ...s.dismissBtn, textAlign: "center", whiteSpace: "nowrap", padding: "4px 6px" }}>Already tried</button>
                      </div>
                    </div>
                  </article>
                )}

                {visiblePicks.length > 1 && (
                  <div style={{ marginTop: 18 }}>
                    <p style={s.subLabel}>
                      {visiblePicks.length === 2 ? "1 more option" : "2 more options"}
                    </p>
                    <div style={{ display: "grid", gap: 12 }}>
                      {visiblePicks.slice(1, 3).map((book) => {
                        const summaryText = String(book.summary || "").trim();
                        const isExpanded = Boolean(expandedSummaries[book.id]);
                        const canExpand = summaryText.length > 120;
                        return (
                          <article key={book.id} style={{ ...s.otherCard, padding: 14 }}>
                            <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                              <BookCover book={book} width={58} height={86} />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <span style={s.mainTag}>
                                  {book.matchType === "exact_match"
                                    ? "Exact match"
                                    : book.matchType === "something_different"
                                      ? "Something different"
                                      : "Closely related"}
                                </span>
                                <h3 style={{ margin: "6px 0 0", fontSize: 16, lineHeight: 1.25, color: INK }}>
                                  {book.title}
                                </h3>
                                <p style={{ margin: "4px 0 0", fontSize: 13, color: MUTED, fontVariantNumeric: "tabular-nums" }}>
                                  {book.author}{book.page_count ? ` · ${book.page_count}p` : ""}
                                </p>
                              </div>
                            </div>
                            {summaryText && (
                              <div style={{ marginTop: 11 }}>
                                <p
                                  style={{
                                    ...s.reasonText,
                                    margin: 0,
                                    fontSize: 13.5,
                                    lineHeight: 1.48,
                                    color: INK,
                                    ...(isExpanded
                                      ? {}
                                      : {
                                          display: "-webkit-box",
                                          WebkitLineClamp: 3,
                                          WebkitBoxOrient: "vertical",
                                          overflow: "hidden",
                                        }),
                                  }}
                                >
                                  {summaryText}
                                </p>
                                {canExpand && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedSummaries((prev) => ({
                                        ...prev,
                                        [book.id]: !isExpanded,
                                      }))
                                    }
                                    style={{
                                      marginTop: 4,
                                      padding: 0,
                                      borderWidth: 0,
                                      background: "transparent",
                                      color: MARIGOLD,
                                      fontSize: 12.5,
                                      fontWeight: 600,
                                      cursor: "pointer",
                                    }}
                                  >
                                    {isExpanded ? "Show less" : "Read more"}
                                  </button>
                                )}
                              </div>
                            )}
                            {book.reason && (
                              <div
                                style={{
                                  marginTop: 10,
                                  padding: "9px 11px",
                                  borderRadius: 11,
                                  background: PAPER,
                                  borderWidth: 1,
                                  borderStyle: "solid",
                                  borderColor: BORDER,
                                }}
                              >
                                <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: MARIGOLD, letterSpacing: "0.02em" }}>
                                  Why we picked this
                                </p>
                                <p style={{ margin: "3px 0 0", fontSize: 12.5, lineHeight: 1.45, color: MUTED }}>
                                  {book.reason}
                                </p>
                              </div>
                            )}
                            {book.content_note && (
                              <span style={s.noteBadge}>Content note: {book.content_note}</span>
                            )}
                            <button
                              type="button"
                              disabled={savingId === book.id}
                              onClick={() => handleAddToShelf(book)}
                              style={{ ...s.optionBtn, width: "100%", marginTop: 12, minHeight: 44, padding: "10px 14px", fontSize: 14, textAlign: "center", fontWeight: 600 }}
                            >
                              {isOnShelf(book.id) ? "On my shelf — Open Home" : "Add to my shelf"}
                            </button>
                            <div style={s.dismissRow}>
                              <span style={s.dismissLabel}>Not for me</span>
                              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, width: "100%" }}>
                                <button type="button" onClick={() => markNotForMe(book.id, "too_long")} style={{ ...s.dismissBtn, textAlign: "center", whiteSpace: "nowrap", padding: "4px 6px" }}>Too long</button>
                                <button type="button" onClick={() => markNotForMe(book.id, "not_my_mood")} style={{ ...s.dismissBtn, textAlign: "center", whiteSpace: "nowrap", padding: "4px 6px" }}>Not my mood</button>
                                <button type="button" onClick={() => markNotForMe(book.id, "already_tried")} style={{ ...s.dismissBtn, textAlign: "center", whiteSpace: "nowrap", padding: "4px 6px" }}>Already tried</button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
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

        {/* Material Design 3 Expressive Bottom Navigation Bar */}
        {["home", "library", "saved", "profile"].includes(screen) && (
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
        {piiPopupMessage && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="saar-pii-title"
            onClick={() => setPiiPopupMessage(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(46, 33, 18, 0.42)",
              zIndex: 9999,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 20,
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "100%",
                maxWidth: 344,
                background: CARD,
                borderRadius: 20,
                borderWidth: 1.5,
                borderStyle: "solid",
                borderColor: "rgba(154, 91, 14, 0.25)",
                padding: "24px 22px 20px",
                boxShadow: "0 20px 44px rgba(46, 33, 18, 0.24)",
                textAlign: "center",
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 999,
                  background: MARIGOLD_SOFT,
                  borderWidth: 1,
                  borderStyle: "solid",
                  borderColor: "rgba(154, 91, 14, 0.22)",
                  color: MARIGOLD,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 12,
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              </div>
              <h2
                id="saar-pii-title"
                style={{
                  margin: "0 0 6px",
                  fontFamily: "var(--font-lora), Georgia, serif",
                  fontSize: 19,
                  fontWeight: 700,
                  color: INK,
                  lineHeight: 1.3,
                }}
              >
                Personal details aren&apos;t allowed
              </h2>
              <p style={{ margin: "0 0 12px", fontSize: 13.5, lineHeight: 1.45, color: MUTED }}>
                For your privacy, please don&apos;t share:
              </p>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  gap: 6,
                  marginBottom: 14,
                }}
              >
                {["PAN", "Aadhaar", "Phone", "Email", "Passwords", "ID photos"].map((label) => (
                  <span
                    key={label}
                    style={{
                      padding: "4px 10px",
                      borderRadius: 999,
                      background: PAPER,
                      borderWidth: 1,
                      borderStyle: "solid",
                      borderColor: BORDER,
                      fontSize: 12,
                      fontWeight: 600,
                      color: INK,
                    }}
                  >
                    {label}
                  </span>
                ))}
              </div>
              <p
                style={{
                  margin: "0 0 18px",
                  padding: "10px 12px",
                  borderRadius: 12,
                  background: MARIGOLD_SOFT,
                  fontSize: 12.5,
                  lineHeight: 1.45,
                  color: INK,
                }}
              >
                Ask Saar is only for explaining words, lines, and pages from your book.
              </p>
              <button
                type="button"
                onClick={() => setPiiPopupMessage(null)}
                style={{ ...s.primaryBtn, width: "100%", minHeight: 44, fontSize: 14.5, fontWeight: 700 }}
              >
                Got it
              </button>
            </div>
          </div>
        )}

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
        {cropDraft && (
          <PhotoCropModal
            file={cropDraft.file}
            label={cropDraft.label}
            onCancel={() => {
              cropConfirmRef.current = null;
              setCropDraft(null);
            }}
            onConfirm={(finalFile) => {
              const fn = cropConfirmRef.current;
              cropConfirmRef.current = null;
              setCropDraft(null);
              if (typeof fn === "function") fn(finalFile);
            }}
          />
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
    fontFamily: "var(--font-sans), system-ui, -apple-system, sans-serif",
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
  heading: { margin: "0 0 18px", fontSize: 25, lineHeight: 1.24, fontWeight: 600, color: INK, fontFamily: "var(--font-lora), Georgia, serif" },
  options: { display: "grid", gap: 12 },
  optionBtn: {
    minHeight: 56,
    textAlign: "left",
    padding: "14px 18px",
    borderRadius: 15,
    borderWidth: 1.5,
    borderStyle: "solid",
    borderColor: BORDER,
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
    borderWidth: 1.5,
    borderStyle: "solid",
    borderColor: BORDER,
    background: CARD,
    color: INK,
    fontSize: 16,
    boxSizing: "border-box",
    boxShadow: "inset 0 1px 2px rgba(46, 33, 18, 0.04)",
  },
  footerRow: { display: "flex", alignItems: "center", gap: 12, marginTop: 22 },
  backBtn: {
    minHeight: 50,
    padding: "0 16px",
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: "solid",
    borderColor: BORDER,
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
    flexDirection: "column",
    alignItems: "stretch",
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTop: `1px solid ${BORDER}`,
  },
  dismissLabel: { fontSize: 12, color: MUTED, fontWeight: 500 },
  dismissBtn: {
    minHeight: 34,
    padding: "4px 10px",
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: BORDER,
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
