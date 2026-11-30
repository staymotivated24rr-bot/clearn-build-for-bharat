import { api, attachRecorder, post, setStatus } from "./recorder.js";
import { escape, progressMarkup, revisionTopics } from "./learning-views.js";

const $ = (selector, root) => root.querySelector(selector);
const languages = { en: "English", te: "Telugu · తెలుగు", hi: "Hindi · हिन्दी" };
const options = (preferred, exclude) => Object.entries(languages).filter(([code]) => code !== exclude)
  .map(([code, label]) => `<option value="${code}" ${code === preferred ? "selected" : ""}>${label}</option>`).join("");

function messageMarkup(message, preferred, canTranslate, readOnly, reviewed = []) {
  const language = languages[message.language] || "Mixed languages";
  const source = `/api/messages/${encodeURIComponent(message.id)}`;
  return `<article class="reply" data-message="${escape(message.id)}">
    <div class="row"><strong>${escape(message.sender)} · ${escape(message.role)}</strong><span class="tag">${language}</span></div>
    <p lang="${languages[message.language] ? message.language : ""}">${escape(message.transcript)}</p>
    <small class="muted">${readOnly ? `Prerecorded original-language sample · ${language}` : "Original recording"}</small>
    <audio controls preload="none" src="${source}/audio" aria-label="${readOnly ? `Original-language sample audio · ${language}` : `${escape(message.sender)}’s original voice message`}"></audio>
    ${reviewed.map(({code,text,hasAudio})=>`<div class="translated-message actions">
      <strong>Reviewed sample translation · ${languages[code]}</strong><p lang="${code}">${escape(text)}</p>
      ${hasAudio ? `<small class="muted">Prerecorded translated sample · ${languages[code]}</small>
      <audio controls preload="none" src="${source}/translations/${code}/audio" aria-label="Translated sample audio · ${languages[code]}"></audio>` : ""}</div>`).join("")}
    ${!readOnly && (canTranslate || message.translations.length) ? `<div class="message-translation actions">
      <div class="row message-language"><label class="field">Translation language<select data-target>${options(preferred, message.language)}</select></label>
        <button type="button" class="btn" data-translate>Translate message</button></div>
      <p class="status" role="status" data-translation-status></p>
      <div class="translated-message" data-translation hidden>
        <strong>AI translation</strong><p data-translated-text></p>
        <button type="button" class="btn" data-generate-audio>Generate translated audio</button>
        <small class="muted" data-audio-label hidden>AI-translated audio</small>
        <audio controls preload="none" data-translated-audio aria-label="AI-translated audio" hidden></audio>
      </div></div>` : ""}</article>`;
}

function connectTranslation(element, message, capabilities, signal) {
  const target = $("[data-target]", element);
  if (!target) return;
  const translate = $("[data-translate]", element);
  const audioButton = $("[data-generate-audio]", element);
  const status = $("[data-translation-status]", element);
  const panel = $("[data-translation]", element);
  const text = $("[data-translated-text]", element);
  const audio = $("[data-translated-audio]", element);
  const audioLabel = $("[data-audio-label]", element);
  const saved = new Set(message.translations);
  const endpoint = () => `/api/messages/${message.id}/translations/${target.value}`;
  function reset() {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    audio.hidden = audioLabel.hidden = panel.hidden = true;
    translate.disabled = !capabilities.gemini && !saved.has(target.value);
    translate.textContent = saved.has(target.value) ? "View saved translation" : "Translate message";
    setStatus(status, translate.disabled ? "This translation needs a server API key." : "");
  }
  function showAudio() {
    audio.src = `${endpoint()}/audio`;
    audioLabel.textContent = `AI-translated audio · ${languages[target.value]}`;
    audio.setAttribute("aria-label", audioLabel.textContent);
    audio.hidden = audioLabel.hidden = false;
    audioButton.hidden = true;
  }
  target.addEventListener("change", reset, { signal });
  translate.addEventListener("click", async () => {
    const cached = saved.has(target.value);
    translate.disabled = target.disabled = true;
    panel.hidden = true;
    setStatus(status, cached ? "Opening saved translation…" : "Translating message…");
    try {
      const result = await api(endpoint(), { method: cached ? "GET" : "POST", signal });
      if (signal.aborted) return;
      saved.add(target.value);
      translate.textContent = "View saved translation";
      text.textContent = result.text;
      text.lang = target.value;
      panel.hidden = false;
      audioButton.hidden = result.hasAudio || !capabilities.tts;
      if (result.hasAudio) showAudio();
      setStatus(status, "Translation ready. Check important details against the original.");
    } catch (error) {
      if (!signal.aborted) setStatus(status, error.message, true);
    } finally { translate.disabled = target.disabled = false; }
  }, { signal });
  audioButton.addEventListener("click", async () => {
    audioButton.disabled = translate.disabled = target.disabled = true;
    setStatus(status, "Preparing AI-translated audio…");
    try {
      await api(`${endpoint()}/audio`, { method: "POST", signal });
      if (signal.aborted) return;
      showAudio();
      audio.focus();
      setStatus(status, "AI-translated audio ready to play.");
    } catch (error) {
      if (!signal.aborted) setStatus(status, error.message, true);
    } finally { audioButton.disabled = translate.disabled = target.disabled = false; }
  }, { signal });
  reset();
}

export async function familyView(root,{signal,capabilities,icon,recorderMarkup},teacher=false) {
  const [conversations,children,preference]=await Promise.all([api("/api/conversations",{signal}),teacher?[]:api("/api/parent",{signal}),
    capabilities.readOnly ? {language:"en"} : api("/api/message-preference",{signal})]);
  if(signal.aborted)return;
  let preferred = preference.language;
  root.innerHTML=`<div class="layout"><div class="stack">${children.map(child=>{
    const revision = revisionTopics(child.attempts);
    return `<section class="card"><h2>${escape(child.name)}’s learning</h2>
    <p class="muted">${escape(child.classes.join(", "))} · Fictional learner</p>
    ${capabilities.readOnly||!child.teachers.length?"":`<div class="row actions family-contact">${child.teachers.map(t=>`<button type="button" class="btn primary" data-child="${escape(child.id)}" data-teacher="${escape(t.id)}">${icon("mic")} Message ${escape(t.name)}</button>`).join("")}</div>`}
    <h3>Recent published lessons</h3><ul class="evidence-list">${child.lessons.map(l=>`<li>${escape(l.title)} · ${escape(l.subject)}</li>`).join("")||"<li>No published lessons.</li>"}</ul>
    <h3 class="actions">Missed lessons</h3>
    <ul class="evidence-list">${child.missed.map(l=>`<li>${escape(l.topic)} · ${l.actions} recorded learning actions · ${l.attempts} attempts${l.sample?" · Sample attendance":""}</li>`).join("")||"<li>No recorded absences.</li>"}</ul>
    ${revision.length?`<h3 class="actions">Topics to revisit</h3><ul class="evidence-list">${revision.map(topic=>`<li>${escape(topic)}</li>`).join("")}</ul>`:""}
    <details><summary>View conceptual assessment feedback</summary><p class="muted">Provisional learning indicators for discussion with the teacher.</p>${progressMarkup(child.attempts)}</details>
    </section>`;
  }).join("")}${!teacher&&!children.length?'<section class="card"><h2>Linked child</h2><p>No student is linked to this account.</p></section>':""}
    <section class="card" data-conversation><h2>${teacher?"Parent voice inbox":"Teacher messages"}</h2><p class="muted">${capabilities.readOnly?"Choose a conversation to read and listen.":"Choose a conversation to listen or reply."}</p></section>
    </div><aside class="card"><h2>Conversations</h2>
      ${capabilities.readOnly ? '<p class="muted">Fictional demo conversations. Original-language and translated samples use prerecorded synthetic voices.</p>' : `<form data-language-preference class="actions">
        <label class="field">Preferred message language<select>${options(preferred)}</select></label>
        <button type="submit" class="btn actions">Save preference</button><p class="status" role="status" data-language-status></p>
      </form>`}
      <div class="lesson-list" data-threads></div><p class="status" role="status" data-inbox-status></p></aside></div>`;
  const messagesBox=$("[data-conversation]",root);
  const threadList=$("[data-threads]",root);
  const status=$("[data-inbox-status]",root);
  const preferences=$("[data-language-preference]",root);
  preferences?.addEventListener("submit", async event => {
    event.preventDefault();
    const select = $("select",preferences);
    const button = $("button",preferences);
    const notice = $("[data-language-status]",preferences);
    select.disabled = button.disabled = true;
    try {
      preferred = (await api("/api/message-preference", {...post("PUT",{language:select.value}),signal})).language;
      setStatus(notice, "Saved for conversations you open next.");
    } catch (error) {
      if (!signal.aborted) setStatus(notice,error.message,true);
    } finally { select.disabled = button.disabled = false; }
  }, {signal});
  let threadScope;
  signal.addEventListener("abort",()=>threadScope?.abort(),{once:true});
  function draw(rows){
    threadList.innerHTML=rows.map(t=>`<button class="lesson-item" data-thread="${escape(t.id)}"><strong>${t.topic?escape(t.topic):`${escape(teacher?t.parent:t.teacher)} · ${escape(t.child)}`}</strong>
      <small>${t.topic?`${escape(teacher?t.parent:t.teacher)} · ${escape(t.child)} · `:""}${t.count} messages${t.resolvedAt?" · Resolved":""}</small></button>`).join("")||'<p class="empty">No conversations yet.</p>';
  }
  draw(conversations);
  async function refresh(){draw(await api("/api/conversations",{signal}));}
  async function open(id) {
    threadScope?.abort();
    threadScope=new AbortController();
    const current=threadScope.signal;
    setStatus(status,"Loading conversation…");
    try {
      const thread=await api("/api/conversations/"+id,{signal:current});
      const reviewed=capabilities.readOnly ? await Promise.all(thread.messages.map(message=>Promise.all(message.translations.map(async code=>({
        code,...await api(`/api/messages/${encodeURIComponent(message.id)}/translations/${code}`,{signal:current}),
      }))))) : [];
      if(current.aborted)return;
      setStatus(status);
      messagesBox.innerHTML=`<h2>${thread.topic?escape(thread.topic):`${escape(thread.child)}’s conversation`}</h2>
        <p class="muted">${escape(thread.parent)} and ${escape(thread.teacher)}${thread.topic?` · ${escape(thread.child)} · Fictional demonstration`:""}${thread.resolvedAt?" · Resolved":""}</p>
        ${capabilities.gemini && thread.messages.length ? '<p class="record-note">Translation sends the reviewed text to Gemini. Generating translated audio sends that translation to Cartesia.</p>' : ""}
        ${thread.messages.map((m,index)=>messageMarkup(m,preferred,capabilities.gemini,capabilities.readOnly,reviewed[index])).join("")||'<p class="empty">No voice messages yet.</p>'}
        ${thread.resolvedAt||capabilities.readOnly?"":`<label class="field actions">Recording language<select data-record-language>
          ${options(preferred)}<option value="mixed">Mixed languages · type transcript</option></select></label>
        <div class="actions">${recorderMarkup("45 seconds","Record a voice message")}</div>
        <p class="record-note">Record with consent. Transcribing sends the recording to Cartesia. You can also type the transcript and send it with the original audio.</p>
        <form class="actions"><label class="field">Review message transcript<textarea maxlength="2000" rows="3" required></textarea></label>
        <button class="btn primary actions" disabled type="submit">Send voice message</button>
        ${teacher?'<button class="btn actions" data-resolve type="button">Mark resolved</button>':""}</form>
        <p class="status" role="status" data-message-status></p>`}`;
      current.addEventListener("abort",()=>messagesBox.querySelectorAll("audio").forEach(audio=>audio.pause()),{once:true});
      messagesBox.querySelectorAll("[data-message]").forEach((element,index) => connectTranslation(element,thread.messages[index],capabilities,current));
      if(thread.resolvedAt||capabilities.readOnly)return;
      const form=$("form",messagesBox);
      const text=$("textarea",form);
      const send=$('button[type="submit"]',form);
      const feedback=$("[data-message-status]",messagesBox);
      const language=$("[data-record-language]",messagesBox);
      const transcribe=$("[data-transcribe]",messagesBox);
      let recording;
      let sending=false, transcribing=false;
      const transcriptionPath=()=>capabilities.stt && language.value!=="mixed" ? `/api/conversations/${id}/transcribe/${language.value}` : null;
      const updateRecording=()=>{
        send.disabled=sending||transcribing||!recording||!text.value.trim();
        language.disabled=sending||transcribing;
        transcribe.hidden=!transcriptionPath();
        text.lang=language.value==="mixed" ? "" : language.value;
      };
      updateRecording();
      language.addEventListener("change",updateRecording,{signal:current});
      text.addEventListener("input",updateRecording,{signal:current});
      attachRecorder($(".record-box",messagesBox),{enabled:true,maxSeconds:45,signal:current,icon,transcriptionPath,
        onRecording(clip){
          if (!clip) text.value="";
          recording=clip;
          updateRecording();
        },
        onTranscript(value){text.value=value.slice(0,2000);updateRecording();text.focus();},
        onTranscribing(active){transcribing=active;updateRecording();},
      });
      form.addEventListener("submit",async event=>{
        event.preventDefault();if(!recording||sending||transcribing)return;
        sending=true;updateRecording();
        const payload=new FormData();
        payload.append("audio",recording,"message");
        payload.append("transcript",text.value);
        payload.append("language",language.value);
        try{await api(`/api/conversations/${id}/messages`,{method:"POST",body:payload,signal:current});await open(id);await refresh();}
        catch(error){if(!current.aborted){setStatus(feedback,error.message,true);sending=false;updateRecording();}}
      },{signal:current});
      $("[data-resolve]",form)?.addEventListener("click",async ()=>{
        try{await api(`/api/conversations/${id}/resolve`,{method:"POST",signal:current});await open(id);await refresh();}
        catch(error){if(!current.aborted)setStatus(feedback,error.message,true);}
      },{signal:current});
    }catch(error){if(!current.aborted)setStatus(status,error.message,true);}
  }
  root.addEventListener("click",async event=>{
    const button=event.target.closest("[data-thread],[data-child]");
    if(!button)return;
    if(button.dataset.thread)return open(button.dataset.thread);
    button.disabled=true;
    try {
      const created=await api("/api/conversations",{...post("POST",{student:button.dataset.child,teacher:button.dataset.teacher}),signal});
      await open(created.id);await refresh();
    }catch(error){if(!signal.aborted)setStatus(status,error.message,true);}
    finally{button.disabled=false;}
  },{signal});
}
