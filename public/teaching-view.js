import { api, attachRecorder, post, setStatus } from "./recorder.js";
import { escape } from "./learning-views.js";

const labels = { clarity:"Conceptual clarity", coverage:"Syllabus coverage", language:"English usage",
  examples:"Real-world examples", understanding:"Student understanding", structure:"Lesson structure" };
const language = {en:"English",te:"Telugu",hi:"Hindi",other:"Other teacher language",student:"Student speech",noise:"Silence or noise",uncertain:"Uncertain"};
const $ = (selector,root) => root.querySelector(selector);
const select = (values,chosen) => values.map(value=>`<option ${value===chosen?"selected":""}>${escape(value)}</option>`).join("");
const format = value => value==null?"Insufficient evidence":`${value}/10`;
const list = (items,fn,empty="No evidence available.") => items.length?`<ul class="evidence-list">${items.map(item=>`<li>${fn(item)}</li>`).join("")}</ul>`:`<p class="empty">${empty}</p>`;
const meter = (label,n,max) => `<div class="outcome-label"><span>${escape(label)}</span><strong>${n} / ${max}</strong></div>
  <meter class="outcome-meter" min="0" max="${max}" value="${n}" aria-label="${escape(label)}">${n}</meter>`;
const action = (name,value,text) => `<button type="button" class="btn" data-ti-action="${name}" value="${escape(value)}">${text}</button>`;

function distribution(value) {
  return `<p>${value.english==null?"Insufficient evidence":`${value.english}% English`} · ${escape(value.confidence)}</p>
    <p class="muted">${value.analysed}s reviewed audio · ${value.teacher}s classified teacher speech · ${value.coverage}% evidence coverage · ${value.uncertain}s uncertain or unlabelled · ${value.excluded}s excluded · ${value.unreviewed} clips awaiting review</p>
    ${value.english!=null?Object.entries(value.seconds).map(([code,seconds])=>meter(language[code],Math.round(100*seconds/value.teacher),100)).join(""):""}`;
}

function reportsMarkup(board,officer) {
  return list(board.reports,report=>`<details ${board.reports.length===1?"open":""}><summary>${escape(report.name)} · ${format(report.overall)}</summary>
    <p class="muted">${escape(board.scope.classLevel)} · ${escape(board.scope.subject)} · ${escape(board.scope.from)} to ${escape(board.scope.to)}</p>
    <p>${report.eligible} eligible lessons · ${report.analysed} fully analysed · ${report.reviewed?"Current evidence inspected by an officer":"Awaiting human review"}</p>
    <h3>Performance factors</h3>${Object.entries(labels).map(([id,label])=>report.rated[id]==null?`<p>${label} · Insufficient evidence</p>`:meter(`${label} · ${report.weights[id].toFixed(1)}% weight`,report.rated[id],10)).join("")}
    <p class="muted">Language targets are proposed school policies. Educational exceptions are excluded from the target calculation. No rating drives employment actions.</p>
    <h3>Language Analysis</h3>${distribution(report.language)}
    <h3>Syllabus Coverage</h3><p>${report.full} fully evidenced · ${report.partial} partially evidenced · ${report.coverage.length} scheduled concepts</p>
    ${report.coverage.length?meter("Full cue matches",report.full,report.coverage.length):""}
    ${list(report.coverage,concept=>`<strong>${escape(concept.concept)}</strong> · ${escape(concept.status)}<p class="muted">${escape(concept.chapter)} / ${escape(concept.topic)} · ${escape(concept.scheduled)}</p>
      ${concept.furtherExplanation?`<p>Follow up on this concept. ${escape(concept.followup)}</p>`:""}
      ${concept.evidence.length?`<details><summary>Exact transcript excerpts</summary>${list(concept.evidence,item=>`<strong>${escape(item.title)}</strong><blockquote>${escape(item.quote)}</blockquote>`)}</details>`:""}`)}
    <p class="muted">Coverage checks scheduled evidence cues. Gaps can reflect incomplete transcripts. Confirm teaching and understanding separately.</p>
    <h3>Student understanding</h3><p>${report.student.count} current indicators from ${report.student.learners} learners across ${report.student.lessons} lessons.</p>
    <p class="muted">Attendance, prior knowledge and participation vary. These indicators do not establish teacher impact.</p>
    <h3>Strengths and teaching support</h3>
    ${list(Object.entries(report.rated).filter(([,value])=>value!=null&&(value>=8||value<6)),([factor,value])=>`${labels[factor]} · ${value>=8?"Review examples to share as a strength":"Review the evidence and agree on a supportive next step"}`)}
    <h3>Lesson trends and supporting evidence</h3>${list(report.lessons,lesson=>`<strong>${escape(lesson.date)} · ${escape(lesson.title)}</strong>
      <p>${lesson.marked.length} rubric observations · ${lesson.language?.english==null?"Language evidence pending":`${lesson.language.english}% English`}</p>
      ${lesson.audio?.exception?`<p>Educational exception · ${escape(lesson.audio.exception)}</p>`:""}
      <div class="row">${action("lesson",lesson.id,"Inspect lesson evidence")}</div>`)}
    <h3>Context and review history</h3>${list(report.history,item=>`${escape(item.action)} · ${escape(item.at.slice(0,10))}${item.action==="Reviewed"?"":`<p>${escape(item.detail)}</p>`}`)}
    ${board.demo?"":officer?`<form data-ti-form="review" data-teacher="${escape(report.id)}" data-basis="${escape(report.basis)}" class="actions">
      <label><input type="checkbox" name="confirmed" required> I inspected the current evidence and its limitations</label>
      <button class="btn actions" type="submit">Record human review</button></form>`:
      `<form data-ti-form="context" data-teacher="${escape(report.id)}" class="actions"><label class="field">Context or review request<textarea name="note" required maxlength="1000" rows="3"></textarea></label>
      <div class="row actions"><button class="btn" name="action" value="Context added" type="submit">Save context</button><button class="btn" name="action" value="Review requested" type="submit">Request human review</button></div></form>`}
    </details>`,"No published teacher lessons match these filters.");
}

function classify(value) {
  return value>=9?"Exceptional":value>=8?"Strong performance":value>=6?"Satisfactory":value>=4?"Improvement recommended":"Priority human review";
}

export async function teachingView(root,{account,signal,capabilities,icon,recorderMarkup}) {
  const officer=account.role==="officer";
  const calendar=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kolkata"});
  const date=days=>calendar.format(new Date(Date.now()-days*86_400_000));
  let scope,board,rankingFactor="overall",openLesson;
  root.innerHTML=`<div class="stack"><section class="card"><h2>${officer?"Teaching Intelligence":"Personal teaching report"}</h2>
    <p class="muted">Private, provisional evidence for academic support. Compare only sufficiently similar reports after human review.</p>
    <a class="btn" href="#ncert">Open NCERT lesson evaluations</a>
    <form class="form-grid" data-ti-form="scope"><label class="field">Class<select name="classLevel">${select(account.classes,account.classes.includes("Class 6")?"Class 6":account.classes[0])}</select></label>
      <label class="field">Subject<select name="subject">${select(capabilities.subjects,"Mathematics")}</select></label>
      <label class="field">From<input type="date" name="from" value="${date(60)}" required></label><label class="field">To<input type="date" name="to" value="${date(0)}" required></label>
      <button class="btn primary" type="submit">Load evidence</button></form><p role="status" class="status" data-ti-status></p></section>
    <section class="card" data-ti-report><p role="status">Loading evidence…</p></section>
    <section class="card" data-ti-lesson hidden></section>
    <div data-ti-controls class="stack"></div>
    ${officer?`<section class="card"><h2>Ask about teaching evidence</h2>
      ${capabilities.stt?recorderMarkup("30 seconds","Ask an authorised teaching question"):""}
      <form class="actions" data-ti-form="query"><label class="field">Teaching question<input name="query" required maxlength="350" placeholder="Which teachers meet our English target?"></label>
        <button class="btn primary actions" type="submit">Find teaching evidence</button></form><div data-ti-answer aria-live="polite"></div></section>`:""}</div>`;
  const status=$("[data-ti-status]",root), scopeForm=$("[data-ti-form=scope]",root), detail=$("[data-ti-lesson]",root);
  function renderRankings() {
    const container=$("[data-ti-rankings]",root);
    if (!container) return;
    const score=item=>rankingFactor==="overall"?item.overall:item.rated[rankingFactor];
    const rows=board.reports.filter(item=>board.rankings.includes(item.id)&&score(item)!=null).sort((a,b)=>score(b)-score(a));
    container.innerHTML=`${rows.length>=2?`<table class="teaching-comparison"><caption>Eligible provisional comparisons</caption>
      <thead><tr><th scope="col">Teacher</th><th scope="col">Rating</th><th scope="col">Evidence</th></tr></thead>
      <tbody>${rows.map(item=>`<tr><th scope="row">${escape(item.name)}</th><td>${format(score(item))}<small>${classify(score(item))}</small></td>
      <td>${item.analysed} lessons<small>${escape(item.language.confidence)} · ${item.reviewed?"Officer inspected":"Provisional"}</small></td></tr>`).join("")}</tbody></table>`:'<p class="empty">Insufficient comparable evidence for this selection.</p>'}
      ${list(board.reports.filter(item=>rows.length<2||!rows.includes(item)),item=>`${escape(item.name)} · Unranked · ${item.analysed} analysed lessons`,"")}`;
  }
  function renderBoard() {
    $("[data-ti-report]",root).innerHTML=`<h2>${officer?"Individual Teacher Reports":"My Teaching Evidence"}</h2>
      ${board.demo?'<p class="record-note">Fictional demonstration. Language intervals and rubric inputs are synthetic. The dashboard calculates results from those inputs.</p>':""}
      ${board.truncated?'<p>Choose a shorter period to review all lessons and enable comparable ratings.</p>':""}
      <details><summary>How ratings are calculated</summary><p>Rubric factors use their supported checks and evidenced concerns. Coverage uses scheduled concepts. English uses classified teacher-speech duration. Student understanding uses the latest rated responses. CLEARN weights the available factors and withholds the overall rating when required evidence is missing.</p></details>
      ${reportsMarkup(board,officer)}`;
    $("[data-ti-controls]",root).innerHTML=`${officer?`<section class="card"><h2>Teacher Rankings</h2>
      <p class="muted">Private comparison within this class, subject and period. At least five fully analysed lessons and comparable coverage are required.</p>
      <label class="field">Comparison factor<select data-ti-ranking><option value="overall">Overall</option>${Object.entries(labels).map(([id,label])=>`<option value="${id}">${label}</option>`).join("")}</select></label>
      <div data-ti-rankings></div></section><section class="card"><h2>Notifications</h2>
      ${list(board.notifications,item=>`<strong>${escape(item.category)} · ${escape(item.teacher)}</strong> <span class="tag">${escape(item.status)}</span>
        <p>${escape(item.reason)}</p><p class="muted">${escape(item.scope.classLevel)} · ${escape(item.scope.subject)} · ${escape(item.scope.from)} to ${escape(item.scope.to)} · ${item.eligible} lessons · ${escape(item.confidence)}</p>
        ${list(item.evidence,note=>`<strong>${escape(note.title)}</strong><blockquote>${escape(note.quote)}</blockquote>`,"Review the report and scheduled plan for context.")}
        <p>${escape(item.recommendation)}</p>${board.demo?"":`<form data-ti-form="alert" data-id="${escape(item.id)}" class="row"><label class="field">Notification action<select name="status">${select(["Acknowledged","Investigating","Resolved","Dismissed"],item.status)}</select></label><button class="btn" type="submit">Update notification</button></form>`}`,"No repeated observations meet notification thresholds.")}</section>`:""}
      ${officer?`<section class="card"><h2>English Usage Policy</h2><p>Proposed school policy · ${board.policy.enabled?`Enabled at ${board.policy.target}%`:"Disabled"} · rubric ${escape(board.version)}.</p>
      ${board.demo?"":`<form class="form-grid" data-ti-form="policy"><label><input type="checkbox" name="enabled" ${board.policy.enabled?"checked":""}> Enable English usage policy</label>
      <label class="field">English target (%)<input type="number" min="1" max="100" name="target" value="${board.policy.target}" required></label>
      ${Object.entries(board.policy.weights).map(([id,value])=>`<label class="field">${labels[id]} weight (%)<input type="number" step="0.01" min="0" max="100" name="${id}" value="${value}" required></label>`).join("")}
      <button type="submit" class="btn primary">Save school policy</button></form>`}</section>`:""}
      <section class="card"><h2>Scheduled Curriculum</h2><p class="muted">Local evidence plan. Demonstration entries are illustrative.</p>
      ${list(board.plans,plan=>`<strong>${escape(plan.concept)}</strong> · ${escape(plan.scheduled)}<p>${escape(plan.chapter)} / ${escape(plan.topic)} · ${escape(plan.terms.join(", "))}</p>`,"No concepts scheduled for these dates.")}
      ${board.demo?"":`<form class="form-grid actions" data-ti-form="plan">${[["chapter","Chapter"],["topic","Topic"],["concept","Planned concept"],["scheduled","Expected teaching date"],["terms","Evidence cues (comma separated)"],["followup","Further explanation note (optional)"]].map(([id,label])=>`<label class="field">${label}<input type="${id==="scheduled"?"date":"text"}" name="${id}" maxlength="${id==="terms"?350:id==="followup"?300:100}" ${id==="followup"?"":"required"}></label>`).join("")}<button class="btn primary" type="submit">Save planned concept</button></form>`}</section>`;
    const filter=$("[data-ti-ranking]",root);
    if (filter) filter.value=rankingFactor;
    renderRankings();
  }
  async function load() {
    scope=Object.fromEntries(new FormData(scopeForm));
    board=await api(`/api/teaching/dashboard?${new URLSearchParams(scope)}`,{signal});
    if (!signal.aborted) renderBoard();
  }
  async function showLesson(id,focus=false) {
    const lesson=await api(`/api/teaching/lessons/${id}`,{signal});
    if(signal.aborted)return;
    openLesson={id,version:lesson.version,audioVersion:lesson.audio?.version};
    detail.hidden=false;
    detail.innerHTML=`<div class="row"><h2 tabindex="-1">Lesson evidence</h2>${action("close",id,"Close evidence")}</div>
      <p role="status" class="status" data-ti-lesson-status></p>
      ${lesson.corrected?`<details><summary>Original published transcript</summary><blockquote>${escape(lesson.original)}</blockquote></details>`:""}
      <details open><summary>${lesson.corrected?"Corrected report transcript":"Published transcript"}</summary><blockquote>${escape(lesson.transcript)}</blockquote></details>
      <details><summary>Validated rubric observations</summary>${list(lesson.marks,mark=>`<strong>${escape(mark.check)} · ${mark.result==="met"?"Supported":"Concern"}</strong>
        <blockquote>${escape(mark.quote)}</blockquote><p>${escape(mark.reason)}</p>`)}</details>
      ${lesson.audio?.hasAudio?`<audio controls preload="none" aria-label="Original teacher recording" src="/api/teaching/lessons/${id}/audio"></audio>`:""}
      ${lesson.audio?`<details><summary>${lesson.audio.synthetic?"Synthetic intervals":"Annotated recording intervals"}</summary>
        ${list(lesson.audio.spans,span=>`${span.start}s–${span.end}s · ${language[span.kind]}`)}</details>`:""}
      ${board.demo?"":`${capabilities.gemini?action("analyse",id,"Suggest rubric observations"):"<p class=\"muted\">Rubric suggestions require configured Gemini access.</p>"}
      ${officer&&lesson.audio?.hasAudio?`<form data-ti-form="confirm-audio" class="stack actions"><label><input type="checkbox" name="confirmed" required> I listened and checked the timestamps</label>
        <label class="field">Educational exception (optional)<input name="exception" maxlength="400" value="${escape(lesson.audio.exception)}"></label><button class="btn" type="submit">Confirm audio review</button></form>`:""}
      ${!officer?`<form class="stack actions" data-ti-form="correction"><label class="field">Correct transcript for this report<textarea name="transcript" required maxlength="12000" rows="5">${escape(lesson.transcript)}</textarea></label>
      <p class="muted">Corrections invalidate older rubric observations. The student-facing published transcript is retained.</p><button class="btn" type="submit">Save report transcript</button></form>
      <form class="stack actions" data-ti-form="audio"><h3>Attach original teacher audio</h3><label class="field">Original WAV (up to two minutes)<input name="audio" type="file" accept="audio/wav,.wav" required></label>
      <label class="field">Reviewed intervals, one per line<textarea name="intervals" rows="4" maxlength="5000" placeholder="0,30,en" required></textarea></label>
      <p class="muted">Enter start seconds, end seconds and label. Use en, te, hi, other, student, noise, or uncertain. An officer must listen and confirm before measurement.</p>
      <label><input type="checkbox" name="consent" value="yes" required> I have recording consent and used fictional material</label><button type="submit" class="btn primary">Attach recording for review</button></form>`:""}`}
      ${list(lesson.audit,item=>`${escape(item.action)} · ${escape(item.at.slice(0,10))}`,"")}`;
    if(focus){$("h2",detail).focus({preventScroll:true});detail.scrollIntoView({block:"start"});}
  }
  const answer=$("[data-ti-answer]",root);
  const query=$("[data-ti-form=query]",root);
  const recorder=$(".record-box",root);
  if(recorder) attachRecorder(recorder,{enabled:capabilities.stt,maxSeconds:30,signal,icon,onTranscript(text){query.elements.query.value=text.slice(0,350);query.requestSubmit();}});
  root.addEventListener("change",event=>{
    if(event.target.matches("[data-ti-ranking]")){rankingFactor=event.target.value;renderRankings();}
  },{signal});
  root.addEventListener("click",async event=>{
    const button=event.target.closest("[data-ti-action]");
    if(!button)return;
    button.disabled=true;
    try {
      if(button.dataset.tiAction==="lesson") await showLesson(button.value,true);
      if(button.dataset.tiAction==="close") {detail.hidden=true;detail.innerHTML="";openLesson=undefined;}
      if(button.dataset.tiAction==="analyse") {
        setStatus($("[data-ti-lesson-status]",detail),"Checking rubric evidence…");
        await api(`/api/teaching/lessons/${button.value}/analyse`,{method:"POST",signal});await load();await showLesson(button.value);
        setStatus($("[data-ti-lesson-status]",detail),"Evidence-backed rubric suggestions are ready.");
      }
    }catch(error){if(!signal.aborted)setStatus($("[data-ti-lesson-status]",detail)??status,error.message,true);}
    finally{button.disabled=false;}
  },{signal});
  root.addEventListener("submit",async event=>{
    const form=event.target.closest("[data-ti-form]");if(!form)return;
    event.preventDefault();
    const button=event.submitter??$("button",form);
    if(button?.disabled)return;
    if(button)button.disabled=true;
    const type=form.dataset.tiForm;
    const formData=new FormData(form), values=Object.fromEntries(formData);
    const notice=detail.contains(form)?$("[data-ti-lesson-status]",detail):status;
    try {
      if(type==="scope"){detail.hidden=true;detail.innerHTML="";await load();}
      else if(type==="query"){
        const reply=await api("/api/teaching/query",{...post("POST",{...scope,query:values.query}),signal});
        answer.innerHTML=`<p>${escape(reply.answer)}</p>${list(reply.evidence,item=>escape(item),"")}`;
      } else if(type==="policy") {
        const weights=Object.fromEntries(Object.keys(labels).map(id=>[id,Number(values[id])]));
        await api("/api/teaching/policy",{...post("PUT",{enabled:values.enabled==="on",target:Number(values.target),weights}),signal});await load();
      } else if(type==="plan") {
        await api("/api/teaching/plan",{...post("PUT",{...scope,...values}),signal});form.reset();await load();
      } else if(type==="context"||type==="review") {
        await api("/api/teaching/review",{...post("POST",{...scope,teacher:form.dataset.teacher,action:type==="review"?"Reviewed":button.value,
          note:values.note,basis:form.dataset.basis,confirmed:values.confirmed==="on"}),signal});await load();
      } else if(type==="alert") {
        await api(`/api/teaching/notifications/${form.dataset.id}`,{...post("PUT",{status:values.status}),signal});await load();
      } else if(openLesson) {
        const {id,version,audioVersion}=openLesson;
        if(type==="audio") {
          const spans=values.intervals.trim().split(/\n/).map(line=>{
            const [start,end,kind]=line.split(",").map(value=>value.trim());
            return {start:start?Number(start):null,end:end?Number(end):null,kind};
          });
          formData.set("spans",JSON.stringify(spans));formData.delete("intervals");
          await api(`/api/teaching/lessons/${id}/audio`,{method:"POST",body:formData,signal});
        }else{
          const data=type==="correction"?{version,transcript:values.transcript}:{version:audioVersion,confirmed:values.confirmed==="on",exception:values.exception};
          await api(`/api/teaching/lessons/${id}/${type}`,{...post(type==="correction"?"PUT":"POST",data),signal});
        }
        await load();await showLesson(id);
      }
      setStatus(status,type==="query"||type==="scope"?"":"Saved.");
    } catch(error){if(!signal.aborted)setStatus(notice,error.message,true);}
    finally{if(button)button.disabled=false;}
  },{signal});
  await load();
}
