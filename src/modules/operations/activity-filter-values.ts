export const activityPriorities = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export const activityClusters = ["A", "B", "C"] as const;
export type ActivityMultiFilter = "clientId" | "processId" | "responsibleId" | "team" | "priority" | "cluster";
/** Repeated query parameters preserve names containing commas; legacy CSV IDs remain supported. */
export function activityFilterValues(params: URLSearchParams, key: ActivityMultiFilter): string[] {
  const values = [...new Set(params.getAll(key).flatMap(value => key === "team" ? [value] : value.split(",")).map(value => value.trim()).filter(Boolean))];
  const allowed: readonly string[] | undefined = key === "priority" ? activityPriorities : key === "cluster" ? activityClusters : undefined;
  if (values.length > 500 || values.some(value => value.length > 180 || (allowed && !allowed.includes(value)))) throw new Error("Selecione filtros válidos para as atividades.");
  return values;
}
