"use client";

import { useState } from "react";
import { TEMPLATES } from "../lib/templates.mjs";

export default function HomePage() {
  const [lang, setLang] = useState("en");
  const [barriers, setBarriers] = useState([]);
  const [minutes, setMinutes] = useState(15);
  const t = TEMPLATES[lang];

  function toggleBarrier(id) {
    setBarriers((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  return (
    <main style={{ maxWidth: 420, margin: "0 auto", padding: 20, fontFamily: "system-ui, sans-serif" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 28 }}>{t.appName}</h1>
          <p style={{ margin: "4px 0 0", color: "#555", fontSize: 14 }}>{t.tagline}</p>
        </div>
        <button
          type="button"
          onClick={() => setLang(lang === "en" ? "hi" : "en")}
          style={{ padding: "6px 12px", borderRadius: 999, border: "1px solid #ccc", background: "#fff" }}
        >
          {lang === "en" ? "हिंदी" : "EN"}
        </button>
      </header>

      <section style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 18, marginBottom: 12 }}>{t.onboarding.barrierTitle}</h2>
        <div style={{ display: "grid", gap: 8 }}>
          {t.onboarding.barriers.map((b) => {
            const active = barriers.includes(b.id);
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => toggleBarrier(b.id)}
                style={{
                  textAlign: "left",
                  padding: "12px 14px",
                  borderRadius: 12,
                  border: active ? "2px solid #111" : "1px solid #ddd",
                  background: active ? "#f5f5f5" : "#fff",
                }}
              >
                {b.label}
              </button>
            );
          })}
        </div>
      </section>

      <section style={{ marginBottom: 24 }}>
        <label style={{ display: "block", fontSize: 15, marginBottom: 8 }}>
          {t.onboarding.dailyMinutesLabel} <strong>{minutes} min</strong>
        </label>
        <input
          type="range"
          min={5}
          max={60}
          step={5}
          value={minutes}
          onChange={(e) => setMinutes(Number(e.target.value))}
          style={{ width: "100%" }}
        />
      </section>

      <button
        type="button"
        style={{
          width: "100%",
          padding: "14px",
          borderRadius: 12,
          border: "none",
          background: "#111",
          color: "#fff",
          fontSize: 16,
        }}
      >
        {t.onboarding.submit}
      </button>
    </main>
  );
}
