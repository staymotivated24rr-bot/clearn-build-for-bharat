import { api, attachRecorder, post, setStatus } from "./recorder.js";
import { loginScreen } from "./account.js";
import { assessmentView, progressView } from "./learning-views.js";
import { attendanceView, missedView, studentHome, videoView } from "./classroom-views.js";
import { feedbackView, insightView } from "./insight-views.js";
import { teachingView } from "./teaching-view.js";
import { ncertView } from "./ncert-view.js";
import { familyView } from "./family-views.js";
import { lessonGenerator, narratedPlayer } from "./narrated-player.js";

const icons = {
  book: '<path d="M12 6c-3-2-7-2-9-1v14c2-1 6-1 9 1 3-2 7-2 9-1V5c-2-1-6-1-9 1v14"/>',
  cap: '<path d="m2 10 10-5 10 5-10 5-10-5Zm4 2v5c3 3 9 3 12 0v-5m4-2v6"/>',
  heart: '<path d="M20.8 5.9a5.3 5.3 0 0 0-7.5 0L12 7.2l-1.3-1.3a5.3 5.3 0 0 0-7.5 7.5l1.3 1.3 7.5 7 7.5-7 1.3-1.3a5.3 5.3 0 0 0 0-7.5Z"/>',
  building: '<path d="M3 21h18M4 8h16L12 3 4 8Zm2 3v7m6-7v7m6-7v7"/>',
  shield: '<path d="M12 22s7-4 7-10V5l-7-3-7 3v7c0 6 7 10 7 10Zm-3-10 2 2 4-4"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? ""}</svg>`;
const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const $ = (selector, within = document) => within.querySelector(selector);
const screen = $("#screen");
const labels = {
  teacher: ["Teacher", "Lesson studio", "Record a lesson, review the transcript, and publish it for students to revisit in their own time."],
  student: ["Student", "Learning library", "Revisit your classroom lessons and ask questions in your own voice."],
  parent: ["Parent", "Family learning", "Follow your child’s learning and exchange voice messages with their teacher."],
  officer: ["Education Officer", "Education office", "Review curriculum evidence, learning indicators and catch-up needs for your school."],
};
let capabilities;
let activeView;
let activeLesson;
let selectedTeacher;
let liveAudio;
let account;
let videoQuery = "";
const navigation = {
  teacher: [["teacher", "Lesson Studio", "book"], ["ncert", "NCERT Evaluation", "book"], ["attendance", "Attendance", "cap"], ["class-insights", "Class Insights", "building"], ["manage-videos", "Manage Videos", "book"], ["inbox", "Parent Inbox", "heart"], ["my-teaching", "My Teaching Insights", "building"]],
  student: [["student", "Home", "cap"], ["lessons", "My Lessons", "book"], ["missed", "Missed Classes", "book"], ["videos", "Video Library", "book"], ["doubt", "Ask a Doubt", "mic"], ["assessment", "Test My Understanding", "cap"], ["progress", "My Progress", "heart"]],
  parent: [["parent", "Child’s Learning", "heart"]],
  officer: [["officer", "School Insights", "building"], ["teaching", "Teaching Intelligence", "cap"], ["ncert", "NCERT Evaluation", "book"]],
};

document.querySelectorAll("[data-icon]").forEach((element) => { element.innerHTML = icon(element.dataset.icon); });

function head(title, subtitle = "", badge = "") {
  return `<div class="section-head"><div><h2>${title}</h2>${subtitle ? `<p class="muted">${subtitle}</p>` : ""}</div>${badge ? `<span class="tag">${badge}</span>` : ""}</div>`;
}

function lessonButtons(list, selected) {
  return list.map((lesson) => `<button class="lesson-item" type="button" data-lesson="${escape(lesson.id)}" aria-pressed="${lesson.id === selected}">
    <strong>${escape(lesson.title)}</strong><small>${escape(lesson.classLevel)} · ${escape(lesson.subject)} · ${lesson.sample ? "Fictional sample" : lesson.publishedAt ? "Published" : "Draft"}</small>
  </button>`).join("");
}

function recorderMarkup(maxLabel, purpose) {
  return `<div class="record-box"><button type="button" class="mic" aria-label="Start recording">${icon("mic")}</button>
    <strong data-label>Start recording</strong><p class="timer" aria-label="Recording duration">0:00</p>
    <p>${purpose} · up to ${maxLabel}</p>
    <div data-preview hidden><audio controls preload="metadata" aria-label="Your recording"></audio>
      <div class="row"><button type="button" class="btn primary" data-transcribe>Transcribe recording</button><button type="button" class="btn" data-discard>Discard</button></div>
    </div><p class="status" role="status"></p></div>`;
}

function stopPlayback() {
  liveAudio?.pause();
  liveAudio = undefined;
}

function updateMode() {
  const mode = $("#mode");
  mode.dataset.mode = capabilities.mode;
  mode.textContent = capabilities.readOnly ? "Read-only demo" : { live: "Live APIs", demo: "Demo mode", partial: "Partial API access" }[capabilities.mode];
  const note = $("#mode-note");
  note.hidden = capabilities.mode === "live";
  note.textContent = capabilities.readOnly ? "Explore the four roles with fictional samples. This preview does not save changes or use live AI or recordings." : capabilities.mode === "demo"
    ? "Demo mode · Explore fictional lessons and search transcripts locally. Live AI and narration need server API keys."
    : "Some live features need server API keys. Each unavailable feature is labelled.";
}

function optionList(values, selected, placeholder) {
  return `<option value="">${placeholder}</option>` + values.map((value) =>
    `<option${value === selected ? " selected" : ""}>${escape(value)}</option>`).join("");
}

async function teacher(signal) {
  if (capabilities.readOnly) {
    screen.innerHTML = `<section class="card"><h2>Explore the teacher workflow</h2><p>In the full local demo, a teacher records a lesson, reviews its transcript, and publishes it for the class. Explore sample attendance and approved videos here.</p><div class="row"><a class="btn" href="#attendance">Attendance</a><a class="btn" href="#manage-videos">Video library</a></div></section>`;
    return;
  }
  let drafts = await api("/api/drafts", { signal });
  let lesson = selectedTeacher ? await api(`/api/drafts/${selectedTeacher}`, { signal }) : undefined;
  if (signal.aborted) return;
  const locked = !!lesson?.publishedAt;
  screen.innerHTML = `<div class="layout"><div class="stack">
    <section class="card">${head(locked ? "Published lesson" : lesson ? "Edit draft" : "Create a lesson", "Choose the class and subject, then give the lesson a title.", locked ? "Published" : lesson ? "Draft" : "")}
      <form id="lesson-form"><fieldset ${locked ? "disabled" : ""} class="form-grid">
        <label class="field"><span id="class-label">Class</span><select name="classLevel" aria-labelledby="class-label" required>${optionList(capabilities.classes, lesson?.classLevel, "Select class")}</select></label>
        <label class="field"><span id="subject-label">Subject</span><select name="subject" aria-labelledby="subject-label" required>${optionList(capabilities.subjects, lesson?.subject, "Select subject")}</select></label>
        <label class="field wide">Lesson title<input name="title" maxlength="110" required placeholder="e.g. Fractions in everyday life" value="${escape(lesson?.title)}"></label>
        <label class="field">Topic<input name="topic" maxlength="110" placeholder="e.g. Fractions" value="${escape(lesson?.topic)}"></label>
        <label class="field">Lesson date<input name="lessonDate" type="date" value="${escape(lesson?.lessonDate)}"></label>
      </fieldset></form>
    </section>
    ${locked ? "" : `<section class="card">${head("Record a lesson", "Review your recording before sending it for transcription.")}${recorderMarkup("2 minutes", "Speak in English")}
      <p class="record-note">Record only when everyone consents. Use fictional classroom material and leave out names or personal information.</p></section>`}
    <section class="card">${head("Review transcript", locked ? "Students can read this transcript." : "Correct misheard words or enter a transcript by hand.")}
      <label class="field">Lesson transcript<textarea id="lesson-transcript" rows="6" maxlength="12000" ${locked ? "readonly" : ""} placeholder="Your transcript will appear here.">${escape(lesson?.transcript)}</textarea></label>
      ${locked ? "" : `<div class="row actions">
        <button class="btn" type="button" data-action="save">Save draft</button>
        <button class="btn" type="button" data-action="summary" ${capabilities.gemini ? "" : "disabled"}>Generate summary</button>
        <button class="btn primary" type="button" data-action="publish">Publish lesson</button>
      </div><p class="status" id="teacher-status" role="status"></p>`}
    </section></div><div class="stack">
      <section class="card"><div class="section-head"><div><h2>Your lessons</h2><p class="muted">Open a saved draft or published lesson.</p></div><button id="new-lesson" class="btn" type="button">${icon("plus")} New</button></div><div class="lesson-list" id="drafts"></div></section>
      <section class="card" id="summary-card"></section>
    </div></div>`;
  const form = $("#lesson-form");
  form.addEventListener("submit", (event) => event.preventDefault(), { signal });
  const transcript = $("#lesson-transcript");
  const notice = $("#teacher-status");
  function drawDrafts() {
    $("#drafts").innerHTML = lessonButtons(drafts, lesson?.id) || '<p class="empty">No lessons saved yet.</p>';
  }
  function drawSummary() {
    $("#summary-card").innerHTML = head("Lesson summary") +
      (lesson?.summary ? `<p class="transcript-content">${escape(lesson.summary)}</p><div class="concepts">${lesson.concepts.map((text) => `<span class="tag">${escape(text)}</span>`).join("")}</div>`
        : `<p class="empty">${capabilities.gemini ? "Generate a short summary and key concepts after reviewing the transcript." : "Summary generation needs a Gemini API key. Published lessons can still include a transcript."}</p>`);
  }
  drawDrafts(); drawSummary();
  $("#drafts").addEventListener("click", (event) => {
    const button = event.target.closest("[data-lesson]");
    if (button) { selectedTeacher = button.dataset.lesson; render(); }
  }, { signal });
  $("#new-lesson").addEventListener("click", () => { selectedTeacher = undefined; render(); }, { signal });
  if (locked) return;
  attachRecorder($(".record-box", screen), {
    enabled: capabilities.stt, maxSeconds: 120, signal, icon,
    onTranscript(value) {
      if (transcript.value.trim()) transcript.value = `${transcript.value.trim()}\n\n${value}`.slice(0, 12_000);
      else transcript.value = value.slice(0, 12_000);
      transcript.focus();
    },
  });
  const buttons = [...screen.querySelectorAll("[data-action]")];
  for (const button of buttons) button.addEventListener("click", async () => {
    if (!form.reportValidity()) return;
    const action = button.dataset.action;
    if (action !== "save" && !transcript.value.trim()) {
      setStatus(notice, "Add and review a transcript first.", true);
      transcript.focus();
      return;
    }
    const data = Object.fromEntries(new FormData(form));
    data.transcript = transcript.value;
    buttons.forEach((item) => { item.disabled = true; });
    setStatus(notice, action === "summary" ? "Saving transcript and generating a summary…" : action === "publish" ? "Publishing lesson…" : "Saving draft…");
    try {
      const saved = await api(lesson ? `/api/drafts/${lesson.id}` : "/api/drafts", {
        ...post(lesson ? "PUT" : "POST", { ...data, revision: lesson?.revision }), signal,
      });
      lesson = saved;
      selectedTeacher = lesson.id;
      if (action !== "save") {
        lesson = await api(`/api/drafts/${lesson.id}/${action}`, { ...post("POST", { revision: lesson.revision }), signal });
      }
      drafts = await api("/api/drafts", { signal });
      if (action === "publish") { render(false); return; }
      drawDrafts(); drawSummary();
      setStatus(notice, action === "summary" ? "Summary and key concepts saved." : "Draft saved.");
    } catch (error) {
      if (!signal.aborted) {
        drawSummary();
        setStatus(notice, error.message, true);
      }
    } finally {
      buttons.forEach((item) => { item.disabled = item.dataset.action === "summary" && !capabilities.gemini; });
    }
  }, { signal });
}

function replyMarkup(reply, speak) {
  const source = { gemini: "Live Gemini answer", retrieval: "Local transcript matches", insufficient: "Insufficient transcript evidence" }[reply.source];
  const audioControls = reply.source === "gemini" && (capabilities.tts || reply.hasAudio)
    ? `<div class="row actions"><button class="btn" type="button" data-play>${reply.hasAudio ? "Replay audio" : "Play answer"}</button>
       <button class="btn" type="button" data-stop disabled>Stop audio</button></div><audio preload="none" aria-label="Spoken answer"></audio><p class="status" data-speech role="status"></p>` : "";
  const quotes = reply.evidence.length ? '<h3>From the lesson transcript</h3>' +
    reply.evidence.map((part) => `<blockquote cite="#${escape(part.id)}">${escape(part.text)}</blockquote>`).join("") : "";
  return `<article class="reply" data-reply="${escape(reply.id)}" ${speak ? "data-current" : ""}><span class="tag">${source}</span><p><strong>${escape(reply.question)}</strong></p><p>${escape(reply.answer)}</p>${quotes}${audioControls}</article>`;
}

function attachAudio(card, reply, signal, automatic = false) {
  const play = $("[data-play]", card);
  if (!play) return;
  const stop = $("[data-stop]", card);
  const audio = $("audio", card);
  const status = $("[data-speech]", card);
  const url = `/api/questions/${reply.id}/audio`;
  let objectUrl;
  let generation = 0;
  if (reply.hasAudio) audio.src = url;
  stop.addEventListener("click", () => {
    generation++;
    audio.pause();
    if (audio.readyState) audio.currentTime = 0;
    play.disabled = false;
    stop.disabled = true;
    setStatus(status, audio.src ? "Audio stopped." : "Playback cancelled. Audio may still be saved.");
  }, { signal });
  audio.addEventListener("ended", () => { stop.disabled = true; setStatus(status, "Audio finished."); }, { signal });
  async function playAudio() {
    const current = ++generation;
    play.disabled = true; stop.disabled = false;
    try {
      if (!audio.src) {
        setStatus(status, "Generating answer audio…");
        const blob = await api(url, { method: "POST", signal });
        if (signal.aborted || current !== generation) return;
        objectUrl = URL.createObjectURL(blob);
        audio.src = objectUrl;
      }
      stopPlayback();
      liveAudio = audio;
      audio.currentTime = 0;
      try {
        await audio.play();
        if (current === generation) setStatus(status, "Playing answer.");
      } catch {
        if (current === generation) { setStatus(status, "Audio is ready. Select Replay audio to listen."); stop.disabled = true; }
      }
      play.textContent = "Replay audio";
    } catch (error) {
      if (!signal.aborted && current === generation) { setStatus(status, error.message, true); stop.disabled = true; }
    } finally {
      if (current === generation) play.disabled = false;
    }
  }
  play.addEventListener("click", playAudio, { signal });
  signal.addEventListener("abort", () => {
    audio.pause();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }, { once: true });
  if (automatic) void playAudio();
}

async function student(signal, doubt = false) {
  const lessons = await api("/api/lessons", { signal });
  if (!lessons.some(({ id }) => id === activeLesson)) activeLesson = lessons[0]?.id;
  const url = `/api/lessons/${activeLesson}`;
  const [lesson, history] = activeLesson ? await Promise.all([api(url, { signal }), api(`${url}/questions`, { signal })]) : [null, []];
  if (signal.aborted) return;
  screen.innerHTML = `<div class="layout student-layout"><div class="stack">
    ${lesson ? `<section class="card">${head(escape(lesson.title), `${escape(lesson.classLevel)} · ${escape(lesson.subject)}`, lesson.sample ? "Fictional sample" : "Published")}
      <p>${escape(lesson.summary || "Read the teacher’s transcript below.")}</p>
      <div class="concepts">${lesson.concepts.map((text) => `<span class="tag">${escape(text)}</span>`).join("")}</div>
      <details><summary>Read lesson transcript</summary><p class="transcript-content">${escape(lesson.transcript)}</p></details>
    </section>
    <section class="card">${head("Ask the lesson", "Ask about something your teacher covered. Your answer will include evidence from this lesson.")}
      ${recorderMarkup("30 seconds", "Speak your question in English")}
      <p class="record-note">Use a fictional question and avoid names or personal details.</p>
      <details id="text-alternative" ${capabilities.stt ? "" : "open"}><summary>Type a question instead</summary><p class="muted">You can also review a spoken question here before sending it.</p>
        <form id="question-form"><label class="field">Your question<textarea name="question" required maxlength="500" rows="2" placeholder="e.g. What is a denominator?"></textarea></label>
        <button class="btn primary actions" type="submit">${capabilities.gemini ? "Ask question" : "Find transcript excerpts"}</button></form>
      </details>
      <p id="student-status" class="status" role="status"></p><div id="current-answer"></div>
    </section>
    <section class="card">${head(capabilities.readOnly ? "Questions on this page" : "Question history")}<div id="history">${history.map((reply) => replyMarkup(reply, false)).join("") || `<p class="empty">${capabilities.readOnly ? "Earlier questions appear here until you leave this page." : "Questions you ask about this lesson appear here."}</p>`}</div></section>
    <section class="card" id="lesson-feedback"></section>` : '<section class="card"><h2>No lessons available</h2></section>'}
    </div><aside class="stack library"><section class="card">${head("Published lessons", "Choose a lesson to read or ask about.")}<div class="lesson-list lesson-path">${lessonButtons(lessons, activeLesson)}</div></section>
    <div class="hint"><h3>Follow the evidence</h3><p>Use the transcript excerpts under an answer to see what the teacher said.</p></div></aside></div>`;
  $(".library").addEventListener("click", (event) => {
    const button = event.target.closest("[data-lesson]");
    if (button && button.dataset.lesson !== activeLesson) { activeLesson = button.dataset.lesson; render(); }
  }, { signal });
  if (!lesson) return;
  if (!capabilities.readOnly) feedbackView($("#lesson-feedback"),lesson,{signal,capabilities,icon,recorderMarkup});
  else $("#lesson-feedback").hidden = true;
  if (doubt) $("#question-form").closest("section").scrollIntoView({ block: "start" });
  const form = $("#question-form");
  const question = $("[name=question]", form);
  attachRecorder($(".record-box", screen), {
    enabled: capabilities.stt, maxSeconds: 30, signal, icon,
    onTranscript(value) {
      $("#text-alternative").open = true;
      question.value = value.slice(0, 500);
      question.focus();
    },
  });
  const notices = $("#student-status");
  const currentAnswer = $("#current-answer");
  const historyPanel = $("#history");
  let lastReply;
  const playback = new AbortController();
  signal.addEventListener("abort", () => playback.abort(), { once: true });
  for (const [index, reply] of history.entries()) attachAudio(historyPanel.children[index], reply, signal);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const ask = $("button", form);
    ask.disabled = true;
    setStatus(notices, capabilities.gemini ? "Finding evidence and writing your answer…" : "Searching the lesson transcript…");
    try {
      const reply = await api(`${url}/questions`, { ...post("POST", { question: question.value }), signal });
      if (signal.aborted) return;
      if (lastReply) {
        currentAnswer.firstElementChild.removeAttribute("data-current");
        if ($(".empty", historyPanel)) historyPanel.replaceChildren();
        historyPanel.prepend(currentAnswer.firstElementChild);
      }
      currentAnswer.innerHTML = replyMarkup(reply, true);
      attachAudio(currentAnswer.firstElementChild, reply, playback.signal, true);
      lastReply = reply;
      setStatus(notices, "Answer ready.");
    } catch (error) {
      if (!signal.aborted) setStatus(notices, error.message, true);
    } finally { ask.disabled = false; }
  }, { signal });
}

async function render(moveFocus = true) {
  if (!account) return;
  activeView?.abort();
  stopPlayback();
  const { signal } = activeView = new AbortController();
  const key = location.hash.slice(1);
  const role = account.role;
  const [view, viewLabel, glyph] = navigation[role].find(([id]) => id === key) ?? navigation[role][0];
  const [label, title, description] = labels[role];
  $("#hero-kicker").textContent = `${label} workspace`;
  $("#hero-title").textContent = view === role ? title : viewLabel;
  $("#hero-icon").innerHTML = icon(glyph);
  $("#hero-description").textContent = description;
  document.querySelectorAll("[data-role]").forEach((link) => {
    if (link.dataset.role === view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  if (moveFocus) {
    $("#main").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  screen.innerHTML = '<p role="status">Loading workspace…</p>';
  try {
    capabilities ??= await api("/api/status", { signal });
    if (signal.aborted) return;
    updateMode();
    const context = { signal, account, capabilities, icon, recorderMarkup, go, query: videoQuery,
      onNarrated(card,id) { void narratedPlayer(card,id,context); } };
    if (view === "attendance") await attendanceView(screen,context);
    else if (view === "ncert") await ncertView(screen,context);
    else if (view === "teaching" || view === "my-teaching") await teachingView(screen,context);
    else if (view === "class-insights") await insightView(screen,context,true);
    else if (role === "officer") await insightView(screen,context);
    else if (view === "inbox") await familyView(screen,context,true);
    else if (role === "parent") await familyView(screen,context);
    else if (view === "manage-videos") {
      const view = await videoView(screen,context,true);
      if(!signal.aborted&&view)lessonGenerator(view.target,view.lessons,context);
    }
    else if (role === "teacher") await teacher(signal);
    else if (view === "student") await studentHome(screen,context);
    else if (view === "missed") await missedView(screen,context);
    else if (view === "videos") await videoView(screen,context);
    else if (view === "assessment") await assessmentView(screen, { signal, capabilities, icon, recorderMarkup, lessonId: activeLesson,
      openVideo(topic) { videoQuery = topic; location.hash = "#videos"; } });
    else if (view === "progress") await progressView(screen, signal);
    else if (role === "student") await student(signal,view==="doubt");
  } catch (error) {
    if (!signal.aborted) screen.innerHTML = `<p class="status" data-error role="alert">${escape(error.message)} Refresh to try again.</p>`;
  }
}

function go(view, lesson, topic) {
  if (lesson) activeLesson=lesson;
  if (topic !== undefined) videoQuery=topic;
  if(location.hash==="#" + view) void render(false);
  else location.hash=view;
}

$(".skip").addEventListener("click", (event) => { event.preventDefault(); $("#main").focus(); });
window.addEventListener("hashchange", () => render());
window.addEventListener("pagehide", () => { activeView?.abort(); stopPlayback(); });

function showLogin(message, moveFocus = false) {
  account = capabilities = activeLesson = selectedTeacher = undefined;
  videoQuery = "";
  $("#profile").open = false;
  activeView?.abort();
  stopPlayback();
  $(".shell").hidden = true;
  $(".skip").hidden = true;
  $("#login").hidden = false;
  loginScreen($("#login"), (user) => signedIn(user, true), { icon, message });
  if (moveFocus) $("#signin-heading").focus();
}
function signedIn(user, moveFocus = false) {
  account = user;
  $("#login").hidden = true;
  $("#login").replaceChildren();
  $(".shell").hidden = false;
  $(".skip").hidden = false;
  $("#profile-name").textContent = user.name;
  $("#profile-id").textContent = user.id;
  $("#role-nav").innerHTML = navigation[user.role].map(([id,label,glyph]) =>
    `<a href="#${id}" data-role="${id}">${icon(glyph)}${label}</a>`).join("");
  if (!navigation[user.role].some(([id]) => location.hash === "#" + id)) history.replaceState(null, "", "#" + user.role);
  void render(moveFocus);
}
$("#logout").addEventListener("click", async () => {
  try { await api("/api/logout", { method: "POST" }); showLogin("", true); }
  catch { $("#profile-name").textContent = "Could not sign out. Try again."; }
});
window.addEventListener("clearn-expired", () => showLogin("Your session ended. Please sign in again.", true));
api("/api/session").then(({ user }) => user ? signedIn(user) : showLogin()).catch(() => showLogin("Could not reach the server. Try signing in again."));
