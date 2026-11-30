const state = {
  articles: [],
  filtered: [],
  activeSection: "domestic",
  lastCollectionAt: "",
  collectionHealth: {}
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
  syncStatus: document.querySelector("#syncStatus"),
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
      border: 1px solid rgba(15,23,42,.10);
      border-radius: 16px;
      padding: 16px 18px;
      background: rgba(248,250,252,.85);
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
      color: #0f172a;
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
      background: #eef2f7;
      color: #475569;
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
      border-top: 1px solid rgba(15,23,42,.08);
    }

    .com-activity-row:first-child {
      padding-top: 0;
      margin-top: 0;
      border-top: 0;
    }

    .com-activity-row p {
      margin: 7px 0 0;
      color: #334155;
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


async function loadNews() {
  try {
    state.lastCollectionAt = "";
    state.collectionHealth = {};
    const legacyArticles = await loadLegacyNewsFiles();
    state.articles = legacyArticles.map(normalizeArticle);

    if (state.articles.length) {
      const latest = [...state.articles]
        .map(a => parseDate(a.published_date))
        .filter(Boolean)
        .sort((a, b) => b - a)[0];

      els.lastUpdated.textContent = state.lastCollectionAt
        ? `최근 수집 실행: ${formatDateTime(state.lastCollectionAt)}`
        : latest ? `최근 원문게재일: ${formatDateTime(latest.toISOString())}`
        : "뉴스 데이터 기준";
      renderCollectionHealth();

      hydrateFilters();
      applyFilters();
      return;
    }

    els.newsList.innerHTML = `<p class="empty">데이터를 불러오지 못했습니다. data/domestic-news.json 또는 data/overseas-news.json 파일을 확인하세요.</p>`;
    els.lastUpdated.textContent = "데이터 연결 오류";
  } catch (err) {
    console.error(err);
    els.newsList.innerHTML = `<p class="empty">데이터를 불러오지 못했습니다. 뉴스 데이터 파일을 확인하세요.</p>`;
    els.lastUpdated.textContent = "데이터 연결 오류";
  }
}

async function loadBismayahData(file) {
  const version = Date.now();
  const latest = new URL(file, "https://raw.githubusercontent.com/sultjung/bismayah2026/main/");
  latest.searchParams.set("v", version);

  try {
    const response = await fetch(latest, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (response.ok) return await response.json();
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
      if (Date.parse(data.generatedAt) > (Date.parse(state.lastCollectionAt)||0)) state.lastCollectionAt=data.generatedAt;
      state.collectionHealth[segment] = {status:data.collectionStatus || (data.incremental?.failed ? "partial" : "ok"), generatedAt:data.generatedAt, stats:data.incremental||{}, pending:data.pendingArticles?.length||0, lastNewArticleAt:data.lastNewArticleAt||"", apiError:data.apiError||"", sourceHealth:data.sourceHealth||{rssFailed:(data.debug||[]).filter(d=>d.query&&!d.ok).length,rssRateLimited:(data.debug||[]).filter(d=>d.query&&!d.ok&&/HTTP 429/.test(d.error||"")).length,sourceFailed:(data.debug||[]).filter(d=>!d.query&&(!d.ok||d.details?.some(x=>x.ok===false))).length}};
      const articles = Array.isArray(data.articles) ? data.articles : [];
      return articles.map((article) => normalizeLegacyArticle(article, data, segment));
    } catch (error) {
      state.collectionHealth[segment]={status:"error"};
      console.warn("News file load failed", file, error);
      return [];
    }
  }));
  return groups.flat();
}

function renderCollectionHealth() {
  const h=state.collectionHealth;
  const node=document.querySelector("#collectionHealth");
  const entries=[["domestic","국내"],["global","이라크"]];
  const stale=s=>!Number.isFinite(Date.parse(s?.generatedAt))||Date.now()-Date.parse(s.generatedAt)>3*3600000;
  const issue=entries.some(([k])=>h[k]?.status!=="ok"||stale(h[k]));
  els.syncStatus.classList.toggle("ok",!issue);
  els.syncStatus.style.backgroundColor=issue?"#d97706":"";
  if(!node)return;
  node.textContent=entries.map(([k,label])=>{
    const s=h[k];
    if(!s||s.status==="error")return label+" 데이터 연결 오류";
    const sh=s.sourceHealth||{};
    const status=s.apiError?"AI API 오류":s.stats.failed?"AI 번역 일부 실패":sh.rssFailed?"RSS 검색 일부 제한":sh.sourceFailed?"언론사 접속 일부 오류":s.pending?"번역 대기":s.status==="partial"?"일부 수집 오류":stale(s)?"수집 지연":"정상";
    return label+" "+status+" · 신규 "+(s.stats.added??"-")+"건"+(s.pending?" · 번역 대기 "+s.pending+"건":"")+
      (s.stats.failed?" · AI 실패 "+s.stats.failed+"건":"")+(sh.rssFailed?" · RSS 실패 "+sh.rssFailed+"건"+(sh.rssRateLimited?" (429 "+sh.rssRateLimited+"건)":""):"")+(sh.rssRecovered?" · RSS 재시도 성공 "+sh.rssRecovered+"건":"")+(sh.sourceFailed?" · 언론사 오류 "+sh.sourceFailed+"건":"")+
      (s.lastNewArticleAt?" · 마지막 신규 "+formatDateTime(s.lastNewArticleAt):"");
  }).join(" | ");
  node.style.color=issue?"#b45309":"";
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
    desc: "구글 한국 뉴스 기준, 최근 1주일 사이 “비스마야 / 한화 이라크 / 이라크 사업” 키워드가 기사에 명시된 결과만 표시합니다."
  },
  global: {
    title: "이라크 언론사",
    desc: "Google News RSS와 지정 이라크 현지 언론사 사이트를 함께 수집하여, Bismayah, Hanwha Iraq, NIC, 투자·주택·건설 관련 핵심 키워드 결과를 표시합니다."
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

  els.sectionTabs.forEach(btn => {
    btn.classList.toggle("active", btn.dataset.section === state.activeSection);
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

  filtered.sort((a, b) => {
    if (sort === "importance") return b.importance_score - a.importance_score;
    if (sort === "published") return parseDate(b.published_date) - parseDate(a.published_date);
    if (sort === "found") return parseDate(b.date_found) - parseDate(a.date_found);
    if (sort === "source") return a.source.localeCompare(b.source);
    return 0;
  });

  state.filtered = ["domestic", "global"].includes(state.activeSection) ? collapseRelatedNews(filtered) : filtered;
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

  if (!state.filtered.length) {
    els.newsList.innerHTML = `<p class="empty">조건에 맞는 기사가 없습니다.</p>`;
    return;
  }

  const html = state.filtered.slice(0, 200).map(a => `
    <article class="news-card">
      <div class="news-meta">
        <span title="${escapeAttr(a.publication_source==="publisher"?"원문 발행일":a.publication_source==="rss"?"RSS 발행일 (원문과 다를 수 있음)":"기존 발행일 미검증")}">${escapeHtml(a.representative_date || a.published_date ? formatDate(a.representative_date || a.published_date) : "발행일 미확인")}${a.published_date && a.publication_source==="legacy" ? ' (미검증)' : ''}</span>
        <span>·</span>
        <span>${escapeHtml(a.source)}</span>
        <span>·</span>
        <span>${escapeHtml(a.country)}</span>
        <span>·</span>
        <span>${escapeHtml(a.organization)}</span>
      </div>
      <h3 class="news-title">
        <a href="${escapeAttr(a.url)}" target="_blank" rel="noopener">${escapeHtml(a.title_ko)}</a>
      </h3>
      ${a.country === "Iraq" || a.segment === "global" && a.language !== "ko"
        ? `<p class="news-summary iraq-news-summary">${escapeHtml(a.summary_ko)}</p>`
        : ""}
      <div class="tag-row">
        <span class="tag importance">중요도 ${a.importance_score}</span>
        ${a.related_articles?.length ? `<span class="tag">관련기사 ${a.related_articles.length}건</span>` : ""}
        <span class="tag">${escapeHtml(a.category)}</span>
        ${(a.keywords || []).slice(0, 6).map(k => `<span class="tag">${escapeHtml(normalizeBismayahText(k))}</span>`).join("")}
      </div>
      ${a.related_articles?.length ? `<details class="related-news"><summary>관련기사 (${a.related_articles.length}건)</summary><ul>${a.related_articles.map(r => `<li><a href="${escapeAttr(r.url)}" target="_blank" rel="noopener">${escapeHtml(r.title_ko)}</a></li>`).join("")}</ul></details>` : ""}
    </article>
  `).join("");

  els.newsList.innerHTML = html;
}

function collapseRelatedNews(articles) {
  const parent = articles.map((_, index) => index);
  const find = index => parent[index] === index ? index : (parent[index] = find(parent[index]));
  const join = (a, b) => { parent[find(a)] = find(b); };
  for (let i = 0; i < articles.length; i += 1) {
    for (let j = i + 1; j < articles.length; j += 1) {
      if (sameNewsEvent(articles[i], articles[j])) join(i, j);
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
      source: item.source, published_date: item.published_date, title_ko: item.title_ko, url: item.url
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
          <a class="source-link" href="${escapeAttr(a.url)}" target="_blank" rel="noopener">원문 보기</a>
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
      <a class="top-item" href="${escapeAttr(a.url)}" target="_blank" rel="noopener">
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

  els.topNews.innerHTML = top.map(a => `
    <a class="top-item" href="${escapeAttr(a.url)}" target="_blank" rel="noopener">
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
    return `"${String(value ?? "").replaceAll('"', '""')}"`;
  }).join(","));

  const csv = [headers.join(","), ...rows].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `bismayah-news-${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function getCutoffDate(period) {
  if (period === "all") return null;
  const days = Number(period);
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(0, 0, 0, 0);
  return d;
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

[
  els.searchInput,
  els.periodFilter,
  els.countryFilter,
  els.orgFilter,
  els.sortFilter
].forEach(el => el.addEventListener("input", applyFilters));

els.sectionTabs.forEach(btn => {
  btn.addEventListener("click", () => {
    state.activeSection = btn.dataset.section;
    updateSectionUI();

    // 섹션 전환 시 기본 기간은 1주일로 유지
    els.countryFilter.value = "all";
    els.orgFilter.value = "all";
    els.periodFilter.value = "7";
    hydrateFilters();
    applyFilters();
  });
});

els.resetBtn.addEventListener("click", () => {
  els.searchInput.value = "";
  els.periodFilter.value = "7";
  els.countryFilter.value = "all";
  els.orgFilter.value = "all";
  els.sortFilter.value = "published";
  state.activeSection = "domestic";
  updateSectionUI();
  hydrateFilters();
  applyFilters();
});

els.downloadBtn.addEventListener("click", downloadCsv);

installComStyles();
updateSectionUI();
els.sortFilter.value = "published";
loadNews();
