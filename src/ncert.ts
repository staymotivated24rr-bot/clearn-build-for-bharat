import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { User } from "./access.ts";
import { curriculum, objectivesFor, importCurriculum } from "./ncert-curriculum.ts";
import { estimateTranscriptLanguage, transcriptLanguageVersion } from "./ncert-language.ts";
import { calculateLesson, evaluateLanguage, lessonEvidence, lessonFactors, lessonRubricVersion, lessonValidationVersion, lessonWeights, scriptEstimate, validateLessonObservations, type Weights } from "./ncert-rubric.ts";
import type { Span } from "./teaching-rubric.ts";

export const ncertClass="Class 7", ncertSubject="Science";
export type NcertPolicy={weights:Weights;academic:number;priority:number;coverage:number;repeated:number;recognition:number};
const defaults:NcertPolicy={weights:lessonWeights,academic:6,priority:4,coverage:60,repeated:5,recognition:9};
type AudioTranscriptReview={version:string;status:"confirmed"|"uncertain"};
type LessonInput={title:string;chapter:number;topic:string;objectives:string[];date:string;minutes:number|null;excerpt:boolean;transcript:string;
  audioTranscriptReview?:AudioTranscriptReview};
type Lesson=LessonInput&{id:string;school:string;teacher:string;name:string;revision:number;reviewBasis:string|null};
type Recording={duration:number|null;mime:string;spans:Span[];reviewed:boolean;synthetic:boolean;exception:string;version:string;basis:string};
const json=<T>(value:unknown):T=>JSON.parse(String(value));
const digest=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const dateNow=()=>new Date().toISOString();

export function ncertStore(db:DatabaseSync,schoolPolicy:(school:string)=>{enabled:boolean;target:number},demo=false) {
  const imported=importCurriculum(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS ncert_lessons(id TEXT PRIMARY KEY,school TEXT NOT NULL REFERENCES schools(id),teacher TEXT NOT NULL REFERENCES users(id),
      details TEXT NOT NULL, lesson_date TEXT NOT NULL, chapter INTEGER NOT NULL, revision INTEGER NOT NULL, review_basis TEXT) STRICT;
    CREATE INDEX IF NOT EXISTS ncert_lessons_scope ON ncert_lessons(school,teacher,lesson_date,chapter);
    CREATE TABLE IF NOT EXISTS ncert_revisions(lesson TEXT NOT NULL REFERENCES ncert_lessons(id),revision INTEGER NOT NULL,
      details TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(lesson,revision)) STRICT;
    CREATE TABLE IF NOT EXISTS ncert_audio(lesson TEXT PRIMARY KEY REFERENCES ncert_lessons(id),bytes BLOB NOT NULL,
      mime TEXT NOT NULL,duration REAL,version TEXT NOT NULL,review TEXT) STRICT;
    CREATE TABLE IF NOT EXISTS ncert_asr(lesson TEXT NOT NULL REFERENCES ncert_lessons(id),version TEXT NOT NULL,
      language TEXT NOT NULL,transcript TEXT NOT NULL,words TEXT NOT NULL,at TEXT NOT NULL,PRIMARY KEY(lesson,version,language)) STRICT;
    CREATE TABLE IF NOT EXISTS ncert_observations(lesson TEXT NOT NULL REFERENCES ncert_lessons(id),revision INTEGER NOT NULL,
      edition TEXT NOT NULL,rubric TEXT NOT NULL, source TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(lesson,revision,edition,rubric)) STRICT;
    CREATE TABLE IF NOT EXISTS ncert_calculations(lesson TEXT NOT NULL REFERENCES ncert_lessons(id),basis TEXT NOT NULL,
      data TEXT NOT NULL, PRIMARY KEY(lesson,basis)) STRICT;
    CREATE TABLE IF NOT EXISTS ncert_transcript_language(lesson TEXT NOT NULL REFERENCES ncert_lessons(id),basis TEXT NOT NULL,
      labels TEXT NOT NULL, PRIMARY KEY(lesson,basis)) STRICT;
    CREATE TABLE IF NOT EXISTS ncert_policies(school TEXT PRIMARY KEY REFERENCES schools(id),config TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS ncert_alerts(id TEXT PRIMARY KEY,lesson TEXT NOT NULL REFERENCES ncert_lessons(id),revision INTEGER NOT NULL,
      rule TEXT NOT NULL,basis TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'New') STRICT;
    CREATE TABLE IF NOT EXISTS ncert_events(id INTEGER PRIMARY KEY,lesson TEXT NOT NULL REFERENCES ncert_lessons(id),
      actor TEXT NOT NULL, event TEXT NOT NULL, at TEXT NOT NULL) STRICT;
  `);
  function decode(row:Record<string,unknown>):Lesson {
    return {...json<LessonInput>(row.details),id:String(row.id),school:String(row.school),teacher:String(row.teacher),name:String(row.name),
      revision:Number(row.revision),reviewBasis:row.review_basis as string|null};
  }
  const select=`SELECT l.*,u.name FROM ncert_lessons l JOIN users u ON l.teacher=u.id AND l.school=u.school_id AND u.role='teacher'
    WHERE l.school=? AND EXISTS(SELECT 1 FROM class_memberships m WHERE m.user_id=u.id AND m.school_id=l.school AND m.class_level='Class 7')`;
  function get(user:User,id:string) {
    if (!user.classes.includes(ncertClass)) return;
    const row=db.prepare(`${select} AND l.id=? AND (? IS NULL OR l.teacher=?)`).get(user.school,id,user.role==="teacher"?user.id:null,user.id);
    return row?decode(row):undefined;
  }
  function policy(school:string) {
    const row=db.prepare("SELECT config FROM ncert_policies WHERE school=?").get(school);
    return row?json<NcertPolicy>(row.config):defaults;
  }
  function event(user:User,id:string,message:string) {
    db.prepare("INSERT INTO ncert_events(lesson,actor,event,at) VALUES (?,?,?,?)").run(id,user.id,message,dateNow());
  }
  function audio(id:string) {
    const row=db.prepare("SELECT bytes,mime,duration,version FROM ncert_audio WHERE lesson=?").get(id);
    return row?{bytes:Buffer.from(row.bytes as Uint8Array),mime:String(row.mime),duration:row.duration as number|null,version:String(row.version)}:undefined;
  }
  function recording(id:string):Recording|undefined {
    const row=db.prepare("SELECT mime,duration,version,review FROM ncert_audio WHERE lesson=?").get(id);
    if (!row) return;
    const review=row.review?json<{spans:Span[];exception:string;synthetic:boolean}>(row.review):undefined;
    return {mime:String(row.mime),duration:row.duration as number|null,version:String(row.version),basis:digest([row.version,row.review]),
      reviewed:!!review,spans:review?.spans??[],synthetic:review?.synthetic??false,exception:review?.exception??""};
  }
  function observations(lesson:Lesson) {
    const row=db.prepare(`SELECT data,source FROM ncert_observations WHERE lesson=? AND revision=? AND edition=? AND rubric=?`).get(lesson.id,lesson.revision,curriculum.version,lessonRubricVersion);
    return row?{data:json<unknown>(row.data),source:String(row.source)}:undefined;
  }
  function transcriptReview(lesson:Lesson,ready=recording(lesson.id)) {
    if(!ready||ready.synthetic)return "not applicable";
    return lesson.audioTranscriptReview?.version===ready.version?lesson.audioTranscriptReview.status:"pending";
  }
  const languageBasis=(lesson:Lesson)=>digest([transcriptLanguageVersion,lesson.transcript]);
  type WordLabels=NonNullable<Parameters<typeof estimateTranscriptLanguage>[1]>;
  function languageLabels(lesson:Lesson) {
    const row=db.prepare("SELECT labels FROM ncert_transcript_language WHERE lesson=? AND basis=?").get(lesson.id,languageBasis(lesson));
    return row?json<WordLabels>(row.labels):undefined;
  }
  function audioLanguage(ready:Recording|undefined,languagePolicy:{enabled:boolean;target:number}) {
    return evaluateLanguage(ready?.duration!=null?{...ready,duration:ready.duration}:undefined,languagePolicy);
  }
  function detail(lesson:Lesson) {
    const config=policy(lesson.school);
    const languagePolicy=schoolPolicy(lesson.school);
    const ready=recording(lesson.id);
    const audioTranscriptStatus=transcriptReview(lesson,ready);
    const saved=audioTranscriptStatus==="pending"||audioTranscriptStatus==="uncertain"?undefined:observations(lesson);
    const language=audioLanguage(ready,languagePolicy);
    const estimatedLanguage=lesson.transcript&&audioTranscriptStatus!=="pending"&&audioTranscriptStatus!=="uncertain"&&language.score===null
      ? estimateTranscriptLanguage(lesson.transcript,languageLabels(lesson),languagePolicy,!!language.exception) : undefined;
    const refs=objectivesFor(lesson.chapter,lesson.objectives);
    const basis=digest([lesson.revision,curriculum.version,lessonRubricVersion,lessonValidationVersion,config,languagePolicy,ready?.basis]);
    const cached=saved?db.prepare("SELECT data FROM ncert_calculations WHERE lesson=? AND basis=?").get(lesson.id,basis):undefined;
    type Calculation={review:ReturnType<typeof validateLessonObservations>;rating:ReturnType<typeof calculateLesson>};
    let calculation=cached?json<Calculation>(cached.data):undefined;
    if(saved&&!calculation) {
      const review=validateLessonObservations(saved.data,lesson.transcript,refs,lesson.excerpt);
      calculation={review,rating:calculateLesson(review,config.weights,language)};
      db.prepare("INSERT OR IGNORE INTO ncert_calculations VALUES (?,?,?)").run(lesson.id,basis,JSON.stringify(calculation));
    }
    const transcription=ready?db.prepare(`SELECT language,transcript,words FROM ncert_asr WHERE lesson=? AND version=? ORDER BY at DESC LIMIT 1`)
      .get(lesson.id,ready.version):undefined;
    const estimatedOverall=estimatedLanguage?.score!=null&&calculation?.rating.overall===null
      ? calculateLesson(calculation.review,config.weights,estimatedLanguage).overall : null;
    return {...lesson,basis,languagePolicy,recording:ready,language,estimatedLanguage,estimatedOverall,
      script:scriptEstimate(lesson.transcript),reviewed:lesson.reviewBasis===basis,audioTranscriptStatus,
      transcription:transcription?{language:String(transcription.language),draft:String(transcription.transcript),words:json<unknown[]>(transcription.words)}:undefined,
      source:saved?.source,review:calculation?.review,rating:calculation?.rating,refs,earlier:earlier(lesson),future:future(lesson),
      edition:curriculum.version,rubric:lessonRubricVersion};
  }
  function future(lesson:Lesson) {
    const rows=db.prepare(`${select} AND l.teacher=? AND l.chapter=? AND l.lesson_date>? ORDER BY l.lesson_date LIMIT 100`)
      .all(lesson.school,lesson.teacher,lesson.chapter,lesson.date);
    const dates=new Map<string,string>();
    for(const row of rows) {
      const planned=decode(row);
      for(const id of planned.objectives) if(!dates.has(id)&&!lesson.objectives.includes(id)) dates.set(id,planned.date);
    }
    return objectivesFor(lesson.chapter,[...dates.keys()]).map(item=>({concept:item.concept,date:dates.get(item.id)}));
  }
  function earlier(lesson:Lesson) {
    const rows=db.prepare(`${select} AND l.teacher=? AND l.chapter=? AND l.lesson_date<? ORDER BY l.lesson_date DESC LIMIT 100`)
      .all(lesson.school,lesson.teacher,lesson.chapter,lesson.date);
    const evidenced=new Map<string,string>();
    for (const row of rows) {
      const prior=decode(row), saved=observations(prior);
      const status=transcriptReview(prior);
      if (!saved||status==="pending"||status==="uncertain") continue;
      for (const item of validateLessonObservations(saved.data,prior.transcript,objectivesFor(prior.chapter,prior.objectives),prior.excerpt).coverage) {
        if (item.status==="Fully evidenced"&&!evidenced.has(item.id)) evidenced.set(item.id,prior.date);
      }
    }
    return Object.fromEntries(evidenced);
  }
  function rules(report:ReturnType<typeof detail>,config:NcertPolicy,prior:ReturnType<typeof detail>[]) {
    const rating=report.rating;
    if(report.audioTranscriptStatus==="uncertain")return [{rule:"Transcript review required",threshold:"Material transcription uncertainty",
      reason:"The teacher flagged the accuracy of the audio transcript. Scores are withheld.",action:"Listen to the original and verify scientific terminology before the teacher confirms a corrected transcript."}];
    if (!rating) return [];
    const alerts:{rule:string;threshold:string;reason:string;action:string}[]=[];
    const add=(rule:string,threshold:string,reason:string,action:string)=>alerts.push({rule,threshold,reason,action});
    const academic=rating.academic,overall=rating.overall;
    if (academic===null) add("Insufficient evidence","Required evidence unavailable","The academic rating was withheld.","Request a complete, reviewed transcript and exact evidence.");
    if (academic!==null&&academic<config.academic) {
      const priority=academic<config.priority;
      add(priority?"Priority human review":"Academic review",priority?`Below ${config.priority}/10`:`Below ${config.academic}/10`,
        `Academic quality ${academic}/10${overall===null?"":` · combined rating ${overall}/10`}.`,"Inspect lesson context and decide whether supportive coaching is appropriate.");
    }
    if (report.language.status==="Below target") add("Language policy review",`${report.languagePolicy.target}% English`,"Reviewed intervals are below the proposed school target.","Review the recording context and educational exceptions.");
    if (report.estimatedLanguage?.status==="Estimated below target") add("Language policy verification request",`${report.languagePolicy.target}% English`,
      `The original transcript estimate is ${report.estimatedLanguage.composition.en}% English by word count.`,"Verify against original teacher speech and check educational exceptions before drawing a policy conclusion.");
    if (rating.coverage.sufficient&&rating.coverage.percentage!<config.coverage) add("Curriculum evidence review",`${config.coverage}% scheduled coverage`,
      `${rating.coverage.percentage}% of applicable scheduled coverage points were evidenced.`,"Compare scheduled objectives with the transcript and seek additional evidence.");
    if (report.review?.findings.length) add("Scientific accuracy review","Potential significant inaccuracy","The report cites an asserted statement for review.","Have a science reviewer listen or read the surrounding context and verify the suggested correction.");
    const compatible=prior.filter(item=>item.teacher===report.teacher&&item.chapter===report.chapter&&item.reviewed&&item.rating?.academic!=null&&
      [...item.objectives].sort().join() === [...report.objectives].sort().join()&&item.excerpt===report.excerpt&&item.basis===item.reviewBasis);
    const repeatedLow=compatible.filter(item=>item.rating!.academic!<config.academic);
    const exceptional=compatible.filter(item=>item.rating!.academic!>=config.recognition);
    const latestComparable=(items:typeof compatible)=>items.sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id))[0]?.id===report.id;
    if (repeatedLow.length>=config.repeated&&latestComparable(repeatedLow)) add("Repeated academic support",`${config.repeated} comparable reviewed lessons`,
      `${repeatedLow.length} similar reviewed lessons fall below the academic threshold.`,"Review the series with the teacher and agree on constructive support.");
    if (exceptional.length>=config.repeated&&latestComparable(exceptional)) add("Recognition review",`${config.recognition}/10 across ${config.repeated} comparable reviewed lessons`,
      `${exceptional.length} similar reviewed lessons met the recognition threshold.`,"Verify context and discuss sharing effective practices with consent.");
    return alerts;
  }
  function board(user:User,filters:Record<string,string>={}) {
    const config=policy(user.school);
    const scope=user.role==="teacher"?user.id:null;
    const rows=db.prepare(`${select} AND (? IS NULL OR l.teacher=?) ORDER BY l.lesson_date DESC,l.id LIMIT 201`).all(user.school,scope,user.id);
    const whole=rows.slice(0,200).map(row=>detail(decode(row)));
    const reports=whole.filter(item=>(!filters.teacher||item.teacher===filters.teacher)&&(!filters.chapter||Number(filters.chapter)===item.chapter)&&
      (!filters.topic||item.topic.toLowerCase().includes(filters.topic.toLowerCase()))&&(!filters.from||item.date>=filters.from)&&(!filters.to||item.date<=filters.to)&&
      (!filters.review||filters.review===(item.reviewed?"reviewed":"pending"))&&(!filters.min||item.rating?.overall!=null&&item.rating.overall>=Number(filters.min))&&
      (!filters.max||item.rating?.overall!=null&&item.rating.overall<=Number(filters.max)));
    const alerts=user.role==="officer"?reports.flatMap(report=>rules(report,config,whole).map(alert=>{
      const id=digest([report.id,report.revision,alert.rule]);
      db.prepare(`INSERT INTO ncert_alerts(id,lesson,revision,rule,basis) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
        status=CASE WHEN ncert_alerts.basis=excluded.basis THEN ncert_alerts.status ELSE 'New' END,basis=excluded.basis`).run(id,report.id,report.revision,alert.rule,report.basis);
      const status=String(db.prepare("SELECT status FROM ncert_alerts WHERE id=?").get(id)?.status);
      const evidence=alert.rule==="Scientific accuracy review"?report.review?.findings:report.review?.factors;
      const method=alert.rule==="Language policy verification request"?report.estimatedLanguage?.method:report.language.method;
      return {...alert,id,status,lesson:report.id,teacher:report.name,chapter:report.chapter,topic:report.topic,date:report.date,
        overall:report.rating?.overall,academic:report.rating?.academic,evidence:evidence?.slice(0,3)??[],refs:report.refs,
        limitations:`${method}. Transcript and curriculum findings remain provisional.`,reviewed:report.reviewed};
    })):[];
    const chapterCoverage=curriculum.chapters.map(chapter=>{
      const matches=reports.filter(report=>report.chapter===chapter.number);
      const scheduled=new Set(matches.flatMap(item=>item.objectives));
      const evidenced=new Set(matches.flatMap(item=>item.review?.coverage.filter(row=>row.status==="Fully evidenced").map(row=>row.id)??[]));
      return {chapter:chapter.number,scheduled:scheduled.size,evidenced:evidenced.size,lessons:matches.length};
    });
    return {demo,config,languagePolicy:schoolPolicy(user.school),lessonEvidence,lessonFactors,reports,alerts,chapterCoverage,truncated:rows.length>200,
      teachers:[...new Map(whole.map(item=>[item.teacher,item.name]))].map(([id,name])=>({id,name}))};
  }
  function storeObservations(user:User,lesson:Lesson,value:unknown,source:string) {
    const validated=validateLessonObservations(value,lesson.transcript,objectivesFor(lesson.chapter,lesson.objectives),lesson.excerpt);
    // Keep asserted context for revalidation of the structured provider result.
    const data={...validated,coverage:validated.coverage.map(item=>({...item,context:"asserted"})),findings:validated.findings.map(item=>({...item,context:"asserted"}))};
    db.prepare("INSERT OR IGNORE INTO ncert_observations VALUES (?,?,?,?,?,?)")
      .run(lesson.id,lesson.revision,curriculum.version,lessonRubricVersion,source,JSON.stringify(data));
    event(user,lesson.id,`Evaluation saved (${source})`);
  }
  function save(user:User,input:LessonInput,previous?:Lesson) {
    const id=previous?.id??randomUUID();
    const revision=(previous?.revision??0)+1;
    const data=JSON.stringify(input);
    if(previous&&db.prepare("SELECT details FROM ncert_lessons WHERE id=? AND revision=?").get(id,previous.revision)?.details===data) return previous;
    db.exec("BEGIN IMMEDIATE");
    try {
      const changed=previous?db.prepare(`UPDATE ncert_lessons SET details=?,lesson_date=?,chapter=?,revision=?,review_basis=NULL WHERE id=? AND revision=?`)
        .run(data,input.date,input.chapter,revision,id,previous.revision).changes:
        db.prepare("INSERT INTO ncert_lessons VALUES (?,?,?,?,?,?,1,NULL)").run(id,user.school,user.id,data,input.date,input.chapter).changes;
      if (!changed) { db.exec("ROLLBACK");return undefined; }
      db.prepare("INSERT INTO ncert_revisions VALUES (?,?,?,?)").run(id,revision,data,dateNow());
      event(user,id,previous?"Lesson evidence revised":"Lesson plan created");
      db.exec("COMMIT");
      return get(user,id);
    } catch (error) { db.exec("ROLLBACK");throw error; }
  }
  return {get,save,board,detail,recording,audio,transcriptReview,observations,storeObservations,imported,
    needsLanguageEstimate(lesson:Lesson) {
      return audioLanguage(recording(lesson.id),schoolPolicy(lesson.school)).score===null&&!languageLabels(lesson);
    },
    storeLanguageEstimate(lesson:Lesson,labels:WordLabels) {
      db.prepare("INSERT OR IGNORE INTO ncert_transcript_language VALUES (?,?,?)").run(lesson.id,languageBasis(lesson),JSON.stringify(labels));
    },
    lessonHistory(user:User,id:string) {
      return get(user,id)?db.prepare("SELECT revision,at FROM ncert_revisions WHERE lesson=? ORDER BY revision DESC LIMIT 25").all(id):[];
    },
    saveAudio(user:User,id:string,record:{bytes:Buffer;mime:string;duration:number|null}) {
      const version=createHash("sha256").update(record.bytes).digest("hex");
      db.prepare(`INSERT INTO ncert_audio VALUES (?,?,?,?,?,NULL) ON CONFLICT(lesson) DO UPDATE SET
        bytes=excluded.bytes,mime=excluded.mime,duration=excluded.duration,version=excluded.version,
        review=CASE WHEN ncert_audio.version=excluded.version THEN ncert_audio.review ELSE NULL END`)
        .run(id,record.bytes,record.mime,record.duration,version);
      event(user,id,"Consented original audio saved");
    },
    saveTranscription(user:User,id:string,version:string,language:string,transcript:string,words:unknown[]) {
      if(recording(id)?.version!==version)return false;
      db.prepare(`INSERT INTO ncert_asr VALUES (?,?,?,?,?,?) ON CONFLICT(lesson,version,language) DO UPDATE SET
        transcript=excluded.transcript,words=excluded.words,at=excluded.at`).run(id,version,language,transcript,JSON.stringify(words),dateNow());
      event(user,id,"Original-language provider draft saved");return true;
    },
    reviewAudio(user:User,id:string,version:string,spans:Span[],exception:string,synthetic=false) {
      const changed=db.prepare("UPDATE ncert_audio SET review=? WHERE lesson=? AND version=?").run(JSON.stringify({spans,exception,synthetic}),id,version).changes;
      if (changed) event(user,id,"Officer reviewed the recording intervals");
      return !!changed;
    },
    setPolicy(user:User,config:NcertPolicy) {
      db.prepare("INSERT INTO ncert_policies VALUES (?,?) ON CONFLICT(school) DO UPDATE SET config=excluded.config").run(user.school,JSON.stringify(config));
    },
    review(user:User,lesson:Lesson,basis:string) {
      const result=detail(lesson);
      if (!result.review||result.basis!==basis) return false;
      db.prepare("UPDATE ncert_lessons SET review_basis=? WHERE id=? AND revision=?").run(basis,lesson.id,lesson.revision);
      event(user,lesson.id,"Officer inspected current evidence");return true;
    },
    status(user:User,id:string,status:string) {
      const row=db.prepare("SELECT lesson FROM ncert_alerts WHERE id=?").get(id);
      const lesson=row?get(user,String(row.lesson)):undefined;
      if (!lesson) return false;
      const changed=db.prepare("UPDATE ncert_alerts SET status=? WHERE id=? AND revision=?").run(status,id,lesson.revision).changes;
      if(changed) event(user,lesson.id,`Review notification marked ${status}`);
      return !!changed;
    },
  };
}
