import { api, attachRecorder, post, setStatus } from "./recorder.js";
import { escape } from "./learning-views.js";

const $=(selector,root)=>root.querySelector(selector);
const labels={coverage:"Scheduled coverage",clarity:"Science and clarity",language:"English policy",examples:"Practical applications",structure:"Lesson structure"};
const thresholds={academic:"Academic review below",priority:"Priority review below",coverage:"Coverage review below (%)",repeated:"Comparable lessons required",recognition:"Recognition at or above"};
const score=value=>value==null?"Withheld":`${value}/10`;
const percent=value=>value==null?"Unavailable":`${value}%`;
const refs=objective=>`Printed pp. ${objective.pages[0]}${objective.pages[1]===objective.pages[0]?"":`–${objective.pages[1]}`}`;
const list=(rows,format,empty="No records in this selection.")=>rows.length?`<ul class="evidence-list">${rows.map(row=>`<li>${format(row)}</li>`).join("")}</ul>`:`<p class="empty">${empty}</p>`;
const open=id=>`<button type="button" class="btn" data-ncert-open="${escape(id)}">Open lesson report</button>`;
const evidence=rows=>list(rows,item=>`<blockquote>${escape(item.quote)}</blockquote><p>${escape(item.reason)}</p>
  ${item.english&&item.english!==item.quote?`<p class="muted">English rendition · ${escape(item.english)}</p>`:""}`,"No exact supporting quote available.");

function objectiveList(chapter,selected=[],section="Multiple sections",editable=false) {
  return list(chapter.objectives.filter(item=>section==="Multiple sections"||item.section===section),item=>`${editable?`<label class="ncert-check"><input type="checkbox" name="objective" value="${item.id}" ${selected.includes(item.id)?"checked":""}>${escape(item.goal)}</label>`:`<strong>${escape(item.goal)}</strong>`}
    <small>${escape(item.section)} · ${refs(item)}</small><p>${escape(item.description)}</p>
    ${item.activity?`<p>Activity · ${escape(item.activity)}</p>`:""}${item.safety?`<p class="record-note">Safety · ${escape(item.safety)}</p>`:""}
    ${item.misconception?`<p class="muted">Misconception to check · ${escape(item.misconception)}</p>`:""}`);
}

function rubricSummary(board) {
  const {config,languagePolicy,lessonFactors,lessonEvidence}=board;
  const metrics=(label,rows)=>`<dl class="ncert-scores" aria-label="${label}">${rows.map(([name,value])=>`<div><dt>${escape(name)}</dt><dd>${escape(value)}</dd></div>`).join("")}</dl>`;
  return `<h3>Scoring weights</h3>${metrics("Scoring weights",Object.entries(lessonFactors).map(([key,name])=>[name,percent(config.weights[key])]))}
    <h3>Review thresholds</h3>${metrics("Review thresholds",[
      ["Academic review below",score(config.academic)], ["Priority academic review below",score(config.priority)],
      ["Minimum scheduled curriculum coverage",percent(config.coverage)],
      ["School English language target",languagePolicy.enabled?percent(languagePolicy.target):"Disabled"],
      ["Comparable lessons for repeat review",String(config.repeated)], ["Recognition at or above",score(config.recognition)],
    ])}
    <p class="muted">The English target is a configurable policy for this school only.</p>
    <h3>How to read the ratings</h3><ul class="evidence-list">
      <li><strong>Academic quality</strong> uses the four teaching factors and excludes language-policy scoring.</li>
      <li><strong>Reviewed language-policy rating</strong> uses the share of eligible teacher speaking time from reviewed audio. Review requires at least ${lessonEvidence.minimumReviewedSeconds} seconds of classified speech and ${percent(100*lessonEvidence.minimumReviewedSpeechShare)} classified coverage. A result is withheld if uncertain speech could change the policy outcome.</li>
      <li><strong>Estimated language distribution</strong> counts words in the original transcript. It may support a separately labelled estimated combined rating or request for verification.</li>
      <li><strong>Combined rating</strong> applies all configured weights. The reviewed combined rating needs sufficient academic evidence and a reviewed language score when the English policy carries weight.</li>
    </ul>
    <p>Ratings may be withheld when a transcript has fewer than ${lessonEvidence.minimumTranscriptLetters} letters, its recording is unconfirmed or materially uncertain, or required academic evidence is missing. Coverage requires at least one applicable objective and at most ${percent(100*lessonEvidence.maximumUncertainObjectiveShare)} uncertain objectives.</p>
    <p class="record-note">Ratings are provisional. Review the cited transcript, curriculum and any audio before drawing conclusions.</p>`;
}

function reportMarkup(report,chapter) {
  const {language,estimatedLanguage,rating,review}=report;
  const distribution=value=>`English ${percent(value.en)} · Telugu ${percent(value.te)} · Hindi ${percent(value.hi)} · Unknown ${percent(value.unknown)}`;
  return `<p class="muted">${escape(report.name)} · Class 7 Science · ${escape(report.date)} · ${escape(report.topic)} · Revision ${report.revision}</p>
    <p>${escape(chapter.title)} · ${report.minutes??"Unknown"} minutes · ${report.excerpt?"Excerpt":"Full transcript"} · ${report.reviewed?"Evidence inspected by officer":"Pending human review"}</p>
    ${report.audioTranscriptStatus==="uncertain"?'<p class="record-note">Ratings withheld. A human must verify the uncertain transcript against the original recording.</p>':
      report.audioTranscriptStatus==="pending"?'<p class="record-note">Ratings withheld until the teacher checks the transcript against this recording.</p>':
        report.source?`<p class="record-note">${escape(report.source)} · ${escape(report.rubric)}</p>`:'<p class="empty">This revision has no evaluation yet.</p>'}
    <dl class="ncert-scores"><div><dt>Academic quality</dt><dd>${score(rating?.academic)}</dd></div><div><dt>Reviewed English policy</dt><dd>${score(language.score)}</dd></div>
      <div><dt>Combined provisional rating · reviewed policy</dt><dd>${score(rating?.overall)}</dd></div></dl>
    <h3>Language Analysis</h3><p>${escape(language.status)} · ${escape(language.method)} · Proposed target ${report.languagePolicy.target}% English</p>
    ${language.reviewed?`<p class="muted">${distribution(language.composition)}. ${language.classifiedSeconds}s classified · ${language.coverage}% evidence coverage · ${language.excluded}s excluded · Reviewer confirmed.</p>`:""}
    ${language.englishBounds?`<p>Possible English usage ${language.englishBounds[0]}–${language.englishBounds[1]}%.</p>`:""}
    ${language.exception?`<p>Educational exception · ${escape(language.exception)}</p>`:""}
    ${estimatedLanguage?`<h4>Transcript language estimate</h4><p>${escape(estimatedLanguage.status)} · ${escape(estimatedLanguage.method)}. Percentages use ${estimatedLanguage.total} transcript words.</p>
      <p>${distribution(estimatedLanguage.composition)}.</p><p class="muted">${estimatedLanguage.coverage}% of words classified · Classification confidence indicator: ${escape(estimatedLanguage.confidence)}.</p>
      ${estimatedLanguage.englishBounds?`<p>Possible English word share ${estimatedLanguage.englishBounds[0]}–${estimatedLanguage.englishBounds[1]}% with ambiguous words included.</p>`:""}
      <details><summary>Original script counts</summary><p>Latin ${report.script.latinOrRomanised} · Telugu ${report.script.telugu} · Devanagari ${report.script.hindi}. These script counts can differ from the language estimate.</p></details>
      ${report.estimatedOverall!=null?`<p><strong>Estimated combined rating · ${score(report.estimatedOverall)}</strong></p>`:""}`:""}
    <h3>Scheduled objectives</h3><p>${rating?`${rating.coverage.points} points / ${rating.coverage.applicable} applicable objectives · ${percent(rating.coverage.percentage)} · ${rating.coverage.uncertain} uncertain`:"Select the relevant objectives for each session."}</p>
    ${list(report.refs,item=>{
      const result=review?.coverage.find(row=>row.id===item.id);
      return `<strong>${escape(item.concept)}</strong> · ${escape(result?.status??"Planned for this lesson")} · ${refs(item)}<p>${escape(item.goal)}</p>
        ${report.earlier[item.id]?`<p class="muted">Fully evidenced in an earlier lesson on ${escape(report.earlier[item.id])}.</p>`:""}
        ${result?.quote?evidence([result]):""}`;
    })}
    ${report.future.length?`<details><summary>Other objectives scheduled for future sessions</summary>${list(report.future,item=>`${escape(item.concept)} · ${escape(item.date)}`)}</details>`:""}
    <p class="muted">Unscheduled objectives are outside this lesson’s rating. Missing transcript evidence does not establish whether a topic was taught.</p>
    <h3>Academic factors</h3>${list(review?.factors??[],item=>`<strong>${labels[item.factor]} · ${score(rating.factors[item.factor])}</strong>${evidence([item])}`)}
    <h3>Scientific accuracy review</h3>${list(review?.findings??[],item=>`<strong>Potential scientific misconception · provisional</strong>${evidence([item])}
      <p>Suggested correction · ${escape(item.correction)}</p><p>${refs(report.refs.find(ref=>ref.id===item.objective))}</p>`,"No validated potential misconception in this revision.")}
    <details><summary>Original-language transcript</summary><blockquote class="ncert-original">${escape(report.transcript||"No reviewed transcript yet.")}</blockquote></details>
    ${report.transcription?`<details><summary>Unreviewed provider draft and word timestamps</summary><p class="muted">Selected language ${escape(report.transcription.language)}. These estimates do not determine policy compliance.</p>
      <blockquote>${escape(report.transcription.draft)}</blockquote>${list(report.transcription.words.slice(0,120),word=>`${word.start}s–${word.end}s · ${escape(word.word)}`,"The provider supplied no word timestamps.")}
      ${report.transcription.words.length>120?"<p>First 120 timestamps shown.</p>":""}</details>`:""}
    ${report.recording&&!report.recording.synthetic?`<audio controls preload="none" aria-label="Consented original classroom recording" src="/api/ncert/lessons/${report.id}/audio"></audio>`:""}
    ${report.recording?.spans.length?`<details><summary>Reviewed recording intervals</summary>${list(report.recording.spans,item=>`${item.start}s–${item.end}s · ${escape(item.kind)}`)}</details>`:""}`;
}

export async function ncertView(root,{account,signal,capabilities,icon,recorderMarkup}) {
  if(!account.classes.includes("Class 7")) { root.innerHTML='<section class="card"><p>Class 7 is outside your assignment.</p></section>';return; }
  const book=await api("/api/ncert/library",{signal});
  if(signal.aborted)return;
  const officer=account.role==="officer", locked=capabilities.readOnly;
  const byChapter=number=>book.chapters.find(chapter=>chapter.number===Number(number));
  const chapterOptions=(includeAll=false)=>`${includeAll?'<option value="">All chapters</option>':""}${book.chapters.map(chapter=>`<option value="${chapter.number}" ${chapter.number===3&&!includeAll?"selected":""}>${chapter.number}. ${escape(chapter.title)}</option>`).join("")}`;
  const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kolkata"}).format(new Date());
  const clip=`${recorderMarkup("90 seconds","Record a fictional or consented lesson")}`;
  let board, current, microphone, filters="";
  root.innerHTML=`<div class="stack"><section class="card"><h2>Curriculum Library</h2><p>NCERT · Class 7 · Science</p>
    <p class="muted">${escape(book.title)} · ${escape(book.edition)} · ${escape(book.reprint)} reprint · ISBN ${escape(book.isbn)}. ${escape(book.notice)}</p>
    <p>${book.imported.chapters} chapters · ${book.imported.objectives} cited objectives</p>
    <label class="field">Library chapter<select data-ncert-library>${chapterOptions()}</select></label>
    <details><summary>Chapter sections and objectives</summary><div data-ncert-chapter></div></details></section>
    ${!officer&&!locked?`<section class="card"><h2>Evaluate a classroom lesson</h2><p class="muted">Choose the objectives for one session. Evaluation sends the reviewed transcript and selected curriculum metadata to Gemini. If a reviewed audio result is unavailable, CLEARN estimates language use from the transcript.</p>
      <form data-ncert-form="plan" class="form-grid"><label class="field">Lesson title<input name="title" maxlength="110" required></label>
      <label class="field">Scheduled date<input type="date" name="date" value="${date}" required></label>
      <label class="field">Chapter<select name="chapter">${chapterOptions()}</select></label><label class="field">Topic or section<select name="topic"></select></label>
      <label class="field">Actual lesson minutes, if known<input name="minutes" type="number" min="1" max="240"></label>
      <label class="ncert-check"><input type="checkbox" name="excerpt">The available lesson is an excerpt</label>
      <div class="wide" data-ncert-objectives></div><label class="field wide">Reviewed original-language transcript<textarea name="transcript" maxlength="12000" rows="6"></textarea></label>
      <label class="field wide" data-ncert-audio-review hidden>Audio transcript verification<select name="audioVerification" disabled>
        <option value="">Pending comparison with the original audio</option><option value="confirmed">I checked the transcript against the original audio</option>
        <option value="uncertain">Scientific wording is uncertain · request review</option></select></label>
      <label class="field wide">Upload plain-text transcript<input type="file" accept=".txt,text/plain" data-ncert-text></label>
      <div class="row wide"><button class="btn" name="intent" value="save" type="submit">Save lesson plan or correction</button>
      <button class="btn primary" name="intent" value="evaluate" type="submit">Generate lesson evaluation</button>
      <button class="btn" type="button" data-ncert-new>New lesson</button></div></form>
      <details class="actions"><summary>Microphone or audio upload</summary><p class="record-note">Save the plan first. Confirm consent and save the original. Choose the spoken language for transcription. Review mixed-language clips manually and preserve their original wording.</p>
      <form data-ncert-form="audio" class="stack"><label class="field">Audio file (WAV, WebM, Ogg or MP4)<input name="file" type="file" accept="audio/wav,audio/webm,audio/ogg,audio/mp4,.wav,.m4a,.webm,.ogg"></label>
      ${clip}<label class="ncert-check"><input type="checkbox" name="consent" required>I have permission to use the original recording.</label>
      <div class="row"><button class="btn" type="submit">Save original recording</button><label class="field">Spoken language<select name="language"><option value="en">English</option><option value="te">Telugu</option><option value="hi">Hindi</option><option value="mixed">Mixed · reviewed transcript</option></select></label>
      <button type="button" class="btn" data-ncert-transcribe>Transcribe saved audio</button></div></form></details></section>`:""}
    <p role="status" class="status" data-ncert-status></p>
    ${officer?`<section class="card"><h2>Classroom Evaluation History</h2><p class="muted">Authorised school · Class 7 Science</p>
      <form data-ncert-form="filters" class="form-grid"><label class="field">Teacher<select name="teacher" data-ncert-teachers></select></label>
      <label class="field">Chapter<select name="chapter">${chapterOptions(true)}</select></label><label class="field">Topic<input name="topic" maxlength="100"></label>
      <label class="field">Period from<input name="from" type="date"></label><label class="field">Period to<input name="to" type="date"></label>
      <label class="field">Combined rating minimum<input name="min" type="number" min="0" max="10" step="0.1"></label><label class="field">Combined rating maximum<input name="max" type="number" min="0" max="10" step="0.1"></label>
      <label class="field">Review status<select name="review"><option value="">All</option><option>pending</option><option>reviewed</option></select></label>
      <button class="btn primary" type="submit">Apply report filters</button></form></section>`:""}
    <section class="card" data-ncert-history></section><section class="card" data-ncert-report hidden></section>
    ${officer?`<section class="card" data-ncert-alerts></section><section class="card" data-ncert-policy></section>
      <section class="card"><h2>Ask about NCERT lesson evidence</h2>${capabilities.stt?recorderMarkup("30 seconds","Ask about classroom evaluations"):""}
      <form data-ncert-form="query" class="actions"><label class="field">Officer lesson question<input name="query" maxlength="350" required placeholder="Which lessons require academic review?"></label>
      <button class="btn primary actions" type="submit">Find lesson evidence</button></form><div data-ncert-answer aria-live="polite"></div></section>`:""}</div>`;
  const notice=$("[data-ncert-status]",root), history=$("[data-ncert-history]",root), panel=$("[data-ncert-report]",root);
  const plan=$("[data-ncert-form=plan]",root), audio=$("[data-ncert-form=audio]",root), query=$("[data-ncert-form=query]",root);
  function resetAudioSelection() {
    if(!audio)return;
    const box=$(".record-box",audio);
    if(box.matches("[data-recording],[data-busy]")) throw Error("Finish the current recording before changing lessons.");
    if(!$("[data-preview]",box).hidden) $("[data-discard]",box).click();
    audio.reset();microphone=undefined;
  }
  function library() { $("[data-ncert-chapter]",root).innerHTML=objectiveList(byChapter($("[data-ncert-library]",root).value)); }
  function objectives(selected=[],section="Multiple sections") {
    const chapter=byChapter(plan.elements.chapter.value);
    plan.elements.topic.innerHTML=["Multiple sections",...new Set(chapter.objectives.map(item=>item.section))].map(name=>`<option>${escape(name)}</option>`).join("");
    plan.elements.topic.value=section;
    $("[data-ncert-objectives]",plan).innerHTML=objectiveList(chapter,selected,section,true);
  }
  function draw() {
    history.innerHTML=`<h2>${officer?"Chapter coverage and lesson trends":"My planned and evaluated lessons"}</h2>
      ${board.demo?'<p class="record-note">Fictional judge preview. Evidence judgments and language intervals are controlled inputs; ratings are calculated.</p>':""}
      ${officer?list(board.chapterCoverage.filter(item=>item.scheduled),item=>`<strong>${escape(byChapter(item.chapter).title)}</strong> · ${item.evidenced}/${item.scheduled} fully evidenced scheduled objectives · ${item.lessons} lessons`,"No scheduled chapter coverage."):""}
      ${list(board.reports,item=>`<strong>${escape(item.title)}</strong><p>${escape(item.date)}${item.date>date?" · Future session":""} · ${escape(item.name)} · Academic ${score(item.rating?.academic)} · Combined ${score(item.rating?.overall)}${item.estimatedOverall!=null?` · Estimated combined ${score(item.estimatedOverall)}`:""}</p>${open(item.id)}`)}`;
    if(!officer)return;
    const picker=$("[data-ncert-teachers]",root), preselected=picker.value;
    picker.innerHTML=`<option value="">All authorised teachers</option>${board.teachers.map(item=>`<option value="${escape(item.id)}">${escape(item.name)}</option>`).join("")}`;
    picker.value=preselected;
    $("[data-ncert-alerts]",root).innerHTML=`<h2>Officer Review Notifications</h2>
      ${list(board.alerts,item=>`<strong>${escape(item.rule)} · ${escape(item.teacher)}</strong> <span class="tag">${escape(item.status)}</span>
        <p>Class 7 Science · Chapter ${item.chapter} · ${escape(item.topic)} · ${escape(item.date)} · Academic ${score(item.academic)} · Combined ${score(item.overall)}</p>
        <p>${escape(item.threshold)} · ${escape(item.reason)}</p><p>${escape(item.action)}</p><p class="muted">${escape(item.limitations)} · ${item.reviewed?"Officer inspected":"Pending review"}</p>
        <details><summary>Supporting excerpts and references</summary>${evidence(item.evidence)}${list(item.refs,ref=>`${escape(ref.concept)} · ${refs(ref)}`)}</details>
        ${open(item.lesson)}${locked?"":`<form data-ncert-form="alert" data-alert="${item.id}" class="row actions"><label class="field">Notification status<select name="status">${["Acknowledged","Request evidence","Dismissed","Resolved"].map(value=>`<option ${value===item.status?"selected":""}>${value}</option>`).join("")}</select></label>
        <button class="btn" type="submit">Save notification status</button></form>`}`)}`;
    $("[data-ncert-policy]",root).innerHTML=`<h2>Lesson Rubric and Thresholds</h2>${rubricSummary(board)}
      ${locked?"":`<h3>Edit lesson rules</h3><p class="muted">Configure the English target in Teaching Intelligence.</p><form data-ncert-form="policy" class="form-grid">${Object.entries(board.lessonFactors).map(([key,label])=>`<label class="field">${escape(label)} weight<input name="${key}" type="number" min="0" max="100" step="0.01" value="${board.config.weights[key]}" required></label>`).join("")}
      ${Object.entries(thresholds).map(([key,label])=>`<label class="field">${label}<input name="${key}" type="number" min="0" max="${key==="coverage"?100:key==="repeated"?30:10}" step="any" value="${board.config[key]}" required></label>`).join("")}
      <button class="btn primary" type="submit">Save lesson rules</button></form>`}`;
  }
  async function load() { board=await api(`/api/ncert/dashboard${filters}`,{signal});if(!signal.aborted)draw(); }
  function syncAudioVerification(report) {
    if(!plan)return;
    const select=plan.elements.audioVerification;
    const available=report?.recording&&!report.recording.synthetic;
    $("[data-ncert-audio-review]",plan).hidden=!available;
    select.disabled=!available;
    select.value=available&&["confirmed","uncertain"].includes(report.audioTranscriptStatus)?report.audioTranscriptStatus:"";
  }
  async function show(id,focus=true,fill=false) {
    if(fill&&current?.id!==id)resetAudioSelection();
    const report=await api(`/api/ncert/lessons/${id}`,{signal});
    if(signal.aborted)return;
    current=report;
    syncAudioVerification(report);
    if(plan&&fill) {
      for(const key of ["title","date","chapter","minutes","transcript"]) plan.elements[key].value=report[key]??"";
      plan.elements.excerpt.checked=report.excerpt;objectives(report.objectives,report.topic);
    }
    panel.hidden=false;
    panel.innerHTML=`<h2 tabindex="-1">${escape(report.title)}</h2>${reportMarkup(report,byChapter(report.chapter))}
      ${officer&&!locked&&report.review?`<form data-ncert-form="review" class="actions"><label class="ncert-check"><input type="checkbox" name="confirmed" required>I inspected this report and its evidence</label><button class="btn" type="submit">Record human review</button></form>`:""}
      ${officer&&!locked&&report.recording?.duration!=null?`<form data-ncert-form="language" class="stack actions">
        <h3>Confirm source WAV intervals (${report.recording.duration.toFixed(2)} seconds)</h3><label class="field">Reviewed intervals, one per line<textarea name="spans" placeholder="0,30,en" maxlength="5000" required></textarea></label>
        <p class="muted">Use start seconds, end seconds and label. Labels are en, te, hi, student, noise, or uncertain.</p>
        <label class="field">Educational exception, optional<input name="exception" maxlength="400"></label>
        <label class="ncert-check"><input type="checkbox" name="confirmed" required>I listened to the current original and reviewed the intervals</label><button class="btn" type="submit">Save language review</button></form>`:""}
      ${report.history?.length?`<details><summary>Revision history</summary>${list(report.history,item=>`Revision ${item.revision} · ${escape(item.at.slice(0,10))}`)}</details>`:""}`;
    if(focus){$("h2",panel).focus({preventScroll:true});panel.scrollIntoView({block:"start"});}
  }
  async function savePlan() {
    const data=new FormData(plan), values=Object.fromEntries(data);
    const saved=await api(current?`/api/ncert/lessons/${current.id}`:"/api/ncert/lessons",{...post(current?"PUT":"POST",{
      ...values,chapter:Number(values.chapter),minutes:values.minutes?Number(values.minutes):null,excerpt:values.excerpt==="on",objectives:data.getAll("objective"),
      revision:current?.revision,audioVersion:current?.recording?.version}),signal});
    current=saved;return saved.id;
  }
  if(plan){
    objectives();
    plan.elements.chapter.addEventListener("change",()=>objectives(),{signal});
    plan.elements.topic.addEventListener("change",()=>objectives([],plan.elements.topic.value),{signal});
    const recheckAudio=()=>{if(plan.elements.audioVerification.value==="confirmed")plan.elements.audioVerification.value="";};
    plan.elements.transcript.addEventListener("input",recheckAudio,{signal});
    $("[data-ncert-text]",plan).addEventListener("change",async event=>{
      const file=event.target.files[0];if(!file)return;
      if(file.size>48000||!file.name.toLowerCase().endsWith(".txt")){setStatus(notice,"Use a UTF-8 .txt transcript under 48 KB.",true);return;}
      const value=await file.text();if(/\0|\uFFFD/u.test(value)||value.length>12000){setStatus(notice,"Use valid UTF-8 text of no more than 12,000 characters.",true);return;}
      plan.elements.transcript.value=value;recheckAudio();
    },{signal});
    const box=$(".record-box",audio);
    $("[data-transcribe]",box).hidden=true;
    attachRecorder(box,{enabled:true,maxSeconds:90,signal,icon,transcriptionPath:()=>null,onRecording(blob){microphone=blob;}});
  }
  if(query&&$(".record-box",query.parentElement)) attachRecorder($(".record-box",query.parentElement),{enabled:true,maxSeconds:30,signal,icon,
    onTranscript(text){query.elements.query.value=text.slice(0,350);query.requestSubmit();}});
  root.addEventListener("change",event=>{if(event.target.matches("[data-ncert-library]"))library();},{signal});
  root.addEventListener("click",async event=>{
    const button=event.target.closest("[data-ncert-open],[data-ncert-new],[data-ncert-transcribe]");if(!button||button.disabled)return;
    button.disabled=true;
    try {
      if(button.dataset.ncertOpen) await show(button.dataset.ncertOpen,true,true);
      else if(button.hasAttribute("data-ncert-new")){resetAudioSelection();current=undefined;plan.reset();syncAudioVerification();objectives();panel.hidden=true;panel.innerHTML="";plan.elements.title.focus();}
      else {
        if(!current||!current.recording) throw Error("Save the original recording first.");
        if(audio.elements.language.value==="mixed") throw Error("Listen and enter the mixed-language original transcript manually.");
        setStatus(notice,"Transcribing selected spoken language…");
        const reply=await api(`/api/ncert/lessons/${current.id}/transcribe/${audio.elements.language.value}`,{method:"POST",signal});
        plan.elements.transcript.value=reply.transcript;await show(current.id,false);plan.elements.audioVerification.value="";
        plan.elements.transcript.focus();setStatus(notice,"Review and save the original-language transcript.");
      }
    }catch(error){if(!signal.aborted)setStatus(notice,error.message,true);}finally{button.disabled=false;}
  },{signal});
  root.addEventListener("submit",async event=>{
    const form=event.target.closest("[data-ncert-form]");if(!form)return;
    event.preventDefault();const button=event.submitter??$("button",form);if(button?.disabled)return;
    if(button)button.disabled=true;
    const type=form.dataset.ncertForm, data=Object.fromEntries(new FormData(form));
    try {
      if(type==="plan") {
        setStatus(notice,button?.value==="evaluate"?"Checking transcript and curriculum evidence…":"Saving lesson plan…");
        const id=await savePlan();
        if(button?.value==="evaluate") await api(`/api/ncert/lessons/${id}/evaluate`,{method:"POST",signal});
        await load();await show(id);
      }else if(type==="audio") {
        if(!current)throw Error("Save a lesson plan before attaching a recording.");
        const id=current.id;
        const source=data.file?.size?data.file:microphone;if(!source)throw Error("Record or choose an audio file.");
        const mime=source.type||(/\.wav$/i.test(source.name)?"audio/wav":"application/octet-stream");
        setStatus(notice,"Saving original recording…");
        await api(`/api/ncert/lessons/${id}/audio?consent=yes`,{method:"POST",body:source,headers:{"Content-Type":mime},signal});
        if(current?.id===id)await show(id,false);
      }else if(type==="filters"){
        filters=`?${new URLSearchParams(data)}`;await load();
      }else if(type==="query"){
        const reply=await api(`/api/ncert/query${filters}`,{...post("POST",{query:data.query,lesson:/this lesson/.test(data.query)?current?.id:undefined}),signal});
        $("[data-ncert-answer]",root).innerHTML=`<p>${escape(reply.answer)}</p>${list(reply.evidence,item=>`${escape(item.text)}<p>${open(item.lesson)}</p>`,"")}`;
      }else if(type==="alert"){
        await api(`/api/ncert/alerts/${form.dataset.alert}`,{...post("PUT",{status:data.status}),signal});await load();
      }else if(type==="policy"){
        const config=Object.fromEntries(Object.keys(thresholds).map(key=>[key,Number(data[key])]));
        config.weights=Object.fromEntries(Object.keys(labels).map(key=>[key,Number(data[key])]));
        await api("/api/ncert/policy",{...post("PUT",config),signal});await load();
      }else if(current){
        const spans=type==="language"?data.spans.trim().split(/\n/).map(line=>{
          const [start,end,kind]=line.split(",").map(value=>value.trim());return {start:start?Number(start):null,end:end?Number(end):null,kind};
        }):undefined;
        await api(`/api/ncert/lessons/${current.id}/${type==="language"?"review-audio":"review"}`,{...post("POST",{
          confirmed:data.confirmed==="on",basis:current.basis,version:current.recording?.version,exception:data.exception,spans}),signal});
        await load();await show(current.id,false);
      }
      setStatus(notice,["filters","query"].includes(type)?"":"Saved.");
    }catch(error){if(!signal.aborted)setStatus(notice,error.message,true);}finally{if(button)button.disabled=false;}
  },{signal});
  library();await load();
}
