import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getOwnedWorkspace, requireUserId } from "./lib/access";
import { byOrder } from "./lib/order";
import { auth, body, kv, method } from "./lib/shapes";

const MAX_TEXT = 200_000;

const fields = {
  name: v.string(),
  method,
  url: v.string(),
  params: v.array(kv),
  headers: v.array(kv),
  body,
  auth,
};

export const create = mutation({
  args: { workspaceId: v.id("workspaces"), folderId: v.optional(v.id("folders")), ...fields },
  handler: async (ctx, args) => {
    const workspace = await getOwnedWorkspace(ctx, args.workspaceId);
    if (args.body.text.length > MAX_TEXT) throw new ConvexError("Body is too large to save.");
    return await ctx.db.insert("requests", {
      ...args,
      name: args.name.trim().slice(0, 120) || "Untitled request",
      userId: workspace.userId,
      updatedAt: Date.now(),
    });
  },
});

export const update = mutation({
  args: { id: v.id("requests"), folderId: v.optional(v.union(v.id("folders"), v.null())), ...fields },
  handler: async (ctx, { id, folderId, ...rest }) => {
    const userId = await requireUserId(ctx);
    const row = await ctx.db.get(id);
    if (row === null || row.userId !== userId) throw new ConvexError("Request not found.");
    if (rest.body.text.length > MAX_TEXT) throw new ConvexError("Body is too large to save.");
    await ctx.db.patch(id, {
      ...rest,
      name: rest.name.trim().slice(0, 120) || "Untitled request",
      ...(folderId === undefined ? {} : { folderId: folderId ?? undefined }),
      updatedAt: Date.now(),
    });
  },
});

export const remove = mutation({
  args: { id: v.id("requests") },
  handler: async (ctx, { id }) => {
    const userId = await requireUserId(ctx);
    const row = await ctx.db.get(id);
    if (row === null || row.userId !== userId) throw new ConvexError("Request not found.");
    await ctx.db.delete(id);
  },
});

export const rename = mutation({
  args: { id: v.id("requests"), name: v.string() },
  handler: async (ctx, { id, name }) => {
    const userId = await requireUserId(ctx);
    const row = await ctx.db.get(id);
    if (row === null || row.userId !== userId) throw new ConvexError("Request not found.");
    const trimmed = name.trim().slice(0, 120);
    if (trimmed) await ctx.db.patch(id, { name: trimmed, updatedAt: Date.now() });
  },
});

/**
 * Moves a request into a folder (or out of all folders, with null) at a
 * position, and renumbers both the place it left and the place it joins.
 */
export const move = mutation({
  args: { id: v.id("requests"), folderId: v.union(v.id("folders"), v.null()), index: v.number() },
  handler: async (ctx, { id, folderId, index }) => {
    const userId = await requireUserId(ctx);
    const row = await ctx.db.get(id);
    if (row === null || row.userId !== userId) throw new ConvexError("Request not found.");
    if (folderId !== null) {
      const folder = await ctx.db.get(folderId);
      if (folder === null || folder.userId !== userId || folder.workspaceId !== row.workspaceId) {
        throw new ConvexError("Folder not found.");
      }
    }
    const all = await ctx.db.query("requests").withIndex("by_workspace", (q) => q.eq("workspaceId", row.workspaceId)).collect();
    const inside = (f: Id<"folders"> | null) => all.filter((r) => (r.folderId ?? null) === f && r._id !== id).sort(byOrder);

    const target = inside(folderId).map((r) => r._id);
    target.splice(Math.max(0, Math.min(index, target.length)), 0, id);
    const from = row.folderId ?? null;
    if (from !== folderId) {
      for (const [i, rid] of inside(from).entries()) await ctx.db.patch(rid._id, { order: i });
    }
    for (const [i, rid] of target.entries()) {
      await ctx.db.patch(rid, rid === id ? { order: i, folderId: folderId ?? undefined } : { order: i });
    }
  },
});
