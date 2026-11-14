// In-app replacements for window.prompt / confirm / alert, which the desktop
// app's webview doesn't support. <DialogHost /> (mounted once in App) shows them.
export type DialogRequest =
  | { kind: "text"; title: string; placeholder?: string; initial?: string; multiline?: boolean; submit: string; resolve: (v: string | null) => void }
  | { kind: "confirm"; title: string; message: string; danger: boolean; submit: string; resolve: (v: boolean) => void }
  | { kind: "notice"; title: string; message: string; resolve: () => void };

let listener: ((d: DialogRequest | null) => void) | null = null;

export function subscribeDialogs(fn: (d: DialogRequest | null) => void) {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

function show<T>(make: (resolve: (v: T) => void) => DialogRequest): Promise<T> {
  return new Promise((resolve) => {
    if (!listener) return resolve(undefined as T);
    listener(make(resolve));
  });
}

/** Asks for a line of text (or several with `multiline`). Resolves null when cancelled. */
export const askText = (o: { title: string; placeholder?: string; initial?: string; multiline?: boolean; submit?: string }) =>
  show<string | null>((resolve) => ({ kind: "text", submit: "OK", ...o, resolve }));

export const askConfirm = (o: { title: string; message: string; danger?: boolean; submit?: string }) =>
  show<boolean>((resolve) => ({ kind: "confirm", danger: false, submit: "OK", ...o, resolve }));

export const notify = (title: string, message: string) =>
  show<void>((resolve) => ({ kind: "notice", title, message, resolve }));
