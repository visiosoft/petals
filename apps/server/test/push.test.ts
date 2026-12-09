import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { pino } from "pino";
import { FcmPushSender, RoutingPushSender, parseServiceAccount, type PushSender } from "../src/lib/push";
import { loadConfig } from "../src/config";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const account = { project_id: "petals-test", client_email: "push@petals-test.iam.gserviceaccount.com", private_key: privateKey };
const logger = pino({ level: "silent" });

describe("push through Firebase", () => {
  it("signs in once and sends each message with string data", async () => {
    const calls: { url: string; body: string }[] = [];
    const fetchImpl = (async (url: string, init: { body: unknown }) => {
      calls.push({ url, body: String(init.body) });
      return url.includes("oauth2") ? Response.json({ access_token: "tok", expires_in: 3600 }) : Response.json({ name: "ok" });
    }) as unknown as typeof fetch;
    const sender = new FcmPushSender(logger, account, fetchImpl);
    await sender.send([{ to: "device-1", title: "Job", body: "New offer", data: { bookingId: "b1", n: 2 } }]);
    await sender.send([{ to: "device-2", title: "Job", body: "Again" }]);
    expect(calls.filter((c) => c.url.includes("oauth2"))).toHaveLength(1);
    const first = JSON.parse(calls.find((c) => c.url.includes("messages:send"))!.body).message;
    expect(first).toMatchObject({ token: "device-1", notification: { title: "Job" }, data: { bookingId: "b1", n: "2" } });
    expect(calls.find((c) => c.url.includes("messages:send"))!.url).toContain("/projects/petals-test/");
  });

  it("sends Expo tokens to Expo and everything else to Firebase", async () => {
    const seen = { expo: [] as string[], fcm: [] as string[] };
    const mk = (k: "expo" | "fcm"): PushSender => ({ name: k, send: async (m) => void seen[k].push(...m.map((x) => x.to)) });
    await new RoutingPushSender(mk("expo"), mk("fcm")).send([{ to: "ExponentPushToken[abc]", title: "t", body: "b" }, { to: "fcm-device-token", title: "t", body: "b" }]);
    expect(seen).toEqual({ expo: ["ExponentPushToken[abc]"], fcm: ["fcm-device-token"] });
  });

  it("needs the key when Firebase push is switched on, and reads base64", () => {
    expect(() => loadConfig({ NODE_ENV: "test", PUSH_PROVIDER: "fcm" })).toThrow(/FCM_SERVICE_ACCOUNT/);
    expect(parseServiceAccount(Buffer.from(JSON.stringify(account)).toString("base64")).project_id).toBe("petals-test");
    expect(() => parseServiceAccount("{}")).toThrow();
  });
});
