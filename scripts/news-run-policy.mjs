import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const HOUR = 60 * 60_000;
const PRIMARY_OFFSET = 17 * 60_000;
const MAX_HOURLY_AGE = 75 * 60_000;
const HOURLY_CATEGORIES = ["domestic", "overseas"];
const ACTIVE_STATUSES = new Set(["queued", "in_progress", "pending", "requested", "waiting"]);
const MAIN = "main";
const FULL_CRON = "17 2,20 * * *";
const COLLECT_WORKFLOW = "collect-news.yml";

export function collectionSlot(now = Date.now()) {
  return Math.floor((now - PRIMARY_OFFSET) / HOUR) * HOUR + PRIMARY_OFFSET;
}

export function recoveryTitle(slot) {
  return `Collect BNCP News (hourly recovery ${new Date(slot).toISOString()})`;
}

export function hasHourlyUpdate(index, slot, now) {
  return HOURLY_CATEGORIES.every((category) => {
    const timestamp = Date.parse(index?.categories?.[category]?.generatedAt || "");
    return timestamp >= slot && timestamp <= now;
  });
}

export function collectionPlan({ event, schedule, inputMode, recoverySlot, index, now = Date.now() }) {
  let slot = collectionSlot(now);
  if (event === "push") {
    if (hasHourlyUpdate(index, now - MAX_HOURLY_AGE, now)) return { run: false, reason: "Independent heartbeat found fresh data." };
    const fullFeeds = ["weeklyContext", "politicalActors"];
    const fullDue = fullFeeds.some(category => {
      const time = Date.parse(index?.categories?.[category]?.generatedAt || "");
      return !Number.isFinite(time) || now - time >= 12 * HOUR;
    });
    return { run: true, mode: fullDue ? "full" : "hourly" };
  } else if (event === "workflow_dispatch" && recoverySlot) {
    const requestedSlot = Date.parse(recoverySlot);
    if (inputMode !== "hourly" || !Number.isFinite(requestedSlot) ||
        requestedSlot > slot || collectionSlot(requestedSlot) !== requestedSlot ||
        new Date(requestedSlot).toISOString() !== recoverySlot) {
      return { run: false, reason: "Invalid hourly recovery slot." };
    }
    // A queued recovery can start after the hour rolls over. Recheck the
    // original slot so a later successful collection supersedes it.
    slot = requestedSlot;
  } else if (event === "workflow_dispatch") {
    if (inputMode !== "full" && inputMode !== "hourly") throw new Error("Unexpected manual collection mode.");
    return { run: true, mode: inputMode };
  } else if (event === "schedule" && schedule === FULL_CRON) {
    return { run: true, mode: "full" };
  } else if (event !== "schedule") {
    throw new Error("Unexpected event for news collection.");
  }

  if (hasHourlyUpdate(index, slot, now)) {
    return { run: false, reason: "Both hourly categories have already been collected for this slot." };
  }
  return { run: true, mode: "hourly" };
}

export async function recoverHourly({ index, now = Date.now(), listRuns, dispatch }) {
  const slot = collectionSlot(now);
  // GitHub can deliver the :47 event in another hour. Measure age rather
  // than assuming its arrival minute identifies the original cron slot.
  if (hasHourlyUpdate(index, now - MAX_HOURLY_AGE, now)) return "Both hourly categories are already up to date.";

  const runs = await listRuns();
  if (!Array.isArray(runs)) throw new Error("Unable to verify active collection runs.");
  if (runs.some((run) => ACTIVE_STATUSES.has(run.status))) return "A collection run is already queued or active.";
  if (runs.some((run) => run.display_title === recoveryTitle(slot))) return "Recovery already attempted for this slot.";

  await dispatch(new Date(slot).toISOString());
  return "Dispatched one incremental domestic/Iraq recovery.";
}

export function collectionIssues(index) {
  if (!index?.generatedAt || !index.categories) throw new Error("Missing collection results.");
  const issues = [];
  for (const [category, result] of Object.entries(index.categories)) {
    if (result.generatedAt !== index.generatedAt) continue;
    const { incremental = {}, sourceHealth = {}, apiError, status } = result;
    const pending = Number(result.pending ?? incremental.pending ?? 0);
    const deferred = Number(incremental.deferred || 0);
    const failed = Number(incremental.failed || 0);
    const rssFailed = Number(sourceHealth.rssFailed || 0);
    const sourceFailed = Number(sourceHealth.sourceFailed || 0);
    const actionable = Boolean(apiError || failed || rssFailed || sourceFailed || pending > deferred || (status === "partial" && !deferred));
    if (deferred) issues.push({ category, level: "warning", message: `${deferred} articles deferred by the existing batch cap.` });
    if (actionable) {
      const apiCode = String(apiError || "").replace(/[^\w.-]/g, "").slice(0, 80) || "none";
      issues.push({ category, level: "error", message: `Unresolved collection issue: failed=${failed}, pending=${pending}, deferred=${deferred}, rssFailed=${rssFailed}, sourceFailed=${sourceFailed}, api=${apiCode}.` });
    }
  }
  return issues;
}

function readIndex(path = "data/news-index.json") {
  return JSON.parse(readFileSync(path, "utf8"));
}

async function githubRequest(path, init = {}) {
  const repository = process.env.GITHUB_REPOSITORY;
  const token = process.env.GH_TOKEN;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository || "") || !token) throw new Error("Missing GitHub recovery configuration.");
  const response = await fetch(`${process.env.GITHUB_API_URL || "https://api.github.com"}/repos/${repository}/actions/workflows/${COLLECT_WORKFLOW}${path}`, {
    ...init,
    signal: AbortSignal.timeout(15_000),
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-GitHub-Api-Version": "2022-11-28" }
  });
  if (!response.ok) throw new Error(`GitHub collection workflow request failed: HTTP ${response.status}.`);
  return response;
}

async function main(command) {
  if (command === "plan") {
    const { run, mode = "", reason } = collectionPlan({
      event: process.env.GITHUB_EVENT_NAME,
      schedule: process.env.NEWS_SCHEDULE,
      inputMode: process.env.NEWS_INPUT_MODE,
      recoverySlot: process.env.NEWS_RECOVERY_SLOT,
      index: readIndex()
    });
    appendFileSync(process.env.GITHUB_OUTPUT, `run=${run}\nmode=${mode}\n`);
    if (reason) console.log(reason);
  } else if (command === "recover") {
    const result = await recoverHourly({
      index: readIndex(0),
      listRuns: async () => {
        const response = await githubRequest(`/runs?branch=${MAIN}&per_page=100`);
        return (await response.json()).workflow_runs;
      },
      dispatch: (recovery_slot) => githubRequest("/dispatches", {
        method: "POST",
        body: JSON.stringify({ ref: MAIN, inputs: { mode: "hourly", recovery_slot } })
      })
    });
    console.log(result);
  } else if (command === "report") {
    const issues = collectionIssues(readIndex());
    for (const { category, level, message } of issues) console.log(`::${level}::${category}: ${message}`);
    if (issues.some(({ level }) => level === "error")) process.exitCode = 1;
  } else {
    throw new Error("Expected plan, recover, or report.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv[2]);
}
