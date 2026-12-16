import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity, ArrowDownToLine, ArrowRight, ArrowUpRight, BookOpen, Building2, ChevronRight, Clock3, Cpu,
  FlaskConical, Layers3, Network, Play, Radio, Search, ShieldCheck, Siren, UsersRound,
} from 'lucide-react';
import { agents, agentIds, theme } from './registry';
import { MapView } from './MapView';
import { clock, getJSON, mapScope, type AgentId, type Benchmark, type Config, type Engine, type Scenario, type Trace } from './types';

export function PageTitle({ kicker, title, subtitle, actions }: {
  kicker: string; title: string; subtitle: string; actions?: ReactNode;
}) {
  return <section className="page-heading editorial-heading">
    <div><div className="eyebrow">{kicker}</div><h1>{title}</h1><p>{subtitle}</p></div>{actions}
  </section>;
}

function CardIcon({ scenario }: { scenario: Scenario }) {
  const { icon: Icon, color } = theme(scenario.category);
  return <span className={`case-icon ${color}`}><Icon size={20} strokeWidth={1.8} /></span>;
}

export function Overview({ config, selectCase, go, launch, loading }: {
  config: Config; selectCase: (id: string) => void; go: (view: 'incidents' | 'agents' | 'operations') => void;
  launch:()=>void; loading:boolean;
}) {
  const scene=useMemo(()=>mapScope(config),[config]);
  const [trials, setTrials] = useState<number>();
  useEffect(() => {
    getJSON<Benchmark>('/api/benchmark').then(data => setTrials(data.runs.length)).catch(() => {});
  }, []);
  const examples = ['hall-closure', 'infrastructure-cascade', 'south-transfer']
    .map(id => config.scenarios.find(item => item.id === id)).filter((item): item is Scenario => !!item);
  return <>
    <section className="welcome-hero">
      <div className="welcome-content">
        <div className="welcome-kicker"><Radio size={17} /> Campus recovery simulator</div>
        <h1>An exam hall<br />closes.</h1>
        <p>120 students need new seats. Follow nine agents as they find rooms, check access and react when a lift breaks down.</p>
        <div className="hero-actions">
          <button className="button primary" onClick={launch} disabled={loading}>
            {loading ? 'Opening guided demo…' : 'Start guided demo'} <ArrowRight size={17} />
          </button>
          <button className="button secondary" onClick={() => go('incidents')}>Choose a scenario</button>
        </div>
        <div className="welcome-note"><Play size={13}/> Five steps · Recorded simulation · No setup</div>
      </div>
      <div className="welcome-media" aria-hidden="true" inert>
        <MapView {...scene} preview plan={[]} queued={[]} selected="" onSelect={()=>{}}/>
      </div>
    </section>
    <div className="overview-metrics">
      {[
        { icon: Network, label: 'Campus agents', number: agentIds.length, hint: 'Coordinated roles' },
        { icon: Siren, label: 'Incident scenarios', number: config.scenarios.length, hint: 'Reproducible exercises' },
        { icon: Building2, label: 'Mapped facilities', number: config.rooms.length, hint: 'North and South campus' },
        { icon: FlaskConical, label: 'Measured trials', number: trials ?? '–', hint: 'Across reasoning methods' },
      ].map(({ icon: Icon, label, number, hint }) => <article className="studio-stat" key={label}>
        <div><span>{label}</span><Icon size={17} /></div><strong>{number}</strong><small>{hint}</small>
      </article>)}
    </div>
    <div className="overview-lower">
      <section className="panel studio-panel">
        <header className="studio-panel-head"><div><h2>Try a different incident</h2><p>Choose a scenario to run yourself.</p></div>
          <button className="text-link" onClick={() => go('incidents')}>All scenarios <ArrowUpRight size={15} /></button></header>
        <div className="featured-list">{examples.map(item => <button key={item.id} className="featured-case" onClick={() => selectCase(item.id)}>
          <CardIcon scenario={item} /><span><strong>{item.name}</strong><small>{item.category} · {item.studentCount} affected students</small></span>
          <ChevronRight size={16} />
        </button>)}</div>
      </section>
      <section className="panel studio-panel workflow-card">
        <header className="studio-panel-head"><div><h2>How a run works</h2><p>Every stage is visible in the execution trace.</p></div><Network size={19} /></header>
        <ol className="workflow-sequence">
          <li><span><Activity size={15} /></span><div><strong>Observe</strong><small>Publish incident state and constraints.</small></div></li>
          <li><span><Layers3 size={15} /></span><div><strong>Coordinate</strong><small>Check rooms, routes and service readiness.</small></div></li>
          <li><span><ShieldCheck size={15} /></span><div><strong>Validate</strong><small>Review assignments and release notices.</small></div></li>
        </ol>
        <button className="text-link" onClick={() => go('agents')}>Explore the agent network <ArrowRight size={15} /></button>
      </section>
    </div>
  </>;
}

type Settings = { method: string; engine: Engine; memory: boolean; staged: boolean; support: boolean };
export function IncidentLibrary({ config, scenario, settings, running, select, change, launch }: {
  config: Config; scenario: Scenario; settings: Settings; running: boolean; select: (id: string) => void;
  change: (settings: Partial<Settings>) => void; launch: () => void;
}) {
  const [scope, setScope] = useState<'all' | 'extended'>('all');
  const visible = config.scenarios.filter(item => scope === 'all' || item.extended);
  return <>
    <PageTitle kicker="CAMPUS SIMULATION" title="Choose a scenario" subtitle="Pick an incident and continue to the simulation. You can also change the reasoning method in Advanced settings." />
    <div className="library-layout">
      <section className="catalog" aria-labelledby="catalog-heading">
        <div className="catalog-head"><h2 id="catalog-heading">Exercises <span>{visible.length}</span></h2>
          <div className="segment" aria-label="Exercise scope">
            <button aria-pressed={scope === 'all'} onClick={() => setScope('all')}>All</button>
            <button aria-pressed={scope === 'extended'} onClick={() => {
              setScope('extended');
              if (!scenario.extended && !running) {
                const first = config.scenarios.find(item => item.extended);
                if (first) select(first.id);
              }
            }}>Cross-campus</button>
          </div></div>
        <div className="case-grid">{visible.map(item => <button key={item.id} type="button"
          className={`case-card panel ${item.id === scenario.id ? 'chosen' : ''}`} aria-pressed={item.id === scenario.id}
          disabled={running} onClick={() => select(item.id)}>
          <span className="case-card-head"><CardIcon scenario={item} /><span className="case-category">{item.category}</span></span>
          <strong>{item.name}</strong><span className="case-blurb">{item.incidents[0]?.detail}</span>
          <span className="case-meta"><span><UsersRound size={13} /> {item.studentCount} students</span>
            <span>{item.extended ? '2 zones' : 'North campus'}</span></span>
        </button>)}</div>
      </section>
      <section className="panel incident-detail" aria-label="Exercise configuration">
        <div className="incident-detail-head"><CardIcon scenario={scenario} /><div><span>EXERCISE BRIEF</span><h2>{scenario.name}</h2></div></div>
        <p className="exercise-description">{scenario.description}</p>
        <ol className="brief-timeline">{scenario.incidents.map((incident, index) => <li key={incident.title}><i />
          <div><strong>{incident.title}</strong><p>{index === 0 ? 'Opening incident' : settings.staged ? 'After the provisional plan' : 'Included at opening'}</p></div>
        </li>)}</ol>
        <details className="scenario-advanced"><summary>Advanced settings <ChevronRight size={15}/></summary>
        <fieldset className="exercise-fields" disabled={running}>
          <label>Reasoning method<select value={settings.method} onChange={e => change({ method: e.target.value })}>
            {config.methods.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <label>Execution engine<select value={settings.engine} onChange={e => change({ engine: e.target.value as Engine })}>
            {config.modelAvailable && <option value="model">Local LLM · Qwen</option>}
            <option value="rules">Rule-based demonstration</option>
          </select></label>
          <label className="switch-label"><input type="checkbox" checked={settings.memory} onChange={e => change({ memory: e.target.checked })} /><span>Recall prior incidents</span></label>
          {scenario.staggable && <label className="switch-label"><input type="checkbox" checked={settings.staged} onChange={e => change({ staged: e.target.checked })} /><span>Stage the second incident</span></label>}
          {scenario.extended && <label className="switch-label"><input type="checkbox" checked={settings.support} onChange={e => change({ support: e.target.checked })} /><span>Allow support interventions</span></label>}
        </fieldset></details>
        <button className="button primary wide" onClick={launch}>Continue to simulation <ArrowRight size={16} /></button>
      </section>
    </div>
  </>;
}

const positions: Record<Exclude<AgentId, 'campus'>, [number, number]> = {
  coordinator: [380, 220], facilities: [135, 90], infrastructure: [380, 67], access: [630, 90],
  registry: [111, 220], mobility: [653, 220], staffing: [140, 350], review: [380, 372], communications: [620, 350],
};
const peerLinks: [AgentId, AgentId][] = [['infrastructure', 'facilities'], ['mobility', 'access']];
const linkColors = ['#60dcc8', '#8bbaff', '#ad9cf2'];

export function AgentNetwork({ events }: { events: Trace[] }) {
  const [selected, setSelected] = useState<AgentId>('coordinator');
  const role = agents[selected];
  const RoleIcon = role.icon;
  const observed = events.filter(event => event.agent === selected || event.to === selected);
  const links = [...agentIds.filter(key => key !== 'coordinator').map(key => ['coordinator', key] as [AgentId, AgentId]), ...peerLinks];
  return <>
    <PageTitle kicker="WORKSPACE / TOPOLOGY" title="Agent network" subtitle="Inspect who owns each decision and how observations move through a recovery run." />
    <div className="network-layout">
      <section className="panel network-panel">
        <header className="studio-panel-head"><div><h2>Communication topology</h2><p>Select an agent to inspect its role and recent events.</p></div>
          <span className="tag"><i className="status-dot" /> {agentIds.length} agents</span></header>
        <div className="network-stage">
          <svg viewBox="0 0 760 440" role="img" aria-label="Agent links between the coordinator and specialist agents" preserveAspectRatio="none">
            <defs>
              <radialGradient id="hub-glow"><stop offset="0" stopColor="#62dfc0" stopOpacity=".14" /><stop offset="1" stopColor="#62dfc0" stopOpacity="0" /></radialGradient>
              <pattern id="mesh-dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#354658" /></pattern>
            </defs>
            <rect width="760" height="440" fill="url(#mesh-dots)"/><ellipse cx="380" cy="220" rx="350" ry="220" fill="url(#hub-glow)" />
            {[73, 126, 177].map(radius => <ellipse key={radius} cx="380" cy="220" rx={radius * 1.47} ry={radius} className="network-ring"/>)}
            {links.map(([from, to], i) => {
              if (from === 'campus' || to === 'campus') return null;
              const [a, b] = positions[from], [x, y] = positions[to];
              const path = `M${a} ${b} Q${(a+x)/2} ${(b+y)/2 + (a===x ? 0 : 25)} ${x} ${y}`;
              const active = from === selected || to === selected;
              return <g key={from + to}><path d={path} className={active ? 'network-line active' : 'network-line'} />
                <circle className="network-packet" r={active ? '3' : '2.2'} fill={linkColors[i % 3]}>
                  <animateMotion path={path} dur={`${3.1 + i % 4 * .52}s`} begin={`${i * -.52}s`} repeatCount="indefinite" />
                </circle></g>;
            })}
          </svg>
          {agentIds.map(id => {
            const [x, y] = positions[id]; const { name, icon: Icon, color } = agents[id];
            return <button key={id} className={`network-node ${color} ${id === 'coordinator' ? 'hub' : ''}`}
              style={{ left: `${x / 7.6}%`, top: `${y / 4.4}%` }} aria-pressed={id === selected}
              onClick={() => setSelected(id)}><Icon size={18} /><span>{name}</span></button>;
          })}
        </div>
      </section>
      <aside className="panel network-inspector">
        <div className="network-role-name"><span className={`agent-icon ${role.color}`}><RoleIcon size={21} /></span>
          <div><h2>{role.name}</h2><p>{role.role}</p></div></div>
        <p>{role.detail}</p>
        <h3>Recent execution events</h3>
        {observed.length ? <ul>{observed.slice(-5).reverse().map(item => <li key={item.seq}>
          <Clock3 size={13} /><div><strong>{item.title}</strong><small>{clock(item.minute)} · {item.kind}</small></div>
        </li>)}</ul> : <p className="empty-hint">Events appear here after a live run or archive replay.</p>}
      </aside>
    </div>
  </>;
}

export function ProtocolLibrary({ config }: { config: Config }) {
  const [query, setQuery] = useState('');
  const policies = useMemo(() => config.policies.filter(policy =>
    `${policy.id} ${policy.title} ${policy.text}`.toLowerCase().includes(query.trim().toLowerCase())), [config.policies, query]);
  return <>
    <PageTitle kicker="RESEARCH / VALIDATION" title="Protocol library" subtitle="Search the simulated campus rules used in plan validation and retrieval."
      actions={<a href="/api/report.pdf" className="button secondary"><ArrowDownToLine size={16} /> Technical report</a>} />
    <div className="protocol-search"><Search size={18} /><input type="search" aria-label="Search protocols"
      value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by title, rule ID, or constraint" />
      <span className="mono">{policies.length} matches</span></div>
    <div className="protocol-grid">{policies.map(policy => <article className="panel protocol-card" key={policy.id}>
      <header><span className="case-icon aqua"><BookOpen size={18} /></span><span className="tag mono">{policy.id}</span></header>
      <h2>{policy.title}</h2><p>{policy.text}</p>
    </article>)}</div>
    {!policies.length && <p className="empty-hint">No protocols match your search.</p>}
    <div className="protocol-note"><Cpu size={17} /> The Review Agent retrieves supporting policies from a local vector index.</div>
  </>;
}
