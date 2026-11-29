import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/server.ts";
import { makeSegments, retrieve, validateReply } from "../src/learning.ts";

test("segments are stable and fabricated or mismatched citations are rejected", () => {
  const text = "Condensation happens when water vapour cools and turns into liquid droplets.";
  const segments = makeSegments(text);
  assert.deepEqual(makeSegments(text), segments);
  assert.deepEqual(retrieve(segments, "What is condensation?"), segments);
  assert.deepEqual(retrieve(segments, "Who invented telephones?"), []);
  const answer = { covered: true, answer: "Cooling vapour forms droplets." };
  for (const citation of [
    { id: "made-up", quote: text },
    { id: segments[0].id, quote: "A quote absent from the transcript." },
  ]) {
    assert.equal(validateReply({ ...answer, citations: [citation] }, segments).source, "insufficient");
  }
  assert.deepEqual(validateReply({ ...answer, citations: [{ id: segments[0].id, quote: text }] }, segments).evidence, segments);
});

test("key-free HTTP routes persist lessons and question history across reopening", async () => {
  await mkdir("artifacts", { recursive: true });
  const temporary = await mkdtemp(join("artifacts", "db-test-"));
  const path = join(temporary, "test.sqlite");
  let server = createApp(path, { demo: true });
  async function start() {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  async function close() {
    if (!server.listening) return;
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  let base = await start();
  let cookie = "";
  async function login(id: string, password = "Demo1234") {
    const result = await fetch(base + "/api/login", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, password }) });
    cookie = result.headers.get("set-cookie")?.split(";")[0] ?? "";
    return result;
  }
  async function call(route: string, method = "GET", data?: unknown, origin?: string) {
    return fetch(base + route, { method, headers: { cookie, ...(origin ? { origin } : {}),
      ...(data ? { "content-type": "application/json" } : {}) }, ...(data ? { body: JSON.stringify(data) } : {}) });
  }
  try {
    assert.equal((await call("/")).status, 200);
    assert.equal((await call("/api/lessons")).status, 401);
    assert.equal((await login("TCH1001","incorrect")).status, 401);
    for (const [id, role] of [["STU1001","student"],["PAR1001","parent"],["EDO1001","officer"],["TCH1001","teacher"]]) {
      const logged = await login(id);
      assert.match(logged.headers.get("set-cookie")!, /HttpOnly; SameSite=Strict/);
      assert.equal((await logged.json()).role, role);
    }
    assert.equal((await (await call("/api/status")).json()).mode, "demo");
    assert.equal((await call("/.env.local")).status, 404);
    assert.equal((await call("/api/transcriptions", "POST")).status, 503);
    const draftInput = { title: "Water and clouds", classLevel: "Class 6", subject: "Science",
      transcript: "Condensation forms droplets when water vapour cools. These droplets make up clouds." };
    assert.equal((await call("/api/drafts", "POST", draftInput, "https://other.example")).status, 403);
    assert.equal((await call("/api/drafts", "POST", { ...draftInput, subject: "Invalid" })).status, 400);
    const response = await call("/api/drafts", "POST", draftInput);
    assert.equal(response.status, 201);
    const draft = await response.json();
    const draftRoute = `/api/drafts/${draft.id}`;
    const lessonRoute = `/api/lessons/${draft.id}`;
    assert.equal((await call(lessonRoute)).status, 404);
    const update = await call(draftRoute, "PUT", { ...draftInput, revision: draft.revision });
    const edited = await update.json();
    assert.equal(update.status, 200);
    assert.equal((await call(draftRoute + "/publish", "POST", { revision: draft.revision })).status, 409);
    assert.equal((await call(draftRoute + "/summary", "POST", { revision: edited.revision })).status, 503);
    assert.equal((await call(draftRoute + "/publish", "POST", { revision: edited.revision })).status, 200);
    assert.equal((await login("STU1001")).status, 200);
    assert.equal((await call(draftRoute)).status, 403);
    assert.equal((await call("/api/lessons/sample-water")).status, 404);
    const result = await call(lessonRoute + "/questions", "POST", { question: "What is condensation?" });
    assert.equal(result.status, 201);
    const reply = await result.json();
    assert.equal(reply.source, "retrieval");
    assert.ok(reply.evidence[0].text.includes("Condensation"));
    assert.equal((await call(`/api/questions/${reply.id}/audio`, "POST")).status, 404);
    const unknown = await (await call(lessonRoute + "/questions", "POST", { question: "Who invented telephones?" })).json();
    assert.equal(unknown.source, "insufficient");
    await close();
    server = createApp(path, { demo: true });
    base = await start();
    assert.equal((await (await call(lessonRoute)).json()).transcript, draftInput.transcript);
    assert.equal((await (await call(lessonRoute + "/questions")).json()).length, 2);
    assert.equal((await call("/api/logout","POST")).status, 200);
    assert.equal((await call(lessonRoute)).status, 401);
  } finally {
    await close();
    await rm(temporary, { recursive: true, force: true });
  }
});
