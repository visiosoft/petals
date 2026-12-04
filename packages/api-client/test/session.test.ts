import assert from "node:assert/strict";
import { test } from "node:test";
import { createSessionRefresher, tokenForRetry } from "../src/session.ts";

/** A server that, like ours, accepts each refresh token once and ends the sign-in on reuse. */
function fakeAuth() {
  let current: string | null = "t0";
  let n = 0;
  const sent: string[] = [];
  const storage = { token: "t0" as string | null };
  const exchange = async (token: string) => {
    sent.push(token);
    await new Promise((r) => setTimeout(r, 5));
    if (token !== current) {
      current = null;
      throw Object.assign(new Error("Sign in again"), { status: 401 });
    }
    current = `t${++n}`;
    return { user: {} as never, tokens: { accessToken: `a${n}`, accessTokenExpiresAt: "", refreshToken: current } };
  };
  const tab = (call = exchange) =>
    createSessionRefresher({
      lockName: "test",
      readToken: async () => storage.token,
      exchange: call,
      save: async (s) => void (storage.token = s.tokens.refreshToken!),
      clear: async () => void (storage.token = null),
    });
  return { storage, sent, tab };
}

test("app launch and a 401 retry share one refresh", async () => {
  const auth = fakeAuth();
  const refresh = auth.tab();
  const [a, b] = await Promise.all([refresh(), refresh()]);
  assert.deepEqual(auth.sent, ["t0"]);
  assert.equal(a.status, "signedIn");
  assert.equal(b, a);
  assert.equal(auth.storage.token, "t1");
});

test("a later refresh sends the new token", async () => {
  const auth = fakeAuth();
  const refresh = auth.tab();
  await refresh();
  await refresh();
  assert.deepEqual(auth.sent, ["t0", "t1"]);
});

test("two browser tabs take turns", { skip: !globalThis.navigator?.locks && "this Node has no Web Locks" }, async () => {
  const auth = fakeAuth();
  const results = await Promise.all([auth.tab()(), auth.tab()()]);
  assert.deepEqual(auth.sent, ["t0", "t1"]);
  assert.deepEqual(results.map((r) => r.status), ["signedIn", "signedIn"]);
});

test("a rejected token is cleared", async () => {
  const auth = fakeAuth();
  auth.storage.token = "stale";
  assert.equal((await auth.tab()()).status, "signedOut");
  assert.equal(auth.storage.token, null);
});

for (const status of [0, 429, 500]) {
  test(`the token is kept when the server answers ${status}`, async () => {
    const auth = fakeAuth();
    const refresh = auth.tab(async () => {
      throw Object.assign(new Error("unavailable"), { status });
    });
    assert.equal((await refresh()).status, "failed");
    assert.equal(auth.storage.token, "t0");
  });
}

test("nothing stored means signed out without calling the server", async () => {
  const auth = fakeAuth();
  auth.storage.token = null;
  assert.equal((await auth.tab()()).status, "signedOut");
  assert.deepEqual(auth.sent, []);
});

test("a 401 for a request sent before the new token arrived does not refresh again", async () => {
  let refreshes = 0;
  const refresh = async () => (refreshes++, "a2");
  assert.equal(await tokenForRetry(null, () => "a1", refresh), "a1");
  assert.equal(refreshes, 0);
  assert.equal(await tokenForRetry("a1", () => "a1", refresh), "a2");
  assert.equal(await tokenForRetry(null, () => null, refresh), "a2");
  assert.equal(refreshes, 2);
});
