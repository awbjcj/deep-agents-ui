import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SKILL_LIMITS } from "../src/lib/skill-drafts.ts";
import { loadSkillCatalog, SkillsApiError } from "../src/lib/skills.ts";

const catalog = {
  entries: [],
  library_revision: 1,
  system_revision: "s1",
  limits: DEFAULT_SKILL_LIMITS,
};
const ok = () => Response.json(catalog);
const status = (code) => () =>
  Response.json({ detail: "Catalog unavailable" }, { status: code });
const offline = () => {
  throw new TypeError("Failed to fetch");
};

/** Serve one scripted reply per request, repeating the last one. */
function serve(t, ...replies) {
  const calls = { count: 0 };
  t.mock.method(globalThis, "fetch", async () =>
    replies[Math.min(calls.count++, replies.length - 1)]()
  );
  return calls;
}

test("a transient catalog failure is retried before it is reported", async (t) => {
  const calls = serve(t, offline, status(503), ok);
  const result = await loadSkillCatalog(new AbortController().signal, [0, 0]);
  assert.equal(result.library_revision, 1);
  assert.equal(calls.count, 3);
});

test("a persistent failure is reported after the bounded retries", async (t) => {
  const calls = serve(t, status(503));
  await assert.rejects(
    loadSkillCatalog(new AbortController().signal, [0, 0]),
    (error) => error instanceof SkillsApiError && error.status === 503
  );
  assert.equal(calls.count, 3);
});

test("rejected requests and invalid responses are not retried", async (t) => {
  for (const reply of [
    status(401),
    status(403),
    () => Response.json({ entries: "bad" }),
  ]) {
    const calls = serve(t, reply);
    await assert.rejects(
      loadSkillCatalog(new AbortController().signal, [0, 0]),
      SkillsApiError
    );
    assert.equal(calls.count, 1);
    t.mock.restoreAll();
  }
});

test("aborting while waiting stops further requests", async (t) => {
  const calls = serve(t, offline);
  const controller = new AbortController();
  const load = loadSkillCatalog(controller.signal, [60_000]);
  setTimeout(() => controller.abort(), 5);
  await assert.rejects(load);
  assert.equal(calls.count, 1);
});
