import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const COLLECT = "Collect BNCP News";
const COM = "COM Activities Update";
const SAVED = "Commit updated news data";
const REPORT = "Report collection issues after preserving data";

export function publishedWithReportFailure(jobs) {
  return Array.isArray(jobs) && jobs.some(job => {
    if (job?.name !== "collect-news" || job.status !== "completed" || job.conclusion !== "failure" || !Array.isArray(job.steps)) return false;
    const commit = job.steps.find(step => step.name === SAVED);
    const report = job.steps.find(step => step.name === REPORT);
    return commit?.status === "completed" && commit.conclusion === "success" &&
      report?.status === "completed" && report.conclusion === "failure" &&
      Number.isInteger(commit.number) && Number.isInteger(report.number) && commit.number < report.number;
  });
}

export async function shouldSendPush({ event, run, repository, listJobs }) {
  if (event === "schedule" || event === "workflow_dispatch") return true;
  if (event !== "workflow_run" || !repository || run?.head_branch !== "main" ||
      run.head_repository?.full_name !== repository || ![COLLECT, COM].includes(run.name)) return false;
  if (run.conclusion === "success") return true;
  if (run.name !== COLLECT || run.conclusion !== "failure") return false;
  if (!Number.isSafeInteger(run.id) || run.id <= 0 ||
      !Number.isSafeInteger(run.run_attempt) || run.run_attempt <= 0) return false;
  return publishedWithReportFailure(await listJobs(run.id, run.run_attempt));
}

async function main() {
  const event = process.env.GITHUB_EVENT_NAME;
  const repository = process.env.GITHUB_REPOSITORY;
  const run = event === "workflow_run"
    ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")).workflow_run
    : undefined;
  const allowed = await shouldSendPush({ event, run, repository, listJobs: async (id, attempt) => {
    const token = process.env.GH_TOKEN;
    if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repository || "")) throw new Error("Missing GitHub job verification configuration.");
    const base = process.env.GITHUB_API_URL || "https://api.github.com";
    const response = await fetch(base + "/repos/" + repository + "/actions/runs/" + id + "/attempts/" + attempt + "/jobs?per_page=100", {
      headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error("Could not verify the upstream collection job (HTTP " + response.status + ").");
    const payload = await response.json();
    if (!Array.isArray(payload.jobs)) throw new Error("Upstream job verification returned no jobs list.");
    return payload.jobs;
  }});
  appendFileSync(process.env.GITHUB_OUTPUT, "send=" + allowed + "\n");
  console.log(allowed ? "Publication is eligible for the existing deduplicated push sender." : "Skipping push: no eligible upstream publication.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
