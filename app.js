"use strict";

const SETS = [
  { key: "s1", label: "Set 1" },
  { key: "s2", label: "Set 2" },
  { key: "s3", label: "Set 3" }
];

const LIFTS = [
  { slug: "squats", name: "Squats" },
  { slug: "ohp", name: "Overhead Press" },
  { slug: "bench", name: "Bench" },
  { slug: "deadlift", name: "Dead Lift" },
  { slug: "rows", name: "Rows" }
];

function buildDayPlan(dayKey, title) {
  return {
    title,
    subtitle: "3 sets per lift · Weight & reps",
    exercises: LIFTS.map((lift) => ({
      id: `${dayKey}_${lift.slug}`,
      slug: lift.slug,
      name: lift.name
    }))
  };
}

const PLAN = {
  day1: buildDayPlan("day1", "Day 1"),
  day2: buildDayPlan("day2", "Day 2"),
  day3: buildDayPlan("day3", "Day 3")
};

const STORAGE_KEY = "planets_collide_tracker_v1";
const PREFS_KEY = "planets_collide_prefs_v1";
const HISTORY_KEY = "planets_collide_history_v1";

const memoryStorage = {};
function safeGetItem(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return Object.prototype.hasOwnProperty.call(memoryStorage, key) ? memoryStorage[key] : null;
  }
}

function safeSetItem(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    memoryStorage[key] = value;
  }
}

function isPlainObject(val) {
  return val !== null && typeof val === "object" && !Array.isArray(val);
}

function loadJson(key, fallback) {
  try {
    const raw = safeGetItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return isPlainObject(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function loadState() {
  return loadJson(STORAGE_KEY, {});
}

function saveState() {
  safeSetItem(STORAGE_KEY, JSON.stringify(state));
}

function loadPrefs() {
  const saved = loadJson(PREFS_KEY, {});
  const theme = ["auto", "light", "dark"].includes(saved.theme) ? saved.theme : "dark";
  const sound = typeof saved.sound === "boolean" ? saved.sound : true;
  return { theme, sound };
}

function savePrefs() {
  safeSetItem(PREFS_KEY, JSON.stringify(prefs));
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getInitialDay() {
  return "day1";
}

let state = loadState();
let prefs = loadPrefs();
let history = loadHistory();
let currentDay = getInitialDay();

let timerInterval = null;
let timerEndTime = null;
let timerTotalMs = 90000;
let audioCtx = null;
let toastTimer = null;

function applyTheme(theme) {
  if (theme === "light" || theme === "dark") {
    document.documentElement.dataset.theme = theme;
  } else {
    delete document.documentElement.dataset.theme;
  }
  document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
    const active = btn.dataset.themeChoice === theme;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function getExData(id) {
  const raw = state[id];
  if (!isPlainObject(raw)) {
    return { s1w: "", s1r: "", s2w: "", s2r: "", s3w: "", s3r: "" };
  }
  const clean = (val) => (val !== undefined && val !== null ? String(val) : "");
  return {
    s1w: clean(raw.s1w !== undefined ? raw.s1w : raw.s8),
    s1r: clean(raw.s1r),
    s2w: clean(raw.s2w !== undefined ? raw.s2w : raw.s6),
    s2r: clean(raw.s2r),
    s3w: clean(raw.s3w !== undefined ? raw.s3w : raw.s4),
    s3r: clean(raw.s3r)
  };
}

function updateExData(id, field, value) {
  state[id] = { ...getExData(id), [field]: value };
  saveState();
}

function isSetLogged(data, setKey) {
  return Boolean(
    String(data[`${setKey}w`] ?? "").trim() || String(data[`${setKey}r`] ?? "").trim()
  );
}

function getSetBadgeInfo(data) {
  let count = 0;
  SETS.forEach((s) => {
    if (isSetLogged(data, s.key)) count += 1;
  });
  const total = SETS.length;
  if (count === 0) return { text: `0/${total}`, cls: "" };
  if (count === total) return { text: `${total}/${total} ✓`, cls: "done" };
  return { text: `${count}/${total}`, cls: "in-progress" };
}

function getDayNotes(day) {
  const key = `notes_${day}`;
  return typeof state[key] === "string" ? state[key] : "";
}

function updateDayNotes(day, value) {
  state[`notes_${day}`] = String(value ?? "");
  saveState();
}

function formatLocalDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getWeekStartKey(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offsetToMon = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offsetToMon);
  return formatLocalDate(d);
}

function shiftWeekKey(weekKey, deltaWeeks) {
  const parts = String(weekKey).split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return getWeekStartKey();
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() + deltaWeeks * 7);
  return formatLocalDate(d);
}

function isValidWeekKey(key) {
  return typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key);
}

function sanitizeHistory(raw) {
  const validDays = new Set(Object.keys(PLAN));
  const currentWeekKey = isValidWeekKey(raw && raw.currentWeekKey)
    ? raw.currentWeekKey
    : getWeekStartKey();
  const weeks = {};
  if (raw && isPlainObject(raw.weeks)) {
    Object.entries(raw.weeks).forEach(([wk, days]) => {
      if (!isValidWeekKey(wk) || !Array.isArray(days)) return;
      const clean = [...new Set(days.filter((d) => validDays.has(d)))];
      if (clean.length > 0) weeks[wk] = clean;
    });
  }
  return { currentWeekKey, weeks };
}

function loadHistory() {
  const saved = loadJson(HISTORY_KEY, null);
  return sanitizeHistory(saved);
}

function saveHistory() {
  safeSetItem(HISTORY_KEY, JSON.stringify(history));
}

function isDayMarkedComplete(day) {
  return Boolean(state[`done_${day}`]);
}

function updateCompleteButton() {
  const btn = document.getElementById("completeWorkoutBtn");
  const label = document.getElementById("completeWorkoutText");
  if (!btn || !label) return;
  const done = isDayMarkedComplete(currentDay);
  btn.classList.toggle("completed", done);
  btn.setAttribute("aria-pressed", String(done));
  label.textContent = done ? "Workout Completed" : "Workout Complete";
}

function toggleDayComplete(day) {
  const next = !isDayMarkedComplete(day);
  if (next) {
    state[`done_${day}`] = true;
  } else {
    delete state[`done_${day}`];
  }
  saveState();
  updateCompleteButton();
  updateDayDots();
  syncCurrentWeekHistory();
  showToast(next ? `${PLAN[day].title} complete!` : `${PLAN[day].title} unmarked`);
}

function dayIsCompleted(day) {
  return isDayMarkedComplete(day);
}

function getCompletedDaysFromState() {
  return Object.keys(PLAN).filter((day) => dayIsCompleted(day));
}

function checkWeekRollover(now = new Date()) {
  const todayWeekKey = getWeekStartKey(now);
  if (history.currentWeekKey === todayWeekKey) {
    return false;
  }
  const prevKey = history.currentWeekKey;
  if (isValidWeekKey(prevKey)) {
    const prevCompleted = getCompletedDaysFromState();
    if (prevCompleted.length > 0) {
      history.weeks[prevKey] = prevCompleted;
    }
  }
  state = {};
  saveState();
  history.currentWeekKey = todayWeekKey;
  saveHistory();
  return true;
}

function computeStats(now = new Date()) {
  let totalWorkouts = 0;
  Object.values(history.weeks).forEach((days) => {
    if (Array.isArray(days)) totalWorkouts += days.length;
  });

  const hasWorkout = (wk) => Array.isArray(history.weeks[wk]) && history.weeks[wk].length > 0;
  const todayWeek = getWeekStartKey(now);
  let cursor = null;
  if (hasWorkout(todayWeek)) {
    cursor = todayWeek;
  } else if (hasWorkout(shiftWeekKey(todayWeek, -1))) {
    cursor = shiftWeekKey(todayWeek, -1);
  } else {
    return { consecutiveWeeks: 0, totalWorkouts };
  }

  let consecutiveWeeks = 0;
  while (hasWorkout(cursor)) {
    consecutiveWeeks += 1;
    cursor = shiftWeekKey(cursor, -1);
  }
  return { consecutiveWeeks, totalWorkouts };
}

function updateStatsUI(now = new Date()) {
  const { consecutiveWeeks, totalWorkouts } = computeStats(now);
  const streakEl = document.getElementById("streakCount");
  const workoutsEl = document.getElementById("workoutsCount");
  if (streakEl) {
    streakEl.textContent = String(consecutiveWeeks);
    streakEl.classList.toggle("active", consecutiveWeeks > 0);
  }
  if (workoutsEl) {
    workoutsEl.textContent = String(totalWorkouts);
    workoutsEl.classList.toggle("active", totalWorkouts > 0);
  }
}

function syncCurrentWeekHistory(now = new Date()) {
  const completedDays = getCompletedDaysFromState();
  if (completedDays.length > 0) {
    history.weeks[history.currentWeekKey] = completedDays;
  } else {
    delete history.weeks[history.currentWeekKey];
  }
  saveHistory();
  updateStatsUI(now);
}

function dayHasData(day) {
  return dayIsCompleted(day);
}

function updateDayDots() {
  document.querySelectorAll(".tab[data-day]").forEach((tab) => {
    const day = tab.dataset.day;
    tab.classList.toggle("active", day === currentDay);
    tab.classList.toggle("has-data", dayHasData(day));
  });
}

function renderWeightOptions(selectedValue) {
  const selStr = selectedValue !== undefined && selectedValue !== null ? String(selectedValue).trim() : "";
  const hasSel = selStr !== "";
  let inRange = false;
  let opts = `<option value=""${hasSel ? "" : " selected"}>Select</option>`;
  for (let w = 115; w <= 305; w += 5) {
    const s = String(w);
    const isSel = hasSel && selStr === s;
    if (isSel) inRange = true;
    opts += `<option value="${s}"${isSel ? " selected" : ""}>${s} lbs</option>`;
  }
  if (hasSel && !inRange) {
    const esc = escapeHtml(selStr);
    opts += `<option value="${esc}" selected>${esc} lbs</option>`;
  }
  return opts;
}

function renderRepOptions(selectedValue) {
  const selStr = selectedValue !== undefined && selectedValue !== null ? String(selectedValue).trim() : "";
  const hasSel = selStr !== "";
  let inRange = false;
  let opts = `<option value=""${hasSel ? "" : " selected"}>Reps</option>`;
  for (let r = 1; r <= 20; r += 1) {
    const s = String(r);
    const isSel = hasSel && selStr === s;
    if (isSel) inRange = true;
    opts += `<option value="${s}"${isSel ? " selected" : ""}>${s} ${r === 1 ? "rep" : "reps"}</option>`;
  }
  if (hasSel && !inRange) {
    const esc = escapeHtml(selStr);
    opts += `<option value="${esc}" selected>${esc} reps</option>`;
  }
  return opts;
}

function renderDay() {
  const plan = PLAN[currentDay];
  const container = document.getElementById("workoutContainer");
  const notes = getDayNotes(currentDay);

  let html = `
    <section class="card card-lifts" aria-label="Strength Lifts">
      <div class="card-header">
        <div class="card-header-stack">
          <h2 class="card-title">${escapeHtml(plan.title)}</h2>
          <p class="card-meta">${escapeHtml(plan.subtitle)}</p>
        </div>
        <span class="pill">5 lifts</span>
      </div>
      <div class="exercise-list">
  `;

  plan.exercises.forEach((ex) => {
    const data = getExData(ex.id);
    const badge = getSetBadgeInfo(data);
    html += `
        <div class="exercise-item" data-ex-row="${escapeHtml(ex.id)}" data-lift="${escapeHtml(ex.slug)}">
          <div class="exercise-top">
            <span class="lift-title-group">
              <span class="lift-pill" aria-hidden="true"></span>
              <span class="exercise-name">${escapeHtml(ex.name)}</span>
            </span>
            <span class="set-badge ${badge.cls}" data-ex-badge="${escapeHtml(ex.id)}">${escapeHtml(badge.text)}</span>
          </div>
          <div class="set-rows">
            <div class="set-col-headers" aria-hidden="true">
              <span></span>
              <span class="set-col-label">Weight</span>
              <span class="set-col-label">Reps</span>
            </div>
            ${SETS.map((s) => {
              const wVal = data[`${s.key}w`];
              const rVal = data[`${s.key}r`];
              const wId = `${ex.id}_${s.key}w`;
              const rId = `${ex.id}_${s.key}r`;
              return `
                <div class="set-row">
                  <span class="set-row-label">${escapeHtml(s.label)}</span>
                  <select id="${escapeHtml(wId)}" aria-label="${escapeHtml(ex.name)} ${escapeHtml(s.label)} weight" class="${wVal === "" ? "is-placeholder" : ""}" data-ex="${escapeHtml(ex.id)}" data-field="${escapeHtml(s.key)}w">${renderWeightOptions(wVal)}</select>
                  <select id="${escapeHtml(rId)}" aria-label="${escapeHtml(ex.name)} ${escapeHtml(s.label)} reps" class="${rVal === "" ? "is-placeholder" : ""}" data-ex="${escapeHtml(ex.id)}" data-field="${escapeHtml(s.key)}r">${renderRepOptions(rVal)}</select>
                </div>
              `;
            }).join("")}
          </div>
        </div>
    `;
  });

  html += `
      </div>
    </section>

    <section class="card" aria-label="Session Notes">
      <div class="card-header">
        <div class="card-header-stack">
          <h2 class="card-title">Notes</h2>
        </div>
      </div>
      <div class="card-body">
        <div class="field">
          <label class="field-label" for="notes_${escapeHtml(currentDay)}">How did today feel?</label>
          <input id="notes_${escapeHtml(currentDay)}" type="text" placeholder="Energy, form cues, PRs..." value="${escapeHtml(
            notes
          )}" data-notes="${escapeHtml(currentDay)}" />
        </div>
      </div>
    </section>
  `;

  container.innerHTML = html;
  bindDayEvents(container);
  updateDayDots();
  updateCompleteButton();
  const copyLogBtn = document.getElementById("copyLogBtn");
  if (copyLogBtn) {
    copyLogBtn.hidden = currentDay !== "day3";
  }
}

function bindDayEvents(container) {
  container.querySelectorAll("select[data-ex]").forEach((el) => {
    el.addEventListener("change", (e) => {
      const id = e.target.dataset.ex;
      const field = e.target.dataset.field;
      const val = e.target.value;
      updateExData(id, field, val);
      e.target.classList.toggle("is-placeholder", val === "");
      const badgeEl = container.querySelector(`[data-ex-badge="${id}"]`);
      if (badgeEl) {
        const badge = getSetBadgeInfo(getExData(id));
        badgeEl.textContent = badge.text;
        badgeEl.className = `set-badge ${badge.cls}`.trim();
      }
      updateDayDots();
      syncCurrentWeekHistory();
    });
  });

  container.querySelectorAll("input[data-notes]").forEach((el) => {
    el.addEventListener("input", (e) => {
      updateDayNotes(e.target.dataset.notes, e.target.value);
    });
  });
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

function formatTime(sec) {
  const clamped = Math.max(0, sec);
  const m = String(Math.floor(clamped / 60)).padStart(2, "0");
  const s = String(clamped % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function ensureAudioContext() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  } catch {
    // Ignore audio initialization failures
  }
}

function playChime() {
  if (!prefs.sound || !audioCtx) return;
  try {
    const now = audioCtx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.16);
      gain.gain.setValueAtTime(0.001, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.34);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.36);
    });
  } catch {
    // Ignore playback errors
  }
}

function updateTimerUI() {
  const display = document.getElementById("timerDisplay");
  const label = document.getElementById("timerLabel");
  const progress = document.getElementById("timerProgress");
  const stopBtn = document.getElementById("btnStop");

  if (!timerEndTime) {
    display.textContent = "01:30";
    display.classList.remove("running", "done");
    label.textContent = "Rest";
    progress.style.width = "0%";
    progress.classList.remove("done");
    stopBtn.disabled = true;
    return;
  }

  const remainingMs = timerEndTime - Date.now();
  if (remainingMs <= 0) {
    clearInterval(timerInterval);
    timerInterval = null;
    timerEndTime = null;
    display.classList.remove("running");
    display.classList.add("done");
    display.textContent = "GO!";
    label.textContent = "Rest done";
    progress.style.width = "100%";
    progress.classList.add("done");
    stopBtn.disabled = false;
    playChime();
    if (navigator.vibrate) navigator.vibrate([180, 90, 180]);
    return;
  }

  const secLeft = Math.ceil(remainingMs / 1000);
  const pct = Math.min(100, Math.max(0, ((timerTotalMs - remainingMs) / timerTotalMs) * 100));
  display.classList.remove("done");
  display.classList.add("running");
  display.textContent = formatTime(secLeft);
  label.textContent = "Resting…";
  progress.classList.remove("done");
  progress.style.width = `${pct.toFixed(1)}%`;
  stopBtn.disabled = false;
}

function startTimer(durationSec) {
  ensureAudioContext();
  clearInterval(timerInterval);
  timerTotalMs = durationSec * 1000;
  timerEndTime = Date.now() + timerTotalMs;
  updateTimerUI();
  timerInterval = setInterval(updateTimerUI, 200);
}

function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
  timerEndTime = null;
  updateTimerUI();
}

function buildWeekLog() {
  const lines = ["Week Log (Planets Collide):"];
  const stats = computeStats();
  if (stats.totalWorkouts > 0) {
    lines.push(
      `Progress: ${stats.consecutiveWeeks} consecutive wk${
        stats.consecutiveWeeks === 1 ? "" : "s"
      } · ${stats.totalWorkouts} workout${stats.totalWorkouts === 1 ? "" : "s"} complete`
    );
  }
  Object.entries(PLAN).forEach(([day, info]) => {
    const parts = [];
    info.exercises.forEach((ex) => {
      const d = getExData(ex.id);
      const loggedSets = SETS
        .map((s) => ({
          reps: String(d[`${s.key}r`] ?? "").trim(),
          weight: String(d[`${s.key}w`] ?? "").trim()
        }))
        .filter((x) => x.reps !== "" || x.weight !== "");
      if (loggedSets.length > 0) {
        parts.push(
          `${ex.name} (${loggedSets
            .map((x) => `${x.reps || "?"}×${x.weight ? `${x.weight}lb` : "?"}`)
            .join(", ")})`
        );
      }
    });
    const note = getDayNotes(day).trim();
    if (note) parts.push(`[${note}]`);
    if (isDayMarkedComplete(day)) {
      parts.push(parts.length > 0 ? "✓" : "Completed ✓");
    }
    if (parts.length > 0) lines.push(`${info.title.toUpperCase()}: ${parts.join(" | ")}`);
  });
  return lines.length > 1 ? lines.join("\n") : "No sessions logged yet this week.";
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

function openSettings() {
  const modal = document.getElementById("settingsModal");
  modal.hidden = false;
  document.body.classList.add("modal-open");
}

function closeSettings() {
  const modal = document.getElementById("settingsModal");
  modal.hidden = true;
  document.body.classList.remove("modal-open");
}

function exportBackup() {
  const dateStr = new Date().toISOString().slice(0, 10);
  const payload = {
    app: "planets-collide",
    version: 2,
    exportedAt: new Date().toISOString(),
    data: state,
    history
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `planets-collide-backup-${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Backup downloaded");
}

function importBackupFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || ""));
      const candidate =
        isPlainObject(parsed) && isPlainObject(parsed.data) ? parsed.data : parsed;
      if (!isPlainObject(candidate)) {
        throw new Error("Invalid backup shape");
      }
      state = candidate;
      saveState();
      if (isPlainObject(parsed) && isPlainObject(parsed.history)) {
        history = sanitizeHistory(parsed.history);
      } else {
        history = { currentWeekKey: getWeekStartKey(), weeks: { ...history.weeks } };
      }
      saveHistory();
      checkWeekRollover();
      syncCurrentWeekHistory();
      renderDay();
      closeSettings();
      showToast("Backup restored");
    } catch {
      showToast("Invalid backup file");
    }
  };
  reader.readAsText(file);
}

// Wire global listeners
document.querySelectorAll(".tab[data-day]").forEach((tab) => {
  tab.addEventListener("click", () => {
    currentDay = tab.dataset.day;
    renderDay();
  });
});

document.getElementById("btn60").addEventListener("click", () => startTimer(60));
document.getElementById("btn90").addEventListener("click", () => startTimer(90));
document.getElementById("btnStop").addEventListener("click", stopTimer);

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    if (checkWeekRollover()) {
      currentDay = getInitialDay();
      syncCurrentWeekHistory();
      renderDay();
    }
    if (timerEndTime) {
      updateTimerUI();
    }
  }
});

document.getElementById("completeWorkoutBtn").addEventListener("click", () => {
  toggleDayComplete(currentDay);
});

document.getElementById("copyLogBtn").addEventListener("click", async () => {
  const text = buildWeekLog();
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      showToast("Week log copied");
      return;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  if (fallbackCopy(text)) {
    showToast("Week log copied");
  } else {
    showToast("Couldn't copy automatically");
  }
});

document.getElementById("settingsBtn").addEventListener("click", openSettings);
document.getElementById("closeSettingsBtn").addEventListener("click", closeSettings);
document.getElementById("settingsModal").addEventListener("click", (e) => {
  if (e.target.id === "settingsModal") closeSettings();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !document.getElementById("settingsModal").hidden) {
    closeSettings();
  }
});

document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
  btn.addEventListener("click", () => {
    prefs.theme = btn.dataset.themeChoice;
    savePrefs();
    applyTheme(prefs.theme);
  });
});

const soundToggle = document.getElementById("soundToggle");
soundToggle.checked = prefs.sound;
soundToggle.addEventListener("change", (e) => {
  prefs.sound = e.target.checked;
  savePrefs();
  if (prefs.sound) {
    ensureAudioContext();
    playChime();
  }
});

document.getElementById("exportBtn").addEventListener("click", exportBackup);
document.getElementById("importBtn").addEventListener("click", () => {
  const input = document.getElementById("importFile");
  input.value = "";
  input.click();
});
document.getElementById("importFile").addEventListener("change", (e) => {
  importBackupFile(e.target.files && e.target.files[0]);
});

document.getElementById("resetWeekBtn").addEventListener("click", () => {
  if (window.confirm("Clear this week's logged workouts? Past weeks in your history will be kept.")) {
    state = {};
    saveState();
    syncCurrentWeekHistory();
    renderDay();
    closeSettings();
    showToast("Week reset");
  }
});

checkWeekRollover();
syncCurrentWeekHistory();
applyTheme(prefs.theme);
renderDay();

if (
  "serviceWorker" in navigator &&
  (location.protocol === "https:" || location.hostname === "localhost")
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
