/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as environments from "../environments.js";
import type * as folders from "../folders.js";
import type * as history from "../history.js";
import type * as http from "../http.js";
import type * as kunji from "../kunji.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_allowlist from "../lib/allowlist.js";
import type * as lib_kunji from "../lib/kunji.js";
import type * as lib_netguard from "../lib/netguard.js";
import type * as lib_order from "../lib/order.js";
import type * as lib_shapes from "../lib/shapes.js";
import type * as otp from "../otp.js";
import type * as requests from "../requests.js";
import type * as send from "../send.js";
import type * as workspaces from "../workspaces.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  environments: typeof environments;
  folders: typeof folders;
  history: typeof history;
  http: typeof http;
  kunji: typeof kunji;
  "lib/access": typeof lib_access;
  "lib/allowlist": typeof lib_allowlist;
  "lib/kunji": typeof lib_kunji;
  "lib/netguard": typeof lib_netguard;
  "lib/order": typeof lib_order;
  "lib/shapes": typeof lib_shapes;
  otp: typeof otp;
  requests: typeof requests;
  send: typeof send;
  workspaces: typeof workspaces;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
