import { api, attachRecorder, post, setStatus } from "./recorder.js";
import { escape, progressMarkup, revisionTopics } from "./learning-views.js";

const $ = (selector, root) => root.querySelector(selector);

export async function familyView(root,{signal,capabilities,icon,recorderMarkup},teacher=false) {
  const [conversations,children]=await Promise.all([api("/api/conversations",{signal}),teacher?[]:api("/api/parent",{signal})]);
  if(signal.aborted)return;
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
    <section class="card" data-conversation><h2>${teacher?"Parent voice inbox":"Teacher messages"}</h2><p class="muted">Choose a conversation to listen or reply.</p></section>
    </div><aside class="card"><h2>Conversations</h2><p class="muted">Audio comes from the sender’s recording.</p><div class="lesson-list" data-threads></div><p class="status" role="status" data-inbox-status></p></aside></div>`;
  const messagesBox=$("[data-conversation]",root);
  const threadList=$("[data-threads]",root);
  const status=$("[data-inbox-status]",root);
  let threadScope;
  signal.addEventListener("abort",()=>threadScope?.abort(),{once:true});
  function draw(rows){
    threadList.innerHTML=rows.map(t=>`<button class="lesson-item" data-thread="${escape(t.id)}"><strong>${escape(teacher?t.parent:t.teacher)} · ${escape(t.child)}</strong>
      <small>${t.count} messages${t.resolvedAt?" · Resolved":""}</small></button>`).join("")||'<p class="empty">No conversations yet.</p>';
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
      if(current.aborted)return;
      setStatus(status);
      messagesBox.innerHTML=`<h2>${escape(thread.child)}’s conversation</h2>
        <p class="muted">${escape(thread.parent)} and ${escape(thread.teacher)}${thread.resolvedAt?" · Resolved":""}</p>
        ${thread.messages.map(m=>`<article class="reply"><strong>${escape(m.sender)} · ${escape(m.role)}</strong>
          <p>${escape(m.transcript)}</p><audio controls preload="none" src="/api/messages/${escape(m.id)}/audio" aria-label="${escape(m.sender)}’s voice message"></audio></article>`).join("")||'<p class="empty">No voice messages yet.</p>'}
        ${thread.resolvedAt?"":`<div class="actions">${recorderMarkup("45 seconds","Record a voice message")}</div>
        <p class="record-note">Record with consent. The reviewed transcript and your original recording are saved for this conversation.</p>
        <form class="actions"><label class="field">Review message transcript<textarea maxlength="2000" rows="3" required></textarea></label>
        <button class="btn primary actions" disabled type="submit">Send voice message</button>
        ${teacher?'<button class="btn actions" data-resolve type="button">Mark resolved</button>':""}</form>
        <p class="status" role="status" data-message-status></p>`}`;
      current.addEventListener("abort",()=>messagesBox.querySelectorAll("audio").forEach(audio=>audio.pause()),{once:true});
      if(thread.resolvedAt)return;
      const form=$("form",messagesBox);
      const text=$("textarea",form);
      const send=$('button[type="submit"]',form);
      const feedback=$("[data-message-status]",messagesBox);
      let recording;
      attachRecorder($(".record-box",messagesBox),{enabled:capabilities.stt,maxSeconds:45,signal:current,icon,onTranscript(value,clip){
        recording=clip;text.value=value.slice(0,2000);send.disabled=false;text.focus();
      }});
      form.addEventListener("submit",async event=>{
        event.preventDefault();if(!recording)return;
        send.disabled=true;
        const payload=new FormData();
        payload.append("audio",recording,"message");
        payload.append("transcript",text.value);
        try{await api(`/api/conversations/${id}/messages`,{method:"POST",body:payload,signal:current});await open(id);await refresh();}
        catch(error){if(!current.aborted){setStatus(feedback,error.message,true);send.disabled=false;}}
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
