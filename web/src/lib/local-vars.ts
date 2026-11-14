// Values of "local only" environment variables live in this browser, never in Convex.
const key = (envId: string, name: string) => `parkha:local:${envId}:${name}`;

export function readLocal(envId: string, name: string): string {
  try {
    return localStorage.getItem(key(envId, name)) ?? "";
  } catch {
    return "";
  }
}

export function writeLocal(envId: string, name: string, value: string) {
  try {
    localStorage.setItem(key(envId, name), value);
  } catch {
    /* storage unavailable: the value just isn't remembered */
  }
}

export function clearLocal(envId: string, name: string) {
  try {
    localStorage.removeItem(key(envId, name));
  } catch {
    /* ignore */
  }
}
