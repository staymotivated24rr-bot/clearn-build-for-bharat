import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { User } from "./access.ts";
import { retrieve, type Segment } from "./learning.ts";

export interface ResourceInput {
  title: string; chapter: string; topic: string; description: string; source: string;
  classLevel: string; subject: string; url: string; lessonId: string | null; duration: number | null;
}
export interface Resource extends ResourceInput {
  id: string; school: string; teacher: string; status: "pending" | "approved" | "removed";
  kind: "sample" | "external" | "narrated";
}
function resource(row: Record<string, unknown>): Resource {
  return { id: String(row.id), school: String(row.school_id), teacher: String(row.teacher_id),
    lessonId: row.lesson_id as string | null, classLevel: String(row.class_level), subject: String(row.subject),
    chapter: String(row.chapter), topic: String(row.topic), title: String(row.title), description: String(row.description),
    source: String(row.source), url: String(row.url), duration: row.duration as number | null,
    kind: row.kind as Resource["kind"], status: row.status as Resource["status"] };
}

export function classroom(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS attendance (
      lesson_id TEXT NOT NULL REFERENCES lessons(id), student_id TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK(status IN ('present','absent','unknown')), marked_by TEXT NOT NULL REFERENCES users(id),
      sample INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL, PRIMARY KEY(lesson_id,student_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS learning_actions (
      student_id TEXT NOT NULL REFERENCES users(id), lesson_id TEXT NOT NULL REFERENCES lessons(id),
      kind TEXT NOT NULL, reference TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY(student_id,lesson_id,kind,reference)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS resources (
      id TEXT PRIMARY KEY, school_id TEXT NOT NULL REFERENCES schools(id), teacher_id TEXT NOT NULL REFERENCES users(id),
      lesson_id TEXT REFERENCES lessons(id), class_level TEXT NOT NULL, subject TEXT NOT NULL, chapter TEXT NOT NULL,
      topic TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, source TEXT NOT NULL, url TEXT NOT NULL,
      duration INTEGER, kind TEXT NOT NULL, status TEXT NOT NULL
    ) STRICT;
    INSERT OR IGNORE INTO attendance VALUES ('sample-fractions','STU1001','absent','TCH1001',1,'2026-01-01T00:00:00Z');
    INSERT OR IGNORE INTO resources VALUES ('demo-fractions','clearn-demo','TCH1001','sample-fractions','Class 6','Mathematics',
      'Number sense','Fractions','Two fourths and one half','Compare equal parts on two fraction bars.',
      'Original CLEARN classroom video','fractions.mp4',12,'sample','approved');
    INSERT OR IGNORE INTO resources VALUES ('demo-water','clearn-demo','TCH1001','sample-water','Class 5','Science',
      'The water cycle','Water cycle','From water to clouds','See what happens when water warms and cools.',
      'Original CLEARN classroom video','water.mp4',12,'sample','approved');
  `);
  return {
    roster(school: string, classLevel: string, lesson: string) {
      return db.prepare(`SELECT u.id,u.name,COALESCE(a.status,'unknown') AS status,COALESCE(a.sample,0) AS sample
        FROM users u JOIN class_memberships c ON c.user_id=u.id AND c.school_id=u.school_id
        LEFT JOIN attendance a ON a.student_id=u.id AND a.lesson_id=?
        WHERE u.school_id=? AND c.class_level=? AND u.role='student' ORDER BY u.name`)
        .all(lesson,school,classLevel).map(row => ({ id: String(row.id), name: String(row.name), status: String(row.status), sample: !!row.sample }));
    },
    mark(id: string, student: string, status: string, teacher: string) {
      db.prepare(`INSERT INTO attendance VALUES (?,?,?,?,0,?)
        ON CONFLICT(lesson_id,student_id) DO UPDATE SET status=excluded.status,
        marked_by=excluded.marked_by,sample=0,updated_at=excluded.updated_at`)
        .run(id,student,status,teacher,new Date().toISOString());
    },
    record(student: string, lesson: string, kind: string, ref = "") {
      db.prepare("INSERT OR IGNORE INTO learning_actions VALUES (?,?,?,?,?)").run(student,lesson,kind,ref,new Date().toISOString());
    },
    missed(user: User) {
      return db.prepare(`SELECT l.id,l.title,l.topic,l.subject,l.lesson_date AS date,a.sample,
        (SELECT count(*) FROM learning_actions x WHERE x.lesson_id=l.id AND x.student_id=a.student_id) AS actions,
        (SELECT count(*) FROM attempt_records x WHERE x.lesson_id=l.id AND x.student_id=a.student_id) AS attempts
        FROM attendance a JOIN lessons l ON l.id=a.lesson_id
        JOIN class_memberships m ON m.user_id=a.student_id AND m.school_id=l.school_id AND m.class_level=l.class_level
        WHERE a.student_id=? AND l.school_id=? AND a.status='absent' AND l.published_at IS NOT NULL
        ORDER BY l.lesson_date DESC LIMIT 100`).all(user.id,user.school);
    },
    get(id: string) {
      const row = db.prepare("SELECT * FROM resources WHERE id=?").get(id);
      return row ? resource(row) : undefined;
    },
    list(user: User, manage = false) {
      if (!user.classes.length) return [];
      return db.prepare(`SELECT * FROM resources WHERE school_id=? AND
        class_level IN (${user.classes.map(() => "?").join(",")}) AND ${manage ? "(teacher_id=? OR kind='sample') AND status!='removed'" : "status='approved'"}
        ORDER BY class_level,subject,chapter,topic,title LIMIT 150`).all(user.school,...user.classes,...(manage ? [user.id] : [])).map(resource);
    },
    add(user: User, input: ResourceInput, kind: Resource["kind"] = "external", identity: string = randomUUID()) {
      const id = identity;
      db.prepare(`INSERT OR IGNORE INTO resources VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending')`)
        .run(id,user.school,user.id,input.lessonId,input.classLevel,input.subject,input.chapter,input.topic,
          input.title,input.description,input.source,input.url,input.duration,kind);
      return id;
    },
    moderate(id: string, approved: boolean) {
      db.prepare("UPDATE resources SET status=? WHERE id=?").run(approved ? "approved" : "removed",id);
    },
  };
}

export function resolveTopics<T extends { id: string; title: string; topic: string; segments?: Segment[] }>(items: T[], query: string): T[] {
  const initial = query.toLowerCase();
  const words = initial.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/)
    .filter((word) => word.length > 2 && !/^(show|video|about|class|where|lesson|understand|help|want|test|understanding|play|watch|teach|please|today|yesterday|missed|learn|what|when|explain|subject|the|math|mathematics|science|some|more|from)$/.test(word));
  const strong = items.filter((item) => item.topic && initial.includes(item.topic.toLowerCase()));
  if (strong.length) return strong;
  if (!words.length) return [];
  return items.filter(item => words.some(word => `${item.title} ${item.topic}`.toLowerCase().includes(word)) ||
    (item.segments && retrieve(item.segments, words.join(" ")).length > 0)).slice(0, 8);
}
