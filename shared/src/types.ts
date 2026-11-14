export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
export const METHODS: Method[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

export type KV = { key: string; value: string; enabled: boolean };
export type Body = { type: "none" | "json" | "text" | "form"; text: string; form: KV[] };
export type Auth = { type: "none" | "bearer" | "basic"; token: string; username: string; password: string };

/** What the editor edits; the same shape the backend stores (minus ids). */
export type RequestDraft = {
  name: string;
  method: Method;
  url: string;
  params: KV[];
  headers: KV[];
  body: Body;
  auth: Auth;
};

/** A request ready to send: variables filled in, params in the URL, auth in the headers. */
export type PreparedRequest = {
  method: Method;
  url: string;
  headers: { key: string; value: string }[];
  body?: string;
};

export type SendResult = {
  status: number;
  statusText: string;
  durationMs: number;
  size: number;
  truncated: boolean;
  headers: { key: string; value: string }[];
  body: string;
};

export function emptyDraft(): RequestDraft {
  return {
    name: "New request",
    method: "GET",
    url: "",
    params: [],
    headers: [],
    body: { type: "none", text: "", form: [] },
    auth: { type: "none", token: "", username: "", password: "" },
  };
}
