const STORAGE_KEY = "recovery_pro_daily_v4";
const WEEKLY_KEY = "recovery_pro_weekly_v4";
let currentRange = "7";
let currentMonth = new Date(2026, 3, 1);
const selectedMetrics = new Set(["training", "mental", "physical"]);
const metricMeta = {
  training: { label: "Training", color: "#7AA2FF" },
  mental: { label: "Mental", color: "#64D2FF" },
  physical: { label: "Körperlich", color: "#34C759" },
  sleep: { label: "Sleep", color: "#B6A6FF" },
  hrv: { label: "HRV", color: "#8AE7E7" },
  rhr: { label: "Puls", color: "#FF9F0A" }
};

function pad(n){ return String(n).padStart(2, "0"); }
function todayISO(){
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
}
function minutesToText(mins){
  return `${Math.floor(mins / 60)}:${pad(mins % 60)}`;
}
function loadDaily(){
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); } catch { return []; }
}
function saveDaily(data){ localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
function loadWeekly(){
  try { return JSON.parse(localStorage.getItem(WEEKLY_KEY) || "[]"); } catch { return []; }
}
function saveWeekly(data){ localStorage.setItem(WEEKLY_KEY, JSON.stringify(data)); }

function getAdaptiveBaseline(entries){
  const recent = [...entries].sort((a,b) => a.date.localeCompare(b.date)).slice(-14);
  if (!recent.length) return { hrv: 48, rhr: 57 };
  const hrvVals = recent.map(e => e.hrv).filter(v => Number.isFinite(v));
  const rhrVals = recent.map(e => e.rhr).filter(v => Number.isFinite(v));
  const avg = arr => arr.length ? arr.reduce((a,b)=>a+b,0) / arr.length : 0;
  return {
    hrv: hrvVals.length ? avg(hrvVals) : 48,
    rhr: rhrVals.length ? avg(rhrVals) : 57
  };
}

function classifyTraffic(score){
  if (score >= 65) return { key: "green", label: "🟢 Trainierbar" };
  if (score >= 40) return { key: "yellow", label: "🟡 Reduziert" };
  return { key: "red", label: "🔴 Regeneration" };
}

function calculateEntry(raw, baseline){
  const sleepMinutes = (Number(raw.sleepHours) || 0) * 60 + (Number(raw.sleepMinutes) || 0);
  const awake = Number(raw.awakeMinutes);
  const rem = Number(raw.remMinutes);
  const deep = Number(raw.deepMinutes);
  const hrv = Number(raw.hrv);
  const rhr = Number(raw.rhr);
  const babyNight = awake > 15;
  const heartEvent = !!raw.heartEvent;

  let sleepScore = 0;
  if (sleepMinutes >= 480) sleepScore += 30;
  else if (sleepMinutes >= 420) sleepScore += 26;
  else if (sleepMinutes >= 360) sleepScore += 20;
  else sleepScore += 12;

  if (awake <= 15) sleepScore += 25;
  else if (awake <= 45) sleepScore += 16;
  else if (awake <= 90) sleepScore += 8;
  else sleepScore += 2;

  if (deep >= 60) sleepScore += 22;
  else if (deep >= 40) sleepScore += 16;
  else if (deep >= 25) sleepScore += 10;
  else sleepScore += 5;

  if (rem >= 100) sleepScore += 23;
  else if (rem >= 80) sleepScore += 18;
  else if (rem >= 60) sleepScore += 12;
  else sleepScore += 6;

  sleepScore = Math.max(0, Math.min(100, Math.round(sleepScore)));

  let physical = 50;
  const hrvDelta = hrv - baseline.hrv;
  const rhrDelta = rhr - baseline.rhr;

  if (hrvDelta >= 5) physical += 24;
  else if (hrvDelta >= 1) physical += 16;
  else if (hrvDelta >= -3) physical += 5;
  else if (hrvDelta >= -7) physical -= 10;
  else physical -= 22;

  if (rhrDelta <= -3) physical += 18;
  else if (rhrDelta <= 1) physical += 10;
  else if (rhrDelta <= 4) physical -= 6;
  else if (rhrDelta <= 7) physical -= 14;
  else physical -= 24;

  if (deep >= 60) physical += 8;
  if (heartEvent) physical -= 25;
  physical = Math.max(0, Math.min(100, Math.round(physical)));

  let mental = 0;
  mental += sleepMinutes >= 420 ? 28 : sleepMinutes >= 360 ? 22 : 14;
  mental += awake <= 15 ? 28 : awake <= 45 ? 18 : awake <= 90 ? 8 : 2;
  mental += rem >= 100 ? 24 : rem >= 80 ? 18 : rem >= 60 ? 12 : 6;
  mental += babyNight ? 0 : 12;
  if (heartEvent) mental -= 10;
  mental = Math.max(0, Math.min(100, Math.round(mental)));

  let training = Math.round(sleepScore * 0.28 + physical * 0.52 + mental * 0.20);
  if (babyNight && training >= 65) training -= 8;
  if (awake > 120) training -= 8;
  if (heartEvent) training = Math.min(training, 30);
  training = Math.max(0, Math.min(100, training));

  const traffic = classifyTraffic(training);

  const insights = [];
  insights.push(babyNight ? "Baby-Nacht erkannt: Wachzeit > 15 Minuten." : "Keine Baby-Nacht nach deiner Definition.");
  if (sleepScore >= 70) insights.push("Schlafqualität insgesamt ordentlich bis gut.");
  if (awake > 90) insights.push("Sehr hohe Fragmentierung. Das drückt vor allem die mentale Frische.");
  if (hrvDelta >= 3) insights.push("HRV liegt über deiner adaptiven Baseline.");
  if (hrvDelta <= -5) insights.push("HRV liegt klar unter deiner adaptiven Baseline.");
  if (rhrDelta <= -2) insights.push("Puls liegt günstig unter deiner adaptiven Baseline.");
  if (rhrDelta >= 4) insights.push("Puls liegt erhöht über deiner adaptiven Baseline.");
  if (heartEvent) insights.push("Herz-Ereignis markiert: heute keine intensive Belastung.");

  let recommendation = "";
  if (heartEvent) recommendation = "Heute keine intensive Belastung. Spaziergang, Mobility oder Pause.";
  else if (training >= 65) recommendation = "Heute normal trainierbar. Kraft oder normale Zone 2 sind vertretbar.";
  else if (training >= 40) recommendation = "Heute reduziert trainierbar. Eher lockere Zone 2, Technik oder kurzes Krafttraining.";
  else recommendation = "Heute Regeneration priorisieren. Spazieren, Mobility oder Pause.";

  return {
    ...raw,
    sleepMinutesTotal: sleepMinutes,
    sleepText: minutesToText(sleepMinutes),
    sleepScore,
    physicalScore: physical,
    mentalScore: mental,
    trainingScore: training,
    babyNight,
    traffic,
    insights,
    recommendation
  };
}

function recalcAll(){
  const rawEntries = loadDaily().map(e => ({...e}));
  const sorted = rawEntries.sort((a,b) => a.date.localeCompare(b.date));
  const out = [];
  for (let i = 0; i < sorted.length; i++){
    const prior = out.slice(Math.max(0, out.length - 14));
    const baseline = getAdaptiveBaseline(prior);
    out.push(calculateEntry(sorted[i], baseline));
  }
  saveDaily(out);
  return out;
}

function getFormData(){
  return {
    date: document.getElementById("date").value,
    sleepHours: Number(document.getElementById("sleepHours").value),
    sleepMinutes: Number(document.getElementById("sleepMinutes").value),
    awakeMinutes: Number(document.getElementById("awakeMinutes").value),
    remMinutes: Number(document.getElementById("remMinutes").value),
    deepMinutes: Number(document.getElementById("deepMinutes").value),
    hrv: Number(document.getElementById("hrv").value),
    rhr: Number(document.getElementById("rhr").value),
    heartEvent: document.getElementById("heartEvent").checked
  };
}

function validate(data){
  if (!data.date) return "Bitte Datum eintragen.";
  if (!Number.isFinite(data.sleepHours) || !Number.isFinite(data.sleepMinutes)) return "Bitte Schlafstunden und -minuten eintragen.";
  if (data.sleepMinutes < 0 || data.sleepMinutes > 59) return "Schlafminuten müssen zwischen 0 und 59 liegen.";
  const fields = [data.awakeMinutes, data.remMinutes, data.deepMinutes, data.hrv, data.rhr];
  if (!fields.every(Number.isFinite)) return "Bitte alle Felder ausfüllen.";
  return "";
}

function renderCurrent(entry){
  document.getElementById("trainingScore").textContent = entry.trainingScore;
  document.getElementById("trainingScoreMini").textContent = entry.trainingScore;
  document.getElementById("mentalScoreMini").textContent = entry.mentalScore;
  document.getElementById("physicalScoreMini").textContent = entry.physicalScore;
  document.getElementById("sleepScoreMini").textContent = entry.sleepScore;

  const badge = document.getElementById("trainingBadge");
  badge.textContent = entry.traffic.label;
  badge.className = `status-badge ${entry.traffic.key}`;

  document.getElementById("recommendation").textContent = entry.recommendation;

  document.getElementById("babyNightOut").textContent = entry.babyNight ? "Ja" : "Nein";
  document.getElementById("sleepOut").textContent = entry.sleepText;
  document.getElementById("awakeOut").textContent = `${entry.awakeMinutes} min`;
  document.getElementById("remOut").textContent = `${entry.remMinutes} min`;
  document.getElementById("deepOut").textContent = `${entry.deepMinutes} min`;
  document.getElementById("hrvOut").textContent = `${entry.hrv} ms`;
  document.getElementById("rhrOut").textContent = `${entry.rhr} bpm`;
  document.getElementById("trainingOut").textContent = entry.trainingScore;
  document.getElementById("mentalOut").textContent = entry.mentalScore;

  const ul = document.getElementById("insightList");
  ul.innerHTML = "";
  entry.insights.forEach(t => {
    const li = document.createElement("li");
    li.textContent = t;
    ul.appendChild(li);
  });
}

function fillForm(entry){
  document.getElementById("date").value = entry.date;
  document.getElementById("sleepHours").value = Math.floor(entry.sleepMinutesTotal / 60);
  document.getElementById("sleepMinutes").value = entry.sleepMinutesTotal % 60;
  document.getElementById("awakeMinutes").value = entry.awakeMinutes;
  document.getElementById("remMinutes").value = entry.remMinutes;
  document.getElementById("deepMinutes").value = entry.deepMinutes;
  document.getElementById("hrv").value = entry.hrv;
  document.getElementById("rhr").value = entry.rhr;
  document.getElementById("heartEvent").checked = !!entry.heartEvent;
}

function upsertEntry(raw){
  let entries = loadDaily();
  const idx = entries.findIndex(e => e.date === raw.date);
  if (idx >= 0) entries[idx] = raw;
  else entries.push(raw);
  saveDaily(entries);
  return recalcAll();
}

function latestEntry(){
  const entries = loadDaily().sort((a,b) => a.date.localeCompare(b.date));
  return entries[entries.length - 1];
}

function renderHistory(){
  const entries = loadDaily().sort((a,b) => a.date.localeCompare(b.date));
  const tbody = document.getElementById("historyTable");
  tbody.innerHTML = "";
  [...entries].reverse().forEach(e => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${e.date}</td>
      <td><span class="badge ${e.traffic.key}">${e.trainingScore}</span></td>
      <td>${e.mentalScore}</td>
      <td>${e.physicalScore}</td>
      <td>${e.sleepScore}</td>
      <td><span class="badge ${e.traffic.key}">${e.traffic.label}</span></td>
      <td>${e.babyNight ? "Ja" : "Nein"}</td>
      <td><button class="small-btn" data-load="${e.date}">Laden</button></td>
    `;
    tbody.appendChild(tr);
  });
  tbody.querySelectorAll("[data-load]").forEach(btn => {
    btn.addEventListener("click", () => {
      const e = loadDaily().find(x => x.date === btn.dataset.load);
      if (!e) return;
      fillForm(e);
      renderCurrent(e);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });
}

function filteredEntries(){
  const entries = loadDaily().sort((a,b) => a.date.localeCompare(b.date));
  if (currentRange === "7") return entries.slice(-7);
  if (currentRange === "30") return entries.slice(-30);
  return entries;
}

function metricValue(metric, entry){
  if (metric === "training") return entry.trainingScore;
  if (metric === "mental") return entry.mentalScore;
  if (metric === "physical") return entry.physicalScore;
  if (metric === "sleep") return entry.sleepScore;
  if (metric === "hrv") return entry.hrv;
  return entry.rhr;
}

function renderLegend(){
  const legend = document.getElementById("legend");
  legend.innerHTML = "";
  [...selectedMetrics].forEach(metric => {
    const item = document.createElement("div");
    item.className = "legend-pill";
    item.innerHTML = `<span class="legend-dot" style="background:${metricMeta[metric].color}"></span>${metricMeta[metric].label}`;
    legend.appendChild(item);
  });
}

function renderChart(){
  const entries = filteredEntries();
  const canvas = document.getElementById("trendChart");
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 900;
  const height = 320;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0,0,width,height);

  ctx.fillStyle = "rgba(255,255,255,0.02)";
  ctx.fillRect(0,0,width,height);

  renderLegend();

  const metrics = [...selectedMetrics];
  if (!entries.length){
    ctx.fillStyle = "#99A7BD";
    ctx.font = "14px sans-serif";
    ctx.fillText("Noch keine Daten vorhanden.", 16, 28);
    return;
  }
  if (!metrics.length){
    ctx.fillStyle = "#99A7BD";
    ctx.font = "14px sans-serif";
    ctx.fillText("Bitte mindestens eine Kurve wählen.", 16, 28);
    return;
  }

  const padX = 42, padTop = 18, padBottom = 40, right = 16;
  const plotW = width - padX - right;
  const plotH = height - padTop - padBottom;

  const allVals = [];
  metrics.forEach(metric => entries.forEach(e => allVals.push(metricValue(metric, e))));
  let minY = Math.min(...allVals);
  let maxY = Math.max(...allVals);

  if (maxY - minY < 12){
    minY -= 6;
    maxY += 6;
  }
  minY = Math.max(0, Math.floor(minY - 4));
  maxY = Math.ceil(maxY + 4);

  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++){
    const y = padTop + (plotH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(width - right, y);
    ctx.stroke();
  }

  ctx.fillStyle = "#99A7BD";
  ctx.font = "12px sans-serif";
  [maxY, (maxY + minY) / 2, minY].forEach((v, idx) => {
    ctx.fillText(String(Math.round(v)), 8, padTop + (plotH / 2) * idx + 4);
  });

  const xs = entries.map((_, i) => padX + (entries.length === 1 ? plotW / 2 : (plotW / (entries.length - 1)) * i));
  metrics.forEach(metric => {
    ctx.beginPath();
    entries.forEach((e, i) => {
      const val = metricValue(metric, e);
      const y = padTop + plotH - ((val - minY) / (maxY - minY || 1)) * plotH;
      if (i === 0) ctx.moveTo(xs[i], y);
      else ctx.lineTo(xs[i], y);
    });
    ctx.strokeStyle = metricMeta[metric].color;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    entries.forEach((e, i) => {
      const val = metricValue(metric, e);
      const y = padTop + plotH - ((val - minY) / (maxY - minY || 1)) * plotH;
      ctx.beginPath();
      ctx.arc(xs[i], y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = metricMeta[metric].color;
      ctx.fill();
    });
  });

  ctx.fillStyle = "#99A7BD";
  ctx.font = "11px sans-serif";
  entries.forEach((e, i) => {
    ctx.fillText(e.date.slice(5), xs[i] - 14, height - 12);
  });
}

function renderCalendar(){
  const entries = loadDaily();
  const map = new Map(entries.map(e => [e.date, e]));
  const grid = document.getElementById("calendarGrid");
  grid.innerHTML = "";

  ["Mo","Di","Mi","Do","Fr","Sa","So"].forEach(label => {
    const div = document.createElement("div");
    div.className = "cal-head";
    div.textContent = label;
    grid.appendChild(div);
  });

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  document.getElementById("calendarTitle").textContent = new Date(year, month, 1).toLocaleDateString("de-DE", { month: "long", year: "numeric" });

  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const startOffset = (first.getDay() + 6) % 7;

  for (let i = 0; i < startOffset; i++){
    const div = document.createElement("div");
    div.className = "cal-day empty";
    grid.appendChild(div);
  }

  for (let day = 1; day <= last.getDate(); day++){
    const iso = `${year}-${pad(month+1)}-${pad(day)}`;
    const entry = map.get(iso);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cal-day";
    btn.innerHTML = `<span class="day-num">${day}</span>${
      entry ? `<span class="day-chip ${entry.traffic.key}">${entry.trainingScore}</span>` : `<span class="day-chip neutral">–</span>`
    }`;
    btn.addEventListener("click", () => {
      if (!entry) return;
      fillForm(entry);
      renderCurrent(entry);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    grid.appendChild(btn);
  }
}

function renderWeekly(){
  const weekly = loadWeekly();
  const tbody = document.getElementById("weeklyHistory");
  tbody.innerHTML = "";
  weekly.forEach(w => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${w.label}</td><td>${w.hrv ?? "–"}</td><td>${w.rhr ?? "–"}</td><td>${w.comment}</td>`;
    tbody.appendChild(tr);
  });
}

document.getElementById("setTodayBtn").addEventListener("click", () => {
  document.getElementById("date").value = todayISO();
});

document.getElementById("copyLastBtn").addEventListener("click", () => {
  const entry = latestEntry();
  if (!entry) return;
  fillForm(entry);
  document.getElementById("date").value = todayISO();
});

document.getElementById("previewBtn").addEventListener("click", () => {
  const data = getFormData();
  const error = validate(data);
  if (error) return alert(error);
  const baseline = getAdaptiveBaseline(loadDaily().slice(-14));
  renderCurrent(calculateEntry(data, baseline));
});

document.getElementById("entryForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const data = getFormData();
  const error = validate(data);
  if (error) return alert(error);
  const all = upsertEntry(data);
  const saved = all.find(x => x.date === data.date);
  if (saved) renderCurrent(saved);
  renderHistory();
  renderChart();
  renderCalendar();
});

document.getElementById("prevMonthBtn").addEventListener("click", () => {
  currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
  renderCalendar();
});
document.getElementById("nextMonthBtn").addEventListener("click", () => {
  currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1);
  renderCalendar();
});

document.querySelectorAll(".toggle-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".toggle-btn").forEach(x => x.classList.remove("active"));
    btn.classList.add("active");
    currentRange = btn.dataset.range;
    renderChart();
  });
});

document.querySelectorAll(".metric-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const metric = btn.dataset.metric;
    if (selectedMetrics.has(metric)){
      selectedMetrics.delete(metric);
      btn.classList.remove("active");
    } else {
      selectedMetrics.add(metric);
      btn.classList.add("active");
    }
    renderChart();
  });
});

document.getElementById("exportBtn").addEventListener("click", () => {
  const payload = {
    daily: loadDaily(),
    weekly: loadWeekly()
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "recovery-pro-export.json";
  a.click();
  URL.revokeObjectURL(a.href);
});

document.getElementById("importFile").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (data.daily) saveDaily(data.daily);
    if (data.weekly) saveWeekly(data.weekly);
    if (Array.isArray(data)) saveDaily(data);
    recalcAll();
    renderHistory();
    renderChart();
    renderCalendar();
    renderWeekly();
    alert("Import erfolgreich.");
  } catch {
    alert("Import fehlgeschlagen.");
  }
  e.target.value = "";
});

document.getElementById("clearBtn").addEventListener("click", () => {
  if (!confirm("Wirklich alle Tagesdaten löschen?")) return;
  localStorage.removeItem(STORAGE_KEY);
  seedIfEmpty();
  renderHistory();
  renderChart();
  renderCalendar();
});

function seedIfEmpty(){
  if (!loadDaily().length){
    const dailySeed = [
      {date:"2026-04-01",sleepHours:7,sleepMinutes:11,awakeMinutes:86,remMinutes:122,deepMinutes:30,hrv:38.7,rhr:59,heartEvent:false},
      {date:"2026-04-02",sleepHours:7,sleepMinutes:22,awakeMinutes:6,remMinutes:124,deepMinutes:80,hrv:35.1,rhr:66,heartEvent:true},
      {date:"2026-04-03",sleepHours:6,sleepMinutes:33,awakeMinutes:6,remMinutes:107,deepMinutes:34,hrv:49.6,rhr:62,heartEvent:false},
      {date:"2026-04-04",sleepHours:6,sleepMinutes:52,awakeMinutes:6,remMinutes:82,deepMinutes:75,hrv:51.6,rhr:62,heartEvent:false},
      {date:"2026-04-05",sleepHours:6,sleepMinutes:58,awakeMinutes:14,remMinutes:124,deepMinutes:64,hrv:50.8,rhr:65,heartEvent:false},
      {date:"2026-04-06",sleepHours:7,sleepMinutes:53,awakeMinutes:13,remMinutes:156,deepMinutes:64,hrv:49.8,rhr:64,heartEvent:false},
      {date:"2026-04-07",sleepHours:6,sleepMinutes:49,awakeMinutes:101,remMinutes:77,deepMinutes:37,hrv:43.9,rhr:53,heartEvent:false},
      {date:"2026-04-08",sleepHours:6,sleepMinutes:8,awakeMinutes:163,remMinutes:63,deepMinutes:34,hrv:47.1,rhr:54,heartEvent:false},
      {date:"2026-04-09",sleepHours:6,sleepMinutes:20,awakeMinutes:150,remMinutes:95,deepMinutes:36,hrv:52.3,rhr:58,heartEvent:false},
      {date:"2026-04-10",sleepHours:7,sleepMinutes:10,awakeMinutes:87,remMinutes:106,deepMinutes:33,hrv:50.7,rhr:58,heartEvent:false},
      {date:"2026-04-11",sleepHours:6,sleepMinutes:24,awakeMinutes:5,remMinutes:120,deepMinutes:63,hrv:46.2,rhr:64,heartEvent:false},
      {date:"2026-04-12",sleepHours:6,sleepMinutes:17,awakeMinutes:10,remMinutes:76,deepMinutes:74,hrv:44.7,rhr:59,heartEvent:false},
      {date:"2026-04-13",sleepHours:5,sleepMinutes:46,awakeMinutes:146,remMinutes:91,deepMinutes:30,hrv:44.1,rhr:55,heartEvent:false},
      {date:"2026-04-14",sleepHours:8,sleepMinutes:58,awakeMinutes:141,remMinutes:103,deepMinutes:56,hrv:54.1,rhr:49.6,heartEvent:false}
    ];
    saveDaily(dailySeed);
    recalcAll();
  }
  if (!loadWeekly().length){
    const weeklySeed = [
      {label:"05.–11. Jan 2026",hrv:41,rhr:64,comment:"Wochenwert aus deinen Januar-Screens"},
      {label:"12.–18. Jan 2026",hrv:45,rhr:58,comment:"Wochenwert aus deinen Januar-Screens"},
      {label:"19.–25. Jan 2026",hrv:54,rhr:59,comment:"Wochenwert aus deinen Januar-Screens"},
      {label:"26. Jan–01. Feb 2026",hrv:49,rhr:59,comment:"Wochenwert aus deinen Januar/Februar-Screens"},
      {label:"02.–08. Feb 2026",hrv:50,rhr:58,comment:"Wochenwert aus deinen Februar-Screens"},
      {label:"09.–16. Feb 2026",hrv:56,rhr:58,comment:"Wochenwert aus deinen Februar-Screens"},
      {label:"16.–22. Feb 2026",hrv:53,rhr:null,comment:"HRV vorhanden, Ruhepuls nicht vollständig sichtbar"},
      {label:"23. Feb–01. Mär 2026",hrv:52,rhr:null,comment:"HRV vorhanden, Ruhepuls nicht vollständig sichtbar"},
      {label:"02.–08. Mär 2026",hrv:52,rhr:null,comment:"HRV vorhanden, Ruhepuls nicht vollständig sichtbar"},
      {label:"09.–15. Mär 2026",hrv:47,rhr:null,comment:"HRV vorhanden, Ruhepuls nicht vollständig sichtbar"},
      {label:"16.–22. Mär 2026",hrv:55,rhr:null,comment:"HRV vorhanden, Ruhepuls nicht vollständig sichtbar"},
      {label:"23.–29. Mär 2026",hrv:43,rhr:null,comment:"HRV vorhanden, Ruhepuls nicht vollständig sichtbar"},
      {label:"30. Mär–05. Apr 2026",hrv:48,rhr:61,comment:"Wochenwert aus April-Screens"},
      {label:"07.–13. Apr 2026",hrv:48,rhr:57,comment:"Wochenwert aus April-Screens"}
    ];
    saveWeekly(weeklySeed);
  }
}

document.getElementById("todayBadge").textContent = new Date().toLocaleDateString("de-DE");
document.getElementById("date").value = todayISO();

seedIfEmpty();
renderHistory();
renderChart();
renderCalendar();
renderWeekly();
const latest = latestEntry();
if (latest) renderCurrent(latest);
