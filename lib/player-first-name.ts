/** First token for A–Z injury list ordering within a team. */
export function playerFirstName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts[0] ?? name;
}