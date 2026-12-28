const state = {
  articles: [],
  filtered: [],
  activeSection: "domestic",
  collectionDates: {},
  visibleLimit: 24,
  loading: true
};

const els = {
  searchInput: document.querySelector("#searchInput"),
  periodFilter: document.querySelector("#periodFilter"),
  countryFilter: document.querySelector("#countryFilter"),
  orgFilter: document.querySelector("#orgFilter"),
  sortFilter: document.querySelector("#sortFilter"),
  resetBtn: document.querySelector("#resetBtn"),
  downloadBtn: document.querySelector("#downloadBtn"),
  newsList: document.querySelector("#newsList"),
  topNews: document.querySelector("#topNews"),
  totalCount: document.querySelector("#totalCount"),
  filteredCount: document.querySelector("#filteredCount"),
  countryCount: document.querySelector("#countryCount"),
  latestDate: document.querySelector("#latestDate"),
  resultCountBadge: document.querySelector("#resultCountBadge"),
  lastUpdated: document.querySelector("#lastUpdated"),
  sectionCountBadge: document.querySelector("#sectionCountBadge"),
  currentSectionTitle: document.querySelector("#currentSectionTitle"),
  currentSectionDesc: document.querySelector("#currentSectionDesc"),
  sectionTabs: [...document.querySelectorAll("button.source-tab")]
};


function installComStyles() {
  if (document.querySelector("#comStyles")) return;
  const style = document.createElement("style");
  style.id = "comStyles";
  style.textContent = `
    .com-day-card summary { cursor: pointer; list-style: none; }
    .com-day-card summary::-webkit-details-marker { display: none; }

    .com-ministry-list {
      margin-top: 16px;
      display: grid;
      gap: 14px;
    }

    .com-ministry-card {
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 16px 18px;
      background: var(--surface);
    }

    .com-ministry-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 12px;
    }

    .com-ministry-title {
      min-width: 0;
    }

    .com-ministry-card h4 {
      margin: 0 0 4px;
      color: var(--ink);
      font-size: 18px;
      line-height: 1.45;
      word-break: keep-all;
    }

    .com-ministry-count {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 44px;
      padding: 5px 10px;
      border-radius: 999px;
      background: var(--tag-neutral);
      color: var(--muted);
      font-size: 13px;
      font-weight: 700;
      white-space: nowrap;
    }

    .com-activity-list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 0;
    }

    .com-activity-row {
      padding: 13px 0 0;
      margin-top: 13px;
      border-top: 1px solid var(--line);
    }

    .com-activity-row:first-child {
      padding-top: 0;
      margin-top: 0;
      border-top: 0;
    }

    .com-activity-row p {
      margin: 7px 0 0;
      color: var(--muted);
      line-height: 1.65;
      word-break: keep-all;
    }

    @media (max-width: 640px) {
      .com-ministry-card {
        padding: 14px;
      }

      .com-ministry-head {
        gap: 8px;
      }

      .com-ministry-card h4 {
        font-size: 16px;
      }
    }
  `;
  document.head.appendChild(style);
}


function renderUpdateTime() {
  const time = state.collectionDates[state.activeSection];
  els.lastUpdated.textContent = time ? `업데이트: ${formatDateTime(time)} KST` : "업데이트 시간 미확인";
}

async function loadNews() {
  const articles = await loadLegacyNewsFiles();
  state.loading = false;
  state.articles = articles.map(normalizeArticle);
  // COM fetches its own data. A late news request must not overwrite that section.
  if (state.activeSection === "com") return;
  renderUpdateTime();
  hydrateFilters();
  applyFilters();
}

async function loadBismayahData(file) {
  const version = Date.now();
  const latest = new URL(file, "https://raw.githubusercontent.com/sultjung/bismayah2026/main/");
  latest.searchParams.set("v", version);

  try {
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(latest, { cache: "no-store", signal: controller.signal });
      if (response.ok) return await response.json();
    } finally {
      clearTimeout(deadline);
    }
  } catch (error) {
    console.warn("Latest Bismayah data unavailable", file, error);
  }

  const response = await fetch(`${file}?v=${version}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Bismayah data unavailable: ${file}`);
  return response.json();
}

async function loadLegacyNewsFiles() {
  const files = [
    { file: "./data/domestic-news.json", segment: "domestic" },
    { file: "./data/overseas-news.json", segment: "global" }
  ];

  const groups = await Promise.all(files.map(async ({ file, segment }) => {
    try {
      const data = await loadBismayahData(file);
      if (parseDate(data.generatedAt)) state.collectionDates[segment] = data.generatedAt;
      const articles = Array.isArray(data.articles) ? data.articles : [];
      return articles.map((article) => normalizeLegacyArticle(article, data, segment));
    } catch (error) {
      console.warn("News file load failed", file, error);
      return [];
    }
  }));
  return groups.flat();
}

function normalizeLegacyArticle(article, payload, segment) {
  const titleOriginal = article.title_original || article.title || article.titleKo || article.title_ko || "제목 없음";
  const titleKo = article.title_ko || article.titleKo || article.title || titleOriginal;
  const summaryKo = article.summary_ko || article.summaryKo || article.description || article.summary || "요약 정보가 없습니다.";
  const published = article.publishedDateSource === "unknown" ? "" : (article.published_date || article.publishedAt || "");

  return {
    id: article.id || `${segment}-${btoa(unescape(encodeURIComponent((article.url || titleOriginal).slice(0, 80)))).replaceAll("=", "")}`,
    date_found: article.date_found || article.firstSeenAt || "",
    published_date: published,
    publication_source: article.publishedDateSource || "legacy",
    source: article.source || payload.label || "Unknown",
    title_original: titleOriginal,
    title_ko: normalizeBismayahText(titleKo),
    summary_ko: normalizeBismayahText(summaryKo),
    source_content_level: article.sourceContentLevel || (article.cleanText || article.fullText ? "body" : ""),
    details_ko: koreanReaderLines(article.detailsKo || article.details_ko),
    reader_brief_ko: koreanReaderLines(article.readerBriefKo || article.reader_brief_ko),
    original_url: article.resolvedArticleUrl || article.url || "#",
    url: article.url || "#",
    language: article.language || (segment === "domestic" ? "ko" : "ar"),
    country: article.country || (segment === "domestic" ? "Korea" : "Iraq"),
    organization: article.organization || inferOrganizationFromText(`${titleOriginal} ${summaryKo}`),
    keywords: Array.isArray(article.keywords) ? article.keywords : [article.query || payload.category || segment].filter(Boolean),
    importance_score: Math.max(0, Math.min(100, Number(article.importance_score || article.relevanceScore || 50))),
    category: article.category || "뉴스",
    segment
  };
}

function inferOrganizationFromText(text) {
  const t = String(text || "").toLowerCase();
  if (t.includes("bismayah") || t.includes("비스마야") || t.includes("بسماية")) return "BNCP";
  if (t.includes("hanwha") || t.includes("한화") || t.includes("هانوا")) return "Hanwha";
  if (t.includes("nic") || t.includes("national investment commission") || t.includes("الهيئة الوطنية للاستثمار")) return "NIC";
  return "General";
}

function normalizeBismayahText(value) {
  if (!value) return value;

  return String(value)
    // بسماية / بسمايه / بسمایه 등 현지식 표기를 화면에서는 비스마야로 통일
    // بسما처럼 다른 단어 일부만 비슷한 경우는 바꾸지 않음
    .replace(
      /(^|[^\u0600-\u06FF])ب[\u0640\s\u064B-\u065F\u0670]*س[\u0640\s\u064B-\u065F\u0670]*م[\u0640\s\u064B-\u065F\u0670]*ا[\u0640\s\u064B-\u065F\u0670]*[يىی][\u0640\s\u064B-\u065F\u0670]*[ةه](?=$|[^\u0600-\u06FF])/g,
      "$1비스마야"
    )
    .replace(/\bBismayah\b/gi, "비스마야")
    .replace(/\bBismaya\b/gi, "비스마야")
    .replace(/\bBasmaya\b/gi, "비스마야");
}

function mergeArticles(primary, fallback) {
  const out = [];
  const seen = new Set();

  for (const a of [...primary, ...fallback].map(normalizeArticle)) {
    const key = `${a.segment}|${a.url || a.title_original}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a);
  }

  return out;
}

function normalizeArticle(article) {
  return {
    id: article.id || crypto.randomUUID(),
    date_found: article.date_found || article.firstSeenAt || "",
    published_date: article.published_date || article.publishedAt || "",
    publication_source: article.publication_source || article.publishedDateSource || "legacy",
    source: article.source || "Unknown",
    title_original: article.title_original || article.title || article.titleKo || "제목 없음",
    title_ko: normalizeBismayahText(article.title_ko || article.titleKo || article.title_original || article.title || "제목 없음"),
    summary_ko: normalizeBismayahText(article.summary_ko || article.summaryKo || article.description || article.summary || "요약 정보가 없습니다."),
    source_content_level: article.source_content_level || article.sourceContentLevel || "",
    details_ko: koreanReaderLines(article.details_ko || article.detailsKo),
    reader_brief_ko: koreanReaderLines(article.reader_brief_ko || article.readerBriefKo),
    original_url: article.original_url || article.resolvedArticleUrl || article.url || "#",
    url: article.url || "#",
    language: article.language || "unknown",
    country: article.country || "Unclassified",
    organization: article.organization || "General",
    keywords: Array.isArray(article.keywords) ? article.keywords : [],
    importance_score: Math.max(0, Math.min(100, Number(article.importance_score || 50))),
    category: article.category || "뉴스",
    segment: article.segment || inferSection(article),
    ministries: Array.isArray(article.ministries) ? article.ministries : [],
    collection_method: article.collection_method || ""
  };
}

const SECTION_META = {
  domestic: {
    title: "국내 언론사",
    desc: "비스마야·이라크 사업과 한화 건설·인프라·플랜트 관련 국내 기사입니다."
  },
  global: {
    title: "이라크 언론사",
    desc: "이라크 현지 언론의 주택·투자 뉴스. 제목을 누르면 상세 내용이 펼쳐집니다."
  },
  sns: {
    title: "SNS",
    desc: "X 공개 게시글을 기준으로 비스마야·한화·이라크 주택/서비스 관련 반응을 수집·번역·요약해 표시합니다."
  },
  com: {
    title: "COM 주요활동",
    desc: "이라크 내각 사무처의 날짜별 주요활동을 수집해 부처별 한국어 요약으로 표시합니다."
  }
};

function inferSection(article) {
  if (article.segment) return article.segment;

  const source = String(article.source || "").toLowerCase();
  const lang = String(article.language || "").toLowerCase();
  const originalTitle = String(article.title_original || "").toLowerCase();
  const originalText = [
    article.title_original || "",
    article.source || "",
    article.url || ""
  ].join(" ").toLowerCase();

  // 중요: title_ko/summary_ko는 AI 번역문이므로 국내/글로벌 판별에 쓰지 않습니다.
  // 이라크/아랍 매체 기사가 한국어로 번역되면 title_ko에 "비스마야"가 들어가도 국내 언론사가 아닙니다.
  const koreanMediaPattern = /newsis|yna|yonhap|연합뉴스|뉴시스|조선|중앙|동아|매일경제|한국경제|머니투데이|헤럴드|서울경제|아주경제|이데일리|파이낸셜뉴스|한국일보|서울신문|매일신문|부산일보|kbs|mbc|sbs|ytn|jtbc|chosun|joongang|donga|mk\.co|hankyung|hankyung\.com/;
  const hasDomesticKeywordInOriginal = /비스마야|한화\s*이라크|이라크\s*사업/.test(originalTitle);
  const isKoreanOriginal = lang === "ko" || /[가-힣]/.test(originalTitle) || koreanMediaPattern.test(source) || koreanMediaPattern.test(originalText);

  if (isKoreanOriginal && hasDomesticKeywordInOriginal) return "domestic";
  return "global";
}

function updateSectionUI() {
  const meta = SECTION_META[state.activeSection] || SECTION_META.global;
  els.currentSectionTitle.textContent = meta.title;
  els.currentSectionDesc.textContent = meta.desc;
  if (state.activeSection === "com") els.lastUpdated.textContent = "업데이트 시간 확인 중";
  else if (state.articles.length || Object.keys(state.collectionDates).length) renderUpdateTime();

  els.sectionTabs.forEach(btn => {
    const active = btn.dataset.section === state.activeSection;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function hydrateFilters() {
  const base = state.activeSection === "sns"
    ? []
    : state.articles.filter(a => a.segment === state.activeSection);

  const countries = unique(base.map(a => a.country).filter(Boolean)).sort();
  const orgs = unique(base.map(a => a.organization).filter(Boolean)).sort();

  fillSelect(els.countryFilter, countries, "전체");
  fillSelect(els.orgFilter, orgs, "전체");
}

function fillSelect(select, values, firstText) {
  const current = select.value;
  select.innerHTML = `<option value="all">${firstText}</option>`;
  values.forEach(value => {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = value;
    select.appendChild(opt);
  });
  if ([...select.options].some(o => o.value === current)) select.value = current;
}

function applyFilters() {
  state.visibleLimit = 24;
  if (state.activeSection === "com") return;
  const keyword = els.searchInput.value.trim().toLowerCase();
  const period = els.periodFilter.value;
  const country = els.countryFilter.value;
  const org = els.orgFilter.value;
  const sort = els.sortFilter.value;
  const cutoff = getCutoffDate(period);

  let filtered = [...state.articles];

  if (state.activeSection === "sns") {
    filtered = [];
  } else {
    filtered = filtered.filter(a => a.segment === state.activeSection);
  }

  if (keyword) {
    filtered = filtered.filter(a => {
      const haystack = [
        a.title_original,
        a.title_ko,
        a.summary_ko,
        ...(a.reader_brief_ko || []),
        ...(a.details_ko || []),
        a.source,
        a.country,
        a.organization,
        a.category,
        ...(a.keywords || []),
        ...(a.ministries || []).flatMap(m => [m.ministry_ar, m.ministry_ko, m.summary_ko, m.category])
      ].join(" ").toLowerCase();

      return haystack.includes(keyword);
    });
  }

  if (cutoff) {
    filtered = filtered.filter(a => {
      const d = parseDate(a.published_date);
      return d && d >= cutoff;
    });
  }

  if (country !== "all") filtered = filtered.filter(a => a.country === country);
  if (org !== "all") filtered = filtered.filter(a => a.organization === org);

  const compare = (a, b) => {
    if (sort === "importance") return b.importance_score - a.importance_score;
    if (sort === "published") return compareDates(b.representative_date || b.published_date, a.representative_date || a.published_date);
    if (sort === "found") return compareDates(b.date_found, a.date_found);
    if (sort === "source") return a.source.localeCompare(b.source);
    return 0;
  };
  state.filtered = ["domestic", "global"].includes(state.activeSection) ? collapseRelatedNews(filtered) : filtered;
  state.filtered.sort(compare);
  renderStats();
  renderNewsList();
  renderTopNews();
}

function renderStats() {
  if (state.activeSection === "sns" && window.__BISMAYAH_SNS_DATA) {
    const snsData = window.__BISMAYAH_SNS_DATA;
    const items = Array.isArray(snsData.items) ? snsData.items : [];
    const total = Number(snsData.count || items.length || 0);
    const displayCount = Math.min(items.length, 12);
    const locations = unique(items
      .map(item => (item.place && (item.place.country || item.place.full_name || item.place.name)) || (item.author && item.author.location) || "")
      .map(value => String(value || "").trim())
      .filter(Boolean));
    const latest = items
      .map(item => parseDate(item.created_at))
      .filter(Boolean)
      .sort((a, b) => b - a)[0];

    els.totalCount.textContent = total.toLocaleString();
    els.filteredCount.textContent = displayCount.toLocaleString();
    els.countryCount.textContent = locations.length ? locations.length.toLocaleString() : "-";
    els.latestDate.textContent = latest ? formatDate(latest.toISOString()) : "-";
    els.resultCountBadge.textContent = `${displayCount.toLocaleString()}건`;
    els.sectionCountBadge.textContent = `${total.toLocaleString()}건`;
    return;
  }

  const sectionArticles = state.articles.filter(a => a.segment === state.activeSection);
  const countries = unique(sectionArticles.map(a => a.country).filter(Boolean));
  const latest = [...sectionArticles]
    .map(a => parseDate(a.published_date))
    .filter(Boolean)
    .sort((a, b) => b - a)[0];

  els.totalCount.textContent = sectionArticles.length.toLocaleString();
  els.filteredCount.textContent = state.filtered.length.toLocaleString();
  els.countryCount.textContent = countries.length.toLocaleString();
  els.latestDate.textContent = latest ? formatDate(latest.toISOString()) : "-";
  els.resultCountBadge.textContent = `${state.filtered.length.toLocaleString()}건`;
  els.sectionCountBadge.textContent = `${sectionArticles.length.toLocaleString()}건`;
}

// Native details/summary keeps the collapsed feed compact and works with keyboard and touch.
function koreanReaderLines(value) {
  const values = Array.isArray(value) ? value : typeof value === "string" ? value.split(/\r?\n+/) : [];
  const seen = new Set();
  return values.map(v => typeof v === "string" ? normalizeBismayahText(v).trim() : "")
    .filter(v => {
      const key = v.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
      if (!key || !/[가-힣]/.test(v) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function iraqReaderContent(article) {
  const brief = koreanReaderLines(article.reader_brief_ko);
  const summary = koreanReaderLines(article.summary_ko);
  const saved = koreanReaderLines(article.details_ko);
  const lines = brief.length ? brief : koreanReaderLines([...summary, ...saved]);
  const label = article.source_content_level === "snippet"
    ? "원문 본문 미확보 · 제목·소개문 기준"
    : article.source_content_level === "body"
      ? "원문 기반 상세 한글 요약"
      : "저장된 한글 요약 · 원문 본문 확보 여부 미확인";
  return `<div class="iraq-reader-body">
    <p class="iraq-reader-label">${label}</p>
    ${lines.length ? lines.map(line => `<p>${escapeHtml(line)}</p>`).join("") : '<p>확인 가능한 한글 내용이 없습니다. 원문을 확인해 주세요.</p>'}
  </div>`;
}

function iraqOriginalLink(article) {
  const attrs = articleLinkAttrs(article.original_url) || articleLinkAttrs(article.url);
  return attrs ? `<a class="iraq-original-link" ${attrs} aria-label="원문 보기 (새 탭)">원문 보기 <span aria-hidden="true">↗</span></a>` : "";
}

function iraqReader(article, extra = "") {
  return `<details class="iraq-reader">
    <summary class="news-title iraq-reader-title"><span dir="auto">${escapeHtml(article.title_ko)}</span><span class="iraq-reader-chevron" aria-hidden="true"></span></summary>
    ${iraqReaderContent(article)}${extra}
  </details>`;
}

function renderIraqCard(a) {
  const related = a.related_articles?.length
    ? `<details class="related-news"><summary>관련기사 (${a.related_articles.length}건)</summary><div class="iraq-related-list">${a.related_articles.map(r =>
        `<div class="iraq-related-item"><p class="iraq-reader-label">${escapeHtml(r.source)} · ${escapeHtml(formatDate(r.published_date))}</p>${iraqReader(r)}${iraqOriginalLink(r)}</div>`
      ).join("")}</div></details>` : "";
  return `<article class="news-card iraq-news-card">
    <div class="news-meta">
      <span title="${escapeAttr(a.publication_source === "publisher" ? "원문 발행일" : a.publication_source === "rss" ? "RSS 발행일 (원문과 다를 수 있음)" : "기존 발행일 미검증")}">${escapeHtml(a.representative_date || a.published_date ? formatDate(a.representative_date || a.published_date) : "발행일 미확인")}${a.published_date && a.publication_source === "legacy" ? " (미검증)" : ""}</span>
      <span aria-hidden="true">·</span><span>${escapeHtml(a.source)}</span>
    </div>
    ${iraqReader(a, `<div class="tag-row"><span class="tag importance">중요도 ${a.importance_score}</span><span class="tag">${escapeHtml(a.organization)}</span><span class="tag">${escapeHtml(a.category)}</span></div>${related}`)}
    <div class="iraq-news-actions">${iraqOriginalLink(a)}</div>
  </article>`;
}

function renderNewsList() {
  if (state.activeSection === "sns") {
    els.newsList.innerHTML = `
      <div class="news-section-placeholder">
        <strong>SNS 데이터를 불러오는 중</strong>
        <p>X 공개 게시글 수집 결과를 불러오고 있습니다. 잠시 후 자동으로 표시됩니다.</p>
      </div>`;
    return;
  }

  if (state.activeSection === "com") {
    renderComList();
    return;
  }

  if (state.loading) {
    els.newsList.innerHTML = '<p class="loading">뉴스를 불러오는 중입니다.</p>';
    return;
  }
  if (!state.filtered.length) {
    const message = !state.collectionDates[state.activeSection] && !state.articles.some(a => a.segment === state.activeSection)
      ? "뉴스 데이터를 확인할 수 없습니다. 잠시 후 새로고침해 주세요."
      : "조건에 맞는 기사가 없습니다.";
    els.newsList.innerHTML = `<p class="empty">${message}</p>`;
    return;
  }

  const html = state.filtered.slice(0, state.visibleLimit).map(a => a.segment === "global" ? renderIraqCard(a) : `
    <article class="news-card">
      <div class="news-meta">
        <span title="${escapeAttr(a.publication_source==="publisher"?"원문 발행일":a.publication_source==="rss"?"RSS 발행일 (원문과 다를 수 있음)":"기존 발행일 미검증")}">${escapeHtml(a.representative_date || a.published_date ? formatDate(a.representative_date || a.published_date) : "발행일 미확인")}${a.published_date && a.publication_source==="legacy" ? ' (미검증)' : ''}</span>
        <span>·</span>
        <span>${escapeHtml(a.source)}</span>
        <span aria-hidden="true">·</span>
        <span>${escapeHtml(a.organization)}</span>
      </div>
      <h3 class="news-title">
        <a ${articleLinkAttrs(a.url)} dir="auto">${escapeHtml(a.title_ko)}</a>
      </h3>
      ${a.country === "Iraq" || a.segment === "global" && a.language !== "ko"
        ? `<p class="news-summary iraq-news-summary">${escapeHtml(a.summary_ko)}</p>`
        : ""}
      <div class="tag-row">
        <span class="tag importance">중요도 ${a.importance_score}</span>
        ${a.source_content_level === "snippet" ? `<span class="tag" title="기사 전체 본문을 확보하지 못해 제목과 소개문에서 확인된 사실만 요약했습니다.">제목·소개문 기준</span>` : ""}
        <span class="tag">${escapeHtml(a.category)}</span>
        ${(a.keywords || []).slice(0, 3).map(k => `<span class="tag" dir="auto">${escapeHtml(normalizeBismayahText(k))}</span>`).join("")}
      </div>
      ${a.related_articles?.length ? `<details class="related-news"><summary>관련기사 (${a.related_articles.length}건)</summary><ul>${a.related_articles.map(r => `<li><a ${articleLinkAttrs(r.url)} dir="auto">${escapeHtml(r.title_ko)}</a></li>`).join("")}</ul></details>` : ""}
    </article>
  `).join("");

  const remaining = state.filtered.length - state.visibleLimit;
  els.newsList.innerHTML = html + (remaining > 0
    ? `<button class="load-more" type="button">기사 더 보기 · ${remaining.toLocaleString()}건</button>`
    : "");
  els.newsList.querySelector(".load-more")?.addEventListener("click", () => {
    const previousLimit = state.visibleLimit;
    const opened = [...els.newsList.querySelectorAll(".news-card")].map(card => [...card.querySelectorAll("details")].map(d => d.open));
    state.visibleLimit += 24;
    renderNewsList();
    const cards = els.newsList.querySelectorAll(".news-card");
    opened.forEach((flags, i) => cards[i]?.querySelectorAll("details").forEach((d, j) => { d.open = Boolean(flags[j]); }));
    const next = cards[previousLimit];
    const link = next?.querySelector(".iraq-reader-title, a[href]");
    if (link) link.focus();
    else if (next) { next.tabIndex = -1; next.focus(); }
  });
}

function compareDates(left, right) {
  const a = parseDate(left)?.getTime();
  const b = parseDate(right)?.getTime();
  if (a === b) return 0;
  if (a === undefined) return -1;
  if (b === undefined) return 1;
  return a - b;
}

function collapseRelatedNews(articles) {
  const parent = articles.map((_, index) => index);
  const find = index => parent[index] === index ? index : (parent[index] = find(parent[index]));
  const join = (a, b) => { parent[find(a)] = find(b); };
  const dated = articles
    .map((article, index) => ({ index, time: parseDate(article.published_date)?.getTime() }))
    .filter(record => record.time !== undefined)
    .sort((a, b) => a.time - b.time);
  for (let i = 0; i < dated.length; i += 1) {
    const first = dated[i];
    for (let j = i + 1; j < dated.length && dated[j].time - first.time <= 72 * 3600000; j += 1) {
      const second = dated[j];
      if (sameNewsEvent(articles[first.index], articles[second.index])) join(first.index, second.index);
    }
  }
  const groups = new Map();
  articles.forEach((article, index) => {
    const root = find(index);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(article);
  });
  return [...groups.values()].map(group => {
    if (group.length === 1) return group[0];
    group.sort((x, y) => parseDate(x.published_date) - parseDate(y.published_date));
    const representative = { ...group[0] };
    representative.importance_score = Math.max(...group.map(item => Number(item.importance_score || 0)));
    representative.representative_date = group[0].published_date;
    representative.related_articles = group.slice(1).map(item => ({
      source: item.source, published_date: item.published_date, title_ko: item.title_ko, url: item.url,
      original_url: item.original_url, source_content_level: item.source_content_level,
      summary_ko: item.summary_ko, details_ko: item.details_ko, reader_brief_ko: item.reader_brief_ko
    }));
    return representative;
  });
}

// Compare original headlines too: translated summaries vary in length and wording.
function eventHeadline(item) {
  return `${item.title_original || ""} ${item.title_ko || ""}`.toLowerCase()
    .replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي")
    .replace(/[\u064B-\u065F\u0670ـ]/g, "")
    .replace(/هانوا|هنوا|hanwha|한화/gi, " hanwha ")
    .replace(/بسماية|بسمايه|bismayah|bismaya|비스마야/gi, " bismayah ");
}

function headlineGrams(value) {
  const compact = value.replace(/[^\p{L}\p{N}]/gu, "");
  return [...new Set(Array.from({length: Math.max(0, compact.length - 1)}, (_, i) => compact.slice(i, i + 2)))];
}

function sameNewsEvent(a, b) {
  if (a.segment !== b.segment) return false;
  const da = parseDate(a.published_date), db = parseDate(b.published_date);
  // Repeated announcements weeks apart must remain separate stories.
  if (!da || !db || Math.abs(da - db) > 72 * 60 * 60 * 1000) return false;
  if (a.url && a.url !== "#" && a.url === b.url) return true;
  if (sameNewsHeadline(a, b)) return true;
  const left = eventHeadline(a), right = eventHeadline(b);
  const amounts = text => [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:مليون|million|백만)/g)].map(m => m[1].replace(/,/g, ""));
  const la = amounts(left), ra = amounts(right);
  if (la.length && ra.length && !la.some(n => ra.includes(n))) return false;
  const payment = text => /اطلاق|صرف|دفع|تسديد|payment|disburs|지급|송금/.test(text);
  const sameEntity = ["hanwha", "bismayah"].some(entity => left.includes(entity) && right.includes(entity));
  if (sameEntity && payment(left) && payment(right) && la.some(n => ra.includes(n))) return true;
  const titleSimilarity = similarityScore(headlineGrams(canonicalNewsHeadline(a)), headlineGrams(canonicalNewsHeadline(b)));
  const bodySimilarity = similarityScore(newsSimilarityText(a), newsSimilarityText(b));
  return (titleSimilarity >= 0.64 && bodySimilarity >= 0.3) ||
    (titleSimilarity >= 0.45 && bodySimilarity >= 0.6) ||
    (titleSimilarity >= 0.3 && bodySimilarity >= 0.8) || sameCabinetMeeting(a, b);
}

function canonicalNewsHeadline(item = {}) {
  let title = String(item.title_ko || "").trim();
  const source = String(item.source || "").replace(/^[-–]\s*/, "").trim();
  if (source && title.toLowerCase().endsWith(` - ${source.toLowerCase()}`)) {
    title = title.slice(0, -source.length - 3);
  }
  return title.toLowerCase()
    .replace(/[“”‘’"'«».,:;!?()[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sameNewsHeadline(a, b) {
  const left = canonicalNewsHeadline(a), right = canonicalNewsHeadline(b);
  if (left.length < 15 || right.length < 15 || left !== right) return false;
  const first = parseDate(a.published_date), second = parseDate(b.published_date);
  return first && second && Math.abs(first - second) <= 72 * 60 * 60 * 1000;
}

function newsSimilarityText(item = {}) {
  const text = `${item.title_ko || ""} ${item.summary_ko || ""}`.toLowerCase();
  const stop = new Set(["이라크", "정부", "이라크는", "이라크가", "내각", "발표", "결정", "새로운", "관련", "대한", "포함", "오늘", "후", "및", "한다", "했다", "위한", "대한", "the", "iraq", "iraqi"]);
  return [...new Set((text.match(/[\p{L}\p{N}]+/gu) || []).filter(token => token.length > 1 && !stop.has(token)))];
}

function similarityScore(left, right) {
  if (!left.length || !right.length) return 0;
  const a = new Set(left), b = new Set(right);
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

function sameCabinetMeeting(a, b) {
  const isResolutionRoundup = item => /10개.*결의안|10개.*결정|결정 사항|결의안 발표|جلسة مجلس الوزراء الاعتيادية الحادية والعشرين|مقررات جلسة مجلس الوزراء الاعتيادية الحادية والعشرين/.test(`${item.title_original || ""} ${item.title_ko || ""} ${item.summary_ko || ""}`);
  if (isResolutionRoundup(a) && isResolutionRoundup(b)) {
    const da = parseDate(a.published_date), db = parseDate(b.published_date);
    return da && db && Math.abs(da - db) < 36 * 60 * 60 * 1000;
  }
  const cabinet = item => /مجلس الوزراء|مقررات جلسة مجلس الوزراء|قرارات مجلس الوزراء|قرارات جديدة|10 قرارات|cabinet|council of ministers|국무회의|내각 회의|이라크 내각/i.test(`${item.title_original || ""} ${item.title_ko || ""} ${item.summary_ko || ""}`);
  if (!cabinet(a) || !cabinet(b)) return false;
  const meetingNo = item => {
    const text = `${item.title_original || ""} ${item.summary_ko || ""}`;
    if (/الحادية والعشرين|21|٢١|제21차/.test(text)) return "21";
    if (/الثانية والعشرين|22|٢٢|제22차/.test(text)) return "22";
    return "";
  };
  const na = meetingNo(a), nb = meetingNo(b);
  if (na && nb) return na === nb;
  const da = parseDate(a.published_date), db = parseDate(b.published_date);
  return false;
}

function cleanComText(value) {
  return String(value ?? "")
    .replace(/\\n/g, " ")
    .replace(/\n/g, " ")
    .replace(/[“”]/g, '"')
    .replace(/^["'\s,]+|["'\s,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function getComMinistryKey(ministry) {
  const ministryKo = cleanComText(ministry.ministry_ko || "");
  const ministryAr = cleanComText(ministry.ministry_ar || "");
  return ministryKo || ministryAr || "부처명 미상";
}

function groupMinistriesByName(ministries) {
  const grouped = new Map();

  ministries.forEach(m => {
    const ministryKo = cleanComText(m.ministry_ko || "");
    const ministryAr = cleanComText(m.ministry_ar || "");
    const key = getComMinistryKey(m);

    if (!grouped.has(key)) {
      grouped.set(key, {
        ministry_ko: ministryKo || "부처명 미상",
        ministry_ar: ministryAr,
        priority_score: Number(m.priority_score || 0),
        items: []
      });
    }

    const group = grouped.get(key);
    group.priority_score = Math.max(group.priority_score, Number(m.priority_score || 0));

    if (!group.ministry_ar && ministryAr) {
      group.ministry_ar = ministryAr;
    }

    group.items.push({
      ...m,
      ministry_ko: ministryKo,
      ministry_ar: ministryAr,
      category: cleanComText(m.category || "정부활동"),
      summary_ko: cleanComText(m.summary_ko || "요약 정보가 없습니다.")
    });
  });

  return Array.from(grouped.values())
    .sort((a, b) => Number(b.priority_score || 0) - Number(a.priority_score || 0));
}

function renderComList() {
  if (!state.filtered.length) {
    els.newsList.innerHTML = `<p class="empty">수집된 COM 주요활동이 없습니다. GitHub Actions 실행 로그 또는 data/news.json의 segment: com 여부를 확인하세요.</p>`;
    return;
  }

  const html = state.filtered.slice(0, 60).map((a, index) => {
    const ministries = Array.isArray(a.ministries) ? a.ministries : [];
    const ministryGroups = groupMinistriesByName(ministries);

    const ministryHtml = ministryGroups.length
      ? ministryGroups.map(group => {
          const activityHtml = group.items
            .slice()
            .sort((x, y) => Number(y.priority_score || 0) - Number(x.priority_score || 0))
            .map(m => `
              <li class="com-activity-row">
                <div class="news-meta">
                  <span>${escapeHtml(m.category || "정부활동")}</span>
                  <span>·</span>
                  <span>우선도 ${escapeHtml(m.priority_score || "-")}</span>
                </div>
                <p>${escapeHtml(m.summary_ko || "요약 정보가 없습니다.")}</p>
              </li>
            `).join("");

          return `
            <div class="com-ministry-card">
              <div class="com-ministry-head">
                <div class="com-ministry-title">
                  <h4>${escapeHtml(group.ministry_ko || "부처명 미상")}</h4>
                </div>
                <span class="com-ministry-count">${group.items.length}건</span>
              </div>

              <ul class="com-activity-list">
                ${activityHtml}
              </ul>
            </div>
          `;
        }).join("")
      : `<p class="empty">부처별 세부 요약이 없습니다.</p>`;

    return `
      <details class="news-card com-day-card" ${index === 0 ? "open" : ""}>
        <summary>
          <div>
            <div class="news-meta">
              <span>${escapeHtml(formatDate(a.published_date))}</span>
              <span>·</span>
              <span>${escapeHtml(a.source)}</span>
              <span>·</span>
              <span>${ministryGroups.length}개 부처 / ${ministries.length}건</span>
            </div>
            <h3 class="news-title">${escapeHtml(a.title_ko || a.title_original)}</h3>
            <p class="news-summary">${escapeHtml(a.summary_ko)}</p>
          </div>
        </summary>
        <div class="com-ministry-list">
          ${ministryHtml}
          <a class="source-link" ${articleLinkAttrs(a.url)}>원문 보기</a>
        </div>
      </details>
    `;
  }).join("");

  els.newsList.innerHTML = html;
}

function renderComTopNews() {
  const top = [...state.filtered].slice(0, 6);
  if (!top.length) {
    els.topNews.innerHTML = `<p class="empty">COM 주요활동이 없습니다.</p>`;
    return;
  }

  els.topNews.innerHTML = top.map(a => {
    const topMinistry = (a.ministries || [])
      .slice()
      .sort((x, y) => Number(y.priority_score || 0) - Number(x.priority_score || 0))[0];

    return `
      <a class="top-item" ${articleLinkAttrs(a.url)}>
        <strong>${escapeHtml(formatDate(a.published_date))} COM 주요활동</strong>
        <small>${escapeHtml(topMinistry?.ministry_ko || a.summary_ko || "부처별 활동 요약")} · 우선도 ${escapeHtml(a.importance_score)}</small>
      </a>
    `;
  }).join("");
}


function renderTopNews() {
  if (state.activeSection === "sns") {
    els.topNews.innerHTML = `<p class="empty">해당 섹션은 준비중입니다.</p>`;
    return;
  }

  if (state.activeSection === "com") {
    renderComTopNews();
    return;
  }

  const top = [...state.filtered]
    .sort((a, b) => b.importance_score - a.importance_score)
    .slice(0, 6);

  if (!top.length) {
    els.topNews.innerHTML = `<p class="empty">주요 뉴스가 없습니다.</p>`;
    return;
  }

  els.topNews.innerHTML = top.map(a => a.segment === "global" ? `<div class="top-item iraq-top-item">${iraqReader(a)}<small>${escapeHtml(a.source)} · ${escapeHtml(formatDate(a.published_date))} · 중요도 ${a.importance_score}</small>${iraqOriginalLink(a)}</div>` : `
    <a class="top-item" ${articleLinkAttrs(a.url)}>
      <strong>${escapeHtml(a.title_ko)}</strong>
      <small>${escapeHtml(a.source)} · ${escapeHtml(formatDate(a.published_date))} · 중요도 ${a.importance_score}</small>
    </a>
  `).join("");
}

function downloadCsv() {
  const headers = [
    "published_date", "source", "title_ko", "title_original", "summary_ko",
    "url", "language", "country", "organization", "keywords", "importance_score", "category"
  ];

  const rows = state.filtered.map(a => headers.map(h => {
    const value = h === "keywords" ? (a.keywords || []).join("|") : a[h];
    return escapeCsvCell(value);
  }).join(","));

  const csv = [headers.join(","), ...rows].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `bismayah-news-${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getCutoffDate(period) {
  if (period === "all") return null;
  const days = Number(period);
  const seoulDay = formatDate(new Date());
  return new Date(Date.parse(`${seoulDay}T00:00:00+09:00`) - days * 86400000);
}

function parseDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDate(value) {
  const d = parseDate(value);
  if (!d) return "-";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(d).reduce((acc, part) => {
    acc[part.type] = part.value;
    return acc;
  }, {});
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function formatDateTime(value) {
  const d = parseDate(value);
  if (!d) return value;
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    dateStyle: "medium",
    timeStyle: "short"
  }).format(d);
}

function unique(arr) {
  return [...new Set(arr)];
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(str) {
  return escapeHtml(str).replaceAll("`", "&#096;");
}

// Link entities are feed data. Only enable outbound web links.
function articleLinkAttrs(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") {
      return `href="${escapeAttr(url.href)}" target="_blank" rel="noopener noreferrer"`;
    }
  } catch { /* missing or non-web link */ }
  return "";
}

function escapeCsvCell(value) {
  const text = String(value ?? "");
  const safe = typeof value === "string" && /^[\s]*[=+\-@]/.test(text) ? "'" + text : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

[
  els.searchInput,
  els.periodFilter,
  els.countryFilter,
  els.orgFilter,
  els.sortFilter
].forEach(el => el.addEventListener("input", applyFilters));

els.sectionTabs.forEach(btn => {
  btn.addEventListener("click", () => {
    const nextSection = btn.dataset.section;
    if (state.activeSection === nextSection) return;
    state.activeSection = nextSection;
    updateSectionUI();

    // 섹션 전환 시 기본 기간은 1주일로 유지
    els.countryFilter.value = "all";
    els.orgFilter.value = "all";
    els.periodFilter.value = "7";
    hydrateFilters();
    if (state.activeSection === "com") {
      els.newsList.innerHTML = '<p class="loading">COM 주요활동을 불러오는 중입니다.</p>';
      els.topNews.innerHTML = "";
    }
    applyFilters();
  });
});

els.resetBtn.addEventListener("click", () => {
  els.searchInput.value = "";
  els.periodFilter.value = "7";
  els.countryFilter.value = "all";
  els.orgFilter.value = "all";
  els.sortFilter.value = "published";
  hydrateFilters();
  applyFilters();
});

els.downloadBtn.addEventListener("click", downloadCsv);

installComStyles();
updateSectionUI();
els.sortFilter.value = "published";
loadNews();
