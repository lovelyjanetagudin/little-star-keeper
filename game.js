import {
  isSupabaseConfigured,
  saveGameRecord,
  fetchPlayerLastRecord,
  fetchLeaderboard
} from "./supabaseClient.js";
import {
  startMusic,
  stopMusic,
  pauseMusic,
  resumeMusicIfPlaying,
  playCatchChime,
  toggleMute,
  isMusicMuted
} from "./audio.js";

const LOCAL_RECORDS_KEY = "lsk-records";
const LOCAL_NICKNAME_KEY = "lsk-nickname";
const WIN_SCORE = 100;
const POINTS_PER_STAR = 1;

const $ = (selector) => document.querySelector(selector);
const shell = $(".game-shell");
const skyCanvas = $("#skyCanvas");
const skyCtx = skyCanvas.getContext("2d");
const canvas = $("#gameCanvas");
const ctx = canvas.getContext("2d");
const playArea = $("#playArea");
const nicknameInput = $("#nicknameInput");
const startButton = $("#startButton");
const statusEl = $("#saveStatus");
const scoreEl = $("#scoreValue");
const livesEl = $("#livesValue");
const startScreen = $("#startScreen");
const resultScreen = $("#resultScreen");
const hud = $("#hud");
const controls = $("#gameControls");
const bestScoreEl = $("#bestScore");
const leftButton = $("#leftButton");
const rightButton = $("#rightButton");
const againButton = $("#againButton");
const backToStartButton = $("#backToStartButton");
const musicToggleBtn = $("#musicToggle");

const leaderboardModal = $("#leaderboardModal");
const leaderboardList = $("#leaderboardList");
const leaderboardEmpty = $("#leaderboardEmpty");
const leaderboardSubtitle = $("#leaderboardSubtitle");
const openLeaderboardStart = $("#openLeaderboardStart");
const openLeaderboardResult = $("#openLeaderboardResult");
const closeLeaderboardBtn = $("#closeLeaderboard");
const backLeaderboardBtn = $("#backLeaderboard");
const refreshLeaderboardBtn = $("#refreshLeaderboard");

const howToModal = $("#howToModal");
const openHowToStart = $("#openHowToStart");
const closeHowToBtn = $("#closeHowTo");
const backHowToBtn = $("#backHowTo");

const state = {
  mode: "start",
  nickname: "",
  score: 0,
  lives: 3,
  basketX: 0,
  basketY: 0,
  basketWidth: 112,
  basketHeight: 65,
  stars: [],
  particles: [],
  spawnTimer: 0,
  lastFrame: 0,
  keys: { left: false, right: false },
  draggingPointerId: null,
  lastRecord: null,
  starting: false
};

function safeStorageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

const previousName = safeStorageGet(LOCAL_NICKNAME_KEY);
if (previousName) {
  nicknameInput.value = previousName;
}

if (!isSupabaseConfigured()) {
  statusEl.textContent = "Local play is ready. Add Supabase project settings to sync records online.";
} else {
  loadPlayerRecord(previousName);
}

function updateMusicToggleUI() {
  const muted = isMusicMuted();
  musicToggleBtn.textContent = muted ? "♪ OFF" : "♪ ON";
  musicToggleBtn.classList.toggle("is-muted", muted);
  musicToggleBtn.setAttribute("aria-pressed", String(muted));
  musicToggleBtn.setAttribute("aria-label", muted ? "Unmute calming music" : "Mute calming music");
}

updateMusicToggleUI();

function getLocalRecords() {
  try {
    const parsed = JSON.parse(safeStorageGet(LOCAL_RECORDS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalRecord(record) {
  const records = getLocalRecords();
  records.unshift(record);
  safeStorageSet(LOCAL_RECORDS_KEY, JSON.stringify(records.slice(0, 100)));
}

function resizeCanvas(target, context) {
  const rect = target.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.max(1, Math.round(rect.width * ratio));
  const pixelHeight = Math.max(1, Math.round(rect.height * ratio));
  if (target.width !== pixelWidth || target.height !== pixelHeight) {
    target.width = pixelWidth;
    target.height = pixelHeight;
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { width: rect.width, height: rect.height };
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function drawFourPointStar(context, x, y, radius, alpha = 1) {
  context.save();
  context.translate(x, y);
  context.globalAlpha = alpha;
  context.fillStyle = "#ffe89a";
  context.beginPath();
  context.moveTo(0, -radius);
  context.quadraticCurveTo(radius * .12, -radius * .12, radius, 0);
  context.quadraticCurveTo(radius * .12, radius * .12, 0, radius);
  context.quadraticCurveTo(-radius * .12, radius * .12, -radius, 0);
  context.quadraticCurveTo(-radius * .12, -radius * .12, 0, -radius);
  context.fill();
  context.restore();
}

const backgroundStars = Array.from({ length: 95 }, () => ({
  x: Math.random(),
  y: Math.random(),
  radius: randomBetween(1, 3.2),
  phase: Math.random() * 6
}));

function renderSky(time = 0) {
  const { width, height } = resizeCanvas(skyCanvas, skyCtx);
  skyCtx.clearRect(0, 0, width, height);
  for (const star of backgroundStars) {
    const shimmer = .48 + Math.sin(time / 900 + star.phase) * .22;
    drawFourPointStar(skyCtx, star.x * width, star.y * height, star.radius, shimmer);
  }
}

function basketDimensions() {
  const width = Math.min(118, Math.max(90, canvas.clientWidth * .19));
  return { width, height: Math.max(54, width * .58) };
}

function setBasketBounds() {
  const size = basketDimensions();
  state.basketWidth = size.width;
  state.basketHeight = size.height;
  state.basketY = Math.max(40, canvas.clientHeight - size.height - 4);
  if (!state.basketX) {
    state.basketX = canvas.clientWidth / 2;
  }
  state.basketX = Math.max(size.width / 2, Math.min(canvas.clientWidth - size.width / 2, state.basketX));
}

function drawFallingStar(star) {
  ctx.save();
  ctx.translate(star.x, star.y);
  ctx.rotate(star.rotation);
  ctx.shadowColor = "rgba(255, 220, 104, .8)";
  ctx.shadowBlur = 12;
  ctx.fillStyle = "#ffdc72";
  ctx.strokeStyle = "#fff2bc";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let point = 0; point < 10; point++) {
    const radius = point % 2 === 0 ? star.radius : star.radius * .46;
    const angle = -Math.PI / 2 + point * Math.PI / 5;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (point === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawBasket() {
  const x = state.basketX;
  const y = state.basketY;
  const w = state.basketWidth;
  const h = state.basketHeight;
  ctx.save();
  ctx.translate(x - w / 2, y);
  ctx.shadowColor = "rgba(4, 9, 29, .38)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;

  ctx.fillStyle = "#70472f";
  ctx.beginPath();
  ctx.ellipse(w / 2, 8, w * .46, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "#aa7048";
  ctx.beginPath();
  ctx.moveTo(w * .06, 8);
  ctx.lineTo(w * .18, h * .77);
  ctx.quadraticCurveTo(w / 2, h + 4, w * .82, h * .77);
  ctx.lineTo(w * .94, 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#d39a61";
  ctx.lineWidth = 3;
  for (let row = 1; row < 5; row++) {
    const rowY = 8 + row * h * .145;
    const inset = row * w * .024;
    ctx.beginPath();
    ctx.moveTo(w * .1 + inset, rowY);
    ctx.quadraticCurveTo(w / 2, rowY + 9, w * .9 - inset, rowY);
    ctx.stroke();
  }
  for (let column = 1; column < 7; column++) {
    const stripeX = w * column / 7;
    ctx.beginPath();
    ctx.moveTo(stripeX, 10);
    ctx.quadraticCurveTo(stripeX - 6, h * .45, w / 2 + (stripeX - w / 2) * .8, h * .83);
    ctx.stroke();
  }
  ctx.strokeStyle = "#6e422d";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(w / 2, 8, w * .46, 9, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#fff7e9";
  ctx.font = `bold ${Math.max(9, Math.min(13, w * .105))}px Georgia`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = state.nickname.toUpperCase();
  ctx.fillText(label, w / 2, h * .53, w * .7);
  ctx.restore();
}

function drawParticles(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.y += p.vy * dt;
    p.x += p.vx * dt;
    p.life -= dt;
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    drawFourPointStar(ctx, p.x, p.y, p.size);
    ctx.globalAlpha = 1;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
}

function burst(x, y) {
  for (let i = 0; i < 8; i++) {
    state.particles.push({
      x,
      y,
      vx: randomBetween(-.12, .12),
      vy: randomBetween(-.18, -.03),
      size: randomBetween(2, 5),
      life: 480,
      maxLife: 480
    });
  }
}

function updateHud() {
  scoreEl.textContent = String(state.score);
  livesEl.textContent = Array.from({ length: 3 }, (_, i) => (i < state.lives ? "♥" : "♡")).join(" ");
  livesEl.setAttribute("aria-label", `${state.lives} of 3 lives remaining`);
}

function resetControlsState() {
  state.keys.left = false;
  state.keys.right = false;
  state.draggingPointerId = null;
}

function setMode(mode) {
  state.mode = mode;
  const active = mode === "playing";
  startScreen.hidden = mode !== "start";
  resultScreen.hidden = mode !== "over";
  hud.hidden = !active;
  controls.hidden = !active;
  canvas.style.display = active ? "block" : "none";
  if (!active) {
    resetControlsState();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

function normalizeNickname(raw) {
  return raw.trim().replace(/\s+/g, " ").slice(0, 16);
}

function beginGame() {
  const cleanName = normalizeNickname(nicknameInput.value);
  if (!cleanName) {
    nicknameInput.setCustomValidity("Please enter a nickname to start.");
    nicknameInput.reportValidity();
    return;
  }

  state.nickname = cleanName;
  nicknameInput.setCustomValidity("");
  nicknameInput.value = state.nickname;
  safeStorageSet(LOCAL_NICKNAME_KEY, state.nickname);

  state.score = 0;
  state.lives = 3;
  state.stars = [];
  state.particles = [];
  state.spawnTimer = 0;
  resetControlsState();

  setMode("playing");
  resizeCanvas(canvas, ctx);
  state.basketX = canvas.clientWidth / 2;
  setBasketBounds();
  updateHud();
  startMusic();
  statusEl.textContent = "Catch 100 stars to win!";
}

function finishGame(won) {
  if (state.mode !== "playing") return;
  stopMusic();
  setMode("over");
  $("#resultTitle").textContent = won ? "YOU WIN!" : "OH NO, YOU LOST!";
  $("#resultName").textContent = state.nickname.toUpperCase();
  $("#finalScore").textContent = `Score: ${state.score}/${WIN_SCORE}`;
  againButton.textContent = won ? "PLAY AGAIN" : "TRY AGAIN";
  saveRoundResult(won ? "win" : "loss");
}

function returnToStart() {
  stopMusic();
  setMode("start");
  nicknameInput.value = "";
  nicknameInput.setCustomValidity("");
  bestScoreEl.textContent = "";
  statusEl.textContent = isSupabaseConfigured()
    ? ""
    : "Local play is ready. Add Supabase project settings to sync records online.";
  nicknameInput.focus();
}

function isPermissionDeniedError(error) {
  return (
    error?.code === "42501" ||
    String(error?.message || "").toLowerCase().includes("permission denied")
  );
}

async function loadPlayerRecord(rawNickname) {
  const nickname = normalizeNickname(rawNickname || "");
  if (!nickname) {
    bestScoreEl.textContent = "";
    return null;
  }

  let record = null;
  if (!isSupabaseConfigured()) {
    record = getLocalRecords().find(
      (item) => String(item.player_name || item.nickname || "").toLowerCase() === nickname.toLowerCase()
    ) || null;
  } else {
    try {
      const { data, error } = await fetchPlayerLastRecord(nickname);
      if (error) throw error;
      record = data;
    } catch (error) {
      console.warn("Supabase player lookup unavailable, using local record:", error?.message || error);
      record = getLocalRecords().find(
        (item) => String(item.player_name || item.nickname || "").toLowerCase() === nickname.toLowerCase()
      ) || null;
    }
  }

  state.lastRecord = record;
  bestScoreEl.textContent = record
    ? `Welcome back, ${nickname}! Best score: ${record.score}/${WIN_SCORE}.`
    : "";
  return record;
}

async function saveRoundResult(result) {
  const record = {
    player_name: state.nickname,
    nickname: state.nickname,
    score: state.score,
    result,
    created_at: new Date().toISOString()
  };

  saveLocalRecord(record);

  if (!isSupabaseConfigured()) {
    statusEl.textContent = "Record saved on this device. Configure Supabase to sync online.";
    return;
  }

  statusEl.textContent = "Saving your result...";
  try {
    const { error } = await saveGameRecord({
      nickname: state.nickname,
      score: state.score
    });
    if (error) throw error;
    statusEl.textContent = "Your result has been saved!";
    bestScoreEl.textContent = `Welcome back, ${state.nickname}! Last result: ${state.score}/${WIN_SCORE} (${result}).`;
  } catch (error) {
    console.warn("Supabase save unavailable, saved locally:", error?.message || error);
    statusEl.textContent = isPermissionDeniedError(error)
      ? "Online save blocked by Supabase permissions (saved on this device)."
      : "Online save failed. Your record is saved on this device.";
  }
}

function formatRecordDate(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function renderLeaderboardRows(records) {
  leaderboardList.replaceChildren();
  if (!records.length) {
    leaderboardEmpty.hidden = false;
    return;
  }

  leaderboardEmpty.hidden = true;
  records.forEach((record, index) => {
    const li = document.createElement("li");
    li.className = "leaderboard-row";

    const rank = document.createElement("span");
    rank.className = "leaderboard-rank";
    rank.textContent = `#${index + 1}`;

    const player = document.createElement("div");
    player.className = "leaderboard-player";

    const name = document.createElement("span");
    name.className = "leaderboard-name";
    name.textContent = String(record.player_name || record.nickname || "KEEPER").toUpperCase();

    player.append(name);

    const formattedDate = formatRecordDate(record.created_at);
    if (formattedDate) {
      const date = document.createElement("span");
      date.className = "leaderboard-date";
      date.textContent = formattedDate;
      player.append(date);
    }

    const score = document.createElement("span");
    score.className = "leaderboard-score";
    score.textContent = `${Number(record.score) || 0}/${WIN_SCORE}`;

    const badge = document.createElement("span");
    const isWin = record.result ? record.result === "win" : Number(record.score) >= WIN_SCORE;
    badge.className = `leaderboard-badge ${isWin ? "leaderboard-badge--win" : "leaderboard-badge--loss"}`;
    badge.textContent = isWin ? "WIN" : "LOSS";

    li.append(rank, player, score, badge);
    leaderboardList.appendChild(li);
  });
}

async function openLeaderboard() {
  leaderboardModal.hidden = false;
  leaderboardSubtitle.textContent = "Global Rankings";
  await refreshLeaderboard();
}

async function refreshLeaderboard() {
  if (!isSupabaseConfigured()) {
    const localTop = [...getLocalRecords()]
      .sort((a, b) => (b.score - a.score) || new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 10);
    leaderboardSubtitle.textContent = "Global Rankings";
    renderLeaderboardRows(localTop);
    return;
  }

  refreshLeaderboardBtn.disabled = true;
  leaderboardSubtitle.textContent = "Global Rankings";
  try {
    const { data, error } = await fetchLeaderboard(10);
    if (error) throw error;
    leaderboardSubtitle.textContent = "Global Rankings";
    renderLeaderboardRows(data);
  } catch (error) {
    console.warn("Supabase leaderboard unavailable, showing local scores:", error?.message || error);
    const localTop = [...getLocalRecords()]
      .sort((a, b) => (b.score - a.score) || new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 10);
    leaderboardSubtitle.textContent = isPermissionDeniedError(error)
      ? "Global Rankings (grant Supabase SELECT access on leaderboard to sync)"
      : "Global Rankings (showing cached scores — Supabase unavailable)";
    renderLeaderboardRows(localTop);
  } finally {
    refreshLeaderboardBtn.disabled = false;
  }
}

function closeLeaderboard() {
  leaderboardModal.hidden = true;
}

function openHowTo() {
  howToModal.hidden = false;
}

function closeHowTo() {
  howToModal.hidden = true;
}

function spawnStar() {
  state.stars.push({
    x: randomBetween(16, Math.max(17, canvas.clientWidth - 16)),
    y: -25,
    radius: randomBetween(12, 18),
    speed: randomBetween(95, 145) + state.score * 0.28,
    rotation: randomBetween(-.3, .3),
    spin: randomBetween(-.001, .001)
  });
}

function frame(time) {
  const dt = Math.min(32, time - (state.lastFrame || time));
  state.lastFrame = time;
  renderSky(time);

  if (state.mode === "playing") {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    resizeCanvas(canvas, ctx);
    setBasketBounds();
    ctx.clearRect(0, 0, width, height);

    const moveSpeed = Math.max(260, width * .72);
    if (state.keys.left) state.basketX -= moveSpeed * dt / 1000;
    if (state.keys.right) state.basketX += moveSpeed * dt / 1000;
    state.basketX = Math.max(
      state.basketWidth / 2,
      Math.min(width - state.basketWidth / 2, state.basketX)
    );

    state.spawnTimer += dt;
    const interval = Math.max(430, 850 - state.score * 2.5);
    if (state.spawnTimer >= interval) {
      state.spawnTimer = 0;
      spawnStar();
    }

    for (let i = state.stars.length - 1; i >= 0; i--) {
      const star = state.stars[i];
      star.y += star.speed * dt / 1000;
      star.rotation += star.spin * dt;
      const caught = star.y + star.radius >= state.basketY
        && star.y - star.radius <= state.basketY + 15
        && Math.abs(star.x - state.basketX) <= state.basketWidth * .46;

      if (caught) {
        burst(star.x, star.y);
        state.stars.splice(i, 1);
        state.score = Math.min(WIN_SCORE, state.score + POINTS_PER_STAR);
        playCatchChime(state.score);
        updateHud();
        if (state.score >= WIN_SCORE) {
          finishGame(true);
          break;
        }
      } else if (star.y - star.radius > height) {
        state.stars.splice(i, 1);
        state.lives = Math.max(0, state.lives - 1);
        updateHud();
        if (state.lives === 0) {
          finishGame(false);
          break;
        }
      } else {
        drawFallingStar(star);
      }
    }

    drawParticles(dt);
    drawBasket();
  }

  requestAnimationFrame(frame);
}

startScreen.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (state.starting) return;

  const nickname = normalizeNickname(nicknameInput.value);
  if (!nickname) {
    nicknameInput.setCustomValidity("Please enter a nickname to start.");
    nicknameInput.reportValidity();
    return;
  }

  nicknameInput.setCustomValidity("");
  state.starting = true;
  startButton.disabled = true;
  beginGame();
  loadPlayerRecord(nickname).finally(() => {
    state.starting = false;
    startButton.disabled = false;
  });
});

nicknameInput.addEventListener("input", () => {
  nicknameInput.setCustomValidity("");
});

nicknameInput.addEventListener("blur", () => {
  if (state.mode === "start" && nicknameInput.value.trim()) {
    loadPlayerRecord(nicknameInput.value);
  }
});

againButton.addEventListener("click", () => {
  nicknameInput.value = state.nickname;
  beginGame();
});

backToStartButton.addEventListener("click", returnToStart);
musicToggleBtn.addEventListener("click", () => {
  toggleMute();
  updateMusicToggleUI();
});
openHowToStart.addEventListener("click", openHowTo);
closeHowToBtn.addEventListener("click", closeHowTo);
backHowToBtn.addEventListener("click", closeHowTo);
howToModal.addEventListener("click", (event) => {
  if (event.target === howToModal) {
    closeHowTo();
  }
});

openLeaderboardStart.addEventListener("click", openLeaderboard);
openLeaderboardResult.addEventListener("click", openLeaderboard);
closeLeaderboardBtn.addEventListener("click", closeLeaderboard);
backLeaderboardBtn.addEventListener("click", closeLeaderboard);
refreshLeaderboardBtn.addEventListener("click", refreshLeaderboard);
leaderboardModal.addEventListener("click", (event) => {
  if (event.target === leaderboardModal) {
    closeLeaderboard();
  }
});

function setMove(direction, pressed) {
  state.keys[direction] = pressed;
}

function bindHoldButton(button, direction) {
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    if (button.setPointerCapture) {
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable on this browser
      }
    }
    setMove(direction, true);
  });

  for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"]) {
    button.addEventListener(eventName, () => setMove(direction, false));
  }

  button.addEventListener("contextmenu", (event) => event.preventDefault());
}

bindHoldButton(leftButton, "left");
bindHoldButton(rightButton, "right");

// Allow smooth direct drag/touch steering directly on the play canvas
function moveBasketToClientX(clientX) {
  const rect = canvas.getBoundingClientRect();
  const localX = clientX - rect.left;
  state.basketX = Math.max(
    state.basketWidth / 2,
    Math.min(rect.width - state.basketWidth / 2, localX)
  );
}

canvas.addEventListener("pointerdown", (event) => {
  if (state.mode !== "playing") return;
  state.draggingPointerId = event.pointerId;
  if (canvas.setPointerCapture) {
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
  }
  moveBasketToClientX(event.clientX);
});

canvas.addEventListener("pointermove", (event) => {
  if (state.mode !== "playing" || state.draggingPointerId !== event.pointerId) return;
  moveBasketToClientX(event.clientX);
});

for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"]) {
  canvas.addEventListener(eventName, (event) => {
    if (state.draggingPointerId === event.pointerId) {
      state.draggingPointerId = null;
    }
  });
}

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!howToModal.hidden) {
      closeHowTo();
      return;
    }
    if (!leaderboardModal.hidden) {
      closeLeaderboard();
      return;
    }
  }
  if (state.mode !== "playing") return;

  if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") {
    event.preventDefault();
    setMove("left", true);
  }
  if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") {
    event.preventDefault();
    setMove("right", true);
  }
});

window.addEventListener("keyup", (event) => {
  if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") {
    setMove("left", false);
  }
  if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") {
    setMove("right", false);
  }
});

window.addEventListener("blur", resetControlsState);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    resetControlsState();
    pauseMusic();
  } else if (state.mode === "playing") {
    resumeMusicIfPlaying();
  }
});

const resizeObserver = new ResizeObserver(() => {
  resizeCanvas(canvas, ctx);
  resizeCanvas(skyCanvas, skyCtx);
  if (state.mode === "playing") {
    setBasketBounds();
  }
});

resizeObserver.observe(playArea);
resizeObserver.observe(shell);
resizeCanvas(canvas, ctx);
resizeCanvas(skyCanvas, skyCtx);
requestAnimationFrame(frame);
