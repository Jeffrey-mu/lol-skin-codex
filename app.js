/* ============================================================
   SKIN CODEX — game logic
   ============================================================ */

(() => {
  "use strict";

  const SKINS = Array.isArray(window.LOL_SKINS) ? window.LOL_SKINS : [];
  const META = window.LOL_META || {
    version: "—",
    total: SKINS.length,
    counts: {},
    champions: [],
    lines: [],
  };

  const TIERS = ["N", "R", "SR", "SSR", "UR", "EX"];
  const TIER_LABEL = { N: "普通", R: "稀有", SR: "史诗", SSR: "传说", UR: "神话", EX: "至臻" };
  const TIER_VAR = { N: "var(--n)", R: "var(--r)", SR: "var(--sr)", SSR: "var(--ssr)", UR: "var(--ur)", EX: "var(--ex)" };

  // The chest is free to open in this demo. These weights are game design,
  // not Riot's drop rates.
  const ODDS = { N: 55, R: 22, SR: 15, SSR: 5.5, UR: 2.2, EX: 0.3 };
  const TEN_PULL_GUARANTEE = { SR: 80, SSR: 14, UR: 5, EX: 1 };
  const DUPLICATE_ESSENCE = { N: 15, R: 40, SR: 100, SSR: 350, UR: 900, EX: 2500 };
  const CRAFT_COST = { N: 120, R: 300, SR: 800, SSR: 2400, UR: 6000, EX: 15000 };
  const PAGE_SIZE = 60;
  const STORAGE_KEY = "lol-skin-codex-v1";

  const $ = (id) => document.getElementById(id);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const fmt = (n) => Number(n || 0).toLocaleString("zh-CN");
  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[char]));

  const byId = new Map(SKINS.map((skin) => [skin.id, skin]));
  const pools = Object.fromEntries(TIERS.map((tier) => [tier, SKINS.filter((skin) => skin.tier === tier)]));

  function freshState() {
    return {
      v: 1,
      owned: [],
      favorites: [],
      essence: 0,
      essenceEarned: 0,
      opened: 0,
      duplicates: 0,
      history: [],
      achievements: [],
      createdAt: Date.now(),
    };
  }

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!raw || typeof raw !== "object") return freshState();
      const cleanIds = (value) =>
        [...new Set((Array.isArray(value) ? value : []).map(Number).filter((id) => byId.has(id)))];
      const owned = cleanIds(raw.owned);
      return {
        ...freshState(),
        ...raw,
        v: 1,
        owned,
        favorites: cleanIds(raw.favorites).filter((id) => owned.includes(id)),
        history: cleanIds(raw.history).slice(0, 12),
        essence: Math.max(0, Math.floor(Number(raw.essence) || 0)),
        essenceEarned: Math.max(0, Math.floor(Number(raw.essenceEarned) || 0)),
        opened: Math.max(0, Math.floor(Number(raw.opened) || 0)),
        duplicates: Math.max(0, Math.floor(Number(raw.duplicates) || 0)),
        achievements: Array.isArray(raw.achievements)
          ? raw.achievements.filter((id) => typeof id === "string")
          : [],
      };
    } catch {
      return freshState();
    }
  }

  let state = loadState();
  const owned = new Set(state.owned);
  const favorites = new Set(state.favorites);
  let history = state.history.slice();

  let currentView = "home";
  let visible = PAGE_SIZE;
  let drawing = false;
  let revealResults = null;
  let revealTimers = [];
  const TIER_HEX = { N: "#9aa7ba", R: "#4aa3ff", SR: "#b06cff", SSR: "#ffb347", UR: "#ff5d8f", EX: "#63f5ff" };

  const filters = {
    tier: "ALL",
    owned: "all",
    q: "",
    champion: "ALL",
    line: "ALL",
    sort: "default",
  };

  /* ---------- persistence and achievements ---------- */

  function persist() {
    state.owned = [...owned];
    state.favorites = [...favorites].filter((id) => owned.has(id));
    state.history = history.slice(0, 12);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.warn("Could not save the codex", error);
    }
  }

  const countTier = (tier) => [...owned].reduce((total, id) => total + (byId.get(id)?.tier === tier ? 1 : 0), 0);
  const uniqueChampions = () => new Set([...owned].map((id) => byId.get(id)?.championId).filter(Boolean)).size;

  const ACHIEVEMENTS = [
    { id: "first", icon: "✦", title: "第一箱", desc: "开启 1 个海克斯宝箱", goal: 1, value: () => state.opened },
    { id: "collect10", icon: "▤", title: "收藏家", desc: "收集 10 款皮肤", goal: 10, value: () => owned.size },
    { id: "collect50", icon: "▥", title: "图鉴新星", desc: "收集 50 款皮肤", goal: 50, value: () => owned.size },
    { id: "collect200", icon: "▦", title: "收藏家 II", desc: "收集 200 款皮肤", goal: 200, value: () => owned.size },
    { id: "collect500", icon: "▧", title: "图鉴大师", desc: "收集 500 款皮肤", goal: 500, value: () => owned.size },
    { id: "collect1000", icon: "▩", title: "千皮收藏", desc: "收集 1,000 款皮肤", goal: 1000, value: () => owned.size },
    { id: "all", icon: "♛", title: "全图鉴", desc: "收集全部皮肤", goal: Math.max(1, META.total), value: () => owned.size },
    { id: "ssr1", icon: "★", title: "传说降临", desc: "获得 1 款传说皮肤", goal: 1, value: () => countTier("SSR") },
    { id: "ur1", icon: "✧", title: "神话降临", desc: "获得 1 款神话皮肤", goal: 1, value: () => countTier("UR") },
    { id: "ex1", icon: "❖", title: "至臻之光", desc: "获得 1 款至臻皮肤", goal: 1, value: () => countTier("EX") },
    { id: "champ10", icon: "⚔", title: "英雄足迹", desc: "收集 10 位不同英雄的皮肤", goal: 10, value: uniqueChampions },
    { id: "champ50", icon: "⚑", title: "符文之地", desc: "收集 50 位不同英雄的皮肤", goal: 50, value: uniqueChampions },
    { id: "open100", icon: "◈", title: "开箱达人", desc: "开启 100 个海克斯宝箱", goal: 100, value: () => state.opened },
    { id: "dup50", icon: "◇", title: "重复美学", desc: "累计分解 50 个重复皮肤", goal: 50, value: () => state.duplicates },
    { id: "essence10k", icon: "◆", title: "精粹大亨", desc: "累计获得 10,000 橙色精粹", goal: 10000, value: () => state.essenceEarned },
  ];

  function syncAchievements(silent = false) {
    const unlocked = new Set(state.achievements);
    const newly = [];
    for (const achievement of ACHIEVEMENTS) {
      if (!unlocked.has(achievement.id) && achievement.value() >= achievement.goal) {
        unlocked.add(achievement.id);
        newly.push(achievement);
      }
    }
    if (!newly.length) return;
    state.achievements = [...unlocked];
    persist();
    if (!silent) {
      newly.forEach((achievement, index) => {
        setTimeout(() => showToast(`成就解锁 · ${achievement.title}`, "gold"), index * 450);
      });
    }
  }

  /* ---------- random draws ---------- */

  function pickWeighted(weights) {
    const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
    let roll = Math.random() * total;
    for (const [key, weight] of Object.entries(weights)) {
      roll -= weight;
      if (roll < 0) return key;
    }
    return Object.keys(weights).at(-1);
  }

  function drawOne(forcedTier = null) {
    const tier = forcedTier || pickWeighted(ODDS);
    const pool = pools[tier]?.length ? pools[tier] : SKINS;
    const missing = pool.filter((skin) => !owned.has(skin.id));
    const source = missing.length ? missing : pool;
    const skin = source[Math.floor(Math.random() * source.length)];
    const isNew = !owned.has(skin.id);
    let essenceGain = 0;

    if (isNew) {
      owned.add(skin.id);
    } else {
      essenceGain = DUPLICATE_ESSENCE[skin.tier] || 0;
      state.essence += essenceGain;
      state.essenceEarned += essenceGain;
      state.duplicates += 1;
    }

    state.opened += 1;
    history = [skin.id, ...history.filter((id) => id !== skin.id)].slice(0, 12);
    return { skin, isNew, essenceGain };
  }

  function startDraw(count) {
    if (drawing || !SKINS.length) return;
    drawing = true;
    const results = [];
    for (let index = 0; index < count; index += 1) {
      const forced = count === 10 && index === count - 1 ? pickWeighted(TEN_PULL_GUARANTEE) : null;
      results.push(drawOne(forced));
    }
    persist();
    syncAchievements();
    renderHome();
    renderAchievements();
    if (currentView === "collection") renderCollection();
    showReveal(results);
  }

  /* ---------- home ---------- */

  function renderHome() {
    const percent = META.total ? (owned.size / META.total) * 100 : 0;
    $("statOwned").textContent = fmt(owned.size);
    $("statPercent").textContent = `${percent.toFixed(1)}%`;
    $("statTop").textContent = fmt(countTier("SSR") + countTier("UR") + countTier("EX"));
    $("statEssence").textContent = fmt(state.essence);
    $("essenceLabel").textContent = fmt(state.essence);
    renderRecent();
  }

  function recentCard(skin) {
    return `<article class="recent-card tier-${skin.tier}" data-id="${skin.id}" role="button" tabindex="0" aria-label="查看 ${esc(skin.name)}">
      <div class="recent-art"><img src="${esc(skin.loading)}" alt="" loading="lazy" data-fallback="${esc(skin.championIcon)}"></div>
      <div class="recent-copy"><span>${TIER_LABEL[skin.tier]} · ${esc(skin.champion)}</span><strong>${esc(skin.name)}</strong></div>
    </article>`;
  }

  function renderRecent() {
    const items = history.map((id) => byId.get(id)).filter((skin) => skin && owned.has(skin.id)).slice(0, 10);
    $("recentRow").innerHTML = items.length
      ? items.map(recentCard).join("")
      : `<div class="recent-empty"><b>◈</b><span>还没有开过箱。开启第一个海克斯宝箱吧。</span></div>`;
  }

  function setFeatured() {
    const featured =
      SKINS.find((skin) => skin.tier === "EX" && /阿狸/.test(skin.name)) ||
      SKINS.find((skin) => skin.tier === "EX") ||
      SKINS.find((skin) => skin.tier === "UR") ||
      SKINS[0];
    if (!featured) return;
    const card = $("featuredCard");
    card.className = `featured-card tier-${featured.tier}`;
    card.dataset.id = featured.id;
    card.setAttribute("aria-label", `查看 ${featured.name}`);
    $("featuredArt").src = featured.centered;
    $("featuredArt").alt = featured.name;
    $("featuredArt").dataset.fallback = featured.splash;
    $("featuredArt").dataset.fallback2 = featured.championIcon;
    $("featuredTier").textContent = TIER_LABEL[featured.tier];
    $("featuredChampion").textContent = `${featured.champion} · ${featured.rarity}`;
    $("featuredName").textContent = featured.name;
  }

  /* ---------- collection ---------- */

  function updateOwnedChips() {
    const missing = Math.max(0, META.total - owned.size);
    $("ownedChips").innerHTML = [
      ["all", "全部", META.total],
      ["owned", "已拥有", owned.size],
      ["missing", "未拥有", missing],
    ]
      .map(([key, label, count]) => `<button class="chip ${filters.owned === key ? "active" : ""}" data-owned="${key}">${label}<span>${fmt(count)}</span></button>`)
      .join("");
  }

  function updateTierChips() {
    $$("#tierChips .chip").forEach((chip) => {
      chip.classList.toggle("active", chip.dataset.tier === filters.tier);
    });
  }

  function getFilteredSkins() {
    const query = filters.q.trim().toLowerCase();
    let list = SKINS.filter((skin) => {
      if (filters.tier !== "ALL" && skin.tier !== filters.tier) return false;
      const hasSkin = owned.has(skin.id);
      if (filters.owned === "owned" && !hasSkin) return false;
      if (filters.owned === "missing" && hasSkin) return false;
      if (filters.champion !== "ALL" && String(skin.championId) !== filters.champion) return false;
      if (filters.line !== "ALL" && skin.line !== filters.line) return false;
      if (query) {
        const haystack = `${skin.name} ${skin.champion} ${skin.championTitle} ${skin.line}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    if (filters.sort === "rarity") {
      list = [...list].sort((a, b) => b.rarityRank - a.rarityRank || a.champion.localeCompare(b.champion, "zh-CN"));
    } else if (filters.sort === "name") {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    }
    return list;
  }

  function skinCard(skin) {
    const hasSkin = owned.has(skin.id);
    const isFavorite = favorites.has(skin.id);
    return `<article class="skin-card tier-${skin.tier} ${hasSkin ? "owned" : "locked"}" data-id="${skin.id}" role="button" tabindex="0" aria-label="${esc(skin.name)}，${hasSkin ? "已拥有" : "未拥有"}">
      <div class="skin-art">
        ${hasSkin
          ? `<img src="${esc(skin.loading)}" alt="${esc(skin.name)}" loading="lazy" decoding="async" data-fallback="${esc(skin.championIcon)}">`
          : `<img src="${esc(skin.loading)}" alt="" loading="lazy" decoding="async" data-fallback="${esc(skin.championIcon)}"><span class="lock-mark" aria-hidden="true">✦</span>`}
        <span class="tier-badge">${TIER_LABEL[skin.tier]}</span>
        ${hasSkin && isFavorite ? `<span class="fav-mark" aria-hidden="true">★</span>` : ""}
      </div>
      <div class="skin-info">
        <span class="skin-champ">${esc(skin.champion)}</span>
        <strong>${esc(skin.name)}</strong>
        <span class="skin-line">${esc(skin.line)}</span>
      </div>
      ${hasSkin ? `<button class="fav-btn ${isFavorite ? "active" : ""}" data-fav="${skin.id}" aria-label="${isFavorite ? "取消收藏" : "收藏"} ${esc(skin.name)}" title="${isFavorite ? "取消收藏" : "收藏"}">${isFavorite ? "★" : "☆"}</button>` : ""}
    </article>`;
  }

  function renderCollection() {
    if (!SKINS.length) return;
    const percent = META.total ? (owned.size / META.total) * 100 : 0;
    $("completionRing").style.setProperty("--pct", percent.toFixed(2));
    $("completionPercent").textContent = `${percent.toFixed(1)}%`;
    $("collectionSub").textContent = `收录 ${fmt(META.total)} 款皮肤 · ${fmt(META.champions.length)} 位英雄 · 数据版本 ${META.version}`;
    $("collectionCount").textContent = `已收集 ${fmt(owned.size)} / ${fmt(META.total)}（${percent.toFixed(1)}%）`;
    updateOwnedChips();
    updateTierChips();

    const filtered = getFilteredSkins();
    if (visible > filtered.length) visible = filtered.length;
    const shown = filtered.slice(0, visible);
    $("collectionFilterCount").textContent = `筛选结果 ${fmt(filtered.length)} 款 · 当前显示 ${fmt(shown.length)} 款`;
    $("collectionGrid").innerHTML = shown.length
      ? shown.map(skinCard).join("")
      : `<div class="empty-state"><b>◌</b><span>没有匹配的皮肤，换个筛选条件试试。</span></div>`;

    const more = filtered.length - shown.length;
    $("loadMore").hidden = more <= 0;
    $("loadMore").textContent = more > 0 ? `加载更多（剩余 ${fmt(more)} 款）` : "加载更多";
  }

  /* ---------- detail ---------- */

  function updateDetailFavorite(id) {
    const button = $("detailFavorite");
    if (!button || !owned.has(id)) return;
    const isFavorite = favorites.has(id);
    button.textContent = isFavorite ? "★ 已收藏" : "☆ 收藏";
    button.classList.toggle("active", isFavorite);
    button.setAttribute("aria-pressed", String(isFavorite));
  }

  function openDetail(id) {
    const skin = byId.get(id);
    if (!skin) return;
    const hasSkin = owned.has(id);
    const cost = CRAFT_COST[skin.tier] || 0;
    const detailShell = $("detailLayer").querySelector(".detail-shell");
    detailShell.className = `modal-shell detail-shell tier-${skin.tier}`;
    $("detailLayer").dataset.id = String(id);

    const splash = $("detailSplash");
    splash.src = skin.splash;
    splash.alt = skin.name;
    splash.dataset.fallback = skin.championIcon;
    const splashBg = $("detailSplashBg");
    splashBg.src = skin.splash;
    splashBg.dataset.fallback = skin.loading;

    $("detailChampionIcon").src = skin.championIcon;
    $("detailChampionIcon").alt = skin.champion;
    $("detailChampion").textContent = skin.champion;
    $("detailChampionTitle").textContent = skin.championTitle;
    $("detailName").textContent = skin.name;
    $("detailLine").textContent = `${skin.line} · ${skin.rarity}${skin.legacy ? " · 限定" : ""}`;
    $("detailDescription").textContent = skin.description || "";
    $("detailRarity").textContent = `稀有度 · ${skin.rarity}`;
    $("detailStatus").textContent = hasSkin ? "状态 · 已拥有" : "状态 · 未拥有";
    $("detailTier").textContent = TIER_LABEL[skin.tier];
    $("detailLegacy").hidden = !skin.legacy;

    const favoriteButton = $("detailFavorite");
    favoriteButton.hidden = !hasSkin;
    favoriteButton.setAttribute("aria-pressed", String(favorites.has(id)));
    updateDetailFavorite(id);

    const craftButton = $("detailCraft");
    craftButton.hidden = hasSkin;
    craftButton.disabled = state.essence < cost;
    craftButton.textContent = `合成 · ${fmt(cost)} 精粹`;
    craftButton.title = state.essence < cost ? `还差 ${fmt(cost - state.essence)} 橙色精粹` : "使用橙色精粹合成";

    $("detailLayer").hidden = false;
    document.body.classList.add("modal-open");
    $("detailClose").focus({ preventScroll: true });
  }

  function closeDetail() {
    $("detailLayer").hidden = true;
    unlockBody();
  }

  function toggleFavorite(id) {
    if (!owned.has(id)) return;
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    persist();
    syncAchievements();
    renderCollection();
    updateDetailFavorite(id);
    const skin = byId.get(id);
    showToast(favorites.has(id) ? `已收藏 ${skin.name}` : `已取消收藏 ${skin.name}`);
  }

  function craftSkin(id) {
    const skin = byId.get(id);
    if (!skin || owned.has(id)) return;
    const cost = CRAFT_COST[skin.tier] || 0;
    if (state.essence < cost) {
      showToast(`还差 ${fmt(cost - state.essence)} 橙色精粹`);
      return;
    }
    state.essence -= cost;
    owned.add(id);
    history = [id, ...history.filter((item) => item !== id)].slice(0, 12);
    persist();
    syncAchievements();
    renderHome();
    renderCollection();
    renderAchievements();
    openDetail(id);
    showToast(`已合成 ${skin.name}`, "gold");
  }

  /* ---------- reveal ---------- */

  function chestMarkup() {
    return `<div class="hex-chest">
      <span class="chest-lid"></span>
      <span class="chest-body"><i class="chest-seam"></i><b class="chest-lock">✦</b></span>
    </div>`;
  }

  function schedule(fn, ms) {
    const id = setTimeout(fn, ms);
    revealTimers.push(id);
    return id;
  }

  function clearRevealTimers() {
    revealTimers.forEach(clearTimeout);
    revealTimers = [];
  }

  function setRevealTier(tier) {
    $("revealLayer").style.setProperty("--tier-color", TIER_HEX[tier] || TIER_HEX.N);
    $("revealStage").className = `tier-${tier}`;
  }

  function flash() {
    const element = $("revealFlash");
    if (!element) return;
    element.classList.remove("boom");
    void element.offsetWidth;
    element.classList.add("boom");
  }

  function shake() {
    const shell = document.querySelector("#revealLayer .reveal-shell");
    if (!shell) return;
    shell.classList.remove("shake");
    void shell.offsetWidth;
    shell.classList.add("shake");
    schedule(() => shell.classList.remove("shake"), 650);
  }

  function particleHTML(tier) {
    const count = { N: 8, R: 12, SR: 18, SSR: 26, UR: 32, EX: 40 }[tier] || 10;
    const particles = Array.from({ length: count }, (_, index) => {
      const angle = Math.round((360 / count) * index + (Math.random() * 18 - 9));
      const distance = Math.round(90 + Math.random() * 130);
      const size = (2 + Math.random() * 3.5).toFixed(1);
      const delay = Math.round(Math.random() * 220);
      return `<i style="--a:${angle}deg;--d:${distance}px;--s:${size}px;--delay:${delay}ms"></i>`;
    }).join("");
    return `<div class="particles" aria-hidden="true">${particles}</div>`;
  }

  function ritualIntro() {
    return `<div class="ritual-intro">
      <div class="ritual-portal" aria-hidden="true">
        <span class="portal-ring a"></span>
        <span class="portal-ring b"></span>
        <span class="portal-ring c"></span>
      </div>
      <div class="ritual-chest">${chestMarkup()}</div>
      <p class="ritual-text">海克斯能量正在汇聚<span class="dots"><i></i><i></i><i></i></span></p>
    </div>`;
  }

  function ritualBurst(skin) {
    return `<div class="ritual-burst">
      <div class="burst-rays" aria-hidden="true"></div>
      <div class="burst-core" aria-hidden="true"></div>
      ${particleHTML(skin.tier)}
      <p class="ritual-text">${TIER_LABEL[skin.tier]}共鸣</p>
    </div>`;
  }

  function singleReveal(result) {
    const { skin, isNew, essenceGain } = result;
    return `<div class="reveal-single-wrap">
      <div class="reveal-rays" aria-hidden="true"></div>
      <div class="reveal-rank tier-${skin.tier}">${TIER_LABEL[skin.tier]}</div>
      ${particleHTML(skin.tier)}
      <div class="reveal-card tier-${skin.tier}" id="revealCard">
        <div class="reveal-face back">✦<span>HEXTECH</span></div>
        <div class="reveal-face front">
          <img src="${esc(skin.centered)}" alt="${esc(skin.name)}" data-fallback="${esc(skin.splash)}" data-fallback2="${esc(skin.championIcon)}">
          <div class="reveal-gradient"></div>
          <div class="reveal-top">
            <span class="tier-badge">${TIER_LABEL[skin.tier]}</span>
            ${isNew ? `<span class="new-badge">NEW</span>` : `<span class="dup-badge">重复 +${fmt(essenceGain)} ◆</span>`}
          </div>
          <div class="reveal-copy">
            <span class="skin-champ">${esc(skin.champion)} · ${esc(skin.rarity)}</span>
            <h2>${esc(skin.name)}</h2>
            <p>${esc(skin.line)}</p>
          </div>
        </div>
      </div>
    </div>`;
  }

  function miniCard(result, index) {
    const { skin, isNew } = result;
    return `<article class="mini-card tier-${skin.tier}" style="--i:${index}">
      <div class="mini-art">
        <img src="${esc(skin.loading)}" alt="${esc(skin.name)}" loading="lazy" data-fallback="${esc(skin.championIcon)}">
        <span class="mini-back" aria-hidden="true">✦</span>
        <span class="tier-badge">${TIER_LABEL[skin.tier]}</span>
      </div>
      <div class="mini-copy">
        <strong>${esc(skin.name)}</strong>
        <span>${esc(skin.champion)}${isNew ? " · NEW" : ""}</span>
      </div>
    </article>`;
  }

  function multiReveal(results) {
    const newCount = results.filter((result) => result.isNew).length;
    const duplicateCount = results.length - newCount;
    const essence = results.reduce((sum, result) => sum + result.essenceGain, 0);
    const best = results.reduce((a, b) => (b.skin.rarityRank > a.skin.rarityRank ? b : a), results[0]);
    return `<div class="ten-ritual tier-${best.skin.tier}">
      <p class="ritual-text">十连共鸣 · 命运正在展开<span class="dots"><i></i><i></i><i></i></span></p>
      <div class="multi-grid">${results.map(miniCard).join("")}</div>
      <div class="ten-best" id="tenBest" hidden><span>本次最高稀有度</span><b>${TIER_LABEL[best.skin.tier]}</b></div>
      <div class="multi-summary" id="tenSummary" hidden>获得 <b>${newCount}</b> 款新皮肤${duplicateCount ? `，<b>${duplicateCount}</b> 个重复分解为 <b>+${fmt(essence)}</b> 精粹` : ""}</div>
    </div>`;
  }

  function revealActions(count) {
    return count === 1
      ? `<button class="btn primary" id="revealDone">收下</button>
         <button class="btn ghost" id="revealDetail">查看详情</button>
         <button class="btn ghost" id="revealAgain">再开一箱</button>`
      : `<button class="btn primary" id="revealDone">全部收下</button>
         <button class="btn ghost" id="revealAgain">再来十连</button>`;
  }

  function bindRevealActions(count) {
    $("revealDone")?.addEventListener("click", closeReveal);
    $("revealDetail")?.addEventListener("click", () => {
      const id = revealResults?.[0]?.skin.id;
      closeReveal();
      if (id) setTimeout(() => openDetail(id), 120);
    });
    $("revealAgain")?.addEventListener("click", () => {
      closeReveal();
      setTimeout(() => startDraw(count), 120);
    });
  }

  function showReveal(results) {
    revealResults = results;
    const layer = $("revealLayer");
    const stage = $("revealStage");
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    clearRevealTimers();
    layer.hidden = false;
    document.body.classList.add("modal-open");
    $("revealClose").focus({ preventScroll: true });
    $("revealActions").innerHTML = "";
    stage.innerHTML = "";

    if (results.length === 1) {
      const result = results[0];
      const skin = result.skin;
      setRevealTier(skin.tier);
      stage.innerHTML = ritualIntro();
      schedule(() => {
        if (layer.hidden) return;
        stage.innerHTML = ritualBurst(skin);
        flash();
      }, reduced ? 20 : 760);
      schedule(() => {
        if (layer.hidden) return;
        stage.innerHTML = singleReveal(result);
        const card = $("revealCard");
        schedule(() => card?.classList.add("entered"), reduced ? 0 : 80);
        schedule(() => {
          card?.classList.add("flipped");
          flash();
          if (skin.rarityRank >= 3) shake();
        }, reduced ? 40 : 560);
        schedule(() => {
          $("revealActions").innerHTML = revealActions(1);
          bindRevealActions(1);
        }, reduced ? 60 : 940);
      }, reduced ? 40 : 1420);
    } else {
      const best = results.reduce((a, b) => (b.skin.rarityRank > a.skin.rarityRank ? b : a), results[0]);
      setRevealTier(best.skin.tier);
      stage.innerHTML = multiReveal(results);
      schedule(() => {
        $$(".mini-card", stage).forEach((card, index) => {
          schedule(() => card.classList.add("revealed"), reduced ? 0 : index * 95);
        });
      }, reduced ? 10 : 680);
      schedule(() => {
        const bestElement = $("tenBest");
        const summary = $("tenSummary");
        if (bestElement) bestElement.hidden = false;
        if (summary) summary.hidden = false;
        $("revealActions").innerHTML = revealActions(results.length);
        bindRevealActions(results.length);
        flash();
      }, reduced ? 40 : 680 + results.length * 95 + 380);
    }
  }

  function closeReveal() {
    clearRevealTimers();
    $("revealLayer").hidden = true;
    $("revealStage").innerHTML = "";
    $("revealStage").className = "";
    $("revealActions").innerHTML = "";
    $("revealLayer").style.removeProperty("--tier-color");
    revealResults = null;
    drawing = false;
    unlockBody();
    renderHome();
    if (currentView === "collection") renderCollection();
    renderAchievements();
  }

  /* ---------- about / toast ---------- */

  function openAbout() {
    $("aboutMeta").textContent = `数据版本 ${META.version} · 生成于 ${new Date(META.generatedAt).toLocaleString("zh-CN")} · ${fmt(META.total)} 款皮肤`;
    $("aboutLayer").hidden = false;
    document.body.classList.add("modal-open");
    $("aboutClose").focus({ preventScroll: true });
  }

  function closeAbout() {
    $("aboutLayer").hidden = true;
    unlockBody();
  }

  function unlockBody() {
    if ($("revealLayer").hidden && $("detailLayer").hidden && $("aboutLayer").hidden) {
      document.body.classList.remove("modal-open");
    }
  }

  function showToast(message, tone = "") {
    const element = document.createElement("div");
    element.className = `toast ${tone}`;
    element.textContent = message;
    $("toastStack").append(element);
    setTimeout(() => {
      element.classList.add("out");
      setTimeout(() => element.remove(), 320);
    }, 2600);
  }

  /* ---------- views ---------- */

  function showView(name, scroll = true) {
    currentView = name;
    $$(".view").forEach((section) => {
      const active = section.id === `${name}View`;
      section.hidden = !active;
      section.classList.toggle("active", active);
    });
    $$(".topnav [data-view], .dock [data-view]").forEach((button) => {
      const active = button.dataset.view === name;
      button.classList.toggle("active", active);
      if (button.closest(".dock")) {
        if (active) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
      }
    });
    if (name === "home") renderHome();
    if (name === "collection") renderCollection();
    if (name === "achievements") renderAchievements();
    if (scroll) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderAchievements() {
    const unlocked = new Set(state.achievements);
    const done = ACHIEVEMENTS.filter((achievement) => unlocked.has(achievement.id)).length;
    $("achievementSub").textContent = `已完成 ${done} 项 · 开箱 ${fmt(state.opened)} 次 · 重复 ${fmt(state.duplicates)} 次`;
    $("achievementCount").textContent = `${done} / ${ACHIEVEMENTS.length}`;
    $("achievementGrid").innerHTML = ACHIEVEMENTS.map((achievement) => {
      const value = Math.min(achievement.goal, achievement.value());
      const percent = Math.min(100, (value / achievement.goal) * 100);
      const complete = value >= achievement.goal;
      return `<article class="achievement ${complete ? "done" : ""}">
        <div class="achievement-icon" aria-hidden="true">${achievement.icon}</div>
        <div class="achievement-body">
          <h3>${esc(achievement.title)}</h3>
          <p>${esc(achievement.desc)}</p>
          <div class="achievement-progress">
            <div class="achievement-track"><div class="achievement-fill" style="width:${percent.toFixed(1)}%"></div></div>
            <span>${fmt(value)} / ${fmt(achievement.goal)}</span>
          </div>
        </div>
      </article>`;
    }).join("");
  }

  /* ---------- chrome ---------- */

  function buildChrome() {
    $("patchLabel").textContent = META.version;
    $("totalLabel").textContent = fmt(META.total);
    $("totalLabel2").textContent = fmt(META.total);
    $("championLabel").textContent = fmt(META.champions.length);

    const tierItems = [
      { key: "ALL", label: "全部", count: META.total, color: "var(--gold)" },
      ...TIERS.map((tier) => ({ key: tier, label: TIER_LABEL[tier], count: META.counts[tier] || 0, color: TIER_VAR[tier] })),
    ];
    $("tierChips").innerHTML = tierItems
      .map((item) => `<button class="chip ${filters.tier === item.key ? "active" : ""}" data-tier="${item.key}" style="--tier-color:${item.color}">${item.label}<span>${fmt(item.count)}</span></button>`)
      .join("");
    updateOwnedChips();

    $("championSelect").innerHTML = `<option value="ALL">全部英雄（${fmt(META.champions.length)}）</option>` +
      META.champions.map((champion) => `<option value="${champion.id}">${esc(champion.name)} · ${fmt(champion.count)}</option>`).join("");

    const lines = META.lines.filter((line) => line.count >= 2);
    $("lineSelect").innerHTML = `<option value="ALL">全部系列（${fmt(lines.length)}）</option>` +
      lines.map((line) => `<option value="${esc(line.name)}">${esc(line.name)} · ${fmt(line.count)}</option>`).join("");

    $("oddsList").innerHTML = TIERS.map((tier) => {
      const percent = ODDS[tier];
      return `<div class="odds-row tier-${tier}" style="--tier-color:${TIER_VAR[tier]}">
        <b>${TIER_LABEL[tier]}</b>
        <div class="odds-track"><div class="odds-fill" style="width:${percent}%"></div></div>
        <span>${percent}%</span>
      </div>`;
    }).join("");
  }

  function bindEvents() {
    document.addEventListener("click", (event) => {
      const nav = event.target.closest("[data-view]");
      if (nav) {
        event.preventDefault();
        showView(nav.dataset.view);
      }
    });

    $("heroOpen").addEventListener("click", () => startDraw(1));
    $("openOne").addEventListener("click", () => startDraw(1));
    $("openTen").addEventListener("click", () => startDraw(10));
    $("heroCollection").addEventListener("click", () => showView("collection"));

    $("searchInput").addEventListener("input", (event) => {
      filters.q = event.target.value;
      visible = PAGE_SIZE;
      renderCollection();
    });
    $("championSelect").addEventListener("change", (event) => {
      filters.champion = event.target.value;
      visible = PAGE_SIZE;
      renderCollection();
    });
    $("lineSelect").addEventListener("change", (event) => {
      filters.line = event.target.value;
      visible = PAGE_SIZE;
      renderCollection();
    });
    $("sortSelect").addEventListener("change", (event) => {
      filters.sort = event.target.value;
      visible = PAGE_SIZE;
      renderCollection();
    });
    $("tierChips").addEventListener("click", (event) => {
      const chip = event.target.closest("[data-tier]");
      if (!chip) return;
      filters.tier = chip.dataset.tier;
      visible = PAGE_SIZE;
      renderCollection();
    });
    $("ownedChips").addEventListener("click", (event) => {
      const chip = event.target.closest("[data-owned]");
      if (!chip) return;
      filters.owned = chip.dataset.owned;
      visible = PAGE_SIZE;
      renderCollection();
    });
    $("loadMore").addEventListener("click", () => {
      visible += PAGE_SIZE;
      renderCollection();
    });

    $("collectionGrid").addEventListener("click", (event) => {
      const favorite = event.target.closest("[data-fav]");
      if (favorite) {
        event.stopPropagation();
        toggleFavorite(Number(favorite.dataset.fav));
        return;
      }
      const card = event.target.closest("[data-id]");
      if (card) openDetail(Number(card.dataset.id));
    });
    $("collectionGrid").addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const card = event.target.closest("[data-id]");
      if (!card) return;
      event.preventDefault();
      openDetail(Number(card.dataset.id));
    });

    $("recentRow").addEventListener("click", (event) => {
      const card = event.target.closest("[data-id]");
      if (card) openDetail(Number(card.dataset.id));
    });
    $("recentRow").addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const card = event.target.closest("[data-id]");
      if (!card) return;
      event.preventDefault();
      openDetail(Number(card.dataset.id));
    });

    $("featuredCard").addEventListener("click", () => openDetail(Number($("featuredCard").dataset.id)));
    $("featuredCard").addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openDetail(Number($("featuredCard").dataset.id));
      }
    });

    $("revealClose").addEventListener("click", closeReveal);
    $("revealLayer").querySelector("[data-close-reveal]")?.addEventListener("click", closeReveal);
    $("detailClose").addEventListener("click", closeDetail);
    $("detailLayer").querySelector("[data-close-detail]")?.addEventListener("click", closeDetail);
    $("aboutClose").addEventListener("click", closeAbout);
    $("aboutDone").addEventListener("click", closeAbout);
    $("aboutLayer").querySelector("[data-close-about]")?.addEventListener("click", closeAbout);
    $("aboutButton").addEventListener("click", openAbout);
    $("dockAbout").addEventListener("click", openAbout);

    $("detailFavorite").addEventListener("click", () => {
      const id = Number($("detailLayer").dataset.id);
      if (id) toggleFavorite(id);
    });
    $("detailCraft").addEventListener("click", () => {
      const id = Number($("detailLayer").dataset.id);
      if (id) craftSkin(id);
    });

    $("resetButton").addEventListener("click", () => {
      if (!confirm("确定要清空当前图鉴和收藏吗？此操作无法撤销。")) return;
      localStorage.removeItem(STORAGE_KEY);
      location.reload();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (!$("detailLayer").hidden) closeDetail();
      else if (!$("revealLayer").hidden) closeReveal();
      else if (!$("aboutLayer").hidden) closeAbout();
    });

    document.addEventListener("error", (event) => {
      const image = event.target;
      if (!(image instanceof HTMLImageElement)) return;
      const fallback = image.dataset.fallback;
      const fallback2 = image.dataset.fallback2;
      if (fallback && image.src !== fallback) {
        image.src = fallback;
      } else if (fallback2 && image.src !== fallback2) {
        image.src = fallback2;
      } else {
        image.style.opacity = "0";
      }
    }, true);
  }

  /* ---------- boot ---------- */

  function boot() {
    if (!SKINS.length) {
      document.body.innerHTML = `<main style="padding:80px 24px;text-align:center;font-family:system-ui;color:#e9eef9">
        <h1>皮肤数据没有加载</h1>
        <p style="color:#93a0b7">请确认 data/skins.js 存在，然后刷新页面。</p>
      </main>`;
      return;
    }
    setFeatured();
    buildChrome();
    bindEvents();
    syncAchievements(true);
    renderHome();
    renderAchievements();
    renderCollection();
    showView("home", false);
  }

  boot();
})();
