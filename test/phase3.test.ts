import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../src/server.ts";
import { feedbackTheme, insights } from "../src/insights.ts";
import { assessments, validateItems } from "../src/assessment.ts";
import { access } from "../src/access.ts";
import { classroom } from "../src/classroom.ts";
import { openStore } from "../src/db.ts";
import { request, SmokeError } from "../src/http.ts";

type Server = ReturnType<typeof createApp>;
async function run(server: Server) {
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    client() {
      let cookie="";
      async function call(path:string,method="GET",value?:unknown,headers:Record<string,string>={}) {
        const payload = value instanceof FormData || value instanceof Uint8Array ? value : value ? JSON.stringify(value) : undefined;
        const response=await fetch(base+path,{method,headers:{ cookie,...(typeof payload==="string"?{"Content-Type":"application/json"}:{}),...headers },
          ...(payload?{body:payload as BodyInit}:{})});
        if(response.headers.has("set-cookie"))cookie=response.headers.get("set-cookie")!.split(";")[0];
        return response;
      }
      return {call,login:(id:string,password="Demo1234")=> call("/api/login","POST",{id,password})};
    },
    close: () => new Promise<void>((done,reject)=>server.close(error=>error?reject(error):done())),
  };
}

test("session expiry and throttle are enforced by the server",async()=>{
  const server=await run(createApp(":memory:",{demo:true,sessionLifetime:350}));
  try{
    const client=server.client();
    assert.equal((await client.login("STU1001")).status,200);
    assert.equal((await client.call("/api/lessons")).status,200);
    await new Promise(r=>setTimeout(r,420));
    assert.equal((await client.call("/api/lessons")).status,401);
    for(let i=0;i<11;i++)assert.equal((await client.login("STU1001","wrong")).status,401);
    assert.equal((await client.login("STU1001")).status,429);
  } finally {await server.close();}
});

test("cross-account records, attendance and original message audio remain scoped",async()=>{
  await mkdir("artifacts",{recursive:true});
  const temporary=await mkdtemp(resolve("artifacts","scope-test-"));
  const filename=join(temporary,"test.sqlite");
  const app=createApp(filename,{demo:true});
  const fixtures=new DatabaseSync(filename);
  fixtures.exec(`
    INSERT INTO schools VALUES ('other-test','Test School');
    INSERT INTO classrooms VALUES ('other-test','Class 6');
    INSERT INTO users SELECT 'EDOOTHER','Other officer',role,'other-test',salt,password_hash FROM users WHERE id='EDO1001';
    INSERT INTO users SELECT 'PAROTHER','Other parent',role,school_id,salt,password_hash FROM users WHERE id='PAR1001';
    INSERT INTO users SELECT 'TCHOTHER','Other teacher',role,school_id,salt,password_hash FROM users WHERE id='TCH1001';
    INSERT INTO users SELECT 'STUOTHER','Other learner',role,school_id,salt,password_hash FROM users WHERE id='STU1001';
    INSERT INTO class_memberships VALUES ('TCHOTHER','clearn-demo','Class 5'),('STUOTHER','clearn-demo','Class 6');
  `);
  fixtures.close();
  const server=await run(app);
  const student=server.client(), teacher=server.client(), parent=server.client(), officer=server.client();
  try{
    await student.login("STU1001"); await teacher.login("TCH1001");await parent.login("PAR1001");await officer.login("EDOOTHER");
    assert.equal((await officer.call("/api/lessons/sample-fractions")).status,404);
    assert.equal((await (await officer.call("/api/insights")).json()).lessons.length,0);
    const source="/api/attendance/sample-fractions";
    assert.equal((await (await student.call("/api/missed")).json())[0].sample,1);
    const restricted=server.client();await restricted.login("TCHOTHER");
    assert.equal((await restricted.call(source)).status,404);
    assert.equal((await restricted.call("/api/drafts","POST",{title:"Unavailable class",classLevel:"Class 6",subject:"Mathematics"})).status,403);
    await teacher.call(source,"POST",{studentId:"STU1001",status:"present"});
    assert.deepEqual(await (await student.call("/api/missed")).json(),[]);
    await teacher.call(source,"POST",{studentId:"STU1001",status:"absent"});
    const match=await (await student.call("/api/explore","POST",{query:"Show me a video about fractions"})).json();
    assert.equal(match.resources[0].id,"demo-fractions");
    assert.equal((await student.call("/api/resources/demo-water/media")).status,404);
    const video=await student.call("/api/resources/demo-fractions/media","GET",undefined,{Range:"bytes=0-63"});
    assert.equal(video.status,206);
    assert.equal(Buffer.from(await video.arrayBuffer()).toString("ascii",4,8),"ftyp");
    assert.equal((await student.call("/api/assessments/sample-fractions","POST")).status,503);
    const question="/api/lessons/sample-fractions/questions";
    const savedQuestion=await (await student.call(question,"POST",{question:"What is equivalent fractions?"})).json();
    const second=server.client();await second.login("STUOTHER");
    assert.deepEqual(await (await second.call(question)).json(),[]);
    const wav=await readFile(new URL("../fixtures/classroom-question.wav",import.meta.url));
    const records = new DatabaseSync(filename);
    try {
      records.prepare("UPDATE questions SET source='gemini',audio=? WHERE id=?").run(wav,savedQuestion.id);
      const answerAudio=`/api/questions/${savedQuestion.id}/audio`;
      assert.equal((await student.call(answerAudio)).status,200);
      assert.equal((await second.call(answerAudio)).status,404);
      records.exec("DELETE FROM class_memberships WHERE user_id='STU1001'; INSERT INTO class_memberships VALUES ('STU1001','clearn-demo','Class 5');");
      assert.equal((await student.call(answerAudio)).status,404);
      records.exec("DELETE FROM class_memberships WHERE user_id='STU1001'; INSERT INTO class_memberships VALUES ('STU1001','clearn-demo','Class 6');");
    } finally { records.close(); }
    assert.equal((await parent.call("/api/conversations","POST",{student:"STUOTHER",teacher:"TCH1001"})).status,404);
    const thread=await (await parent.call("/api/conversations","POST",{student:"STU1001",teacher:"TCH1001"})).json();
    const other=server.client();await other.login("PAROTHER");
    assert.deepEqual(await (await other.call("/api/parent")).json(),[]);
    assert.equal((await other.call(`/api/conversations/${thread.id}`)).status,404);
    const form=new FormData();
    form.append("transcript","What should we revise in the fictional fractions lesson?");
    form.append("audio",new Blob([new Uint8Array(wav)],{type:"audio/wav"}),"message.wav");
    const sent=await parent.call(`/api/conversations/${thread.id}/messages`,"POST",form);
    assert.equal(sent.status,201);
    const {id}=await sent.json();
    assert.equal((await restricted.call(`/api/messages/${id}/audio`)).status,404);
    assert.deepEqual(Buffer.from(await (await teacher.call(`/api/messages/${id}/audio`)).arrayBuffer()),wav);
    const range = await teacher.call(`/api/messages/${id}/audio`, "GET", undefined, { Range: "bytes=0-43" });
    assert.equal(range.status, 206);
    assert.equal(range.headers.get("content-range"), `bytes 0-43/${wav.length}`);
    assert.deepEqual(Buffer.from(await range.arrayBuffer()), wav.subarray(0, 44));
    assert.equal((await teacher.call(`/api/conversations/${thread.id}/resolve`,"POST")).status,200);
  } finally {await server.close();await rm(temporary,{recursive:true,force:true});}
});

test("assessment rejects fabricated sources and feedback themes work with reviewed text",()=>{
  const evidence=[{id:"real",text:"One half and two fourths cover equal areas of the same whole."}];
  const valid=Array.from({length:3},(_,n)=>({prompt:`Question ${n}`,rubric:"Compare equal area.",concept:"Equivalent fractions",evidenceIds:["real"]}));
  assert.equal(validateItems(valid,evidence).length,3);
  assert.throws(()=>validateItems([...valid.slice(0,2),{...valid[2],evidenceIds:["invented"]}],evidence));
  assert.equal(feedbackTheme("I missed the explanation."),"Missed explanation");
});

test("an unrelated answer contributes to the sample size without becoming a learning gap", () => {
  const store = openStore(":memory:");
  try {
    classroom(store.db);
    const assessment = assessments(store.db);
    const academic = insights(store.db);
    const officer = access(store.db, 3600).user("EDO1001")!;
    const lesson = store.get("sample-fractions")!;
    const items = validateItems(["What is a fraction?", "Why is two fourths equal to one half?", "Show this with folded paper."].map(prompt => ({
      prompt, rubric: "Refer to equal parts of the same whole.", concept: "Equivalent fractions", evidenceIds: [lesson.segments[0].id],
    })), lesson.segments);
    assessment.save(lesson.id, lesson.revision, items);
    assessment.attempt(lesson.id, lesson.revision, 0, "STU1001", "It rained yesterday.", {
      level: "Insufficient evidence", explanation: "The response is unrelated.", feedback: "Describe a part of a whole.", revision: "Use equal parts.",
    }, items[0]);
    const first = academic.dashboard(officer, [lesson]);
    assert.equal(first.indicatorCount, 1);
    assert.equal(first.outcomes["Insufficient evidence"], 1);
    assert.deepEqual(first.gaps, []);
    assessment.attempt(lesson.id, lesson.revision, 1, "STU1001", "Four is bigger so two fourths is bigger.", {
      level: "Not yet demonstrated", explanation: "A larger denominator does not make the amount larger.", feedback: "Compare same-size wholes.", revision: "Use equal areas.",
    }, items[1]);
    const second = academic.dashboard(officer, [lesson]);
    assert.deepEqual(second.gaps, [{ concept: "Equivalent fractions", count: 1, learners: 1 }]);
    assert.deepEqual(second.learnerGaps, []);
  } finally {
    store.close();
  }
});

test("provider failure messages are bounded and keep upstream bodies private",async t=>{
  const stub=t.mock.method(globalThis,"fetch",async(_url:Parameters<typeof fetch>[0],_init?:RequestInit)=>
    new Response("private upstream details",{status:429,headers:{"Retry-After":"12"}}));
  await assert.rejects(
    request("Gemini","test","https://example.invalid",{},async response=>response.json()),
    (error:unknown)=>error instanceof SmokeError && /HTTP 429.*12 seconds/.test(error.message) &&
      !error.message.includes("private upstream"),
  );
  assert.equal(stub.mock.callCount(),1);
  stub.mock.mockImplementation(async()=>{throw new TypeError("internal network details");});
  await assert.rejects(request("Gemini","test","https://example.invalid",{},async response=>response.json()),
    (error:unknown)=>error instanceof SmokeError && /Check DNS, HTTPS/.test(error.message) && !error.message.includes("internal network"));
  assert.equal(stub.mock.callCount(),2);
  stub.mock.mockImplementation(async()=>Response.json({error:{details:[{reason:"API_KEY_INVALID"}],message:"private credential diagnostic"}},{status:400}));
  await assert.rejects(request("Gemini","test","https://example.invalid",{},response=>response.json()), /key is invalid or expired/);
  stub.mock.mockImplementation(async()=>new Response("private model diagnostic",{status:404}));
  await assert.rejects(request("Gemini","test","https://example.invalid",{},response=>response.json()), /requested model, voice, or endpoint/);
  t.mock.method(AbortSignal,"timeout",()=>AbortSignal.abort());
  stub.mock.mockImplementation(async (_url,init)=>{init?.signal?.throwIfAborted();return new Response();});
  await assert.rejects(request("Gemini","test","https://example.invalid",{},response=>response.json()), /timed out after 30 seconds/);
});

test("read-only demo uses fresh samples and keeps each viewer's questions ephemeral", async () => {
  const temporary = await mkdtemp(resolve("artifacts", "preview-test-"));
  const filename = join(temporary, "private.sqlite");
  const local = await run(createApp(filename, { demo: true }));
  const owner = local.client();
  await owner.login("TCH1001");
  const draft = await owner.call("/api/drafts", "POST", { classLevel: "Class 6", subject: "Mathematics", title: "Private audit fixture", transcript: "A half is one of two equal parts." });
  assert.equal(draft.status, 201);
  const saved = await draft.json();
  assert.equal((await owner.call(`/api/drafts/${saved.id}/publish`, "POST", { revision: saved.revision })).status, 200);
  await local.close();
  const preview = await run(createApp(filename, { readOnly: true }));
  try {
    const teacher = preview.client(), first = preview.client(), second = preview.client();
    await teacher.login("TCH1001");
    const login = await first.login("STU1001");
    const cookie = login.headers.get("set-cookie")!;
    assert.match(cookie, /HttpOnly; SameSite=Strict; Max-Age=3600/);
    assert.notEqual((await second.login("STU1001")).headers.get("set-cookie"), cookie);
    const { readOnly, gemini, stt, tts } = await (await first.call("/api/status")).json();
    assert.deepEqual({ readOnly, gemini, stt, tts }, { readOnly: true, gemini: false, stt: false, tts: false });
    assert.equal((await first.call(`/api/lessons/${saved.id}`)).status, 404);
    assert.equal((await teacher.call("/api/drafts", "POST", {})).status, 403);
    assert.equal((await first.call("/api/transcriptions", "POST")).status, 403);
    assert.equal((await teacher.call("/api/generate-lesson/sample-fractions", "POST")).status, 403);
    const path = "/api/lessons/sample-fractions/questions";
    const reply = await first.call(path, "POST", { question: "What is a fraction?" });
    assert.equal(reply.status, 200);
    assert.equal((await reply.json()).source, "retrieval");
    for (const viewer of [first, second]) assert.deepEqual(await (await viewer.call(path)).json(), []);
    assert.equal((await first.call("/api/logout", "POST")).status, 200);
    assert.equal((await first.call("/api/lessons", "GET", undefined, { cookie: cookie.split(";")[0] })).status, 401);
    assert.equal((await second.call("/api/lessons")).status, 200);
  } finally {
    await preview.close();
    await rm(temporary, { recursive: true, force: true });
  }
});
