import { describe, expect, it } from "vitest";
import { fromCurl, toCurl } from "./curl";
import { prepare } from "./prepare";
import { emptyDraft } from "./types";
import { missingVars, renderVars } from "./vars";

describe("vars", () => {
  it("fills known names and leaves unknown ones", () => {
    expect(renderVars("{{host}}/a/{{ id }}/{{nope}}", { host: "https://x.io", id: "7" })).toBe("https://x.io/a/7/{{nope}}");
    expect(missingVars("{{a}} {{b}}", { a: "1" })).toEqual(["b"]);
  });
});

describe("prepare", () => {
  it("builds url, query, auth and content type", () => {
    const d = emptyDraft();
    d.method = "POST";
    d.url = "{{host}}/items?x=1#top";
    d.params = [{ key: "q", value: "a b", enabled: true }, { key: "off", value: "1", enabled: false }];
    d.auth = { type: "bearer", token: "{{tok}}", username: "", password: "" };
    d.body = { type: "json", text: '{"n":"{{tok}}"}', form: [] };
    const r = prepare(d, { host: "https://x.io", tok: "abc" });
    expect(r.url).toBe("https://x.io/items?x=1&q=a%20b#top");
    expect(r.headers).toContainEqual({ key: "Authorization", value: "Bearer abc" });
    expect(r.headers).toContainEqual({ key: "Content-Type", value: "application/json" });
    expect(r.body).toBe('{"n":"abc"}');
  });
  it("encodes basic auth and keeps an explicit Authorization header", () => {
    const d = emptyDraft();
    d.url = "https://x.io";
    d.auth = { type: "basic", token: "", username: "u", password: "p" };
    expect(prepare(d, {}).headers).toContainEqual({ key: "Authorization", value: "Basic dTpw" });
    d.headers = [{ key: "authorization", value: "mine", enabled: true }];
    expect(prepare(d, {}).headers.filter((h) => h.key.toLowerCase() === "authorization")).toHaveLength(1);
  });
});

describe("curl", () => {
  it("round-trips", () => {
    const cmd = `curl -X PUT 'https://x.io/a?b=1' -H 'X-A: it'\\''s' --data-raw '{"k":1}'`;
    const d = fromCurl(cmd)!;
    expect(d.method).toBe("PUT");
    expect(d.url).toBe("https://x.io/a?b=1");
    expect(d.headers[0]).toEqual({ key: "X-A", value: "it's", enabled: true });
    expect(d.body).toMatchObject({ type: "json", text: '{"k":1}' });
    expect(fromCurl(toCurl(prepare(d, {})))!.url).toBe(d.url);
  });
  it("defaults to POST with data and rejects non-curl", () => {
    expect(fromCurl("curl https://x.io -d a=1")!.method).toBe("POST");
    expect(fromCurl("wget https://x.io")).toBeNull();
    expect(fromCurl("curl -H 'A: b'")).toBeNull();
  });
});
