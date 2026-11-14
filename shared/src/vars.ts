/** Replaces {{name}} with its value; unknown names are left as written so the mistake is visible. */
export function renderVars(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (whole, name: string) =>
    Object.hasOwn(vars, name) ? vars[name] : whole,
  );
}

/** Names used as {{name}} in the text that no variable defines. */
export function missingVars(text: string, vars: Record<string, string>): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g)) {
    if (!Object.hasOwn(vars, m[1])) found.add(m[1]);
  }
  return [...found];
}
