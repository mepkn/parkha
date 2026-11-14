import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getOwnedWorkspace, currentUserId, requireUserId } from "./lib/access";

/** Everything in a workspace, in one reactive read. */
export const get = query({
  args: { id: v.id("workspaces") },
  handler: async (ctx, { id }) => {
    const userId = await currentUserId(ctx);
    const workspace = await ctx.db.get(id);
    if (userId === null || workspace === null || workspace.userId !== userId) return null;
    const [folders, requests, environments] = await Promise.all([
      ctx.db.query("folders").withIndex("by_workspace", (q) => q.eq("workspaceId", id)).collect(),
      ctx.db.query("requests").withIndex("by_workspace", (q) => q.eq("workspaceId", id)).collect(),
      ctx.db.query("environments").withIndex("by_workspace", (q) => q.eq("workspaceId", id)).collect(),
    ]);
    return { workspace, folders, requests, environments };
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await currentUserId(ctx);
    if (userId === null) return [];
    return await ctx.db.query("workspaces").withIndex("by_user", (q) => q.eq("userId", userId)).collect();
  },
});

export const create = mutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    const userId = await requireUserId(ctx);
    const trimmed = name.trim();
    if (!trimmed) throw new ConvexError("Give the workspace a name.");
    return await ctx.db.insert("workspaces", { userId, name: trimmed.slice(0, 80), updatedAt: Date.now() });
  },
});

export const rename = mutation({
  args: { id: v.id("workspaces"), name: v.string() },
  handler: async (ctx, { id, name }) => {
    await getOwnedWorkspace(ctx, id);
    const trimmed = name.trim();
    if (!trimmed) throw new ConvexError("Give the workspace a name.");
    await ctx.db.patch(id, { name: trimmed.slice(0, 80), updatedAt: Date.now() });
  },
});

export const remove = mutation({
  args: { id: v.id("workspaces") },
  handler: async (ctx, { id }) => {
    await getOwnedWorkspace(ctx, id);
    for (const table of ["folders", "requests", "environments"] as const) {
      const rows = await ctx.db.query(table).withIndex("by_workspace", (q) => q.eq("workspaceId", id)).collect();
      for (const row of rows) await ctx.db.delete(row._id);
    }
    const history = await ctx.db
      .query("history")
      .withIndex("by_workspace_sentAt", (q) => q.eq("workspaceId", id))
      .collect();
    for (const row of history) await ctx.db.delete(row._id);
    await ctx.db.delete(id);
  },
});
