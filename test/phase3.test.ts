import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../src/server.ts";
import { feedbackTheme, insights } from "../src/insights.ts";
import { assessments, validateItems } from "../src/assessment.ts";
import { access } from "../src/access.ts";
import { classroom } from "../src/classroom.ts";
import { messaging } from "../src/messages.ts";
import { previewConversations, seedClassroomPreview } from "../src/preview-classroom.ts";
import { openStore } from "../src/db.ts";
import { request, SmokeError } from "../src/http.ts";

type Server = ReturnType<typeof createApp>;
async function run(server: Server) {
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    base,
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
    for (const outsider of [restricted,other]) {
      assert.equal((await outsider.call(`/api/messages/${id}/translations/te`)).status,404);
      assert.equal((await outsider.call(`/api/messages/${id}/translations/te`,"POST")).status,404);
      assert.equal((await outsider.call(`/api/messages/${id}/translations/te/audio`)).status,404);
      assert.equal((await outsider.call(`/api/messages/${id}/translations/te/audio`,"POST")).status,404);
      assert.equal((await outsider.call(`/api/conversations/${thread.id}/transcribe/te`,"POST")).status,404);
    }
    assert.equal((await student.call(`/api/messages/${id}/translations/te`,"POST")).status,403);
    assert.equal((await restricted.call(`/api/messages/${id}/audio`)).status,404);
    assert.deepEqual(Buffer.from(await (await teacher.call(`/api/messages/${id}/audio`)).arrayBuffer()),wav);
    const range = await teacher.call(`/api/messages/${id}/audio`, "GET", undefined, { Range: "bytes=0-43" });
    assert.equal(range.status, 206);
    assert.equal(range.headers.get("content-range"), `bytes 0-43/${wav.length}`);
    assert.deepEqual(Buffer.from(await range.arrayBuffer()), wav.subarray(0, 44));
    assert.equal((await teacher.call(`/api/conversations/${thread.id}/resolve`,"POST")).status,200);
  } finally {await server.close();await rm(temporary,{recursive:true,force:true});}
});

test("multilingual conversation stores reviewed originals, preferences and optional translation audio", async t => {
  const mockSettings = { GEMINI_API_KEY: "fixture-gemini", GEMINI_MODEL: "gemini-3.5-flash-lite",
    CARTESIA_API_KEY: "fixture-cartesia", CARTESIA_VOICE_ID: "12345678-1234-1234-1234-123456789012" };
  for (const [name, value] of Object.entries(mockSettings)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
  }
  const wav = await readFile(new URL("../fixtures/classroom-question.wav", import.meta.url));
  const original = {
    en: "Ravi can revise equivalent fractions on 2026-12-01. Circle 3/4.",
    te: "Ravi 2026-12-01 న సమాన భిన్నాలను అభ్యసించవచ్చు. 3/4 ను వృత్తంతో గుర్తించండి.",
    hi: "Ravi 2026-12-01 को समतुल्य भिन्नों का अभ्यास कर सकते हैं। 3/4 पर गोला लगाएँ।",
    mixed: "Ravi, 2026-12-01 న equivalent fractions చూడండి. Circle 3/4.",
  };
  const calls: string[] = [];
  let invalidNumber = true, failAudio = true;
  const network = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    if (url.startsWith("http://127.0.0.1:")) return network(url, init);
    if (url === "https://api.cartesia.ai/stt") {
      const form = init?.body as FormData;
      const code = String(form.get("language")) as "en" | "te" | "hi";
      calls.push(`stt:${code}`);
      assert.equal(form.get("model"), "ink-whisper");
      assert.deepEqual(Buffer.from(await (form.get("file") as File).arrayBuffer()), wav);
      return Response.json({text:original[code]});
    }
    const body = JSON.parse(String(init?.body));
    if (url === "https://api.cartesia.ai/tts/bytes") {
      calls.push(`tts:${body.language}`);
      assert.equal(body.transcript, original[body.language as "en" | "te" | "hi"]);
      if (failAudio && body.language === "te") { failAudio = false; return new Response(null,{status:503}); }
      return new Response(new Uint8Array(wav),{headers:{"Content-Type":"audio/wav"}});
    }
    assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/[^:]+:generateContent$/);
    const instruction = body.systemInstruction.parts[0].text;
    const code = instruction.includes("into Telugu") ? "te" : instruction.includes("into Hindi") ? "hi" : "en";
    calls.push(`translation:${code}`);
    assert.ok(Object.values(original).includes(JSON.parse(body.contents[0].parts[0].text).transcript));
    assert.match(instruction, /quoted data/);
    const translation = invalidNumber ? original[code].replace("3/4","2/4") : original[code];
    invalidNumber = false;
    return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({translation})}]}}]});
  });
  await mkdir("artifacts",{recursive:true});
  const temp = await mkdtemp(resolve("artifacts","multilingual-test-"));
  const db = join(temp,"test.sqlite");
  let server = await run(createApp(db));
  const parent=server.client(), teacher=server.client();
  try {
    assert.equal((await parent.login("PAR1001")).status,200);
    assert.equal((await teacher.login("TCH1001")).status,200);
    const preference = "/api/message-preference";
    assert.equal((await parent.call(preference,"PUT",{language:"th"})).status,400);
    assert.equal((await parent.call(preference,"PUT",{language:"te"})).status,200);
    assert.deepEqual(await (await teacher.call(preference)).json(),{language:"en"});
    const opened = await parent.call("/api/conversations","POST",{student:"STU1001",teacher:"TCH1001"});
    assert.equal(opened.status,201);
    const path = `/api/conversations/${(await opened.json()).id}`;
    async function send(client: typeof parent, language: keyof typeof original) {
      const transcript = language === "mixed" ? original.mixed : await (await client.call(`${path}/transcribe/${language}`,"POST",wav,{"Content-Type":"audio/wav"})).json().then(result=>result.transcript);
      assert.equal(transcript, original[language]);
      const form = new FormData();
      form.set("audio",new Blob([new Uint8Array(wav)],{type:"audio/wav"}),"fictional-message.wav");
      form.set("transcript",transcript);form.set("language",language);
      const sent = await client.call(`${path}/messages`,"POST",form);
      assert.equal(sent.status,201);
      return `/api/messages/${(await sent.json()).id}`;
    }
    const telugu = await send(parent,"te");
    const english = await send(teacher,"en");
    const hindi = await send(parent,"hi");
    const mixed = await send(parent,"mixed");
    const messages = (await (await teacher.call(path)).json()).messages;
    assert.deepEqual(new Set(messages.map((m: {language: string}) => m.language)),new Set(["en","te","hi","mixed"]));
    assert.deepEqual(Buffer.from(await (await teacher.call(`${telugu}/audio`)).arrayBuffer()),wav);
    const first = `${telugu}/translations/en`;
    assert.equal((await teacher.call(first,"POST")).status,502);
    assert.equal((await teacher.call(first)).status,404);
    const both = await Promise.all([teacher.call(first,"POST"),parent.call(first,"POST")]);
    for (const result of both) assert.deepEqual(await result.json(),{text:original.en,hasAudio:false});
    assert.equal(calls.filter(call=>call==="translation:en").length,2);
    for (const [client,message,language] of [[parent,english,"te"],[parent,english,"hi"],[teacher,hindi,"en"],[teacher,mixed,"en"]] as const) {
      const route = `${message}/translations/${language}`;
      assert.deepEqual(await (await client.call(route,"POST")).json(),{text:original[language],hasAudio:false});
      if (language === "te") assert.equal((await client.call(`${route}/audio`,"POST")).status,502);
      assert.deepEqual(await (await client.call(`${route}/audio`,"POST")).json(),{text:original[language],hasAudio:true});
      const audio = await client.call(`${route}/audio`,"GET",undefined,{Range:"bytes=0-43"});
      assert.equal(audio.status,206);
      assert.equal(audio.headers.get("cache-control"),"private, no-store");
      assert.deepEqual(Buffer.from(await audio.arrayBuffer()),wav.subarray(0,44));
      assert.equal((await client.call(`${route}/audio`,"POST")).status,200);
    }
    const count = calls.length;
    assert.equal(calls.filter(call=>call==="tts:te").length,2);
    assert.equal(calls.filter(call=>call==="tts:hi").length,1);
    await server.close();
    server = await run(createApp(db,{demo:true}));
    const back = server.client();
    assert.equal((await back.login("PAR1001")).status,200);
    assert.deepEqual(await (await back.call(preference)).json(),{language:"te"});
    assert.deepEqual(await (await back.call(`${english}/translations/te`)).json(),{text:original.te,hasAudio:true});
    assert.equal((await back.call(`${english}/translations/te/audio`)).status,200);
    await server.close();
    server = await run(createApp(db,{readOnly:true}));
    const viewer = server.client();
    assert.equal((await viewer.login("PAR1001")).status,200);
    assert.equal((await viewer.call(preference,"PUT",{language:"te"})).status,403);
    assert.equal((await viewer.call(`${path}/transcribe/te`,"POST",wav,{"Content-Type":"audio/wav"})).status,403);
    assert.equal((await viewer.call(`${english}/translations/te`,`POST`)).status,403);
    assert.equal((await viewer.call(`${english}/translations/te/audio`,`POST`)).status,403);
    const sampleThreads=await (await viewer.call("/api/conversations")).json();
    assert.deepEqual(sampleThreads.map((item:{id:string})=>item.id).sort(),previewConversations.map(item=>item.id).sort());
    assert.equal((await viewer.call(path)).status,404);
    assert.equal((await viewer.call(`${english}/audio`)).status,404);
    assert.equal(calls.length,count);
  } finally { await server.close(); await rm(temp,{recursive:true,force:true}); }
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

const previewHost = "preview.example.test";
const previewOrigin = `https://${previewHost}`;

// Node fetch supplies the URL authority as Host. Use HTTP requests for explicit Host test cases.
function authorityClient(base:string,defaults:Record<string,string>={}) {
  let cookie="";
  async function call(path:string,method="GET",value?:unknown,headers:Record<string,string>={}) {
    const payload=value instanceof Uint8Array?value:value===undefined?undefined:JSON.stringify(value);
    const response=await new Promise<Response>((resolve,reject)=>{
      const request=httpRequest(base+path,{method,headers:{cookie,
        ...(typeof payload==="string"?{"Content-Type":"application/json"}:{}),...defaults,...headers}},reply=>{
        const chunks:Uint8Array[]=[];
        reply.on("data",chunk=>chunks.push(chunk));
        reply.on("error",reject);
        reply.on("end",()=>{
          const received=new Headers();
          for(let i=0;i<reply.rawHeaders.length;i+=2) received.append(reply.rawHeaders[i],reply.rawHeaders[i+1]);
          resolve(new Response(Buffer.concat(chunks),{status:reply.statusCode,headers:received}));
        });
      });
      request.on("error",reject);
      request.end(payload);
    });
    const session=response.headers.get("set-cookie");
    if(session) cookie=session.split(";")[0];
    return response;
  }
  return {call,login:(id:string)=>call("/api/login","POST",{id,password:"Demo1234"})};
}

test("public preview host rules reject unapproved, forwarded, ambiguous and malformed hosts",async()=>{
  const server=await run(createApp(":memory:",{readOnly:true,publicHost:previewHost}));
  try {
    const {call}=authorityClient(server.base);
    for (const host of ["localhost","localhost:3000","127.0.0.1:3000","[::1]:3000",previewHost,previewHost.toUpperCase()]) {
      assert.equal((await call("/","GET",undefined,{host})).status,200,host);
    }
    for (const host of ["other.example.test",`sub.${previewHost}`,`${previewHost}.evil.test`,`${previewHost}.`,`${previewHost}:443`,
      `user@${previewHost}`,`${previewHost},evil.test`,"*.example.test"]) {
      assert.equal((await call("/","GET",undefined,{host,"x-forwarded-host":previewHost,forwarded:`host=${previewHost};proto=https`})).status,403,host);
    }
    const duplicate=await new Promise<number|undefined>((resolve,reject)=>{
      const request=httpRequest(server.base,{headers:["Host",previewHost,"Host","other.example.test"]},response=>{
        response.resume();resolve(response.statusCode);
      });
      request.on("error",reject);request.end();
    });
    assert.equal(duplicate,403);
  } finally {await server.close();}

  for (const [readOnly,publicHost] of [[false,previewHost],[true,""],[true,"*.example.test"],
      [true,previewOrigin],[true,`${previewHost}:443`]] as const) {
    const restricted=await run(createApp(":memory:",{demo:true,readOnly,publicHost}));
    try {
      assert.equal((await authorityClient(restricted.base).call("/","GET",undefined,{host:previewHost})).status,403);
      assert.equal((await restricted.client().call("/")).status,200);
    } finally {await restricted.close();}
  }
});

test("public browser actions require the exact HTTPS origin and public cookies stay secure",async()=>{
  const server=await run(createApp(":memory:",{readOnly:true,publicHost:previewHost}));
  const publicClient=authorityClient(server.base,{host:previewHost,"x-forwarded-proto":"https"});
  const credentials={id:"STU1001",password:"Demo1234"};
  try {
    for (const origin of [undefined,"null",`http://${previewHost}`,`${previewOrigin}:444`,"https://other.example.test"]) {
      const blocked=await publicClient.call("/api/login","POST",credentials,origin===undefined?{}:{origin});
      assert.equal(blocked.status,403);
      assert.equal(blocked.headers.get("set-cookie"),null);
    }
    assert.equal((await publicClient.call("/api/login","POST",credentials,{origin:previewOrigin,"sec-fetch-site":"cross-site"})).status,403);
    const login=await publicClient.call("/api/login","POST",credentials,{origin:previewOrigin,"sec-fetch-site":"same-origin","x-forwarded-proto":"http"});
    assert.equal(login.status,200);
    const cookie=login.headers.get("set-cookie")!;
    assert.match(cookie,/; HttpOnly; SameSite=Strict; Max-Age=3600; Secure$/);
    assert.doesNotMatch(cookie,/; Domain=/i);
    assert.equal((await publicClient.call("/api/explore","POST",{query:"fractions"},{origin:"https://other.example.test"})).status,403);
    assert.equal((await publicClient.call("/api/logout","POST",undefined,{origin:`http://${previewHost}`})).status,403);
    assert.equal((await publicClient.call("/api/lessons")).status,200);
    const logout=await publicClient.call("/api/logout","POST",undefined,{origin:previewOrigin});
    assert.match(logout.headers.get("set-cookie")!,/; HttpOnly; SameSite=Strict; Max-Age=0; Secure$/);
    assert.equal((await publicClient.call("/api/lessons","GET",undefined,{cookie:cookie.split(";")[0]})).status,401);
    const local=server.client();
    assert.equal((await local.login("STU1001")).status,200);
    assert.equal((await local.call("/api/explore","POST",{query:"fractions"},{origin:server.base})).status,200);
    assert.equal((await local.call("/api/explore","POST",{query:"fractions"},{origin:previewOrigin})).status,403);
  } finally {await server.close();}
});

test("public preview serves all four roles and blocks provider calls and classroom writes",async t=>{
  for (const name of ["GEMINI_API_KEY","CARTESIA_API_KEY","CARTESIA_VOICE_ID"]) {
    const previous=process.env[name];
    process.env[name]="mock-key";
    t.after(()=>{if(previous===undefined)delete process.env[name];else process.env[name]=previous;});
  }
  let providerCalls=0;
  t.mock.method(globalThis,"fetch",async()=>{
    providerCalls++;
    throw new Error("External request during public preview");
  });
  const server=await run(createApp(":memory:",{readOnly:true,publicHost:previewHost}));
  const publicClient=()=>authorityClient(server.base,{host:previewHost,origin:previewOrigin,"sec-fetch-site":"same-origin"});
  try {
    const student=publicClient(),teacher=publicClient(),parent=publicClient(),officer=publicClient();
    for (const [client,id,role,path] of [[student,"STU1001","student","/api/lessons"],
        [teacher,"TCH1001","teacher","/api/drafts"],[parent,"PAR1001","parent","/api/parent"],
        [officer,"EDO1001","officer","/api/ncert/dashboard"]] as const) {
      const login=await client.login(id);
      assert.equal(login.status,200);
      assert.equal((await login.json()).role,role);
      assert.equal((await client.call(path)).status,200);
      const status=await (await client.call("/api/status")).json();
      assert.deepEqual([status.readOnly,status.gemini,status.stt,status.tts],[true,false,false,false]);
    }
    assert.equal((await student.call("/api/ncert/dashboard")).status,403);
    assert.equal((await teacher.call("/api/drafts","POST",{})).status,403);
    assert.equal((await teacher.call("/api/attendance/sample-fractions","POST",{studentId:"STU1001",status:"present"})).status,403);
    const clip=await readFile(new URL("../fixtures/classroom-question.wav",import.meta.url));
    for (const path of ["/api/transcriptions","/api/ncert/lessons/sample/audio?consent=yes"]) {
      const upload=await teacher.call(path,"POST",clip,{"Content-Type":"audio/wav"});
      assert.equal(upload.status,403);
      assert.match((await upload.json()).error,/read-only preview/);
    }
    const reply=await student.call("/api/lessons/sample-fractions/questions","POST",{question:"What is a fraction?"});
    assert.equal(reply.status,200);
    assert.equal((await reply.json()).source,"retrieval");
    assert.equal(providerCalls,0);
  } finally {await server.close();}
});

test("public family fixtures deliver reviewed translations and protected original and translated WAVs without providers",async t=>{
  let attempted=0;
  t.mock.method(globalThis,"fetch",async()=>{attempted++;throw new Error("Unexpected outbound call in preview");});
  const server=await run(createApp(":memory:",{readOnly:true,publicHost:previewHost}));
  const visitor=()=>authorityClient(server.base,{host:previewHost,origin:previewOrigin});
  const parent=visitor(),teacher=visitor(),student=visitor(),officer=visitor();
  try {
    for(const [client,id] of [[parent,"PAR1001"],[teacher,"TCH1001"],[student,"STU1001"],[officer,"EDO1001"]] as const) {
      assert.equal((await client.login(id)).status,200);
    }
    const threads=await (await parent.call("/api/conversations")).json();
    assert.equal(threads.length,3);
    assert.deepEqual(threads,await (await teacher.call("/api/conversations")).json());
    assert.deepEqual(threads.map((thread:{id:string})=>thread.id).sort(),previewConversations.map(thread=>thread.id).sort());
    const formats=new Set<string>();
    for(const fixture of previewConversations) {
      const path=`/api/conversations/${fixture.id}`;
      const thread=await (await parent.call(path)).json();
      assert.equal(thread.topic,fixture.topic);
      assert.deepEqual(thread,await (await teacher.call(path)).json());
      assert.equal(thread.messages.length,2);
      for(const [index,part] of (["question","reply"] as const).entries()) {
        const message=thread.messages[index];
        const {original,translation}=fixture[part];
        assert.equal(message.role,index===0?"parent":"teacher");
        assert.deepEqual([message.language,message.transcript,message.translations],[original.language,original.text,[translation.language]]);
        formats.add(message.language);
        const source=`/api/messages/${message.id}`;
        const reviewed=`${source}/translations/${translation.language}`;
        const expected={text:translation.text,hasAudio:true};
        assert.deepEqual(await (await parent.call(reviewed)).json(),expected);
        assert.deepEqual(await (await teacher.call(reviewed)).json(),expected);
        for(const [client,url] of [[parent,`${source}/audio`],[teacher,`${reviewed}/audio`]] as const) {
          const audio=await client.call(url,"GET",undefined,{Range:"bytes=0-127"});
          assert.equal(audio.status,206);
          assert.equal(audio.headers.get("content-type"),"audio/wav");
          assert.equal(audio.headers.get("cache-control"),"private, no-store");
          const bytes=Buffer.from(await audio.arrayBuffer());
          assert.equal(bytes.subarray(0,4).toString(),"RIFF");
          assert.equal(bytes.subarray(8,12).toString(),"WAVE");
          assert.equal((await visitor().call(url)).status,401);
          assert.equal((await student.call(url)).status,403);
          assert.equal((await officer.call(url)).status,403);
        }
        assert.equal((await parent.call(reviewed,"POST")).status,403);
        assert.equal((await parent.call(`${reviewed}/audio`,"POST")).status,403);
      }
      assert.equal((await parent.call(`${path}/messages`,"POST",{})).status,403);
      assert.equal((await teacher.call(`${path}/transcribe/en`,"POST",{})).status,403);
      assert.equal((await teacher.call(`${path}/resolve`,"POST",{})).status,403);
    }
    assert.deepEqual([...formats].sort(),["en","hi","te"]);
    assert.equal(attempted,0);
  } finally {await server.close();}

  const isolated=openStore(":memory:");
  try {
    classroom(isolated.db);
    const inbox=messaging(isolated.db);
    seedClassroomPreview(isolated.db);
    for(const role of ["parent","teacher"] as const) {
      const outsider={id:"UNRELATED",name:"Fictional outsider",role,school:"clearn-demo",classes:["Class 6"]};
      assert.deepEqual(inbox.list(outsider),[]);
      assert.equal(inbox.thread(outsider,"demo-family-missed"),undefined);
      assert.equal(inbox.message(outsider,"demo-family-missed-question"),undefined);
      assert.equal(inbox.audio(outsider,"demo-family-missed-question"),undefined);
    }
  } finally {isolated.db.close();}
});

test("preview attendance switches rosters and drives missed lessons and school insights",async()=>{
  const server=await run(createApp(":memory:",{readOnly:true}));
  try {
    const teacher=server.client(),student=server.client(),parent=server.client(),officer=server.client();
    for(const [client,id] of [[teacher,"TCH1001"],[student,"STU1001"],[parent,"PAR1001"],[officer,"EDO1001"]] as const) {
      assert.equal((await client.login(id)).status,200);
    }
    const lessons=await (await teacher.call("/api/attendance")).json();
    assert.deepEqual(lessons.map((lesson:{id:string})=>lesson.id).sort(),["sample-fractions","sample-water"]);
    const fractions=await (await teacher.call("/api/attendance/sample-fractions")).json();
    const water=await (await teacher.call("/api/attendance/sample-water")).json();
    assert.deepEqual(fractions.map(({name,status}:{name:string;status:string})=>[name,status]),[["Asha","absent"],["Diya","present"],["Neel","present"]]);
    assert.deepEqual(water.map(({name,status}:{name:string;status:string})=>[name,status]),[["Dev","present"],["Rina","absent"],["Tara","unknown"]]);
    const missed=await (await student.call("/api/missed")).json();
    assert.deepEqual(missed.map((lesson:{id:string})=>lesson.id),["sample-fractions"]);
    const [child]=await (await parent.call("/api/parent")).json();
    assert.deepEqual(child.missed,missed);
    const insights=await (await officer.call("/api/insights")).json();
    assert.equal(insights.sampleAbsences,fractions.concat(water).filter((row:{sample:boolean;status:string})=>row.sample&&row.status==="absent").length);
    assert.equal(insights.absences,2);
    assert.equal((await student.call("/api/attendance/sample-water")).status,403);
    assert.equal((await teacher.call("/api/attendance/sample-water","POST",{studentId:"PREVIEW-STU04",status:"present"})).status,403);
  } finally {await server.close();}
});

test("officer rubric exposes the actual default and edited scoring configuration",async()=>{
  const preview=await run(createApp(":memory:",{readOnly:true}));
  try {
    const officer=preview.client();
    assert.equal((await officer.login("EDO1001")).status,200);
    const board=await (await officer.call("/api/ncert/dashboard")).json();
    assert.deepEqual(board.config,{weights:{coverage:30,clarity:30,language:15,examples:15,structure:10},academic:6,priority:4,coverage:60,repeated:5,recognition:9});
    assert.deepEqual([board.languagePolicy.enabled,board.languagePolicy.target],[true,60]);
    assert.deepEqual(board.lessonEvidence,{minimumTranscriptLetters:90,maximumUncertainObjectiveShare:0.2,minimumReviewedSeconds:15,minimumReviewedSpeechShare:0.8});
    assert.equal((await officer.call("/api/ncert/policy","PUT",board.config)).status,403);
  } finally {await preview.close();}
  const local=await run(createApp(":memory:",{demo:true}));
  try {
    const officer=local.client(),parent=local.client(),teacher=local.client();
    assert.equal((await officer.login("EDO1001")).status,200);
    const adjusted={weights:{coverage:25,clarity:30,language:20,examples:15,structure:10},academic:7,priority:3,coverage:70,repeated:6,recognition:9};
    assert.equal((await officer.call("/api/ncert/policy","PUT",adjusted)).status,200);
    const board=await (await officer.call("/api/ncert/dashboard")).json();
    assert.deepEqual(board.config,adjusted);
    assert.equal((await parent.login("PAR1001")).status,200);
    assert.deepEqual(await (await parent.call("/api/conversations")).json(),[]);
    assert.equal((await teacher.login("TCH1001")).status,200);
    assert.deepEqual(await (await teacher.call("/api/attendance/sample-water")).json(),[]);
  } finally {await local.close();}
});
