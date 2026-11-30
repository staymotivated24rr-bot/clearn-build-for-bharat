import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { User } from "./access.ts";
import type { Lesson } from "./db.ts";
import { checks, defaultWeights, factors, languageSummary, round, rubricVersion, validateMarks, weightedScore, type Factor, type Mark, type Span } from "./teaching-rubric.ts";

export type Scope = { classLevel: string; subject: string; from: string; to: string };
type Policy = { enabled: boolean; target: number; weights: Record<Factor, number> };
export type Plan = { chapter: string; topic: string; concept: string; scheduled: string; terms: string[]; followup: string };
type Recording = { duration: number; spans: Span[]; reviewed: boolean; synthetic: boolean; exception: string; hasAudio: boolean; version: string };
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const now = () => new Date().toISOString();
const json = <T>(text: unknown): T => JSON.parse(String(text));

function containsTerm(text: string, term: string) {
  const tokens = (value: string) => value.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}\p{M}]+/gu)?.join(" ") ?? "";
  return ` ${tokens(text)} `.includes(` ${tokens(term)} `);
}

export function curriculumEvidence(plan: Plan, lessons: {id:string; title:string; transcript:string}[]) {
  const covered = new Set<string>();
  const evidence = lessons.flatMap(lesson=>lesson.transcript.split(/(?<=[.!?।])\s+|\r?\n/).flatMap(part=>{
    const quote=part.trim();
    const matches=plan.terms.filter(term=>containsTerm(quote,term));
    for (const term of matches) covered.add(term);
    return matches.length ? [{id:lesson.id,title:lesson.title,quote,matches}] : [];
  })).sort((a,b)=>b.matches.length-a.matches.length).slice(0,4);
  return {...plan, status: covered.size===plan.terms.length && covered.size ? "Fully evidenced" : covered.size ? "Partially evidenced" : "No evidence in available transcripts",
    furtherExplanation: !!plan.followup || (covered.size>0 && covered.size<plan.terms.length), evidence };
}

export function teaching(db: DatabaseSync, getLesson: (id:string)=>Lesson|undefined, demo=false) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ti_policies(school TEXT PRIMARY KEY REFERENCES schools(id), config TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS ti_plans(school TEXT NOT NULL REFERENCES schools(id), class TEXT NOT NULL, subject TEXT NOT NULL,
      chapter TEXT NOT NULL, topic TEXT NOT NULL, concept TEXT NOT NULL, scheduled TEXT NOT NULL, terms TEXT NOT NULL, followup TEXT NOT NULL,
      PRIMARY KEY(school,class,subject,chapter,topic,concept)) STRICT;
    CREATE TABLE IF NOT EXISTS ti_audio(lesson TEXT PRIMARY KEY REFERENCES lessons(id), wav BLOB, duration REAL NOT NULL,
      spans TEXT NOT NULL, reviewed INTEGER NOT NULL, synthetic INTEGER NOT NULL, exception TEXT NOT NULL DEFAULT '', version TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS ti_corrections(lesson TEXT PRIMARY KEY REFERENCES lessons(id), transcript TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS ti_marks(lesson TEXT NOT NULL REFERENCES lessons(id), source TEXT NOT NULL, version TEXT NOT NULL,
      marks TEXT NOT NULL, PRIMARY KEY(lesson,source,version)) STRICT;
    CREATE TABLE IF NOT EXISTS ti_audit(id INTEGER PRIMARY KEY, school TEXT NOT NULL, scope TEXT NOT NULL, actor TEXT NOT NULL,
      action TEXT NOT NULL, detail TEXT NOT NULL, at TEXT NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS ti_audit_scope ON ti_audit(school,scope,id);
    CREATE TABLE IF NOT EXISTS ti_notifications(id TEXT PRIMARY KEY, school TEXT NOT NULL, scope TEXT NOT NULL,
      category TEXT NOT NULL, data TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'New') STRICT;
  `);
  function policy(school:string): Policy {
    const row=db.prepare("SELECT config FROM ti_policies WHERE school=?").get(school);
    return row ? json(row.config) : {enabled:true,target:60,weights:{...defaultWeights}};
  }
  function writeAudit(user:User, key:string, action:string, detail:string) {
    db.prepare("INSERT INTO ti_audit(school,scope,actor,action,detail,at) VALUES (?,?,?,?,?,?)").run(user.school,key,user.id,action,detail,now());
  }
  function audit(school:string,key:string) {
    return db.prepare(`SELECT action,detail,at FROM ti_audit WHERE school=? AND scope=? ORDER BY id DESC LIMIT 20`).all(school,key);
  }
  function lessonFor(user:User,id:string, ownerOnly=false) {
    const lesson=getLesson(id);
    if (!lesson?.publishedAt || lesson.sample || lesson.school!==user.school || !user.classes.includes(lesson.classLevel) ||
        (ownerOnly || user.role==="teacher") && lesson.teacherId!==user.id) return undefined;
    return lesson;
  }
  function source(lesson:Lesson) {
    const correction=db.prepare("SELECT transcript FROM ti_corrections WHERE lesson=?").get(lesson.id);
    const transcript=String(correction?.transcript ?? lesson.transcript);
    return {transcript,corrected:!!correction,version:digest([lesson.revision,transcript])};
  }
  function marks(lesson:Lesson) {
    const evidence=source(lesson);
    const row=db.prepare("SELECT marks FROM ti_marks WHERE lesson=? AND source=? AND version=?").get(lesson.id,evidence.version,rubricVersion);
    return row ? validateMarks(json(row.marks),evidence.transcript) : undefined;
  }
  function recording(id:string):Recording|undefined {
    const row=db.prepare("SELECT duration,spans,reviewed,synthetic,exception,version,wav IS NOT NULL AS hasAudio FROM ti_audio WHERE lesson=?").get(id);
    return row ? {duration:Number(row.duration),spans:json(row.spans),reviewed:row.reviewed===1,synthetic:row.synthetic===1,
      exception:String(row.exception),hasAudio:row.hasAudio===1,version:String(row.version)} : undefined;
  }
  function attempts(lessons:Lesson[]) {
    const latest=db.prepare(`SELECT a.student_id,a.question_index,a.result FROM attempt_records a JOIN users u ON u.id=a.student_id
      WHERE a.lesson_id=? AND a.revision=? AND u.school_id=? AND u.role='student' AND EXISTS (SELECT 1 FROM class_memberships m
      WHERE m.user_id=a.student_id AND m.school_id=u.school_id AND m.class_level=?) ORDER BY a.created_at DESC,a.id DESC LIMIT 1000`);
    const learners=new Set<string>();
    let count=0,score=0,lessonCount=0;
    for (const lesson of lessons) {
      const unique=new Set<string>();
      let eligible=0;
      for (const attempt of latest.all(lesson.id,lesson.revision,lesson.school,lesson.classLevel)) {
        const key=`${attempt.student_id}:${attempt.question_index}`;
        if (unique.has(key)) continue;
        unique.add(key);
        const level=json<{level:string}>(attempt.result).level;
        if (!["Demonstrated","Partially demonstrated","Not yet demonstrated"].includes(level)) continue;
        learners.add(String(attempt.student_id));
        eligible++; count++;
        score+=level==="Demonstrated"?1:level==="Partially demonstrated"?0.5:0;
      }
      if (eligible) lessonCount++;
    }
    return { learners:learners.size, count, lessons:lessonCount, rating:learners.size>=5&&lessonCount>=2?round(10*score/count):null };
  }
  const reportKey=(scope:Scope,id:string)=>digest([scope.classLevel,scope.subject,scope.from,scope.to,id]);
  function report(user:User,scope:Scope,teacher:{id:string;name:string},lessons:Lesson[],plans:Plan[]) {
    const detail=lessons.map(lesson=>{
      const original=recording(lesson.id);
      const observations=marks(lesson);
      return {id:lesson.id,title:lesson.title,date:lesson.lessonDate,marked:observations??[],
        audio:original,language:original?languageSummary([original]):null,corrected:source(lesson).corrected};
    });
    const coverage=plans.map(plan=>curriculumEvidence(plan,lessons.map(lesson=>({...lesson,transcript:source(lesson).transcript}))));
    const full=coverage.filter(item=>item.status==="Fully evidenced").length;
    const partial=coverage.filter(item=>item.status==="Partially evidenced").length;
    const spoken=detail.flatMap(item=>item.audio?[item.audio]:[]);
    const language=languageSummary(spoken);
    const applicable=languageSummary(spoken.filter(item=>!item.exception));
    const applicableClips=detail.filter(item=>item.language?.english!=null&&!item.audio?.exception).length;
    const student=attempts(lessons);
    const weights={...policy(user.school).weights};
    const schoolPolicy=policy(user.school);
    if (!schoolPolicy.enabled) {
      const total=100-weights.language;
      for (const factor of Object.keys(weights) as Factor[]) if (factor!=="language") weights[factor]=100*weights[factor]/total;
      weights.language=0;
    }
    const rating=(factor:keyof typeof checks)=>{
      // Rate demonstrated and evidenced concerns. Require half the rubric checks on a lesson.
      const assessed=detail.map(item=>item.marked.filter(mark=>mark.factor===factor)).filter(group=>group.length>=Math.ceil(checks[factor].length/2));
      const valid=assessed.flat();
      return assessed.length>=2 ? round(10*valid.filter(mark=>mark.result==="met").length/valid.length) : null;
    };
    const rated:Record<Factor,number|null>={clarity:rating("clarity"),examples:rating("examples"),structure:rating("structure"),
      coverage:coverage.length&&lessons.length>=2&&full+partial>0?round(10*(full+partial*.5)/coverage.length):null,
      language:schoolPolicy.enabled&&applicable.english!==null&&applicableClips>=2?round(10*Math.min(1,applicable.english/schoolPolicy.target)):null,
      understanding:student.rating};
    const analysed=detail.filter(item=>item.language?.english!=null&&Object.keys(checks).every(factor=>
      item.marked.filter(mark=>mark.factor===factor).length>=Math.ceil(checks[factor as keyof typeof checks].length/2))).length;
    const key=reportKey(scope,teacher.id);
    const basis=digest([rubricVersion,scope,schoolPolicy,lessons.map(lesson=>[lesson.id,source(lesson).version]),detail,coverage,student]);
    const history=audit(user.school,key);
    const reviewed=db.prepare("SELECT detail FROM ti_audit WHERE school=? AND scope=? AND action='Reviewed' ORDER BY id DESC LIMIT 1").get(user.school,key);
    return { ...teacher,key,basis,eligible:lessons.length,analysed,language,applicable,applicableClips,student,rated,weights,
      overall:rated.clarity!==null&&rated.coverage!==null?weightedScore(rated,weights):null,
      coverage,full,partial,history,reviewed:reviewed?.detail===basis,lessons:detail };
  }
  function dashboard(user:User,scope:Scope) {
    const plans=db.prepare(`SELECT chapter,topic,concept,scheduled,terms,followup FROM ti_plans WHERE school=? AND class=? AND subject=?
      AND scheduled BETWEEN ? AND ? ORDER BY scheduled,chapter,topic,concept`).all(user.school,scope.classLevel,scope.subject,scope.from,scope.to)
      .map(row=>({...row,terms:json<string[]>(row.terms)}) as Plan);
    const rows=db.prepare(`SELECT l.id FROM lessons l JOIN users t ON t.id=l.teacher_id AND t.school_id=l.school_id AND t.role='teacher'
      WHERE l.school_id=? AND l.class_level=? AND l.subject=? AND l.lesson_date BETWEEN ? AND ? AND l.sample=0 AND l.published_at IS NOT NULL
      AND EXISTS(SELECT 1 FROM class_memberships m WHERE m.user_id=t.id AND m.school_id=l.school_id AND m.class_level=l.class_level)
      AND (? IS NULL OR t.id=?) ORDER BY l.lesson_date,l.id LIMIT 501`)
      .all(user.school,scope.classLevel,scope.subject,scope.from,scope.to,user.role==="teacher"?user.id:null,user.id);
    const lessons=rows.slice(0,500).flatMap(row=>{const lesson=lessonFor(user,String(row.id));return lesson&&lesson.transcript.trim()?[lesson]:[];});
    const ids=user.role==="teacher"?[user.id]:[...new Set(lessons.map(lesson=>lesson.teacherId))];
    const reports=ids.map(id=>report(user,scope,{id,name:String(db.prepare("SELECT name FROM users WHERE school_id=? AND id=?").get(user.school,id)?.name??"Teacher")},
      lessons.filter(lesson=>lesson.teacherId===id),plans));
    const schoolPolicy=policy(user.school);
    const eligible=reports.filter(item=>item.analysed>=5&&item.overall!==null&&item.language.coverage>=90&&item.analysed===item.eligible);
    const lessonMaximum=Math.max(0,...eligible.map(item=>item.analysed));
    const learnerMaximum=Math.max(0,...eligible.map(item=>item.student.learners));
    const comparable=eligible.filter(item=>item.analysed*2>=lessonMaximum&&(item.weights.understanding===0||item.student.learners*2>=learnerMaximum));
    if (!rows.length || rows.length>500 || comparable.length<2) comparable.length=0;
    const rankings=user.role==="officer"?comparable.sort((a,b)=>b.overall!-a.overall!).map(item=>item.id):[];
    if (rows.length>500) for (const item of reports) item.overall=null;
    const notices=user.role==="officer"&&rows.length<=500?notifications(user,scope,reports,schoolPolicy):[];
    return {scope,demo,policy:schoolPolicy,version:rubricVersion,plans,reports,rankings,notifications:notices,truncated:rows.length>500};
  }
  function notifications(user:User,scope:Scope,reports:ReturnType<typeof report>[],config:Policy) {
    const save=db.prepare(`INSERT INTO ti_notifications(id,school,scope,category,data) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      status=CASE WHEN json_extract(ti_notifications.data,'$.basis')=json_extract(excluded.data,'$.basis') THEN ti_notifications.status ELSE 'New' END,
      data=excluded.data`);
    for (const report of reports) {
      if (report.eligible<2) continue;
      const {lessons}=report;
      function notify(category:string, reason:string, evidence:{title:string;quote:string}[], recommendation:string) {
        const id=digest([report.key,category]);
        save.run(id,user.school,report.key,category,JSON.stringify({teacher:report.name,teacherId:report.id,scope,eligible:report.eligible,reason,evidence,
          confidence:demo?"Fictional evidence":"Provisional, human review required",recommendation,basis:report.basis}));
      }
      const below=lessons.filter(item=>item.language?.english!=null&&!item.audio?.exception&&item.language.english<config.target);
      if (config.enabled&&below.length>=2) notify("Language support",`Reviewed English usage was below the ${config.target}% school target in ${below.length} clips.`,
        below.slice(0,4).map(item=>({title:item.title,quote:`${item.language!.english}% of ${item.language!.teacher}s classified teacher speech${demo?" (synthetic)":""}`})),"Review the recording context and consider educational exceptions or language support.");
      for (const [factor,title] of [["clarity","Explanation"],["examples","Practical examples"]] as const) {
        for (const status of ["met","concern"] as const) {
          const evidence=lessons.flatMap(lesson=>{
            const mark=lesson.marked.find(item=>item.factor===factor&&item.result===status);
            return mark?[{title:lesson.title,quote:mark.quote}]:[];
          });
          if (evidence.length>=2) notify(`${title} ${status==="met"?"recognition":"support"}`,`${evidence.length} lessons have transcript-backed ${title.toLowerCase()} observations.`,
            evidence.slice(0,4),status==="met"?"Review and consider sharing effective practices with consent.":"Review the cited context and discuss coaching or resources.");
        }
      }
      const gaps=report.coverage.filter(item=>item.status!=="Fully evidenced"||item.furtherExplanation);
      if (gaps.length&&lessons.length>=2) notify("Curriculum follow-up",`${gaps.length} scheduled concepts have incomplete evidence or a follow-up note.`,
        gaps.map(item=>({title:item.concept,quote:item.evidence[0]?.quote??`${item.scheduled} · ${item.status}`})).slice(0,4),"Check the plan and full teaching record before deciding whether more explanation is needed.");
      if (report.coverage.length>=2&&report.full===report.coverage.length) notify("Curriculum recognition","All scheduled concepts matched the configured evidence cues.",
        report.coverage.flatMap(item=>item.evidence).slice(0,4),"Confirm context and share effective sequencing if appropriate.");
      if (report.student.rating!==null&&report.student.rating<5) notify("Student support",`${report.student.count} current indicators from ${report.student.learners} learners across ${report.student.lessons} lessons suggest checking understanding.`,
        [{title:"Aggregate assessment evidence",quote:`${report.student.count} latest rated responses across ${report.student.lessons} lessons · ${report.student.rating}/10 rubric indicator`}],
        "Review attendance, prior knowledge, participation and assessment quality before offering support.");
    }
    return reports.flatMap(report=>db.prepare("SELECT id,category,status,data FROM ti_notifications WHERE school=? AND scope=?").all(user.school,report.key)
      .map(row=>({id:String(row.id),category:String(row.category),status:String(row.status),...json<{basis:string; teacher:string; reason:string}>(row.data)}))
      .filter(row=>row.basis===report.basis));
  }
  return { dashboard, policy, lessonFor, source, marks, recording,
    setPolicy(user:User,config:Policy) {
      db.prepare("INSERT INTO ti_policies VALUES (?,?) ON CONFLICT(school) DO UPDATE SET config=excluded.config").run(user.school,JSON.stringify(config));
      writeAudit(user,"policy","Policy updated",JSON.stringify(config));
    },
    savePlan(user:User,scope:Scope,plan:Plan) {
      db.prepare(`INSERT INTO ti_plans VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(school,class,subject,chapter,topic,concept)
        DO UPDATE SET scheduled=excluded.scheduled,terms=excluded.terms,followup=excluded.followup`).run(user.school,scope.classLevel,scope.subject,plan.chapter,plan.topic,
          plan.concept,plan.scheduled,JSON.stringify(plan.terms),plan.followup);
      writeAudit(user,"plan","Curriculum concept saved",`${scope.classLevel} · ${scope.subject} · ${plan.concept} · ${plan.scheduled}`);
    },
    saveMarks(user:User,lesson:Lesson,version:string,observations:Mark[]) {
      db.prepare("INSERT OR IGNORE INTO ti_marks VALUES (?,?,?,?)").run(lesson.id,version,rubricVersion,JSON.stringify(observations));
      writeAudit(user,lesson.id,"Rubric observations generated",`${observations.length} validated excerpts · ${rubricVersion}`);
    },
    correct(user:User,lesson:Lesson,transcript:string) {
      db.prepare("INSERT INTO ti_corrections VALUES (?,?) ON CONFLICT(lesson) DO UPDATE SET transcript=excluded.transcript").run(lesson.id,transcript);
      writeAudit(user,lesson.id,"Report transcript corrected","Earlier evidence cache no longer applies; published student transcript retained.");
    },
    audio(id:string) { return db.prepare("SELECT wav FROM ti_audio WHERE lesson=?").get(id)?.wav as Uint8Array|undefined; },
    saveAudio(user:User,id:string,wav:Uint8Array,duration:number,spans:Span[]) {
      const version=createHash("sha256").update(wav).update(JSON.stringify(spans)).digest("hex");
      db.prepare(`INSERT INTO ti_audio VALUES (?,?,?,?,0,0,'',?) ON CONFLICT(lesson) DO UPDATE SET wav=excluded.wav,
        duration=excluded.duration,spans=excluded.spans,reviewed=0,exception='',version=excluded.version`).run(id,wav,duration,JSON.stringify(spans),version);
      writeAudit(user,id,"Consent recording saved","Annotated intervals await independent review.");
    },
    confirmAudio(user:User,id:string,version:string,exception:string) {
      const changed=db.prepare("UPDATE ti_audio SET reviewed=1,exception=? WHERE lesson=? AND version=? AND wav IS NOT NULL").run(exception,id,version).changes;
      if (changed) writeAudit(user,id,"Recording reviewed",exception||"Language labels checked against the original audio.");
      return !!changed;
    },
    lessonAudit: (user:User,id:string)=>audit(user.school,id),
    reportAction: writeAudit,
    notificationAction(user:User,id:string,status:string) {
      if (!db.prepare("UPDATE ti_notifications SET status=? WHERE school=? AND id=?").run(status,user.school,id).changes) return false;
      writeAudit(user,id,"Notification updated",status);return true;
    },
  };
}
