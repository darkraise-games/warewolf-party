export function linkedDeathClosure(
  directIds: string[],
  livingIds: ReadonlySet<string>,
  links: readonly [string, string][],
): string[] {
  const deaths = new Set(directIds.filter((id) => livingIds.has(id)));
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const [source, target] of links)
      if (deaths.has(source) && livingIds.has(target) && !deaths.has(target)) {
        deaths.add(target);
        expanded = true;
      }
  }
  return [...deaths];
}
