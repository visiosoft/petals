import { describe, expect, it } from "vitest";
import request from "supertest";
import { lastCode } from "./helpers";
import { setup, signIn } from "./flows.helpers";

describe("public legal pages", () => {
  it("serves the privacy policy and deletes an account by texted code", async () => {
    const t = await setup();
    const policy = await request(t.app).get("/privacy").expect(200);
    expect(policy.text).toContain("including in the background");

    await signIn(t, "customer");
    const user = (await t.ctx.db.query.users.findFirst({ where: (u, { eq }) => eq(u.role, "customer") }))!;
    t.clock.now = new Date(t.clock.now.getTime() + 120_000);
    const form = (path: string, body: object) => request(t.app).post(path).type("form").send(body);
    await form("/delete-account", { role: "customer", phone: user.phone }).expect(200);
    const code = lastCode(t.ctx.sms);
    await form("/delete-account/confirm", { role: "customer", phone: user.phone, code: code === "000000" ? "111111" : "000000" }).expect(400);
    const done = await form("/delete-account/confirm", { role: "customer", phone: user.phone, code }).expect(200);
    expect(done.text).toContain("Account deleted");
    expect((await t.ctx.db.query.users.findFirst({ where: (u, { eq }) => eq(u.id, user.id) }))!.phone).toBeNull();

    await form("/delete-account", { role: "partner", phone: "(310) 555-0177" }).expect(200);
    const none = await form("/delete-account/confirm", { role: "partner", phone: "(310) 555-0177", code: lastCode(t.ctx.sms) }).expect(200);
    expect(none.text).toContain("No account found");
    await t.handle.close();
  });
});
