import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { User } from "./access.ts";
import { isMessageLanguage, type MessageLanguage, type TranscriptLanguage } from "./message-translation.ts";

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
    CREATE TABLE IF NOT EXISTS message_languages (
      message_id TEXT PRIMARY KEY REFERENCES voice_messages(id),
      language TEXT NOT NULL CHECK (language IN ('te','hi','mixed'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS message_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id),
      language TEXT NOT NULL CHECK (language IN ('en','te','hi'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS message_translations (
      message_id TEXT NOT NULL REFERENCES voice_messages(id),
      language TEXT NOT NULL CHECK (language IN ('en','te','hi')),
      translated_text TEXT NOT NULL, audio BLOB,
      PRIMARY KEY (message_id,language)
    ) STRICT;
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
  function message(user: User, id: string) {
    const row = db.prepare(`SELECT m.conversation_id,m.transcript,COALESCE(l.language,'en') AS language
      FROM voice_messages m LEFT JOIN message_languages l ON l.message_id=m.id WHERE m.id=?`).get(id);
    if (!row || !get(user, String(row.conversation_id))) return undefined;
    return { transcript: String(row.transcript), language: row.language as TranscriptLanguage };
  }
  return {
    teachers,
    get,
    message,
    preferredLanguage(user: User) {
      const saved = db.prepare("SELECT language FROM message_preferences WHERE user_id=?").get(user.id)?.language;
      return isMessageLanguage(saved) ? saved : "en";
    },
    savePreference(user: User, language: MessageLanguage) {
      db.prepare(`INSERT INTO message_preferences (user_id,language) VALUES (?,?)
        ON CONFLICT(user_id) DO UPDATE SET language=excluded.language`).run(user.id, language);
    },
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
      const messages=db.prepare(`SELECT m.id,m.transcript,m.mime,COALESCE(l.language,'en') AS language,m.sent_at AS sentAt,u.name AS sender,u.role
        FROM voice_messages m JOIN users u ON u.id=m.sender_id LEFT JOIN message_languages l ON l.message_id=m.id
        WHERE m.conversation_id=? ORDER BY m.sent_at DESC LIMIT 60`).all(id).reverse();
      const languages = db.prepare(`SELECT language FROM message_translations WHERE message_id=?`);
      return {...conversation, messages: messages.map(row => ({ ...row, translations: languages.all(String(row.id)).map(item => item.language) }))};
    },
    send(user: User,id: string,text: string,mime: string,audio: Uint8Array,language: TranscriptLanguage) {
      const key=randomUUID();
      db.exec("BEGIN IMMEDIATE");
      try {
        const thread=get(user,id);
        if (!thread || thread.resolvedAt) {
          db.exec("ROLLBACK");
          return undefined;
        }
        db.prepare("INSERT INTO voice_messages VALUES (?,?,?,?,?,?,?)").run(key,id,user.id,text,mime,audio,new Date().toISOString());
        if (language !== "en") db.prepare("INSERT INTO message_languages VALUES (?,?)").run(key,language);
        db.exec("COMMIT");
        return key;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    audio(user: User,id: string) {
      const row=db.prepare("SELECT conversation_id,mime,audio FROM voice_messages WHERE id=?").get(id);
      if (!row || !get(user,String(row.conversation_id))) return undefined;
      return { mime:String(row.mime), bytes:row.audio as Uint8Array };
    },
    translation(id: string, language: MessageLanguage) {
      const row = db.prepare(`SELECT translated_text AS text,audio IS NOT NULL AS hasAudio
        FROM message_translations WHERE message_id=? AND language=?`).get(id, language);
      return row && { text: String(row.text), hasAudio: row.hasAudio === 1 };
    },
    saveTranslation(id: string, language: MessageLanguage, text: string) {
      db.prepare("INSERT OR IGNORE INTO message_translations (message_id,language,translated_text) VALUES (?,?,?)").run(id, language, text);
    },
    translationAudio(id: string, language: MessageLanguage) {
      const row = db.prepare("SELECT audio FROM message_translations WHERE message_id=? AND language=?").get(id, language);
      return row?.audio instanceof Uint8Array ? row.audio : undefined;
    },
    saveTranslationAudio(id: string, language: MessageLanguage, audio: Uint8Array) {
      db.prepare("UPDATE message_translations SET audio=? WHERE message_id=? AND language=? AND audio IS NULL").run(audio,id,language);
    },
    resolve(user: User,id: string) {
      if (!get(user,id)) return false;
      db.prepare("UPDATE conversations SET resolved_at=? WHERE id=? AND resolved_at IS NULL").run(new Date().toISOString(),id);
      return true;
    },
  };
}
