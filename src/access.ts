import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";

export type Role = "student" | "teacher" | "parent" | "officer";
export interface User {
  id: string;
  name: string;
  role: Role;
  school: string;
  classes: string[];
}

const demoAccounts = [
  ["STU1001", "Asha", "student"], ["TCH1001", "Meera", "teacher"],
  ["PAR1001", "Kiran", "parent"], ["EDO1001", "Arun", "officer"],
] as const;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export function migrateAccess(db: DatabaseSync, filename: string, existing: boolean) {
  if (Number(db.prepare("PRAGMA user_version").get()?.user_version) >= 1) return;
  if (existing && !existsSync(filename + ".phase2.bak")) {
    db.prepare("VACUUM INTO ?").run(filename + ".phase2.bak");
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    if (Number(db.prepare("PRAGMA user_version").get()?.user_version) >= 1) {
      db.exec("COMMIT");
      return;
    }
    db.exec(`
      CREATE TABLE schools (id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
      CREATE TABLE classrooms (school_id TEXT NOT NULL REFERENCES schools(id), label TEXT NOT NULL, PRIMARY KEY(school_id,label)) STRICT;
      CREATE TABLE users (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('student','teacher','parent','officer')),
        school_id TEXT NOT NULL REFERENCES schools(id), salt TEXT NOT NULL, password_hash TEXT NOT NULL
      ) STRICT;
      CREATE TABLE class_memberships (
        user_id TEXT NOT NULL REFERENCES users(id), school_id TEXT NOT NULL, class_level TEXT NOT NULL,
        PRIMARY KEY(user_id,class_level), FOREIGN KEY(school_id,class_level) REFERENCES classrooms(school_id,label)
      ) STRICT;
      CREATE TABLE family_links (
        parent_id TEXT NOT NULL REFERENCES users(id), student_id TEXT NOT NULL REFERENCES users(id),
        PRIMARY KEY(parent_id,student_id)
      ) STRICT;
      CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL) STRICT;
      INSERT INTO schools VALUES ('clearn-demo','Sahyadri Demonstration School');
      ALTER TABLE lessons ADD COLUMN school_id TEXT NOT NULL DEFAULT 'clearn-demo';
      ALTER TABLE lessons ADD COLUMN teacher_id TEXT;
      ALTER TABLE lessons ADD COLUMN topic TEXT NOT NULL DEFAULT '';
      ALTER TABLE lessons ADD COLUMN lesson_date TEXT;
      ALTER TABLE questions ADD COLUMN student_id TEXT;
    `);
    const addClass = db.prepare("INSERT INTO classrooms VALUES ('clearn-demo',?)");
    for (let year = 5; year <= 10; year++) addClass.run(`Class ${year}`);
    const addUser = db.prepare("INSERT INTO users VALUES (?,?,?,'clearn-demo',?,?)");
    for (const [id, name, role] of demoAccounts) {
      const salt = randomBytes(16).toString("hex");
      addUser.run(id, name, role, salt, scryptSync("Demo1234", salt, 64).toString("hex"));
    }
    db.exec(`
      INSERT INTO class_memberships VALUES ('STU1001','clearn-demo','Class 6');
      INSERT INTO class_memberships SELECT 'TCH1001',school_id,label FROM classrooms WHERE school_id='clearn-demo';
      INSERT INTO family_links VALUES ('PAR1001','STU1001');
      UPDATE lessons SET teacher_id='TCH1001', topic=CASE id WHEN 'sample-fractions' THEN 'Fractions'
        WHEN 'sample-water' THEN 'Water cycle' ELSE title END, lesson_date=substr(COALESCE(published_at,created_at),1,10);
      UPDATE questions SET student_id='STU1001';
      PRAGMA user_version=1;
      COMMIT;
    `);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function access(db: DatabaseSync, lifetime: number) {
  function user(id: string): User | undefined {
    const row = db.prepare("SELECT id,name,role,school_id FROM users WHERE id=?").get(id);
    if (!row) return undefined;
    const school = String(row.school_id);
    const classes = db.prepare(row.role === "officer"
      ? "SELECT label AS class_level FROM classrooms WHERE school_id=? ORDER BY label"
      : "SELECT class_level FROM class_memberships WHERE user_id=? AND school_id=? ORDER BY class_level")
      .all(...(row.role === "officer" ? [school] : [id, school])).map((item) => String(item.class_level));
    return { id, name: String(row.name), role: row.role as Role, school, classes };
  }
  return {
    user,
    login(id: string, password: string) {
      const row = db.prepare("SELECT id,salt,password_hash FROM users WHERE id=?").get(id.toUpperCase());
      const computed = scryptSync(password, String(row?.salt ?? "a9650616c14dd26b2dcfa064c8758f9e"), 64);
      const expected = row ? Buffer.from(String(row.password_hash), "hex") : Buffer.alloc(64);
      if (!timingSafeEqual(computed, expected) || !row) return undefined;
      const token = randomBytes(32).toString("base64url");
      db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
      db.prepare("INSERT INTO sessions VALUES (?,?,?)").run(digest(token), String(row.id), Date.now() + lifetime);
      return { token, account: user(String(row.id))! };
    },
    session(token: string) {
      if (!/^[\w-]{43}$/.test(token)) return undefined;
      const row = db.prepare("SELECT user_id FROM sessions WHERE token_hash=? AND expires>?").get(digest(token), Date.now());
      return row ? user(String(row.user_id)) : undefined;
    },
    logout(token: string) {
      if (token) db.prepare("DELETE FROM sessions WHERE token_hash=?").run(digest(token));
    },
    children(parent: User) {
      return db.prepare(`SELECT u.id FROM users u JOIN family_links f ON f.student_id=u.id
        WHERE u.school_id=? AND f.parent_id=? AND u.role='student'`).all(parent.school,parent.id).map(row=>user(String(row.id))!);
    },
  };
}

export function rateLimit() {
  const windows = new Map<string, { count: number; expires: number }>();
  let sweepAt = 0;
  return (key: string, limit: number, duration: number) => {
    const now = Date.now();
    if (now >= sweepAt) {
      for (const [id, entry] of windows) if (entry.expires <= now) windows.delete(id);
      sweepAt = now + 60_000;
    }
    let entry = windows.get(key);
    if (!entry || entry.expires <= now) entry = { count: 0, expires: now + duration };
    windows.set(key, entry);
    if (entry.count >= limit) return false;
    entry.count++;
    return true;
  };
}
