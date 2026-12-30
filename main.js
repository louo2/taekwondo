import { LOCATIONS, OPPONENTS, getOpponentById } from './fighters.js';
import { OPEN_TOURNAMENTS } from './tournaments.js';
import { createSoundEngine } from './soundEngine.js';
import { createMatchEngine, stepMatchEngine, exportMatchSnapshot, applyMatchSnapshot } from './matchEngine.js';
import { renderMatchCanvas } from './renderer.js';
import { renderHero3DShowcase } from './hero3dRenderer.js';
import { HERO_GEAR_MODES } from './arenaPoses.js';
import { HERO_CHARACTER_MODELS, ensureCharacterGlbLoaded, getCharacterModelSpec } from './customGlbFighter.js';
import { BELT_COLOR_PRESETS, isValidHexColor, resolveBeltColors } from './materials.js';
import {
  createWebRTCDuelSession,
  isWebRTCSupported,
  generateRoomCode,
  normalizeRoomCode,
} from './webrtcDuel.js';
import {
  loadCareer,
  saveCareer,
  createDefaultCareer,
  grantMatchRewards,
  upgradePlayerStat,
  createTournamentBracket,
  getPlayerCurrentMatch,
  resolveTournamentRound,
} from './careerState.js';

const sound = createSoundEngine();
let career = loadCareer();
let selectedLocationId = LOCATIONS[0].id;
let activeView = 'map';

let matchEngine = null;
let matchContext = null; // { mode: 'dojo'|'tournament'|'training'|'local_pvp'|'online_pvp', ... }
let rafId = null;
let lastFrameTime = 0;
let modalShownForPhase = null;
let profilePreviewRaf = null;
const heroShowcaseState = {
  poseId: 'fighting',
  yaw: -0.35,
  autoSpin: true,
  dragging: false,
  lastX: 0,
};

// Online WebRTC P2P Duel State
let netSession = null;
let netRole = null; // 'host' | 'guest' | null
let netLatencyMs = null;
let lastNetSyncSentAt = 0;
let lastBroadcastPhase = null;
let touchGamepadActive =
  (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
  (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
  (typeof window !== 'undefined' && window.innerWidth <= 1024);
const pvpUiState = {
  onlineTab: 'host',
  localP1CharId: null,
  localP2CharId: 'black_gold',
  localP2Name: '王必勝',
  roundSec: 75,
  fairStats: true,
  quickRoomCode: '',
  joinRoomCode: '',
  offerToken: '',
  answerToken: '',
  guestInputOffer: '',
  hostInputAnswer: '',
  statusText: isWebRTCSupported()
    ? '輸入或建立 6 碼房號，免後端即可與遠端朋友即時對打'
    : '目前瀏覽器不支援 WebRTC，僅可使用同機雙人對打',
  statusTone: '',
};

// DOM Refs
const navButtons = document.querySelectorAll('.nav-btn');
const views = {
  map: document.getElementById('view-map'),
  tournaments: document.getElementById('view-tournaments'),
  profile: document.getElementById('view-profile'),
  pvp: document.getElementById('view-pvp'),
  arena: document.getElementById('view-arena'),
};

const headerPlayerPill = document.getElementById('header-player-pill');
const btnMute = document.getElementById('btn-mute');
const arenaCanvas = document.getElementById('arena-canvas');
const arenaModal = document.getElementById('arena-overlay-modal');

// --- INITIALIZATION ---
function init() {
  bindNavigation();
  bindArenaControls();
  renderHeader();
  renderWorldMap();
  renderTournamentsView();
  renderProfileView();

  const urlRoom = normalizeRoomCode(new URLSearchParams(window.location.search).get('room'));
  if (urlRoom.length >= 4) {
    pvpUiState.onlineTab = 'guest';
    pvpUiState.joinRoomCode = urlRoom;
    pvpUiState.statusText = `已透過邀請連結帶入房號 ${urlRoom}，點擊「加入房間並開戰」即可連線！`;
    pvpUiState.statusTone = 'ok';
    switchView('pvp');
  } else {
    renderPvpView();
  }
}

function bindNavigation() {
  navButtons.forEach((btn) => {
    if (!btn.dataset.view) return;
    btn.addEventListener('click', () => {
      if (matchEngine) return; // lock nav during active match unless quit
      sound.unlock();
      switchView(btn.dataset.view);
    });
  });

  document.getElementById('btn-quick-play').addEventListener('click', () => {
    if (matchEngine) return;
    sound.unlock();
    const unlockedLocIds = new Set(
      LOCATIONS.filter((l) => career.player.rankPoints >= l.unlockRankPoints).map((l) => l.id)
    );
    const pool = OPPONENTS.filter((o) => unlockedLocIds.has(o.locationId));
    const chosen = pool[Math.floor(Math.random() * pool.length)] || OPPONENTS[0];
    startMatch(chosen, { mode: 'dojo', rulesConfig: { roundDurationSec: 75 } });
  });

  document.getElementById('btn-training-mode').addEventListener('click', () => {
    if (matchEngine) return;
    startTrainingSession();
  });

  btnMute.addEventListener('click', () => {
    sound.setMuted(!sound.muted);
    btnMute.textContent = sound.muted ? '🔇' : '🔊';
  });

  document.getElementById('btn-quit-match').addEventListener('click', () => {
    if (!matchEngine) return;
    const confirmed =
      matchEngine.isTraining ||
      matchEngine.phase === 'MATCH_END' ||
      window.confirm('確定要放棄這場比賽並離開賽場嗎？');
    if (confirmed) {
      exitArena(false);
    }
  });
}

function switchView(viewName) {
  activeView = viewName;
  Object.entries(views).forEach(([k, el]) => {
    el.classList.toggle('active', k === viewName);
  });
  navButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  document.body.classList.toggle('in-arena', viewName === 'arena');
  if (viewName === 'arena') {
    window.scrollTo(0, 0);
  }

  if (viewName !== 'profile' && profilePreviewRaf) {
    cancelAnimationFrame(profilePreviewRaf);
    profilePreviewRaf = null;
  }

  if (viewName === 'map') renderWorldMap();
  if (viewName === 'tournaments') renderTournamentsView();
  if (viewName === 'profile') renderProfileView();
  if (viewName === 'pvp') renderPvpView();
}

function renderHeader() {
  const p = career.player;
  headerPlayerPill.innerHTML = `
    <span>🥋 <strong>${escapeHtml(p.name)}</strong> (${escapeHtml(p.belt)})</span>
    <span>Lv.${p.level}</span>
    <span>積分 <strong>${p.rankPoints}</strong></span>
    <span>戰績 ${career.wins}勝-${career.losses}敗</span>
  `;
}

// --- VIEW 1: WORLD DOJANG MAP ---
function renderWorldMap() {
  const pinsContainer = document.getElementById('map-pins');
  pinsContainer.innerHTML = '';

  LOCATIONS.forEach((loc) => {
    const unlocked = career.player.rankPoints >= loc.unlockRankPoints;
    const pin = document.createElement('button');
    pin.className = `map-pin ${loc.id === selectedLocationId ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
    pin.style.left = `${loc.mapPos.x}%`;
    pin.style.top = `${loc.mapPos.y}%`;
    pin.innerHTML = `
      ${unlocked ? '📍' : '🔒'} ${loc.name}
      <span class="pin-sub">${loc.region} ・ ${unlocked ? loc.tier : `需 ${loc.unlockRankPoints} 積分`}</span>
    `;
    pin.addEventListener('click', () => {
      sound.unlock();
      selectedLocationId = loc.id;
      renderWorldMap();
    });
    pinsContainer.appendChild(pin);
  });

  renderLocationDetail();
}

function renderLocationDetail() {
  const container = document.getElementById('location-detail');
  const loc = LOCATIONS.find((l) => l.id === selectedLocationId) || LOCATIONS[0];
  const unlocked = career.player.rankPoints >= loc.unlockRankPoints;
  const opps = OPPONENTS.filter((o) => o.locationId === loc.id);

  container.innerHTML = `
    <div class="location-title-bar">
      <span class="tier-badge">${loc.tier} ・ ${loc.region}</span>
      <h2>${loc.name}</h2>
      <p class="hint" style="margin-top:6px;">${loc.description}</p>
      ${
        !unlocked
          ? `<p style="color:#b45309;font-size:13px;margin-top:8px;">🔒 需要累積 <b>${loc.unlockRankPoints}</b> 積分才能解鎖此道館（目前 ${career.player.rankPoints} 分）。</p>`
          : ''
      }
    </div>
    <div class="opponent-list">
      ${opps
        .map((opp) => {
          const rec = career.defeatedOpponents[opp.id] || { wins: 0, losses: 0 };
          return `
            <div class="opp-card">
              <div class="opp-top">
                <div>
                  <div class="opp-name">${opp.name} <span class="hint">[${opp.country} ・ ${opp.belt}]</span></div>
                  <div class="opp-meta">${opp.title} ・ 流派：<b>${opp.styleLabel}</b></div>
                </div>
                <span class="hint">對戰紀錄 ${rec.wins}勝 ${rec.losses}敗</span>
              </div>
              <div class="opp-quote">${opp.quote}</div>
              <div class="stat-mini-grid">
                <div class="stat-chip">速度<b>${opp.stats.speed}</b></div>
                <div class="stat-chip">力量<b>${opp.stats.power}</b></div>
                <div class="stat-chip">柔軟<b>${opp.stats.flexibility}</b></div>
                <div class="stat-chip">體能<b>${opp.stats.stamina}</b></div>
                <div class="stat-chip">平衡<b>${opp.stats.balance}</b></div>
              </div>
              <div class="opp-actions">
                <span class="hint">獎勵：+${opp.xpReward} XP / +${opp.rankReward} 積分</span>
                <button class="primary-btn challenge-btn" data-opp-id="${opp.id}" ${unlocked ? '' : 'disabled'}>
                  ${unlocked ? '下戰帖切磋' : '尚未解鎖'}
                </button>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  // Preload custom GLB models whenever inspecting a dojang or starting a match
  for (const opp of opps) {
    if (opp.appearance?.characterId) {
      ensureCharacterGlbLoaded(opp.appearance.characterId);
    }
  }

  container.querySelectorAll('.challenge-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const opp = getOpponentById(btn.dataset.oppId);
      startMatch(opp, { mode: 'dojo', rulesConfig: { roundDurationSec: 75 } });
    });
  });
}

// --- VIEW 2: OPEN TOURNAMENTS ---
function renderTournamentsView() {
  const container = document.getElementById('tournaments-container');

  if (career.activeTournament) {
    renderActiveTournamentBracket(container, career.activeTournament);
    return;
  }

  container.innerHTML = `
    <div class="panel-header" style="margin-bottom:14px;">
      <div>
        <h2>各級跆拳道公開賽 (Open Championships)</h2>
        <p class="hint">依照 WT 三戰兩勝制淘汰賽進行，奪冠可獲得大賽獎牌與高額積分</p>
      </div>
    </div>
    <div class="tournament-grid">
      ${OPEN_TOURNAMENTS.map((t) => {
        const unlocked = career.player.rankPoints >= t.unlockRankPoints;
        return `
          <div class="tourney-card">
            <div>
              <span class="tourney-grade">${t.grade}</span>
              <h3 style="margin-top:6px;">${t.name}</h3>
              <p class="hint">${t.venue}</p>
            </div>
            <p style="font-size:13px;color:#334155;">${t.description}</p>
            <div class="tourney-specs">
              <span>賽制：${t.bracketSize} 強單敗淘汰</span>
              <span>回合：${t.rulesConfig.roundDurationSec} 秒 × 3</span>
              <span>軀幹 PSS：${t.rulesConfig.trunkPssThreshold}N</span>
              <span>上端 PSS：${t.rulesConfig.headPssThreshold}N</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:auto;padding-top:8px;">
              <span class="hint">冠軍獎勵：+${t.rewards.championRank} 積分 / +${t.rewards.championXp} XP</span>
              <button class="primary-btn enter-tourney-btn" data-tid="${t.id}" ${unlocked ? '' : 'disabled'}>
                ${unlocked ? '報名參賽' : `需 ${t.unlockRankPoints} 積分`}
              </button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  container.querySelectorAll('.enter-tourney-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.unlock();
      const tourney = OPEN_TOURNAMENTS.find((t) => t.id === btn.dataset.tid);
      if (!tourney) return;
      career.activeTournament = createTournamentBracket(tourney, career.player);
      saveCareer(career);
      renderTournamentsView();
    });
  });
}

function renderActiveTournamentBracket(container, bracket) {
  const roundNames =
    bracket.rounds.length === 2 ? ['四強準決賽', '冠軍決賽'] : ['八強半準決賽', '四強準決賽', '冠軍決賽'];

  const nextMatchInfo = getPlayerCurrentMatch(bracket);
  const nextOpp = nextMatchInfo
    ? nextMatchInfo.match.blue?.isPlayer
      ? nextMatchInfo.match.red
      : nextMatchInfo.match.blue
    : null;

  container.innerHTML = `
    <div class="bracket-board">
      <div class="bracket-header">
        <div>
          <span class="tourney-grade">${bracket.grade}</span>
          <h2 style="margin-top:4px;">${bracket.tournamentName} — 對戰籤表</h2>
          <p class="hint">
            ${
              bracket.status === 'CHAMPION'
                ? '🏆 恭喜奪得本屆公開賽金牌冠軍！'
                : bracket.status === 'ELIMINATED'
                  ? '遺憾止步於此輪，調整狀態再來挑戰！'
                  : `下一戰對手：${escapeHtml(nextOpp?.name || '')} (${escapeHtml(nextOpp?.belt || '')})`
            }
          </p>
        </div>
        <div style="display:flex;gap:10px;">
          ${
            nextOpp
              ? `<button class="primary-btn" id="btn-play-tourney-match">🥋 登台出戰 (${roundNames[bracket.currentRoundIndex]})</button>`
              : ''
          }
          <button class="danger-btn" id="btn-close-bracket">${bracket.status === 'IN_PROGRESS' ? '棄權退賽' : '返回公開賽列表'}</button>
        </div>
      </div>

      <div class="bracket-columns">
        ${bracket.rounds
          .map(
            (matches, rIdx) => `
            <div class="bracket-round-col">
              <h4>${roundNames[rIdx] || `第 ${rIdx + 1} 輪`}</h4>
              ${matches
                .map((m) => {
                  const isPlayerMatch = m.blue?.isPlayer || m.red?.isPlayer;
                  const bWon = m.winner && m.blue && m.winner.id === m.blue.id;
                  const rWon = m.winner && m.red && m.winner.id === m.red.id;
                  return `
                    <div class="bracket-match ${isPlayerMatch && !m.winner ? 'player-match' : ''}">
                      <div class="bm-slot ${bWon ? 'winner' : ''} ${m.blue?.isPlayer ? 'player' : ''}">
                        <span>青方 ${m.blue ? escapeHtml(m.blue.name) : '待定'}</span>
                        <span>${bWon ? '勝' : ''}</span>
                      </div>
                      <div class="bm-slot ${rWon ? 'winner' : ''} ${m.red?.isPlayer ? 'player' : ''}">
                        <span>紅方 ${m.red ? escapeHtml(m.red.name) : '待定'}</span>
                        <span>${rWon ? '勝' : ''}</span>
                      </div>
                      ${m.scoreSummary ? `<div class="hint" style="text-align:right;margin-top:4px;">比數 ${m.scoreSummary}</div>` : ''}
                    </div>
                  `;
                })
                .join('')}
            </div>
          `
          )
          .join('')}
      </div>
    </div>
  `;

  document.getElementById('btn-play-tourney-match')?.addEventListener('click', () => {
    if (!nextOpp) return;
    const oppProfile = getOpponentById(nextOpp.id);
    startMatch(oppProfile, {
      mode: 'tournament',
      rulesConfig: bracket.rulesConfig,
    });
  });

  document.getElementById('btn-close-bracket').addEventListener('click', () => {
    if (bracket.status === 'IN_PROGRESS' && !window.confirm('確定要放棄目前的公開賽資格嗎？')) {
      return;
    }
    career.activeTournament = null;
    saveCareer(career);
    renderTournamentsView();
  });
}

// --- VIEW 3: PROFILE & RULES ---
function renderProfileView() {
  const p = career.player;
  const container = document.getElementById('profile-container');
  const statLabels = [
    { key: 'speed', label: '移動與起腳速度 (Speed)' },
    { key: 'power', label: '擊打電子感應力道 (Power)' },
    { key: 'flexibility', label: '柔軟度與上端距離 (Flexibility)' },
    { key: 'stamina', label: '心肺與體能恢復 (Stamina)' },
    { key: 'balance', label: '重心與抗倒地平衡 (Balance)' },
  ];

  container.innerHTML = `
    <div class="profile-grid">
      <div class="panel">
        <div class="panel-header">
          <h2>選手檔案與能力配點</h2>
          <span class="hint">可用配點：<b style="color:#b45309;font-size:15px;">${p.statPoints}</b> 點</span>
        </div>

        <div style="display:flex;gap:8px;margin-bottom:14px;">
          <input id="input-player-name" type="text" value="${escapeHtml(p.name)}" maxlength="16"
            style="flex:1;background:#f8fafc;border:1px solid rgba(148,163,184,0.5);color:#0f172a;padding:8px 10px;border-radius:8px;font-weight:700;" />
          <button class="primary-btn" id="btn-save-name">改名</button>
        </div>

        <p class="hint" style="margin-bottom:12px;">
          段位：<b>${escapeHtml(p.belt)}</b> ｜ 等級 Lv.${p.level} (${p.xp}/${p.xpToNext} XP) ｜ 積分：<b>${p.rankPoints}</b>
        </p>

        <div class="hero-3d-showcase-card">
          <div class="hero-3d-canvas-wrap">
            <canvas id="hero-3d-preview" width="280" height="250"></canvas>
            <span class="hero-3d-drag-hint">拖曳旋轉 360°</span>
          </div>
          <div class="hero-3d-controls">
            <div class="hero-3d-title">3D 戰鬥人形主角外觀</div>
            <div class="hero-3d-sub" id="hero-3d-char-sub">${escapeHtml(getCharacterModelSpec(p.appearance?.characterId || 'classic').subtitle)}</div>
            <div class="hero-3d-label">參戰角色機體</div>
            <div class="hero-3d-btn-group">
              ${HERO_CHARACTER_MODELS.map(
                (m) => `
                  <button class="hero-3d-pill ${(p.appearance?.characterId || 'classic') === m.id ? 'active' : ''}" data-char-model="${m.id}">
                    ${escapeHtml(m.label)}
                  </button>
                `
              ).join('')}
            </div>
            <div class="hero-3d-label">上場裝備外觀</div>
            <div class="hero-3d-btn-group">
              ${HERO_GEAR_MODES.map(
                (m) => `
                  <button class="hero-3d-pill ${(p.appearance?.gearMode || 'full') === m.id ? 'active' : ''}" data-gear-mode="${m.id}">
                    ${m.label}
                  </button>
                `
              ).join('')}
            </div>
            <div class="hero-3d-label">道帶顏色</div>
            <div class="hero-3d-btn-group">
              ${BELT_COLOR_PRESETS.map((b) => {
                const cur = (p.appearance?.beltColor || '').toLowerCase();
                const isActive = b.hex ? cur === b.hex.toLowerCase() : !cur;
                const swatch = b.hex || resolveBeltColors(p.belt, '').beltHex;
                return `
                  <button class="hero-3d-pill belt-preset-pill ${isActive ? 'active' : ''}" data-belt-color="${b.hex}">
                    <span class="belt-swatch-dot" style="background:${swatch};"></span>${b.label}
                  </button>
                `;
              }).join('')}
              <label class="hero-3d-pill belt-custom-picker ${isValidHexColor(p.appearance?.beltColor) && !BELT_COLOR_PRESETS.some((b) => b.hex && b.hex.toLowerCase() === (p.appearance?.beltColor || '').toLowerCase()) ? 'active' : ''}" title="自訂任意道帶顏色">
                <input type="color" id="input-custom-belt-color" value="${escapeHtml(resolveBeltColors(p.belt, p.appearance?.beltColor || '').beltHex)}" />
                <span>🎨 自訂</span>
              </label>
            </div>
            <div class="hero-3d-label">動作預覽</div>
            <div class="hero-3d-btn-group">
              ${[
                ['fighting', '備戰'],
                ['roundhouse', '旋踢'],
                ['cut_kick', '截擊'],
                ['axe_kick', '下劈'],
              ]
                .map(
                  ([pid, plabel]) => `
                    <button class="hero-3d-pill ${heroShowcaseState.poseId === pid ? 'active' : ''}" data-showcase-pose="${pid}">
                      ${plabel}
                    </button>
                  `
                )
                .join('')}
            </div>
          </div>
        </div>

        <div>
          ${statLabels
            .map(
              (s) => `
              <div class="stat-upgrade-row">
                <span style="font-size:13px;width:190px;">${s.label}</span>
                <div class="stat-bar-wrap"><div class="stat-bar-fill" style="width:${p.stats[s.key]}%"></div></div>
                <b style="width:30px;text-align:right;margin-right:8px;">${p.stats[s.key]}</b>
                <button class="primary-btn upgrade-stat-btn" data-stat="${s.key}" ${p.statPoints > 0 && p.stats[s.key] < 99 ? '' : 'disabled'}>+1</button>
              </div>
            `
            )
            .join('')}
        </div>

        <h3 style="margin-top:18px;font-size:15px;">公開賽榮譽獎牌 (${career.medals.length})</h3>
        <div class="medal-list">
          ${
            career.medals.length === 0
              ? '<span class="hint">尚未獲得公開賽獎牌，前往「各級公開賽」奪取金牌吧！</span>'
              : career.medals.map((m) => `<span class="medal-chip">🏅 ${m.title} (${m.placement})</span>`).join('')
          }
        </div>

        <div style="margin-top:20px;border-top:1px solid var(--panel-border);padding-top:12px;">
          <button class="danger-btn" id="btn-reset-career">重置選手生涯存檔</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h2>WT 世界跆拳道實戰規則手冊</h2>
        </div>
        <p class="hint">本遊戲完全參照現行 WT 三戰兩勝制（Best-of-3）與電子護具（PSS）計分規範：</p>
        <h3 style="font-size:15px;margin:10px 0 8px;">操作方式（兩套鍵位任選）</h3>
        <div class="control-schemes-grid">
          <div class="scheme-card">
            <h4>方案 A：雙手鍵盤</h4>
            <ul>
              <li><span>移動</span><span><kbd>A</kbd> 後退 / <kbd>D</kbd> 前進</span></li>
              <li><span>防禦</span><span><kbd>S</kbd> 或 <kbd>Space</kbd></span></li>
              <li><span>戰術步法</span><span><kbd>Q</kbd> 換腳 / <kbd>E</kbd> 閃避 / <kbd>F</kbd> 假動作</span></li>
              <li><span>申訴 / 繼續</span><span><kbd>V</kbd> 申訴 / <kbd>Enter</kbd> 下一回合</span></li>
            </ul>
          </div>
          <div class="scheme-card">
            <h4>方案 B：方向鍵 ＋ 右側數字區</h4>
            <ul>
              <li><span>移動</span><span><kbd>←</kbd> 後退 / <kbd>→</kbd> 前進</span></li>
              <li><span>防禦</span><span><kbd>↓</kbd> 或 <kbd>+</kbd></span></li>
              <li><span>戰術步法</span><span><kbd>/</kbd> 換腳 / <kbd>-</kbd> 閃避 / <kbd>*</kbd> 假動作</span></li>
              <li><span>申訴 / 繼續</span><span><kbd>.</kbd> 申訴 / <kbd>Enter</kbd> 下一回合</span></li>
            </ul>
          </div>
        </div>

        <table class="rules-table">
          <thead>
            <tr><th>有效攻擊技術</th><th>得分</th><th>按鍵 (字母 / 數字)</th><th>戰術特性</th></tr>
          </thead>
          <tbody>
            <tr><td>正拳直擊護具</td><td><b>1 分</b></td><td><kbd>J</kbd> / <kbd>1</kbd></td><td>出招最快，適合近身補分</td></tr>
            <tr><td>前腳截擊側踢</td><td><b>2 分</b></td><td><kbd>K</kbd> / <kbd>2</kbd></td><td>手長控距，能打斷前衝對手</td></tr>
            <tr><td>中端旋踢護具</td><td><b>2 分</b></td><td><kbd>L</kbd> / <kbd>3</kbd></td><td>主力得分技，開放站位威力更強</td></tr>
            <tr><td>雙飛連踢護具</td><td><b>2×2 分</b></td><td><kbd>H</kbd> / <kbd>7</kbd></td><td>騰空左右連踢兩記中端旋踢</td></tr>
            <tr><td>上端旋踢頭盔</td><td><b>3 分</b></td><td><kbd>U</kbd> / <kbd>4</kbd></td><td>越過胸口防禦橫掃頭盔</td></tr>
            <tr><td>上端下劈（斧踢）</td><td><b>3 分</b></td><td><kbd>Y</kbd> / <kbd>8</kbd></td><td>高舉過頂垂直劈下，破近身防守</td></tr>
            <tr><td>上端勾踢（擺踢）</td><td><b>3 分</b></td><td><kbd>N</kbd> / <kbd>9</kbd></td><td>繞過正面護臂由外側勾擊頭部</td></tr>
            <tr><td>轉身後踢護具</td><td><b>4 分</b></td><td><kbd>I</kbd> / <kbd>5</kbd></td><td>2+2 轉身加分，反擊前衝必殺技</td></tr>
            <tr><td>360 旋風中端踢</td><td><b>4 分</b></td><td><kbd>P</kbd> / <kbd>0</kbd></td><td>騰空 360° 轉身旋踢強攻護具</td></tr>
            <tr><td>後旋 / 360 旋風頭</td><td><b>5 分</b></td><td><kbd>O</kbd> / <kbd>6</kbd></td><td>3+2 最高分！失衡被擊中會倒地減分</td></tr>
          </tbody>
        </table>
        <ul style="font-size:13px;color:#334155;line-height:1.7;padding-left:18px;">
          <li><b>電子護具力道門檻 (PSS)：</b>輕微擦邊或防禦格擋會低於牛頓門檻而無法計分，需掌握「最佳距離甜蜜點」。</li>
          <li><b>同招識破與連發衰減：</b>連續重複同一招會造成肌肉疲勞（耗體增加、感應力道遞減）並被對手看穿閃避或後踢反擊；請搭配不同踢法、假動作（<kbd>F</kbd>）或換腳（<kbd>Q</kbd>）打破對手預判！</li>
          <li><b>12 分差提前勝 (PTG)：</b>單回合任一方領先達 12 分，該回合立即結束判勝。</li>
          <li><b>減分判罰 (Gam-jeom)：</b>踏出邊界線、轉身失衡倒地、或消極退避過久皆會被判減分（對手 +1 分）；單回合累計 <b>5 次減分</b>直接判負該回合。</li>
          <li><b>影像申訴卡 (IVR)：</b>每場各有 1 張申訴卡，遇爭議未感應的上端踢擊或出界判決可即時申訴，成功補分並保留卡片。</li>
        </ul>
      </div>
    </div>
  `;

  document.getElementById('btn-save-name').addEventListener('click', () => {
    const val = document.getElementById('input-player-name').value.trim();
    if (val) {
      career.player.name = val;
      saveCareer(career);
      renderHeader();
      renderProfileView();
    }
  });

  container.querySelectorAll('.upgrade-stat-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (upgradePlayerStat(career, btn.dataset.stat)) {
        renderProfileView();
        renderHeader();
      }
    });
  });

  document.getElementById('btn-reset-career').addEventListener('click', () => {
    if (window.confirm('確定要清除所有積分、獎牌與等級紀錄嗎？')) {
      career = createDefaultCareer();
      saveCareer(career);
      renderHeader();
      renderProfileView();
      renderWorldMap();
    }
  });

  container.querySelectorAll('[data-char-model]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const charId = btn.dataset.charModel;
      if (!career.player.appearance) career.player.appearance = {};
      career.player.appearance.characterId = charId;
      ensureCharacterGlbLoaded(charId);
      saveCareer(career);
      container.querySelectorAll('[data-char-model]').forEach((b) => b.classList.toggle('active', b === btn));
      const subEl = document.getElementById('hero-3d-char-sub');
      if (subEl) subEl.textContent = getCharacterModelSpec(charId).subtitle;
    });
  });

  container.querySelectorAll('[data-gear-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!career.player.appearance) career.player.appearance = {};
      career.player.appearance.gearMode = btn.dataset.gearMode;
      saveCareer(career);
      container.querySelectorAll('[data-gear-mode]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  const applyCustomBeltColor = (hex) => {
    if (!career.player.appearance) career.player.appearance = {};
    career.player.appearance.beltColor = hex;
    saveCareer(career);
    const cur = (hex || '').toLowerCase();
    const matchedPreset = BELT_COLOR_PRESETS.some((b) => b.hex && b.hex.toLowerCase() === cur);
    container.querySelectorAll('[data-belt-color]').forEach((b) => {
      const targetHex = (b.dataset.beltColor || '').toLowerCase();
      b.classList.toggle('active', targetHex ? cur === targetHex : !cur);
    });
    const customLabel = container.querySelector('.belt-custom-picker');
    if (customLabel) {
      customLabel.classList.toggle('active', Boolean(cur) && !matchedPreset);
    }
    const colorInput = document.getElementById('input-custom-belt-color');
    if (colorInput) {
      colorInput.value = resolveBeltColors(career.player.belt, hex).beltHex;
    }
  };

  container.querySelectorAll('[data-belt-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyCustomBeltColor(btn.dataset.beltColor || '');
    });
  });

  document.getElementById('input-custom-belt-color')?.addEventListener('input', (e) => {
    applyCustomBeltColor(e.target.value);
  });

  container.querySelectorAll('[data-showcase-pose]').forEach((btn) => {
    btn.addEventListener('click', () => {
      heroShowcaseState.poseId = btn.dataset.showcasePose;
      container.querySelectorAll('[data-showcase-pose]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  startProfileHeroPreview();
}

function startProfileHeroPreview() {
  if (profilePreviewRaf) {
    cancelAnimationFrame(profilePreviewRaf);
    profilePreviewRaf = null;
  }
  const previewCanvas = document.getElementById('hero-3d-preview');
  if (!previewCanvas) return;

  previewCanvas.onpointerdown = (e) => {
    heroShowcaseState.dragging = true;
    heroShowcaseState.autoSpin = false;
    heroShowcaseState.lastX = e.clientX;
    previewCanvas.setPointerCapture?.(e.pointerId);
  };
  previewCanvas.onpointermove = (e) => {
    if (!heroShowcaseState.dragging) return;
    const dx = e.clientX - heroShowcaseState.lastX;
    heroShowcaseState.lastX = e.clientX;
    heroShowcaseState.yaw += dx * 0.014;
  };
  const stopDrag = () => {
    heroShowcaseState.dragging = false;
  };
  previewCanvas.onpointerup = stopDrag;
  previewCanvas.onpointercancel = stopDrag;

  let prevTs = performance.now();
  const loop = (now) => {
    if (activeView !== 'profile' || matchEngine) {
      profilePreviewRaf = null;
      return;
    }
    const el = document.getElementById('hero-3d-preview');
    if (!el || !el.isConnected) {
      profilePreviewRaf = null;
      return;
    }
    const dt = Math.min((now - prevTs) / 1000, 0.05);
    prevTs = now;
    if (heroShowcaseState.autoSpin) {
      heroShowcaseState.yaw += dt * 0.42;
    }
    renderHero3DShowcase(el, {
      characterId: career.player.appearance?.characterId || 'classic',
      gearMode: career.player.appearance?.gearMode || 'full',
      poseId: heroShowcaseState.poseId,
      belt: career.player.belt,
      beltColor: career.player.appearance?.beltColor || '',
      time: now * 0.001,
      yaw: heroShowcaseState.yaw,
    });
    profilePreviewRaf = requestAnimationFrame(loop);
  };
  profilePreviewRaf = requestAnimationFrame(loop);
}

// --- VIEW 3.5: 2P LOCAL & ONLINE WEBRTC PVP LOBBY ---
function buildPvpFighterProfile(baseProfile, overrideName, side, useFairStats) {
  const fairStats = { speed: 75, power: 75, flexibility: 75, stamina: 78, balance: 75 };
  return {
    id: `${side}_pvp`,
    name: (overrideName || baseProfile?.name || (side === 'blue' ? '青方選手' : '王必勝')).slice(0, 14),
    belt: baseProfile?.belt || '黑帶二段',
    stats: useFairStats ? fairStats : { ...(baseProfile?.stats || fairStats) },
    appearance: {
      skin: side === 'blue' ? '#eec4a2' : '#e6b898',
      hair: side === 'blue' ? '#1e2430' : '#2b211b',
      dobokTrim: '#111827',
      heightScale: 1.0,
      ...(baseProfile?.appearance || {}),
    },
  };
}

function setPvpStatus(text, tone = '') {
  pvpUiState.statusText = text;
  pvpUiState.statusTone = tone;
  const pill = document.getElementById('pvp-net-status');
  if (pill) {
    pill.textContent = text;
    pill.className = `pvp-status-pill ${tone}`;
  }
}

function closeActiveNetSession() {
  if (netSession) {
    try {
      netSession.close();
    } catch {}
  }
  netSession = null;
  netRole = null;
  netLatencyMs = null;
}

function renderPvpView() {
  const container = document.getElementById('pvp-container');
  if (!container) return;
  const rtcSupported = isWebRTCSupported();
  const hasWaitingSession = Boolean(netSession);
  const p1CharId = pvpUiState.localP1CharId || career.player.appearance?.characterId || 'classic';
  const p2CharId = pvpUiState.localP2CharId || 'black_gold';

  container.innerHTML = `
    <div class="pvp-grid">
      <!-- Card 1: Local Same-Keyboard 2P -->
      <div class="panel">
        <div class="panel-header">
          <div>
            <span class="pvp-badge local">方案 3 ・ 同機雙打</span>
            <h2 style="margin-top:4px;">單機雙人鍵盤對戰</h2>
          </div>
          <span class="hint">零延遲・同台電腦立刻對決</span>
        </div>
        <p class="hint" style="margin-bottom:12px;">
          1P 使用左側字母區、2P 使用右側方向鍵與數字區（筆記型電腦無獨立小鍵盤時，2P 亦可用上方數字鍵 <kbd>1</kbd>~<kbd>0</kbd>）。
        </p>

        <div class="pvp-form-row">
          <label class="pvp-field">
            青方 1P 名稱
            <input id="pvp-local-p1" type="text" maxlength="14" value="${escapeHtml(career.player.name)}" />
          </label>
          <label class="pvp-field">
            紅方 2P 名稱
            <input id="pvp-local-p2" type="text" maxlength="14" value="${escapeHtml(pvpUiState.localP2Name)}" />
          </label>
        </div>

        <div class="pvp-form-row">
          <label class="pvp-field">
            青方 1P 參戰角色
            <select id="pvp-local-p1-char">
              ${HERO_CHARACTER_MODELS.map((m) => `<option value="${m.id}" ${p1CharId === m.id ? 'selected' : ''}>${escapeHtml(m.label)}</option>`).join('')}
            </select>
          </label>
          <label class="pvp-field">
            紅方 2P 參戰角色
            <select id="pvp-local-p2-char">
              ${HERO_CHARACTER_MODELS.map((m) => `<option value="${m.id}" ${p2CharId === m.id ? 'selected' : ''}>${escapeHtml(m.label)}</option>`).join('')}
            </select>
          </label>
        </div>

        <div class="pvp-form-row">
          <label class="pvp-field">
            每回合時間
            <select id="pvp-round-sec">
              <option value="60" ${pvpUiState.roundSec === 60 ? 'selected' : ''}>60 秒 × 3 回合</option>
              <option value="75" ${pvpUiState.roundSec === 75 ? 'selected' : ''}>75 秒 × 3 回合</option>
              <option value="90" ${pvpUiState.roundSec === 90 ? 'selected' : ''}>90 秒 × 3 回合 (正式賽制)</option>
            </select>
          </label>
          <label class="train-toggle" style="margin-top:16px;">
            <input id="pvp-fair-stats" type="checkbox" ${pvpUiState.fairStats ? 'checked' : ''} />
            <span>公平競技（雙方能力數值一致）</span>
          </label>
        </div>

        <button class="primary-btn" id="btn-start-local-2p" style="width:100%;padding:11px;font-size:15px;">
          ⚔ 立即開始同機雙人對打
        </button>

        <div class="pvp-controls-summary">
          <div class="pvp-key-card blue">
            <b style="color:#1d4ed8;">青方 1P（左手鍵區）</b><br/>
            移動：<kbd>A</kbd> 後退 / <kbd>D</kbd> 前進<br/>
            防禦：<kbd>S</kbd> 或 <kbd>Space</kbd><br/>
            步法：<kbd>Q</kbd> 換腳 / <kbd>E</kbd> 閃避 / <kbd>F</kbd> 假動作<br/>
            攻擊：<kbd>J</kbd>拳 <kbd>K</kbd>截 <kbd>L</kbd>旋 <kbd>H</kbd>雙飛 <kbd>U</kbd>上旋 <kbd>Y</kbd>劈 <kbd>N</kbd>勾 <kbd>I</kbd>後 <kbd>P</kbd>360中 <kbd>O</kbd>旋頭<br/>
            申訴：<kbd>V</kbd>
          </div>
          <div class="pvp-key-card red">
            <b style="color:#be123c;">紅方 2P（方向／數字區）</b><br/>
            移動：<kbd>←</kbd> 後退 / <kbd>→</kbd> 前進<br/>
            防禦：<kbd>↓</kbd> 或小鍵盤 <kbd>+</kbd><br/>
            步法：<kbd>/</kbd> 換腳 / <kbd>-</kbd> 閃避 / <kbd>*</kbd> 假動作<br/>
            攻擊：數字鍵 <kbd>1</kbd>拳 <kbd>2</kbd>截 <kbd>3</kbd>旋 <kbd>7</kbd>雙飛 <kbd>4</kbd>上旋 <kbd>8</kbd>劈 <kbd>9</kbd>勾 <kbd>5</kbd>後 <kbd>0</kbd>360中 <kbd>6</kbd>旋頭<br/>
            申訴：<kbd>.</kbd>
          </div>
        </div>
      </div>

      <!-- Card 2: Online WebRTC P2P -->
      <div class="panel">
        <div class="panel-header">
          <div>
            <span class="pvp-badge online">方案 1 ・ 房號／連結一鍵直連</span>
            <h2 style="margin-top:4px;">線上遠端雙人對戰 (WebRTC)</h2>
          </div>
        </div>
        <p class="hint" style="margin-bottom:10px;">
          只要分享 <b>6 碼房號</b> 或 <b>對戰連結</b> 給朋友即可自動連線對打；無須架設伺服器，支援 GitHub Pages。
        </p>

        <div class="pvp-status-pill ${pvpUiState.statusTone}" id="pvp-net-status">${escapeHtml(pvpUiState.statusText)}</div>

        <div class="pvp-tabs">
          <button class="pvp-tab-btn ${pvpUiState.onlineTab === 'host' ? 'active' : ''}" data-ptab="host">👑 建立房間（青方）</button>
          <button class="pvp-tab-btn ${pvpUiState.onlineTab === 'guest' ? 'active' : ''}" data-ptab="guest">🥋 加入房間（紅方）</button>
        </div>

        ${
          pvpUiState.onlineTab === 'host'
            ? `
          <div class="pvp-step-box">
            <div class="pvp-step-title">房主一步開戰：建立房間並分享給朋友</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="primary-btn" id="btn-quick-host" ${!rtcSupported ? 'disabled' : ''}>⚡ 一鍵建立線上房間</button>
              ${hasWaitingSession ? '<button class="danger-btn" id="btn-rtc-cancel">取消等待</button>' : ''}
            </div>
            ${
              pvpUiState.quickRoomCode
                ? `
              <div class="pvp-room-banner">
                <div>
                  <div class="hint">目前房間號碼（等待挑戰者加入中）</div>
                  <div class="pvp-room-code">${escapeHtml(pvpUiState.quickRoomCode)}</div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button class="train-mode-btn" id="btn-copy-room-code">📋 複製房號</button>
                  <button class="primary-btn" id="btn-copy-room-link">🔗 複製邀請連結</button>
                </div>
              </div>
            `
                : ''
            }
          </div>
        `
            : `
          <div class="pvp-step-box">
            <div class="pvp-step-title">挑戰者加入：輸入房號後自動握手開打</div>
            <div class="pvp-join-row">
              <input id="txt-quick-room-code" class="pvp-room-input" type="text" maxlength="12"
                placeholder="輸入 6 碼房號（例如 K7M3P9）" value="${escapeHtml(pvpUiState.joinRoomCode)}" />
              <button class="primary-btn" id="btn-quick-join" ${!rtcSupported ? 'disabled' : ''}>🥋 加入房間並開戰</button>
              ${hasWaitingSession ? '<button class="danger-btn" id="btn-rtc-cancel">取消</button>' : ''}
            </div>
          </div>
        `
        }

        <details class="pvp-fallback-details">
          <summary>進階／備用：手動貼上代碼連線（若公司或校園防火牆阻擋自動配對時使用）</summary>
          <div style="margin-top:10px;">
            ${
              pvpUiState.onlineTab === 'host'
                ? `
              <div class="pvp-step-box">
                <div class="pvp-step-title">手動步驟 1：產生並複製 TKD-OFFER 邀請碼</div>
                <div style="display:flex;gap:8px;margin-bottom:6px;">
                  <button class="train-mode-btn" id="btn-rtc-create-offer" ${!rtcSupported ? 'disabled' : ''}>產生手動邀請碼</button>
                  <button class="train-mode-btn" id="btn-copy-offer" ${pvpUiState.offerToken ? '' : 'disabled'}>📋 複製邀請碼</button>
                </div>
                <textarea class="pvp-token-box" id="txt-rtc-offer" readonly placeholder="TKD-OFFER...">${escapeHtml(pvpUiState.offerToken)}</textarea>
              </div>
              <div class="pvp-step-box">
                <div class="pvp-step-title">手動步驟 2：貼上朋友回傳的 TKD-ANSWER 回應碼</div>
                <textarea class="pvp-token-box" id="txt-rtc-host-answer" placeholder="TKD-ANSWER:...">${escapeHtml(pvpUiState.hostInputAnswer)}</textarea>
                <div style="display:flex;gap:8px;margin-top:6px;">
                  <button class="primary-btn" id="btn-rtc-connect-answer" ${hasWaitingSession ? '' : 'disabled'}>🔗 確認連線開戰</button>
                </div>
              </div>
            `
                : `
              <div class="pvp-step-box">
                <div class="pvp-step-title">手動步驟 1：貼上房主的 TKD-OFFER 邀請碼</div>
                <textarea class="pvp-token-box" id="txt-rtc-guest-offer" placeholder="TKD-OFFER:...">${escapeHtml(pvpUiState.guestInputOffer)}</textarea>
                <div style="display:flex;gap:8px;margin-top:6px;">
                  <button class="primary-btn" id="btn-rtc-accept-offer" ${!rtcSupported ? 'disabled' : ''}>產生回應碼</button>
                </div>
              </div>
              <div class="pvp-step-box">
                <div class="pvp-step-title">手動步驟 2：複製 TKD-ANSWER 回應碼回傳給房主</div>
                <textarea class="pvp-token-box" id="txt-rtc-answer" readonly placeholder="TKD-ANSWER...">${escapeHtml(pvpUiState.answerToken)}</textarea>
                <div style="display:flex;gap:8px;margin-top:6px;">
                  <button class="train-mode-btn" id="btn-copy-answer" ${pvpUiState.answerToken ? '' : 'disabled'}>📋 複製回應碼</button>
                </div>
              </div>
            `
            }
          </div>
        </details>
      </div>
    </div>
  `;

  document.getElementById('pvp-local-p2')?.addEventListener('input', (e) => {
    pvpUiState.localP2Name = e.target.value;
  });
  document.getElementById('pvp-local-p1-char')?.addEventListener('change', (e) => {
    pvpUiState.localP1CharId = e.target.value;
    ensureCharacterGlbLoaded(e.target.value);
  });
  document.getElementById('pvp-local-p2-char')?.addEventListener('change', (e) => {
    pvpUiState.localP2CharId = e.target.value;
    ensureCharacterGlbLoaded(e.target.value);
  });
  document.getElementById('pvp-round-sec')?.addEventListener('change', (e) => {
    pvpUiState.roundSec = Number(e.target.value) || 75;
  });
  document.getElementById('pvp-fair-stats')?.addEventListener('change', (e) => {
    pvpUiState.fairStats = e.target.checked;
  });

  document.getElementById('btn-start-local-2p')?.addEventListener('click', () => {
    sound.unlock();
    const p1Name = document.getElementById('pvp-local-p1')?.value.trim() || career.player.name;
    const p2Name = document.getElementById('pvp-local-p2')?.value.trim() || '王必勝';
    const selP1Char = document.getElementById('pvp-local-p1-char')?.value || p1CharId;
    const selP2Char = document.getElementById('pvp-local-p2-char')?.value || p2CharId;
    pvpUiState.localP2Name = p2Name;
    const useFair = document.getElementById('pvp-fair-stats')?.checked ?? true;
    const roundSec = Number(document.getElementById('pvp-round-sec')?.value) || 75;

    const blueProfile = buildPvpFighterProfile(career.player, p1Name, 'blue', useFair);
    blueProfile.appearance.characterId = selP1Char;
    const redProfile = buildPvpFighterProfile(null, p2Name, 'red', true);
    redProfile.appearance.characterId = selP2Char;
    redProfile.appearance.gearMode = 'full';
    startLocalPvpMatch(blueProfile, redProfile, { roundDurationSec: roundSec });
  });

  container.querySelectorAll('[data-ptab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pvpUiState.onlineTab = btn.dataset.ptab;
      renderPvpView();
    });
  });

  document.getElementById('txt-quick-room-code')?.addEventListener('input', (e) => {
    pvpUiState.joinRoomCode = normalizeRoomCode(e.target.value);
    e.target.value = pvpUiState.joinRoomCode;
  });
  document.getElementById('txt-rtc-host-answer')?.addEventListener('input', (e) => {
    pvpUiState.hostInputAnswer = e.target.value;
  });
  document.getElementById('txt-rtc-guest-offer')?.addEventListener('input', (e) => {
    pvpUiState.guestInputOffer = e.target.value;
  });

  function createSessionForSide(side) {
    const useFair = document.getElementById('pvp-fair-stats')?.checked ?? true;
    const roundSec = Number(document.getElementById('pvp-round-sec')?.value) || 75;
    const rawName = (career.player.name || '').trim();
    const effectiveName = side === 'red' && (!rawName || rawName === '林軒') ? '王必勝' : rawName;
    const localProfile = buildPvpFighterProfile(career.player, effectiveName, side, useFair);
    return createWebRTCDuelSession({
      localProfile,
      rulesConfig: { roundDurationSec: roundSec },
      onStatus: ({ text, stage }) => setPvpStatus(text, stage === 'connected' ? 'ok' : stage === 'closed' ? 'error' : ''),
      onConnected: ({ role, remoteProfile, rulesConfig }) => handleNetDuelConnected(role, localProfile, remoteProfile, rulesConfig),
      onMessage: handleNetControlMessage,
      onStateSnapshot: handleNetStateSnapshot,
      onLatency: (ms) => {
        netLatencyMs = ms;
      },
      onClose: handleNetClosed,
    });
  }

  document.getElementById('btn-quick-host')?.addEventListener('click', async () => {
    try {
      sound.unlock();
      closeActiveNetSession();
      pvpUiState.quickRoomCode = '';
      pvpUiState.offerToken = '';
      pvpUiState.answerToken = '';

      const roomCode = generateRoomCode(6);
      netSession = createSessionForSide('blue');
      const res = await netSession.hostQuickRoom(roomCode);
      pvpUiState.quickRoomCode = res.roomCode;
      pvpUiState.offerToken = res.offerToken;
      renderPvpView();
    } catch (err) {
      closeActiveNetSession();
      pvpUiState.quickRoomCode = '';
      setPvpStatus(`建立快速房間失敗：${err.message}（可改用下方手動代碼）`, 'error');
      renderPvpView();
    }
  });

  document.getElementById('btn-copy-room-code')?.addEventListener('click', async () => {
    if (!pvpUiState.quickRoomCode) return;
    try {
      await navigator.clipboard.writeText(pvpUiState.quickRoomCode);
      setPvpStatus(`已複製房號 ${pvpUiState.quickRoomCode}！請傳給朋友輸入加入。`, 'ok');
    } catch {
      setPvpStatus(`房號為：${pvpUiState.quickRoomCode}`, 'ok');
    }
  });

  document.getElementById('btn-copy-room-link')?.addEventListener('click', async () => {
    if (!pvpUiState.quickRoomCode) return;
    const inviteUrl = `${window.location.origin}${window.location.pathname}?room=${pvpUiState.quickRoomCode}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setPvpStatus('已複製對戰邀請連結！朋友點開即可一鍵加入對打。', 'ok');
    } catch {
      setPvpStatus(`請複製此連結：${inviteUrl}`, 'ok');
    }
  });

  document.getElementById('btn-quick-join')?.addEventListener('click', async () => {
    try {
      sound.unlock();
      closeActiveNetSession();
      const code = normalizeRoomCode(document.getElementById('txt-quick-room-code')?.value || pvpUiState.joinRoomCode);
      pvpUiState.joinRoomCode = code;
      netSession = createSessionForSide('red');
      await netSession.joinQuickRoom(code);
    } catch (err) {
      closeActiveNetSession();
      setPvpStatus(`加入失敗：${err.message}`, 'error');
    }
  });

  document.getElementById('btn-rtc-create-offer')?.addEventListener('click', async () => {
    try {
      sound.unlock();
      closeActiveNetSession();
      pvpUiState.quickRoomCode = '';
      pvpUiState.offerToken = '';
      pvpUiState.answerToken = '';
      pvpUiState.hostInputAnswer = '';
      netSession = createSessionForSide('blue');
      const token = await netSession.createHostOffer();
      pvpUiState.offerToken = token;
      renderPvpView();
    } catch (err) {
      setPvpStatus(`建立房間失敗：${err.message}`, 'error');
    }
  });

  document.getElementById('btn-copy-offer')?.addEventListener('click', async () => {
    if (!pvpUiState.offerToken) return;
    try {
      await navigator.clipboard.writeText(pvpUiState.offerToken);
      setPvpStatus('已複製邀請碼！請傳給朋友並等待對方回傳回應碼。', 'ok');
    } catch {
      document.getElementById('txt-rtc-offer')?.select();
      setPvpStatus('請按 Ctrl+C 手動複製上方邀請碼。');
    }
  });

  document.getElementById('btn-rtc-connect-answer')?.addEventListener('click', async () => {
    try {
      const answerText = document.getElementById('txt-rtc-host-answer')?.value || pvpUiState.hostInputAnswer;
      if (!netSession) throw new Error('請先建立邀請碼');
      await netSession.acceptAnswerAsHost(answerText);
    } catch (err) {
      setPvpStatus(`連線失敗：${err.message}`, 'error');
    }
  });

  document.getElementById('btn-rtc-accept-offer')?.addEventListener('click', async () => {
    try {
      sound.unlock();
      closeActiveNetSession();
      const offerText = document.getElementById('txt-rtc-guest-offer')?.value || pvpUiState.guestInputOffer;
      pvpUiState.guestInputOffer = offerText;
      netSession = createSessionForSide('red');
      const res = await netSession.acceptOfferAsGuest(offerText);
      pvpUiState.answerToken = res.answerToken;
      renderPvpView();
    } catch (err) {
      closeActiveNetSession();
      setPvpStatus(`解析邀請碼失敗：${err.message}`, 'error');
    }
  });

  document.getElementById('btn-copy-answer')?.addEventListener('click', async () => {
    if (!pvpUiState.answerToken) return;
    try {
      await navigator.clipboard.writeText(pvpUiState.answerToken);
      setPvpStatus('已複製回應碼！請回傳給房主，對方確認後將自動進入比賽。', 'ok');
    } catch {
      document.getElementById('txt-rtc-answer')?.select();
      setPvpStatus('請按 Ctrl+C 手動複製上方回應碼。');
    }
  });

  document.getElementById('btn-rtc-cancel')?.addEventListener('click', () => {
    closeActiveNetSession();
    pvpUiState.quickRoomCode = '';
    pvpUiState.offerToken = '';
    pvpUiState.answerToken = '';
    setPvpStatus('已取消線上房間。');
    renderPvpView();
  });
}

function handleNetDuelConnected(role, localProfile, remoteProfile, rulesConfig) {
  netRole = role;
  netLatencyMs = null;
  const blueProfile = role === 'host' ? localProfile : buildPvpFighterProfile(remoteProfile, remoteProfile?.name, 'blue', false);
  const rawGuestName = (remoteProfile?.name || '').trim();
  const resolvedGuestName = !rawGuestName || rawGuestName === '林軒' ? '王必勝' : rawGuestName;
  const redProfile = role === 'host' ? buildPvpFighterProfile(remoteProfile, resolvedGuestName, 'red', false) : localProfile;
  startOnlinePvpMatch(role, blueProfile, redProfile, rulesConfig);
}

function handleNetControlMessage(msg) {
  if (!matchEngine || matchContext?.mode !== 'online_pvp') return;
  if (netRole === 'host') {
    if (msg.type === 'p2_input' && msg.input) {
      matchEngine.inputs.red.left = Boolean(msg.input.left);
      matchEngine.inputs.red.right = Boolean(msg.input.right);
      matchEngine.inputs.red.guard = Boolean(msg.input.guard);
    } else if (msg.type === 'p2_tech' && msg.techId) {
      matchEngine.triggerFighterTechnique('red', msg.techId);
    } else if (msg.type === 'p2_util' && msg.action) {
      matchEngine.triggerFighterUtility('red', msg.action);
    } else if (msg.type === 'p2_ivr') {
      matchEngine.challengeVideoReplay('red');
    } else if (msg.type === 'request_next_round') {
      if (matchEngine.phase === 'ROUND_END') {
        arenaModal.classList.add('hidden');
        matchEngine.startNextRoundIfReady();
      }
    } else if (msg.type === 'request_rematch') {
      if (matchEngine.phase === 'MATCH_END') {
        restartOnlineMatchAsHost();
      }
    }
  } else if (netRole === 'guest') {
    if (msg.type === 'rematch') {
      const { blueProfile, redProfile, rulesConfig } = matchContext;
      startOnlinePvpMatch('guest', blueProfile, redProfile, rulesConfig);
    }
  }
}

function handleNetStateSnapshot(snap) {
  if (!matchEngine || matchContext?.mode !== 'online_pvp' || netRole !== 'guest') return;
  const prevPhase = matchEngine.phase;
  applyMatchSnapshot(matchEngine, snap);
  if ((prevPhase === 'ROUND_END' || prevPhase === 'MATCH_END') && (matchEngine.phase === 'INTRO' || matchEngine.phase === 'FIGHTING')) {
    arenaModal.classList.add('hidden');
    modalShownForPhase = null;
  }
}

function handleNetClosed(reason) {
  if (matchContext?.mode === 'online_pvp' && matchEngine) {
    window.alert(reason || '線上對手已中斷連線');
    exitArena(false);
  }
}

function restartOnlineMatchAsHost() {
  if (!matchContext || matchContext.mode !== 'online_pvp' || netRole !== 'host') return;
  const { blueProfile, redProfile, rulesConfig } = matchContext;
  netSession?.sendControl({ type: 'rematch' });
  startOnlinePvpMatch('host', blueProfile, redProfile, rulesConfig);
}

function hideArenaToolbars() {
  document.getElementById('training-panel').classList.add('hidden');
  document.getElementById('training-telemetry').classList.add('hidden');
  document.getElementById('controls-dock').classList.add('hidden');
  document.getElementById('controls-help-drawer').classList.add('hidden');
  document.getElementById('mobile-hud-controls')?.classList.add('hidden');
  document.body.classList.remove('touch-gamepad');
}

function syncTouchGamepadUI() {
  const dock = document.getElementById('controls-dock');
  const mobileHud = document.getElementById('mobile-hud-controls');
  const toggleBtn = document.getElementById('btn-toggle-touch');
  const isTraining = Boolean(matchEngine?.isTraining);

  document.body.classList.toggle('touch-gamepad', Boolean(touchGamepadActive));
  if (mobileHud) {
    mobileHud.classList.toggle('hidden', !touchGamepadActive);
  }
  if (toggleBtn) {
    toggleBtn.classList.toggle('active', Boolean(touchGamepadActive));
    toggleBtn.textContent = touchGamepadActive ? '📱 手遊搖桿：開' : '📱 手遊搖桿';
  }
  if (dock) {
    dock.classList.toggle('hidden', Boolean(touchGamepadActive) || !isTraining);
  }
}

function configureScoreboardParticipants() {
  const blueTag = document.getElementById('sb-blue-tag');
  const redTag = document.getElementById('sb-red-tag');
  const btnRedIvr = document.getElementById('btn-ivr-red');
  const tagRedIvr = document.getElementById('tag-red-ivr');
  const btnBlueIvr = document.getElementById('btn-ivr');

  const mode = matchContext?.mode;
  if (mode === 'local_pvp') {
    if (blueTag) blueTag.textContent = '青方 1P（左手鍵區）';
    if (redTag) redTag.textContent = '紅方 2P（方向／數字區）';
    btnBlueIvr?.classList.remove('hidden');
    btnRedIvr?.classList.remove('hidden');
    tagRedIvr?.classList.add('hidden');
  } else if (mode === 'online_pvp') {
    const isHost = netRole === 'host';
    if (blueTag) blueTag.textContent = isHost ? '青方房主（你）' : '青方房主（線上對手）';
    if (redTag) redTag.textContent = isHost ? '紅方挑戰者（線上對手）' : '紅方挑戰者（你）';
    if (isHost) {
      btnBlueIvr?.classList.remove('hidden');
      btnRedIvr?.classList.add('hidden');
      tagRedIvr?.classList.remove('hidden');
    } else {
      btnBlueIvr?.classList.add('hidden');
      btnRedIvr?.classList.remove('hidden');
      tagRedIvr?.classList.add('hidden');
    }
  } else {
    if (blueTag) blueTag.textContent = '青方選手（你）';
    if (redTag) redTag.textContent = matchEngine?.isTraining ? '電子練習靶' : '紅方選手（對手）';
    btnBlueIvr?.classList.remove('hidden');
    btnRedIvr?.classList.add('hidden');
    tagRedIvr?.classList.remove('hidden');
  }
}

// --- VIEW 4: ARENA & MATCH LOOP ---
function startMatch(opponentProfile, context) {
  sound.unlock();
  ensureCharacterGlbLoaded(career.player.appearance?.characterId);
  ensureCharacterGlbLoaded(opponentProfile?.appearance?.characterId);
  matchContext = { ...context, opponent: opponentProfile };
  modalShownForPhase = null;
  arenaModal.classList.add('hidden');
  hideArenaToolbars();

  matchEngine = createMatchEngine({
    blueProfile: career.player,
    redProfile: opponentProfile,
    rulesConfig: context.rulesConfig || {},
    sound,
  });

  configureScoreboardParticipants();
  syncTouchGamepadUI();
  switchView('arena');
  updateScoreboardDOM();

  if (rafId) cancelAnimationFrame(rafId);
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(matchLoop);
}

function startLocalPvpMatch(blueProfile, redProfile, rulesConfig) {
  sound.unlock();
  ensureCharacterGlbLoaded(blueProfile?.appearance?.characterId);
  ensureCharacterGlbLoaded(redProfile?.appearance?.characterId);
  matchContext = { mode: 'local_pvp', blueProfile, redProfile, rulesConfig };
  modalShownForPhase = null;
  arenaModal.classList.add('hidden');
  hideArenaToolbars();

  matchEngine = createMatchEngine({
    blueProfile,
    redProfile,
    rulesConfig,
    sound,
    redControl: 'local_p2',
  });

  configureScoreboardParticipants();
  syncTouchGamepadUI();
  switchView('arena');
  updateScoreboardDOM();

  if (rafId) cancelAnimationFrame(rafId);
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(matchLoop);
}

function startOnlinePvpMatch(role, blueProfile, redProfile, rulesConfig) {
  sound.unlock();
  ensureCharacterGlbLoaded(blueProfile?.appearance?.characterId);
  ensureCharacterGlbLoaded(redProfile?.appearance?.characterId);
  matchContext = { mode: 'online_pvp', role, blueProfile, redProfile, rulesConfig };
  modalShownForPhase = null;
  lastNetSyncSentAt = 0;
  lastBroadcastPhase = null;
  arenaModal.classList.add('hidden');
  hideArenaToolbars();

  matchEngine = createMatchEngine({
    blueProfile,
    redProfile,
    rulesConfig: rulesConfig || { roundDurationSec: 75 },
    sound,
    redControl: 'remote_p2',
  });

  configureScoreboardParticipants();
  syncTouchGamepadUI();
  switchView('arena');
  updateScoreboardDOM();

  if (rafId) cancelAnimationFrame(rafId);
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(matchLoop);
}

function startTrainingSession() {
  sound.unlock();
  ensureCharacterGlbLoaded(career.player.appearance?.characterId);
  matchContext = { mode: 'training', opponent: null };
  modalShownForPhase = null;
  arenaModal.classList.add('hidden');

  const trainingDummy = {
    id: 'training_dummy',
    name: '電子護具訓練靶',
    title: '道館練習人偶',
    country: 'TPE',
    belt: '黑帶陪練',
    stats: { speed: 65, power: 60, flexibility: 70, stamina: 90, balance: 85 },
    appearance: { skin: '#f0c4a0', hair: '#1c1e24', dobokTrim: '#1e293b', heightScale: 1.0 },
    aiProfile: { trainingMode: 'static', difficulty: 0.6 },
  };

  const infStam = document.getElementById('chk-infinite-stamina')?.checked ?? true;
  matchEngine = createMatchEngine({
    blueProfile: career.player,
    redProfile: trainingDummy,
    sound,
    isTraining: true,
    infiniteStamina: infStam,
  });

  configureScoreboardParticipants();
  document.querySelectorAll('.train-mode-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tmode === 'static');
  });
  document.getElementById('training-panel').classList.remove('hidden');
  document.getElementById('training-telemetry').classList.remove('hidden');
  document.getElementById('controls-dock').classList.remove('hidden');
  document.getElementById('controls-help-drawer').classList.add('hidden');
  const toggleDockBtn = document.getElementById('btn-toggle-dock');
  if (toggleDockBtn) toggleDockBtn.textContent = '⏷ 收合按鈕';

  syncTouchGamepadUI();
  switchView('arena');
  updateScoreboardDOM();

  if (rafId) cancelAnimationFrame(rafId);
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(matchLoop);
}

function matchLoop(now) {
  if (!matchEngine) return;
  const dt = (now - lastFrameTime) / 1000;
  lastFrameTime = now;

  const isOnlineGuest = matchContext?.mode === 'online_pvp' && netRole === 'guest';
  if (!isOnlineGuest) {
    stepMatchEngine(matchEngine, dt);
  }

  if (matchContext?.mode === 'online_pvp' && netRole === 'host' && netSession) {
    const phaseChanged = matchEngine.phase !== lastBroadcastPhase;
    if (phaseChanged || now - lastNetSyncSentAt >= 30) {
      netSession.sendSnapshot(exportMatchSnapshot(matchEngine));
      lastNetSyncSentAt = now;
      lastBroadcastPhase = matchEngine.phase;
    }
  }

  renderMatchCanvas(arenaCanvas, matchEngine);
  updateScoreboardDOM();

  if ((matchEngine.phase === 'ROUND_END' || matchEngine.phase === 'MATCH_END') && modalShownForPhase !== `${matchEngine.phase}_${matchEngine.rules.currentRound}`) {
    modalShownForPhase = `${matchEngine.phase}_${matchEngine.rules.currentRound}`;
    showRoundOrMatchModal();
  }

  rafId = requestAnimationFrame(matchLoop);
}

function updateScoreboardDOM() {
  if (!matchEngine) return;
  const { rules, fighters } = matchEngine;
  const rs = rules.roundState;

  document.getElementById('sb-blue-name').textContent = fighters.blue.name;
  document.getElementById('sb-red-name').textContent = fighters.red.name;
  document.getElementById('sb-blue-score').textContent = rs.scores.blue;
  document.getElementById('sb-red-score').textContent = rs.scores.red;

  const blueStamPct = Math.max(0, Math.min(100, (fighters.blue.stamina / fighters.blue.maxStamina) * 100));
  const redStamPct = Math.max(0, Math.min(100, (fighters.red.stamina / fighters.red.maxStamina) * 100));
  document.getElementById('sb-blue-stamina').style.width = `${blueStamPct}%`;
  document.getElementById('sb-red-stamina').style.width = `${redStamPct}%`;

  if (matchEngine.isTraining) {
    document.getElementById('sb-clock').textContent = '∞';
    document.getElementById('sb-round-label').textContent = '單人練習場';
    document.getElementById('sb-pss-pill').textContent = `感應門檻 ${rules.config.trunkPssThreshold}N ｜ 無限自由練習`;
    updateTrainingTelemetryDOM();
  } else {
    const mins = Math.floor(rs.timeRemaining / 60);
    const secs = Math.floor(rs.timeRemaining % 60);
    document.getElementById('sb-clock').textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    document.getElementById('sb-round-label').textContent = `第 ${rs.roundNumber} / ${rules.config.totalRounds} 回合`;
    if (matchContext?.mode === 'online_pvp') {
      const rttText = netLatencyMs != null ? `延遲 ${netLatencyMs}ms` : 'P2P 已連線';
      document.getElementById('sb-pss-pill').textContent = `線上對戰 ｜ ${rttText} ｜ 門檻 ${rules.config.trunkPssThreshold}N`;
    } else if (matchContext?.mode === 'local_pvp') {
      document.getElementById('sb-pss-pill').textContent = `同機雙打 ｜ 門檻 ${rules.config.trunkPssThreshold}N ｜ 12分差`;
    } else {
      document.getElementById('sb-pss-pill').textContent = `感應門檻 ${rules.config.trunkPssThreshold}N ｜ 12分差`;
    }
  }

  renderDots('sb-blue-rounds', rules.roundWins.blue, 2);
  renderDots('sb-red-rounds', rules.roundWins.red, 2);
  renderPips('sb-blue-gj', rs.gamJeoms.blue, 5);
  renderPips('sb-red-gj', rs.gamJeoms.red, 5);

  document.getElementById('sb-blue-ivr').textContent = rules.replayCards.blue;
  document.getElementById('sb-red-ivr').textContent = rules.replayCards.red;
  const redIvrBtnSpan = document.getElementById('sb-red-ivr-btn');
  if (redIvrBtnSpan) redIvrBtnSpan.textContent = rules.replayCards.red;
  document.getElementById('btn-ivr').disabled = rules.replayCards.blue <= 0;
  const btnRedIvr = document.getElementById('btn-ivr-red');
  if (btnRedIvr) btnRedIvr.disabled = rules.replayCards.red <= 0;
}

function renderDots(elId, count, total) {
  const el = document.getElementById(elId);
  let html = '';
  for (let i = 0; i < total; i++) {
    html += `<span class="r-dot ${i < count ? 'won' : ''}"></span>`;
  }
  el.innerHTML = html;
}

function renderPips(elId, count, total) {
  const el = document.getElementById(elId);
  let html = '';
  for (let i = 0; i < total; i++) {
    html += `<span class="gj-pip ${i < count ? 'on' : ''}"></span>`;
  }
  el.innerHTML = html;
}

function showRoundOrMatchModal() {
  const { rules, fighters } = matchEngine;
  const lastRound = rules.roundHistory[rules.roundHistory.length - 1];
  const isMatchEnd = matchEngine.phase === 'MATCH_END';

  const bStat = lastRound.stats.blue;
  const rStat = lastRound.stats.red;

  let rewardsHtml = '';
  if (isMatchEnd) {
    const playerWon = rules.matchWinner === 'blue';
    const opp = matchContext.opponent;

    if (matchContext.mode === 'dojo') {
      const xpEarned = playerWon ? opp.xpReward : Math.round(opp.xpReward * 0.35);
      const rankEarned = playerWon ? opp.rankReward : 10;
      const { leveledUp } = grantMatchRewards(career, {
        won: playerWon,
        xpEarned,
        rankEarned,
        opponentId: opp.id,
      });
      rewardsHtml = `
        <p style="color:${playerWon ? '#059669' : '#e11d48'};font-weight:700;">
          獲得經驗 +${xpEarned} XP ｜ 積分 +${rankEarned} ${leveledUp ? '🎉 等級提升！獲得 2 點能力配點！' : ''}
        </p>
      `;
    } else if (matchContext.mode === 'tournament' && career.activeTournament) {
      const bracket = career.activeTournament;
      const summary = `${rules.roundWins.blue}:${rules.roundWins.red}`;
      resolveTournamentRound(bracket, playerWon, summary);

      let xpEarned = playerWon ? 95 : 40;
      let rankEarned = playerWon ? 60 : 20;

      if (bracket.status === 'CHAMPION') {
        xpEarned += bracket.rewards.championXp;
        rankEarned += bracket.rewards.championRank;
        career.medals.push({
          tournamentId: bracket.tournamentId,
          title: bracket.rewards.medalTitle,
          grade: bracket.grade,
          placement: '金牌冠軍',
        });
      } else if (bracket.status === 'ELIMINATED' && bracket.currentRoundIndex >= bracket.rounds.length - 1) {
        xpEarned += bracket.rewards.runnerUpXp;
        rankEarned += bracket.rewards.runnerUpRank;
        career.medals.push({
          tournamentId: bracket.tournamentId,
          title: bracket.tournamentName,
          grade: bracket.grade,
          placement: '銀牌亞軍',
        });
      }

      const { leveledUp } = grantMatchRewards(career, {
        won: playerWon,
        xpEarned,
        rankEarned,
        opponentId: opp.id,
      });
      rewardsHtml = `
        <p style="color:${playerWon ? '#b45309' : '#e11d48'};font-weight:700;">
          ${bracket.status === 'CHAMPION' ? '🏆 奪得公開賽金牌冠軍！' : playerWon ? '晉級下一輪！' : '本屆公開賽止步'}
          <br/>獲得 +${xpEarned} XP ｜ +${rankEarned} 積分 ${leveledUp ? '🎉 升級！' : ''}
        </p>
      `;
    }
    renderHeader();
  }

  const isPvp = matchContext.mode === 'local_pvp' || matchContext.mode === 'online_pvp';
  const isOnlineGuest = matchContext.mode === 'online_pvp' && netRole === 'guest';
  const exitLabel =
    matchContext.mode === 'tournament'
      ? '返回公開賽籤表'
      : isPvp
        ? '返回雙人對打大廳'
        : '返回道館地圖';

  arenaModal.innerHTML = `
    <div class="arena-modal-card">
      <h3>${escapeHtml(matchEngine.refereeCall || '')}</h3>
      <p>${escapeHtml(matchEngine.refereeSubCall || '')}</p>
      <div class="round-breakdown">
        <div><b>第 ${Number(lastRound.roundNumber) || 1} 回合比分：</b> ${escapeHtml(fighters.blue.name)} <b>${Number(lastRound.scores.blue) || 0}</b> : <b>${Number(lastRound.scores.red) || 0}</b> ${escapeHtml(fighters.red.name)}</div>
        <div style="margin-top:6px;font-size:12px;color:#475569;">
          藍方有效擊打：正拳×${bStat.punch} | 軀幹×${bStat.trunk_kick} | 上端×${bStat.head_kick} | 轉身軀幹×${bStat.turning_trunk_kick} | 轉身上端×${bStat.turning_head_kick} (減分 ${lastRound.gamJeoms.blue})<br/>
          紅方有效擊打：正拳×${rStat.punch} | 軀幹×${rStat.trunk_kick} | 上端×${rStat.head_kick} | 轉身軀幹×${rStat.turning_trunk_kick} | 轉身上端×${rStat.turning_head_kick} (減分 ${lastRound.gamJeoms.red})
        </div>
      </div>
      ${rewardsHtml}
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        ${
          isMatchEnd && isPvp
            ? `<button class="primary-btn" id="btn-modal-rematch">${isOnlineGuest ? '請求再戰一場' : '🔄 再戰一場'}</button>`
            : ''
        }
        <button class="${isMatchEnd && isPvp ? 'train-mode-btn' : 'primary-btn'}" id="btn-modal-continue" style="${isMatchEnd && isPvp ? 'padding:9px 14px;font-size:13px;' : ''}">
          ${isMatchEnd ? exitLabel : isOnlineGuest ? `準備好開始第 ${rules.currentRound + 1} 回合` : `開始第 ${rules.currentRound + 1} 回合`}
        </button>
      </div>
    </div>
  `;
  arenaModal.classList.remove('hidden');

  document.getElementById('btn-modal-rematch')?.addEventListener('click', (e) => {
    if (matchContext.mode === 'local_pvp') {
      startLocalPvpMatch(matchContext.blueProfile, matchContext.redProfile, matchContext.rulesConfig);
    } else if (matchContext.mode === 'online_pvp') {
      if (netRole === 'host') {
        restartOnlineMatchAsHost();
      } else {
        netSession?.sendControl({ type: 'request_rematch' });
        e.currentTarget.textContent = '已送出再戰請求，等待房主...';
        e.currentTarget.disabled = true;
      }
    }
  });

  document.getElementById('btn-modal-continue').addEventListener('click', (e) => {
    if (isMatchEnd) {
      exitArena(true);
    } else if (isOnlineGuest) {
      netSession?.sendControl({ type: 'request_next_round' });
      e.currentTarget.textContent = '等待房主開始下一回合...';
      e.currentTarget.disabled = true;
    } else {
      arenaModal.classList.add('hidden');
      matchEngine.startNextRoundIfReady();
    }
  });
}

function exitArena(completed) {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
  const mode = matchContext?.mode || 'dojo';
  if (mode === 'online_pvp') {
    closeActiveNetSession();
    pvpUiState.quickRoomCode = '';
    pvpUiState.offerToken = '';
    pvpUiState.answerToken = '';
    setPvpStatus('已離開線上對戰房。');
  }
  matchEngine = null;
  matchContext = null;
  arenaModal.classList.add('hidden');
  hideArenaToolbars();
  const nextView =
    mode === 'local_pvp' || mode === 'online_pvp'
      ? 'pvp'
      : completed && mode === 'tournament'
        ? 'tournaments'
        : 'map';
  switchView(nextView);
}

// --- CONTROLS (KEYBOARD + ON-SCREEN BUTTONS) ---
function bindArenaControls() {
  const p1TechByCode = {
    KeyJ: 'punch',
    KeyK: 'cut_kick',
    KeyL: 'roundhouse',
    KeyU: 'high_kick',
    KeyI: 'back_kick',
    KeyO: 'spin_head',
    KeyH: 'double_roundhouse',
    KeyY: 'axe_kick',
    KeyN: 'hook_kick',
    KeyP: 'tornado_body',
  };

  const p2TechByCode = {
    Digit1: 'punch',
    Numpad1: 'punch',
    Digit2: 'cut_kick',
    Numpad2: 'cut_kick',
    Digit3: 'roundhouse',
    Numpad3: 'roundhouse',
    Digit4: 'high_kick',
    Numpad4: 'high_kick',
    Digit5: 'back_kick',
    Numpad5: 'back_kick',
    Digit6: 'spin_head',
    Numpad6: 'spin_head',
    Digit7: 'double_roundhouse',
    Numpad7: 'double_roundhouse',
    Digit8: 'axe_kick',
    Numpad8: 'axe_kick',
    Digit9: 'hook_kick',
    Numpad9: 'hook_kick',
    Digit0: 'tornado_body',
    Numpad0: 'tornado_body',
  };

  const numKeyFallback = {
    1: 'punch',
    2: 'cut_kick',
    3: 'roundhouse',
    4: 'high_kick',
    5: 'back_kick',
    6: 'spin_head',
    7: 'double_roundhouse',
    8: 'axe_kick',
    9: 'hook_kick',
    0: 'tornado_body',
  };

  const isOnlineGuest = () => matchContext?.mode === 'online_pvp' && netRole === 'guest';

  function setHold(side, inputKey, value) {
    if (!matchEngine) return;
    if (matchEngine.inputs[side][inputKey] === value) return;
    matchEngine.inputs[side][inputKey] = value;
    if (side === 'red' && isOnlineGuest()) {
      netSession?.sendControl({ type: 'p2_input', input: { ...matchEngine.inputs.red } });
    }
  }

  function dispatchTech(side, techId) {
    if (!matchEngine) return;
    if (side === 'red' && isOnlineGuest()) {
      netSession?.sendControl({ type: 'p2_tech', techId });
    } else {
      matchEngine.triggerFighterTechnique(side, techId);
    }
  }

  function dispatchUtil(side, action) {
    if (!matchEngine) return;
    if (side === 'red' && isOnlineGuest()) {
      netSession?.sendControl({ type: 'p2_util', action });
    } else {
      matchEngine.triggerFighterUtility(side, action);
    }
  }

  function dispatchIvr(side) {
    if (!matchEngine) return;
    if (side === 'red' && isOnlineGuest()) {
      netSession?.sendControl({ type: 'p2_ivr' });
    } else {
      matchEngine.challengeVideoReplay(side);
    }
  }

  function updateMoveOrGuardFromKey(e, isDown) {
    const mode = matchContext?.mode;
    const isP1Left = e.code === 'KeyA';
    const isP1Right = e.code === 'KeyD';
    const isP1Guard = e.code === 'KeyS' || e.code === 'Space';

    const isP2Left = e.code === 'ArrowLeft' || e.key === 'ArrowLeft';
    const isP2Right = e.code === 'ArrowRight' || e.key === 'ArrowRight';
    const isP2Guard = e.code === 'ArrowDown' || e.key === 'ArrowDown' || e.code === 'NumpadAdd';

    if (mode === 'local_pvp') {
      if (isP1Left) setHold('blue', 'left', isDown);
      if (isP1Right) setHold('blue', 'right', isDown);
      if (isP1Guard) setHold('blue', 'guard', isDown);
      if (isP2Left) setHold('red', 'left', isDown);
      if (isP2Right) setHold('red', 'right', isDown);
      if (isP2Guard) setHold('red', 'guard', isDown);
      return;
    }

    const soloSide = isOnlineGuest() ? 'red' : 'blue';
    if (isP1Left || isP2Left) setHold(soloSide, 'left', isDown);
    if (isP1Right || isP2Right) setHold(soloSide, 'right', isDown);
    if (isP1Guard || isP2Guard) setHold(soloSide, 'guard', isDown);
  }

  window.addEventListener('keydown', (e) => {
    if (!matchEngine || activeView !== 'arena') return;

    // Prevent browser scrolling on ALL navigation/guard keys EVEN on key-repeat!
    if (
      e.code === 'Space' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'PageUp' ||
      e.code === 'PageDown' ||
      e.key === ' ' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;
    sound.unlock();

    updateMoveOrGuardFromKey(e, true);

    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !arenaModal.classList.contains('hidden')) {
      e.preventDefault();
      document.getElementById('btn-modal-continue')?.click();
      return;
    }

    const mode = matchContext?.mode;
    const p1Tech = p1TechByCode[e.code];
    const p2Tech = p2TechByCode[e.code] || numKeyFallback[e.key];

    if (mode === 'local_pvp') {
      if (p1Tech) dispatchTech('blue', p1Tech);
      if (p2Tech) dispatchTech('red', p2Tech);

      if (e.code === 'KeyQ') dispatchUtil('blue', 'switch');
      else if (e.code === 'KeyE') dispatchUtil('blue', 'lean_back');
      else if (e.code === 'KeyF') dispatchUtil('blue', 'feint');
      else if (e.code === 'KeyV') dispatchIvr('blue');

      if (e.code === 'NumpadDivide' || e.code === 'Slash') {
        e.preventDefault();
        dispatchUtil('red', 'switch');
      } else if (e.code === 'NumpadSubtract' || e.code === 'Minus') {
        e.preventDefault();
        dispatchUtil('red', 'lean_back');
      } else if (e.code === 'NumpadMultiply' || e.code === 'BracketRight') {
        e.preventDefault();
        dispatchUtil('red', 'feint');
      } else if (e.code === 'NumpadDecimal' || e.code === 'Period') {
        e.preventDefault();
        dispatchIvr('red');
      }
      return;
    }

    const soloSide = isOnlineGuest() ? 'red' : 'blue';
    const techId = p1Tech || p2Tech;
    if (techId) {
      dispatchTech(soloSide, techId);
    } else if (e.code === 'KeyQ' || e.code === 'NumpadDivide') {
      e.preventDefault();
      dispatchUtil(soloSide, 'switch');
    } else if (e.code === 'KeyE' || e.code === 'NumpadSubtract') {
      e.preventDefault();
      dispatchUtil(soloSide, 'lean_back');
    } else if (e.code === 'KeyF' || e.code === 'NumpadMultiply') {
      e.preventDefault();
      dispatchUtil(soloSide, 'feint');
    } else if (e.code === 'KeyV' || e.code === 'NumpadDecimal') {
      e.preventDefault();
      dispatchIvr(soloSide);
    }
  });

  window.addEventListener('keyup', (e) => {
    if (!matchEngine) return;
    updateMoveOrGuardFromKey(e, false);
  });

  window.addEventListener('blur', () => {
    if (!matchEngine) return;
    setHold('blue', 'left', false);
    setHold('blue', 'right', false);
    setHold('blue', 'guard', false);
    setHold('red', 'left', false);
    setHold('red', 'right', false);
    setHold('red', 'guard', false);
  });

  // Multi-touch capable on-screen hold buttons & mobile virtual joystick
  let guardButtonHeld = false;
  let joystickGuardHeld = false;
  const syncCombinedGuard = () => {
    setHold(isOnlineGuest() ? 'red' : 'blue', 'guard', guardButtonHeld || joystickGuardHeld);
  };
  const applyHoldFromTouch = (inputKey, pressed) => {
    if (inputKey === 'guard') {
      guardButtonHeld = pressed;
      syncCombinedGuard();
    } else {
      setHold(isOnlineGuest() ? 'red' : 'blue', inputKey, pressed);
    }
  };
  bindHoldButton('btn-move-left', 'left', applyHoldFromTouch);
  bindHoldButton('btn-move-right', 'right', applyHoldFromTouch);
  bindHoldButton('btn-guard', 'guard', applyHoldFromTouch);
  bindHoldButton('mob-guard-btn', 'guard', applyHoldFromTouch);

  const joyEl = document.getElementById('mob-joystick');
  const knobEl = document.getElementById('mob-joy-knob');
  if (joyEl && knobEl) {
    let activeStickId = null;
    let joystickDodgeLatch = false;

    const resetStick = () => {
      activeStickId = null;
      joystickDodgeLatch = false;
      joyEl.classList.remove('dragging', 'dodging');
      knobEl.style.transform = 'translate(-50%, -50%)';
      setHold(isOnlineGuest() ? 'red' : 'blue', 'left', false);
      setHold(isOnlineGuest() ? 'red' : 'blue', 'right', false);
      joystickGuardHeld = false;
      syncCombinedGuard();
    };

    const updateStickFromPoint = (clientX, clientY) => {
      const rect = joyEl.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = rect.width * 0.34;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR && dist > 0) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knobEl.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;

      const side = isOnlineGuest() ? 'red' : 'blue';
      setHold(side, 'left', dx < -11);
      setHold(side, 'right', dx > 11);
      joystickGuardHeld = dy > rect.height * 0.16;
      syncCombinedGuard();

      const dodgeTriggerY = -(rect.height * 0.15);
      const dodgeResetY = -(rect.height * 0.08);
      if (dy <= dodgeTriggerY && Math.abs(dy) >= Math.abs(dx) * 0.85) {
        if (!joystickDodgeLatch) {
          joystickDodgeLatch = true;
          joyEl.classList.add('dodging');
          dispatchUtil(side, 'lean_back');
        }
      } else if (dy > dodgeResetY) {
        joystickDodgeLatch = false;
        joyEl.classList.remove('dodging');
      }
    };

    joyEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sound.unlock();
      activeStickId = e.pointerId;
      joyEl.classList.add('dragging');
      try {
        joyEl.setPointerCapture?.(e.pointerId);
      } catch {}
      updateStickFromPoint(e.clientX, e.clientY);
    });

    joyEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeStickId) return;
      e.preventDefault();
      updateStickFromPoint(e.clientX, e.clientY);
    });

    const releaseStick = (e) => {
      if (e.pointerId !== activeStickId) return;
      resetStick();
    };

    joyEl.addEventListener('pointerup', releaseStick);
    joyEl.addEventListener('pointercancel', releaseStick);
    joyEl.addEventListener('lostpointercapture', releaseStick);
  }

  const bindInstantTouchButton = (el, handler) => {
    let lastPointerFire = 0;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.blur();
      lastPointerFire = performance.now();
      sound.unlock();
      handler();
    });
    el.addEventListener('click', (e) => {
      if (performance.now() - lastPointerFire < 450) return;
      e.currentTarget.blur();
      sound.unlock();
      handler();
    });
  };

  document.querySelectorAll('.tech-btn').forEach((btn) => {
    bindInstantTouchButton(btn, () => {
      if (!matchEngine) return;
      dispatchTech(isOnlineGuest() ? 'red' : 'blue', btn.dataset.tech);
    });
  });

  document.querySelectorAll('.util-btn').forEach((btn) => {
    bindInstantTouchButton(btn, () => {
      if (!matchEngine) return;
      dispatchUtil(isOnlineGuest() ? 'red' : 'blue', btn.dataset.util);
    });
  });

  document.getElementById('btn-toggle-touch')?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    touchGamepadActive = !touchGamepadActive;
    syncTouchGamepadUI();
  });

  // Prevent accidental text selection, drag ghosts, or OS callout menus during tablet/phone play
  const arenaEl = views.arena;
  if (arenaEl) {
    arenaEl.addEventListener('selectstart', (e) => {
      if (!e.target?.closest?.('input, textarea, select')) {
        e.preventDefault();
      }
    });
    arenaEl.addEventListener('dragstart', (e) => e.preventDefault());
    arenaEl.addEventListener('contextmenu', (e) => {
      if (!e.target?.closest?.('input, textarea, select')) {
        e.preventDefault();
      }
    });
    arenaEl.addEventListener('dblclick', (e) => e.preventDefault());
    arenaEl.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches && e.touches.length > 1 && !e.target?.closest?.('#mobile-hud-controls')) {
          e.preventDefault();
        }
      },
      { passive: false }
    );
  }

  // Block iOS/iPadOS Safari pinch gesture zoom anywhere while inside the arena
  const preventSafariPinchZoom = (e) => {
    if (document.body.classList.contains('in-arena')) {
      e.preventDefault();
    }
  };
  window.addEventListener('gesturestart', preventSafariPinchZoom, { passive: false });
  window.addEventListener('gesturechange', preventSafariPinchZoom, { passive: false });
  window.addEventListener('gestureend', preventSafariPinchZoom, { passive: false });

  document.getElementById('btn-ivr').addEventListener('click', (e) => {
    e.currentTarget.blur();
    if (!matchEngine) return;
    sound.unlock();
    dispatchIvr('blue');
  });

  document.getElementById('btn-ivr-red')?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    if (!matchEngine) return;
    sound.unlock();
    dispatchIvr('red');
  });

  const helpDrawer = document.getElementById('controls-help-drawer');
  document.getElementById('btn-toggle-help')?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    helpDrawer?.classList.toggle('hidden');
  });

  const controlsDock = document.getElementById('controls-dock');
  document.getElementById('btn-toggle-dock')?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    if (!controlsDock) return;
    const collapsed = controlsDock.classList.toggle('hidden');
    e.currentTarget.textContent = collapsed ? '🔼 展開按鈕' : '⏷ 收合按鈕';
  });

  // Solo Training Controls
  document.querySelectorAll('.train-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!matchEngine?.isTraining) return;
      document.querySelectorAll('.train-mode-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      matchEngine.setTrainingMode(btn.dataset.tmode);
    });
  });

  document.getElementById('chk-infinite-stamina')?.addEventListener('change', (e) => {
    if (matchEngine?.isTraining) {
      matchEngine.infiniteStamina = e.target.checked;
    }
  });

  document.getElementById('btn-reset-training')?.addEventListener('click', () => {
    if (matchEngine?.isTraining) {
      matchEngine.resetTrainingStats();
      updateScoreboardDOM();
    }
  });
}

function updateTrainingTelemetryDOM() {
  if (!matchEngine?.isTraining) return;
  const el = document.getElementById('training-telemetry');
  const { blue, red } = matchEngine.fighters;
  const dist = Math.abs(red.x - blue.x);

  let distHint = '✅ 中距甜蜜點';
  if (dist < 0.72) distHint = '🥊 近身正拳距離';
  else if (dist > 1.65) distHint = '⚠ 距離過遠';
  else if (dist > 1.38) distHint = '⚡ 長距截擊/旋踢';

  const last = matchEngine.lastStrikeTelemetry;
  const lastText = last
    ? `${last.techName} <b>${last.impact}N</b> / ${last.threshold}N (${last.scored ? `+${last.points}分` : last.isBlocked ? '被格擋' : '未達門檻'})`
    : '尚未擊中';

  const isOpenStance = blue.leadLeg !== red.leadLeg;
  const stanceText = isOpenStance ? '開放站位(旋踢+8%)' : '閉合站位(後踢+8%)';
  const st = matchEngine.rules.roundState.stats.blue;
  el.innerHTML = `
    <span>距離：<b>${dist.toFixed(2)}m</b> (${distHint})</span>
    <span>上一擊：${lastText}</span>
    <span><b>${stanceText}</b> ｜ 命中 <b>${st.pssHits}</b> 次</span>
  `;
}

function bindHoldButton(elId, inputKey, onHoldChange) {
  const el = document.getElementById(elId);
  if (!el) return;
  const activePointers = new Set();

  const update = (pressed) => {
    if (matchEngine) {
      onHoldChange(inputKey, pressed);
    }
    el.classList.toggle('active', pressed);
  };

  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sound.unlock();
    activePointers.add(e.pointerId);
    try {
      el.setPointerCapture?.(e.pointerId);
    } catch {}
    update(true);
  });

  const releasePointer = (e) => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.delete(e.pointerId);
    if (activePointers.size === 0) {
      update(false);
    }
  };

  el.addEventListener('pointerup', releasePointer);
  el.addEventListener('pointercancel', releasePointer);
  el.addEventListener('lostpointercapture', releasePointer);
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

init();
