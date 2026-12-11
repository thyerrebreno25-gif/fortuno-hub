export type EmailNavigationTarget = { id: string } | { page: number; edge: "first" | "last" };

export function emailNavigation({ tickets, selectedId, page, total, pageSize = 100 }: {
  tickets: ReadonlyArray<{ id: string }>;
  selectedId: string | null;
  page: number;
  total: number;
  pageSize?: number;
}): { previous: EmailNavigationTarget | null; next: EmailNavigationTarget | null; position: number | null } {
  const index = tickets.findIndex(ticket => ticket.id === selectedId);
  if (index < 0) return { previous: null, next: null, position: null };
  const position = (page - 1) * pageSize + index + 1;
  return {
    previous: index > 0 ? { id: tickets[index - 1].id } : page > 1 ? { page: page - 1, edge: "last" } : null,
    next: index + 1 < tickets.length ? { id: tickets[index + 1].id } : page * pageSize < total ? { page: page + 1, edge: "first" } : null,
    position,
  };
}

export function emailQueryKey({ view, clientId, search, page, box,portfolio }: { portfolio?:string; box?:string|null; view: string; clientId: string | null; search: string; page: number }) {
  return JSON.stringify([view, clientId, search.trim(), page,box||null,portfolio||"ALL"]);
}
