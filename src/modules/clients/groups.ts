
// Presentation groups never replace legal client IDs in records, permissions or financial writes.
export const CLIENT_GROUPS = [{
  id: "client-group:jadlog",
  name: "Grupo JadLog",
  clientIds: [
    "cmrwa7qc9001n1kptd02kt6i2",
    "cmrwa7nz0001d1kptdaq652i0",
    "cmrwa7xcu002i1kptxpixxn10",
    "cmrwa7nqw001c1kptngmscxiu",
    "cmrwa7qkc001o1kpt2jymoep9",
  ],
}] as const;
export type ClientIdentity = {id: string; name: string};
const byClient = new Map<string, typeof CLIENT_GROUPS[number]>(CLIENT_GROUPS.flatMap(group => group.clientIds.map(id => [id, group] as const)));
export function clientGroup(id: string) { return byClient.get(id) || CLIENT_GROUPS.find(group => group.id === id); }
export function clientViewId(id: string) { return clientGroup(id)?.id || id; }
export function clientViewIdentity(client: ClientIdentity): ClientIdentity {
  const group = clientGroup(client.id);
  return group ? {id: group.id, name: group.name} : {id: client.id, name: client.name};
}
/** Read filters only: callers retain their organization, portfolio and permission predicates. */
export function expandClientIds(values: readonly string[]) {
  return [...new Set(values.flatMap(id => {
    const group = CLIENT_GROUPS.find(group => group.id === id);
    return group ? [...group.clientIds] : id.startsWith("client-group:") ? [] : [id];
  }))];
}
export function groupClientRows<T>(rows: readonly T[], identify: (row: T) => ClientIdentity) {
  const groups = new Map<string, {id: string; name: string; rows: T[]; clientIds: string[]}>();
  for (const row of rows) {
    const client = identify(row), identity = clientViewIdentity(client);
    let group = groups.get(identity.id);
    if (!group) { group = {...identity, rows: [], clientIds: []}; groups.set(identity.id, group); }
    group.rows.push(row);
    if (!group.clientIds.includes(client.id)) group.clientIds.push(client.id);
  }
  return [...groups.values()];
}
/** Options include only supplied/authorized clients, never the global member list. */
export function clientFilterOptions(clients: readonly ClientIdentity[], selected: readonly string[] = []) {
  const options = groupClientRows(clients, client => client).map(group => ({value: group.id, label: group.name}));
  for (const client of clients) {
    if (selected.includes(client.id) && clientViewId(client.id) !== client.id)
      options.push({value: client.id, label: clientViewIdentity(client).name + " · " + client.name});
  }
  return options.sort((a,b) => a.label.localeCompare(b.label, "pt-BR"));
}
