import { api, attachRecorder, post, setStatus } from "./recorder.js";
import { escape } from "./learning-views.js";

const $ = (selector, root) => root.querySelector(selector);
const options = (names) => names.map(name=>`<option>${escape(name)}</option>`).join("");
const itemList = (items, render, fallback) => items.length
  ? `<ul class="evidence-list">${items.map(item=>`<li>${render(item)}</li>`).join("")}</ul>`
  : `<p class="empty">${fallback}</p>`;

export function feedbackView(root, lesson, {signal,capabilities,icon,recorderMarkup}) {
  root.innerHTML=`<h2>How did this lesson go?</h2><p class="muted">Share what helped or what still needs explaining. Teachers and officers see aggregate themes.</p>
    ${recorderMarkup("30 seconds","Share fictional lesson feedback")}
    <form class="actions"><label class="field">Review or type feedback<textarea maxlength="700" rows="3" required></textarea></label>
    <button class="btn primary actions" type="submit">Send feedback</button></form><p class="status" role="status" data-feedback-status></p>`;
  const form=$("form",root);
  const text=$("textarea",form);
  const status=$("[data-feedback-status]",root);
  attachRecorder($(".record-box",root),{enabled:capabilities.stt,maxSeconds:30,signal,icon,onTranscript(transcript){
    text.value=transcript.slice(0,700);text.focus();
  }});
  form.addEventListener("submit",async event=>{
    event.preventDefault();const button=$("button",form);button.disabled=true;
    try{const reply=await api(`/api/lessons/${lesson.id}/feedback`,{...post("POST",{text:text.value}),signal});
      setStatus(status,`Saved under “${reply.theme}”.`);form.reset();
    }catch(error){if(!signal.aborted)setStatus(status,error.message,true);}
    finally{button.disabled=false;}
  },{signal});
}

export async function insightView(root,{signal,account,capabilities,icon,recorderMarkup}, teacher=false) {
  const initial=await api("/api/insights",{signal});
  if(signal.aborted)return;
  root.innerHTML=`<div class="layout"><div class="stack"><section class="card">
    <h2>${teacher?"Ask about your classes":"Ask about your school"}</h2>
    <p>Ask which concepts need practice, what was taught this week, or who needs catch-up support.</p>
    ${recorderMarkup("30 seconds","Ask for evidence")}${'<p class="record-note">Use fictional data only.</p>'}
    <form data-query class="actions"><label class="field">Your question<input name="query" maxlength="350" required placeholder="Which concepts need support?"></label>
      <button class="btn primary actions" type="submit">Find evidence</button><button class="btn actions" type="button" data-reset>Clear filter</button></form>
    <p class="status" role="status" data-insight-status></p><p data-insight-answer class="result-summary"></p></section>
    <div data-detail class="stack"></div></div><aside class="stack"><div data-summary class="stack"></div>
    ${teacher||capabilities.readOnly?"":`<section class="card"><h2>Planned concepts</h2><p class="muted">The seeded plan is illustrative and does not claim curriculum alignment.</p>
      <form class="form-grid" data-plan><label class="field">Class<select name="classLevel">${options(account.classes)}</select></label>
      <label class="field">Subject<select name="subject">${options(capabilities.subjects)}</select></label>
      <label class="field wide">Concept<input name="concept" maxlength="100" required></label>
      <label class="field wide">Evidence terms, separated by commas<input name="keywords" maxlength="200" required></label>
      <button class="btn primary" type="submit">Save planned concept</button></form><p class="status" role="status" data-plan-status></p></section>`}
    </aside></div>`;
  function draw(data) {
    $("[data-insight-answer]",root).textContent=data.answer;
    $("[data-summary]",root).innerHTML=`<section class="card"><h2>${escape(data.school)}</h2>
      <p>${data.classes.length} authorised classes · ${data.lessons.length} published lessons in view</p>
      ${itemList(data.lessons,l=>`${escape(l.title)} <small>${escape(l.classLevel)} · ${escape(l.subject)}${l.sample?" · Sample":""}</small>`,"No published lessons in this selection.")}</section>
      <section class="card"><h2>Student feedback themes</h2>${itemList(data.themes,x=>`${escape(x.theme)} <strong>${x.count}</strong>`,"No feedback submitted for this selection.")}</section>`;
    $("[data-detail]",root).innerHTML=`<section class="card"><h2>Learning indicators</h2><p class="muted">Latest response per student, lesson and question. Provisional AI feedback for human review.</p>
      <p><strong>${data.indicatorCount} indicators</strong> from <strong>${data.learners} learners</strong></p>
      ${data.indicatorCount?itemList(Object.entries(data.outcomes),([name,count])=>`<div class="outcome-label"><span>${escape(name)}</span> <strong>${count}</strong></div>
        <meter class="outcome-meter" min="0" max="${data.indicatorCount}" value="${count}" aria-label="${escape(name)} indicators">${count}</meter>`,""):""}
      <h3>Concepts needing review</h3>${itemList(data.gaps,g=>`${escape(g.concept)} · ${g.count} indicator(s) from ${g.learners} learner(s)`,
        data.indicatorCount>data.outcomes["Insufficient evidence"]?"No recorded gaps in these assessments.":
          data.indicatorCount?"Submitted answers provide insufficient evidence for a learning gap.":"There are no assessments in this selection yet.")}
      ${teacher?itemList(data.learnerGaps,g=>`<strong>${escape(g.name)}</strong> · ${escape(g.concept)} · ${escape(g.level)}
        <details><summary>Supporting lesson evidence</summary>${g.evidence.map(q=>`<blockquote>${escape(q.text)}</blockquote>`).join("")}</details>`,"No individual review indicators."):""}
      </section><section class="card"><h2>Missed learning</h2><p>${data.absences} absence record(s) · ${data.sampleAbsences} sample · ${data.needCatchup} learner(s) with an absence and no linked activity</p>
      ${itemList(data.byDate,x=>`${escape(x.date)} · ${x.count}`,"No recorded absences.")}
      ${teacher?itemList(data.missedLearners,x=>`${escape(x.name)} · ${escape(x.title)} · ${x.activity?"Activity recorded":"Awaiting activity"}${x.sample?" · Sample":""}`,""):""}
      </section><section class="card"><h2>Curriculum evidence</h2><p class="muted">Keyword scan of available transcripts. Missing evidence can reflect incomplete recordings.</p>
      ${itemList(data.coverage,c=>`<strong>${escape(c.concept)}</strong> <span class="tag">${escape(c.status)}</span>
        <p class="muted">${escape(c.classLevel)} · ${escape(c.subject)}${c.sample?" · Illustrative plan":""}</p>
        ${c.evidence.length?`<details><summary>Show transcript evidence</summary>${c.evidence.map(q=>`<p><strong>${escape(q.title)}</strong></p><blockquote>${escape(q.text)}</blockquote>`).join("")}</details>`:""}`,"No planned concepts are configured.")}</section>`;
  }
  draw(initial);
  const query=$("[data-query]",root);
  const status=$("[data-insight-status]",root);
  attachRecorder($(".record-box",root),{enabled:capabilities.stt,maxSeconds:30,signal,icon,onTranscript(text){
    query.elements.query.value=text.slice(0,350);query.requestSubmit();
  }});
  async function load(text="") {
    setStatus(status,"Reading authorised academic records…");
    try{const data=await api("/api/insights",{...(text?post("POST",{query:text}):{}),signal});
      if(!signal.aborted){draw(data);setStatus(status);}
    }catch(error){if(!signal.aborted)setStatus(status,error.message,true);}
  }
  query.addEventListener("submit",event=>{event.preventDefault();void load(query.elements.query.value);},{signal});
  $("[data-reset]",query).addEventListener("click",()=>{query.reset();void load();},{signal});
  const plan=$("[data-plan]",root);
  plan?.addEventListener("submit",async event=>{
    event.preventDefault();const notice=$("[data-plan-status]",root);
    try{await api("/api/curriculum",{...post("POST",Object.fromEntries(new FormData(plan))),signal});
      setStatus(notice,"Planned concept saved.");plan.reset();await load();
    }catch(error){if(!signal.aborted)setStatus(notice,error.message,true);}
  },{signal});
}
