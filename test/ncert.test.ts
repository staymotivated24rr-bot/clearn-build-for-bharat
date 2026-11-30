import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createApp } from "../src/server.ts";
import { curriculum, importCurriculum, objectivesFor } from "../src/ncert-curriculum.ts";
import { circuitObjectives, controlledObservations, demoSpans, equivalentLesson, fairnessVersions, lessonCases } from "../src/ncert-demo.ts";
import { estimateTranscriptLanguage, transcriptWords, validateWordLabels } from "../src/ncert-language.ts";
import { calculateLesson, evaluateLanguage, lessonWeights, validWeights, validateLessonObservations } from "../src/ncert-rubric.ts";
import { openStore } from "../src/db.ts";
import { ncertStore } from "../src/ncert.ts";

const policy={enabled:true,target:60};
const language=(en:number,te:number,hi:number,exception="")=>evaluateLanguage({duration:100,spans:demoSpans(en,te,hi),reviewed:true,synthetic:true,exception},policy);
const plan={chapter:3,topic:"Multiple sections",date:"2026-11-30",minutes:30,excerpt:false};

test("NCERT import covers 12 verified chapter ranges and is idempotent",()=>{
  const db=new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys=ON");
    const first=importCurriculum(db),second=importCurriculum(db);
    assert.equal(first.chapters,12);assert.equal(first.inserted,first.objectives);assert.equal(second.inserted,0);
    assert.deepEqual(first.missing,[]);
    assert.equal(curriculum.isbn,"978-93-5729-039-5");
    assert.equal(Number(db.prepare("SELECT count(DISTINCT chapter) AS chapters FROM ncert_objectives").get()?.chapters),12);
    assert.ok(curriculum.chapters.every(chapter=>chapter.objectives.every(item=>item.pages[0]>=chapter.first&&item.pages[1]<=chapter.last)));
    assert.deepEqual(Object.fromEntries(objectivesFor(3,circuitObjectives).map(item=>[item.id,item.pages])),
      {"3.2.1":[25,25],"3.2.4":[27,30],"3.2.5":[30,31],"3.2.6":[32,33]});
    db.prepare("UPDATE ncert_objectives SET content='{}' WHERE id='11.8.2'").run();
    assert.equal(importCurriculum(db).inserted,0);
    assert.deepEqual(JSON.parse(String(db.prepare("SELECT content FROM ncert_objectives WHERE id='11.8.2'").get()?.content)).pages,[164,165]);
  }finally{db.close();}
});

test("transcript estimates count validated words and respect uncertainty, thresholds and exceptions",()=>{
  function distribution(en:number,te:number,hi:number,unknown:number,exempt=false) {
    const groups=[{word:"circuit",language:"en",count:en},{word:"కణం",language:"te",count:te},
      {word:"धारा",language:"hi",count:hi},{word:"नाम",language:"unknown",count:unknown}];
    const words:string[]=[], ranges=[];
    for(const group of groups) if(group.count) {
      ranges.push({start:words.length+1,end:words.length+group.count,language:group.language});
      words.push(...Array<string>(group.count).fill(group.word));
    }
    const result=estimateTranscriptLanguage(words.join(" "),validateWordLabels(words,{ranges}),policy,exempt);
    assert.deepEqual(result.composition,{en,te,hi,unknown});
    return result;
  }
  for(const [en,te,hi] of [[100,0,0],[0,100,0],[0,0,100],[70,20,10],[60,20,20],[59,21,20]]) {
    assert.equal(distribution(en,te,hi,0).status,en>=60?"Estimated met":"Estimated below target");
  }
  assert.equal(distribution(59,20,10,11).status,"Estimated uncertain");
  assert.equal(distribution(45,50,0,5).score,7.5);
  assert.equal(distribution(50,10,0,40).status,"Insufficient evidence");
  assert.equal(distribution(20,50,30,0,true).status,"Exempt");
  const words=transcriptWords("switch moosina taruvata band hone par Xyz विज्ञान కణం don't 1.5");
  assert.equal(words.length,10);
  const ranges=[{start:1,end:1,language:"en"},{start:2,end:3,language:"te"},{start:4,end:6,language:"hi"},
    {start:9,end:9,language:"en"}];
  assert.deepEqual(validateWordLabels(words,{ranges}),["en","te","te","hi","hi","hi","unknown","unknown","unknown","unknown"]);
  assert.equal(validateWordLabels(words,{ranges:[...ranges,{start:9,end:10,language:"en"}]}),undefined);
  assert.deepEqual(estimateTranscriptLanguage(words.join(" "),undefined,policy,false).composition,{en:0,te:10,hi:0,unknown:90});
});

test("lesson anchors, language threshold boundaries, unknown and exemptions are deterministic",()=>{
  const results=[0,20,59,60,61,100].map(value=>[value,language(value,100-value,0).status]);
  assert.deepEqual(results,[[0,"Below target"],[20,"Below target"],[59,"Below target"],[60,"Met"],[61,"Met"],[100,"Met"]]);
  assert.equal(language(59,30,0).status,"Uncertain");
  assert.equal(language(59,30,0).score,null);
  assert.deepEqual(language(59,30,0).englishBounds,[59,70]);
  assert.equal(language(20,80,0,"Approved bridge explanation").status,"Exempt");
  assert.equal(language(10,10,0).status,"Insufficient evidence");
  assert.equal(language(20,80,0).score,3.33);
  assert.equal(language(60,20,20).score,10);
  assert.equal(validWeights(lessonWeights),true);
  assert.equal(validWeights({...lessonWeights,language:25}),false);
  const text="Does a lamp really light when the circuit is open? That is a misconception. The current needs a closed path between both terminals of the working cell.";
  const detection={findings:[{objective:"3.2.5",context:"asserted",quote:"Does a lamp really light when the circuit is open?",english:"Quoted question",reason:"Claim",correction:"Use a closed circuit."},
    {objective:"3.2.5",context:"asserted",quote:"The cell teleports electrons.",english:"Fabricated",reason:"Claim",correction:"Use a closed circuit."}]};
  assert.deepEqual(validateLessonObservations(detection,text,objectivesFor(3,circuitObjectives),false).findings,[]);
  const indexed=validateLessonObservations({factors:[{factor:"clarity",anchor:"strong",segment:"s3",english:"Faithful rendition",reason:"Corrects the misconception"},
    {factor:"examples",anchor:"excellent",segment:"s999",english:"Unfounded rendition",reason:"Unknown reference"}]},text,objectivesFor(3,circuitObjectives),false);
  assert.equal(indexed.factors.length,1);
  assert.equal(indexed.factors[0].quote,"The current needs a closed path between both terminals of the working cell.");
  assert.equal(calculateLesson(validateLessonObservations({},"Very short.",objectivesFor(3,circuitObjectives),true),lessonWeights,language(100,0,0)).overall,null);
  const disputed="The lamp glows with an open switch.";
  const quoted="A student said that a lamp glows with an open switch.";
  const padding=" Before we return to that statement, draw a dry cell and a lamp, trace both wires in your diagram, and compare it with the object on the desk.";
  for(const [original,quote] of [[quoted+padding,quoted],[disputed+padding+" My earlier claim was wrong. A closed circuit is necessary.",disputed]]) {
    const proof={quote,english:quote,reason:"Model labels this as an error",context:"asserted"};
    const proposed={findings:[{...proof,objective:"3.2.5",correction:"Use a closed circuit."}],
      coverage:[{...proof,id:"3.2.5",status:"Contradicted"}],factors:[{...proof,factor:"clarity",anchor:"weak"}]};
    const review=validateLessonObservations(proposed,original,objectivesFor(3,circuitObjectives),false);
    assert.equal(review.findings.length,0);
    assert.equal(review.coverage.find(item=>item.id==="3.2.5")?.status,"Insufficient evidence");
    assert.equal(review.factors.length,0);
    assert.equal(calculateLesson(review,lessonWeights,language(100,0,0)).academic,null);
  }
});

test("controlled Chapter 3 scenarios produce calculated scores, fair factor arithmetic and deduplicated alerts",async()=>{
  const db=openStore(":memory:");
  const teacher={id:"TCH1001",name:"Meera",school:"clearn-demo",classes:["Class 7"],role:"teacher"} as const;
  const officer={id:"EDO1001",name:"Officer",school:"clearn-demo",classes:["Class 7"],role:"officer"} as const;
  const results=[];
  try {
    const store=ncertStore(db.db,()=>policy);
    for(const fixture of lessonCases) {
      const input={...plan,title:`Scenario ${fixture.key} · ${fixture.title}`,topic:fixture.key==="G"?"Opening and closing with a switch":"Multiple sections",
        objectives:[...fixture.objectives],excerpt:fixture.key==="F",transcript:fixture.sentences.join(" ")};
      const lesson=store.save({...teacher,classes:[...teacher.classes]},input)!;
      store.storeObservations({...teacher,classes:[...teacher.classes]},lesson,controlledObservations(fixture.sentences,fixture.quality,input.objectives),"Controlled fixture");
      if(fixture.key!=="F"){
        store.saveAudio({...teacher,classes:[...teacher.classes]},lesson.id,{bytes:Buffer.alloc(0),mime:"synthetic",duration:100});
        store.reviewAudio({...officer,classes:[...officer.classes]},lesson.id,store.recording(lesson.id)!.version,demoSpans(fixture.en,fixture.te,fixture.hi),"",true);
      }
    }
    const board=store.board({...officer,classes:[...officer.classes]});
    const show=store.board({...officer,classes:[...officer.classes]});
    assert.deepEqual(board.alerts.map(item=>item.id),show.alerts.map(item=>item.id));
    assert.equal(new Set(board.alerts.map(item=>item.id)).size,board.alerts.length);
    for(const fixture of lessonCases){
      const report=board.reports.find(item=>item.title.startsWith(`Scenario ${fixture.key} `))!;
      results.push({key:fixture.key,academic:report.rating?.academic,combined:report.rating?.overall,language:report.language.status,policyScore:report.language.score,
        factors:report.rating?.factors,coverage:report.rating?.coverage.percentage,findings:report.review?.findings.length,
        alerts:board.alerts.filter(item=>item.lesson===report.id).map(item=>item.rule)});
    }
    const [a,b,c,d,e,f,g]=results;
    assert.ok(a.academic!>b.academic!&&b.academic!>c.academic!);
    assert.deepEqual(a.alerts,[]);
    assert.deepEqual(d.alerts,["Language policy review"]);
    assert.equal(a.academic,d.academic);
    assert.equal(e.language,"Met");assert.ok(e.alerts.includes("Scientific accuracy review"));
    assert.equal(f.academic,null);assert.deepEqual(f.alerts,["Insufficient evidence"]);
    assert.equal(g.coverage,100);
    const compositions={A:[100,0,0],B:[0,100,0],C:[0,0,100],D:[60,40,0],E:[60,0,40],F:[60,20,20],G:[30,40,30],I:[0,100,0]} as const;
    const fairness=Object.entries(fairnessVersions).map(([key,codes])=>{
      const sentence=equivalentLesson(codes),objectives=objectivesFor(3,circuitObjectives);
      const assessment=validateLessonObservations(controlledObservations(sentence,"strong"),sentence.join(" "),objectives,false);
      const [en,te,hi]=compositions[key as keyof typeof compositions];
      const result=calculateLesson(assessment,lessonWeights,language(en,te,hi));
      const owner={...teacher,classes:[...teacher.classes]}, reviewer={...officer,classes:[...officer.classes]};
      const saved=store.save(owner,{...plan,title:`Fairness ${key}`,objectives:circuitObjectives,transcript:sentence.join(" ")})!;
      store.storeObservations(owner,saved,controlledObservations(sentence,"strong"),"Controlled fixture");
      store.saveAudio(owner,saved.id,{bytes:Buffer.alloc(0),mime:"synthetic",duration:100});
      store.reviewAudio(reviewer,saved.id,store.recording(saved.id)!.version,demoSpans(en,te,hi),"",true);
      const alerts=store.board(reviewer).alerts.filter(alert=>alert.lesson===saved.id).map(alert=>alert.rule);
      assert.deepEqual(alerts,en<60?["Language policy review"]:[]);
      return {key,en,te,hi,academic:result.academic,combined:result.overall,policyScore:result.factors.language,factors:result.factors,coverage:result.coverage.percentage,alerts};
    });
    assert.ok(fairness.every(item=>item.academic===a.academic&&item.coverage===100));
    for(const [fixture,rule] of [[lessonCases[4],"Repeated academic support"],[lessonCases[0],"Recognition review"]] as const) {
      for(let i=1;i<=5;i++) {
        const owner={...teacher,classes:[...teacher.classes]}, reviewer={...officer,classes:[...officer.classes]};
        const lesson=store.save(owner,{...plan,date:`2026-11-2${i}`,title:`${fixture.key} reviewed ${i}`,objectives:circuitObjectives,transcript:fixture.sentences.join(" ")})!;
        store.storeObservations(owner,lesson,controlledObservations(fixture.sentences,fixture.quality),"Controlled fixture");
        assert.ok(store.review(reviewer,lesson,store.detail(lesson).basis));
        assert.equal(store.board(reviewer).alerts.filter(alert=>alert.rule===rule).length,i<5?0:1);
      }
    }
    await mkdir("artifacts/ncert-evaluation",{recursive:true});
    await writeFile("artifacts/ncert-evaluation/controlled-results.json",JSON.stringify({results,fairness},null,2)+"\n");
  }finally{db.close();}
});

async function listen(server:ReturnType<typeof createApp>){
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { client(){let cookie="";return async (path:string,method="GET",value?:unknown)=>{
    const binary=value instanceof Uint8Array;
    const res=await fetch(base+path,{method,headers:{cookie,...(value!==undefined?{"Content-Type":binary?"audio/wav":"application/json"}:{})},
      body:value===undefined?undefined:binary?value as BodyInit:JSON.stringify(value)});
    cookie=res.headers.get("set-cookie")?.split(";")[0]??cookie;return res;
  };},close:()=>new Promise<void>(resolve=>{server.close(()=>resolve());server.closeAllConnections();})};
}

function wavFixture(){
  const bytes=Buffer.alloc(44+100*16000);
  bytes.write("RIFF");bytes.writeUInt32LE(bytes.length-8,4);bytes.write("WAVEfmt ",8);bytes.writeUInt32LE(16,16);
  bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);bytes.writeUInt32LE(8000,24);bytes.writeUInt32LE(16000,28);
  bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write("data",36);bytes.writeUInt32LE(bytes.length-44,40);return bytes;
}

test("NCERT HTTP protects lessons, stores audio and scoped revisions, and preserves reports after restart",async t=>{
  for(const [name,value] of Object.entries({GEMINI_MODEL:"gemini-3.5-flash-lite",GEMINI_API_KEY:"mock-key",CARTESIA_API_KEY:"mock-key"})){
    const before=process.env[name];process.env[name]=value;
    t.after(()=>{if(before===undefined)delete process.env[name];else process.env[name]=before;});
  }
  const real=globalThis.fetch;
  const calls:string[]=[];
  const excellent=lessonCases[0], poor=lessonCases[4];
  t.mock.method(globalThis,"fetch",async (url:string,init?:RequestInit)=>{
    if(url.startsWith("http://127.0.0.1:"))return real(url,init);
    if(url==="https://api.cartesia.ai/stt"){
      const form=init?.body as FormData,lang=String(form.get("language"));calls.push(lang);
      assert.equal(form.get("timestamp_granularities[]"),"word");
      return Response.json({text:equivalentLesson([lang as "te"]).join(" "),
        ...(lang==="hi"?{}:{words:[{word:"fixture",start:0.1,end:0.5}]})});
    }
    assert.match(url,/generativelanguage\.googleapis\.com\/.*:generateContent/);
    const body=JSON.parse(String(init?.body));
    const data=JSON.parse(body.contents[0].parts[0].text);
    if(Array.isArray(data.words)) {
      calls.push("language");
      const language=/\p{Script=Telugu}/u.test(data.original)?"te":"en";
      return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({ranges:[{start:1,end:data.words.length,language}]})}]}}]});
    }
    calls.push("gemini");assert.equal(data.objectives.length,4);
    const fixture=/\p{Script=Telugu}/u.test(data.segments[0].text)?{...excellent,sentences:equivalentLesson(["te"])}:
      data.segments.some((item:{text:string})=>item.text===poor.sentences[0])?poor:excellent;
    const observations=controlledObservations(fixture.sentences,fixture.quality);
    return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify(observations)}]}}]});
  });
  await mkdir("artifacts",{recursive:true});
  const folder=await mkdtemp(resolve("artifacts","ncert-test-"));
  const filename=join(folder,"test.sqlite");
  let server=await listen(createApp(filename));
  try{
    const db=new DatabaseSync(filename);
    db.exec(`INSERT INTO schools VALUES ('ncert-other','Fictional second school');INSERT INTO classrooms VALUES ('ncert-other','Class 7');
      INSERT INTO users SELECT 'NCERTOUT','Outside officer',role,'ncert-other',salt,password_hash FROM users WHERE id='EDO1001';
      INSERT INTO users SELECT 'NCERTOWN','Another teacher',role,school_id,salt,password_hash FROM users WHERE id='TCH1001';
      INSERT INTO class_memberships VALUES ('NCERTOWN','clearn-demo','Class 7');`);db.close();
    const teacher=server.client(),officer=server.client(),student=server.client(),outside=server.client(),otherTeacher=server.client();
    for(const [client,id] of [[teacher,"TCH1001"],[officer,"EDO1001"],[student,"STU1001"],[outside,"NCERTOUT"],[otherTeacher,"NCERTOWN"]] as const)
      assert.equal((await client("/api/login","POST",{id,password:"Demo1234"})).status,200);
    assert.equal((await student("/api/ncert/library")).status,403);
    assert.equal((await outside("/api/ncert/dashboard?school=clearn-demo")).status,403);
    assert.equal((await officer("/api/ncert/policy","PUT",{weights:{...lessonWeights,language:30}})).status,400);
    const payload=(item:typeof excellent|typeof poor)=>({...plan,title:item.title,objectives:circuitObjectives,transcript:item.sentences.join(" ")});
    const good=await teacher("/api/ncert/lessons","POST",payload(excellent)).then(r=>r.json());
    const bad=await teacher("/api/ncert/lessons","POST",payload(poor)).then(r=>r.json());
    const path=`/api/ncert/lessons/${bad.id}`;
    assert.equal((await outside(path)).status,404);assert.equal((await otherTeacher(path)).status,404);
    assert.equal((await teacher(`${path}/audio`,"POST",wavFixture())).status,400);
    const saved=await teacher(`${path}/audio?consent=yes`,"POST",wavFixture());
    assert.equal(saved.status,201);const clip=(await saved.json()).recording;
    assert.equal((await outside(`${path}/audio`)).status,404);
    assert.equal((await officer(`${path}/audio`)).headers.get("cache-control"),"private, no-store");
    for(const lang of ["en","te","hi"]){
      const draft=await teacher(`${path}/transcribe/${lang}`,"POST").then(r=>r.json());
      assert.equal(draft.language,lang);
      assert.deepEqual(draft.words,lang==="hi"?[]:[{word:"fixture",start:0.1,end:0.5}]);
    }
    assert.equal((await teacher(path).then(r=>r.json())).language.classifiedSeconds,0);
    assert.equal((await teacher(`${path}/evaluate`,"POST")).status,409);
    const verification={audioVersion:clip.version,audioVerification:"confirmed"};
    assert.equal((await teacher(path,"PUT",{...payload(poor),...verification,audioVersion:"replaced",revision:bad.revision})).status,409);
    const uncertain=await teacher(path,"PUT",{...payload(poor),...verification,audioVerification:"uncertain",revision:bad.revision}).then(r=>r.json());
    const withheld=await teacher(`${path}/evaluate`,"POST").then(r=>r.json());
    assert.equal(withheld.audioTranscriptStatus,"uncertain");assert.equal(withheld.rating,undefined);
    const requests=(await officer("/api/ncert/dashboard").then(r=>r.json())).alerts.filter((item:{lesson:string})=>item.lesson===bad.id);
    assert.deepEqual(requests.map((item:{rule:string})=>item.rule),["Transcript review required"]);
    const pendingAnswer=await officer("/api/ncert/query","POST",{query:"Which lessons require academic review?"}).then(r=>r.json());
    assert.match(pendingAnswer.evidence.find((item:{lesson:string})=>item.lesson===bad.id)?.text,/ratings withheld/);
    assert.deepEqual(calls,["en","te","hi"]);
    const confirmed=await teacher(path,"PUT",{...payload(poor),...verification,revision:uncertain.revision}).then(r=>r.json());
    assert.equal(confirmed.audioTranscriptStatus,"confirmed");
    assert.equal((await teacher(`${path}/review-audio`,"POST",{})).status,403);
    const reviewAudio=(en:number,te:number,exception="")=>officer(`${path}/review-audio`,"POST",{confirmed:true,spans:demoSpans(en,te,0),version:clip.version,exception});
    const reviewed=await reviewAudio(100,0);
    assert.equal(reviewed.status,200);
    const goodResult=await teacher(`/api/ncert/lessons/${good.id}/evaluate`,"POST").then(r=>r.json());
    const badResult=await teacher(`${path}/evaluate`,"POST").then(r=>r.json());
    assert.ok(goodResult.rating.academic>badResult.rating.academic);
    assert.equal(goodResult.rating.overall,null);assert.ok(badResult.rating.overall<4);
    assert.equal(goodResult.estimatedOverall,9.8);assert.equal(goodResult.estimatedLanguage.status,"Estimated met");
    assert.equal(goodResult.language.classifiedSeconds,0);
    const corrected=await reviewAudio(20,80).then(r=>r.json());
    assert.equal(corrected.language.status,"Below target");
    assert.ok((await officer("/api/ncert/dashboard").then(r=>r.json())).alerts.some((item:{lesson:string;rule:string})=>item.lesson===bad.id&&item.rule==="Language policy review"));
    const exception=await reviewAudio(20,80,"Approved bilingual explanation").then(r=>r.json());
    assert.equal(exception.language.status,"Exempt");assert.equal(exception.estimatedOverall,null);
    assert.equal((await reviewAudio(100,0)).status,200);
    await teacher(`/api/ncert/lessons/${good.id}/evaluate`,"POST");
    assert.equal((await teacher(`${path}/evaluate`,"POST")).status,200);
    assert.deepEqual(calls,["en","te","hi","gemini","language","gemini"]);
    const telugu=await teacher("/api/ncert/lessons","POST",{...payload(excellent),title:"Telugu transcript estimate",transcript:equivalentLesson(["te"]).join(" ")}).then(r=>r.json());
    const teluguPath=`/api/ncert/lessons/${telugu.id}`;
    const estimated=await teacher(`${teluguPath}/evaluate`,"POST").then(r=>r.json());
    assert.equal(estimated.estimatedLanguage.status,"Estimated below target");
    assert.equal(estimated.rating.academic,goodResult.rating.academic);
    async function languageAlerts(){
      const board=await officer("/api/ncert/dashboard").then(r=>r.json());
      return board.alerts.filter((item:{lesson:string;rule:string})=>item.lesson===telugu.id&&item.rule.startsWith("Language policy"));
    }
    const requestsForTelugu=await languageAlerts();
    assert.deepEqual(requestsForTelugu.map((item:{rule:string})=>item.rule),["Language policy verification request"]);
    assert.equal((await languageAlerts())[0].id,requestsForTelugu[0].id);
    const board=await officer("/api/ncert/dashboard").then(r=>r.json());
    const alert=board.alerts.find((item:{lesson:string;rule:string})=>item.lesson===bad.id&&item.rule==="Scientific accuracy review");
    assert.ok(alert);
    assert.equal((await officer(`/api/ncert/alerts/${alert.id}`,"PUT",{status:"Request evidence"})).status,200);
    const answer=await officer("/api/ncert/query","POST",{query:"Which lessons require academic review?"}).then(r=>r.json());
    assert.ok(answer.evidence.some((item:{lesson:string})=>item.lesson===bad.id));
    const changed=await teacher(path,"PUT",{...payload(excellent),...verification,revision:confirmed.revision}).then(r=>r.json());
    assert.equal(changed.revision,4);assert.equal(changed.rating,undefined);
    assert.ok(!(await officer("/api/ncert/dashboard").then(r=>r.json())).alerts.some((item:{id:string})=>item.id===alert.id));
    assert.equal((await teacher(`${path}/evaluate`,"POST")).status,200);
    await server.close();server=await listen(createApp(filename,{demo:true}));
    const back=server.client();await back("/api/login","POST",{id:"EDO1001",password:"Demo1234"});
    const reopened=await back(path).then(r=>r.json());assert.equal(reopened.revision,4);assert.equal(reopened.history.length,4);
    assert.equal(reopened.rating.overall,9.8);assert.equal((await back(`${path}/audio`)).status,200);
    assert.equal((await back(teluguPath).then(r=>r.json())).estimatedLanguage.status,"Estimated below target");
    await server.close();server=await listen(createApp(filename,{readOnly:true}));
    const judge=server.client();await judge("/api/login","POST",{id:"EDO1001",password:"Demo1234"});
    assert.equal((await judge(path)).status,404);assert.equal((await judge("/api/ncert/dashboard").then(r=>r.json())).reports.length,7);
    assert.equal((await judge("/api/ncert/policy","PUT",{})).status,403);
    assert.equal(calls.length,9);
  }finally{await server.close();await rm(folder,{recursive:true,force:true});}
});
