import { defineSchema, defineTable } from "convex/server";
import { authTables } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { auth, body, envVar, kv, method } from "./lib/shapes";

export default defineSchema({
  ...authTables,

  workspaces: defineTable({
    userId: v.id("users"),
    name: v.string(),
    updatedAt: v.number(),
  }).index("by_user", ["userId"]),

  folders: defineTable({
    userId: v.id("users"),
    workspaceId: v.id("workspaces"),
    name: v.string(),
    // Position in the sidebar; rows without one come after numbered ones, oldest first.
    order: v.optional(v.number()),
  }).index("by_workspace", ["workspaceId"]),

  requests: defineTable({
    userId: v.id("users"),
    workspaceId: v.id("workspaces"),
    folderId: v.optional(v.id("folders")),
    name: v.string(),
    method,
    url: v.string(),
    params: v.array(kv),
    headers: v.array(kv),
    body,
    auth,
    order: v.optional(v.number()), // position within its folder (or among loose requests)
    updatedAt: v.number(),
  }).index("by_workspace", ["workspaceId"]),

  environments: defineTable({
    userId: v.id("users"),
    workspaceId: v.id("workspaces"),
    name: v.string(),
    vars: v.array(envVar),
  }).index("by_workspace", ["workspaceId"]),

  history: defineTable({
    userId: v.id("users"),
    workspaceId: v.id("workspaces"),
    method: v.string(),
    url: v.string(),
    status: v.number(), // 0 when the request failed
    durationMs: v.number(),
    size: v.number(),
    sentAt: v.number(),
  }).index("by_workspace_sentAt", ["workspaceId", "sentAt"]),
});
