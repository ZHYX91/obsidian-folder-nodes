export interface NodeGraphSearchCandidate {
  readonly label: string;
  readonly path: string;
}

export interface NodeGraphSearchResult extends NodeGraphSearchCandidate {
  readonly rank: number;
}

export interface NodeGraphSearchSummary {
  readonly bestPaths: ReadonlySet<string>;
  readonly first: NodeGraphSearchResult | null;
  readonly matches: readonly NodeGraphSearchResult[];
}

export function summarizeNodeGraphSearch(
  candidates: readonly NodeGraphSearchCandidate[],
  rawQuery: string,
): NodeGraphSearchSummary {
  const query = rawQuery.trim().toLocaleLowerCase();
  if (query === "") return { bestPaths: new Set(), first: null, matches: [] };
  const matches: NodeGraphSearchResult[] = [];
  for (const candidate of candidates) {
    const rank = searchRank(candidate.label.toLocaleLowerCase(), candidate.path.toLocaleLowerCase(), query);
    if (rank !== null) matches.push({ ...candidate, rank });
  }
  matches.sort(compareSearchResult);
  const first = matches[0] ?? null;
  const bestPaths = new Set<string>();
  for (const match of matches) {
    if (match.rank !== first?.rank) break;
    bestPaths.add(match.path);
  }
  return { bestPaths, first, matches };
}

function compareSearchResult(left: NodeGraphSearchResult, right: NodeGraphSearchResult): number {
  return left.rank - right.rank || left.label.localeCompare(right.label, "en") || left.path.localeCompare(right.path, "en");
}

function searchRank(label: string, path: string, query: string): number | null {
  if (label === query) return 0;
  if (label.startsWith(query)) return 1;
  if (label.includes(query)) return 2;
  if (path === query || path.endsWith(`/${query}`)) return 3;
  if (path.includes(query)) return 4;
  return null;
}
