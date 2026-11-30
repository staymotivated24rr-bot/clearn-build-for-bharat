import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import type { MessageLanguage } from "./message-translation.ts";

type ExampleVoice = { language: MessageLanguage; text: string };
type ExampleMessage = { original: ExampleVoice; translation: ExampleVoice };
type ExampleConversation = { id: string; topic: string; question: ExampleMessage; reply: ExampleMessage };

export const previewConversations: ExampleConversation[] = [
  {
    id: "demo-family-understanding", topic: "Understanding equivalent fractions",
    question: {
      original: { language: "en", text: "Asha can name the numerator. How can she check whether two fourths and one half are equal?" },
      translation: { language: "te", text: "ఆశ లవాన్ని గుర్తించగలదు. నాలుగింట రెండు వంతులు, సగం రెండూ సమానమని ఆమె ఎలా తెలుసుకోవచ్చు?" },
    },
    reply: {
      original: { language: "te", text: "ఒకే పరిమాణంలో ఉన్న రెండు కాగితాలు తీసుకోండి. ఒకదానిలో సగం, మరొకదానిలో నాలుగింట రెండు వంతులు రంగు వేయండి. రంగు వేసిన భాగాలను పోల్చండి." },
      translation: { language: "en", text: "Take two sheets of the same size. Shade one half on one sheet and two fourths on the other. Compare the shaded parts." },
    },
  },
  {
    id: "demo-family-missed", topic: "Catching up after an absence",
    question: {
      original: { language: "te", text: "ఆశ భిన్నాల పాఠానికి హాజరు కాలేదు. ఇంట్లో ఏది చూసి అభ్యాసం చేయాలి?" },
      translation: { language: "en", text: "Asha missed the fractions lesson. What should she watch and practise at home?" },
    },
    reply: {
      original: { language: "en", text: "Open Missed Classes and watch the fractions video. Then ask Asha to show one half on folded paper." },
      translation: { language: "te", text: "మిస్ అయిన తరగతుల విభాగాన్ని తెరిచి భిన్నాల వీడియో చూడండి. తర్వాత మడిచిన కాగితంపై సగం చూపించమని ఆశను అడగండి." },
    },
  },
  {
    id: "demo-family-progress", topic: "Following learning progress",
    question: {
      original: { language: "hi", text: "आशा अब बराबर भिन्न पहचान लेती है। उसे आगे किस बात का अभ्यास करना चाहिए?" },
      translation: { language: "en", text: "Asha can now recognise equivalent fractions. What should she practise next?" },
    },
    reply: {
      original: { language: "en", text: "Ask Asha to explain why two fourths and one half cover the same area. Listen to her reasoning before giving a hint." },
      translation: { language: "hi", text: "आशा से समझाने को कहिए कि चार में से दो बराबर हिस्से और आधा एक ही क्षेत्रफल क्यों घेरते हैं। संकेत देने से पहले उसका तर्क सुनिए।" },
    },
  },
];

export function seedClassroomPreview(db: DatabaseSync) {
  const addStudent = db.prepare("INSERT INTO users VALUES (?,?,'student','clearn-demo',?,?)");
  const enrol = db.prepare("INSERT INTO class_memberships VALUES (?,'clearn-demo',?)");
  const mark = db.prepare("INSERT INTO attendance VALUES (?,?,?,'TCH1001',1,'2026-01-01T00:00:00Z')");
  const thread = db.prepare("INSERT INTO conversations VALUES (?,'clearn-demo','PAR1001','STU1001','TCH1001',?,?)");
  const message = db.prepare("INSERT INTO voice_messages VALUES (?,?,?,?,'audio/wav',?,?)");
  const language = db.prepare("INSERT INTO message_languages VALUES (?,?)");
  const translation = db.prepare("INSERT INTO message_translations VALUES (?,?,?,?)");
  const clip = (id: string, kind: "original" | "translation") =>
    readFileSync(new URL(`../fixtures/family-preview/${id}-${kind}.wav`, import.meta.url));

  db.exec("BEGIN IMMEDIATE");
  try {
    for (const [id, name, classLevel, lesson, status] of [
      ["PREVIEW-STU01", "Diya", "Class 6", "sample-fractions", "present"],
      ["PREVIEW-STU02", "Neel", "Class 6", "sample-fractions", "present"],
      ["PREVIEW-STU03", "Dev", "Class 5", "sample-water", "present"],
      ["PREVIEW-STU04", "Rina", "Class 5", "sample-water", "absent"],
      ["PREVIEW-STU05", "Tara", "Class 5", "sample-water", null],
    ] as const) {
      // Roster-only accounts have no assigned password or family link.
      addStudent.run(id, name, randomBytes(16).toString("hex"), randomBytes(64).toString("hex"));
      enrol.run(id, classLevel);
      if (status) mark.run(lesson, id, status);
    }
    for (const [index, example] of previewConversations.entries()) {
      const date = `2026-01-0${index + 2}`;
      thread.run(example.id, `${date}T09:00:00Z`, `${date}T09:30:00Z`);
      for (const [part, sender, time] of [["question", "PAR1001", "09:00"], ["reply", "TCH1001", "09:15"]] as const) {
        const id = `${example.id}-${part}`;
        const { original, translation: reviewed } = example[part];
        message.run(id, example.id, sender, original.text, clip(id, "original"), `${date}T${time}:00Z`);
        if (original.language !== "en") language.run(id, original.language);
        translation.run(id, reviewed.language, reviewed.text, clip(id, "translation"));
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
