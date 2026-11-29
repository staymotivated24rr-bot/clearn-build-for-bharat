import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { User } from "./access.ts";

export function messaging(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY, school_id TEXT NOT NULL REFERENCES schools(id), parent_id TEXT NOT NULL REFERENCES users(id),
      student_id TEXT NOT NULL REFERENCES users(id), teacher_id TEXT NOT NULL REFERENCES users(id),
      opened_at TEXT NOT NULL, resolved_at TEXT
    ) STRICT;
    CREATE UNIQUE INDEX IF NOT EXISTS one_open_conversation ON conversations(parent_id,student_id,teacher_id) WHERE resolved_at IS NULL;
    CREATE TABLE IF NOT EXISTS voice_messages (
      id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id), sender_id TEXT NOT NULL REFERENCES users(id),
      transcript TEXT NOT NULL, mime TEXT NOT NULL, audio BLOB NOT NULL, sent_at TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS messages_conversation ON voice_messages(conversation_id,sent_at);
  `);
  const joins = `FROM conversations c JOIN users child ON child.id=c.student_id JOIN users teacher ON teacher.id=c.teacher_id
    JOIN users parent ON parent.id=c.parent_id JOIN family_links f ON f.student_id=c.student_id AND f.parent_id=c.parent_id
    WHERE c.school_id=? AND teacher.school_id=c.school_id AND child.school_id=c.school_id AND parent.school_id=c.school_id
      AND EXISTS (SELECT 1 FROM class_memberships s JOIN class_memberships t ON t.school_id=s.school_id AND t.class_level=s.class_level
        WHERE s.user_id=c.student_id AND t.user_id=c.teacher_id AND s.school_id=c.school_id)`;
  function who(user: User) {
    return user.role === "parent" ? "c.parent_id" : "c.teacher_id";
  }
  function get(user: User,id: string) {
    return db.prepare(`SELECT c.id,c.resolved_at AS resolvedAt, child.name AS child, teacher.name AS teacher,parent.name AS parent
      ${joins} AND ${who(user)}=? AND c.id=?`).get(user.school,user.id,id);
  }
  function teachers(user: User, student: string) {
    return db.prepare(`SELECT DISTINCT t.id,t.name FROM family_links f JOIN users child ON child.id=f.student_id
      JOIN class_memberships s ON s.user_id=f.student_id AND s.school_id=child.school_id
      JOIN class_memberships tm ON tm.school_id=s.school_id AND tm.class_level=s.class_level
      JOIN users t ON t.id=tm.user_id AND t.school_id=s.school_id
      WHERE f.parent_id=? AND child.id=? AND child.school_id=? AND child.role='student' AND t.role='teacher'
      ORDER BY t.name`).all(user.id,student,user.school);
  }
  return {
    teachers,
    get,
    list(user: User) {
      return db.prepare(`SELECT c.id,c.opened_at AS openedAt,c.resolved_at AS resolvedAt,child.name AS child,
        teacher.name AS teacher,parent.name AS parent,(SELECT count(*) FROM voice_messages m WHERE m.conversation_id=c.id) AS count
        ${joins} AND ${who(user)}=? ORDER BY c.opened_at DESC LIMIT 60`).all(user.school,user.id);
    },
    start(user: User,student: string,teacher: string) {
      if (!teachers(user,student).some(row=>row.id===teacher)) return undefined;
      const id=randomUUID();
      db.prepare("INSERT OR IGNORE INTO conversations VALUES (?,?,?,?,?,?,NULL)").run(id,user.school,user.id,student,teacher,new Date().toISOString());
      return db.prepare("SELECT id FROM conversations WHERE parent_id=? AND student_id=? AND teacher_id=? AND resolved_at IS NULL")
        .get(user.id,student,teacher)?.id;
    },
    thread(user: User,id: string) {
      const conversation=get(user,id);
      if(!conversation)return undefined;
      const messages=db.prepare(`SELECT m.id,m.transcript,m.mime,m.sent_at AS sentAt,u.name AS sender,u.role
        FROM voice_messages m JOIN users u ON u.id=m.sender_id WHERE m.conversation_id=? ORDER BY m.sent_at DESC LIMIT 60`).all(id).reverse();
      return {...conversation,messages};
    },
    send(user: User,id: string,text: string,mime: string,audio: Uint8Array) {
      const thread=get(user,id);
      if (!thread || thread.resolvedAt) return undefined;
      const key=randomUUID();
      db.prepare("INSERT INTO voice_messages VALUES (?,?,?,?,?,?,?)").run(key,id,user.id,text,mime,audio,new Date().toISOString());
      return key;
    },
    audio(user: User,id: string) {
      const row=db.prepare("SELECT conversation_id,mime,audio FROM voice_messages WHERE id=?").get(id);
      if (!row || !get(user,String(row.conversation_id))) return undefined;
      return { mime:String(row.mime), bytes:row.audio as Uint8Array };
    },
    resolve(user: User,id: string) {
      if (!get(user,id)) return false;
      db.prepare("UPDATE conversations SET resolved_at=? WHERE id=? AND resolved_at IS NULL").run(new Date().toISOString(),id);
      return true;
    },
  };
}
