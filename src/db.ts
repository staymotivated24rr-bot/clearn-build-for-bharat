import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { makeSegments, type Reply, type Segment } from "./learning.ts";
import { migrateAccess, type User } from "./access.ts";

export interface LessonInput { title: string; classLevel: string; subject: string; transcript: string; topic: string; lessonDate: string }
export interface Lesson extends LessonInput {
  id: string; summary: string; concepts: string[]; segments: Segment[];
  sample: boolean; publishedAt: string | null; createdAt: string; revision: number;
  school: string; teacherId: string;
}

const sampleLessons = [
  ["sample-fractions", "Fractions in everyday life", "Class 6", "Mathematics",
    "A fraction describes equal parts of a whole. The bottom number, called the denominator, tells us how many equal pieces make the whole. The top number, called the numerator, tells us how many pieces we have. Imagine folding a paper into four equal parts. Shade two of those parts. The shaded area is two fourths. If you fold the same paper into two equal parts, one half covers the same area as two fourths. Fractions that name the same amount are equivalent fractions.",
    "Use a folded sheet of paper to see why two fourths and one half represent the same amount.",
    ["Numerator", "Denominator", "Equivalent fractions"]],
  ["sample-water", "The journey of a raindrop", "Class 5", "Science",
    "The Sun warms water in lakes and rivers. Some liquid water becomes water vapour and rises. This change is evaporation. As the vapour cools, it condenses into tiny liquid droplets that form clouds. When the droplets grow heavy, they fall as rain. The rain collects in rivers and lakes, and the water cycle begins again.",
    "Follow water through evaporation, cloud formation, rain and collection.",
    ["Evaporation", "Condensation", "Precipitation"]],
] as const;

function toLesson(row: Record<string, unknown>): Lesson {
  return {
    id: String(row.id), title: String(row.title), classLevel: String(row.class_level),
    subject: String(row.subject), transcript: String(row.transcript), summary: String(row.summary),
    concepts: JSON.parse(String(row.concepts)), segments: JSON.parse(String(row.segments)),
    sample: row.sample === 1, publishedAt: row.published_at as string | null,
    createdAt: String(row.created_at), revision: Number(row.revision),
    topic: String(row.topic), lessonDate: String(row.lesson_date ?? ""), school: String(row.school_id),
    teacherId: String(row.teacher_id ?? ""),
  };
}

export function openStore(filename: string) {
  const existing = filename !== ":memory:" && existsSync(filename);
  if (filename !== ":memory:") mkdirSync(dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS lessons (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, class_level TEXT NOT NULL, subject TEXT NOT NULL,
      transcript TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', concepts TEXT NOT NULL DEFAULT '[]',
      segments TEXT NOT NULL, sample INTEGER NOT NULL DEFAULT 0, published_at TEXT,
      created_at TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1
    ) STRICT;
    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL REFERENCES lessons(id),
      question TEXT NOT NULL, answer TEXT NOT NULL, evidence TEXT NOT NULL, source TEXT NOT NULL,
      created_at TEXT NOT NULL, audio BLOB
    ) STRICT;
    CREATE INDEX IF NOT EXISTS questions_by_lesson ON questions(lesson_id, created_at DESC);
  `);
  const seed = db.prepare(`INSERT OR IGNORE INTO lessons
    (id,title,class_level,subject,transcript,summary,concepts,segments,sample,published_at,created_at)
    VALUES (?,?,?,?,?,?,?,?,1,?,?)`);
  for (const [id, title, classLevel, subject, transcript, summary, concepts] of sampleLessons) {
    seed.run(id, title, classLevel, subject, transcript, summary, JSON.stringify(concepts),
      JSON.stringify(makeSegments(transcript)), "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z");
  }
  migrateAccess(db, filename, existing);
  function get(id: string) {
    const row = db.prepare("SELECT * FROM lessons WHERE id = ?").get(id);
    return row ? toLesson(row) : undefined;
  }
  function toQuestion(row: Record<string, unknown>) {
    return {
      id: String(row.id), lessonId: String(row.lesson_id), question: String(row.question),
      answer: String(row.answer), evidence: JSON.parse(String(row.evidence)) as Segment[],
      source: row.source as Reply["source"], createdAt: String(row.created_at), hasAudio: row.has_audio === 1,
    };
  }
  return {
    db,
    close: () => db.close(),
    get,
    list(user: User, published: boolean) {
      const scope = published ? "published_at IS NOT NULL" : "sample=0 AND teacher_id=?";
      if (!user.classes.length) return [];
      return db.prepare(`SELECT * FROM lessons WHERE school_id=? AND ${scope} AND
        class_level IN (${user.classes.map(() => "?").join(",")})
        ORDER BY sample ASC, created_at DESC, id LIMIT 100`).all(user.school, ...(published ? [] : [user.id]), ...user.classes).map(toLesson);
    },
    create(input: LessonInput, user: User) {
      const id = randomUUID();
      db.prepare(`INSERT INTO lessons (id,title,class_level,subject,transcript,segments,created_at,school_id,teacher_id,topic,lesson_date)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, input.title, input.classLevel, input.subject, input.transcript,
        JSON.stringify(makeSegments(input.transcript)), new Date().toISOString(), user.school, user.id, input.topic, input.lessonDate);
      return get(id);
    },
    update(id: string, revision: number, input: LessonInput) {
      const previous = get(id);
      if (!previous || previous.publishedAt || previous.revision !== revision) return undefined;
      const changed = previous.transcript !== input.transcript;
      db.prepare(`UPDATE lessons SET title=?,class_level=?,subject=?,transcript=?,segments=?,summary=?,concepts=?,topic=?,lesson_date=?,revision=revision+1
        WHERE id=? AND revision=?`).run(input.title, input.classLevel, input.subject, input.transcript,
        JSON.stringify(changed ? makeSegments(input.transcript) : previous.segments), changed ? "" : previous.summary,
        JSON.stringify(changed ? [] : previous.concepts), input.topic, input.lessonDate, id, revision);
      return get(id);
    },
    saveSummary(id: string, revision: number, summary: string, concepts: string[]) {
      const result = db.prepare(`UPDATE lessons SET summary=?,concepts=?,revision=revision+1
        WHERE id=? AND revision=? AND published_at IS NULL`).run(summary, JSON.stringify(concepts), id, revision);
      return result.changes ? get(id) : undefined;
    },
    publish(id: string, revision: number) {
      const result = db.prepare(`UPDATE lessons SET published_at=?,revision=revision+1
        WHERE id=? AND revision=? AND published_at IS NULL AND length(trim(transcript))>0`)
        .run(new Date().toISOString(), id, revision);
      return result.changes ? get(id) : undefined;
    },
    history(lessonId: string, studentId: string) {
      return db.prepare(`SELECT id,lesson_id,question,answer,evidence,source,created_at,audio IS NOT NULL AS has_audio
        FROM questions WHERE lesson_id=? AND student_id=? ORDER BY created_at DESC, id LIMIT 30`).all(lessonId, studentId).map(toQuestion);
    },
    addQuestion(lessonId: string, studentId: string, question: string, reply: Reply) {
      const id = randomUUID();
      const createdAt = new Date().toISOString();
      db.prepare(`INSERT INTO questions (id,lesson_id,question,answer,evidence,source,created_at,student_id) VALUES (?,?,?,?,?,?,?,?)`)
        .run(id, lessonId, question, reply.answer, JSON.stringify(reply.evidence), reply.source, createdAt, studentId);
      return { id, lessonId, question, ...reply, createdAt, hasAudio: false };
    },
    speech(id: string, studentId: string) {
      const row = db.prepare("SELECT answer, source, audio, lesson_id FROM questions WHERE id=? AND student_id=?").get(id, studentId);
      return row ? { answer: String(row.answer), source: String(row.source), lessonId: String(row.lesson_id), audio: row.audio as Uint8Array | null } : undefined;
    },
    saveAudio(id: string, audio: Uint8Array) {
      db.prepare("UPDATE questions SET audio=? WHERE id=?").run(audio, id);
    },
  };
}
