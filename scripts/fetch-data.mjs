#!/usr/bin/env node
/**
 * Build the skin catalogue used by the game.
 *
 * Sources (both are Riot-published game data):
 *  - Data Dragon: https://developer.riotgames.com/docs/lol#data-dragon
 *    champion names, aliases, skin ids/names and the official splash/loading art.
 *  - CommunityDragon: https://communitydragon.org/
 *    a mirror of the League client's own game data, used here for the Riot
 *    skin-rarity classification, legacy flag, Chinese descriptions and skin lines.
 *
 * Run from the lol-skins folder:
 *   node scripts/fetch-data.mjs
 */

import { mkdir, writeFile } from "node:fs/promises";

const DDRAGON = "https://ddragon.leagueoflegends.com";
const CDRAGON =
  "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/zh_cn/v1";

const TIER = {
  kNoRarity: { tier: "N", label: "普通", rank: 0 },
  kRare: { tier: "R", label: "稀有", rank: 1 },
  kEpic: { tier: "SR", label: "史诗", rank: 2 },
  kLegendary: { tier: "SSR", label: "传说", rank: 3 },
  kMythic: { tier: "UR", label: "神话", rank: 4 },
  kUltimate: { tier: "EX", label: "终极", rank: 5 },
  kTranscendent: { tier: "EX", label: "圣堂", rank: 5 },
  kExalted: { tier: "EX", label: "臻藏", rank: 5 },
};

const clean = (value = "") =>
  String(value)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();

async function getJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

function inferRarity(name) {
  if (/联盟不朽/.test(name)) return "kTranscendent";
  if (/K\/DA ALL OUT 萨勒芬妮/.test(name)) return "kUltimate";
  return "kNoRarity";
}

const versions = await getJSON(`${DDRAGON}/api/versions.json`);
const version = versions[0];
const [championData, clientSkins, skinLines] = await Promise.all([
  getJSON(`${DDRAGON}/cdn/${version}/data/zh_CN/championFull.json`),
  getJSON(`${CDRAGON}/skins.json`),
  getJSON(`${CDRAGON}/skinlines.json`),
]);
const lineNames = new Map(skinLines.map((line) => [line.id, line.name]));
const skins = [];
const championMap = new Map();

for (const champion of Object.values(championData.data)) {
  // Data Dragon's zh_CN locale swaps the two localised fields:
  //   name  = champion title (黑暗之女)
  //   title = champion name  (安妮)
  const championName = champion.title || champion.name;
  const championTitle = champion.name;
  const numericId = Number(champion.key);

  championMap.set(numericId, {
    id: numericId,
    alias: champion.id,
    name: championName,
    title: championTitle,
    icon: `${DDRAGON}/cdn/${version}/img/champion/${champion.id}.png`,
  });

  for (const skin of champion.skins) {
    if (skin.num === 0 || skin.parentSkin !== undefined) continue;

    const id = Number(skin.id);
    const clientSkin = clientSkins[String(id)] || null;
    const rarityKey = clientSkin?.rarity || inferRarity(skin.name);
    const rarity = TIER[rarityKey] || TIER.kNoRarity;
    const lines = [
      ...new Set(
        (clientSkin?.skinLines || [])
          .map((line) => lineNames.get(line.id))
          .filter(Boolean),
      ),
    ];

    skins.push({
      id,
      num: skin.num,
      name: skin.name,
      championId: numericId,
      champion: championName,
      championTitle,
      championAlias: champion.id,
      championIcon: `${DDRAGON}/cdn/${version}/img/champion/${champion.id}.png`,
      tier: rarity.tier,
      rarity: rarity.label,
      rarityKey,
      rarityRank: rarity.rank,
      legacy: Boolean(clientSkin?.isLegacy),
      line: lines[0] || "经典",
      lines,
      description: clean(clientSkin?.description || ""),
      splash: `${DDRAGON}/cdn/img/champion/splash/${champion.id}_${skin.num}.jpg`,
      centered: `${DDRAGON}/cdn/img/champion/centered/${champion.id}_${skin.num}.jpg`,
      loading: `${DDRAGON}/cdn/img/champion/loading/${champion.id}_${skin.num}.jpg`,
    });
  }
}

skins.sort(
  (a, b) =>
    a.champion.localeCompare(b.champion, "zh-CN") ||
    a.name.localeCompare(b.name, "zh-CN"),
);

const tierOrder = ["N", "R", "SR", "SSR", "UR", "EX"];
const counts = Object.fromEntries(tierOrder.map((tier) => [tier, 0]));
for (const skin of skins) counts[skin.tier] += 1;

const lineCounts = new Map();
for (const skin of skins) {
  for (const line of skin.lines) lineCounts.set(line, (lineCounts.get(line) || 0) + 1);
}

const meta = {
  version,
  generatedAt: new Date().toISOString(),
  total: skins.length,
  counts,
  champions: [...championMap.values()]
    .map((champion) => ({
      ...champion,
      count: skins.filter((skin) => skin.championId === champion.id).length,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "zh-CN")),
  lines: [...lineCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-CN")),
};

await mkdir("data", { recursive: true });
await Promise.all([
  writeFile(
    "data/skins.js",
    `window.LOL_SKINS=${JSON.stringify(skins)};\nwindow.LOL_META=${JSON.stringify(meta)};\n`,
  ),
  writeFile("data/skins.json", JSON.stringify({ meta, skins })),
]);

console.log(
  `Wrote ${skins.length} skins for ${meta.champions.length} champions (Data Dragon ${version}).`,
);
console.log(
  tierOrder.map((tier) => `${tier} ${counts[tier]}`).join(" · "),
);
