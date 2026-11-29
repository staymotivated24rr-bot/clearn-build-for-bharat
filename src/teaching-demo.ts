import type { User } from "./access.ts";
import { assessments, type Item } from "./assessment.ts";
import { openStore } from "./db.ts";
import { teaching } from "./teaching.ts";
import { checks, type Mark, type Span } from "./teaching-rubric.ts";

export function teachingDemo() {
  const store=openStore(":memory:");
  const engine=teaching(store.db,store.get,true);
  const practice=assessments(store.db);
  const school="clearn-demo", classLevel="Class 6", subject="Mathematics";
  const calendar=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kolkata"});
  const day=(days:number)=>calendar.format(new Date(Date.now()-86_400_000*days));
  const officer:User={id:"EDO1001",name:"Fictional reviewer",school,role:"officer",classes:[classLevel]};
  const scope={classLevel,subject,from:day(30),to:day(0)};
  for (const [concept,terms] of [["Equivalent fractions",["equivalent fractions","same amount"]],
    ["Numerator and denominator",["numerator","denominator"]], ["Add unlike denominators",["common denominator","combine the numerators"]]] as const) {
    engine.savePlan(officer,scope,{chapter:"Illustrative fractions unit",topic:"Number sense",concept,terms:[...terms],scheduled:day(10),followup:""});
  }
  const insertUser=store.db.prepare("INSERT INTO users VALUES (?,?,?,'clearn-demo','','')");
  const enrol=store.db.prepare("INSERT INTO class_memberships VALUES (?,'clearn-demo','Class 6')");
  const learners=Array.from({length:5},(_,n)=>`ti-learner-${n}`);
  for (const id of learners) { insertUser.run(id,`Fictional learner ${id.at(-1)}`,"student");enrol.run(id); }
  const createAudio=store.db.prepare("INSERT INTO ti_audio VALUES (?,NULL,90,?,1,1,'','synthetic')");
  for (const [id,name,count,english] of [["TCH1001","Meera (fictional)",6,68],["ti-faruq","Faruq (fictional)",6,34],["ti-leela","Leela (fictional)",2,54]] as const) {
    if (id!=="TCH1001") { insertUser.run(id,name,"teacher");enrol.run(id); }
    else store.db.prepare("UPDATE users SET name=? WHERE id=?").run(name,id);
    const teacher:User={id,name,school,role:"teacher",classes:[classLevel]};
    for (let i=0;i<count;i++) {
      const intro="Today we will use equal parts to explain our fractions unit.";
      const concept="Equivalent fractions represent the same amount. The numerator counts the pieces chosen and the denominator counts the equal pieces in the whole.";
      const example=id==="ti-faruq"?"Draw a shop receipt with four items and label two of the lines as one half. The items may have different prices.":
        "Fold a sheet of paper into four equal parts and shade two. Compare it with half of the same sized sheet to see each shaded amount is equal.";
      const recap=id==="ti-faruq"?"Combine the numerators in this practice question; we will explain when that works in the next lesson.":
        "When adding unlike fractions use a common denominator, then combine the numerators. Recap by explaining why the parts must be equal.";
      const transcript=[intro,concept,example,recap].join(" ");
      const draft=store.create({title:`Fictional fractions lesson ${i+1} · ${name}`,classLevel,subject,topic:"Fractions",lessonDate:day(count-i),transcript},teacher)!;
      const lesson=store.publish(draft.id,draft.revision)!;
      if (id==="ti-leela") continue;
      const marks:Mark[]=Object.entries(checks).flatMap(([factor,names])=>names.map((check,index)=>({factor:factor as Mark["factor"],check,
        result:id==="ti-faruq"&&index%2===1?"concern" as const:"met" as const,
        quote:factor==="examples"?example:factor==="structure"?(index===0?intro:recap):concept,
        reason:"Fictional reviewer observation for exercising the rubric."})));
      engine.saveMarks(teacher,lesson,engine.source(lesson).version,marks);
      const spans:Span[]=[{start:0,end:english,kind:"en"},{start:english,end:70,kind:"te"},{start:70,end:78,kind:"hi"},
        {start:78,end:82,kind:"uncertain"},{start:82,end:86,kind:"student"},{start:86,end:90,kind:"noise"}];
      createAudio.run(lesson.id,JSON.stringify(spans));
      if (i<3) {
        const item:Item={kind:"Conceptual reasoning",prompt:"Why must the parts be equal?",rubric:"Use equal parts of the same whole",concept:"Equivalent fractions",evidence:lesson.segments.slice(0,1)};
        practice.save(lesson.id,lesson.revision,[item]);
        for (const [index,student] of learners.entries()) {
          const level=id!=="ti-faruq"||index===0?"Demonstrated":"Not yet demonstrated";
          practice.attempt(lesson.id,lesson.revision,0,student,"Fictional response",{level,explanation:"Synthetic result",feedback:"Compare equal parts.",revision:"Equivalent fractions"},item);
        }
      }
    }
  }
  return {...engine,close:store.close};
}
