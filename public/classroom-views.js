import { api, attachRecorder, post, setStatus } from "./recorder.js";
import { escape, revisionTopics } from "./learning-views.js";

const $ = (selector, root) => root.querySelector(selector);
const options = (values) => values.map(value=>`<option>${escape(value)}</option>`).join("");
const lessonOptions = (lessons) => lessons.map(l=>`<option value="${escape(l.id)}">${escape(l.title)} · ${escape(l.classLevel)}</option>`).join("");
const empty = (text) => `<p class="empty">${text}</p>`;
const consent = '<p class="record-note">Use only fictional material and record with consent.</p>';

function lessonsList(lessons) {
  return lessons.map(l=>`<button type="button" class="lesson-item" data-open="${escape(l.id)}"><strong>${escape(l.title)}</strong>
    <small>${escape(l.subject)} · ${escape(l.topic)}${l.sample?" · Fictional sample":""}</small></button>`).join("");
}

export async function studentHome(root, ctx) {
  const { signal, account, capabilities, recorderMarkup, icon, go } = ctx;
  const [lessons,missed,attempts] = await Promise.all(["lessons","missed","progress"].map(key=>api("/api/"+key,{signal})));
  if (signal.aborted) return;
  const revision = revisionTopics(attempts);
  const missedLessons = missed.length === 1 ? "1 missed lesson" : `${missed.length} missed lessons`;
  const recentAttempts = attempts.length === 1 ? "1 recent assessment attempt" : `${attempts.length} recent assessment attempts`;
  root.innerHTML = `<div class="layout"><div class="stack"><section class="card"><h2>Welcome, ${escape(account.name)}</h2>
    <p class="muted">${escape(account.classes.join(", "))} · ${escape([...new Set(lessons.map(l=>l.subject))].join(", ") || "Classroom learning")}</p>
    <h3>What would you like to learn?</h3>${recorderMarkup("30 seconds","Ask for a lesson, video or practice")}${consent}
    <form class="row actions search-form"><label class="field">Search by topic<input name="query" maxlength="350" required placeholder="e.g. Show me a video on fractions"></label>
      <button class="btn primary" type="submit">Find resources</button></form><p class="status" role="status" data-explore-status></p><div data-results class="lesson-list"></div>
    </section><section class="card"><h2>Recently published</h2><div class="lesson-list lesson-path actions">${lessonsList(lessons.slice(0,5)) || empty("Your class’s lessons appear here.")}</div></section></div>
    <aside class="stack"><section class="card feature-card"><h2>Continue learning</h2><p>${missedLessons} · ${recentAttempts}</p>
    <div class="row"><a class="btn accent" href="#missed">Catch up</a><a class="btn" href="#progress">My progress</a></div></section>
    <section class="card"><h2>Concepts to revisit</h2>${revision.length?`<ul>${revision.map(item=>`<li>${escape(item)}</li>`).join("")}</ul>`:empty("Assessment feedback will suggest concepts here.")}</section></aside></div>`;
  const form = $("form",root);
  const results = $("[data-results]",root);
  const status = $("[data-explore-status]",root);
  attachRecorder($(".record-box",root), { enabled:capabilities.stt,maxSeconds:30,icon,signal,onTranscript(text) {
    form.elements.query.value = text.slice(0,350);
    form.requestSubmit();
  } });
  root.addEventListener("click", event=>{
    const item=event.target.closest("[data-open]");
    if (item) go(item.dataset.view || "lessons",item.dataset.open,item.dataset.topic);
  },{signal});
  form.addEventListener("submit", async event=>{
    event.preventDefault();
    const button=$("button",form);
    button.disabled=true;
    setStatus(status,"Searching your classroom records…");
    try {
      const data=await api("/api/explore",{...post("POST",{query:form.elements.query.value}),signal});
      if (signal.aborted) return;
      const { lessons: matches,resources,topics,intent }=data;
      results.replaceChildren();
      if (topics.length===1 && intent==="videos" && resources.length) return go("videos","",topics[0]);
      if (topics.length===1 && matches.length===1 && intent==="assessment") return go("assessment",matches[0].id);
      if (topics.length===1 && matches.length===1 && intent==="doubt") return go("doubt",matches[0].id);
      setStatus(status,topics.length>1?"Several topics match. Choose one below.":topics.length?"Choose how to continue.":"No published lesson or approved resource matched your request.");
      results.innerHTML=matches.map(l=>`<button class="lesson-item" data-open="${escape(l.id)}" data-view="${intent==="missed"?"doubt":intent==="videos"?"doubt":intent}"><strong>${escape(l.title)}</strong><small>${escape(l.topic)} · Open class lesson</small></button>`).join("")+
        resources.map(r=>`<button class="lesson-item" data-open="" data-view="videos" data-topic="${escape(r.topic)}"><strong>${escape(r.title)}</strong><small>Approved video resource</small></button>`).join("");
    } catch(error) { if(!signal.aborted) setStatus(status,error.message,true); }
    finally {button.disabled=false;}
  });
}

export async function missedView(root, {signal,go}) {
  const missed=await api("/api/missed",{signal});
  if(signal.aborted) return;
  root.innerHTML=`<div class="layout"><section class="card"><h2>Missed classes</h2><p class="muted">These lessons come from recorded attendance.</p>
    ${missed.map(l=>`<article class="reply"><h3>${escape(l.title)}</h3><p>${escape(l.subject)} · ${escape(l.date)} ${l.sample?"· Sample attendance":""}</p>
    <p>${l.actions} recorded learning actions · ${l.attempts} conceptual attempts</p><div class="row">
    <button class="btn" data-go="lessons" data-id="${escape(l.id)}">Read lesson</button>
    <button class="btn" data-go="videos" data-topic="${escape(l.topic)}">Find videos</button>
    <button class="btn" data-go="doubt" data-id="${escape(l.id)}">Ask for an explanation</button>
    <button class="btn" data-go="assessment" data-id="${escape(l.id)}">Check understanding</button></div></article>`).join("")||empty("No recorded absences for your published lessons.")}
    <a href="#lessons" class="btn actions">Choose a catch-up lesson manually</a></section></div>`;
  root.addEventListener("click",event=>{const button=event.target.closest("[data-go]");if(button)go(button.dataset.go,button.dataset.id,button.dataset.topic);},{signal});
}

export async function attendanceView(root,{signal,capabilities}) {
  const lessons=await api("/api/attendance",{signal});
  if(signal.aborted)return;
  root.innerHTML=`<div class="layout"><section class="card"><h2>Class attendance</h2>
    ${lessons.length?`<label class="field">Class session<select>${lessonOptions(lessons)}</select></label>`:empty("Publish a lesson to create its class session.")}
    <p class="status" role="status"></p><div data-roster></div></section></div>`;
  const select=$("select",root);
  if(!select)return;
  const box=$("[data-roster]",root);
  const status=$("[role=status]",root);
  const names={present:"Present",absent:"Absent",unknown:"Unmarked"};
  let request=0;
  async function load() {
    const target=select.value;
    const pending=++request;
    box.innerHTML=empty("Loading attendance…");
    try {
      const rows=await api("/api/attendance/"+target,{signal});
      if(signal.aborted||pending!==request)return;
      if(!rows.length) { box.innerHTML=empty("No students are assigned to this class session."); return; }
      const present=rows.filter(row=>row.status==="present").length;
      const absent=rows.filter(row=>row.status==="absent").length;
      const marked=present+absent;
      const totals=[["Total students",rows.length],["Present",present],["Absent",absent],["Unmarked",rows.length-marked],
        ["Attendance",marked?`${Math.round(100*present/marked)}%`:"Unavailable"]];
      box.innerHTML=`<dl class="ncert-scores" aria-label="Attendance totals">${totals.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join("")}</dl>
        ${marked?`<p class="muted">Attendance is based on ${marked} marked student${marked===1?"":"s"}.</p>`:empty("No attendance evidence has been recorded for this session.")}
        <div aria-label="Class roster">${rows.map(row=>{
          const name=escape(row.name), mark=escape(row.status);
          const detail=`<strong>${name}</strong><span class="tag" data-attendance-status="${mark}">${names[row.status]??"Unmarked"}</span>
            ${row.sample?'<span class="tag">Sample attendance</span>':""}`;
          return capabilities.readOnly?`<article class="reply row">${detail}</article>`:
            `<form class="reply row" data-student="${escape(row.id)}">${detail}<label class="field">Attendance for ${name}<select name="status">
            ${Object.entries(names).map(([value,label])=>`<option ${value===row.status?"selected":""} value="${value}">${label}</option>`).join("")}
            </select></label><button class="btn" type="submit">Save attendance</button></form>`;
        }).join("")}</div>`;
    } catch(error) {
      if(!signal.aborted&&pending===request) {box.innerHTML="";setStatus(status,error.message,true);}
    }
  }
  select.addEventListener("change",()=>{setStatus(status,"");void load();},{signal});
  box.addEventListener("submit",async event=>{
    event.preventDefault();
    const form=event.target;
    const button=$("button",form);
    const target=select.value;
    button.disabled=true;
    try {
      await api("/api/attendance/"+target,{...post("POST",{studentId:form.dataset.student,status:form.elements.status.value}),signal});
      if(signal.aborted||target!==select.value)return;
      setStatus(status,"Attendance saved.");
      await load();
    } catch(error) {if(!signal.aborted&&target===select.value)setStatus(status,error.message,true);}
    finally{button.disabled=false;}
  },{signal});
  await load();
}

function resourceCard(r, manage) {
  const poster = r.kind==="sample" ? `/media/${r.id==="demo-fractions"?"fractions":"water"}.png` : "";
  const media = r.kind==="sample" ? `/api/resources/${encodeURIComponent(r.id)}/media` : r.url;
  return `<article class="reply resource" data-resource="${escape(r.id)}">
    <span class="tag">${r.kind==="sample"?"Original prerecorded sample":r.kind==="narrated"?"AI-generated narrated lesson":"Teacher-submitted video"}${r.status==="pending"?" · Unreviewed":""}</span>
    <h3>${escape(r.title)}</h3><p class="muted">${escape(r.classLevel)} / ${escape(r.subject)} / ${escape(r.chapter)} / ${escape(r.topic)}</p>
    <p>${escape(r.description)}</p><p class="muted">${escape(r.source)}${r.duration?` · ${r.duration} sec`:""}</p>
    ${r.kind==="narrated"?`<button class="btn" data-narrated ${r.duration?"":"disabled"}>Open narrated lesson</button><div data-player></div>`:
      `<video controls preload="none" ${poster?`poster="${poster}"`:""} src="${escape(media)}" aria-label="${escape(r.title)}"></video>${r.kind==="external"?`<a href="${escape(media)}" target="_blank" rel="noopener noreferrer">Open source video if playback is blocked</a>`:""}`}
    <div class="row actions">${!manage&&r.lessonId?`<button class="btn" data-go="lessons" data-id="${escape(r.lessonId)}">Open related lesson</button>
      <button class="btn" data-go="assessment" data-id="${escape(r.lessonId)}">Practise this topic</button>`:""}
    ${manage&&r.kind!=="sample"?`${r.status==="pending"&&(r.kind!=="narrated"||r.duration)?'<button class="btn primary" data-review="approve">Approve for class</button>':""}<button class="btn" data-review="remove">Remove</button>`:""}</div>
    <p data-media-status class="status" role="status"></p></article>`;
}

export async function videoView(root, ctx, manage=false) {
  const {signal,capabilities,icon,go,query="",onNarrated} = ctx;
  const [resources,lessons]=await Promise.all([api("/api/resources",{signal}),api(manage?"/api/attendance":"/api/lessons",{signal})]);
  if(signal.aborted)return;
  const group=`<label class="field">Class<select name="classLevel" required>${options(capabilities.classes)}</select></label>
    <label class="field">Subject<select name="subject" required>${options(capabilities.subjects)}</select></label>`;
  root.innerHTML=`<div class="layout"><section class="card"><h2>${manage?"Manage video library":"Topic video library"}</h2>
    <p class="muted">${manage?"Review a resource before making it available to the class.":"Browse approved resources by class, subject and topic."}</p>
    <div class="form-grid"><label class="field">Class filter<select data-class><option value="">All assigned classes</option>${options(capabilities.classes)}</select></label>
    <label class="field">Subject filter<select data-subject><option value="">All subjects</option>${options(capabilities.subjects)}</select></label>
    <label class="field wide">Topic search<input data-search type="search" value="${escape(query)}"></label></div>
    ${!manage?`<details><summary>Search using your voice</summary>${ctx.recorderMarkup("30 seconds","Say the topic you need")}${consent}</details>`:""}
    <div data-resources></div><div data-suggestions></div></section>
    ${manage&&!capabilities.readOnly?`<section class="card"><h2>Add a permitted video</h2><form data-add class="form-grid actions">${group}
      ${[["title","Title",120],["chapter","Chapter",90],["topic","Topic",90],["description","Description",350],["source","Source attribution",160],["url","Direct HTTPS video URL",1400]].map(([name,label,max])=>`<label class="field wide">${label}<input name="${name}" maxlength="${max}" required></label>`).join("")}
      <label class="field wide">Related lesson (optional)<select name="lessonId"><option value="">None</option>${lessonOptions(lessons)}</select></label>
      <button class="btn primary" type="submit">Save for review</button></form><div data-generator></div><p class="status" role="status" data-manage-status></p></section>`:""}</div>`;
  const search=$("[data-search]",root);
  const box=$("[data-resources]",root);
  let stale=false;
  function draw(matches) {
    const needle=search.value.trim().toLowerCase();
    const className=$("[data-class]",root).value;
    const subject=$("[data-subject]",root).value;
    const visible=resources.filter(r=>(!className||r.classLevel===className)&&(!subject||r.subject===subject)&&
      (matches ? matches.includes(r.id) : !needle||`${r.title} ${r.chapter} ${r.topic}`.toLowerCase().includes(needle)));
    // Keep the current video paused when changing the displayed subset.
    box.querySelectorAll("video,audio").forEach(media=>media.pause());
    box.innerHTML=visible.map(r=>resourceCard(r,manage)).join("")||empty("No matching approved resources.");
    const related=lessons.filter(l=>needle&&`${l.topic} ${l.title}`.toLowerCase().includes(needle));
    $("[data-suggestions]",root).innerHTML=!visible.length&&!manage&&related.length
      ? `<div class="hint actions"><h3>Use the classroom source</h3><p>Ask for a grounded explanation from a related lesson.</p>
        ${related.map(l=>`<button class="btn actions" data-go="doubt" data-id="${escape(l.id)}">${escape(l.title)}</button>`).join("")}</div>`:"";
  }
  draw();
  search.addEventListener("input",()=>draw(),{signal});
  for(const filter of ["[data-class]","[data-subject]"])$(filter,root).addEventListener("change",()=>draw(),{signal});
  const recorder=$(".record-box",root);
  if(recorder)attachRecorder(recorder,{enabled:capabilities.stt,maxSeconds:30,icon,signal,async onTranscript(text){
    search.value=text;
    try {
      const data=await api("/api/explore",{...post("POST",{query:text.slice(0,350)}),signal});
      if(!signal.aborted){
        if(data.topics.length===1)search.value=data.topics[0];
        draw(data.resources.map(r=>r.id));
      }
    } catch { if(!signal.aborted)draw(); }
  }});
  root.addEventListener("ended",async event=>{
    const card=event.target.closest?.("[data-resource]");
    if(manage||capabilities.readOnly||!card||event.target.tagName!=="VIDEO")return;
    try{await api(`/api/resources/${card.dataset.resource}/watched`,{method:"POST",signal});
      setStatus($("[data-media-status]",card),"Watch activity saved.");}catch{}
  },{capture:true,signal});
  root.addEventListener("error",event=>{
    const card=event.target.closest?.("[data-resource]");
    if(card&&event.target.tagName==="VIDEO")setStatus($("[data-media-status]",card),"This video could not play. Try the source link if available.",true);
  },{capture:true,signal});
  root.addEventListener("click",async event=>{
    const button=event.target.closest("button");
    if(!button)return;
    if(button.dataset.go)return go(button.dataset.go,button.dataset.id);
    const card=button.closest("[data-resource]");
    if(!card)return;
    if(button.hasAttribute("data-narrated"))return onNarrated?.(card,card.dataset.resource);
    if(!button.dataset.review||stale)return;
    stale=true;button.disabled=true;
    try {
      await api(`/api/resources/${card.dataset.resource}/review`,{...post("POST",{approved:button.dataset.review==="approve"}),signal});
      go("manage-videos");
    }catch(error){if(!signal.aborted)setStatus($("[data-media-status]",card),error.message,true);}
    finally{stale=false;button.disabled=false;}
  },{signal});
  const add=$("[data-add]",root);
  add?.addEventListener("submit",async event=>{
    event.preventDefault();
    const status=$("[data-manage-status]",root);
    const button=$("button",add);
    button.disabled=true;
    try { await api("/api/resources",{...post("POST",Object.fromEntries(new FormData(add))),signal});go("manage-videos"); }
    catch(error){if(!signal.aborted)setStatus(status,error.message,true);}
    finally{button.disabled=false;}
  },{signal});
  return { lessons, target:$("[data-generator]",root) };
}
