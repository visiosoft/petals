import { describe, expect, it } from "vitest";
import { isMapHost, resolveMapLink } from "../src/lib/maplink";

const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });

describe("map links", () => {
  it("allows only map hosts", () => {
    expect(isMapHost("maps.app.goo.gl")).toBe(true);
    expect(isMapHost("www.google.com")).toBe(true);
    expect(isMapHost("maps.apple.com")).toBe(true);
    expect(isMapHost("evil.example.com")).toBe(false);
    expect(isMapHost("google.com.evil.io")).toBe(false);
    expect(isMapHost("maps.google.com.evil.io")).toBe(false);
    expect(isMapHost("notgoogle.com")).toBe(false);
    expect(isMapHost("www.google.co.uk")).toBe(true);
  });

  it("follows a short link and returns each address", async () => {
    const calls: string[] = [];
    const fake = (async (url: string) => {
      calls.push(url);
      return url.includes("goo.gl") ? redirect("https://www.google.com/maps/place/X/@34.05,-118.24,17z") : new Response("ok", { status: 200 });
    }) as unknown as typeof fetch;
    const urls = await resolveMapLink("https://maps.app.goo.gl/abc", fake);
    expect(urls).toEqual(["https://maps.app.goo.gl/abc", "https://www.google.com/maps/place/X/@34.05,-118.24,17z"]);
    expect(calls).toHaveLength(2);
  });

  it("never fetches a redirect to another host", async () => {
    const calls: string[] = [];
    const fake = (async (url: string) => {
      calls.push(url);
      return redirect("https://internal.example.com/secret?x=1");
    }) as unknown as typeof fetch;
    const urls = await resolveMapLink("https://goo.gl/maps/abc", fake);
    expect(calls).toEqual(["https://goo.gl/maps/abc"]);
    expect(urls[1]).toBe("https://internal.example.com/secret?x=1");
  });

  it("rejects links that are not map links or not https", async () => {
    await expect(resolveMapLink("https://example.com/x")).rejects.toThrow();
    await expect(resolveMapLink("http://maps.app.goo.gl/x")).rejects.toThrow();
    await expect(resolveMapLink("not a url")).rejects.toThrow();
  });
});
