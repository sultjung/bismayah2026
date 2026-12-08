import test from "node:test";
import assert from "node:assert/strict";
import { shouldSendPush } from "../scripts/news-push-eligibility.mjs";

const repository = "sultjung/bismayah2026";
const step = (name, number, conclusion) => ({ name, number, conclusion, status: "completed" });
const commit = (conclusion = "success") => step("Commit updated news data", 9, conclusion);
const report = (conclusion = "failure") => step("Report collection issues after preserving data", 10, conclusion);
const job = (...steps) => ({ name: "collect-news", status: "completed", conclusion: "failure", steps });
const eventFor = (run = {}, listJobs = () => assert.fail("should not read the Jobs API")) => ({
  event: "workflow_run", repository, listJobs,
  run: { name: "Collect BNCP News", id: 48004772358, run_attempt: 1, head_branch: "main",
    head_repository: { full_name: repository }, conclusion: "failure", ...run }
});

test("translation and RSS reporting failures permit normal push once data was saved", async () => {
  for (const [id, name, attempt] of [[48004772358, "political translation", 1], [47810737891, "RSS sources", 1], [47810737891, "rerun", 2]]) {
    const read = async (runId, runAttempt) => {
      assert.equal(runId, id, name);
      assert.equal(runAttempt, attempt, name);
      return [job(commit(), report())];
    };
    assert.equal(await shouldSendPush(eventFor({ id, run_attempt: attempt }, read)), true, name);
  }
});
test("skips runs that did not save data or did not reach the final reporting failure", async () => {
  for (const jobs of [
    [job(commit("failure"), report("skipped"))],
    [job(commit("skipped"), report("skipped"))],
    [job(commit())],
    [job(commit(), report("success"))],
    [{ ...job(commit(), report()), name: "unrelated-job" }],
    [{ ...job(commit(), report()), status: "queued" }],
    [job({ ...commit(), number: 11 }, report())],
    [],
  ]) assert.equal(await shouldSendPush(eventFor({}, async () => jobs)), false);
});
test("keeps successful COM/news, scheduled and manual push; rejects other upstream runs", async () => {
  assert.equal(await shouldSendPush(eventFor({ conclusion: "success" })), true);
  assert.equal(await shouldSendPush(eventFor({ name: "COM Activities Update", conclusion: "success" })), true);
  for (const run of [
    { conclusion: "cancelled" }, { name: "COM Activities Update" }, { name: "Unrelated", conclusion: "success" },
    { head_branch: "topic" }, { head_repository: { full_name: "outside/fork" } }, { run_attempt: 0 }, { id: "1" },
  ]) assert.equal(await shouldSendPush(eventFor(run)), false);
  for (const event of ["schedule", "workflow_dispatch"]) assert.equal(await shouldSendPush({ event }), true);
});
test("does not send on a Jobs API lookup error", async () => {
  await assert.rejects(shouldSendPush(eventFor({}, async () => { throw new Error("503"); })), /503/);
});
