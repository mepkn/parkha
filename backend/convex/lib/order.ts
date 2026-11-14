/** Sidebar order: numbered rows first by `order`, then the rest oldest first. */
export function byOrder<T extends { order?: number; _creationTime: number }>(a: T, b: T): number {
  return (a.order ?? Infinity) - (b.order ?? Infinity) || a._creationTime - b._creationTime;
}
