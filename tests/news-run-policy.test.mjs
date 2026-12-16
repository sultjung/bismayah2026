import test from "node:test";
import assert from "node:assert/strict";
import { collectionIssues, collectionPlan, collectionSlot, hasHourlyUpdate, recoverHourly, recoveryTitle } from "../scripts/news-run-policy.mjs";

const t = (time) => Date.parse(`2026-12-05T${time}:00Z`);
const indexAt = (time, overrides = {}) => {
  const generatedAt = new Date(time).toISOString();
  return { generatedAt, categories: {
    domestic: { generatedAt, status: "ok", incremental: { added: 0 } },
    overseas: { generatedAt, status: "ok", incremental: { added: 0 } },
    ...overrides,
  } };
};
const iso = (time) => new Date(time).toISOString();

test("hours are anchored to :17, including across midnight", () => {
  assert.equal(collectionSlot(t("02:16")), t("01:17"));
  assert.equal(collectionSlot(t("02:17")), t("02:17"));
  assert.equal(collectionSlot(t("00:00")), Date.parse("2026-12-04T23:17:00Z"));
});

test('independent heartbeat recovers stale hourly feeds and overdue full feeds',()=>{
  const now=t('14:47');
  assert.equal(collectionPlan({event:'push',now,index:indexAt(t('14:20'))}).run,false);
  const index=indexAt(t('12:20'),{weeklyContext:{generatedAt:iso(t('10:00'))},politicalActors:{generatedAt:iso(t('10:00'))}});
  assert.deepEqual(collectionPlan({event:'push',now,index}),{run:true,mode:'hourly'});
  index.categories.weeklyContext.generatedAt=iso(t('01:00'));
  assert.deepEqual(collectionPlan({event:'push',now,index}),{run:true,mode:'full'});
  // A recent update from the previous slot must not hide a missing hour.
  assert.equal(collectionPlan({event:'push',now:t('14:37'),index:indexAt(t('13:55'))}).run,true);
});

test("a normal zero-article update prevents a second collection", async () => {
  const now = t("01:47");
  const index = indexAt(t("01:21"));
  assert.equal(hasHourlyUpdate(index, t("01:17"), now), true);
  assert.equal(collectionPlan({ event: "schedule", index, now }).run, false);
  const never = () => assert.fail("healthy runs must not check or dispatch a backup");
  assert.match(await recoverHourly({ index, now, listRuns: never, dispatch: never }), /up to date/);
});

test("no duplicate recovery while data is fresh, during collection, or after an attempt", async () => {
  const index = indexAt(t("00:21"));
  const never = () => assert.fail("should not check or dispatch a backup");
  assert.match(await recoverHourly({ index, now: t("01:30"), listRuns: never, dispatch: never }), /up to date/);
  for (const status of ["queued", "in_progress", "pending", "waiting"]) {
    assert.match(await recoverHourly({ index, now: t("01:47"), listRuns: async () => [{ status }], dispatch: never }), /active/);
  }
  const alreadyTried = { status: "completed", conclusion: "failure", display_title: recoveryTitle(t("01:17")) };
  assert.match(await recoverHourly({ index, now: t("01:47"), listRuns: async () => [alreadyTried], dispatch: never }), /already attempted/);
});

test("missing hourly slot dispatches once, and only in hourly mode", async () => {
  const index = indexAt(t("00:24"));
  const recipients = [];
  const now = t("01:47");
  await recoverHourly({ index, now, listRuns: async () => [], dispatch: async (slot) => recipients.push(slot) });
  assert.deepEqual(recipients, [iso(t("01:17"))]);
  const requested = { event: "workflow_dispatch", inputMode: "hourly", recoverySlot: recipients[0], now };
  assert.deepEqual(collectionPlan({ ...requested, index }), { run: true, mode: "hourly" });
  assert.equal(collectionPlan({ ...requested, index: indexAt(t("01:44")) }).run, false);
  assert.deepEqual(collectionPlan({ ...requested, now: t("02:19"), index }), { run: true, mode: "hourly" });
  assert.equal(collectionPlan({ ...requested, now: t("02:19"), index: indexAt(t("02:18")) }).run, false);
});

test("delayed push recovers stale data at :40 or across the hour without reprocessing fresh data", async () => {
  const stale = indexAt(t("00:25"));
  const slots = [];
  const listRuns = async () => [];
  const dispatch = async (slot) => slots.push(slot);
  assert.match(await recoverHourly({ index: stale, now: t("02:40"), listRuns, dispatch }), /Dispatched/);
  assert.match(await recoverHourly({ index: stale, now: t("03:04"), listRuns, dispatch }), /Dispatched/);
  assert.deepEqual(slots, [iso(t("02:17")), iso(t("02:17"))]);
  assert.match(await recoverHourly({
    index: stale, now: t("03:04"),
    listRuns: async () => [{status: "completed", display_title: recoveryTitle(t("02:17"))}],
    dispatch: () => assert.fail("same-slot dispatch must not repeat"),
  }), /already attempted/);

  const never = () => assert.fail("fresh feeds must not check or dispatch recovery");
  assert.match(await recoverHourly({ index: indexAt(t("02:26")), now: t("02:53"), listRuns: never, dispatch: never }), /up to date/);
  assert.match(await recoverHourly({ index: indexAt(t("01:26")), now: t("02:40"), listRuns: never, dispatch: never }), /up to date/);
});

test("recovery accepts only canonical non-future :17 UTC slot labels", () => {
  const now = t("02:40");
  const index = indexAt(t("00:25"));
  for (const recoverySlot of ["not a timestamp", iso(t("03:17")), iso(t("02:18")), "2026-12-05T02:17:00Z"]) {
    assert.equal(collectionPlan({ event: "workflow_dispatch", inputMode: "hourly", recoverySlot, index, now }).run, false);
  }
});

test("both category timestamps are required and future timestamps do not count", () => {
  const now = t("01:47");
  const staleOverseas = indexAt(t("01:25"), { overseas: { generatedAt: iso(t("00:21")) } });
  assert.equal(hasHourlyUpdate(staleOverseas, t("01:17"), now), false);
  assert.equal(hasHourlyUpdate(indexAt(t("01:50")), t("01:17"), now), false);
});

test("regular full and manual collection are unaffected", () => {
  const now = t("02:55");
  const index = indexAt(t("02:47"));
  assert.deepEqual(collectionPlan({ event: "schedule", schedule: "17 2,20 * * *", index, now }), { run: true, mode: "full" });
  for (const inputMode of ["hourly", "full"]) {
    assert.deepEqual(collectionPlan({ event: "workflow_dispatch", index, inputMode, now }), { run: true, mode: inputMode });
  }
});

test("only a cap-deferred backlog is a warning; actionable failures stay errors", () => {
  const generatedAt = iso(t("02:17"));
  const issue = (overrides) => ({ generatedAt, status: "partial", ...overrides });
  const index = indexAt(t("02:17"), {
    weeklyContext: issue({ pending: 183, incremental: { deferred: 183 } }),
    politicalActors: issue({ pending: 418, incremental: { deferred: 417, failed: 1 } }),
    stale: { ...issue({ apiError: "invalid_api_key" }), generatedAt: iso(t("01:17")) },
    rss: issue({ sourceHealth: { rssFailed: 1 } }),
    api: issue({ apiError: "insufficient_quota" }),
  });
  assert.deepEqual(collectionIssues(index).map(({ category, level }) => [category, level]), [
    ["weeklyContext", "warning"], ["politicalActors", "warning"], ["politicalActors", "error"], ["rss", "error"], ["api", "error"],
  ]);
});
