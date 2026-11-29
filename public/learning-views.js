import { api, attachRecorder, post, setStatus } from "./recorder.js";

export function escape(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
const $ = (selector, container) => container.querySelector(selector);
const empty = (message) => `<p class="empty">${message}</p>`;
const byLesson = (lessons, selected) => lessons.map((lesson) =>
  `<option value="${escape(lesson.id)}" ${selected === lesson.id ? "selected" : ""}>${escape(lesson.title)}</option>`).join("");
const quotes = (items) => items.map((item) => `<blockquote>${escape(item.text)}</blockquote>`).join("");

export function revisionTopics(attempts) {
  return [...new Set(attempts.filter(({ result }) =>
    ["Partially demonstrated", "Not yet demonstrated"].includes(result.level)).map(({ concept }) => concept))].slice(0, 4);
}

export function progressMarkup(attempts) {
  if (!attempts.length) return empty("No assessment attempts yet.");
  return attempts.map((attempt) => `<article class="reply"><span class="tag" data-level="${escape(attempt.result.level)}">${escape(attempt.result.level)}</span>
    <h3>${escape(attempt.title || attempt.concept)}</h3><p>${escape(attempt.question || attempt.concept)}</p>
    <p>${escape(attempt.result.explanation)}</p><p>${escape(attempt.result.feedback)}</p><p><strong>Review</strong> ${escape(attempt.result.revision)}</p>
    <details><summary>See evidence and response</summary>
    <p>${escape(attempt.response)}</p>${quotes(attempt.evidence)}</details></article>`).join("");
}

export async function progressView(root, signal) {
  const attempts = await api("/api/progress", { signal });
  if (!signal.aborted) root.innerHTML = `<div class="layout"><section class="card"><h2>My learning progress</h2>
    <p class="muted">AI feedback is a provisional learning indicator. Your teacher can help interpret it.</p>
    ${progressMarkup(attempts)}</section></div>`;
}

export async function assessmentView(root, { signal, capabilities, recorderMarkup, icon, lessonId, openVideo }) {
  const lessons = await api("/api/lessons", { signal });
  if (signal.aborted) return;
  root.innerHTML = `<div class="layout"><section class="card"><h2>Test my understanding</h2>
    <p>Answer three questions about one lesson. You can speak first and correct the transcript before sending it.</p>
    <p class="muted">AI feedback is a provisional learning indicator. It is not an official grade.</p>
    ${lessons.length ? `<label class="field">Choose a lesson<select>${byLesson(lessons, lessonId)}</select></label>
    <button class="btn primary actions" type="button" data-prepare ${capabilities.gemini ? "" : "disabled"}>Prepare questions</button>` : empty("Published lessons will appear here.")}
    ${!capabilities.gemini ? empty("Live assessment and feedback need a Gemini API key.") : ""}
    <p role="status" class="status" data-status></p><div data-question></div></section></div>`;
  const prepare = $("[data-prepare]", root);
  if (!prepare) return;
  const select = $("select", root);
  const warning = $("[data-status]", root);
  const box = $("[data-question]", root);
  let cardScope;
  signal.addEventListener("abort", () => cardScope?.abort(), { once: true });
  select.addEventListener("change", () => { cardScope?.abort(); box.replaceChildren(); setStatus(warning); });
  prepare.addEventListener("click", async () => {
    cardScope?.abort();
    box.replaceChildren();
    prepare.disabled = select.disabled = true;
    setStatus(warning, "Preparing three questions from your lesson…");
    try {
      const id = select.value;
      const items = await api(`/api/assessments/${id}`, { method: "POST", signal });
      if (!signal.aborted) {
        setStatus(warning);
        showItem(id, items, 0);
      }
    } catch (error) { if (!signal.aborted) setStatus(warning, error.message, true); }
    finally { prepare.disabled = select.disabled = false; }
  });

  function showItem(id, items, index) {
    cardScope?.abort();
    cardScope = new AbortController();
    const cardSignal = cardScope.signal;
    const item = items[index];
    box.innerHTML = `<article class="reply assessment-question"><span class="tag">Question ${index + 1} of ${items.length} · ${escape(item.kind)}</span>
      <progress class="lesson-progress" value="${index + 1}" max="${items.length}" aria-label="Current assessment question"></progress>
      <h3>${escape(item.prompt)}</h3>
      ${capabilities.tts ? '<button class="btn" type="button" data-speak>Listen to question</button><audio data-prompt controls hidden></audio>' : empty("Question narration needs Cartesia. Read the prompt above.")}
      <div class="actions">${recorderMarkup("45 seconds", "Answer in your own words")}</div>
      <form class="actions"><label class="field">Review or type your answer<textarea rows="3" maxlength="1400" required></textarea></label>
        <button class="btn primary actions" type="submit">Check understanding</button></form>
      <p class="status" role="status" data-result-status></p><div data-result></div></article>`;
    const form = $("form", box);
    const response = $("textarea", box);
    const resultStatus = $("[data-result-status]", box);
    const speak = $("[data-speak]", box);
    const record = $(".record-box", box);
    attachRecorder(record, { enabled: capabilities.stt, maxSeconds: 45, signal: cardSignal, icon,
      onTranscript(text) { response.value = text.slice(0,1400); response.focus(); } });
    let audioUrl;
    const audio = $("[data-prompt]", box);
    cardSignal.addEventListener("abort", () => { audio?.pause(); if (audioUrl) URL.revokeObjectURL(audioUrl); });
    speak?.addEventListener("click", async () => {
      speak.disabled = true;
      try {
        if (!audioUrl) {
          setStatus(resultStatus, "Preparing the spoken question…");
          const wav = await api(`/api/assessments/${id}/${index}/audio`, { method: "POST", signal: cardSignal });
          if (cardSignal.aborted) return;
          audioUrl = URL.createObjectURL(wav);
          audio.src = audioUrl;
          audio.hidden = false;
        }
        audio.currentTime = 0;
        await audio.play().catch(() => {});
        setStatus(resultStatus);
      } catch (error) { if (!cardSignal.aborted) setStatus(resultStatus, error.message, true); }
      finally { speak.disabled = false; }
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = $("button", form);
      button.disabled = true;
      setStatus(resultStatus, "Checking the ideas in your reviewed answer…");
      try {
        const reply = await api(`/api/assessments/${id}/${index}/attempt`,
          { ...post("POST", { response: response.value }), signal: cardSignal });
        if (cardSignal.aborted) return;
        setStatus(resultStatus, "Attempt saved.");
        const result = $("[data-result]", box);
        result.innerHTML = progressMarkup([reply]) + `<div class="row actions"><button type="button" class="btn" data-retry>Retry question</button>
          <button type="button" class="btn" data-revise>Find related videos</button>
          ${index + 1 < items.length ? '<button type="button" class="btn primary" data-next>Next question</button>' : '<a href="#progress" class="btn primary">See my progress</a>'}</div>`;
        button.hidden = true;
        $("[data-retry]", result).onclick = () => showItem(id, items, index);
        $("[data-revise]", result).onclick = () => openVideo(lessons.find(({ id: key }) => key === id)?.topic || item.concept);
        const next = $("[data-next]", result);
        if (next) next.onclick = () => showItem(id, items, index + 1);
      } catch (error) { if (!cardSignal.aborted) setStatus(resultStatus, error.message, true); }
      finally { button.disabled = false; }
    });
  }
}
