import type { User } from "./access.ts";
import type { ncertStore } from "./ncert.ts";
import type { Span } from "./teaching-rubric.ts";

export const circuitObjectives=["3.2.1","3.2.5","3.2.6","3.2.4"];
const equivalent={
  en:["Today we will explain why a torch works, then check the explanation with a cell and a matching lamp.",
    "The electric cell supplies energy through a positive terminal and a negative terminal.",
    "A complete circuit makes a continuous conducting loop between the two terminals; a gap stops current.",
    "The switch closes the conducting loop when it is on and opens it when it is off.",
    "Current in the completed loop passes through the lamp filament, heating it until it glows.",
    "In a torch the switch controls the path from the cells through the lamp. Demonstrate it with a dry cell under supervision and never connect it to mains electricity.",
    "Predict what changes if we lift one wire, then trace the full path again and explain why the lamp is dark."],
  te:["ఈ రోజు టార్చ్ ఎలా పనిచేస్తుందో వివరిద్దాం. తరువాత సెల్, దానికి సరిపోయే బల్బుతో దాన్ని పరీక్షిద్దాం.",
    "విద్యుత్ సెల్ ధన, ఋణ అనే రెండు టెర్మినళ్ల ద్వారా విద్యుత్ శక్తిని అందిస్తుంది.",
    "పూర్తి వలయం రెండు టెర్మినళ్ల మధ్య నిరంతర వాహక మార్గాన్ని ఏర్పరుస్తుంది. మధ్యలో ఖాళీ ఉంటే విద్యుత్ ప్రవాహం ఆగుతుంది.",
    "స్విచ్ ఆన్ చేస్తే వాహక మార్గం పూర్తవుతుంది. స్విచ్ ఆఫ్ చేస్తే ఆ మార్గం తెరుచుకుంటుంది.",
    "పూర్తి వలయంలో విద్యుత్ ప్రవాహం బల్బు ఫిలమెంట్ గుండా వెళ్తుంది. ఫిలమెంట్ వేడెక్కి వెలుగుతుంది.",
    "టార్చ్‌లో స్విచ్ సెల్ నుంచి బల్బు వరకు ఉన్న మార్గాన్ని నియంత్రిస్తుంది. ఉపాధ్యాయుడి పర్యవేక్షణలో డ్రై సెల్‌తో చూపండి. ఇంటి విద్యుత్ సాకెట్‌ను ఎప్పుడూ వాడకండి.",
    "ఒక తీగను తీసేస్తే ఏమవుతుందో ఊహించండి. తరువాత పూర్తి మార్గాన్ని చూపించి బల్బు ఎందుకు వెలగదో వివరించండి."],
  hi:["आज समझेंगे कि टॉर्च कैसे काम करती है। फिर एक सेल और उसके अनुकूल बल्ब से जाँच करेंगे।",
    "विद्युत सेल धन और ऋण नामक दो टर्मिनलों के माध्यम से विद्युत ऊर्जा देता है।",
    "पूरा परिपथ दोनों टर्मिनलों के बीच लगातार चालक मार्ग बनाता है। बीच में अंतर होने से धारा रुकती है।",
    "स्विच चालू होने पर चालक मार्ग पूरा करता है और बंद होने पर उसे खोल देता है।",
    "पूरे परिपथ की धारा बल्ब के फिलामेंट से गुजरती है। फिलामेंट गर्म होकर चमकता है।",
    "टॉर्च का स्विच सेल से बल्ब तक का मार्ग नियंत्रित करता है। शिक्षक की देखरेख में सूखे सेल से दिखाएँ और घरेलू बिजली के सॉकेट का कभी उपयोग न करें।",
    "पहले अनुमान लगाएँ कि एक तार हटाने पर क्या होगा। फिर पूरा मार्ग दिखाएँ और समझाएँ कि बल्ब क्यों नहीं जलता।"],
} as const;

const enPoor=["Write down that a lamp glows with the switch open because electric current jumps the gap.",
  "Connect either wire to one point and copy that as the whole explanation. We will skip tracing how the wires return to the cell.",
  "There is no demonstration today; copy the first line and finish."];
const mediocre=["We are drawing a torch circuit. A cell has positive and negative terminals.",
  "Electric current needs a complete loop between the terminals, and stopping the loop makes the lamp go out.",
  "The switch opens or closes the circuit. We will copy this drawing from the board, but we are ending before a worked demonstration or recap."];
const pattern=["en","te","hi","en","te","hi","en"] as const;
type Code="en"|"te"|"hi";
export const fairnessVersions={A:["en"],B:["te"],C:["hi"],D:["en","te","en","te","en","en","te"],
  E:["en","hi","en","hi","en","en","hi"],F:["en","te","hi","en","te","en","en"],G:[...pattern],I:["te"]} satisfies Record<string,Code[]>;

export function equivalentLesson(sequence:readonly Code[]) {
  return equivalent.en.map((_,index)=>equivalent[sequence[index%sequence.length]][index]);
}

export function controlledObservations(sentences:readonly string[],quality:"strong"|"average"|"poor"|"short",selected=circuitObjectives) {
  const position:Record<string,number>={"3.2.1":1,"3.2.5":2,"3.2.6":3,"3.2.4":4};
  if(quality==="short")return {};
  const proof=(index:number)=>({quote:sentences[index],english:quality==="strong"?equivalent.en[index]:sentences[index],reason:"Controlled evaluator observation for fictional verification."});
  const coverage=selected.map(id=>{
    if(quality==="strong") return {id,status:"Fully evidenced",...proof(position[id])};
    if(quality==="average")return id==="3.2.4"?{id,status:"Partially evidenced",...proof(1)}:
      {id,status:"Fully evidenced",...proof(id==="3.2.1"?0:id==="3.2.5"?1:2)};
    return id==="3.2.5"||id==="3.2.4"?{id,status:"Contradicted",context:"asserted",...proof(0)}:{id,status:"Not evidenced"};
  });
  const factorProof=quality==="strong"?[4,5,6]:quality==="average"?[1,2,0]:[0,2,1];
  const chosen=quality==="strong"?["excellent","excellent","strong"]:quality==="average"?["adequate","limited","limited"]:["weak","unsupported","weak"];
  return {coverage,factors:["clarity","examples","structure"].map((factor,i)=>({factor,anchor:chosen[i],...proof(factorProof[i])})),
    findings:quality==="poor"?[{objective:"3.2.5",context:"asserted",...proof(0),correction:"An open circuit interrupts ordinary lamp current. A working lamp needs a closed path through both cell terminals."}]:[]};
}

export const lessonCases=[
  {key:"A",title:"Excellent English circuit lesson",sentences:equivalentLesson(["en"]),quality:"strong",en:100,te:0,hi:0,objectives:circuitObjectives},
  {key:"B",title:"Average circuit explanation",sentences:mediocre,quality:"average",en:100,te:0,hi:0,objectives:circuitObjectives},
  {key:"C",title:"Incorrect circuit explanation",sentences:[enPoor[0],"एक तार को किसी एक बिंदु से जोड़ दें। आज हम वापस सेल तक जाने वाले रास्ते को नहीं देखेंगे।",enPoor[2]],quality:"poor",en:72,te:0,hi:28,objectives:circuitObjectives},
  {key:"D",title:"Strong bilingual circuit lesson",sentences:equivalentLesson(["en","te","te"]),quality:"strong",en:30,te:70,hi:0,objectives:circuitObjectives},
  {key:"E",title:"Poor English-only circuit lesson",sentences:enPoor,quality:"poor",en:100,te:0,hi:0,objectives:circuitObjectives},
  {key:"F",title:"Incomplete circuit evidence",sentences:["Here is the switch."],quality:"short",en:0,te:0,hi:0,objectives:circuitObjectives},
  {key:"G",title:"Today's switch objective",sentences:equivalentLesson(["en"]),quality:"strong",en:100,te:0,hi:0,objectives:["3.2.6"]},
] as const;

export function demoSpans(en:number,te:number,hi:number):Span[] {
  let start=0;
  return ([["en",en],["te",te],["hi",hi],["uncertain",100-en-te-hi]] as const).flatMap(([kind,seconds])=>{
    const end=start+seconds;
    const span={start,end,kind};start=end;return seconds?[span]:[];
  });
}

export function seedNcertDemo(store:ReturnType<typeof ncertStore>) {
  const teacher:User={id:"TCH1001",name:"Meera",school:"clearn-demo",role:"teacher",classes:["Class 7"]};
  const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kolkata"});
  for (const [index,fixture] of lessonCases.entries()) {
    const date=day.format(new Date(Date.now()-86_400_000*index));
    const lesson=store.save(teacher,{chapter:3,topic:fixture.key==="G"?"Opening and closing with a switch":"Multiple sections",
      date,title:`${fixture.key} · ${fixture.title}`,objectives:[...fixture.objectives],minutes:30,excerpt:fixture.key==="F",transcript:fixture.sentences.join(" ")})!;
    store.storeObservations(teacher,lesson,controlledObservations(fixture.sentences,fixture.quality,[...fixture.objectives]),"Controlled fictional observations");
    if(fixture.quality!=="short") {
      store.saveAudio(teacher,lesson.id,{bytes:Buffer.alloc(0),mime:"synthetic",duration:100});
      store.reviewAudio(teacher,lesson.id,store.recording(lesson.id)!.version,demoSpans(fixture.en,fixture.te,fixture.hi),"",true);
    }
  }
}
