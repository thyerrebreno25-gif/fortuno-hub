export type EffortReference = {clientId: string | null; processId: string; department: string; medianSeconds: number; samples: number};
export type EffortTask = {clientId?: string; processId?: string; department: string; workedSeconds?: number};

/** References use completed, timed activities, never an assumed weight per task. */
export function estimateRemaining(task: EffortTask, references: EffortReference[]) {
  const eligible = references.filter(row => row.processId === task.processId && row.department === task.department && row.samples >= 3 && Number.isFinite(row.medianSeconds) && row.medianSeconds > 0);
  const reference = eligible.find(row => task.clientId && row.clientId === task.clientId) || eligible.find(row => row.clientId === null);
  const workedSeconds = Math.max(0, task.workedSeconds || 0);
  if (!reference) return {remainingSeconds: null, referenceSeconds: null, samples: 0, referenceScope: null, beyondReference: false};
  // An unfinished activity that already exceeded the median still requires work.
  // Its remaining effort is unknown; zero would create false spare capacity.
  const beyondReference = workedSeconds >= reference.medianSeconds;
  return {remainingSeconds: beyondReference ? null : Math.round(reference.medianSeconds - workedSeconds), referenceSeconds: Math.round(reference.medianSeconds), samples: reference.samples, referenceScope: reference.clientId ? 'CLIENT_PROCESS' as const : 'PROCESS' as const, beyondReference};
}

export function capacityReading(recordedSeconds: number, estimatedRemainingSeconds: number, unknownActivities: number, capacitySeconds: number) {
  const knownDemandSeconds = recordedSeconds + estimatedRemainingSeconds;
  const percentage = capacitySeconds > 0 ? Math.round(knownDemandSeconds * 100 / capacitySeconds) : null;
  const overloadSeconds = Math.max(0, knownDemandSeconds - capacitySeconds);
  return {knownDemandSeconds, percentage, overloadSeconds, incomplete: unknownActivities > 0, signal: overloadSeconds > 0 ? 'OVERLOAD' as const : unknownActivities > 0 ? 'INCOMPLETE' as const : percentage !== null && percentage >= 85 ? 'ATTENTION' as const : 'WITHIN_REFERENCE' as const};
}
