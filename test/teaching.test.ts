import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createApp } from "../src/server.ts";
import { curriculumEvidence } from "../src/teaching.ts";
import { checks, defaultWeights, languageSummary, validateMarks, validateSpans, weightedScore, type Span } from "../src/teaching-rubric.ts";

const scope={classLevel:"Class 6",subject:"Mathematics",from:"2026-11-01",to:"2026-11-30"};
const transcript="Today we use paper to explain equivalent fractions and the same amount. Fold the paper into four equal parts, colour two, and compare with a half. Revisit why equal parts matter at the end.";
const intervals:Span[]=[{start:0,end:16,kind:"en"},{start:16,end:24,kind:"te"},{start:24,end:26,kind:"hi"},
  {start:26,end:27,kind:"uncertain"},{start:27,end:28,kind:"student"},{start:28,end:30,kind:"noise"}];

test("teaching rubric keeps uncertainty separate and requires numeric and transcript evidence",()=>{
  assert.deepEqual(validateSpans(intervals,30),intervals);
  assert.equal(validateSpans([...intervals,{start:4,end:5,kind:"noise"}],30),undefined);
  assert.equal(validateSpans([{start:0,end:31,kind:"en"}],30),undefined);
  const summary=languageSummary([{duration:30,spans:intervals,reviewed:true,synthetic:false}]);
  assert.equal(summary.english,61.54);
  assert.equal(summary.coverage,96.3);
  assert.equal(summary.teacher,26);
  assert.equal(summary.excluded,3);
  assert.equal(summary.uncertain,1);
  assert.equal(languageSummary([{duration:30,spans:intervals,reviewed:false,synthetic:false}]).english,null);
  assert.equal(languageSummary([{duration:50,spans:intervals,reviewed:true,synthetic:false}]).english,null);
  const ratings={clarity:8,coverage:10,language:9,examples:8,understanding:6,structure:10};
  assert.equal(weightedScore(ratings,defaultWeights),8.45);
  assert.equal(weightedScore({...ratings,understanding:null},defaultWeights),null);
  assert.equal(weightedScore(ratings,{...defaultWeights,language:16}),null);
  assert.equal(validateMarks([{factor:"clarity",check:checks.clarity[0],result:"met",quote:"Invented passage that never appeared.",reason:"Wrong input"}],transcript).length,0);
  const plan={chapter:"Fractions",topic:"Number sense",concept:"Equivalence",terms:["equivalent fractions","same amount"],scheduled:"2026-11-05",followup:""};
  const evidence=curriculumEvidence(plan,[{id:"a",title:"Fixture",transcript}]);
  assert.equal(evidence.status,"Fully evidenced");
  assert.ok(evidence.evidence.every(item=>transcript.includes(item.quote)));
  assert.equal(curriculumEvidence({...plan,terms:["equivalent fractions","exact cue absent"]},[{id:"a",title:"Fixture",transcript}]).status,"Partially evidenced");
  assert.equal(curriculumEvidence({...plan,terms:["use paper to explaination"]},[{id:"a",title:"Fixture",transcript}]).evidence.length,0);
});

async function serverFor(server: ReturnType<typeof createApp>) {
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const base=`http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {client(){
    let cookie="";
    return async (path:string,method="GET",value?:unknown) => {
      const form=value instanceof FormData;
      const binary=value instanceof Uint8Array;
      const response=await fetch(base+path,{method,headers:{cookie,...(form||value===undefined?{}:{"Content-Type":binary?"audio/wav":"application/json"})},
        body:value===undefined?undefined:form||binary?value as BodyInit:JSON.stringify(value)});
      cookie=response.headers.get("set-cookie")?.split(";")[0]??cookie;
      return response;
    };
  },close:()=>new Promise<void>(done=>{server.close(()=>done());server.closeAllConnections();})};
}

const login=(client:ReturnType<Awaited<ReturnType<typeof serverFor>>["client"]>,id:string)=>client("/api/login","POST",{id,password:"Demo1234"});
const dashboard=`/api/teaching/dashboard?${new URLSearchParams(scope)}`;

function fixtureWav() {
  const bytes=new Uint8Array(44+30*8000*2), header=Buffer.from(bytes.buffer);
  header.write("RIFF");header.writeUInt32LE(bytes.length-8,4);header.write("WAVEfmt ",8);header.writeUInt32LE(16,16);
  header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(8000,24);header.writeUInt32LE(16000,28);
  header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write("data",36);header.writeUInt32LE(bytes.length-44,40);
  return bytes;
}

test("teaching reports scope private evidence, cache validated rubric, persist policy and record human review",async t=>{
  for (const name of ["GEMINI_API_KEY","CARTESIA_API_KEY"]) {
    const before=process.env[name];process.env[name]="mock-key";
    t.after(()=>{if(before===undefined)delete process.env[name];else process.env[name]=before;});
  }
  const beforeModel=process.env.GEMINI_MODEL;process.env.GEMINI_MODEL="gemini-3.5-flash-lite";
  t.after(()=>{if(beforeModel===undefined)delete process.env.GEMINI_MODEL;else process.env.GEMINI_MODEL=beforeModel;});
  const network=globalThis.fetch;
  let gemini=0,stt=0;
  t.mock.method(globalThis,"fetch",async (url:string,init?:RequestInit)=>{
    if(url.startsWith("http://127.0.0.1:"))return network(url,init);
    if(url==="https://api.cartesia.ai/stt") {stt++;return Response.json({text:"Which teachers meet the English usage target?"});}
    assert.match(url,/^https:\/\/generativelanguage\.googleapis\.com\/.+:generateContent$/);
    if(++gemini===1)return new Response(null,{status:503});
    const request=JSON.parse(String(init?.body));
    const {transcript:source}=JSON.parse(request.contents[0].parts[0].text);
    assert.match(request.systemInstruction.parts[0].text,/quoted data/);
    const quote=source.split(". ")[0];
    const marks=Object.entries(checks).flatMap(([factor,items])=>items.map(check=>({factor,check,quote,result:"met",reason:"Fictional controlled observation"})));
    return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({marks})}]}}]});
  });
  await mkdir("artifacts",{recursive:true});
  const path=await mkdtemp(resolve("artifacts","teaching-test-"));
  const file=join(path,"clearn.sqlite");
  let app=await serverFor(createApp(file));
  try {
    const db=new DatabaseSync(file);
    db.exec(`INSERT INTO schools VALUES ('fictional-other','Different fictional school');
      INSERT INTO classrooms VALUES ('fictional-other','Class 6');
      INSERT INTO users SELECT 'OFFOTHER','Other officer',role,'fictional-other',salt,password_hash FROM users WHERE id='EDO1001';
      INSERT INTO users SELECT 'TCHOTHER','Other teacher',role,school_id,salt,password_hash FROM users WHERE id='TCH1001';
      INSERT INTO class_memberships VALUES ('TCHOTHER','clearn-demo','Class 5');`);
    db.close();
    const teacher=app.client(),officer=app.client(),parent=app.client(),other=app.client(),restricted=app.client();
    for(const [client,id] of [[teacher,"TCH1001"],[officer,"EDO1001"],[parent,"PAR1001"],[other,"OFFOTHER"],[restricted,"TCHOTHER"]] as const) assert.equal((await login(client,id)).status,200);
    assert.equal((await parent(dashboard)).status,403);
    assert.equal((await restricted(dashboard)).status,403);
    assert.equal((await officer(dashboard).then(r=>r.json())).policy.target,60);
    assert.equal((await teacher("/api/teaching/policy","PUT",{})).status,403);
    assert.equal((await officer("/api/teaching/policy","PUT",{enabled:true,target:65,weights:{...defaultWeights,language:16}})).status,400);
    assert.equal((await officer("/api/teaching/policy","PUT",{enabled:true,target:65,weights:defaultWeights})).status,200);
    const plan={...scope,chapter:"Illustrative fractions",topic:"Equivalence",concept:"Equivalent fractions",scheduled:"2026-11-18",terms:"equivalent fractions, same amount"};
    assert.equal((await teacher("/api/teaching/plan","PUT",plan)).status,200);
    assert.equal((await officer("/api/teaching/plan","PUT",{...plan,concept:"Future fractions",scheduled:"2026-12-15"})).status,200);
    const audio=fixtureWav();
    const ids=[];
    for(let i=0;i<2;i++) {
      const draft=await teacher("/api/drafts","POST",{...scope,title:`Fixture lesson ${i+1}`,topic:"Equivalence",lessonDate:"2026-11-20",transcript}).then(r=>r.json());
      assert.equal((await teacher(`/api/drafts/${draft.id}/publish`,"POST",{revision:draft.revision})).status,200);
      const detail=`/api/teaching/lessons/${draft.id}`;ids.push(detail);
      assert.equal((await other(detail)).status,404);
      assert.equal((await restricted(detail)).status,404);
      const form=new FormData();form.set("audio",new Blob([audio],{type:"audio/wav"}),"fictional.wav");form.set("consent","yes");form.set("spans",JSON.stringify(intervals));
      assert.equal((await teacher(`${detail}/audio`,"POST",form)).status,201);
      assert.equal((await officer(`${detail}/audio`)).headers.get("cache-control"),"private, no-store");
      assert.equal((await other(`${detail}/audio`)).status,404);
      const recording=await officer(detail).then(r=>r.json());
      assert.equal(recording.audio.reviewed,false);
      assert.equal((await officer(`${detail}/confirm-audio`,"POST",{confirmed:true,version:"outdated"})).status,409);
      assert.equal((await officer(`${detail}/confirm-audio`,"POST",{confirmed:true,version:recording.audio.version})).status,200);
      assert.equal((await teacher(`${detail}/analyse`,"POST")).status,200);
      assert.equal((await officer(`${detail}/analyse`,"POST").then(r=>r.json())).cached,true);
    }
    assert.equal(gemini,3);
    const board=await officer(dashboard).then(r=>r.json());
    const [report]=board.reports;
    assert.equal(report.eligible,2);assert.equal(report.analysed,2);assert.equal(report.rated.clarity,10);assert.equal(report.rated.examples,10);
    assert.equal(report.full,1);assert.equal(report.coverage.length,1);assert.equal(report.language.english,61.54);
    assert.equal(report.overall,null);assert.deepEqual(board.rankings,[]);
    assert.equal((await other(dashboard).then(r=>r.json())).reports.length,0);
    assert.equal((await teacher("/api/teaching/review","POST",{...scope,teacher:report.id,action:"Review requested",note:"Please check context."})).status,200);
    assert.equal((await officer("/api/teaching/review","POST",{...scope,teacher:report.id,action:"Reviewed",confirmed:true,basis:report.basis})).status,200);
    const notification=board.notifications.find((item:{category:string})=>item.category==="Language support");assert.ok(notification);
    assert.equal((await officer(`/api/teaching/notifications/${notification.id}`,"PUT",{status:"Investigating"})).status,200);
    const later=await officer(dashboard).then(r=>r.json());
    assert.equal(later.reports[0].reviewed,true); assert.equal(later.notifications.length,board.notifications.length);
    assert.equal(later.notifications.find((item:{id:string})=>item.id===notification.id).status,"Investigating");
    const voice=await officer("/api/transcriptions","POST",audio).then(r=>r.json());
    assert.equal(stt,1);
    const answer=await officer("/api/teaching/query","POST",{...scope,query:voice.transcript}).then(r=>r.json());
    assert.match(answer.answer,/0 of 1 teachers/);assert.match(answer.evidence[0],/61.54%/);
    const detail=await teacher(ids[0]).then(r=>r.json());
    assert.equal((await teacher(`${ids[0]}/correction`,"PUT",{version:detail.version,transcript:`${transcript} This is a verified correction.`})).status,200);
    const changed=await teacher(ids[0]).then(r=>r.json());
    assert.equal(changed.original,transcript);assert.equal(changed.marks.length,0);
    assert.equal((await officer(dashboard).then(r=>r.json())).reports[0].reviewed,false);
    const clip=await officer(ids[0]).then(r=>r.json());
    assert.equal((await officer(`${ids[0]}/confirm-audio`,"POST",{confirmed:true,version:clip.audio.version,exception:"Telugu concept bridging"})).status,200);
    assert.equal((await officer(dashboard).then(r=>r.json())).notifications.some((item:{category:string})=>item.category==="Language support"),false);
    await app.close();app=await serverFor(createApp(file,{demo:true}));
    const reopened=app.client();await login(reopened,"EDO1001");
    assert.equal((await reopened(dashboard).then(r=>r.json())).policy.target,65);
    assert.equal((await reopened(ids[0]).then(r=>r.json())).audio.exception,"Telugu concept bridging");
  } finally {await app.close();await rm(path,{recursive:true,force:true});}
});

test("read-only teaching demo computes eligible comparisons and rejects changes",async()=>{
  const app=await serverFor(createApp(":memory:",{readOnly:true}));
  try {
    const officer=app.client(),teacher=app.client();await login(officer,"EDO1001");await login(teacher,"TCH1001");
    const calendar=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kolkata"});
    const day=(days:number)=>calendar.format(new Date(Date.now()-days*86_400_000));
    const demonstration={...scope,from:day(45),to:day(0)};
    const route=`/api/teaching/dashboard?${new URLSearchParams(demonstration)}`;
    const result=await officer(route).then(r=>r.json());
    assert.equal(result.demo,true);assert.equal(result.reports.length,3);assert.equal(result.rankings.length,2);
    assert.ok(result.reports.some((report:{eligible:number;overall:number|null})=>report.eligible===2&&report.overall===null));
    assert.ok(result.notifications.some((notice:{category:string})=>notice.category.includes("recognition")));
    assert.ok(result.notifications.some((notice:{category:string})=>notice.category.includes("support")));
    assert.equal((await teacher(route).then(r=>r.json())).reports.length,1);
    const answer=await officer("/api/teaching/query","POST",{...demonstration,query:"Which teachers meet the English target?"}).then(r=>r.json());
    assert.match(answer.answer,/1 of 2/);
    assert.equal((await officer("/api/teaching/policy","PUT",{})).status,403);
    assert.equal((await officer("/api/teaching/review","POST",{})).status,403);
  } finally {await app.close();}
});
