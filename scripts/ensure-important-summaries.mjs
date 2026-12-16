#!/usr/bin/env node
/** Preserve article facts without padding summaries with analysis. */

import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, "data");

const TARGET_FILES = (process.env.IMPORTANT_SUMMARY_FILES || "domestic-news.json,overseas-news.json")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);

function cleanLine(value = "") {
  return String(value || "")
    .replace(/^[-*·•▶☞\s]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function ensurePeriod(value = "") {
  const text = cleanLine(value);
  if (!text) return "";
  return /[.!?。다임됨함음요필요확인점검전망]$/.test(text) ? text : `${text}.`;
}

function normalizeKey(value = "") {
  return cleanLine(value).replace(/[.。!?]/g, "").toLowerCase();
}

function uniqueLines(lines = []) {
  const seen = new Set();
  const result = [];

  for (const raw of lines) {
    const line = ensurePeriod(raw);
    if (!line) continue;
    const key = normalizeKey(line);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(line);
  }

  return result;
}

function splitLines(value = "") {
  return String(value || "")
    .split(/\n+|(?<=다\.)\s+|(?<=임\.)\s+|(?<=됨\.)\s+|(?<=함\.)\s+|(?<=필요\.)\s+|(?<=전망\.)\s+/)
    .map(cleanLine)
    .filter(Boolean);
}

export function buildImportantSummary(item = {}) {
  // Remove only exact analysis-field sentences previously appended to summaries.
  // Do not remove words such as "전망" globally: they can be attributed source facts.
  const analysis = new Set([
    ...splitLines(item.weeklySignal || ""),
    ...splitLines(item.possibleImpact || ""),
    ...splitLines(item.reportImplication || "")
  ].map(normalizeKey));
  return uniqueLines(splitLines(item.summaryKo || ""))
    .filter(line => !analysis.has(normalizeKey(line)))
    .join("\n");
}

async function processFile(filename) {
  const filePath = path.join(DATA_DIR, filename);

  try {
    await fs.access(filePath);
  } catch {
    return { filename, skipped: true, reason: "missing" };
  }

  const data = JSON.parse(await fs.readFile(filePath, "utf8"));
  if (!Array.isArray(data.articles)) return { filename, skipped: true, reason: "no articles" };

  let changed = 0;
  const articles = data.articles.map((item) => {
    if (data.incremental && item.aiProcessedAt !== data.generatedAt) return item;
    const nextSummary = buildImportantSummary(item);
    // Keep a summary if all its lines were also stored as analysis; a fresh
    // source-based translation is needed rather than publishing an empty card.
    if (!nextSummary || nextSummary === String(item.summaryKo || "")) return item;

    changed += 1;
    return {
      ...item,
      summaryKo: nextSummary,
      aiSummaryVersion: `${item.aiSummaryVersion || "existing"}+facts-only-v1`
    };
  });

  if (!changed) return { filename, changed: 0, count: data.articles.length };

  const next = {
    ...data,
    importantSummaryRule: "Only source-summary facts; no analysis fields or minimum-line padding",
    articles
  };

  if (next.postprocess && typeof next.postprocess === "object") {
    next.postprocess = {
      ...next.postprocess,
      importantSummaryGuard: "No analysis fields or minimum-line padding",
      importantSummaryGuardAt: new Date().toISOString()
    };
  }

  await fs.writeFile(filePath, JSON.stringify(next, null, 2) + "\n", "utf8");
  return { filename, changed, count: articles.length };
}

async function main() {
  const results = [];
  for (const filename of TARGET_FILES) {
    results.push(await processFile(filename));
  }
  console.log(`[ensure-important-summaries] ${JSON.stringify(results)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) main().catch((err) => {
  console.error(err);
  process.exit(1);
});
