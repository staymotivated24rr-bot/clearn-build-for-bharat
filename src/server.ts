import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { TLSSocket } from "node:tls";
import { access, rateLimit, type Role, type User } from "./access.ts";
import { assess, assessments, draftAssessment, type Item } from "./assessment.ts";
import { classroom, resolveTopics } from "./classroom.ts";
import { insights } from "./insights.ts";
import { isMessageLanguage, translateMessage } from "./message-translation.ts";
import { messaging } from "./messages.ts";
import { narratedId, narratedLibrary, wavSeconds, writeLesson } from "./narrated.ts";
import { openStore, type LessonInput } from "./db.ts";
import { SmokeError, setting } from "./http.ts";
import { answerQuestion, summarize } from "./learning.ts";
import { cartesiaHeaders, cartesiaVoice, synthesize, transcribeClassroomRecording, transcribeRecording } from "./providers.ts";
import { teaching, type Scope } from "./teaching.ts";
import { teachingDemo } from "./teaching-demo.ts";
import { defaultWeights, factors, suggestMarks, validateSpans, weightedScore, type Factor } from "./teaching-rubric.ts";
import { curriculum, objectivesFor } from "./ncert-curriculum.ts";
import { ncertClass, ncertStore } from "./ncert.ts";
import { seedNcertDemo } from "./ncert-demo.ts";
import { canEstimateLanguage, classifyTranscript } from "./ncert-language.ts";
import { lessonEvidence, suggestLessonObservations, validWeights } from "./ncert-rubric.ts";
import { previewConversations, seedClassroomPreview } from "./preview-classroom.ts";

class InputError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const assets = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/fonts/dm-sans-latin.woff2", ["fonts/dm-sans-latin.woff2", "font/woff2"]],
  ["/fonts/ibm-plex-mono-latin.woff2", ["fonts/ibm-plex-mono-latin.woff2", "font/woff2"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/recorder.js", ["recorder.js", "text/javascript; charset=utf-8"]],
  ["/account.js", ["account.js", "text/javascript; charset=utf-8"]],
  ["/learning-views.js", ["learning-views.js", "text/javascript; charset=utf-8"]],
  ["/classroom-views.js", ["classroom-views.js", "text/javascript; charset=utf-8"]],
  ["/insight-views.js", ["insight-views.js", "text/javascript; charset=utf-8"]],
  ["/teaching-view.js", ["teaching-view.js", "text/javascript; charset=utf-8"]],
  ["/ncert-view.js", ["ncert-view.js", "text/javascript; charset=utf-8"]],
  ["/family-views.js", ["family-views.js", "text/javascript; charset=utf-8"]],
  ["/narrated-player.js", ["narrated-player.js", "text/javascript; charset=utf-8"]],
  ["/media/fractions.png", ["media/fractions.png", "image/png"]],
  ["/media/water.png", ["media/water.png", "image/png"]],
  ["/classroom.png", ["classroom.png", "image/png"]],
  ["/mark.svg", ["mark.svg", "image/svg+xml"]],
]);
const classes = ["Class 5", "Class 6", "Class 7", "Class 8", "Class 9", "Class 10"];
const subjects = ["Mathematics", "Science", "English", "Social Science", "Hindi", "Other"];
const audioLimit = 8 * 1024 * 1024;

function json(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

async function body(request: IncomingMessage, limit: number): Promise<Buffer> {
  const declared = Number(request.headers["content-length"]);
  if (declared > limit) {
    request.resume();
    throw new InputError(413, "This upload is too large. Try a shorter recording or text.");
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > limit) {
      request.resume();
      throw new InputError(413, "This upload is too large. Try a shorter recording or text.");
    }
    chunks.push(bytes);
  }
  return Buffer.concat(chunks, size);
}

async function fields(request: IncomingMessage): Promise<Record<string, unknown>> {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json") {
    throw new InputError(415, "Expected JSON.");
  }
  const data = await body(request, 65_536);
  try {
    const value: unknown = JSON.parse(data.toString());
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch {}
  throw new InputError(400, "Send a valid JSON object.");
}

function field(data: Record<string, unknown>, key: string, label: string, max: number, optional = false): string {
  const raw = data[key];
  const value = typeof raw === "string" ? raw.trim() : "";
  if ((!optional && !value) || (raw !== undefined && typeof raw !== "string") || value.length > max) {
    throw new InputError(400, `${label} must contain ${optional ? "at most" : "1 to"} ${max} characters.`);
  }
  return value;
}

function lessonInput(data: Record<string, unknown>): LessonInput {
  const classLevel = field(data, "classLevel", "Class", 20);
  const subject = field(data, "subject", "Subject", 30);
  if (!classes.includes(classLevel) || !subjects.includes(subject)) {
    throw new InputError(400, "Choose a class and subject from the available options.");
  }
  const title = field(data, "title", "Lesson title", 110);
  const lessonDate = field(data, "lessonDate", "Lesson date", 10, true) ||
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
  const asDate = new Date(lessonDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lessonDate) || !Number.isFinite(+asDate) || asDate.toISOString().slice(0,10) !== lessonDate) {
    throw new InputError(400, "Enter a valid lesson date.");
  }
  return { title, classLevel, subject, lessonDate, topic: field(data, "topic", "Topic", 110, true) || title,
    transcript: field(data, "transcript", "Transcript", 12_000, true) };
}

function revision(data: Record<string, unknown>): number {
  if (typeof data.revision !== "number" || !Number.isSafeInteger(data.revision) || data.revision < 1) {
    throw new InputError(400, "Reload the draft and try again.");
  }
  return data.revision;
}

function teachingDate(data:Record<string,unknown>, key:string) {
  const value=field(data,key,"Date",10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value) {
    throw new InputError(400,"Choose a valid calendar date.");
  }
  return value;
}

function ncertInput(data:Record<string,unknown>) {
  const chapter=data.chapter;
  const ids=data.objectives;
  if (typeof chapter!=="number"||!Number.isInteger(chapter)||!Array.isArray(ids)||!ids.length||ids.length>10||ids.some(id=>typeof id!=="string")) {
    throw new InputError(400,"Choose one chapter and one to ten scheduled objectives.");
  }
  const refs=objectivesFor(chapter,ids);
  if(refs.length!==ids.length) throw new InputError(400,"Choose distinct objectives from the selected chapter.");
  const topic=field(data,"topic","Section",100);
  if (topic!=="Multiple sections"&&!refs.every(item=>item.section===topic)) throw new InputError(400,"Choose objectives within the selected section.");
  const minutes=data.minutes;
  if (minutes!==null&&(typeof minutes!=="number"||!Number.isFinite(minutes)||minutes<=0||minutes>240)) throw new InputError(400,"Enter a lesson duration of up to 240 minutes.");
  if (typeof data.excerpt!=="boolean") throw new InputError(400,"Indicate whether this is a lesson excerpt.");
  return {title:field(data,"title","Lesson title",110),chapter,topic,objectives:refs.map(item=>item.id),date:teachingDate(data,"date"),minutes,
    excerpt:data.excerpt,transcript:field(data,"transcript","Original-language transcript",12000,true)};
}

function validateAudio(bytes:Buffer, type:string) {
  const mime=type.split(";")[0].trim().toLowerCase();
  const formats = new Map<string, [string, (bytes: Buffer) => boolean]>([
    ["audio/webm", ["webm", (bytes) => bytes.readUInt32BE(0) === 0x1a45dfa3]],
    ["audio/ogg", ["ogg", (bytes) => bytes.toString("ascii", 0, 4) === "OggS"]],
    ["audio/mp4", ["m4a", (bytes) => bytes.toString("ascii", 4, 8) === "ftyp"]],
    ["audio/wav", ["wav", (bytes) => bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WAVE"]],
  ]);
  const format = formats.get(mime);
  if (!format) throw new InputError(415, "Use a WebM, Ogg, MP4 or WAV microphone recording.");
  if (bytes.length > audioLimit) throw new InputError(413,"This recording is too large.");
  if (bytes.length < 64 || !format[1](bytes)) throw new InputError(400, "No valid audio was found. Please record again.");
  if (mime === "audio/wav") {
    let duration: number;
    try { duration = wavSeconds(bytes); }
    catch { throw new InputError(400,"The WAV is incomplete."); }
    if (duration > 120) throw new InputError(413,"Use an audio recording of two minutes or less.");
  }
  return { bytes, mime, filename: `recording.${format[0]}` };
}

async function recording(request: IncomingMessage) {
  return validateAudio(await body(request,audioLimit),request.headers["content-type"] ?? "");
}

const loopbackHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i;
const publicHostname = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

export function createApp(filename: string, { demo = false, readOnly = false, sessionLifetime = 8 * 60 * 60_000,
  publicHost = process.env.CLEARN_PUBLIC_HOST } = {}) {
  const allowedPublicHost = readOnly && publicHost && publicHostname.test(publicHost) ? publicHost.toLowerCase() : undefined;
  // The public preview must never open a local classroom database, even if configured with its path.
  const store = openStore(readOnly ? ":memory:" : filename);
  const lifetime = readOnly ? Math.min(sessionLifetime, 60 * 60_000) : sessionLifetime;
  const accounts = access(store.db, lifetime);
  const assessment = assessments(store.db);
  const school = classroom(store.db);
  const academic = insights(store.db);
  const sampleTeaching = readOnly ? teachingDemo() : undefined;
  const intelligence = sampleTeaching ?? teaching(store.db,store.get);
  const ncert = ncertStore(store.db,intelligence.policy,readOnly);
  if (readOnly) seedNcertDemo(ncert);
  const inbox = messaging(store.db);
  if (readOnly) seedClassroomPreview(store.db);
  const previewTopics = new Map(previewConversations.map(({id, topic}) => [id, topic]));
  const narrated = narratedLibrary(store.db);
  const narrationJobs = new Map<string,{ state:"running"|"done"|"failed"; detail:string; resource?:string; duration?:number }>();
  const assessmentJobs = new Map<string, Promise<Item[]>>();
  const limit = rateLimit();
  const gemini = !demo && !readOnly && !!setting("GEMINI_API_KEY");
  const stt = !demo && !readOnly && !!setting("CARTESIA_API_KEY");
  const tts = stt && !!setting("CARTESIA_VOICE_ID");
  const audioJobs = new Map<string, Promise<Uint8Array>>();
  const messageJobs = new Map<string, Promise<void>>();
  const teachingJobs = new Map<string,Promise<void>>();
  const ncertJobs = new Map<string,Promise<void>>();
  function role(user: User, ...roles: Role[]) {
    if (!roles.includes(user.role)) throw new InputError(403, "This action is unavailable for your role.");
  }
  function classAccess(user: User, classLevel: string) {
    if (!user.classes.includes(classLevel)) throw new InputError(403, "This class is outside your assigned classes.");
  }
  function teachingScope(user:User,data:Record<string,unknown>): Scope {
    const classLevel=field(data,"classLevel","Class",20), subject=field(data,"subject","Subject",30);
    classAccess(user,classLevel);
    if (!subjects.includes(subject)) throw new InputError(400,"Choose a valid subject.");
    const from=teachingDate(data,"from"),to=teachingDate(data,"to");
    if (to<from||Date.parse(to)-Date.parse(from)>366*86_400_000) throw new InputError(400,"Choose an evaluation period of at most one year.");
    return {classLevel,subject,from,to};
  }
  function providerBudget(user: User) {
    if (!limit(`provider:${user.id}`, 18, 60_000) || !limit("provider-global", 34, 60_000) ||
        !limit(`provider-daily:${user.id}`, 100, 86_400_000) || !limit("provider-global-daily", 200, 86_400_000)) {
      throw new InputError(429, "You have reached the provider limit for this demo. Wait before trying again.");
    }
  }
  function need(feature: boolean, name: string) {
    if (!feature) throw new InputError(503, `${name} needs a server API key. Demo lessons and transcript search are available.`);
  }
  function messageJob(key: string, user: User, run: () => Promise<void>) {
    let job = messageJobs.get(key);
    if (!job) {
      providerBudget(user);
      job = run().finally(() => { messageJobs.delete(key); });
      messageJobs.set(key, job);
    }
    return job;
  }
  function sendAudio(request: IncomingMessage, response: ServerResponse, wav: Uint8Array) {
    return sendMedia(request, response, wav, "audio/wav");
  }
  function sendMedia(request: IncomingMessage, response: ServerResponse, media: Uint8Array, type: string) {
    const headers = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "private, no-store" };
    const header = request.method === "GET" ? request.headers.range : undefined;
    if (!header) {
      response.writeHead(200, { ...headers, "Content-Length": media.length });
      return response.end(media);
    }
    const range = header.match(/^bytes=(\d*)-(\d*)$/);
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, media.length - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(media.length - 1, Number(range[2])) : media.length - 1;
      if (start <= end) {
        const part = media.subarray(start,end + 1);
        response.writeHead(206, { ...headers, "Content-Length": part.length, "Content-Range": `bytes ${start}-${end}/${media.length}` });
        return response.end(part);
      }
    }
    response.writeHead(416, { "Content-Range": `bytes */${media.length}` });
    return response.end();
  }
  const server = createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Permissions-Policy", "microphone=(self), camera=()");
    response.setHeader("Content-Security-Policy", "default-src 'self'; media-src 'self' blob: https:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    const path = request.url?.split("?")[0] ?? "/";
    const method = request.method;
    try {
      // Routing and origin checks use the actual Host header, independent of proxy headers.
      const hosts = request.headersDistinct.host;
      const host = hosts?.length === 1 ? hosts[0] : "";
      const publicRequest = allowedPublicHost !== undefined && host.toLowerCase() === allowedPublicHost;
      if (!publicRequest && !loopbackHost.test(host)) {
        throw new InputError(403, "Open CLEARN using its localhost address.");
      }
      if (method === "GET" && assets.has(path)) {
        const [name, type] = assets.get(path)!;
        const data = await readFile(new URL(`../public/${name}`, import.meta.url));
        response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
        response.end(data);
        return;
      }
      if (method === "POST" || method === "PUT") {
        const origin = request.headers.origin;
        const wrongOrigin = publicRequest ? origin !== `https://${allowedPublicHost}` :
          origin && origin !== `http://${host}` && origin !== `https://${host}`;
        if (request.headers["sec-fetch-site"] === "cross-site" || wrongOrigin) {
          throw new InputError(403, "Open CLEARN directly to perform this action.");
        }
      }
      const token = request.headers.cookie?.match(/(?:^|;\s*)clearn_session=([\w-]{43})(?:;|$)/)?.[1] ?? "";
      const secure = publicRequest || (request.socket instanceof TLSSocket && request.socket.encrypted) || process.env.CLEARN_SECURE_COOKIE === "1";
      const cookie = (value: string, age: number) =>
        `clearn_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? "; Secure" : ""}`;
      if (path === "/api/login" && method === "POST") {
        if (!limit(`login:${request.socket.remoteAddress}`, 12, 60_000) || !limit("login-global", 60, 60_000)) {
          throw new InputError(429, "Too many sign-in attempts. Try again in a minute.");
        }
        const input = await fields(request);
        if (typeof input.id !== "string" || typeof input.password !== "string" ||
            input.id.length > 40 || input.password.length > 100) {
          throw new InputError(401, "Invalid ID or password.");
        }
        const logged = accounts.login(input.id.trim(), input.password);
        if (!logged) throw new InputError(401, "Invalid ID or password.");
        accounts.logout(token);
        response.setHeader("Set-Cookie", cookie(logged.token, Math.max(1, Math.ceil(lifetime / 1000))));
        return json(response, 200, logged.account);
      }
      if (path === "/api/logout" && method === "POST") {
        accounts.logout(token);
        response.setHeader("Set-Cookie", cookie("", 0));
        return json(response, 200, { ok: true });
      }
      const user = accounts.session(token);
      if (path === "/api/session" && method === "GET") return json(response, 200, { user: user ?? null });
      if (path.startsWith("/api/") && !user) throw new InputError(401, "Sign in to access CLEARN.");
      if (!user) throw new InputError(404, "Page not found.");
      if (path.startsWith("/api/") && (!limit(`api:${token}`, 180, 60_000) || !limit("api-global", 900, 60_000))) {
        throw new InputError(429, "Too many workspace requests. Try again in a minute.");
      }
      if (readOnly && method !== "GET" && !(method === "POST" &&
          (["/api/explore", "/api/insights", "/api/teaching/query", "/api/ncert/query"].includes(path) || /^\/api\/lessons\/[a-z0-9-]{1,60}\/questions$/.test(path)))) {
        throw new InputError(403, "This read-only preview uses sample data. Changes and recordings are disabled.");
      }
      if (method === "GET" && path === "/api/status") {
        return json(response, 200, { mode: gemini && stt && tts ? "live" : gemini || stt ? "partial" : "demo", readOnly, gemini, stt, tts, classes: user.classes, subjects });
      }
      if(path.startsWith("/api/ncert/")) {
        role(user,"teacher","officer");classAccess(user,ncertClass);
        const params=new URL(request.url??"/","http://localhost").searchParams;
        const filters=Object.fromEntries(params);
        if(filters.school&&filters.school!==user.school) throw new InputError(403,"This school is outside your assignment.");
        for (const key of ["from","to"]) if(filters[key]) teachingDate(filters,key);
        if(path==="/api/ncert/library"&&method==="GET") return json(response,200,{...curriculum,imported:ncert.imported});
        if(path==="/api/ncert/dashboard"&&method==="GET") return json(response,200,ncert.board(user,filters));
        if(path==="/api/ncert/policy"&&method==="PUT") {
          role(user,"officer");const {weights,academic,priority,coverage,repeated,recognition}=await fields(request);
          const between=(value:unknown,min:number,max:number):value is number=>typeof value==="number"&&Number.isFinite(value)&&value>=min&&value<=max;
          if(!validWeights(weights)||!between(academic,0,10)||!between(priority,0,10)||priority>academic||!between(coverage,0,100)||
            !between(repeated,5,30)||!Number.isInteger(repeated)||!between(recognition,academic,10)) throw new InputError(400,"Enter valid thresholds and weights that total 100%. Repeated review needs at least five lessons.");
          ncert.setPolicy(user,{weights,academic,priority,coverage,repeated,recognition});return json(response,200,{ok:true});
        }
        if(path==="/api/ncert/lessons"&&method==="POST") {
          role(user,"teacher");
          if(!limit(`ncert-lesson:${user.id}`,12,60_000)) throw new InputError(429,"Wait before saving more lesson plans.");
          const saved=ncert.save(user,ncertInput(await fields(request)));
          if(!saved) throw new InputError(409,"Could not save the lesson.");
          return json(response,201,ncert.detail(saved));
        }
        if(path==="/api/ncert/query"&&method==="POST") {
          role(user,"officer");const data=await fields(request);
          const query=field(data,"query","Lesson question",350).toLowerCase();
          const board=ncert.board(user,filters);
          const chosen=typeof data.lesson==="string"&&data.lesson!==""?board.reports.filter(report=>report.id===data.lesson):board.reports;
          const rows: {lesson:string;text:string}[]=[];
          for(const item of chosen) {
            if(/english|language target/.test(query)) {
              if(item.language.status==="Below target") rows.push({lesson:item.id,text:`${item.title} · ${item.name} · ${item.language.composition.en}% classified English · reviewed below target`});
              else if(item.estimatedLanguage?.status==="Estimated below target") rows.push({lesson:item.id,text:`${item.title} · ${item.name} · ${item.estimatedLanguage.composition.en}% English by transcript word estimate · verification requested`});
            }else if(/misconception|scientific error|inaccurac/.test(query)) {
              for(const finding of item.review?.findings??[]) rows.push({lesson:item.id,text:`${item.title} · “${finding.quote}” · ${finding.correction}`});
            }else if(/not evidenced|coverage|curriculum/.test(query)) {
              for(const objective of item.review?.coverage??[]) if(objective.status!=="Fully evidenced") rows.push({lesson:item.id,
                text:`${item.title} · ${item.refs.find(ref=>ref.id===objective.id)?.concept} · ${objective.status}`});
            }else if(/below six|below 6|academic review|needs review|require review/.test(query)) {
              const ratingOnly=/below (?:six|6)/.test(query);
              if(!ratingOnly&&item.audioTranscriptStatus==="uncertain") {
                rows.push({lesson:item.id,text:`${item.title} · ${item.name} · Transcript review required · ratings withheld`});
              }else if(item.rating?.academic!=null&&item.rating.academic<(ratingOnly?6:board.config.academic)) {
                rows.push({lesson:item.id,text:`${item.title} · ${item.name} · academic ${item.rating.academic}/10 · “${item.review?.factors[0]?.quote??"No factor excerpt"}”`});
              }
            }else {
              for(const factor of item.review?.factors.filter(value=>!/effectiv|practice/.test(query)||value.anchor==="excellent"||value.anchor==="strong")??[]) {
                rows.push({lesson:item.id,text:`${item.title} · ${factor.factor} · “${factor.quote}”`});
              }
            }
          }
          return json(response,200,{answer:rows.length?`${rows.length} matching observations from authorised lesson records.`:"No matching verified evidence was found in this selection.",evidence:rows.slice(0,15)});
        }
        const notification=path.match(/^\/api\/ncert\/alerts\/([a-f0-9]{64})$/);
        if(notification&&method==="PUT") {
          role(user,"officer");const status=field(await fields(request),"status","Review status",25);
          if(!["Acknowledged","Request evidence","Dismissed","Resolved"].includes(status)) throw new InputError(400,"Choose a valid notification action.");
          if(!ncert.status(user,notification[1],status)) throw new InputError(404,"Current notification not found.");
          return json(response,200,{ok:true});
        }
        const route=path.match(/^\/api\/ncert\/lessons\/([a-z0-9-]{1,60})(?:\/(audio|transcribe\/(?:en|te|hi)|review-audio|evaluate|review))?$/);
        if(!route) throw new InputError(404,"NCERT action not found.");
        const [,id,action]=route;
        const lesson=ncert.get(user,id);
        if(!lesson) throw new InputError(404,"Lesson not found in this scope.");
        if(!action&&method==="GET") return json(response,200,{...ncert.detail(lesson),history:ncert.lessonHistory(user,id)});
        if(!action&&method==="PUT") {
          role(user,"teacher");const data=await fields(request);
          if(revision(data)!==lesson.revision) throw new InputError(409,"Refresh this lesson before saving a correction.");
          const input=ncertInput(data);
          const status=data.audioVerification;
          let audioTranscriptReview;
          if(status!==undefined&&status!=="") {
            if(status!=="confirmed"&&status!=="uncertain") throw new InputError(400,"Choose a valid transcript review status.");
            const clip=ncert.recording(id);
            if(!clip||clip.synthetic||clip.version!==data.audioVersion) throw new InputError(409,"Open the current recording before certifying its transcript.");
            if(status==="confirmed"&&!input.transcript) throw new InputError(400,"Save the transcript you checked against the original audio.");
            audioTranscriptReview={version:clip.version,status} as const;
          }
          const saved=ncert.save(user,{...input,audioTranscriptReview},lesson);
          if(!saved) throw new InputError(409,"The lesson changed while saving.");
          return json(response,200,ncert.detail(saved));
        }
        if(action==="audio"&&method==="GET") {
          const clip=ncert.audio(id);
          if(!clip||!clip.bytes.length) throw new InputError(404,"Original audio is unavailable.");
          return sendMedia(request,response,clip.bytes,clip.mime);
        }
        if(action==="audio"&&method==="POST") {
          role(user,"teacher");if(params.get("consent")!=="yes") throw new InputError(400,"Confirm that this fictional or consented recording may be used for the report.");
          if(!limit(`ncert-audio:${user.id}`,8,60_000)) throw new InputError(429,"Wait before attaching more audio.");
          const clip=await recording(request);
          ncert.saveAudio(user,id,{...clip,duration:clip.mime==="audio/wav"?wavSeconds(clip.bytes):null});
          return json(response,201,{recording:ncert.recording(id)});
        }
        if(action?.startsWith("transcribe/")&&method==="POST") {
          role(user,"teacher");need(stt,"NCERT lesson transcription");
          const code=action.slice("transcribe/".length);
          if(!isMessageLanguage(code)) throw new InputError(400,"Choose English, Telugu or Hindi.");
          const clip=ncert.audio(id);
          if(!clip||!clip.bytes.length) throw new InputError(409,"Save the original recording first.");
          const checked=validateAudio(clip.bytes,clip.mime);providerBudget(user);
          const {transcript,words}=await transcribeClassroomRecording(cartesiaHeaders(),checked.bytes,checked.mime,checked.filename,code);
          if(!ncert.saveTranscription(user,id,clip.version,code,transcript.slice(0,12000),words)) throw new InputError(409,"Refresh after the original recording changes.");
          return json(response,200,{transcript:transcript.slice(0,12000),words,language:code,method:"Selected-language transcription; review the original audio before use"});
        }
        if(action==="review-audio"&&method==="POST") {
          role(user,"officer");const data=await fields(request);const clip=ncert.recording(id);
          if(!clip||clip.duration===null||data.version!==clip.version||data.confirmed!==true) throw new InputError(409,"Open the current WAV and confirm that you listened and verified its intervals.");
          const spans=validateSpans(data.spans,clip.duration);
          if(!spans) throw new InputError(400,"Provide valid non-overlapping timestamps within the WAV.");
          if(!ncert.reviewAudio(user,id,clip.version,spans,field(data,"exception","Educational exception",400,true))) throw new InputError(409,"This recording changed during review.");
          return json(response,200,ncert.detail(lesson));
        }
        if(action==="evaluate"&&method==="POST") {
          role(user,"teacher");
          const audioStatus=ncert.transcriptReview(lesson);
          if(audioStatus==="uncertain") return json(response,200,ncert.detail(lesson));
          if(audioStatus==="pending") throw new InputError(409,"Check the transcript against the original audio before generating a rating. Flag material uncertainty to request human review.");
          const assessed=!!ncert.observations(lesson);
          const estimate=gemini&&canEstimateLanguage(lesson.transcript)&&ncert.needsLanguageEstimate(lesson);
          if(assessed&&!estimate) return json(response,200,ncert.detail(lesson));
          if(!lesson.transcript) throw new InputError(400,"Save your reviewed original transcript before evaluating.");
          const enough=(lesson.transcript.match(/\p{L}/gu)?.length??0)>=lessonEvidence.minimumTranscriptLetters;
          if(!enough&&!assessed) {
            ncert.storeObservations(user,lesson,{},"Insufficient transcript");
            if(!estimate) return json(response,200,ncert.detail(lesson));
          }
          need(gemini,"NCERT transcript evaluation");
          const key=`${id}:${lesson.revision}`;
          let job=ncertJobs.get(key);
          if(!job) {
            const ensureRevision=()=>{
              if(ncert.get(user,id)?.revision!==lesson.revision) throw new InputError(409,"The transcript changed during evaluation. Try again.");
            };
            job=(async()=>{
              if(!assessed&&enough) {
                providerBudget(user);
                const result=await suggestLessonObservations(lesson.transcript,objectivesFor(lesson.chapter,lesson.objectives),lesson.excerpt);
                ensureRevision();
                ncert.storeObservations(user,lesson,result,"Gemini observations");
              }
              if(estimate) {
                let labels;
                try {
                  providerBudget(user);
                  labels=await classifyTranscript(lesson.transcript);
                } catch(error) {
                  if(!(error instanceof SmokeError)&&!(error instanceof InputError&&error.status===429)) throw error;
                  // Academic feedback remains available when the language provider is unavailable.
                }
                ensureRevision();
                if(labels) ncert.storeLanguageEstimate(lesson,labels);
              }
            })().finally(()=>{ncertJobs.delete(key);});ncertJobs.set(key,job);
          }
          await job;return json(response,200,ncert.detail(lesson));
        }
        if(action==="review"&&method==="POST") {
          role(user,"officer");const data=await fields(request);
          if(data.confirmed!==true||!ncert.review(user,lesson,field(data,"basis","Report revision",64))) throw new InputError(409,"Confirm you reviewed the current report and its evidence.");
          return json(response,200,{ok:true});
        }
        throw new InputError(404,"NCERT action not found.");
      }
      if (path.startsWith("/api/teaching/")) {
        role(user,"teacher","officer");
        if (path==="/api/teaching/dashboard"&&method==="GET") {
          const data=Object.fromEntries(new URL(request.url??"/", "http://localhost").searchParams);
          return json(response,200,intelligence.dashboard(user,teachingScope(user,data)));
        }
        if (path==="/api/teaching/policy"&&method==="PUT") {
          role(user,"officer");
          const {enabled,target,weights}=await fields(request);
          if (typeof enabled!=="boolean"||typeof target!=="number"||!Number.isFinite(target)||target<1||target>100||!weights||typeof weights!=="object") {
            throw new InputError(400,"Set a target from 1 to 100 and supply weights for all six factors.");
          }
          const configured={} as Record<Factor,number>;
          const preview={} as Record<Factor,number>;
          for (const factor of Object.keys(defaultWeights) as Factor[]) {
            const value=(weights as Record<string,unknown>)[factor];
            if (typeof value!=="number") throw new InputError(400,"Each factor needs a numeric weight.");
            configured[factor]=value;preview[factor]=10;
          }
          if (weightedScore(preview,configured)===null||configured.language===100) throw new InputError(400,"Weights must total 100% and leave weight for non-language factors.");
          intelligence.setPolicy(user,{enabled,target,weights:configured});return json(response,200,{ok:true});
        }
        if (path==="/api/teaching/plan"&&method==="PUT") {
          const data=await fields(request);
          const scope=teachingScope(user,data);
          const terms=[...new Set(field(data,"terms","Evidence cues",350).split(",").map(value=>value.trim().toLowerCase()).filter(Boolean))];
          if (!terms.length||terms.length>8||terms.some(term=>term.length<2||!/\p{L}/u.test(term))) throw new InputError(400,"Enter one to eight distinct evidence cues containing letters.");
          intelligence.savePlan(user,scope,{chapter:field(data,"chapter","Chapter",100),topic:field(data,"topic","Topic",100),
            concept:field(data,"concept","Concept",100),scheduled:teachingDate(data,"scheduled"),terms,followup:field(data,"followup","Follow-up note",300,true)});
          return json(response,200,{ok:true});
        }
        if (path==="/api/teaching/review"&&method==="POST") {
          const data=await fields(request);
          const scope=teachingScope(user,data);
          const teacher=field(data,"teacher","Teacher",60), action=data.action;
          if (action==="Reviewed") role(user,"officer");
          else if (action==="Context added"||action==="Review requested") role(user,"teacher");
          else throw new InputError(400,"Choose a valid review action.");
          const target=intelligence.dashboard(user,scope).reports.find(report=>report.id===teacher);
          if (!target) throw new InputError(404,"Report not found.");
          const detail=action==="Reviewed" ? target.basis : field(data,"note","Review note",1000);
          if (action==="Reviewed"&&(data.basis!==target.basis||data.confirmed!==true)) throw new InputError(409,"Refresh the report and confirm that you inspected its current evidence.");
          intelligence.reportAction(user,target.key,action,detail);
          return json(response,200,{ok:true});
        }
        if (path==="/api/teaching/query"&&method==="POST") {
          role(user,"officer");
          const data=await fields(request);
          const query=field(data,"query","Teaching question",350).toLowerCase();
          const board=intelligence.dashboard(user,teachingScope(user,data));
          const named=board.reports.find(item=>query.includes(item.name.toLowerCase().replace(" (fictional)","")));
          const reports=named?[named]:board.reports;
          if (board.truncated) return json(response,200,{answer:"Narrow the period before drawing conclusions. This selection has too many records.",evidence:[]});
          if (/english|language target/.test(query)) {
            const eligible=reports.filter(item=>item.applicable.english!==null&&item.applicableClips>=2);
            const met=eligible.filter(item=>item.applicable.english!>=board.policy.target);
            return json(response,200,{answer:!board.policy.enabled?"The school English target is disabled.":!eligible.length?"Insufficient reviewed language evidence for this scope.":
              `${met.length} of ${eligible.length} teachers with qualifying reviewed clips meet the ${board.policy.target}% proposed school target.`,
              evidence:board.policy.enabled?eligible.map(item=>`${item.name} · ${met.includes(item)?"Meets proposed target":"Below proposed target; review context"} · ${item.applicable.english}% across ${item.applicable.teacher}s of classified teacher speech · ${item.applicable.confidence}`):[]});
          }
          if (/syllabus|curricul|not evidenced|gap/.test(query)) {
            const evidence=reports.flatMap(item=>item.coverage.filter(concept=>concept.status!=="Fully evidenced")
              .map(concept=>`${item.name} · ${concept.concept} · ${concept.status}${concept.evidence[0]?` · “${concept.evidence[0].quote}”`:""}`)).slice(0,12);
            return json(response,200,{answer:evidence.length?"These scheduled concepts have incomplete transcript evidence.":"No curriculum gaps can be identified from the available scoped plan and transcripts.",evidence});
          }
          if (/support|concern/.test(query)) {
            const evidence=board.notifications.filter(item=>/support|follow-up/i.test(item.category)&&(!named||item.teacher===named.name))
              .slice(0,12).map(item=>`${item.teacher} · ${item.category} · ${item.reason}`);
            return json(response,200,{answer:evidence.length?"The notification centre has provisional support observations for this scope.":"Insufficient repeated evidence to suggest academic support.",evidence});
          }
          const factor=/example|practical/.test(query)?"examples":/clar|explain/.test(query)?"clarity":null;
          const evidence=reports.flatMap(item=>{
            const matching=item.lessons.flatMap(lesson=>lesson.marked.filter(mark=>!factor||mark.factor===factor&&mark.result==="met")
              .slice(0,1).map(mark=>`${item.name} · ${lesson.title} · “${mark.quote}”`));
            return factor&&matching.length<2?[]:matching;
          }).slice(0,12);
          const rated=reports.filter(item=>item.overall!==null).map(item=>`${item.name} ${item.overall}/10 (${item.analysed} fully analysed lessons)`);
          return json(response,200,{answer:evidence.length?`Provisional observations from stored rubric evidence.${rated.length&&!factor?` ${rated.join("; ")}.`:""}`:
            "Insufficient rubric evidence for this question. Select a class, subject and period with reviewed material.",evidence});
        }
        const alert=path.match(/^\/api\/teaching\/notifications\/([a-f0-9]{64})$/);
        if (alert&&method==="PUT") {
          role(user,"officer");
          const data=await fields(request);
          const status=field(data,"status","Notification status",25);
          if (!["Acknowledged","Dismissed","Investigating","Resolved"].includes(status)) throw new InputError(400,"Choose a valid notification status.");
          if (!intelligence.notificationAction(user,alert[1],status)) throw new InputError(404,"Notification not found.");
          return json(response,200,{ok:true});
        }
        const lessonRoute=path.match(/^\/api\/teaching\/lessons\/([a-z0-9-]{1,60})(?:\/(audio|confirm-audio|correction|analyse))?$/);
        if (!lessonRoute) throw new InputError(404,"Teaching action not found.");
        const [,id,action]=lessonRoute;
        const lesson=intelligence.lessonFor(user,id);
        if (!lesson) throw new InputError(404,"Published lesson not found in this scope.");
        if (method==="GET"&&!action) return json(response,200,{...intelligence.source(lesson),original:lesson.transcript,
          audio:intelligence.recording(id),marks:intelligence.marks(lesson)??[],audit:intelligence.lessonAudit(user,id)});
        if (method==="GET"&&action==="audio") {
          const wav=intelligence.audio(id);
          if (!wav) throw new InputError(404,"Consented recording is unavailable.");
          return sendAudio(request,response,wav);
        }
        if (method==="PUT"&&action==="correction") {
          role(user,"teacher");
          const data=await fields(request);
          if (data.version!==intelligence.source(lesson).version) throw new InputError(409,"Reload the evidence before saving a correction.");
          intelligence.correct(user,lesson,field(data,"transcript","Corrected report transcript",12000));
          return json(response,200,{ok:true});
        }
        if (method==="POST"&&action==="audio") {
          role(user,"teacher");
          if (!limit(`teaching-audio:${user.id}`,8,60_000)) throw new InputError(429,"Wait before attaching another recording.");
          const type=request.headers["content-type"]??"";
          if (!type.startsWith("multipart/form-data;")) throw new InputError(415,"Attach a consented original WAV and time intervals.");
          const payload=await body(request,audioLimit+32_768);
          const form=await new Response(new Uint8Array(payload),{headers:{"Content-Type":type}}).formData().catch(()=>null);
          const clip=form?.get("audio");
          if (!(clip instanceof File)||form?.get("consent")!=="yes") throw new InputError(400,"Confirm consent and attach the original WAV.");
          const recording=validateAudio(Buffer.from(await clip.arrayBuffer()),clip.type);
          if (recording.mime!=="audio/wav") throw new InputError(415,"Attach a WAV so CLEARN can validate the time intervals.");
          const duration=wavSeconds(recording.bytes);
          let annotations:unknown;
          try { annotations=JSON.parse(String(form?.get("spans"))); } catch {}
          const spans=validateSpans(annotations,duration);
          if (!spans) throw new InputError(400,"Intervals must be valid, non-overlapping and within the recording duration.");
          intelligence.saveAudio(user,id,recording.bytes,duration,spans);
          return json(response,201,{duration});
        }
        if (method==="POST"&&action==="confirm-audio") {
          role(user,"officer");
          const data=await fields(request);
          if (data.confirmed!==true) throw new InputError(400,"Confirm you listened to the recording and checked its intervals.");
          if (!intelligence.confirmAudio(user,id,field(data,"version","Recording version",64),field(data,"exception","Educational exception",400,true))) {
            throw new InputError(409,"Recording changed or is unavailable. Refresh before reviewing.");
          }
          return json(response,200,{ok:true});
        }
        if (method==="POST"&&action==="analyse") {
          const cached=intelligence.marks(lesson);
          if (cached?.length) return json(response,200,{count:cached.length,cached:true});
          need(gemini,"Transcript rubric suggestions");
          const evidence=intelligence.source(lesson);
          const key=`${id}:${evidence.version}`;
          let job=teachingJobs.get(key);
          if (!job) {
            providerBudget(user);
            const requestMarks=()=>suggestMarks(evidence.transcript,lesson.classLevel);
            job=requestMarks().catch(error=>{
              if (!(error instanceof SmokeError)||!error.message.match(/HTTP (502|503|504)\b/)) throw error;
              providerBudget(user);return requestMarks();
            }).then(result=>{
              if (!result.length) throw new SmokeError("No evidence-backed rubric observations were returned.");
              if (intelligence.source(lesson).version!==evidence.version) throw new InputError(409,"The transcript changed during analysis. Try again.");
              intelligence.saveMarks(user,lesson,evidence.version,result);
            }).finally(()=>{teachingJobs.delete(key);});
            teachingJobs.set(key,job);
          }
          await job;
          return json(response,200,{count:intelligence.marks(lesson)?.length??0,cached:false});
        }
        throw new InputError(404,"Teaching action not found.");
      }
      if (method === "GET" && path === "/api/progress") {
        role(user, "student");
        return json(response, 200, assessment.progress(user.id).filter(item => {
          const lesson = store.get(String(item.lessonId));
          return lesson?.school === user.school && user.classes.includes(lesson.classLevel);
        }));
      }
      if (method === "GET" && path === "/api/missed") {
        role(user, "student");
        return json(response, 200, school.missed(user));
      }
      if (method === "GET" && path === "/api/attendance") {
        role(user, "teacher");
        return json(response, 200, store.list(user,true).filter(lesson=>lesson.teacherId===user.id));
      }
      const attendanceRoute = path.match(/^\/api\/attendance\/([a-z0-9-]{1,60})$/);
      if (attendanceRoute && (method === "GET" || method === "POST")) {
        role(user, "teacher");
        const lesson = store.get(attendanceRoute[1]);
        if (!lesson?.publishedAt || lesson.school !== user.school || lesson.teacherId !== user.id ||
            !user.classes.includes(lesson.classLevel)) throw new InputError(404, "Class session not found.");
        const roster = school.roster(user.school,lesson.classLevel,lesson.id);
        if (method === "POST") {
          const data = await fields(request);
          const studentId = field(data,"studentId","Student",40);
          const status = field(data,"status","Attendance",10);
          if (!roster.some(row=>row.id===studentId) || !["present","absent","unknown"].includes(status)) {
            throw new InputError(400, "Choose a student in this class and a valid attendance status.");
          }
          school.mark(lesson.id,studentId,status,user.id);
          return json(response,200,school.roster(user.school,lesson.classLevel,lesson.id));
        }
        return json(response,200,roster);
      }
      if (path === "/api/resources" && method === "GET") {
        role(user, "teacher","student","officer");
        return json(response, 200, school.list(user,user.role==="teacher"));
      }
      if (path === "/api/resources" && method === "POST") {
        role(user, "teacher");
        const data = await fields(request);
        const classLevel = field(data,"classLevel","Class",20);
        classAccess(user,classLevel);
        const subject = field(data,"subject","Subject",30);
        if (!subjects.includes(subject)) throw new InputError(400,"Choose a valid subject.");
        const url = field(data,"url","Video URL",1400);
        let videoURL: URL;
        try { videoURL = new URL(url); } catch { throw new InputError(400,"Enter a valid HTTPS video link."); }
        if (videoURL.protocol !== "https:" || videoURL.username || videoURL.password || !/\.(mp4|webm|ogv)$/i.test(videoURL.pathname)) {
          throw new InputError(400,"Use a direct HTTPS link to a permitted MP4, WebM, or Ogg video.");
        }
        const lessonId = field(data,"lessonId","Related lesson",60,true);
        const related = lessonId ? store.get(lessonId) : undefined;
        if (lessonId && (related?.school !== user.school || related.teacherId !== user.id ||
            related.classLevel !== classLevel || related.subject !== subject || !related.publishedAt)) {
          throw new InputError(400,"Choose a published lesson you manage in that class and subject.");
        }
        const id = school.add(user,{classLevel,subject,url:videoURL.toString(),lessonId:lessonId || null,duration:null,
          title:field(data,"title","Title",120), chapter:field(data,"chapter","Chapter",90), topic:field(data,"topic","Topic",90),
          description:field(data,"description","Description",350),source:field(data,"source","Source attribution",160)});
        return json(response,201,school.get(id));
      }
      const generationRoute=path.match(/^\/api\/generate-lesson\/([a-z0-9-]{1,60})$/);
      if(generationRoute&&(method==="GET"||method==="POST")) {
        role(user,"teacher");
        const lesson=store.get(generationRoute[1]);
        if(!lesson?.publishedAt || lesson.school!==user.school || lesson.teacherId!==user.id || !user.classes.includes(lesson.classLevel)){
          throw new InputError(404,"Choose a published transcript from a class you manage.");
        }
        if(method==="GET")return json(response,200,narrationJobs.get(lesson.id)??{state:"idle"});
        need(gemini&&tts,"Narrated lesson generation");
        if(narrationJobs.get(lesson.id)?.state==="running")return json(response,202,narrationJobs.get(lesson.id));
        const voice=cartesiaVoice();
        const narrationSpeed=0.86;
        const config=`v2:${setting("GEMINI_MODEL")??"gemini-3.5-flash-lite"}:${voice}:sonic-3.6:${narrationSpeed}`;
        const id=narratedId(lesson.id,lesson.revision,lesson.topic,config);
        const existing=school.get(id);
        if(existing?.status==="removed")throw new InputError(409,"The cached resource was removed.");
        if(existing?.duration) {
          const state={state:"done" as const,detail:"Loaded the saved narrated lesson.",resource:id,duration:existing.duration};
          narrationJobs.set(lesson.id,state);
          return json(response,200,state);
        }
        if(narrationJobs.size>=40)for(const [key,value] of narrationJobs)if(value.state!=="running")narrationJobs.delete(key);
        if([...narrationJobs.values()].filter(value=>value.state==="running").length>=2)throw new InputError(429,"Other lessons are being prepared. Try again shortly.");
        const state:{ state:"running"|"done"|"failed"; detail:string; resource?:string; duration?:number }={state:"running",detail:"Writing scenes from the published transcript…"};
        narrationJobs.set(lesson.id,state);
        void (async ()=>{
          try {
            let plan=narrated.plan(id);
            if(!plan) {
              providerBudget(user);
              plan=await writeLesson(lesson.topic,lesson.segments);
              school.add(user,{classLevel:lesson.classLevel,subject:lesson.subject,topic:lesson.topic,chapter:lesson.topic,
                title:plan.title,description:plan.objective,source:"AI-generated from the published classroom transcript",
                url:"",lessonId:lesson.id,duration:null},"narrated",id);
              narrated.savePlan(id,plan);
            }
            for(const [index,scene] of plan.scenes.entries()) {
              state.detail=`Narrating scene ${index+1} of ${plan.scenes.length}…`;
              if(narrated.narration(id,index))continue;
              providerBudget(user);
              narrated.saveAudio(id,index,await synthesize(cartesiaHeaders(),voice,scene.narration,narrationSpeed));
            }
            state.duration=narrated.complete(id,plan.title,plan.objective);
            state.resource=id;state.state="done";state.detail="Ready for teacher review.";
          }catch(error){
            state.state="failed";
            state.detail=error instanceof SmokeError && /source|scene/.test(error.message) && !/HTTP/.test(error.message)
              ? error.message
              : "Generation was interrupted. Retry to reuse any completed scenes.";
          }
        })();
        return json(response,202,state);
      }
      const playerRoute=path.match(/^\/api\/narrated\/([a-z0-9-]{1,60})(?:\/([0-3])\/audio)?$/);
      if(playerRoute&&method==="GET") {
        role(user,"teacher","student","officer");
        const [,id,scene]=playerRoute;
        const resource=school.get(id);
        if(!resource||resource.kind!=="narrated"||resource.school!==user.school||!user.classes.includes(resource.classLevel)||
           resource.status==="removed"||(resource.status!=="approved"&&!(user.role==="teacher"&&resource.teacher===user.id))){
          throw new InputError(404,"Narrated lesson not found.");
        }
        const plan=narrated.plan(id);
        if(!plan||!narrated.ready(id))throw new InputError(409,"The narration is not finished.");
        if(scene!==undefined) {
          const audio=narrated.narration(id,Number(scene));
          if(!audio)throw new InputError(404,"Narration is unavailable.");
          return sendAudio(request,response,audio.audio);
        }
        return json(response,200,{...plan,lessonId:resource.lessonId,status:resource.status,duration:resource.duration});
      }
      const resourceRoute = path.match(/^\/api\/resources\/([a-z0-9-]{1,60})\/(media|review|watched)$/);
      if (resourceRoute) {
        role(user,"teacher","student","officer");
        const [,id,action] = resourceRoute;
        const resource = school.get(id);
        if (!resource || resource.school!==user.school || !user.classes.includes(resource.classLevel) ||
            (resource.status!=="approved" && !(user.role==="teacher" && resource.teacher===user.id))) {
          throw new InputError(404,"Resource not found.");
        }
        if (action==="media" && method==="GET" && resource.kind==="sample") {
          const filename = { "demo-fractions": "fractions.mp4", "demo-water": "water.mp4" }[id];
          if (!filename) throw new InputError(404,"Video not found.");
          return sendMedia(request,response,await readFile(new URL(`../public/media/${filename}`,import.meta.url)),"video/mp4");
        }
        if (action==="review" && method==="POST") {
          role(user,"teacher");
          if (resource.teacher!==user.id || resource.kind==="sample" || resource.status==="removed") throw new InputError(403,"Resource cannot be changed.");
          const decision = (await fields(request)).approved;
          if (typeof decision !== "boolean") throw new InputError(400,"Choose whether to approve or remove this resource.");
          if(decision&&resource.kind==="narrated"&&!narrated.ready(id))throw new InputError(409,"Wait until all scenes finish generating.");
          school.moderate(id,decision);
          return json(response,200,{ok:true});
        }
        if (action==="watched" && method==="POST") {
          role(user,"student");
          if (resource.lessonId) school.record(user.id,resource.lessonId,"watched",id);
          return json(response,200,{ok:true});
        }
      }
      if (path==="/api/explore" && method==="POST") {
        role(user,"student");
        const query = field(await fields(request),"query","Search request",350);
        const lessons = resolveTopics(store.list(user,true),query);
        const resources = resolveTopics(school.list(user),query);
        const topics = [...new Set([...lessons,...resources].map(item=>item.topic))];
        const intent = /\b(test|quiz|assess)\b/i.test(query) ? "assessment" :
          /\b(video|watch|play)\b/i.test(query) ? "videos" : /\b(missed|catch up|absent)\b/i.test(query) ? "missed" : "doubt";
        return json(response,200,{ intent, topics, lessons:lessons.map(({id,title,topic,subject})=>({id,title,topic,subject})),
          resources:resources.map(({id,title,topic})=>({id,title,topic})) });
      }
      if (path==="/api/insights" && (method==="GET" || method==="POST")) {
        role(user,"teacher","officer");
        const query=method==="POST"?field(await fields(request),"query","Insight question",350):"";
        const view=academic.dashboard(user,store.list(user,true),query);
        let answer="";
        if (query) {
          if (/\b(catch|missed|absent|absence)\b/i.test(query)) answer=`${view.absences} recorded absence(s), including ${view.sampleAbsences} sample record(s). ${view.needCatchup} learner(s) have a recorded absence with no linked learning action yet.`;
          else if (/\b(feedback|comments)\b/i.test(query)) answer=view.themes.length?view.themes.map(x=>`${x.theme}: ${x.count}`).join(" · "):"There is no submitted feedback for this selection.";
          else if (/\b(gap|gaps|struggl\w*|understanding|help|support)\b/i.test(query)) answer=view.gaps.length ?
            `Based on ${view.indicatorCount} latest indicators across ${view.learners} learner(s), suggested review: ${view.gaps.slice(0,4).map(x=>`${x.concept} (${x.learners} learner(s))`).join(", ")}.` :
            view.indicatorCount > view.outcomes["Insufficient evidence"] ? "There are no recorded gaps in these assessments." :
              view.indicatorCount ? "The submitted answers do not yet provide enough evidence to identify a learning gap." : "There are no assessments in this selection yet.";
          else if (/\b(coverage|taught|concepts|topics|evidence|evidenced|transcript|curriculum|week)\b/i.test(query)) {
            const missing=/\b(not|missing|uncovered)\b/i.test(query);
            const concepts=view.coverage.filter(row=>missing?row.status!=="Evidenced":row.evidence.length>0);
            answer=concepts.length?concepts.slice(0,8).map(row=>`${row.concept} · ${row.status}`).join(" / "):
              `There is no matching transcript evidence for this question. ${view.lessons.length} published lesson(s) are in scope.`;
          } else answer="Try asking about curriculum evidence, learning gaps, feedback, or missed classes.";
        }
        return json(response,200,{...view,answer});
      }
      if (path==="/api/curriculum" && method==="POST") {
        role(user,"officer");
        const data=await fields(request);
        const classLevel=field(data,"classLevel","Class",20);
        const subject=field(data,"subject","Subject",30);
        classAccess(user,classLevel);
        if(!subjects.includes(subject))throw new InputError(400,"Choose a valid subject.");
        const keywords=field(data,"keywords","Evidence terms",200).split(",").map(value=>value.trim()).filter(Boolean);
        if(!keywords.length||keywords.length>8||keywords.some(word=>word.length<3))throw new InputError(400,"Enter one to eight comma-separated search terms of at least three characters.");
        academic.plan(user,classLevel,subject,field(data,"concept","Planned concept",100),keywords.join(","));
        return json(response,200,{ok:true});
      }
      if (path==="/api/parent" && method==="GET") {
        role(user,"parent");
        return json(response,200,accounts.children(user).map(child=>({
          id:child.id,name:child.name,classes:child.classes,teachers:inbox.teachers(user,child.id),
          missed:school.missed(child),
          lessons:store.list(child,true).slice(0,10).map(({id,title,subject,topic,lessonDate,sample})=>({id,title,subject,topic,lessonDate,sample})),
          attempts:assessment.progress(child.id).filter(item=>{
            const lesson=store.get(String(item.lessonId));
            return lesson?.school===child.school&&child.classes.includes(lesson.classLevel);
          }),
        })));
      }
      if (path === "/api/message-preference" && (method === "GET" || method === "PUT")) {
        role(user, "parent", "teacher");
        if (method === "GET") return json(response, 200, { language: inbox.preferredLanguage(user) });
        const { language } = await fields(request);
        if (!isMessageLanguage(language)) throw new InputError(400, "Choose English, Telugu or Hindi.");
        inbox.savePreference(user, language);
        return json(response, 200, { language });
      }
      if (path==="/api/conversations" && (method==="GET" || method==="POST")) {
        role(user,"parent","teacher");
        if(method==="GET") {
          const threads=inbox.list(user);
          return json(response,200,readOnly?threads.map(thread=>({...thread,topic:previewTopics.get(String(thread.id))})):threads);
        }
        role(user,"parent");
        const data=await fields(request);
        const id=inbox.start(user,field(data,"student","Linked child",40),field(data,"teacher","Assigned teacher",40));
        if(!id)throw new InputError(404,"No assigned teacher and linked child match this request.");
        return json(response,201,{id});
      }
      const conversationRoute=path.match(/^\/api\/conversations\/([a-z0-9-]{1,60})(?:\/(messages|resolve|transcribe\/[a-z]{2}))?$/);
      if(conversationRoute) {
        role(user,"parent","teacher");
        const [,id,action]=conversationRoute;
        const thread=inbox.get(user,id);
        if(!thread)throw new InputError(404,"Conversation not found.");
        if(method==="GET"&&!action) {
          const messages=inbox.thread(user,id);
          return json(response,200,readOnly?{...messages,topic:previewTopics.get(id)}:messages);
        }
        if(method==="POST"&&action==="resolve"){
          role(user,"teacher");inbox.resolve(user,id);return json(response,200,{ok:true});
        }
        if (method === "POST" && action?.startsWith("transcribe/")) {
          if (thread.resolvedAt) throw new InputError(409, "This conversation has been resolved.");
          const language = action.slice("transcribe/".length);
          if (!isMessageLanguage(language)) throw new InputError(400, "Choose English, Telugu or Hindi.");
          need(stt, "Message transcription");
          const { bytes, mime, filename } = await recording(request);
          providerBudget(user);
          return json(response, 200, { transcript: await transcribeRecording(cartesiaHeaders(), bytes, mime, filename, language) });
        }
        if(method==="POST"&&action==="messages"){
          if(thread.resolvedAt)throw new InputError(409,"This conversation has been resolved.");
          if(!limit(`messages:${user.id}`,10,60_000))throw new InputError(429,"Please wait before sending more messages.");
          const type=request.headers["content-type"]??"";
          if(!type.startsWith("multipart/form-data;"))throw new InputError(415,"Attach a recording and its reviewed transcript.");
          const payload=await body(request,audioLimit+16_384);
          const form=await new Response(new Uint8Array(payload),{headers:{"Content-Type":type}}).formData().catch(()=>null);
          const audio=form?.get("audio");
          if(!(audio instanceof File))throw new InputError(400,"No voice recording was attached.");
          const reviewed=field({text:form?.get("transcript")},"text","Reviewed transcript",2000);
          const language = form?.get("language") ?? "en";
          if (!isMessageLanguage(language) && language !== "mixed") {
            throw new InputError(400, "Choose English, Telugu, Hindi or mixed languages.");
          }
          const checked=validateAudio(Buffer.from(await audio.arrayBuffer()),audio.type);
          const key=inbox.send(user,id,reviewed,checked.mime,checked.bytes,language);
          if(!key)throw new InputError(409,"The conversation was resolved before the message arrived.");
          return json(response,201,{id:key});
        }
      }
      const voiceRoute=path.match(/^\/api\/messages\/([a-z0-9-]{1,60})\/audio$/);
      if(voiceRoute&&method==="GET"){
        role(user,"parent","teacher");
        const audio=inbox.audio(user,voiceRoute[1]);
        if(!audio)throw new InputError(404,"Message audio not found.");
        return sendMedia(request,response,audio.bytes,audio.mime);
      }
      const translationRoute = path.match(/^\/api\/messages\/([a-z0-9-]{1,60})\/translations\/([a-z]{2})(\/audio)?$/);
      if (translationRoute && (method === "GET" || method === "POST")) {
        role(user, "parent", "teacher");
        const [, id, language, audio] = translationRoute;
        const message = inbox.message(user, id);
        if (!message) throw new InputError(404, "Message not found.");
        if (!isMessageLanguage(language)) throw new InputError(400, "Choose English, Telugu or Hindi.");
        if (message.language === language) throw new InputError(409, "The original message is already in this language.");
        const saved = inbox.translation(id, language);
        if (audio && method === "GET") {
          const wav = inbox.translationAudio(id, language);
          if (!wav) throw new InputError(404, "Translated audio is not ready.");
          return sendAudio(request, response, wav);
        }
        if (audio && method === "POST") {
          if (!saved) throw new InputError(409, "Translate the message before requesting audio.");
          if (!saved.hasAudio) {
            need(tts, "Translated audio");
            await messageJob(`${id}:${language}:audio`, user, async () => {
              const wav = await synthesize(cartesiaHeaders(), cartesiaVoice(), saved.text, undefined, language);
              inbox.saveTranslationAudio(id, language, wav);
            });
          }
        } else if (!saved && method === "POST") {
          need(gemini, "Message translation");
          await messageJob(`${id}:${language}:text`, user, async () => {
            inbox.saveTranslation(id, language, await translateMessage(message.transcript, message.language, language));
          });
        }
        if (!inbox.message(user, id)) throw new InputError(404, "Message not found.");
        const translation = inbox.translation(id, language);
        if (!translation) throw new InputError(404, "Translation is not ready.");
        return json(response, 200, translation);
      }
      const assessmentRoute = path.match(/^\/api\/assessments\/([a-z0-9-]{1,60})(?:\/([012])\/(attempt|audio))?$/);
      if (assessmentRoute && (method === "GET" || method === "POST")) {
        role(user, "student");
        const [, id, indexText, action] = assessmentRoute;
        const lesson = store.get(id);
        if (!lesson?.publishedAt || lesson.school !== user.school || !user.classes.includes(lesson.classLevel)) {
          throw new InputError(404, "Lesson not found.");
        }
        let items = assessment.get(id, lesson.revision);
        if (!action && method === "POST" && !items) {
          need(gemini, "Assessment generation");
          const cacheKey = `${id}:${lesson.revision}`;
          let job = assessmentJobs.get(cacheKey);
          if (!job) {
            providerBudget(user);
            job = draftAssessment(lesson.segments).then((plan) => {
              assessment.save(id, lesson.revision, plan);
              return plan;
            }).finally(() => { assessmentJobs.delete(cacheKey); });
            assessmentJobs.set(cacheKey, job);
          }
          items = await job;
        }
        if (!action) return json(response, 200, items?.map(({ prompt, kind, concept }) => ({ prompt, kind, concept })) ?? []);
        if (!items) throw new InputError(404, "Prepare the questions first.");
        const index = Number(indexText);
        const item = items[index];
        if (action === "attempt" && method === "POST") {
          const answer = field(await fields(request), "response", "Reviewed answer", 1400);
          need(gemini, "Learning feedback");
          providerBudget(user);
          return json(response, 201, assessment.attempt(id, lesson.revision, index, user.id, answer, await assess(item, answer), item));
        }
        if (action === "audio" && method === "POST") {
          need(tts, "Spoken assessment prompt");
          const voice = cartesiaVoice();
          const config = `${voice}:sonic-3.6:en`;
          const saved = assessment.audio(id, lesson.revision, index, config);
          if (saved) return sendAudio(request, response, saved);
          const cacheKey = `assessment:${id}:${lesson.revision}:${index}:${config}`;
          let job = audioJobs.get(cacheKey);
          if (!job) {
            providerBudget(user);
            job = synthesize(cartesiaHeaders(), voice, item.prompt).then((wav) => {
              assessment.saveAudio(id, lesson.revision, index, config, wav);
              return wav;
            }).finally(() => { audioJobs.delete(cacheKey); });
            audioJobs.set(cacheKey, job);
          }
          return sendAudio(request, response, await job);
        }
      }
      if (method === "GET" && ["/api/lessons", "/api/drafts"].includes(path)) {
        role(user, ...(path === "/api/drafts" ? ["teacher"] as const : ["teacher","student","officer"] as const));
        return json(response, 200, store.list(user, path === "/api/lessons"));
      }
      if (method === "POST" && path === "/api/transcriptions") {
        need(stt, "Transcription");
        const { bytes, mime, filename } = await recording(request);
        providerBudget(user);
        return json(response, 200, { transcript: await transcribeRecording(cartesiaHeaders(), bytes, mime, filename) });
      }
      if (method === "POST" && path === "/api/drafts") {
        role(user, "teacher");
        const input = lessonInput(await fields(request));
        classAccess(user, input.classLevel);
        return json(response, 201, store.create(input, user));
      }
      const lessonRoute = path.match(/^\/api\/(drafts|lessons)\/([a-z0-9-]{1,60})(?:\/(summary|publish|questions|feedback))?$/);
      if (lessonRoute) {
        const [, scope, id, action] = lessonRoute;
        role(user, ...(scope === "drafts" ? ["teacher"] as const : ["teacher","student","officer"] as const));
        const lesson = store.get(id);
        if (!lesson || lesson.school !== user.school || !user.classes.includes(lesson.classLevel) ||
            (scope === "lessons" && !lesson.publishedAt) || (scope === "drafts" && (lesson.sample || lesson.teacherId !== user.id))) {
          throw new InputError(404, "Lesson not found.");
        }
        if (method === "GET" && !action) return json(response, 200, lesson);
        if (scope==="lessons" && action==="feedback" && method==="POST") {
          role(user,"student");
          if(!limit(`feedback:${user.id}`,12,60_000))throw new InputError(429,"Please wait before submitting more feedback.");
          const value=field(await fields(request),"text","Feedback transcript",700);
          return json(response,201,{theme:academic.addFeedback(id,user.id,value)});
        }
        if (scope === "drafts") {
          if (method === "PUT" && !action) {
            const data = await fields(request);
            const input = lessonInput(data);
            classAccess(user, input.classLevel);
            const updated = store.update(id, revision(data), input);
            if (!updated) throw new InputError(409, "This lesson changed or is published. Reopen it to see the latest version.");
            return json(response, 200, updated);
          }
          if (method === "POST" && (action === "summary" || action === "publish")) {
            const rev = revision(await fields(request));
            if (lesson.publishedAt || lesson.revision !== rev) throw new InputError(409, "This lesson changed or is published. Reopen it.");
            if (!lesson.transcript) throw new InputError(400, "Add and review a transcript first.");
            if (action === "publish") {
              const published = store.publish(id, rev);
              if (!published) throw new InputError(409, "This lesson changed. Reopen it and try again.");
              return json(response, 200, published);
            }
            need(gemini, "Lesson summary");
            if (lesson.summary) return json(response, 200, lesson);
            providerBudget(user);
            const result = await summarize(lesson.transcript);
            const updated = store.saveSummary(id, rev, result.summary, result.concepts);
            if (!updated) throw new InputError(409, "The draft changed during summarization. Reopen it and try again.");
            return json(response, 200, updated);
          }
        }
        if (scope === "lessons" && action === "questions") {
          role(user, "student");
          if (method === "GET") return json(response, 200, store.history(id, user.id));
          if (method === "POST") {
            const question = field(await fields(request), "question", "Question", 500);
            const reply = await answerQuestion(lesson.segments, question, gemini, () => providerBudget(user));
            if (readOnly) return json(response, 200, { ...reply, question, createdAt: new Date().toISOString(), hasAudio: false });
            school.record(user.id,lesson.id,"question");
            return json(response, 201, store.addQuestion(id, user.id, question, reply));
          }
        }
      }
      const speechRoute = path.match(/^\/api\/questions\/([a-z0-9-]{1,60})\/audio$/);
      if (speechRoute && (method === "GET" || method === "POST")) {
        role(user, "student");
        const id = speechRoute[1];
        const saved = store.speech(id, user.id);
        const lesson = saved && store.get(saved.lessonId);
        if (!saved || saved.source !== "gemini" || !lesson?.publishedAt || lesson.school !== user.school || !user.classes.includes(lesson.classLevel)) {
          throw new InputError(404, "This answer has no live narration.");
        }
        if (saved.audio) return sendAudio(request, response, saved.audio);
        if (method === "GET") throw new InputError(404, "Audio has not been generated yet.");
        need(tts, "Answer audio");
        let job = audioJobs.get(id);
        if (!job) {
          providerBudget(user);
          job = synthesize(cartesiaHeaders(), cartesiaVoice(), saved.answer).then((wav) => {
            store.saveAudio(id, wav);
            return wav;
          }).finally(() => { audioJobs.delete(id); });
          audioJobs.set(id, job);
        }
        return sendAudio(request, response, await job);
      }
      throw new InputError(404, "Page or action not found.");
    } catch (error) {
      if (error instanceof InputError) return json(response, error.status, { error: error.message });
      if (error instanceof SmokeError) {
        const reason = error.message;
        if (reason.startsWith("No speech")) return json(response, 422, { error: reason });
        if (reason.includes("HTTP 429")) return json(response, 429, { error: "The provider is rate limiting requests. Wait a moment and retry." });
        if (/HTTP (400|401|403|404)|must be|Set GEMINI_MODEL/.test(reason)) {
          return json(response, 502, { error: "The provider rejected the request. Check the server’s key, model or voice settings, and try again." });
        }
        return json(response, 502, { error: "The provider did not complete this request. Please retry in a moment." });
      }
      console.error("CLEARN request failed unexpectedly.");
      return json(response, 500, { error: "Something went wrong. Try again or restart the local server." });
    }
  });
  server.on("close", () => { sampleTeaching?.close(); store.close(); });
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? "127.0.0.1";
  const db = process.env.CLEARN_DB ?? fileURLToPath(new URL("../data/clearn.sqlite", import.meta.url));
  const server = createApp(db, { demo: process.env.CLEARN_DEMO === "1", readOnly: process.env.CLEARN_READ_ONLY === "1" });
  server.listen(port, host, () => console.log(`CLEARN is ready at http://localhost:${port}`));
}
