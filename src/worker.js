import campaign from './campaign.js';
import INDEX_HTML from "../index.html";
import { archivedScores, archivedSolo } from "./archived-scores.js";
import analyticsPanel from "./analytics-panel.html" with {type:"text"};
import {logActivity,analytics} from "./metrics-api.js";
import trainingCSS from "./training.css" with {type:"text"};
import arcade from "./arcade.js" with {type:"text"};
import highlights from "./highlights.js" with {type:"text"};
import classicCore from "./classic-core.js" with {type:"text"};
import bottleArt from "./bottle-art.js" with {type:"text"};
import trainingCore from "./training-core.js" with {type:"text"};
import playMetrics from "./metrics.js" with {type:"text"};
import trainingClient from "./training-client.js" with {type:"text"};
import campaignCSS from "./campaign.css" with {type:"text"};
import campaignSource from "./campaign.js" with {type:"text"};
import campaignClient from "./campaign-client.js" with {type:"text"};

// Local file previews use ordinary script tags. Inline the same sources on
// Pages so a slow connection never mixes the physics and UI of two releases.
const GAME_HTML = INDEX_HTML
  .replace('<script src="./src/arcade.js"></script>', () => '<script>'+arcade+'</script>')
  .replace('<script src="./src/highlights.js"></script>', () => '<script>'+highlights+'</script>')
  .replace('<script src="./src/bottle-art.js"></script>', () => '<script>'+bottleArt+'</script>')
  .replace('<link rel="stylesheet" href="./src/training.css">', () => '<style>'+trainingCSS+'</style>')
  .replace('<script src="./src/classic-core.js"></script>', () => '<script>'+classicCore+'</script>')
  .replace('<script src="./src/training-core.js"></script>', () => '<script>'+trainingCore+'</script>')
  .replace('<script src="./src/metrics.js"></script>', () => '<script>'+playMetrics+'</script>')
  .replace('<script src="./src/training-client.js"></script>', () => '<script>'+trainingClient+'</script>')
  .replace('<link rel="stylesheet" href="./src/campaign.css">', () => '<style>'+campaignCSS+'</style>')
  .replace('<script src="./src/campaign.js"></script>', () => '<script>'+campaignSource+'</script>')
  .replace('<script src="./src/campaign-client.js"></script>', () => '<script>'+campaignClient+'</script>');

const MAX_BODY_BYTES = 4096;
const PLAYER_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
// 36 turns with all compatible vessel, natural cap, coaster, wobble
// and streak multipliers is below 4.77 million points.
const MAX_FLIPS = 36;
const MAX_SINGLE_POINTS = 4_800_000;
const MAX_STREAK = 200;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, x-admin-key"
    }
  });
}

function sanitizeNickname(raw) {
  if (typeof raw !== "string") return "挑战者";
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 12);
  return cleaned || "挑战者";
}

function sanitizeNote(raw) {
  if (typeof raw !== "string") return "暂无记录";
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 16);
  return cleaned || "暂无记录";
}

function clampInt(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampHalfStep(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  const rounded = Math.round(n * 2) / 2;
  return Math.max(min, Math.min(max, rounded));
}

function parseDeviceLabel(ua) {
  if (!ua) return "未知设备";
  let os = "其他";
  if (/iPhone/i.test(ua)) os = "iPhone";
  else if (/iPad/i.test(ua)) os = "iPad";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Macintosh|Mac OS X/i.test(ua)) os = "Mac";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Linux/i.test(ua)) os = "Linux";

  let app = "浏览器";
  if (/MicroMessenger/i.test(ua)) app = "微信";
  else if (/QQ\//i.test(ua)) app = "QQ";
  else if (/Aweme|Bytedance/i.test(ua)) app = "抖音";
  else if (/Edg\//i.test(ua)) app = "Edge";
  else if (/Chrome\//i.test(ua)) app = "Chrome";
  else if (/Safari\//i.test(ua)) app = "Safari";

  return `${os} · ${app}`;
}

function extractClientMeta(request) {
  const ip = (
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0] ||
    ""
  ).trim().slice(0, 64);
  const cf = request.cf || {};
  const country = String(cf.country || "").slice(0, 16);
  const region = String(cf.region || "").slice(0, 48);
  const city = String(cf.city || "").slice(0, 48);
  const isp = String(cf.asOrganization || "").slice(0, 64);
  const device = parseDeviceLabel(request.headers.get("User-Agent") || "");
  return { ip, country, region, city, isp, device };
}

async function recordVisit(db, meta, playerId = "", nickname = "") {
  if (!meta.ip) return;
  const now = Date.now();
  try {
    await db.prepare(
      `INSERT INTO visit_logs (
         ip, country, region, city, isp, device, last_player_id, last_nickname, visit_count, first_seen_at, last_seen_at
       ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9, ?9)
       ON CONFLICT(ip) DO UPDATE SET
         country = CASE WHEN excluded.country != '' THEN excluded.country ELSE visit_logs.country END,
         region = CASE WHEN excluded.region != '' THEN excluded.region ELSE visit_logs.region END,
         city = CASE WHEN excluded.city != '' THEN excluded.city ELSE visit_logs.city END,
         isp = CASE WHEN excluded.isp != '' THEN excluded.isp ELSE visit_logs.isp END,
         device = excluded.device,
         last_player_id = CASE WHEN excluded.last_player_id != '' THEN excluded.last_player_id ELSE visit_logs.last_player_id END,
         last_nickname = CASE WHEN excluded.last_nickname != '' THEN excluded.last_nickname ELSE visit_logs.last_nickname END,
         visit_count = visit_logs.visit_count + 1,
         last_seen_at = excluded.last_seen_at`
    )
      .bind(meta.ip, meta.country, meta.region, meta.city, meta.isp, meta.device, playerId, nickname, now)
      .run();
  } catch (err) {
    console.error(JSON.stringify({ event: "visit_log_error", error: String(err) }));
  }
}

async function touchPlayerGeo(db, playerId, meta) {
  if (!meta.ip || !PLAYER_ID_RE.test(playerId) || playerId.startsWith("npc-")) return;
  const now = Date.now();
  try {
    await db.prepare(
      `UPDATE leaderboard
       SET last_ip = ?1, country = ?2, region = ?3, city = ?4, isp = ?5, device = ?6, last_seen_at = ?7
       WHERE player_id = ?8`
    )
      .bind(meta.ip, meta.country, meta.region, meta.city, meta.isp, meta.device, now, playerId)
      .run();
    await recordVisit(db, meta, playerId, "");
  } catch (err) {
    console.error(JSON.stringify({ event: "touch_geo_error", error: String(err) }));
  }
}

async function verifyAdminKey(provided, expected) {
  if (typeof expected !== "string" || !expected || typeof provided !== "string" || !provided) {
    return false;
  }
  const enc = new TextEncoder();
  const [h1, h2] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(provided)),
    crypto.subtle.digest("SHA-256", enc.encode(expected))
  ]);
  return crypto.subtle.timingSafeEqual(h1, h2);
}

// Existing Pages databases predate best_throws. Install and seed it atomically
// on first use, without modifying the original leaderboard or its spin records.
let classicBoardsReady = false;
async function ensureClassicBoards(db) {
  if (classicBoardsReady) return;
  const exists = await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='best_throws'").first();
  if (!exists) {
    await db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS best_throws (
          player_id TEXT PRIMARY KEY REFERENCES leaderboard(player_id) ON DELETE CASCADE,
          score INTEGER NOT NULL CHECK (score > 0),
          flips REAL NOT NULL CHECK (flips > 0),
          note TEXT NOT NULL DEFAULT '',
          achieved_at INTEGER NOT NULL
        )`),
      db.prepare(`CREATE INDEX IF NOT EXISTS idx_best_throws ON best_throws(score DESC, flips DESC, achieved_at ASC, player_id ASC)`),
      db.prepare(`INSERT OR IGNORE INTO best_throws (player_id, score, flips, note, achieved_at)
        SELECT player_id, best_single_score, best_single_flips, best_single_note, updated_at
        FROM leaderboard
        WHERE best_single_score > 0 AND best_single_flips > 0`)
    ]);
  }
  // Keep old progress intact. A first clear in the original campaign
  // was Moon Flight, now stage 2. Read both versions when ranking.
  const progress = await db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('classic_progress','classic_progress_v2')"
  ).all();
  for (const table of ['classic_progress','classic_progress_v2']) {
    if (progress.results.some(row => row.name === table)) continue;
    await db.prepare(`CREATE TABLE IF NOT EXISTS ${table} (
      player_id TEXT PRIMARY KEY REFERENCES leaderboard(player_id) ON DELETE CASCADE,
      cleared INTEGER NOT NULL CHECK (cleared > 0)
    )`).run();
  }
  classicBoardsReady = true;
}

function readThrow(body, singleScore, singleFlips, singleNote) {
  // Updated clients send a separate record. Older clients only report the
  // highest-spin throw, which can still be a new points record.
  const score = clampInt(body?.bestThrow?.score, 0, MAX_SINGLE_POINTS);
  const flips = clampHalfStep(body?.bestThrow?.flips, 0, MAX_FLIPS);
  if (score > 0 && flips > 0 &&
      (singleFlips === 0 || score > singleScore || (score === singleScore && flips >= singleFlips))) {
    return { score, flips, note: sanitizeNote(body.bestThrow.note) };
  }
  if (singleScore > 0 && singleFlips > 0) {
    return { score: singleScore, flips: singleFlips, note: singleNote };
  }
  return null;
}

function throwRecord(row) {
  return { score: row.score, flips: row.flips, note: row.note, achievedAt: row.achieved_at };
}

// Before ranked continuations, only the first part of a journey reached
// D1. The old local save has one absolute stage number and no extra points.
// Accept it only on top of the same player's prior rank or offline report.
async function readProgress(db,playerId,score,proof,journey){
  let prior=0;
  if(journey||(proof?.version===campaign.CONTINUED_REPORT&&proof.offset>0&&!proof.legacy)){
    prior=await db.prepare(
      `SELECT MAX(COALESCE((SELECT cleared+1 FROM classic_progress WHERE player_id=?1),0),
                  COALESCE((SELECT cleared FROM classic_progress_v2 WHERE player_id=?1),0)) AS prior`
    ).bind(playerId).first('prior')||0;
  }
  let historical=0,minimum=1;
  if(journey&&Number.isInteger(journey.from)&&journey.from>0&&Number.isInteger(journey.cleared)&&
      journey.cleared>journey.from&&journey.cleared<=campaign.CLASSIC_STAGES.length){
    const previous=journey.previous;
    if(prior>=journey.from)historical=journey.cleared;
    else if(previous&&previous.version!==campaign.CONTINUED_REPORT&&
        campaign.clearedStages(previous,score)===journey.from){
      historical=journey.cleared;
      minimum=previous.total;
    }
  }
  const cleared=campaign.clearedStages(proof,score,Math.max(prior,historical));
  return cleared>historical?{cleared,minimum:Math.max(minimum,proof.total)}:{cleared:historical,minimum};
}

// Rank only players with recorded clears. Both generations of saved progress
// can exist for one player. The old campaign began at today's stage two.
// Player ID only fixes the display order and never breaks a shared rank.
const clearedBoardSQL = `
  WITH progress AS (
    SELECT player_id, MAX(cleared) AS cleared FROM (
      SELECT player_id, cleared + 1 AS cleared FROM classic_progress
      UNION ALL
      SELECT player_id, cleared FROM classic_progress_v2
    ) GROUP BY player_id
  ), ranked AS (
    SELECT p.player_id, l.nickname, p.cleared,
           RANK() OVER (ORDER BY p.cleared DESC) AS place,
           COUNT(*) OVER (PARTITION BY p.cleared) AS peers,
           ROW_NUMBER() OVER (ORDER BY p.cleared DESC, p.player_id) AS position
    FROM progress p JOIN leaderboard l ON l.player_id = p.player_id
  )
  SELECT player_id, nickname, cleared, place, peers FROM ranked
  WHERE position <= 30 OR player_id = ?1 ORDER BY position`;

async function fetchLeaderboardPayload(db, playerId) {
  const validPlayer = typeof playerId === "string" && PLAYER_ID_RE.test(playerId);
  const stmts = [
    db.prepare(
      "SELECT l.player_id, nickname, best_score, best_run_flips, best_streak, updated_at, MAX(COALESCE(c.cleared + 1,0),COALESCE(n.cleared,0)) AS cleared FROM leaderboard l LEFT JOIN classic_progress c ON l.player_id=c.player_id LEFT JOIN classic_progress_v2 n ON l.player_id=n.player_id WHERE best_score > 0 ORDER BY best_score DESC, best_run_flips DESC, updated_at ASC LIMIT 30"
    ),
    db.prepare(
      "SELECT player_id, nickname, best_single_flips, best_single_score, best_single_note, updated_at FROM leaderboard WHERE best_single_flips > 0 ORDER BY best_single_flips DESC, best_single_score DESC, updated_at ASC LIMIT 30"
    ),
    db.prepare(
      "SELECT COUNT(*) AS total_players, COALESCE(SUM(play_count), 0) AS total_games FROM leaderboard WHERE player_id NOT LIKE 'npc-%'"
    ),
    db.prepare(
      `SELECT t.player_id, p.nickname, t.score, t.flips, t.note, t.achieved_at
       FROM best_throws t JOIN leaderboard p ON p.player_id = t.player_id
       ORDER BY t.score DESC, t.flips DESC, t.achieved_at ASC, t.player_id ASC LIMIT 30`
    ),
    db.prepare(
      `SELECT player_id, nickname, best_streak, best_score FROM leaderboard
       WHERE best_streak > 0
       ORDER BY best_streak DESC, best_score DESC, player_id ASC LIMIT 30`
    ),
    db.prepare(clearedBoardSQL).bind(validPlayer ? playerId : null)
  ];

  if (validPlayer) {
    stmts.push(
      db.prepare(
        `SELECT p.best_score, p.best_streak, p.best_single_flips, p.best_single_score, p.best_single_note,
                (SELECT COUNT(*) + 1 FROM leaderboard s
                 WHERE s.best_streak > p.best_streak
                    OR (s.best_streak = p.best_streak AND s.best_score > p.best_score)
                    OR (s.best_streak = p.best_streak AND s.best_score = p.best_score AND s.player_id < p.player_id)
                ) AS streak_rank,
                (SELECT COUNT(*) + 1 FROM leaderboard WHERE best_score > p.best_score) AS score_rank,
                t.score, t.flips, t.note, t.achieved_at,
                (SELECT COUNT(*) + 1 FROM best_throws b
                 WHERE b.score > t.score
                    OR (b.score = t.score AND b.flips > t.flips)
                    OR (b.score = t.score AND b.flips = t.flips AND b.achieved_at < t.achieved_at)
                    OR (b.score = t.score AND b.flips = t.flips AND b.achieved_at = t.achieved_at AND b.player_id < t.player_id)
                ) AS single_rank
         FROM leaderboard p LEFT JOIN best_throws t ON t.player_id = p.player_id
         WHERE p.player_id = ?1`
      ).bind(playerId)
    );
  }

  const batchRes = await db.batch(stmts);
  const totalBoard = (batchRes[0]?.results || []).map((r) => ({
    playerId: r.player_id,
    name: r.nickname,
    score: r.best_score,
    maxFlips: r.best_run_flips,
    maxStreak: r.best_streak,
    cleared: r.cleared || 0,
    updatedAt: r.updated_at
  }));
  const spinBoard = (batchRes[1]?.results || []).map((r) => ({
    playerId: r.player_id,
    name: r.nickname,
    flips: r.best_single_flips,
    singleScore: r.best_single_score,
    note: r.best_single_note,
    updatedAt: r.updated_at
  }));
  const summaryRow = batchRes[2]?.results?.[0] || { total_players: 0, total_games: 0 };
  const singleBoard = (batchRes[3]?.results || []).map(r => ({
    playerId: r.player_id, name: r.nickname, ...throwRecord(r)
  }));
  const streakBoard = (batchRes[4]?.results || []).map(r => ({
    playerId: r.player_id, name: r.nickname, streak: r.best_streak, score: r.best_score
  }));
  const progress = batchRes[5]?.results || [];
  const clearedBoard = progress.slice(0,30).map(r => ({
    playerId:r.player_id, name:r.nickname, cleared:r.cleared, rank:r.place, tied:r.peers>1
  }));
  const myProgress = validPlayer && progress.find(r => r.player_id === playerId);
  const meRow = validPlayer ? (batchRes[6]?.results?.[0] || null) : null;

  return {
    ok: true,
    totalBoard,
    spinBoard,
    singleBoard,
    streakBoard,
    clearedBoard,
    stats: {
      totalPlayers: Number(summaryRow.total_players || 0),
      totalGames: Number(summaryRow.total_games || 0)
    },
    me: meRow
      ? {
          bestScore: meRow.best_score,
          bestCleared: myProgress?.cleared || 0,
          clearedRank: myProgress?.place ?? null,
          clearedTied: myProgress?.peers > 1,
          bestStreak: meRow.best_streak,
          streakRank: meRow.best_streak ? meRow.streak_rank : null,
          bestSingleFlips: meRow.best_single_flips,
          bestSingleScore: meRow.best_single_score,
          bestSingleNote: meRow.best_single_note,
          bestThrow: meRow.score ? throwRecord(meRow) : null,
          singleRank: meRow.score ? meRow.single_rank : null,
          scoreRank: meRow.score_rank
        }
      : null
  };
}

const ADMIN_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>📊 疯狂立水瓶 · 玩法分析</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 16px; background: #0b1120; color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; }
  .wrap { max-width: 1120px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
  .card { background: #131c31; border: 1px solid #26334d; border-radius: 16px; padding: 16px; }
  .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
  h1 { margin: 0; font-size: 18px; display: flex; align-items: center; gap: 8px; }
  .btn { border: 1px solid #334155; background: #1e293b; color: #e2e8f0; padding: 7px 12px; border-radius: 10px; font-size: 12px; font-weight: 700; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 4px; }
  .btn-primary { background: #0ea5e9; border-color: #0ea5e9; color: #fff; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
  .kpi { background: #0f172a; border: 1px solid #26334d; border-radius: 12px; padding: 12px; }
  .kpi-k { font-size: 11px; color: #94a3b8; }
  .kpi-v { font-size: 22px; font-weight: 900; margin-top: 4px; font-family: ui-monospace, monospace; color: #38bdf8; }
  .tabs { display: flex; gap: 8px; }
  .tab { padding: 7px 14px; border-radius: 10px; border: 1px solid #26334d; background: #0f172a; color: #94a3b8; font-size: 12px; font-weight: 700; cursor: pointer; }
  .tab.active { background: #0ea5e9; border-color: #0ea5e9; color: #fff; }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; white-space: nowrap; }
  th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid #1e293b; }
  th { color: #94a3b8; font-weight: 700; background: #0f172a; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .tag { display: inline-block; padding: 2px 7px; border-radius: 6px; font-size: 11px; background: rgba(14,165,233,0.16); color: #7dd3fc; }
  .muted { color: #64748b; }
  .login-box { max-width: 360px; margin: 60px auto; text-align: center; }
  .inp { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid #334155; background: #0f172a; color: #fff; font-size: 16px; margin: 12px 0; outline: none; }
  .hidden { display: none !important; }
</style>
</head>
<body>
<div id="loginView" class="card login-box hidden">
  <div style="font-size:32px;">🔐</div>
  <h2 style="margin:8px 0 4px; font-size:17px;">作者管理后台</h2>
  <p style="margin:0; font-size:12px; color:#94a3b8;">输入管理口令查看游戏统计和访客明细</p>
  <input id="keyInput" class="inp" type="password" placeholder="请输入管理口令" />
  <div id="loginErr" style="color:#ef4444; font-size:12px; margin-bottom:8px;"></div>
  <button id="loginBtn" class="btn btn-primary" style="width:100%; justify-content:center; padding:10px;">进入后台</button>
</div>

<div id="dashView" class="wrap hidden">
  <div class="card top">
    <h1>疯狂立水瓶 · 玩法分析</h1>
    <div style="display:flex; gap:8px; flex-wrap:wrap;">
      <button id="refreshBtn" class="btn btn-primary">🔄 刷新数据</button>
      <a href="/" class="btn">🎮 返回游戏</a>
      <button id="logoutBtn" class="btn">退出</button>
    </div>
  </div>

  ${analyticsPanel}
  <details><summary>查看历史榜单同步与访客明细</summary><div id="legacy">
  <div class="kpis">
    <div class="kpi"><div class="kpi-k">真实上榜玩家</div><div id="kPlayers" class="kpi-v">0</div></div>
    <div class="kpi"><div class="kpi-k">已记录独立访客 IP</div><div id="kIps" class="kpi-v">0</div></div>
    <div class="kpi"><div class="kpi-k">上榜玩家同步次数</div><div id="kGames" class="kpi-v">0</div></div>
    <div class="kpi"><div class="kpi-k">累计访问请求</div><div id="kVisits" class="kpi-v">0</div></div>
  </div>

  <div class="card" style="display:flex; flex-direction:column; gap:12px;">
    <div class="tabs">
      <button id="tabPlayers" class="tab active">🏆 上榜玩家 IP 与地区</button>
      <button id="tabVisits" class="tab">👀 全部访客 IP 明细 (含未上榜)</button>
    </div>
    <div id="playersTableWrap" class="table-wrap"></div>
    <div id="visitsTableWrap" class="table-wrap hidden"></div>
  </div></div></details>
</div>

<script>
(() => {
  const REGION_CN = {
    CN: '中国', HK: '中国香港', MO: '中国澳门', TW: '中国台湾', SG: '新加坡', JP: '日本', KR: '韩国', US: '美国', GB: '英国', AU: '澳大利亚', CA: '加拿大', DE: '德国', MY: '马来西亚',
    Guangdong: '广东', Beijing: '北京', Shanghai: '上海', Zhejiang: '浙江', Jiangsu: '江苏', Sichuan: '四川', Chongqing: '重庆',
    Hubei: '湖北', Hunan: '湖南', Fujian: '福建', Shandong: '山东', Henan: '河南', Hebei: '河北', Shaanxi: '陕西', Anhui: '安徽',
    Jiangxi: '江西', Liaoning: '辽宁', Jilin: '吉林', Heilongjiang: '黑龙江', Guangxi: '广西', Yunnan: '云南', Guizhou: '贵州',
    Shanxi: '山西', Tianjin: '天津', Hainan: '海南', Gansu: '甘肃', 'Inner Mongolia': '内蒙古', Xinjiang: '新疆', Ningxia: '宁夏', Qinghai: '青海', Tibet: '西藏'
  };

  function fmtGeo(country, region, city) {
    const parts = [REGION_CN[country] || country, REGION_CN[region] || region, city].filter(Boolean);
    return parts.length ? parts.join(' · ') : '';
  }

  function fmtTime(ts) {
    if (!ts || ts <= 1700000000000) return '-';
    const d = new Date(Number(ts));
    const pad = (n) => String(n).padStart(2, '0');
    return (d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  const STORAGE_K = 'bf_admin_key';
  const params = new URLSearchParams(location.search);
  if (params.get('key')) {
    localStorage.setItem(STORAGE_K, params.get('key').trim());
    history.replaceState(null, '', '/admin');
  }

  const loginView = document.getElementById('loginView');
  const dashView = document.getElementById('dashView');
  const keyInput = document.getElementById('keyInput');
  const loginErr = document.getElementById('loginErr');

  async function loadAdminData() {
    const key = localStorage.getItem(STORAGE_K) || '';
    if (!key) {
      window.loadPlayAnalytics('');
      dashView.classList.add('hidden');
      loginView.classList.remove('hidden');
      return;
    }
    try {
      const res = await fetch('/api/admin/players', { headers: { 'x-admin-key': key } });
      if (res.status === 401) {
        localStorage.removeItem(STORAGE_K);
        loginErr.textContent = '口令错误，请重新输入';
        dashView.classList.add('hidden');
        loginView.classList.remove('hidden');
        return;
      }
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || '加载失败');

      loginView.classList.add('hidden');
      dashView.classList.remove('hidden');
      window.loadPlayAnalytics(key);

      const players = data.players || [];
      const visits = data.visits || [];
      document.getElementById('kPlayers').textContent = players.length;
      document.getElementById('kIps').textContent = visits.length;
      document.getElementById('kGames').textContent = players.reduce((s, p) => s + Number(p.play_count || 0), 0);
      document.getElementById('kVisits').textContent = visits.reduce((s, v) => s + Number(v.visit_count || 0), 0);

      let pHtml = '<table><thead><tr><th>排名</th><th>玩家昵称</th><th>最高总分</th><th>最高圈数</th><th>同步次数</th><th>IP 地址</th><th>国家 / 省份 / 城市</th><th>运营商</th><th>设备端</th><th>最后活跃</th></tr></thead><tbody>';
      players.forEach((p, idx) => {
        const geo = fmtGeo(p.country, p.region, p.city);
        pHtml += '<tr>' +
          '<td class="mono">#' + (idx + 1) + '</td>' +
          '<td><b>' + esc(p.nickname) + '</b></td>' +
          '<td class="mono">' + Number(p.best_score || 0).toLocaleString() + '</td>' +
          '<td class="mono">' + (p.best_run_flips || 0) + '圈</td>' +
          '<td class="mono">' + (p.play_count || 1) + '</td>' +
          '<td class="mono">' + (p.last_ip ? esc(p.last_ip) : '<span class="muted">待下次访问采集</span>') + '</td>' +
          '<td>' + (geo ? '<span class="tag">' + esc(geo) + '</span>' : '<span class="muted">-</span>') + '</td>' +
          '<td class="muted">' + esc(p.isp || '-') + '</td>' +
          '<td>' + esc(p.device || '-') + '</td>' +
          '<td class="mono muted">' + fmtTime(p.last_seen_at || p.updated_at) + '</td>' +
          '</tr>';
      });
      pHtml += '</tbody></table>';
      document.getElementById('playersTableWrap').innerHTML = pHtml;

      let vHtml = '<table><thead><tr><th>访客 IP</th><th>国家 / 省份 / 城市</th><th>运营商</th><th>设备端</th><th>关联上榜昵称</th><th>访问次数</th><th>最近访问</th><th>首次访问</th></tr></thead><tbody>';
      visits.forEach((v) => {
        const geo = fmtGeo(v.country, v.region, v.city);
        vHtml += '<tr>' +
          '<td class="mono"><b>' + esc(v.ip) + '</b></td>' +
          '<td>' + (geo ? '<span class="tag">' + esc(geo) + '</span>' : '<span class="muted">-</span>') + '</td>' +
          '<td class="muted">' + esc(v.isp || '-') + '</td>' +
          '<td>' + esc(v.device || '-') + '</td>' +
          '<td>' + (v.last_nickname ? '<b>' + esc(v.last_nickname) + '</b>' : '<span class="muted">潜水未上榜</span>') + '</td>' +
          '<td class="mono">' + (v.visit_count || 1) + '</td>' +
          '<td class="mono muted">' + fmtTime(v.last_seen_at) + '</td>' +
          '<td class="mono muted">' + fmtTime(v.first_seen_at) + '</td>' +
          '</tr>';
      });
      vHtml += '</tbody></table>';
      document.getElementById('visitsTableWrap').innerHTML = vHtml;
    } catch (e) {
      loginErr.textContent = '请求失败: ' + e.message;
    }
  }

  document.getElementById('loginBtn').addEventListener('click', () => {
    const val = keyInput.value.trim();
    if (!val) return;
    localStorage.setItem(STORAGE_K, val);
    loginErr.textContent = '';
    loadAdminData();
  });
  keyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') document.getElementById('loginBtn').click(); });
  document.getElementById('refreshBtn').addEventListener('click', loadAdminData);
  document.getElementById('logoutBtn').addEventListener('click', () => {
    localStorage.removeItem(STORAGE_K);
    keyInput.value = '';
    loadAdminData();
  });

  const tabP = document.getElementById('tabPlayers');
  const tabV = document.getElementById('tabVisits');
  const wrapP = document.getElementById('playersTableWrap');
  const wrapV = document.getElementById('visitsTableWrap');
  tabP.addEventListener('click', () => { tabP.classList.add('active'); tabV.classList.remove('active'); wrapP.classList.remove('hidden'); wrapV.classList.add('hidden'); });
  tabV.addEventListener('click', () => { tabV.classList.add('active'); tabP.classList.remove('active'); wrapV.classList.remove('hidden'); wrapP.classList.add('hidden'); });

  loadAdminData();
})();
</script>
</body>
</html>`;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return jsonResponse({ ok: true });
    }

    // Run the same game.js with local-only browser storage. Preview visits
    // and practice throws stay out of the regular boards and analytics.
    if (url.pathname === "/wechat" || url.pathname === "/wechat/") {
      if (!["GET", "HEAD"].includes(request.method)) {
        return new Response(null, {status:405,headers:{Allow:"GET, HEAD"}});
      }
      return new Response(request.method === "HEAD" ? null : __WECHAT_PREVIEW__, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; img-src data:; base-uri 'none'; form-action 'none'",
          "X-Robots-Tag": "noindex"
        }
      });
    }

    const meta = extractClientMeta(request);

    try {
      if (url.pathname === "/api/activity") return await logActivity(request,env.DB);
      if (url.pathname === "/api/admin/analytics" && request.method === "GET") {
        const authorized=await verifyAdminKey(request.headers.get("x-admin-key"),env.ADMIN_KEY);
        if(!authorized)return jsonResponse({ok:false,error:"Unauthorized"},401);
        return await analytics(env.DB);
      }
      if (url.pathname === "/api/solo" || url.pathname === "/api/solo/leaderboard") {
        if(request.method!=='GET'||url.pathname!=='/api/solo/leaderboard'){
          return jsonResponse({ok:false,error:'旧玩法已下线，请刷新后进入经典冲榜'},410);
        }
        const mode=url.searchParams.get('mode');
        if(!['trail','rush','daily'].includes(mode))return jsonResponse({ok:false,error:'未知的历史榜单'},400);
        return jsonResponse(await archivedSolo(env.DB,mode,campaign.flipControls.dayAt(Date.now())));
      }
      if (url.pathname === "/api/race/leaderboard" && request.method === "GET") {
        return jsonResponse(await archivedScores(env.DB));
      }
      if (url.pathname.startsWith("/api/race")) return jsonResponse({ok:false,error:"该模式已下线"},410);
      if (url.pathname === "/admin" && request.method === "GET") {
        return new Response(ADMIN_HTML, {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store"
          }
        });
      }

      if (url.pathname === "/api/admin/players" && request.method === "GET") {
        const providedKey = request.headers.get("x-admin-key") || "";
        const authorized = await verifyAdminKey(providedKey, env.ADMIN_KEY);
        if (!authorized) {
          return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
        }

        const [playersRes, visitsRes] = await env.DB.batch([
          env.DB.prepare(
            `SELECT player_id, nickname, best_score, best_run_flips, best_streak, play_count, updated_at,
                    last_ip, country, region, city, isp, device, last_seen_at
             FROM leaderboard
             WHERE player_id NOT LIKE 'npc-%'
             ORDER BY best_score DESC, updated_at DESC
             LIMIT 200`
          ),
          env.DB.prepare(
            `SELECT ip, country, region, city, isp, device, last_player_id, last_nickname, visit_count, first_seen_at, last_seen_at
             FROM visit_logs
             ORDER BY last_seen_at DESC
             LIMIT 300`
          )
        ]);

        return jsonResponse({
          ok: true,
          players: playersRes?.results || [],
          visits: visitsRes?.results || []
        });
      }

      if (url.pathname === "/api/leaderboard" && request.method === "GET") {
        await ensureClassicBoards(env.DB);
        const playerId = url.searchParams.get("playerId") || "";
        if (playerId && PLAYER_ID_RE.test(playerId) && !playerId.startsWith("npc-")) {
          ctx.waitUntil(touchPlayerGeo(env.DB, playerId, meta));
        } else if (meta.ip) {
          ctx.waitUntil(recordVisit(env.DB, meta, "", ""));
        }
        const payload = await fetchLeaderboardPayload(env.DB, playerId);
        return jsonResponse(payload);
      }

      if (url.pathname === "/api/leaderboard" && request.method === "POST") {
        const contentLen = Number(request.headers.get("content-length") || "0");
        if (contentLen > MAX_BODY_BYTES) {
          return jsonResponse({ ok: false, error: "Payload too large" }, 413);
        }

        const rawText = await request.text();
        if (rawText.length > MAX_BODY_BYTES) {
          return jsonResponse({ ok: false, error: "Payload too large" }, 413);
        }

        let body;
        try {
          body = JSON.parse(rawText);
        } catch {
          return jsonResponse({ ok: false, error: "Invalid JSON" }, 400);
        }

        const playerId = typeof body?.playerId === "string" ? body.playerId.trim() : "";
        if (!PLAYER_ID_RE.test(playerId) || playerId.startsWith("npc-")) {
          return jsonResponse({ ok: false, error: "Invalid playerId" }, 400);
        }

        const nickname = sanitizeNickname(body?.nickname);
        const now = Date.now();
        await ensureClassicBoards(env.DB);

        if (body?.onlyRename === true) {
          await env.DB.prepare(
            `UPDATE leaderboard
             SET nickname = ?1, updated_at = ?2, last_ip = ?3, country = ?4, region = ?5, city = ?6, isp = ?7, device = ?8, last_seen_at = ?2
             WHERE player_id = ?9`
          )
            .bind(nickname, now, meta.ip, meta.country, meta.region, meta.city, meta.isp, meta.device, playerId)
            .run();

          ctx.waitUntil(recordVisit(env.DB, meta, playerId, nickname));
          console.log(JSON.stringify({ event: "player_renamed", playerId, nickname, country: meta.country, region: meta.region }));
          const payload = await fetchLeaderboardPayload(env.DB, playerId);
          return jsonResponse(payload);
        }

        const score = clampInt(body?.score, 0, MAX_SINGLE_POINTS * MAX_STREAK);
        const runFlips = clampHalfStep(body?.runFlips, 0, MAX_FLIPS);
        const streak = clampInt(body?.streak, 0, MAX_STREAK);
        const singleFlips = clampHalfStep(body?.singleFlips, 0, MAX_FLIPS);
        const singleScore = clampInt(body?.singleScore, 0, MAX_SINGLE_POINTS);
        const singleNote = sanitizeNote(body?.singleNote);
        const bestThrow = readThrow(body, singleScore, singleFlips, singleNote);

        if (score > 0 || singleFlips > 0) {
          // When only the throw improved, leave the old boards' timestamps and
          // game counter untouched. Always create the parent for a new player.
          const savePlayer = env.DB.prepare(
            `INSERT INTO leaderboard (
               player_id, nickname, best_score, best_run_flips, best_streak,
               best_single_flips, best_single_score, best_single_note, play_count, updated_at,
               last_ip, country, region, city, isp, device, last_seen_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?9)
             ON CONFLICT(player_id) DO UPDATE SET
               nickname = excluded.nickname,
               best_score = MAX(leaderboard.best_score, excluded.best_score),
               best_run_flips = MAX(leaderboard.best_run_flips, excluded.best_run_flips),
               best_streak = MAX(leaderboard.best_streak, excluded.best_streak),
               best_single_note = CASE
                 WHEN excluded.best_single_flips > leaderboard.best_single_flips
                   OR (excluded.best_single_flips = leaderboard.best_single_flips AND excluded.best_single_score >= leaderboard.best_single_score)
                 THEN excluded.best_single_note
                 ELSE leaderboard.best_single_note
               END,
               best_single_score = CASE
                 WHEN excluded.best_single_flips > leaderboard.best_single_flips
                   OR (excluded.best_single_flips = leaderboard.best_single_flips AND excluded.best_single_score > leaderboard.best_single_score)
                 THEN excluded.best_single_score
                 ELSE leaderboard.best_single_score
               END,
               best_single_flips = MAX(leaderboard.best_single_flips, excluded.best_single_flips),
               play_count = leaderboard.play_count + 1,
               updated_at = excluded.updated_at,
               last_ip = excluded.last_ip,
               country = excluded.country,
               region = excluded.region,
               city = excluded.city,
               isp = excluded.isp,
               device = excluded.device,
               last_seen_at = excluded.last_seen_at
             WHERE ?16 = 1`
          )
            .bind(
              playerId,
              nickname,
              score,
              runFlips,
              streak,
              singleFlips,
              singleScore,
              singleNote,
              now,
              meta.ip,
              meta.country,
              meta.region,
              meta.city,
              meta.isp,
              meta.device,
              body.throwOnly === true ? 0 : 1
            );

          const writes = [savePlayer];
          const {cleared,minimum}=await readProgress(env.DB,playerId,score,body.progress,body.legacyJourney);
          if(cleared){
            writes.push(env.DB.prepare(`INSERT INTO classic_progress_v2 (player_id,cleared)
              SELECT player_id, ?2 FROM leaderboard WHERE player_id=?1 AND best_score>=?3
              ON CONFLICT(player_id) DO UPDATE SET cleared=MAX(classic_progress_v2.cleared,excluded.cleared)`
            ).bind(playerId,cleared,minimum));
          }
          // A standalone streak can improve without a higher score or spin.
          // Keep the other boards' timestamps and game counter intact.
          if (body.throwOnly === true && streak > 0) {
            writes.push(env.DB.prepare(
              "UPDATE leaderboard SET best_streak = ?1 WHERE player_id = ?2 AND best_streak < ?1"
            ).bind(streak, playerId));
          }
          if (bestThrow) {
            writes.push(env.DB.prepare(
              `INSERT INTO best_throws (player_id, score, flips, note, achieved_at)
               VALUES (?1, ?2, ?3, ?4, ?5)
               ON CONFLICT(player_id) DO UPDATE SET
                 score = excluded.score, flips = excluded.flips, note = excluded.note,
                 achieved_at = excluded.achieved_at
               WHERE excluded.score > best_throws.score
                  OR (excluded.score = best_throws.score AND excluded.flips > best_throws.flips)`
            ).bind(playerId, bestThrow.score, bestThrow.flips, bestThrow.note, now));
          }
          await env.DB.batch(writes);

          ctx.waitUntil(recordVisit(env.DB, meta, playerId, nickname));
          console.log(
            JSON.stringify({
              event: "score_submitted",
              playerId,
              nickname,
              score,
              runFlips,
              country: meta.country,
              region: meta.region,
              city: meta.city
            })
          );
        }

        const payload = await fetchLeaderboardPayload(env.DB, playerId);
        return jsonResponse(payload);
      }

      if (url.pathname === "/" || url.pathname === "/index.html") {
        if (meta.ip) {
          ctx.waitUntil(recordVisit(env.DB, meta, "", ""));
        }
        return new Response(GAME_HTML, {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
            "Expires": "0"
          }
        });
      }

      return new Response("Not Found", { status: 404 });
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "worker_error",
          method: request.method,
          path: url.pathname,
          error: err instanceof Error ? err.message : String(err)
        })
      );
      return jsonResponse({ ok: false, error: "Internal Server Error" }, 500);
    }
  }
};
