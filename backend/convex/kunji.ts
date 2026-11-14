import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalQuery, type QueryCtx } from "./_generated/server";
import { findKunjiUser, type KunjiTool } from "./lib/kunji";
import { byOrder } from "./lib/order";

// Parkha's tools for kunji (kunji SPEC.md → App contract). All read-only: each runs
// as the user kunji named and only sees that user's data. Secrets never go out:
// auth credentials and sensitive header values are redacted, and environment
// variables are listed by name only (values are never returned).

const REDACTED = "(hidden)";
const SENSITIVE_HEADER = /^(authorization|proxy-authorization|cookie|set-cookie|x-api-key|api-key|x-auth-token|x-access-token)$|token|secret|password/i;

export const access = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, { email }) => await findKunjiUser(ctx, email),
});

async function workspacesOf(ctx: QueryCtx, userId: Id<"users">) {
  return await ctx.db.query("workspaces").withIndex("by_user", (q) => q.eq("userId", userId)).collect();
}

/** The workspace by name (case-insensitive); with no name, the only one. Throws a message the user can act on. */
async function findWorkspace(ctx: QueryCtx, userId: Id<"users">, name: string | undefined): Promise<Doc<"workspaces">> {
  const all = await workspacesOf(ctx, userId);
  if (all.length === 0) throw new ConvexError("No workspaces in Parkha yet.");
  const key = name?.trim().toLowerCase();
  if (!key) {
    if (all.length === 1) return all[0];
    throw new ConvexError(`Which workspace? One of: ${all.map((w) => w.name).join(", ")}.`);
  }
  const hits = all.filter((w) => w.name.trim().toLowerCase() === key);
  if (hits.length === 1) return hits[0];
  throw new ConvexError(`No workspace "${name}" in Parkha. Use list_workspaces to see the names.`);
}

export const listWorkspaces = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const all = await workspacesOf(ctx, userId);
    return Promise.all(
      all.map(async (w) => {
        const count = async (table: "folders" | "requests" | "environments") =>
          (await ctx.db.query(table).withIndex("by_workspace", (q) => q.eq("workspaceId", w._id)).collect()).length;
        return { name: w.name, folders: await count("folders"), requests: await count("requests"), environments: await count("environments") };
      }),
    );
  },
});

export const listRequests = internalQuery({
  args: { userId: v.id("users"), workspace: v.optional(v.string()), folder: v.optional(v.string()) },
  handler: async (ctx, { userId, workspace, folder }) => {
    const w = await findWorkspace(ctx, userId, workspace);
    const folders = (await ctx.db.query("folders").withIndex("by_workspace", (q) => q.eq("workspaceId", w._id)).collect()).sort(byOrder);
    const requests = (await ctx.db.query("requests").withIndex("by_workspace", (q) => q.eq("workspaceId", w._id)).collect()).sort(byOrder);
    const names = new Map(folders.map((f) => [f._id, f.name]));
    let rows = requests.map((r) => ({ name: r.name, method: r.method, url: r.url, folder: r.folderId ? (names.get(r.folderId) ?? null) : null }));
    if (folder) {
      const key = folder.trim().toLowerCase();
      rows = rows.filter((r) => r.folder?.trim().toLowerCase() === key);
    }
    return { workspace: w.name, folders: folders.map((f) => f.name), requests: rows };
  },
});

export const getRequest = internalQuery({
  args: { userId: v.id("users"), workspace: v.optional(v.string()), request: v.string() },
  handler: async (ctx, { userId, workspace, request }) => {
    const w = await findWorkspace(ctx, userId, workspace);
    const all = await ctx.db.query("requests").withIndex("by_workspace", (q) => q.eq("workspaceId", w._id)).collect();
    const key = request.trim().toLowerCase();
    const hits = all.filter((r) => r.name.trim().toLowerCase() === key);
    if (hits.length === 0) throw new ConvexError(`No request "${request}" in ${w.name}. Use list_requests to see the names.`);
    if (hits.length > 1) throw new ConvexError(`${hits.length} requests are named "${request}" in ${w.name}; rename one first.`);
    const r = hits[0];
    const folder = r.folderId ? await ctx.db.get(r.folderId) : null;
    return {
      workspace: w.name,
      folder: folder?.name ?? null,
      name: r.name,
      method: r.method,
      url: r.url,
      params: r.params.map((p) => ({ name: p.key, value: p.value, enabled: p.enabled })),
      headers: r.headers.map((h) => ({ name: h.key, value: SENSITIVE_HEADER.test(h.key) ? REDACTED : h.value, enabled: h.enabled })),
      body: r.body.type === "none" ? null : r.body.type === "form" ? { type: "form", fields: r.body.form.map((p) => ({ name: p.key, value: p.value, enabled: p.enabled })) } : { type: r.body.type, text: r.body.text },
      // Only the kind of auth: the token or password is never returned.
      auth: r.auth.type,
    };
  },
});

export const listEnvironments = internalQuery({
  args: { userId: v.id("users"), workspace: v.optional(v.string()) },
  handler: async (ctx, { userId, workspace }) => {
    const w = await findWorkspace(ctx, userId, workspace);
    const envs = await ctx.db.query("environments").withIndex("by_workspace", (q) => q.eq("workspaceId", w._id)).collect();
    return {
      workspace: w.name,
      environments: envs.map((e) => ({ name: e.name, variables: e.vars.map((x) => ({ name: x.key, localOnly: x.local })) })),
      note: "Variable values are not shown.",
    };
  },
});

export const recentHistory = internalQuery({
  args: { userId: v.id("users"), workspace: v.optional(v.string()), limit: v.number() },
  handler: async (ctx, { userId, workspace, limit }) => {
    const w = await findWorkspace(ctx, userId, workspace);
    const rows = await ctx.db.query("history").withIndex("by_workspace_sentAt", (q) => q.eq("workspaceId", w._id)).order("desc").take(limit);
    return {
      workspace: w.name,
      sends: rows.map((h) => ({
        method: h.method,
        url: h.url,
        status: h.status === 0 ? "failed" : h.status,
        durationMs: h.durationMs,
        sizeBytes: h.size,
        at: new Date(h.sentAt).toISOString(),
      })),
    };
  },
});

const WORKSPACE = { type: "string", description: "The workspace's name (from list_workspaces). Optional when there is only one." } as const;

export const tools: KunjiTool[] = [
  {
    name: "list_workspaces",
    description: "List the user's Parkha (API client) workspaces with how many folders, requests and environments each has.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: async (ctx, userId) => await ctx.runQuery(internal.kunji.listWorkspaces, { userId }),
  },
  {
    name: "list_requests",
    description: "List the saved API requests in a Parkha workspace (name, method, URL, folder), in sidebar order. Optionally only one folder.",
    inputSchema: {
      type: "object",
      properties: { workspace: WORKSPACE, folder: { type: "string", description: "Only this folder's requests." } },
      additionalProperties: false,
    },
    handler: async (ctx, userId, input) =>
      await ctx.runQuery(internal.kunji.listRequests, {
        userId,
        workspace: input.workspace === undefined ? undefined : String(input.workspace),
        folder: input.folder === undefined ? undefined : String(input.folder),
      }),
  },
  {
    name: "get_request",
    description:
      "One saved Parkha request in full: method, URL, query params, headers, body and the kind of auth. Credentials are never returned: auth tokens and passwords, and the values of sensitive headers such as Authorization, are hidden.",
    inputSchema: {
      type: "object",
      properties: { workspace: WORKSPACE, request: { type: "string", description: "The request's name (from list_requests)." } },
      required: ["request"],
      additionalProperties: false,
    },
    handler: async (ctx, userId, input) =>
      await ctx.runQuery(internal.kunji.getRequest, {
        userId,
        workspace: input.workspace === undefined ? undefined : String(input.workspace),
        request: String(input.request),
      }),
  },
  {
    name: "list_environments",
    description: "List a Parkha workspace's environments and the names of their variables, and which are local-only. Variable values are never returned.",
    inputSchema: { type: "object", properties: { workspace: WORKSPACE }, additionalProperties: false },
    handler: async (ctx, userId, input) =>
      await ctx.runQuery(internal.kunji.listEnvironments, { userId, workspace: input.workspace === undefined ? undefined : String(input.workspace) }),
  },
  {
    name: "recent_history",
    description: "The most recent requests sent from a Parkha workspace: method, URL as typed (variables unfilled), status, time and size. No request or response bodies.",
    inputSchema: {
      type: "object",
      properties: { workspace: WORKSPACE, limit: { type: "integer", description: "How many (default 20, max 100)." } },
      additionalProperties: false,
    },
    handler: async (ctx, userId, input) =>
      await ctx.runQuery(internal.kunji.recentHistory, {
        userId,
        workspace: input.workspace === undefined ? undefined : String(input.workspace),
        limit: Math.min(Math.max(Number(input.limit ?? 20), 1), 100),
      }),
  },
];
