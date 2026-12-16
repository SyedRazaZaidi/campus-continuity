export type AgentId = 'campus' | 'coordinator' | 'facilities' | 'access' | 'staffing' | 'review' | 'registry' | 'infrastructure' | 'mobility' | 'communications';
export type Engine = 'rules' | 'model';
export type Scenario = {
  id: string; name: string; category: string; description: string; studentCount: number; extended: boolean; staggable: boolean;
  incidents: { title: string; detail: string; kind: string; targets: string[] }[];
  cohorts: { id: string; title: string; origin: string; sections: number[]; deadline: number }[];
};
export type Room = {
  id: string; name: string; capacity: number; x: number; z: number; width: number;
  depth: number; height: number; equipment: string; floor: number; zone: string;
};
export type Method = { id: string; name: string; description: string };
export type Config = {
  scenarios: Scenario[]; rooms: Room[]; methods: Method[]; modelAvailable: boolean; model: string | null;
  staff: Record<string, string>; edges: [string, string, number, string | null][]; policies: Policy[];
};
export type Policy = { id: string; title: string; text: string };
export type Intervention = { agent: AgentId; target: string; title: string; ready: number };
export type Dispatch = { count: number; channel: string; simulated: boolean; cohorts: string[] };
export type Campus = {
  closed: string[]; routesDown: string[]; equipmentDown: string[]; staffDown: string[];
  rooms: Record<string, { minutes: number; path: string[] } | null>;
  reservations: [string, number][]; revision: number;
  laterRoutes?: Campus['rooms']; equipmentReady?: Record<string, number>;
  interventions?: Intervention[]; commsDown?: string[];
};
export type Sitting = {
  cohort: string; sections: number[]; room: string; start: number; students: number; staff: string[];
};
export type Assessment = {
  issues: string[]; seated: number; total: number; delay: number; moves: number;
  status: 'Rejected' | 'Partial' | 'Validated'; valid: boolean;
};
export type Trace = {
  seq: number; minute: number; elapsedMs?: number; kind: string; agent: AgentId; title: string; detail: string;
  to?: AgentId | 'all'; data: Record<string, unknown> & { campus?: Campus; plan?: Sitting[]; assessment?: Assessment };
};
export type Metrics = {
  steps: number; modelCalls: number; outputTokens: number; inputTokens: number; runtimeMs: number;
  revisions: number; toolCalls: number; messages: number; broadcasts: number; invalidReplies?: number;
};
export type History = {
  id: string; created: string; scenario: string; method: string; engine: Engine; assessment: Assessment;
  metrics: Metrics; staged: boolean;
};
export type Result = History & {
  events: Trace[]; reference: Assessment; beforeReview: Assessment; plan: Sitting[];
  campus: Campus; pendingStudents: number; retrieved: { runId: string; lesson: string }[];
  policies: Policy[]; optimal: boolean; model: string | null;
  interventions?: Intervention[]; dispatch?: Dispatch; support?: boolean;
};
export type Summary = {
  method: string; runs: number; correctness: number; validRate: number; coverage: number;
  consistency: number; medianMs: number; steps: number; toolCalls: number;
  modelCalls: number; inputTokens: number; outputTokens: number; revisions: number; invalidReplies?: number;
};
export type Trial = {
  scenario: string; method: string; seed: number; valid: boolean; optimal: boolean;
  seated: number; total: number; referenceSeated: number; runtimeMs: number; issues: number;
  beforeValid: boolean; decisionKey: string; steps: number; toolCalls: number; modelCalls: number;
  inputTokens: number; outputTokens: number; revisions: number; messages: number; broadcasts: number; invalidReplies?: number;
};
export type Benchmark = {
  model: string | null; engine: Engine | null; repeats: number; workers?: number;
  cases: string[]; summary: Summary[]; runs: Trial[];
};
export type InterventionPair = { pair: { disabled: Result; enabled: Result } };
export type Impact = { id: string; scenario: string; baseline: number; enabled: number; total: number; action: string | null };
export type RequestOptions = {
  scenario: string; method: string; engine: Engine; staged: boolean; memory: boolean; support?: boolean; seed: number; scope: string;
};

export async function getJSON<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json() as Promise<T>;
}

export async function streamRun(options: RequestOptions, receive: (event: Trace) => void): Promise<Result> {
  const response = await fetch('/api/run-stream', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(options),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(typeof error.detail === 'string' ? error.detail : 'The run could not be started.');
  }
  if (!response.body) throw new Error('The server did not start a trace stream.');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let result: Result | undefined;
  while (true) {
    const { value, done } = await reader.read();
    buffer += value ?? '';
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    if (done && buffer.trim()) lines.push(buffer);
    for (const line of lines.filter(Boolean)) {
      const packet = JSON.parse(line) as { event?: Trace; result?: Result; error?: string };
      if (packet.error) throw new Error(packet.error);
      if (packet.event) receive(packet.event);
      if (packet.result) result = packet.result;
    }
    if (done) break;
  }
  if (!result) throw new Error('The connection ended before a result was received.');
  return result;
}

export function clock(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function latest<T>(events: Trace[], read: (event: Trace) => T | undefined): T | undefined {
  for (let index = events.length - 1; index >= 0; index--) {
    const value = read(events[index]);
    if (value !== undefined) return value;
  }
}

export function mapScope(config: Config, extended = false) {
  return {
    rooms: config.rooms.filter(room => extended || room.zone !== 'South campus'),
    edges: config.edges.filter(([, destination]) => extended || !['south', 'SA', 'OL', 'PH'].includes(destination)),
  };
}
