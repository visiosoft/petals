import { describe, expect, it } from "vitest";
import { parseLocationText } from "../src/geo";

describe("parseLocationText", () => {
  it("reads plain coordinates", () => {
    expect(parseLocationText("34.0522, -118.2437")).toEqual({ lat: 34.0522, lng: -118.2437 });
    expect(parseLocationText("34.0522,-118.2437")).toEqual({ lat: 34.0522, lng: -118.2437 });
    expect(parseLocationText("  34.0522 -118.2437 ")).toEqual({ lat: 34.0522, lng: -118.2437 });
  });
  it("reads degrees with letters", () => {
    expect(parseLocationText("34.0522° N, 118.2437° W")).toEqual({ lat: 34.0522, lng: -118.2437 });
    expect(parseLocationText("33.9 S 151.2 E")).toEqual({ lat: -33.9, lng: 151.2 });
  });
  it("reads Google Maps links", () => {
    expect(parseLocationText("https://www.google.com/maps/place/Home/@34.0522,-118.2437,17z/data=!3m1!4b1")).toEqual({ lat: 34.0522, lng: -118.2437 });
    expect(parseLocationText("https://maps.google.com/?q=34.0189,-118.4931&z=15")).toEqual({ lat: 34.0189, lng: -118.4931 });
    expect(parseLocationText("https://www.google.com/maps?q=34.0189%2C-118.4931")).toEqual({ lat: 34.0189, lng: -118.4931 });
    expect(parseLocationText("https://www.google.com/maps/search/?api=1&query=34.0189,-118.4931")).toEqual({ lat: 34.0189, lng: -118.4931 });
  });
  it("prefers the exact pin over the map centre", () => {
    expect(parseLocationText("https://www.google.com/maps/place/X/@34.05,-118.24,15z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d34.0611!4d-118.2501")).toEqual({ lat: 34.0611, lng: -118.2501 });
  });
  it("reads Apple Maps and geo links", () => {
    expect(parseLocationText("https://maps.apple.com/?ll=34.0522,-118.2437&q=Home")).toEqual({ lat: 34.0522, lng: -118.2437 });
    expect(parseLocationText("geo:34.0522,-118.2437")).toEqual({ lat: 34.0522, lng: -118.2437 });
  });
  it("finds a point inside a longer message", () => {
    expect(parseLocationText("Please come here 34.01892, -118.49311 thanks, gate code 4455")).toEqual({ lat: 34.01892, lng: -118.49311 });
  });
  it("swaps a longitude-first pair", () => {
    expect(parseLocationText("-118.2437, 34.0522")).toEqual({ lat: 34.0522, lng: -118.2437 });
  });
  it("rejects text without a point", () => {
    expect(parseLocationText("")).toBeNull();
    expect(parseLocationText("812 N Orange Dr, apt 4")).toBeNull();
    expect(parseLocationText("https://maps.app.goo.gl/AbCdEf123")).toBeNull();
    expect(parseLocationText("0, 0")).toBeNull();
    expect(parseLocationText("123.4567, 200.1234")).toBeNull();
  });
});
