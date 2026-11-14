import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { currentUserId, requireUserId } from "./lib/access";

const KEEP = 100;

export const list = query({
  args: { workspaceId: v.id("workspaces") },
  handler: async (ctx, { workspaceId }) => {
    const userId = await currentUserId(ctx);
    if (userId === null) return [];
    const rows = await ctx.db
      .query("history")
      .withIndex("by_workspace_sentAt", (q) => q.eq("workspaceId", workspaceId))
      .order("desc")
      .take(KEEP);
    return rows.filter((r) => r.userId === userId);
  },
});

type Entry = {
  userId: Id<"users">;
  workspaceId: Id<"workspaces">;
  method: string;
  url: string;
  status: number;
  durationMs: number;
  size: number;
};

/** Records a send and drops everything beyond the newest KEEP entries. */
async function insertEntry(ctx: MutationCtx, args: Entry) {
  const workspace = await ctx.db.get(args.workspaceId);
  if (workspace === null || workspace.userId !== args.userId) return;
  // Never keep credentials that were put in the URL.
  let url = args.url;
  try {
    const u = new URL(url);
    u.username = "";
    u.password = "";
    url = u.toString();
  } catch {
    /* keep as typed (for example, it has {{variables}} in the host) */
  }
  await ctx.db.insert("history", { ...args, url: url.slice(0, 2000), sentAt: Date.now() });
  const old = await ctx.db
    .query("history")
    .withIndex("by_workspace_sentAt", (q) => q.eq("workspaceId", args.workspaceId))
    .order("desc")
    .collect();
  for (const row of old.slice(KEEP)) await ctx.db.delete(row._id);
}

const entryArgs = {
  workspaceId: v.id("workspaces"),
  method: v.string(),
  url: v.string(),
  status: v.number(),
  durationMs: v.number(),
  size: v.number(),
};

/** Used by the send action (cloud sends). */
export const record = internalMutation({
  args: { userId: v.id("users"), ...entryArgs },
  handler: async (ctx, args) => insertEntry(ctx, args),
});

/** Used by the app when it sends from the browser itself. `url` is the URL as typed. */
export const log = mutation({
  args: entryArgs,
  handler: async (ctx, args) => insertEntry(ctx, { ...args, userId: await requireUserId(ctx) }),
});

export const me = internalQuery({
  args: {},
  handler: async (ctx) => await currentUserId(ctx),
});
