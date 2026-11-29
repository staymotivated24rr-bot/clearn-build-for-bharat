import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { User } from "./access.ts";
import { levels, type Item, type Result } from "./assessment.ts";
import type { Lesson } from "./db.ts";

const curriculumSeed = [
  ["Class 6","Mathematics","Equivalent fractions","equivalent fractions, same area, two fourths"],
  ["Class 6","Mathematics","Numerator and denominator","numerator, denominator"],
  ["Class 6","Mathematics","Adding unlike fractions","common denominator, adding fractions"],
  ["Class 5","Science","Evaporation","evaporation, vapour rises"],
  ["Class 5","Science","Condensation","condensation, condenses, droplets"],
  ["Class 5","Science","Groundwater recharge","groundwater, recharge"],
] as const;

export function feedbackTheme(text: string): string {
  if (/\b(missed|absent|catch up)\b/i.test(text)) return "Missed explanation";
  if (/\b(difficult|confus\w*|struggl\w*|did not|didn.t|don.t|not understand|unclear)\b/i.test(text)) return "Needs clarification";
  if (/\b(understood|clear|helpful|helped)\b/i.test(text)) return "Helpful explanation";
  return "General classroom feedback";
}

function weekStart() {
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kolkata"}).format(new Date());
  const date = new Date(today);
  date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));
  return date.toISOString().slice(0,10);
}

export function insights(db:DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS curriculum (
      school_id TEXT NOT NULL REFERENCES schools(id), class_level TEXT NOT NULL, subject TEXT NOT NULL,
      concept TEXT NOT NULL, keywords TEXT NOT NULL, sample INTEGER NOT NULL, PRIMARY KEY(school_id,class_level,subject,concept)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS student_feedback (
      id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL REFERENCES lessons(id),
      student_id TEXT NOT NULL REFERENCES users(id), theme TEXT NOT NULL, text TEXT NOT NULL, at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS feedback_by_lesson ON student_feedback(lesson_id);
  `);
  const seed=db.prepare("INSERT OR IGNORE INTO curriculum VALUES ('clearn-demo',?,?,?,?,1)");
  for (const item of curriculumSeed) seed.run(...item);
  function addFeedback(lesson:string,student:string,text:string) {
    const theme=feedbackTheme(text);
    db.prepare("INSERT INTO student_feedback VALUES (?,?,?,?,?,?)").run(randomUUID(),lesson,student,theme,text,new Date().toISOString());
    return theme;
  }
  function plan(user:User,classLevel:string,subject:string,concept:string,keywords:string) {
    db.prepare(`INSERT INTO curriculum VALUES (?,?,?,?,?,0) ON CONFLICT(school_id,class_level,subject,concept)
      DO UPDATE SET keywords=excluded.keywords,sample=0`).run(user.school,classLevel,subject,concept,keywords);
  }
  function dashboard(user:User,lessons:Lesson[], query="") {
    const selected = /\bthis week\b/i.test(query) ? lessons.filter(l=>l.lessonDate>=weekStart()) : lessons;
    const match = /\b(mathematics|math|science|english|hindi|social science)\b/i.exec(query)?.[0].toLowerCase();
    const chosen = match ? selected.filter(l=>l.subject.toLowerCase()=== (match==="math"?"mathematics":match)) : selected;
    const school = db.prepare("SELECT name FROM schools WHERE id=?").get(user.school)?.name;
    const specs=db.prepare("SELECT * FROM curriculum WHERE school_id=? ORDER BY class_level,subject,concept")
      .all(user.school).filter(row=>user.classes.includes(String(row.class_level))&&(!match||String(row.subject).toLowerCase()===(match==="math"?"mathematics":match)));
    const coverage=specs.map(spec=>{
      const terms=String(spec.keywords).split(",").map(w=>w.trim().toLowerCase()).filter(Boolean);
      const candidates=chosen.filter(l=>l.classLevel===spec.class_level&&l.subject===spec.subject);
      const found=candidates.flatMap(l=>l.segments.flatMap(s=>{
        const hits=terms.filter(w=>s.text.toLowerCase().includes(w)).length;
        return hits?[{ lessonId:l.id, title:l.title,id:s.id,text:s.text,hits }]:[];
      })).sort((a,b)=>b.hits-a.hits);
      const combined=new Set(found.flatMap(s=>terms.filter(w=>s.text.toLowerCase().includes(w))));
      return { classLevel:spec.class_level,subject:spec.subject,concept:spec.concept,sample:!!spec.sample,
        status:combined.size>=Math.min(2,terms.length)&&combined.size?"Evidenced":combined.size?"Partially evidenced":"No evidence in available transcripts",
        evidence:found.slice(0,3) };
    });
    const ids=chosen.map(l=>l.id);
    const filter=ids.map(()=>"?").join(",");
    const scope=`l.id IN (${filter}) AND EXISTS(SELECT 1 FROM class_memberships m
      WHERE m.user_id=u.id AND m.school_id=l.school_id AND m.class_level=l.class_level)`;
    const attempts=ids.length?db.prepare(`SELECT a.result,a.student_id,a.question_index,a.created_at,s.items,l.id AS lessonId,l.title,u.name
      FROM attempt_records a JOIN users u ON u.id=a.student_id JOIN lessons l ON l.id=a.lesson_id
      JOIN assessment_sets s ON s.lesson_id=a.lesson_id AND s.revision=a.revision
      WHERE ${scope} AND u.school_id=l.school_id ORDER BY a.created_at DESC LIMIT 1000`).all(...ids):[];
    const outcomes=Object.fromEntries(levels.map(level=>[level,0]));
    const gaps=new Map<string,{attempts:number; students:Set<string>}>();
    const learnerGaps=[];
    const seen=new Set<string>();
    for(const row of attempts) {
      // The latest attempt per student, lesson and prompt is the current indicator.
      const key=`${row.student_id}:${row.lessonId}:${row.question_index}`;
      if(seen.has(key)) continue;
      seen.add(key);
      const result=JSON.parse(String(row.result)) as Result;
      const item=(JSON.parse(String(row.items)) as Item[])[Number(row.question_index)];
      outcomes[result.level]++;
      if(result.level==="Demonstrated"||result.level==="Insufficient evidence")continue;
      const gap=gaps.get(item.concept)??{attempts:0,students:new Set<string>()};
      gap.attempts++;gap.students.add(String(row.student_id));gaps.set(item.concept,gap);
      if(user.role==="teacher")learnerGaps.push({name:row.name,title:row.title,concept:item.concept,level:result.level,evidence:item.evidence,lessonId:row.lessonId});
    }
    const absences=ids.length?db.prepare(`SELECT l.lesson_date AS date,l.id AS lessonId,l.title,a.sample,u.id AS student,u.name,
      EXISTS(SELECT 1 FROM learning_actions x WHERE x.lesson_id=l.id AND x.student_id=u.id) OR
      EXISTS(SELECT 1 FROM attempt_records x WHERE x.lesson_id=l.id AND x.student_id=u.id) AS activity
      FROM attendance a JOIN users u ON u.id=a.student_id JOIN lessons l ON l.id=a.lesson_id
      WHERE ${scope} AND u.school_id=l.school_id AND a.status='absent' ORDER BY date DESC LIMIT 1000`).all(...ids):[];
    const byDate=new Map<string,number>();
    for(const row of absences)byDate.set(String(row.date),(byDate.get(String(row.date))??0)+1);
    const themes=ids.length?db.prepare(`SELECT f.theme,count(*) AS count FROM student_feedback f
      JOIN lessons l ON l.id=f.lesson_id JOIN users u ON u.id=f.student_id
      WHERE ${scope} AND u.school_id=l.school_id GROUP BY f.theme ORDER BY count DESC`).all(...ids):[];
    return { school, classes:user.classes, lessons:chosen.map(({id,title,subject,classLevel,lessonDate,sample})=>({id,title,subject,classLevel,lessonDate,sample})),
      coverage, outcomes, learners:new Set(attempts.map(a=>a.student_id)).size, indicatorCount:seen.size,
      gaps:[...gaps].map(([concept,gap])=>({concept,count:gap.attempts,learners:gap.students.size})).sort((a,b)=>b.count-a.count),
      absences:absences.length, needCatchup:new Set(absences.filter(a=>!a.activity).map(a=>a.student)).size,
      sampleAbsences:absences.filter(a=>a.sample).length,
      byDate:[...byDate].map(([date,count])=>({date,count})), themes,
      learnerGaps, missedLearners:user.role==="teacher"?absences.map(({name,title,activity,sample})=>({name,title,activity,sample})):[] };
  }
  return {addFeedback,plan,dashboard};
}
