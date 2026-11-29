import { api, setStatus } from "./recorder.js";
import { escape } from "./learning-views.js";

const $ = (selector, root) => root.querySelector(selector);

export function lessonGenerator(root, lessons, {signal,capabilities,go}) {
  if(!root)return;
  root.innerHTML=`<h2 class="actions">Create a narrated lesson</h2>
    <p class="muted">Generate four scenes with diagrams and Cartesia narration from a published transcript. Review them before approval.</p>
    ${capabilities.gemini&&capabilities.tts&&lessons.length?`<label class="field">Published source lesson<select>${lessons.map(l=>`<option value="${escape(l.id)}">${escape(l.title)}</option>`).join("")}</select></label>
    <button class="btn primary actions" type="button">Generate narrated lesson</button>`:
    '<p class="empty">A published source lesson and Gemini and Cartesia access are required.</p>'}
    <p class="status" role="status"></p>`;
  const button=$("button",root);
  if(!button)return;
  button.addEventListener("click",async()=>{
    const status=$("[role=status]",root);
    const select=$("select",root);
    const route="/api/generate-lesson/"+select.value;
    button.disabled=select.disabled=true;
    setStatus(status,"Preparing the lesson…");
    try {
      let state=await api(route,{method:"POST",signal});
      while(state.state==="running"&&!signal.aborted){
        setStatus(status,state.detail);
        await new Promise(resolve=>setTimeout(resolve,1250));
        if(!signal.aborted)state=await api(route,{signal});
      }
      if(signal.aborted)return;
      if(state.state==="done"){go("manage-videos");return;}
      setStatus(status,state.detail||"Generation is paused. Select Generate narrated lesson to resume.",true);
    }catch(error){if(!signal.aborted)setStatus(status,error.message,true);}
    finally{button.disabled=select.disabled=false;}
  },{signal});
}

function visual(scene) {
  if(scene.visual==="fraction") {
    const width=Math.floor(330/scene.parts);
    return `<svg viewBox="0 0 345 86" role="img" aria-label="${scene.highlighted} of ${scene.parts} equal parts highlighted">
    ${Array.from({length:scene.parts},(_,i)=>`<rect x="${8+i*width}" y="8" width="${width-4}" height="62" rx="5" class="fraction-part${i<scene.highlighted?" is-highlighted":""}"/>`).join("")}</svg>
    <p><strong>${scene.highlighted}/${scene.parts}</strong> of the whole</p>`;
  }
  return scene.visual==="process" ? `<ol>${scene.labels.map(label=>`<li>${escape(label)}</li>`).join("")}</ol>` :
    `<div class="row">${scene.labels.map(label=>`<span class="tag">${escape(label)}</span>`).join("")}</div>`;
}

export async function narratedPlayer(card,id,{signal,account,go}) {
  const target=$("[data-player]",card);
  const button=$("[data-narrated]",card);
  button.disabled=true;
  try {
    const plan=await api("/api/narrated/"+id,{signal});
    if(signal.aborted || !target.isConnected)return;
    target.innerHTML=`<section class="reply narrated-player"><h3>${escape(plan.title)}</h3><p><strong>Learning objective</strong> ${escape(plan.objective)}</p>
      <p class="muted">AI-generated narrated lesson · ${plan.status==="approved"?"Teacher approved":"Awaiting teacher review"} · ${plan.duration} seconds</p>
      <progress class="lesson-progress" value="1" max="${plan.scenes.length}" aria-label="Current scene"></progress>
      <div class="row" data-scenes role="group" aria-label="Choose a scene">${plan.scenes.map((scene,index)=>`<button type="button" class="btn" data-index="${index}">Scene ${index+1}</button>`).join("")}</div>
      <div data-slide class="narrated-slide"></div><audio controls preload="metadata" aria-label="Scene narration"></audio>
      <div class="row actions"><button class="btn primary" data-play type="button">Play lesson</button><button class="btn" data-pause type="button">Pause</button><button class="btn" data-replay type="button">Replay from start</button></div>
      <p class="status" role="status"></p><p class="status" data-playback-status aria-live="polite"></p>
      <p><strong>Self-check</strong> ${escape(plan.check)}</p>
      ${account.role==="student"&&plan.lessonId?`<button class="btn" data-practise type="button">Practise with conceptual questions</button>`:""}</section>`;
    button.hidden=true;
    const slide=$("[data-slide]",target);
    const audio=$("audio",target);
    const status=$("[role=status]",target);
    const progress=$("progress",target);
    const playbackStatus=$("[data-playback-status]",target);
    const playbackScope=new AbortController();
    const scope=playbackScope.signal;
    signal.addEventListener("abort",()=>playbackScope.abort(),{once:true});
    scope.addEventListener("abort",()=>audio.pause(),{once:true});
    let index=0;
    const completed=new Set();
    function load(next){
      index=next;
      const scene=plan.scenes[index];
      slide.innerHTML=`<h3>${escape(scene.title)}</h3>${visual(scene)}
        <details open><summary>Scene transcript</summary><p>${escape(scene.narration)}</p></details>
        <details><summary>Source passages</summary>${scene.evidence.map(item=>`<blockquote>${escape(item.text)}</blockquote>`).join("")}</details>`;
      target.querySelectorAll("[data-index]").forEach(action=>action.setAttribute("aria-pressed",String(Number(action.dataset.index)===index)));
      progress.value=index+1;
      audio.src=`/api/narrated/${id}/${index}/audio`;
      setStatus(playbackStatus);
      setStatus(status,`Scene ${index+1} of ${plan.scenes.length}. ${scene.title}.`);
    }
    const play=()=>audio.play().catch(()=>setStatus(status,"Use the audio player’s Play control to start."));
    target.addEventListener("click",event=>{
      const action=event.target.closest("button");
      if(!action)return;
      if(action.dataset.index!==undefined){const playing=!audio.paused;load(Number(action.dataset.index));if(playing)void play();}
      else if(action.hasAttribute("data-play"))void play();
      else if(action.hasAttribute("data-pause"))audio.pause();
      else if(action.hasAttribute("data-replay")){load(0);void play();}
      else if(action.hasAttribute("data-practise"))go("assessment",plan.lessonId);
    },{signal:scope});
    audio.addEventListener("playing",()=>setStatus(playbackStatus,"Playing narration."),{signal:scope});
    audio.addEventListener("pause",()=>{
      if(!audio.ended && audio.currentTime>0)setStatus(playbackStatus,"Narration paused.");
    },{signal:scope});
    audio.addEventListener("ended",async()=>{
      completed.add(index);
      if(index+1<plan.scenes.length){load(index+1);void play();}
      else {
        setStatus(playbackStatus,"Narration finished.");
        if(account.role==="student"&&completed.size===plan.scenes.length){
          try{await api(`/api/resources/${id}/watched`,{method:"POST",signal});setStatus(status,"Narrated lesson completed. Practice is available below.");}catch{}
        }
      }
    },{signal:scope});
    audio.addEventListener("error",()=>setStatus(status,"This narration could not load. Select the scene again.",true),{signal:scope});
    load(0);
  }catch(error){if(!signal.aborted)setStatus($("[data-media-status]",card),error.message,true);}
  finally{button.disabled=false;}
}
