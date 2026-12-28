// ResumeRadar — AI resume analyzer (PDF.js + Google Gemini API)

// "gemini-flash-latest" always points to Google's newest Flash model,
// so the app keeps working when older model versions get retired.
const MODEL = "gemini-flash-latest";
const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const KEY_STORAGE = "resumeradar-key";
const MAX_FILE_MB = 5;

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const views = { input: $("inputView"), loading: $("loadingView"), results: $("resultsView") };

// ---------- State ----------
let resumeText = "";     // text from the uploaded PDF
let activeTab = "upload";
let lastResult = null;

// ---------- Helpers ----------
const escapeHtml = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const wordCount = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);
const clamp = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
const scoreColor = (s) => (s >= 80 ? "var(--green)" : s >= 60 ? "var(--amber)" : "var(--red)");

function showView(name) {
  Object.entries(views).forEach(([k, el]) => el.classList.toggle("hidden", k !== name));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function showError(msg) {
  $("errorBox").textContent = msg;
  $("errorBox").classList.remove("hidden");
}
function hideError() { $("errorBox").classList.add("hidden"); }
function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add("hidden"), 2200);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast("Copied ✓"); }
  catch { toast("Couldn't copy, select the text manually"); }
}

const getKey = () => localStorage.getItem(KEY_STORAGE) || "";
function updateKeyStatus() {
  const has = !!getKey();
  $("keyStatus").textContent = has ? "API key saved" : "Add API key";
  $("settingsBtn").classList.toggle("ok", has);
}

function currentResume() {
  return activeTab === "upload" ? resumeText : $("pasteInput").value.trim();
}
function updateAnalyzeBtn() {
  $("analyzeBtn").disabled = wordCount(currentResume()) < 30;
}

// ---------- Tabs ----------
document.querySelectorAll(".tab").forEach((btn) =>
  btn.addEventListener("click", () => {
    activeTab = btn.dataset.tab;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b === btn));
    $("tab-upload").classList.toggle("hidden", activeTab !== "upload");
    $("tab-paste").classList.toggle("hidden", activeTab !== "paste");
    hideError();
    updateAnalyzeBtn();
  })
);

$("pasteInput").addEventListener("input", () => {
  $("pasteCount").textContent = `${wordCount($("pasteInput").value)} words`;
  updateAnalyzeBtn();
});

// ---------- PDF upload ----------
const dropzone = $("dropzone");
["dragenter", "dragover"].forEach((ev) =>
  dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add("drag"); })
);
["dragleave", "drop"].forEach((ev) =>
  dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove("drag"); })
);
dropzone.addEventListener("drop", (e) => handleFile(e.dataTransfer.files[0]));
$("fileInput").addEventListener("change", (e) => handleFile(e.target.files[0]));

$("removeFile").addEventListener("click", () => {
  resumeText = "";
  $("fileInput").value = "";
  $("fileInfo").classList.add("hidden");
  dropzone.classList.remove("hidden");
  updateAnalyzeBtn();
});

async function handleFile(file) {
  hideError();
  if (!file) return;
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    return showError("That's not a PDF. Export your resume as PDF, or use the Paste text tab.");
  }
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    return showError(`File is too big (max ${MAX_FILE_MB} MB).`);
  }
  try {
    const { text, pages } = await extractPdfText(file);
    const words = wordCount(text);
    if (words < 30) {
      return showError("We couldn't read text from this PDF. It's probably a scanned image. Use the Paste text tab instead.");
    }
    resumeText = text;
    $("fileName").textContent = file.name;
    $("fileMeta").textContent = `${pages} page${pages > 1 ? "s" : ""} · ${words} words`;
    $("fileInfo").classList.remove("hidden");
    dropzone.classList.add("hidden");
    updateAnalyzeBtn();
  } catch (err) {
    console.error(err);
    showError("Couldn't open that PDF. It might be damaged or password-protected.");
  }
}

async function extractPdfText(file) {
  const data = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  let text = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    text += content.items.map((it) => it.str + (it.hasEOL ? "\n" : " ")).join("") + "\n";
  }
  return { text: text.replace(/[ \t]+/g, " ").trim(), pages: pdf.numPages };
}

// ---------- API key modal ----------
function openKeyModal() {
  $("keyInput").value = getKey();
  $("keyModal").classList.remove("hidden");
  $("keyInput").focus();
}
$("settingsBtn").addEventListener("click", openKeyModal);
$("saveKey").addEventListener("click", () => {
  const k = $("keyInput").value.trim();
  if (!k) return toast("Paste a key first");
  localStorage.setItem(KEY_STORAGE, k);
  $("keyModal").classList.add("hidden");
  updateKeyStatus();
  toast("API key saved ✓");
});
$("clearKey").addEventListener("click", () => {
  localStorage.removeItem(KEY_STORAGE);
  $("keyInput").value = "";
  updateKeyStatus();
  toast("Key removed");
});
$("keyModal").addEventListener("click", (e) => {
  if (e.target.id === "keyModal") $("keyModal").classList.add("hidden");
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") $("keyModal").classList.add("hidden");
});

// ---------- The AI prompt ----------
function buildPrompt(resume, jobTitle, jobDesc) {
  return `You are a senior tech recruiter and ATS (applicant tracking system) expert.
Analyze the resume below${jobTitle || jobDesc ? " for the target job" : ""}. Be honest, specific and practical. Quote real lines from the resume when you point out problems. Never invent experience the person doesn't have.

Return ONLY valid JSON in exactly this shape:
{
  "detectedRole": "the role this resume is aimed at, e.g. Junior Frontend Developer",
  "overallScore": 0-100,
  "atsScore": 0-100,
  "verdict": "one short punchy sentence verdict, max 10 words",
  "summary": "2-3 sentences: overall impression and the single biggest thing to fix",
  "sections": [
    {"name": "Impact & results", "score": 0-100, "feedback": "one sentence"},
    {"name": "Skills", "score": 0-100, "feedback": "one sentence"},
    {"name": "Experience & projects", "score": 0-100, "feedback": "one sentence"},
    {"name": "Formatting & ATS", "score": 0-100, "feedback": "one sentence"},
    {"name": "Clarity & grammar", "score": 0-100, "feedback": "one sentence"}
  ],
  "strengths": ["3 to 5 specific strengths"],
  "improvements": [{"issue": "short problem", "fix": "exactly what to change"}],
  "keywords": {"matched": ["important keywords already in the resume"], "missing": ["important keywords that are missing"]},
  "rewrites": [{"original": "a weak bullet copied from the resume", "improved": "rewritten with a strong action verb and a measurable result (use [X] as a placeholder for numbers you don't know)", "why": "one short sentence"}]
}

Rules:
- 3 to 6 improvements, ordered by importance.
- 6 to 12 keywords in each keyword list. ${jobDesc ? "Base keywords on the job description." : "No job description was given, so use keywords typical for the detected role."}
- Exactly 3 rewrites, using real bullets from the resume.
- Scoring: 90+ is rare and excellent, 70-89 good, 50-69 needs work, under 50 weak.

TARGET JOB TITLE: ${jobTitle || "not given"}
JOB DESCRIPTION:
${jobDesc ? jobDesc.slice(0, 6000) : "not given"}

RESUME:
${resume.slice(0, 20000)}`;
}

// ---------- Call Gemini ----------
async function callGemini(prompt) {
  let res;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": getKey() },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
      }),
    });
  } catch {
    throw new Error("Network error. Check your internet and try again.");
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const msg = body?.error?.message || "";
    if (res.status === 429) throw new Error("You've hit the free usage limit for now. Wait a minute and try again.");
    if (res.status === 400 && /api key/i.test(msg)) throw new Error("Your API key isn't valid. Click 🔑 and paste it again.");
    if (res.status === 403) throw new Error("Your API key doesn't have access. Create a new key in Google AI Studio.");
    if (res.status === 404) throw new Error(`The model "${MODEL}" wasn't found. Check Google's model list and update MODEL in app.js.`);
    throw new Error(`AI error (${res.status}). ${msg}`.trim());
  }

  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const text = parts.filter((p) => !p.thought).map((p) => p.text || "").join("");
  if (!text) throw new Error("The AI sent back an empty answer. Try again.");
  return text;
}

function parseJson(text) {
  const cleaned = text.replace(/^```(json)?/i, "").replace(/```$/, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  return JSON.parse(cleaned.slice(start, end + 1));
}

// ---------- Analyze ----------
let stepTimer = null;
function startLoadingSteps() {
  const steps = [...document.querySelectorAll(".load-steps li")];
  steps.forEach((s) => s.classList.remove("active", "done"));
  let i = 0;
  steps[0].classList.add("active");
  stepTimer = setInterval(() => {
    if (i < steps.length - 1) {
      steps[i].classList.replace("active", "done");
      steps[++i].classList.add("active");
    }
  }, 1800);
}
function stopLoadingSteps() { clearInterval(stepTimer); }

$("analyzeBtn").addEventListener("click", analyze);

async function analyze() {
  hideError();
  if (!getKey()) {
    openKeyModal();
    return toast("Add your free API key first");
  }
  const resume = currentResume();
  const prompt = buildPrompt(resume, $("jobTitle").value.trim(), $("jobDesc").value.trim());

  showView("loading");
  startLoadingSteps();
  try {
    let result;
    try {
      result = parseJson(await callGemini(prompt));
    } catch (err) {
      if (!(err instanceof SyntaxError)) throw err;
      result = parseJson(await callGemini(prompt)); // retry once if the JSON came back broken
    }
    lastResult = result;
    renderResults(result);
    showView("results");
  } catch (err) {
    console.error(err);
    showView("input");
    showError(err instanceof SyntaxError ? "The AI answer came back messy. Click Analyze again." : err.message);
  } finally {
    stopLoadingSteps();
  }
}

// ---------- Render results ----------
function renderResults(r) {
  const overall = clamp(r.overallScore);
  const ats = clamp(r.atsScore);

  $("detectedRole").textContent = r.detectedRole || "Resume analysis";
  $("verdict").textContent = r.verdict || "";
  $("summary").textContent = r.summary || "";

  // animated score ring + count-up number
  const ring = $("ringFg");
  const circumference = 2 * Math.PI * 52;
  ring.style.stroke = scoreColor(overall);
  ring.style.strokeDashoffset = circumference;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    ring.style.strokeDashoffset = circumference * (1 - overall / 100);
    $("atsFill").style.width = `${ats}%`;
  }));
  countUp($("overallScore"), overall);
  countUp($("atsScore"), ats);

  // section bars
  $("sections").innerHTML = (r.sections || []).map((s) => {
    const sc = clamp(s.score);
    return `<div>
      <div class="sec-top"><span>${escapeHtml(s.name)}</span><span style="color:${scoreColor(sc)}">${sc}</span></div>
      <div class="sec-bar"><div class="sec-fill" data-w="${sc}" style="background:${scoreColor(sc)}"></div></div>
      <p class="sec-feedback">${escapeHtml(s.feedback)}</p>
    </div>`;
  }).join("");
  requestAnimationFrame(() => requestAnimationFrame(() =>
    document.querySelectorAll(".sec-fill").forEach((el) => (el.style.width = `${el.dataset.w}%`))
  ));

  $("strengths").innerHTML = (r.strengths || []).map((s) => `<li>${escapeHtml(s)}</li>`).join("");
  $("improvements").innerHTML = (r.improvements || []).map((i) =>
    `<li><span class="fix-issue">${escapeHtml(i.issue)}</span><span class="fix-how">${escapeHtml(i.fix)}</span></li>`
  ).join("");

  const chips = (list, cls) =>
    list && list.length
      ? list.map((k) => `<span class="chip ${cls}">${escapeHtml(k)}</span>`).join("")
      : `<span class="chip none">None</span>`;
  $("kwMissing").innerHTML = chips(r.keywords?.missing, "miss");
  $("kwMatched").innerHTML = chips(r.keywords?.matched, "hit");
  $("keywordNote").textContent = $("jobDesc").value.trim()
    ? "Compared with the job description you pasted."
    : "No job description given, so these are typical keywords for this role.";

  $("rewrites").innerHTML = (r.rewrites || []).map((w, i) => `
    <div class="rw">
      <div class="rw-before"><span class="rw-tag">BEFORE</span>${escapeHtml(w.original)}</div>
      <div class="rw-after">
        <p><span class="rw-tag">AFTER</span>${escapeHtml(w.improved)}</p>
        <button class="copy-mini" data-i="${i}">Copy</button>
      </div>
      <div class="rw-why">💡 ${escapeHtml(w.why)}</div>
    </div>`).join("");
}

function countUp(el, target) {
  const start = performance.now();
  const dur = 1400;
  const tick = (now) => {
    const p = Math.min((now - start) / dur, 1);
    el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

$("rewrites").addEventListener("click", (e) => {
  const btn = e.target.closest(".copy-mini");
  if (btn) copyText(lastResult.rewrites[Number(btn.dataset.i)].improved);
});

$("copyReport").addEventListener("click", () => {
  const r = lastResult;
  if (!r) return;
  const lines = [
    `RESUME REPORT: ${r.detectedRole || ""}`,
    `Overall: ${clamp(r.overallScore)}/100 · ATS: ${clamp(r.atsScore)}/100`,
    r.verdict, "", r.summary, "",
    "SCORES:", ...(r.sections || []).map((s) => `- ${s.name}: ${clamp(s.score)} (${s.feedback})`), "",
    "STRENGTHS:", ...(r.strengths || []).map((s) => `- ${s}`), "",
    "FIX THESE:", ...(r.improvements || []).map((i) => `- ${i.issue}: ${i.fix}`), "",
    `MISSING KEYWORDS: ${(r.keywords?.missing || []).join(", ")}`, "",
    "BETTER BULLETS:", ...(r.rewrites || []).map((w) => `- ${w.improved}`),
  ];
  copyText(lines.join("\n"));
});

$("newAnalysis").addEventListener("click", () => {
  showView("input");
});

// ---------- Start ----------
updateKeyStatus();
updateAnalyzeBtn();
