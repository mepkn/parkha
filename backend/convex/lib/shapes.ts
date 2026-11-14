import { v } from "convex/values";

export const method = v.union(
  v.literal("GET"),
  v.literal("POST"),
  v.literal("PUT"),
  v.literal("PATCH"),
  v.literal("DELETE"),
  v.literal("HEAD"),
  v.literal("OPTIONS"),
);

export const kv = v.object({ key: v.string(), value: v.string(), enabled: v.boolean() });

export const body = v.object({
  type: v.union(v.literal("none"), v.literal("json"), v.literal("text"), v.literal("form")),
  text: v.string(),
  form: v.array(kv),
});

export const auth = v.object({
  type: v.union(v.literal("none"), v.literal("bearer"), v.literal("basic")),
  token: v.string(),
  username: v.string(),
  password: v.string(),
});

/**
 * An environment variable. A `local` variable keeps its value on the device
 * only: the value stored here is always "".
 */
export const envVar = v.object({ key: v.string(), value: v.string(), local: v.boolean() });
