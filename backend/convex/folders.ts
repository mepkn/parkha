import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { getOwnedWorkspace, requireUserId } from "./lib/access";
import { byOrder } from "./lib/order";

export const create = mutation({
  args: { workspaceId: v.id("workspaces"), name: v.string() },
  handler: async (ctx, { workspaceId, name }) => {
    const workspace = await getOwnedWorkspace(ctx, workspaceId);
    return await ctx.db.insert("folders", {
      userId: workspace.userId,
      workspaceId,
      name: name.trim().slice(0, 80) || "New folder",
    });
  },
});

export const rename = mutation({
  args: { id: v.id("folders"), name: v.string() },
  handler: async (ctx, { id, name }) => {
    const userId = await requireUserId(ctx);
    const row = await ctx.db.get(id);
    if (row === null || row.userId !== userId) throw new ConvexError("Folder not found.");
    await ctx.db.patch(id, { name: name.trim().slice(0, 80) || row.name });
  },
});

/** Deleting a folder deletes the requests inside it. */
export const remove = mutation({
  args: { id: v.id("folders") },
  handler: async (ctx, { id }) => {
    const userId = await requireUserId(ctx);
    const row = await ctx.db.get(id);
    if (row === null || row.userId !== userId) throw new ConvexError("Folder not found.");
    const requests = await ctx.db
      .query("requests")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", row.workspaceId))
      .collect();
    for (const r of requests) if (r.folderId === id) await ctx.db.delete(r._id);
    await ctx.db.delete(id);
  },
});

/** Puts the folders in this order. Ids that aren't the caller's folders in the workspace are ignored. */
export const reorder = mutation({
  args: { workspaceId: v.id("workspaces"), ids: v.array(v.id("folders")) },
  handler: async (ctx, { workspaceId, ids }) => {
    await getOwnedWorkspace(ctx, workspaceId);
    const folders = (await ctx.db.query("folders").withIndex("by_workspace", (q) => q.eq("workspaceId", workspaceId)).collect()).sort(byOrder);
    const known = new Set(folders.map((f) => f._id));
    const listed = ids.filter((id, i) => known.has(id) && ids.indexOf(id) === i);
    // Any folder the caller didn't list keeps its relative place, after the listed ones.
    const rest = folders.map((f) => f._id).filter((id) => !listed.includes(id));
    for (const [i, id] of [...listed, ...rest].entries()) await ctx.db.patch(id, { order: i });
  },
});
