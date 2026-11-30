import type { DatabaseSync } from "node:sqlite";
import type { Objective } from "./ncert-rubric.ts";

const chapters = [
  ["The Ever-Evolving World of Science",1,6],
  ["Exploring Substances: Acidic, Basic, and Neutral",7,22],
  ["Electricity: Circuits and their Components",23,40],
  ["The World of Metals and Non-metals",41,56],
  ["Changes Around Us: Physical and Chemical",57,72],
  ["Adolescence: A Stage of Growth and Change",73,88],
  ["Heat Transfer in Nature",89,104],
  ["Measurement of Time and Motion",105,120],
  ["Life Processes in Animals",121,136],
  ["Life Processes in Plants",137,152],
  ["Light: Shadows and Reflections",153,168],
  ["Earth, Moon, and the Sun",169,186],
] as const;

// Section names summarise the source headings. Objectives use independent wording and teaching suggestions.
const row=(id:string,section:string,first:number,last:number,concept:string,description:string,goal:string,
  activity?:string,safety?:string,misconception?:string):Objective=>({id,chapter:Number(id.split(".")[0]),section,concept,description,goal,
    pages:[first,last],activity,safety,misconception});

const objectives:Objective[]=[
  row("1.0","Scientific inquiry",1,5,"Evidence and deeper questions","Science is a process of asking questions, testing ideas and revising explanations using observations.",
    "Distinguish an observation, a possible explanation and a question that can be investigated."),
  row("1.1","Exploring beyond the book",5,6,"Learning by investigating","Exploration links everyday observations with questions, predictions, experiments and further inquiry.",
    "Plan a simple investigation based on an everyday observation and say what evidence would help.","Keep an observation and question log."),
  row("2.1","Indicators in nature",8,11,"Indicators and classification","An indicator's colour response provides evidence for classifying a substance as acidic, basic or neutral.",
    "Use colour observations to sort safe samples.",undefined,"Avoid tasting unknown substances. Use teacher-approved materials."),
  row("2.1.1","Litmus",8,11,"Litmus response","Acid turns blue litmus red. A base turns red litmus blue. A neutral sample changes neither.",
    "Interpret trials using both red and blue litmus."),
  row("2.1.2","Red rose indicator",12,14,"Plant extract as indicator","Red rose extract changes colour differently with acidic and basic samples.",
    "Compare an extract's response against known samples.","Create a results chart using approved household liquids."),
  row("2.1.3","Turmeric indicator",14,17,"Turmeric as a base detector","Turmeric develops a reddish-brown colour in a basic medium and stays yellow with acidic or neutral samples.",
    "Explain why unchanged turmeric alone cannot distinguish acid from neutral.",undefined,undefined,"Yellow turmeric alone does not establish that a sample is acidic."),
  row("2.2","Mixing acidic and basic substances",17,18,"Neutralisation","An acid and a base can react to form salt and water. A mixture can retain acidity or basicity when they are not balanced.",
    "Explain an indicator change while a teacher adds small amounts of an approved base to a dilute acid."),
  row("2.3","Neutralisation in everyday life",18,20,"Practical neutralisation","Neutralisation helps explain examples such as treating acidic soil and reducing acidity.",
    "Connect a familiar example to the acid–base interaction and its limits."),
  row("3.1","Torchlight components",24,25,"Torch assembly","A torch connects an energy source, lamp and switch in a circuit.","Identify the parts in a torch and describe their roles."),
  row("3.2","Simple electrical circuit",25,32,"Circuit components together","A cell, wires and a lamp have different roles in a single conducting path.","Trace how the classroom circuit's separate components work together."),
  row("3.2.1","Electric cells",25,25,"Cell terminals","A portable electric cell supplies electrical energy and has a positive and a negative terminal.",
    "Identify both terminals and explain the role of the cell.","Identify the + and − marks on a dry cell.","Use only a dry cell with teacher supervision."),
  row("3.2.2","Connecting cells in a battery",25,26,"Cell arrangement","The orientation of cells determines how they connect in a multi-cell torch.",
    "Explain why reversing a cell can prevent a torch with two cells from operating."),
  row("3.2.3","Lamp components",26,27,"Filament and LED","A filament lamp and LED are different components. An LED's terminals have a preferred direction.",
    "Distinguish terminal arrangement of an incandescent lamp from the polarity-sensitive LED."),
  row("3.2.4","Making a lamp glow",27,30,"Why a lamp glows","A filament lamp glows when current passes through its filament in a complete path between the cell terminals.",
    "Explain why a working lamp glows in a complete circuit and stays dark when that path is broken.",
    "Predict before checking examples using a supervised cell-and-lamp setup.","Use low-voltage cells and a matching lamp. Never use a mains socket.","A lamp does not glow just because one wire touches one terminal."),
  row("3.2.5","Complete electrical paths",30,31,"Open and closed circuits","A closed circuit has a continuous current path through the components. An open gap interrupts it.",
    "Trace the complete path to both cell terminals and predict what happens if any connection is broken.",undefined,undefined,"A gap does not allow current to flow through a normal dry-cell lamp circuit."),
  row("3.2.6","Opening and closing with a switch",32,33,"The switch","A switch controls current by making or breaking the conducting path.",
    "Explain and predict lamp behaviour when a switch is open or closed.","Compare ON and OFF states in a low-voltage teacher-led circuit."),
  row("3.3","Circuit symbols",33,34,"Circuit diagrams","Standard signs can represent cells, lamps, wires and switches independently of their physical appearance.",
    "Draw and interpret a simple diagram with either an open or closed switch."),
  row("3.4","Conducting and insulating materials",34,36,"Conductors and insulators","Some materials permit current through a simple test circuit, while insulators impede it strongly.",
    "Use a cell-based test circuit to distinguish common conductors from insulators.",undefined,"Test only teacher-approved solids using cells."),
  row("4.1","Recognising material properties",42,47,"Comparative material properties","Observable physical properties help group and select materials.","Compare at least two properties before classifying an unfamiliar sample."),
  row("4.1.1","Flattening materials",42,43,"Malleability","A malleable solid can be flattened into a sheet without breaking.","Distinguish bending or flattening from crumbling."),
  row("4.1.2","Drawing wires",44,44,"Ductility","A ductile material can be drawn into wire.","Explain how ductility makes a material useful for making wire."),
  row("4.1.3","Sound properties",45,45,"Sonority","Many metals produce a ringing sound when struck.","Compare materials' responses to gentle tapping."),
  row("4.1.4","Thermal behaviour",46,46,"Heat conduction","Many metals transfer heat readily, whereas many non-metals transfer it poorly.","Relate material choice in an everyday utensil to heat transfer.",undefined,"Heating demonstrations require adult supervision."),
  row("4.1.5","Electrical behaviour",47,48,"Electrical conduction","Electrical conductivity is useful when selecting materials for wiring and insulation.","Compare electrical conduction using a cell circuit."),
  row("4.2","Air, water and iron",48,50,"Rusting","Both air and moisture play a part in rusting iron.","Predict and compare rust formation when moisture or air is excluded."),
  row("4.3","Air and water with other metals",51,52,"Surface changes","Metals can develop different surface layers when exposed to the environment.","Compare a surface change on a common metal with rust on iron."),
  row("4.4","Exceptions to common patterns",52,53,"Property exceptions","A single property does not reliably classify every material as a metal or non-metal.","Identify an exception and justify classification using multiple properties."),
  row("4.5","Uses of non-metals",53,54,"Non-metals in life","Non-metallic elements have important roles in living things and everyday products.","Connect an example to the property or life process it supports."),
  row("5.1","Changes of state",59,60,"Physical state change","A material can change state while retaining its substance identity.","Explain freezing or melting as a physical change."),
  row("5.2","Formation of new substances",60,62,"Chemical change","A chemical change produces substances with different properties.","Use observations to distinguish a reaction from a change of shape or state."),
  row("5.3","Processes involving chemical change",62,64,"Evidence in rusting and burning","Rusting and burning illustrate chemical change through different observable processes.","Compare evidence of a new substance in one or both processes."),
  row("5.3.1","Formation of rust",62,63,"Rust as a new substance","Rust has different properties from the iron that forms it.","Relate rusting to evidence that a new substance has formed."),
  row("5.3.2","Burning",62,64,"Combustion","Combustion is a chemical change in which a fuel reacts and releases energy.","Explain why burning differs from melting.",undefined,"Open-flame demonstrations are teacher-controlled."),
  row("5.4","Concurrent changes",64,66,"A burning candle","Wax can melt physically while wax vapour burns chemically.","Identify physical and chemical changes in the same familiar event."),
  row("5.5","Permanent and reversible changes",66,66,"Reversibility","Some changes can readily be reversed. Reversibility alone is not a complete test of chemical identity.","Classify examples by reversibility and whether new substances form."),
  row("5.6","Beneficial and undesirable changes",66,67,"Effects of change","A change can be helpful or harmful depending on context.","Compare a useful change and a damaging change and justify each classification."),
  row("5.7","Gradual changes in nature",67,69,"Landscape change","Breakdown and transport of rock can change a landscape gradually.","Distinguish separate processes in one landscape example."),
  row("5.7.1","Rock weathering",67,68,"Weathering","Physical and chemical effects can break down rock over long periods.","Explain how rock fragments can form without being carried away."),
  row("5.7.2","Movement of material",68,69,"Erosion","Agents such as moving water can transport loosened material.","Distinguish rock breakdown from movement of the material."),
  row("6.1","Growth in the teenage years",74,77,"Adolescent development","Growth and visible changes occur at different times and rates across individuals.","Describe common changes without assuming one fixed timetable."),
  row("6.2","Reproductive maturation",77,78,"Puberty","Puberty includes changes associated with reproductive capacity.","Explain maturation and variation using respectful, age-appropriate language."),
  row("6.3","Emotions and behaviour",78,79,"Social and emotional changes","Adolescence may include changing emotions, relationships and interests.","Identify appropriate ways to seek help and communicate concerns."),
  row("6.4","Well-being in adolescence",79,84,"Healthy choices","Nutrition, hygiene, physical activity and trusted social support contribute to well-being.","Discuss several respectful and age-appropriate ways to support health during adolescence."),
  row("6.4.1","Nutrition during growth",79,80,"Balanced diets","Rapid development increases the importance of adequate and varied nutrition.","Choose and justify a varied diet using familiar food examples."),
  row("6.4.2","Personal hygiene",80,81,"Hygiene and menstrual health","Hygiene reduces avoidable health problems and supports well-being.","Describe practical hygiene and identify sources of trusted support."),
  row("6.4.3","Being physically active",81,82,"Activity and health","Regular physical activity contributes to physical and mental well-being.","Plan safe, appropriate physical activity for daily life."),
  row("6.4.4","Balanced social habits",82,83,"Healthy social balance","Healthy social routines include rest, caring relationships and responsible media and device habits.","Discuss a balanced routine and access to trusted support."),
  row("6.4.5","Avoiding harmful substances",83,84,"Substance avoidance","Harmful substances can damage health and create dependence.","Identify ways to decline pressure and ask a trusted adult for help."),
  row("6.5","Explaining adolescent changes",84,85,"Hormonal signals","Hormones help coordinate changes during puberty.","Connect hormonal changes with examples of physical development."),
  row("7.1","Heat conduction",90,92,"Transfer by contact","Heat transfers through material from warmer regions to cooler regions. Conductors transfer it more readily.","Explain a utensil-handle example.",undefined,"Do not touch heated equipment."),
  row("7.2","Convection in fluids",92,94,"Fluid circulation","Warmer fluid can rise as cooler, denser fluid moves down, carrying thermal energy.","Trace the likely circulation in heated water or air."),
  row("7.2.1","Land and sea breezes",94,96,"Unequal heating","Differences in the rates of heating and cooling of land and water contribute to coastal breezes.","Compare the direction of a land breeze with a sea breeze."),
  row("7.3","Thermal radiation",96,97,"Heat transfer without matter","Radiation can transfer thermal energy through empty space.","Explain how energy from the Sun reaches Earth.",undefined,undefined,"Radiation does not require a material medium."),
  row("7.4","Water in circulation",98,99,"Water cycle","Evaporation, condensation and precipitation drive a cycling of water between Earth's surface and atmosphere.","Link energy transfer to evaporation and condensation."),
  row("7.4.1","Water entering the ground",99,101,"Seepage and groundwater","Some water infiltrates soil and contributes to groundwater replenishment.","Compare infiltration and surface runoff in different settings."),
  row("8.1","Devices for measuring time",106,109,"Regular events and clocks","Regular events can be used as time references.","Summarise how repeating events can measure elapsed time."),
  row("8.1.1","Pendulum timing",109,111,"Period","A pendulum's period is the time for one full oscillation.","Measure several oscillations and divide by their number to estimate one period."),
  row("8.1.2","Standard time unit",111,112,"Seconds","The second is the SI unit of time.","Convert minutes and hours to seconds for comparisons."),
  row("8.2","Comparing motion",112,113,"Faster and slower","Motion can be compared using equal durations or equal travel distances.","Explain which of two journeys was faster using controlled comparisons."),
  row("8.3","Speed",113,115,"Distance per time","Average speed is distance travelled divided by time taken.","Calculate speed with consistent units and interpret the result."),
  row("8.3.1","Speed, distance and time",115,116,"Rearranging relationships","Any two of speed, elapsed time, and distance determine the third in a simple average-speed calculation.","Solve a realistic journey problem with unit conversion."),
  row("8.4","Motion along a straight line",116,117,"Uniform and non-uniform motion","In uniform linear motion equal distances are covered in equal time intervals.","Use distance and time observations to distinguish uniform from non-uniform motion."),
  row("9.1","Animal nutrition",122,128,"Obtaining and processing food","Animals take in food and break it down so usable substances can be absorbed.","Distinguish ingestion, digestion and absorption in an animal example."),
  row("9.1.1","Human digestion",122,127,"Digesting and absorbing food","Food is mechanically and chemically processed. Digested nutrients pass into the body.","Trace food through the main digestive organs and explain their functions."),
  row("9.1.2","Varied animal digestion",127,128,"Animal feeding adaptations","Digestive structures and mechanisms vary with what animals eat.","Compare a human example with another animal feeding or digesting food."),
  row("9.2","Cellular respiration",128,129,"Energy release","Organisms release usable energy from food. Breathing supports gas exchange.","Distinguish breathing from energy release inside cells."),
  row("9.2.1","Human breathing",129,133,"Lungs and breathing movements","Movements of the chest and diaphragm help air enter and leave the lungs, where gases are exchanged.","Describe inhalation and exhalation and trace the path of air."),
  row("9.2.2","Gas exchange in different animals",133,134,"Diverse breathing organs","Animals exchange gases using structures suited to their environments.","Compare a fish's gills with another animal's gas exchange system."),
  row("10.1","Plant growth",138,140,"Resources for growth","Plant growth depends on resources and suitable conditions.","Compare growth under different conditions using fair observations."),
  row("10.2","Food for plant growth",140,147,"Making food in plants","Green plants make food using light, water and carbon dioxide.","Compare a plant's food production with the intake of food by animals."),
  row("10.2.1","Leaves and food production",140,143,"Chlorophyll and light","Green leaves use light to help make food, and starch can provide evidence of food production.","Explain a controlled comparison involving light and a leaf.",undefined,"Leaf heating and chemical indicators require teacher supervision."),
  row("10.2.2","Air and food production",143,145,"Carbon dioxide","Carbon dioxide provides a raw material for photosynthesis.","Explain why access to air matters in food production."),
  row("10.2.3","Photosynthesis together",146,146,"Photosynthesis inputs and products","Plants use light and chlorophyll to make food from carbon dioxide and water, releasing oxygen.","Connect the inputs, energy source and products in a word diagram."),
  row("10.2.4","Leaf gas exchange",146,147,"Stomata","Tiny pores in leaves allow gases to move between leaf tissue and air.","Relate leaf pores to gas exchange."),
  row("10.3","Transport in plants",147,149,"Movement of plant materials","Transport connects roots, leaves and other plant parts by moving different materials.","Explain why water, minerals and produced food must move through the plant."),
  row("10.3.1","Moving water and minerals",147,148,"Water transport","Roots take up water and minerals that move along internal tubes to the rest of the plant.","Trace water movement using a teacher-led coloured-water observation."),
  row("10.3.2","Moving food",148,149,"Food transport","Food made in leaves is distributed to other plant parts.","Contrast the transport of food from leaves with water from roots."),
  row("10.4","Respiration in plants",149,150,"Plant respiration","Plant cells release energy from food through respiration.","Explain why respiration continues even when photosynthesis cannot occur."),
  row("11.1","Light sources",154,155,"Luminous and illuminated objects","Luminous objects emit light. Other objects are seen when light from them reaches the eye after reflection.","Classify examples and explain how a reflected-light object is seen."),
  row("11.2","Light paths",155,156,"Straight-line propagation","Light typically travels in straight lines through a uniform medium.","Predict what happens if one in a line of openings is moved."),
  row("11.3","Light transmission",156,157,"Transparent, translucent and opaque","Materials differ in how much light they transmit and how clearly objects can be seen through them.","Compare several safe objects using a lamp."),
  row("11.4","Shadows",157,159,"Blocking light","A shadow forms where an object blocks light from reaching a surface.","Predict a change in shadow size when object or screen distance is changed."),
  row("11.5","Reflected light",159,161,"Reflection","A surface can redirect incident light. Smooth surfaces can reflect a clear beam or image.","Trace a reflected beam in a teacher-led activity.",undefined,"Do not direct intense beams at eyes."),
  row("11.6","Plane-mirror images",161,162,"Image properties","A plane mirror produces an upright image of the same size, seen behind the mirror.","Compare object and image size and distance."),
  row("11.7","Pinhole camera",162,164,"Inverted image","Straight light paths through a small hole can produce an inverted image on a screen.","Trace paths from the top and bottom of an object through a pinhole.",undefined,"Never look directly at the Sun through the device."),
  row("11.8","Uses of mirrors",164,166,"Reflection-based devices","Changing the arrangement of mirrors changes the light paths and the resulting view.","Compare how two devices use reflection for different purposes."),
  row("11.8.1","Periscopes",164,165,"Redirecting a line of sight","Two appropriately arranged mirrors can redirect light around an obstacle.","Explain what each mirror does in a simple periscope."),
  row("11.8.2","Kaleidoscopes",164,165,"Repeated reflection","Multiple mirror reflections produce repeating patterns.","Connect mirror arrangement with repeated images.",undefined,"Use safe mirror materials under supervision."),
  row("12.1","Rotation of Earth",170,175,"Day and night","As Earth rotates, different locations move into and out of sunlight.","Use a lit globe to explain the day–night cycle."),
  row("12.2","Revolution of Earth",175,176,"Annual orbit","Earth's revolution around the Sun takes about one year.","Distinguish rotation from orbital motion."),
  row("12.2.1","Changing night sky",176,177,"Seasonal views of stars","The direction visible at night changes as Earth moves around the Sun.","Explain why some stars are visible only in certain parts of the year."),
  row("12.2.2","Seasons",177,179,"Tilt and seasons","Earth's tilted axis and annual revolution change the duration and angle of sunlight by hemisphere.","Compare seasons in the two hemispheres.",undefined,undefined,"Seasons are not explained simply by being closer to or farther from the Sun."),
  row("12.3","Eclipse alignments",179,184,"Astronomical shadows","An eclipse involves the alignment of the Sun, Earth and Moon so a shadow reaches an observer or the Moon.","Compare the two eclipse alignments with a model."),
  row("12.3.1","Solar eclipses",180,182,"Moon's shadow on Earth","A solar eclipse occurs where the Moon comes between Earth and the Sun and blocks some or all of the Sun from view.","Arrange three model bodies to represent a solar eclipse.",undefined,"Use an approved solar filter or indirect projection. Never view the Sun with unprotected eyes."),
  row("12.3.2","Lunar eclipses",182,184,"Earth's shadow on the Moon","A lunar eclipse occurs when Earth is between the Sun and Moon and its shadow reaches the Moon.","Explain why solar and lunar eclipses require different alignments."),
];

export const curriculum={title:"Curiosity — Textbook of Science for Grade 7",publisher:"NCERT",grade:7,subject:"Science",
  edition:"April 2025",reprint:"2026–27",isbn:"978-93-5729-039-5",version:"ncert-curiosity-7-2026-27-v1",referenceRevision:2,
  notice:"Independent curriculum aid based on the listed pages. No NCERT endorsement is claimed.",
  chapters:chapters.map(([title,first,last],index)=>({number:index+1,title,first,last,pdf:`gecu1${String(index+1).padStart(2,"0")}.pdf`,
    objectives:objectives.filter(item=>item.chapter===index+1)}))};

export function objectivesFor(chapter:number,selected:string[]) {
  return curriculum.chapters.find(value=>value.number===chapter)?.objectives.filter(item=>selected.includes(item.id))??[];
}

export function importCurriculum(db:DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS ncert_editions(version TEXT PRIMARY KEY,metadata TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS ncert_objectives(edition TEXT NOT NULL REFERENCES ncert_editions(version),id TEXT NOT NULL,
      chapter INTEGER NOT NULL,content TEXT NOT NULL,PRIMARY KEY(edition,id)) STRICT;`);
  for (const chapter of curriculum.chapters) {
    if(!chapter.objectives.length||chapter.objectives.some(item=>!Number.isInteger(item.pages[0])||item.pages[0]<chapter.first||item.pages[1]>chapter.last||item.pages[0]>item.pages[1])) {
      throw Error(`Invalid curriculum source reference in chapter ${chapter.number}`);
    }
  }
  db.exec("BEGIN IMMEDIATE");
  let inserted=0;
  try {
    db.prepare(`INSERT INTO ncert_editions VALUES (?,?) ON CONFLICT(version) DO UPDATE SET metadata=excluded.metadata
      WHERE ncert_editions.metadata<>excluded.metadata`).run(curriculum.version,JSON.stringify({...curriculum,chapters:curriculum.chapters.map(({objectives,...chapter})=>chapter)}));
    const save=db.prepare("INSERT OR IGNORE INTO ncert_objectives VALUES (?,?,?,?)");
    const update=db.prepare("UPDATE ncert_objectives SET content=? WHERE edition=? AND id=? AND content<>?");
    for(const item of objectives) {
      const content=JSON.stringify(item);
      if (save.run(curriculum.version,item.id,item.chapter,content).changes) inserted++;
      else update.run(content,curriculum.version,item.id,content);
    }
    db.exec("COMMIT");
  }catch(error){db.exec("ROLLBACK");throw error;}
  const count=Number(db.prepare("SELECT count(*) AS count FROM ncert_objectives WHERE edition=?").get(curriculum.version)?.count);
  if(count!==objectives.length) throw Error("NCERT objective count failed validation");
  return {chapters:curriculum.chapters.length,sections:new Set(objectives.map(item=>`${item.chapter}:${item.section}`)).size,concepts:count,objectives:count,
    inserted,missing:[] as string[],references:"All objective ranges within verified chapter bounds"};
}
