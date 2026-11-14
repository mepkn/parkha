import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { getOwnedWorkspace, requireUserId } from "./lib/access";
import { envVar } from "./lib/shapes";

/** Local-only variables never store their value in Convex. */
function scrub(vars: { key: string; value: string; local: boolean }[]) {
  return vars.map((x) => ({ key: x.key.trim(), value: x.local ? "" : x.value, local: x.local }));
}

export const create = mutation({
  args: { workspaceId: v.id("workspaces"), name: v.string(), vars: v.array(envVar) },
  handler: async (ctx, { workspaceId, name, vars }) => {
    const workspace = await getOwnedWorkspace(ctx, workspaceId);
    return await ctx.db.insert("environments", {
      userId: workspace.userId,
      workspaceId,
      name: name.trim().slice(0, 80) || "New environment",
      vars: scrub(vars),
    });
  },
});

export const update = mutation({
  args: { id: v.id("environments"), name: v.string(), vars: v.array(envVar) },
  handler: async (ctx, { id, name, vars }) => {
    const userId = await requireUserId(ctx);
    const row = await ctx.db.get(id);
    if (row === null || row.userId !== userId) throw new ConvexError("Environment not found.");
    await ctx.db.patch(id, { name: name.trim().slice(0, 80) || row.name, vars: scrub(vars) });
  },
});

export const remove = mutation({
  args: { id: v.id("environments") },
  handler: async (ctx, { id }) => {
    const userId = await requireUserId(ctx);
    const row = await ctx.db.get(id);
    if (row === null || row.userId !== userId) throw new ConvexError("Environment not found.");
    await ctx.db.delete(id);
  },
});
