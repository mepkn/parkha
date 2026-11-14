/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { beforeEach, describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const draft = {
  name: "List users",
  method: "GET" as const,
  url: "{{host}}/users",
  params: [],
  headers: [],
  body: { type: "none" as const, text: "", form: [] },
  auth: { type: "none" as const, token: "", username: "", password: "" },
};

beforeEach(() => {
  process.env.ALLOWED_EMAILS = "a@x.io";
});

async function setup() {
  const t = convexTest(schema, modules);
  const [a, b, outsider] = await t.run(async (ctx) => [
    await ctx.db.insert("users", { email: "a@x.io" }),
    await ctx.db.insert("users", { email: "a@x.io" }),
    await ctx.db.insert("users", { email: "nope@x.io" }),
  ]);
  const as = (id: typeof a) => t.withIdentity({ subject: `${id}|session` });
  return { t, a: as(a), b: as(b), outsider: as(outsider) };
}

describe("workspaces", () => {
  it("round-trips a workspace and scrubs local variable values", async () => {
    const { a } = await setup();
    const ws = await a.mutation(api.workspaces.create, { name: "Main" });
    const folder = await a.mutation(api.folders.create, { workspaceId: ws, name: "Users" });
    await a.mutation(api.requests.create, { workspaceId: ws, folderId: folder, ...draft });
    await a.mutation(api.environments.create, {
      workspaceId: ws,
      name: "Dev",
      vars: [
        { key: "host", value: "https://dev.x.io", local: false },
        { key: "token", value: "super-secret", local: true },
      ],
    });
    const data = await a.query(api.workspaces.get, { id: ws });
    expect(data?.requests).toHaveLength(1);
    expect(data?.folders).toHaveLength(1);
    expect(data?.environments[0].vars).toEqual([
      { key: "host", value: "https://dev.x.io", local: false },
      { key: "token", value: "", local: true },
    ]);
  });

  it("hides one user's workspace from another and from non-allowlisted users", async () => {
    const { a, b, outsider } = await setup();
    const ws = await a.mutation(api.workspaces.create, { name: "Mine" });
    expect(await b.query(api.workspaces.get, { id: ws })).toBeNull();
    expect(await outsider.query(api.workspaces.list, {})).toEqual([]);
    await expect(b.mutation(api.requests.create, { workspaceId: ws, ...draft })).rejects.toThrow("Workspace not found.");
    await expect(outsider.mutation(api.workspaces.create, { name: "x" })).rejects.toThrow("Not signed in.");
  });

  it("logs browser sends with credentials stripped and keeps only the newest 100", async () => {
    const { a, b } = await setup();
    const ws = await a.mutation(api.workspaces.create, { name: "H" });
    await a.mutation(api.history.log, { workspaceId: ws, method: "GET", url: "https://u:p@x.io/a", status: 200, durationMs: 5, size: 1 });
    expect((await a.query(api.history.list, { workspaceId: ws }))[0].url).toBe("https://x.io/a");
    for (let i = 0; i < 105; i++) {
      await a.mutation(api.history.log, { workspaceId: ws, method: "GET", url: `{{host}}/${i}`, status: 200, durationMs: 1, size: 1 });
    }
    expect(await a.query(api.history.list, { workspaceId: ws })).toHaveLength(100);
    await b.mutation(api.history.log, { workspaceId: ws, method: "GET", url: "x", status: 1, durationMs: 1, size: 1 });
    expect(await b.query(api.history.list, { workspaceId: ws })).toHaveLength(0);
  });

  it("renames, moves and reorders", async () => {
    const { a, b } = await setup();
    const ws = await a.mutation(api.workspaces.create, { name: "O" });
    const f1 = await a.mutation(api.folders.create, { workspaceId: ws, name: "One" });
    const f2 = await a.mutation(api.folders.create, { workspaceId: ws, name: "Two" });
    const r1 = await a.mutation(api.requests.create, { workspaceId: ws, folderId: f1, ...draft, name: "r1" });
    const r2 = await a.mutation(api.requests.create, { workspaceId: ws, folderId: f1, ...draft, name: "r2" });
    const r3 = await a.mutation(api.requests.create, { workspaceId: ws, ...draft, name: "r3" });

    await a.mutation(api.requests.rename, { id: r1, name: "  renamed  " });
    await a.mutation(api.requests.move, { id: r3, folderId: f1, index: 1 });
    await a.mutation(api.requests.move, { id: r2, folderId: null, index: 0 });
    await a.mutation(api.folders.reorder, { workspaceId: ws, ids: [f2, f1] });

    const data = (await a.query(api.workspaces.get, { id: ws }))!;
    const inFolder = (id: typeof f1 | undefined) =>
      data.requests.filter((r) => r.folderId === id).sort((x, y) => (x.order ?? 99) - (y.order ?? 99)).map((r) => r.name);
    expect(inFolder(f1)).toEqual(["renamed", "r3"]);
    expect(inFolder(undefined)).toEqual(["r2"]);
    expect(data.folders.sort((x, y) => (x.order ?? 99) - (y.order ?? 99)).map((f) => f.name)).toEqual(["Two", "One"]);

    await expect(b.mutation(api.requests.move, { id: r1, folderId: null, index: 0 })).rejects.toThrow("Request not found.");
    await expect(a.mutation(api.requests.move, { id: r1, folderId: null, index: 0 })).resolves.toBeNull();
  });

  it("deletes everything in a workspace with it", async () => {
    const { t, a } = await setup();
    const ws = await a.mutation(api.workspaces.create, { name: "Gone" });
    await a.mutation(api.requests.create, { workspaceId: ws, ...draft });
    await a.mutation(api.workspaces.remove, { id: ws });
    const left = await t.run(async (ctx) => (await ctx.db.query("requests").collect()).length);
    expect(left).toBe(0);
  });
});
