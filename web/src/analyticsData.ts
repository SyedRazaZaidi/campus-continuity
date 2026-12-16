import type { Trial } from './types';

export const ratio = (value: number) => `${(value * 100).toFixed(1)}%`;
export const numeric = (value: number, digits = 1) => value.toLocaleString(undefined, { maximumFractionDigits: digits });
export const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const mean = (values: number[]) => values.length ? values.reduce((sum,value)=>sum+value,0)/values.length : 0;

function percentile(ordered: number[], fraction: number) {
  if (!ordered.length) return 0;
  const index = (ordered.length-1)*fraction;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  return ordered[lower] + (ordered[upper]-ordered[lower])*(index-lower);
}

export function aggregate(trials: Trial[]) {
  const valid = trials.filter(row=>row.valid).length;
  const optimal = trials.filter(row=>row.optimal).length;
  const runtimes = trials.map(row=>row.runtimeMs).sort((a,b)=>a-b);
  const repeatGroups = new Map<string,Map<string,number>>();
  for (const row of trials) {
    if (typeof row.decisionKey !== 'string') continue;
    const groupKey = `${row.method}/${row.scenario}`;
    const group = repeatGroups.get(groupKey) ?? new Map<string,number>();
    group.set(row.decisionKey,(group.get(row.decisionKey) ?? 0)+1);
    repeatGroups.set(groupKey,group);
  }
  const repeatRates = [...repeatGroups.values()].map(group => {
    const counts = [...group.values()];
    return Math.max(...counts)/counts.reduce((sum,value)=>sum+value,0);
  });
  return {
    samples:trials.length, valid, optimal, rejected:trials.length-valid,
    validity:mean(trials.map(row=>Number(row.valid))),
    correctness:mean(trials.map(row=>Number(row.optimal))),
    coverage:mean(trials.map(row=>row.total ? row.seated/row.total : 0)),
    median:percentile(runtimes,.5), p90:percentile(runtimes,.9), consistency:mean(repeatRates),
    tokensIn:mean(trials.map(row=>row.inputTokens ?? 0)), tokensOut:mean(trials.map(row=>row.outputTokens ?? 0)),
    steps:mean(trials.map(row=>row.steps ?? 0)), tools:mean(trials.map(row=>row.toolCalls ?? 0)), modelCalls:mean(trials.map(row=>row.modelCalls ?? 0)),
    messages:mean(trials.map(row=>(row.messages ?? 0)+(row.broadcasts ?? 0))), issues:mean(trials.map(row=>row.issues ?? 0)),
    revisions:trials.reduce((sum,row)=>sum+(row.revisions ?? 0),0),
    repairs:trials.filter(row=>row.beforeValid===false && row.valid && row.revisions>0).length,
  };
}

export type Aggregate = ReturnType<typeof aggregate>;
