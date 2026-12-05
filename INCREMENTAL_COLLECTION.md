# Incremental news collection

- **:17 each hour (KST):** domestic and Iraq news. The 05:17 and 11:17 KST schedules also collect weekly context and political actors. COM remains a separate daily workflow.
- **:47 each hour (KST):** the existing push schedule also checks whether both hourly categories were collected. It checks the collection timestamp, not the number of new articles. A recent update or a queued/running collector prevents dispatch. If the hour is missing, it requests at most one recovery for domestic and Iraq news. The collector checks again before calling the API, so a late primary run and recovery do not normally duplicate work.
- **Reporting:** Articles deferred by existing AI batch limits stay pending and are reported as warnings. Unresolved article, source, or API errors remain visible as failures after the data has been saved. Recovery uses the same incremental cache and AI limits as the primary hourly run.

Existing articles and summaries are retained, changed content is reprocessed, failed translations can be retried off-feed, and excluded results are cached. The search lookback remains 60 days. COM history is maintained independently.

To verify recovery, check **BNCP News Push** for the scheduled freshness-check result and **Collect BNCP News** for any conditional recovery run. A manual **Collect BNCP News → Run workflow → hourly** still runs an immediate hourly collection. GitHub may delay or omit scheduled runs; recovery cannot trigger if both scheduled workflows are skipped.
