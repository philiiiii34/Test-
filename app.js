const STORAGE_KEY = "recovery_dashboard_v2_entries";
const baseline = {
  hrv: 48,
  rhr: 57
};

function pad(n){ return String(n).padStart(2, "0"); }

function todayLocalISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
}

function parseDurationToMinutes(value) {
  if (!value) return NaN;
  const clean = String(value).trim().replace(",", ".");
  if (clean.includes(":")) {
    const [h, m] = clean.split(":").map(Number);
    if (Number.isFinite(h) && Number.isFinite(m)) return h * 60 + m;
  }
  const n = Number(clean);
  if (Number.isFinite(n)) return Math.round(n * 60);
  return NaN;
}

function minutesToHHMM(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}:${pad(m)}`;
}

function loadEntries() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveEntries(entries) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

function classifyReadiness(score) {
  if (score >= 75) return { key: "green", label: "Trainieren", badge: "🟢 Bereit" };
  if (score >= 50) return { key: "yellow", label: "Locker / Zone 2", badge: "🟡 Eingeschränkt" };
  return { key: "red", label: "Pause / Regeneration", badge: "🔴 Nicht bereit" };
}

function calculateScores(data) {
  const sleepMinutes = parseDurationToMinutes(data.sleepDuration);
  const awake = Number(data.awakeMinutes);
  const deep = Number(data.deepMinutes);
  const hrv = Number(data.hrv);
  const rhr = Number(data.rhr);
  const heartEvent = !!data.heartEvent;
  const babyNight = awake > 15;

  let sleepScore = 0;
  if (sleepMinutes >= 450) sleepScore += 40;
  else if (sleepMinutes >= 390) sleepScore += 32;
  else if (sleepMinutes >= 360) sleepScore += 24;
  else sleepScore += 14;

  if (awake <= 15) sleepScore += 30;
  else if (awake <= 45) sleepScore += 18;
  else if (awake <= 90) sleepScore += 8;
  else sleepScore += 0;

  if (deep >= 60) sleepScore += 30;
  else if (deep >= 40) sleepScore += 22;
  else if (deep >= 25) sleepScore += 14;
  else sleepScore += 8;

  let recoveryScore = 50;

  const hrvDelta = hrv - baseline.hrv;
  if (hrvDelta >= 4) recoveryScore += 25;
  else if (hrvDelta >= 0) recoveryScore += 18;
  else if (hrvDelta >= -4) recoveryScore += 5;
  else if (hrvDelta >= -8) recoveryScore -= 12;
  else recoveryScore -= 25;

  const rhrDelta = rhr - baseline.rhr;
  if (rhrDelta <= -3) recoveryScore += 18;
  else if (rhrDelta <= 1) recoveryScore += 10;
  else if (rhrDelta <= 4) recoveryScore -= 6;
  else if (rhrDelta <= 7) recoveryScore -= 16;
  else recoveryScore -= 26;

  if (heartEvent) recoveryScore -= 25;

  sleepScore = Math.max(0, Math.min(100, Math.round(sleepScore)));
  recoveryScore = Math.max(0, Math.min(100, Math.round(recoveryScore)));

  let readiness = Math.round((sleepScore * 0.55) + (recoveryScore * 0.45));

  if (babyNight && readiness >= 75) readiness -= 8;
  if (awake > 90) readiness -= 10;
  if (heartEvent) readiness = Math.min(readiness, 35);

  readiness = Math.max(0, Math.min(100, readiness));

  const bucket = classifyReadiness(readiness);

  const insights = [];
  insights.push(babyNight ? "Baby-Nacht erkannt: Wachzeit > 15 Minuten." : "Keine Baby-Nacht nach deiner Definition.");
  if (sleepMinutes < 390) insights.push("Schlafdauer war knapp. Für hartes Training ist das ein limitierender Faktor.");
  if (awake > 90) insights.push("Sehr hohe Wachzeit. Das drückt die Trainingsbereitschaft unabhängig von der HRV.");
  if (deep >= 60) insights.push("Tiefschlaf stark. Das spricht für gute regenerative Schlafqualität.");
  if (hrv < 40) insights.push("HRV deutlich unter deiner Baseline. Das spricht für vegetativen Stress.");
  if (hrv >= 48) insights.push("HRV im Bereich deiner Baseline oder darüber.");
  if (rhr >= 63) insights.push("Ruhepuls erhöht gegenüber deiner Baseline.");
  if (rhr <= 56) insights.push("Ruhepuls günstig im Vergleich zu deiner Baseline.");
  if (heartEvent) insights.push("Herz-Ereignis markiert: heute keine intensive Belastung.");
  if (!insights.length) insights.push("Unauffälliger Gesamteindruck.");

  let recommendation = "";
  if (heartEvent) {
    recommendation = "Heute kein intensives Training. Lockeres Gehen oder vollständige Pause ist angemessen.";
  } else if (bucket.key === "green") {
    recommendation = "Krafttraining oder strukturierte Zone 2 Einheit ist vertretbar. Progression nur, wenn du dich subjektiv ebenfalls stabil fühlst.";
  } else if (bucket.key === "yellow") {
    recommendation = "Heute eher Zone 2 locker, Mobility oder reduziertes Krafttraining ohne Push.";
  } else {
    recommendation = "Heute Regeneration priorisieren: Spazieren, Mobility, Schlafdruck nicht weiter erhöhen.";
  }

  return {
    ...data,
    sleepMinutes,
    sleepHoursText: minutesToHHMM(sleepMinutes),
    babyNight,
    sleepScore,
    recoveryScore,
    readiness,
    bucket,
    insights,
    recommendation
  };
}

function renderPreview(result) {
  document.getElementById("readinessScore").textContent = result.readiness;
  document.getElementById("sleepScoreOut").textContent = result.sleepScore;
  document.getElementById("recoveryScoreOut").textContent = result.recoveryScore;

  const label = document.getElementById("readinessLabel");
  label.textContent = result.bucket.badge;
  label.className = `readiness-label ${result.bucket.key}`;

  document.getElementById("recommendation").textContent = result.recommendation;
  document.getElementById("babyNightOut").textContent = result.babyNight ? "Ja" : "Nein";
  document.getElementById("sleepHoursOut").textContent = result.sleepHoursText;
  document.getElementById("awakeOut").textContent = `${result.awakeMinutes} min`;
  document.getElementById("deepOut").textContent = `${result.deepMinutes} min`;
  document.getElementById("hrvOut").textContent = `${result.hrv} ms`;
  document.getElementById("rhrOut").textContent = `${result.rhr} bpm`;

  const ul = document.getElementById("insights");
  ul.innerHTML = "";
  result.insights.forEach(item => {
    const li = document.createElement("li");
    li.textContent = item;
    ul.appendChild(li);
  });
}

function getFormData() {
  return {
    date: document.getElementById("date").value,
    sleepDuration: document.getElementById("sleepDuration").value,
    awakeMinutes: Number(document.getElementById("awakeMinutes").value),
    deepMinutes: Number(document.getElementById("deepMinutes").value),
    hrv: Number(document.getElementById("hrv").value),
    rhr: Number(document.getElementById("rhr").value),
    heartEvent: document.getElementById("heartEvent").checked
  };
}

function validate(data) {
  if (!data.date) return "Bitte Datum eintragen.";
  if (!Number.isFinite(parseDurationToMinutes(data.sleepDuration))) return "Bitte Schlafdauer als h:mm oder Dezimalzahl eingeben.";
  if (![data.awakeMinutes, data.deepMinutes, data.hrv, data.rhr].every(Number.isFinite)) return "Bitte alle numerischen Felder ausfüllen.";
  return "";
}

function renderHistory() {
  const entries = loadEntries().sort((a,b) => a.date.localeCompare(b.date));
  const tbody = document.getElementById("historyTable");
  tbody.innerHTML = "";

  entries.slice().reverse().forEach(entry => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${entry.date}</td>
      <td><span class="badge ${entry.bucket.key}">${entry.readiness}</span></td>
      <td>${entry.sleepScore}</td>
      <td>${entry.recoveryScore}</td>
      <td>${entry.babyNight ? "Ja" : "Nein"}</td>
      <td><button class="small-action" data-edit="${entry.date}">Laden</button></td>
    `;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll("[data-edit]").forEach(btn => {
    btn.addEventListener("click", () => {
      const entries = loadEntries();
      const entry = entries.find(e => e.date === btn.dataset.edit);
      if (!entry) return;
      document.getElementById("date").value = entry.date;
      document.getElementById("sleepDuration").value = entry.sleepHoursText;
      document.getElementById("awakeMinutes").value = entry.awakeMinutes;
      document.getElementById("deepMinutes").value = entry.deepMinutes;
      document.getElementById("hrv").value = entry.hrv;
      document.getElementById("rhr").value = entry.rhr;
      document.getElementById("heartEvent").checked = !!entry.heartEvent;
      renderPreview(entry);
      window.scrollTo({top: 0, behavior: "smooth"});
    });
  });

  renderChart(entries);
}

function renderChart(entries) {
  const canvas = document.getElementById("trendChart");
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 900;
  const height = 240;

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,width,height);

  ctx.fillStyle = "rgba(255,255,255,0.02)";
  ctx.fillRect(0,0,width,height);

  const sorted = entries.sort((a,b) => a.date.localeCompare(b.date));
  if (!sorted.length) {
    ctx.fillStyle = "#95a2b8";
    ctx.font = "14px sans-serif";
    ctx.fillText("Noch keine Daten gespeichert.", 16, 28);
    return;
  }

  const padding = { top: 20, right: 16, bottom: 36, left: 36 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;
  const maxY = 100;
  const minY = 0;

  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padding.top + (plotH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(width - padding.right, y);
    ctx.stroke();
  }

  ctx.fillStyle = "#95a2b8";
  ctx.font = "12px sans-serif";
  [100,75,50,25,0].forEach((val, idx) => {
    const y = padding.top + (plotH / 4) * idx + 4;
    ctx.fillText(String(val), 8, y);
  });

  const points = sorted.map((entry, index) => {
    const x = padding.left + (sorted.length === 1 ? plotW/2 : (plotW / (sorted.length - 1)) * index);
    return {
      x,
      readinessY: padding.top + plotH - ((entry.readiness - minY) / (maxY - minY)) * plotH,
      hrvY: padding.top + plotH - ((Math.min(entry.hrv, 100) - minY) / (maxY - minY)) * plotH,
      rhrY: padding.top + plotH - ((Math.min(entry.rhr, 100) - minY) / (maxY - minY)) * plotH,
      label: entry.date.slice(5)
    };
  });

  function drawLine(key, color) {
    ctx.beginPath();
    points.forEach((p, idx) => {
      const y = p[key];
      if (idx === 0) ctx.moveTo(p.x, y);
      else ctx.lineTo(p.x, y);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    points.forEach(p => {
      ctx.beginPath();
      ctx.arc(p.x, p[key], 3.5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    });
  }

  drawLine("readinessY", "#7aa2ff");
  drawLine("hrvY", "#64d2ff");
  drawLine("rhrY", "#ff9f0a");

  ctx.fillStyle = "#95a2b8";
  ctx.font = "11px sans-serif";
  points.forEach(p => {
    ctx.fillText(p.label, p.x - 14, height - 12);
  });
}

function upsertEntry(entry) {
  const entries = loadEntries();
  const idx = entries.findIndex(e => e.date === entry.date);
  if (idx >= 0) entries[idx] = entry;
  else entries.push(entry);
  saveEntries(entries);
}

document.getElementById("useTodayBtn").addEventListener("click", () => {
  document.getElementById("date").value = todayLocalISO();
});

document.getElementById("previewBtn").addEventListener("click", () => {
  const data = getFormData();
  const error = validate(data);
  if (error) return alert(error);
  const result = calculateScores(data);
  renderPreview(result);
});

document.getElementById("entryForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const data = getFormData();
  const error = validate(data);
  if (error) return alert(error);
  const result = calculateScores(data);
  upsertEntry(result);
  renderPreview(result);
  renderHistory();
});

document.getElementById("exportBtn").addEventListener("click", () => {
  const entries = loadEntries();
  const blob = new Blob([JSON.stringify(entries, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "recovery-dashboard-export.json";
  a.click();
  URL.revokeObjectURL(a.href);
});

document.getElementById("importFile").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!Array.isArray(data)) throw new Error("Ungültige Datei");
    saveEntries(data);
    renderHistory();
    alert("Import erfolgreich.");
  } catch {
    alert("Import fehlgeschlagen.");
  }
  e.target.value = "";
});

document.getElementById("clearBtn").addEventListener("click", () => {
  if (!confirm("Wirklich alle gespeicherten Einträge löschen?")) return;
  localStorage.removeItem(STORAGE_KEY);
  renderHistory();
  document.getElementById("entryForm").reset();
  document.getElementById("date").value = todayLocalISO();
  document.getElementById("todayBadge").textContent = new Date().toLocaleDateString("de-DE");
});

document.getElementById("todayBadge").textContent = new Date().toLocaleDateString("de-DE");
document.getElementById("date").value = todayLocalISO();

const seedEntries = [
  {date:"2026-04-01", sleepDuration:"7:11", awakeMinutes:86, deepMinutes:30, hrv:38.7, rhr:59, heartEvent:false},
  {date:"2026-04-02", sleepDuration:"7:22", awakeMinutes:6, deepMinutes:80, hrv:35.1, rhr:66, heartEvent:true},
  {date:"2026-04-03", sleepDuration:"6:33", awakeMinutes:6, deepMinutes:34, hrv:49.6, rhr:62, heartEvent:false},
  {date:"2026-04-04", sleepDuration:"6:52", awakeMinutes:6, deepMinutes:75, hrv:51.6, rhr:62, heartEvent:false},
  {date:"2026-04-05", sleepDuration:"6:58", awakeMinutes:14, deepMinutes:64, hrv:50.8, rhr:65, heartEvent:false},
  {date:"2026-04-06", sleepDuration:"7:53", awakeMinutes:13, deepMinutes:64, hrv:49.8, rhr:64, heartEvent:false},
  {date:"2026-04-07", sleepDuration:"6:49", awakeMinutes:101, deepMinutes:37, hrv:43.9, rhr:53, heartEvent:false},
  {date:"2026-04-08", sleepDuration:"6:08", awakeMinutes:163, deepMinutes:34, hrv:47.1, rhr:54, heartEvent:false},
  {date:"2026-04-09", sleepDuration:"6:20", awakeMinutes:150, deepMinutes:36, hrv:52.3, rhr:58, heartEvent:false},
  {date:"2026-04-10", sleepDuration:"7:10", awakeMinutes:87, deepMinutes:33, hrv:50.7, rhr:58, heartEvent:false},
  {date:"2026-04-11", sleepDuration:"6:24", awakeMinutes:5, deepMinutes:63, hrv:46.2, rhr:64, heartEvent:false},
  {date:"2026-04-12", sleepDuration:"6:17", awakeMinutes:10, deepMinutes:74, hrv:44.7, rhr:59, heartEvent:false},
  {date:"2026-04-13", sleepDuration:"5:46", awakeMinutes:146, deepMinutes:30, hrv:44.1, rhr:55, heartEvent:false}
];

if (!loadEntries().length) {
  saveEntries(seedEntries.map(calculateScores));
}
renderHistory();
