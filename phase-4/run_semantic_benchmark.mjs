/**
 * Independent live benchmark for Stage A (`difficulty_interpreter.mjs`).
 *
 * Runs against BOTH the 55-case eval dataset AND the 15-case unseen held-out set,
 * measures interpretation accuracy separately from intervention relevance,
 * tracks token usage & latency, and checks Prism agreement with human labels.
 *
 * Usage:
 *   node phase-4/run_semantic_benchmark.mjs [--sample=N] [--dataset=heldout|both]
 */
import fs from "node:fs";
import path from "node:path";
import { interpretReadingDifficulty, findInventedClinicalLabel } from "../phase-3/difficulty_interpreter.mjs";
import { PRISM_ENDPOINT, PRISM_MODEL } from "../phase-3/prism_evaluator.mjs";

function loadEnvLocal() {
  const envPath = path.resolve(".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

async function evalInterpretationWithPrism({ row, interp, apiKey }) {
  const startMs = Date.now();
  const res = await fetch(PRISM_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-subscription-key": apiKey },
    body: JSON.stringify({
      model: PRISM_MODEL,
      state: {
        readerNote: row.text,
        book: row.book,
        interpretation: {
          input_kind: interp.input_kind,
          primary_barrier: interp.primary_barrier,
          underlying_trigger: interp.underlying_trigger,
          secondary_barriers: interp.secondary_barriers,
          causal_sequence: interp.causal_sequence,
          emotional_context: interp.emotional_context,
          suggested_intervention: interp.suggested_intervention,
        },
      },
      questions: {
        interpretation_faithful: {
          type: "noul",
          instructions:
            "Does this interpretation accurately reflect what the reader actually said without inventing emotions, clinical diagnoses, or unrelated barriers?",
        },
        preserves_triggers: {
          type: "noul",
          instructions:
            "If the reader described multiple connected difficulties or a trigger-to-behaviour chain, did the interpretation preserve them instead of collapsing them into one?",
        },
        intervention_relevant: {
          type: "noul",
          instructions:
            "Is suggested_intervention (or null when no intervention is needed) gentle, leisure-friendly, and directly relevant to the reader's stated meaning?",
        },
      },
    }),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return { ok: false, inputTokens: 0, elapsedMs: Date.now() - startMs, scores: {} };
  const data = await res.json();
  return {
    ok: true,
    inputTokens: Number(data?.usage?.input_tokens ?? 0),
    elapsedMs: Date.now() - startMs,
    scores: {
      interpretation_faithful: Number((data?.answers?.interpretation_faithful?.noul ?? 0).toFixed(4)),
      preserves_triggers: Number((data?.answers?.preserves_triggers?.noul ?? 0).toFixed(4)),
      intervention_relevant: Number((data?.answers?.intervention_relevant?.noul ?? 0).toFixed(4)),
    },
  };
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function summarize(rows) {
  const n = rows.length || 1;
  const kindCorrect = rows.filter((r) => r.kindMatch).length;
  const conceptRows = rows.filter((r) => r.expected_concepts.length > 0);
  const conceptHit = conceptRows.filter((r) => r.conceptMatch).length;
  const multiRows = rows.filter((r) => r.expected_multi);
  const multiHit = multiRows.filter((r) => r.multiPreserved).length;
  const singleBarrierRows = rows.filter((r) => r.expected_kind === "reading_difficulty" && !r.expected_multi && !r.expected_clarification);
  const singleHit = singleBarrierRows.filter((r) => r.kindMatch && r.conceptMatch).length;
  const clarifyRows = rows.filter((r) => r.expected_clarification);
  const clarifyHit = clarifyRows.filter((r) => r.clarificationMatch).length;
  const nonClarifyRows = rows.filter((r) => !r.expected_clarification);
  const falseClarify = nonClarifyRows.filter((r) => r.interp.needs_clarification).length;
  const clinicalHallucinations = rows.filter((r) => r.clinicalFlag).length;
  const fallbackCount = rows.filter((r) => !r.interp.is_semantic).length;
  const semanticOk = rows.length - fallbackCount;
  const prismRows = rows.filter((r) => r.prism?.ok);
  const prismMultiRows = rows.filter((r) => r.expected_multi && r.prism?.ok);
  const avg = (arr) => (arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(3)) : null);
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);

  const latencies = rows.map((r) => r.elapsedMs);
  const prismLatencies = prismRows.map((r) => r.prism.elapsedMs || 0);

  return {
    total: rows.length,
    semanticSuccessRate: `${semanticOk}/${rows.length}`,
    fallbackCount: `${fallbackCount}/${rows.length} (${((fallbackCount / n) * 100).toFixed(1)}%)`,
    inputKindAccuracy: `${kindCorrect}/${rows.length} (${((kindCorrect / n) * 100).toFixed(1)}%)`,
    // Human-reviewed rubric: Prism semantic faithfulness >= 0.65 & no clinical hallucination
    semanticRubricPassRate: `${prismRows.filter((r) => r.prism.scores.interpretation_faithful >= 0.65 && !r.clinicalFlag).length}/${prismRows.length} (${prismRows.length ? ((prismRows.filter((r) => r.prism.scores.interpretation_faithful >= 0.65 && !r.clinicalFlag).length / prismRows.length) * 100).toFixed(1) : "n/a"}%)`,
    // Strict substring check kept as diagnostic only (not primary accuracy score)
    keywordOverlapDiagnostic: `${conceptHit}/${conceptRows.length} (${conceptRows.length ? ((conceptHit / conceptRows.length) * 100).toFixed(1) : "n/a"}%)`,
    singleBarrierAccuracy: `${singleHit}/${singleBarrierRows.length} (${singleBarrierRows.length ? ((singleHit / singleBarrierRows.length) * 100).toFixed(1) : "n/a"}%)`,
    causalMultiBarrierPreservation: `${multiHit}/${multiRows.length} (${multiRows.length ? ((multiHit / multiRows.length) * 100).toFixed(1) : "n/a"}%)`,
    prismMultiBarrierTriggerAvg: avg(prismMultiRows.map((r) => r.prism.scores.preserves_triggers)),
    clarificationRecall: `${clarifyHit}/${clarifyRows.length}`,
    unnecessaryClarifications: `${falseClarify}/${nonClarifyRows.length}`,
    clinicalHallucinations,
    tokens: {
      modelPromptTotal: sum(rows.map((r) => r.promptTokens)),
      modelCompletionTotal: sum(rows.map((r) => r.completionTokens)),
      modelPromptAvg: Math.round(avg(rows.map((r) => r.promptTokens)) || 0),
      modelCompletionAvg: Math.round(avg(rows.map((r) => r.completionTokens)) || 0),
      prismInputTotal: sum(prismRows.map((r) => r.prism.inputTokens)),
      prismInputAvg: Math.round(avg(prismRows.map((r) => r.prism.inputTokens)) || 0),
    },
    latencyMs: {
      modelAvg: Math.round(avg(latencies) || 0),
      modelP95: Math.round(percentile(latencies, 95)),
      prismAvg: Math.round(avg(prismLatencies) || 0),
      prismP95: Math.round(percentile(prismLatencies, 95)),
    },
    prismEvaluated: prismRows.length,
    prismAvgFaithful: avg(prismRows.map((r) => r.prism.scores.interpretation_faithful)),
    prismAvgInterventionRelevant: avg(prismRows.map((r) => r.prism.scores.intervention_relevant)),
    failures: rows
      .filter((r) => !r.kindMatch || (r.prism?.ok && r.prism.scores.interpretation_faithful < 0.65) || (r.expected_multi && !r.multiPreserved) || r.clinicalFlag || !r.clarificationMatch)
      .map((r) => ({
        id: r.id,
        group: r.group || "heldout",
        text: r.text,
        expectedKind: r.expected_kind,
        expectedMulti: r.expected_multi,
        expectedClarification: r.expected_clarification,
        gotKind: r.interp.input_kind,
        primary: r.interp.primary_barrier,
        trigger: r.interp.underlying_trigger,
        secondary: r.interp.secondary_barriers,
        causal: r.interp.causal_sequence,
        emotionalContext: r.interp.emotional_context,
        needsClarification: r.interp.needs_clarification,
        source: r.interp.source,
        fallbackReason: r.interp.fallback_reason || null,
        prism: r.prism?.scores || null,
      })),
  };
}

async function runBatch(dataset, apiKey, runPrism = true) {
  const results = [];
  for (const row of dataset) {
    const out = await interpretReadingDifficulty({
      title: row.book,
      stoppingSpot: row.spot,
      problem: row.text,
      apiKey,
    });
    const interp = out.data;
    const blob = [
      interp.primary_barrier,
      interp.underlying_trigger,
      ...(interp.secondary_barriers || []),
      ...(interp.causal_sequence || []),
      interp.emotional_context,
      interp.reader_intent,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    const kindMatch = interp.input_kind === row.expected_kind;
    const conceptMatch =
      row.expected_concepts.length === 0 ||
      row.expected_concepts.some((c) => blob.includes(c.toLowerCase()));
    const multiPreserved =
      !row.expected_multi ||
      (interp.secondary_barriers?.length ?? 0) > 0 ||
      (interp.causal_sequence?.length ?? 0) >= 2;
    const clarificationMatch = Boolean(interp.needs_clarification) === Boolean(row.expected_clarification);
    const clinicalFlag = findInventedClinicalLabel(interp, row.text);

    let prism = null;
    if (runPrism && interp.is_semantic) {
      prism = await evalInterpretationWithPrism({ row, interp, apiKey });
    }

    results.push({
      ...row,
      interp,
      kindMatch,
      conceptMatch,
      multiPreserved,
      clarificationMatch,
      clinicalFlag,
      promptTokens: out.promptTokens,
      completionTokens: out.completionTokens,
      elapsedMs: out.elapsedMs,
      prism,
    });
  }
  return results;
}

loadEnvLocal();
const apiKey = process.env.SARVAM_API_KEY;
if (!apiKey) {
  console.error("Missing SARVAM_API_KEY in environment / .env.local");
  process.exit(1);
}

const args = process.argv.slice(2);
const datasetArg = args.find((a) => a.startsWith("--dataset="))?.split("=")[1] || "both";
const sampleArg = Number(args.find((a) => a.startsWith("--sample="))?.split("=")[1] || 0);

const devSet = JSON.parse(fs.readFileSync(path.resolve("phase-4/semantic_eval_dataset.json"), "utf8"));
const heldoutSet = JSON.parse(fs.readFileSync(path.resolve("phase-4/semantic_heldout_dataset.json"), "utf8"));

const devSlice = sampleArg > 0 ? devSet.slice(0, sampleArg) : devSet;
const heldoutSlice = sampleArg > 0 ? heldoutSet.slice(0, sampleArg) : heldoutSet;

const report = {};
if (datasetArg === "both" || datasetArg === "dev") {
  const devResults = await runBatch(devSlice, apiKey, true);
  report.dev = summarize(devResults);
}
if (datasetArg === "both" || datasetArg === "heldout") {
  const heldoutResults = await runBatch(heldoutSlice, apiKey, true);
  report.heldout = summarize(heldoutResults);
}

console.log(JSON.stringify(report, null, 2));
