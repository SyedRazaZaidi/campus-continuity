import { Activity, ArrowDownToLine, ArrowRight, Clock3, Database,
  FlaskConical, Network, RotateCcw, ShieldCheck, Target, Ticket, Zap } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { aggregate, numeric, ratio, seconds, type Aggregate } from './analyticsData';
import { PageTitle } from './StudioPages';
import { agents } from './registry';
import { getJSON, type Benchmark, type Config, type History, type Impact, type Result, type Trial } from './types';

type Outcome = 'validity' | 'correctness' | 'coverage';
const outcomeChoices = { validity:'Valid plans', correctness:'Objective match', coverage:'Seat coverage' } as const;
const palette = ['#168467','#457fb1','#7a62aa','#ad7638','#16889c','#ac5e82','#6f862e','#ba654e','#2b8c76'];
const pageSize = 12;

function GraphPanel({ title, sub, actions, children, className = '' }: {
  title: string; sub: string; actions?: ReactNode; children: ReactNode; className?: string;
}) {
  return <section className={`panel graph-panel ${className}`}>
    <header className="studio-panel-head"><div><h2>{title}</h2><p>{sub}</p></div>{actions}</header>{children}
  </section>;
}

function OutcomePlot({ byMethod }: { byMethod: { id:string; name:string; stats:Aggregate }[] }) {
  const [metric,setMetric] = useState<Outcome>('validity');
  return <GraphPanel title="Outcome quality" sub="Rates across the current benchmark selection."
    actions={<div className="segment analytics-segment" aria-label="Outcome quality metric">
      {(Object.keys(outcomeChoices) as Outcome[]).map(key=><button key={key} aria-pressed={metric===key}
        onClick={()=>setMetric(key)}>{outcomeChoices[key]}</button>)}
    </div>}>
    <ul className="outcome-list">{byMethod.map(({id,name,stats},i)=><li key={id}>
      <span>{name}</span><div className="outcome-rail" aria-hidden="true"><i style={{width:ratio(stats[metric]),background:palette[i%palette.length]}} /></div>
      <strong className="mono">{ratio(stats[metric])}</strong>
    </li>)}</ul>
  </GraphPanel>;
}

function EfficiencyPlot({ rows }: { rows:{id:string;name:string;stats:Aggregate}[] }) {
  const [highlighted,setHighlighted] = useState<string>();
  const selected=rows.find(row=>row.id===highlighted) ?? rows.find(row=>row.id==='reflect') ?? rows[0];
  const max= Math.max(1, ...rows.map(row=>row.stats.median)) * 1.13;
  return <GraphPanel title="Quality versus time" sub="Valid-plan rate against median runtime. Select a method to inspect its cost.">
    <div className="efficiency-chart">
      <svg viewBox="0 0 480 226" role="img" aria-label="Scatterplot of valid plan rate by median runtime">
        {[0,.25,.5,.75,1].map(value=>{
          const y=17+(1-value)*151;
          return <g key={value}><line x1={47} x2={454} y1={y} y2={y} />
            <text x={39} y={y+4} textAnchor="end">{Math.round(value*100)}%</text></g>;
        })}
        {[0,.25,.5,.75,1].map(value=>{
          const x=47+value*407;
          return <g key={value}><line x1={x} x2={x} y1={17} y2={168} />
            <text x={x} y={187} textAnchor="middle">{(value*max/1000).toFixed(1)}s</text></g>;
        })}
        <text className="chart-axis-title" x={252} y={211} textAnchor="middle">Median wall time</text>
        {rows.map(({id,name,stats},index)=><circle key={id}
          cx={47+stats.median/max*407} cy={17+(1-stats.validity)*151}
          fill={palette[index%palette.length]} r={id===selected?.id ? 7.5 : 4.5}
          className={id===selected?.id ? 'chart-selected-point' : ''} onClick={()=>setHighlighted(id)}>
          <title>{name} · {ratio(stats.validity)} valid · {seconds(stats.median)}</title>
        </circle>)}
      </svg>
    </div>
    <div className="metric-method-strip" aria-label="Efficiency method">{rows.map(({id,name},i)=><button key={id} aria-pressed={id===selected?.id}
      onClick={()=>setHighlighted(id)}><i style={{background:palette[i%palette.length]}} />{name}</button>)}</div>
    {selected && <div className="graph-statline"><strong>{selected.name}</strong><span>{ratio(selected.stats.validity)} valid</span>
      <span>{seconds(selected.stats.median)} median</span><span>{numeric(selected.stats.tokensIn+selected.stats.tokensOut,0)} avg tokens</span></div>}
  </GraphPanel>;
}

function ScenarioMatrix({ config, trials, scenario, method, focus }: {
  config:Config; trials:Trial[]; scenario:string; method:string; focus:(scenario:string,method:string)=>void;
}) {
  const [metric,setMetric] = useState<Outcome>('coverage');
  const cases=config.scenarios.filter(item=>trials.some(row=>row.scenario===item.id));
  const methods=config.methods.filter(item=>trials.some(row=>row.method===item.id));
  const matrix=useMemo(()=>new Map(cases.flatMap(item=>methods.map(mode=>[`${item.id}/${mode.id}`,
    aggregate(trials.filter(row=>row.scenario===item.id&&row.method===mode.id))] as const))),[trials,cases,methods]);
  return <GraphPanel title="Performance by incident" sub="Select a cell to filter the charts and trial records."
    actions={<div className="segment analytics-segment" aria-label="Scenario matrix metric">
      {(Object.keys(outcomeChoices) as Outcome[]).map(key=><button key={key} aria-pressed={metric===key}
        onClick={()=>setMetric(key)}>{outcomeChoices[key]}</button>)}
    </div>}>
    <div className="table-wrap"><table className="matrix-table">
      <thead><tr><th scope="col">Reasoning method</th>{cases.map(item=><th key={item.id} scope="col">{item.name}</th>)}</tr></thead>
      <tbody>{methods.map(mode=><tr key={mode.id}><th scope="row">{mode.name}</th>{cases.map(item=>{
        const stats=matrix.get(`${item.id}/${mode.id}`);
        const value=stats?.[metric] ?? 0;
        const active=scenario===item.id && method===mode.id;
        return <td key={item.id}><button className="matrix-cell" aria-pressed={active}
          aria-label={`${mode.name}, ${item.name}, ${ratio(value)} ${outcomeChoices[metric].toLowerCase()}`}
          style={{'--matrix-level':value} as React.CSSProperties}
          onClick={()=>focus(active ? '' : item.id,active ? '' : mode.id)}>{Math.round(value*100)}%</button></td>;
      })}</tr>)}</tbody>
    </table></div>
    <div className="matrix-key"><span>0%</span><i /><span>100%</span><span>{outcomeChoices[metric]}</span></div>
  </GraphPanel>;
}

function MethodTable({ rows }: { rows:{id:string;name:string;stats:Aggregate}[] }) {
  return <GraphPanel title="Method metrics" sub="Time is wall-clock time. Steps, calls, messages, violations, and token counts are means per trial.">
    <div className="table-wrap"><table className="analytics-table">
      <thead><tr>{['Method','Trials','Valid','Objective','Coverage','Consistency','Median','P90','Steps','Tools','Model calls','Input tokens','Output tokens','Messages','Violations','Revisions','Repairs']
        .map(name=><th key={name} scope="col">{name}</th>)}</tr></thead>
      <tbody>{rows.map(({id,name,stats})=><tr key={id}>
        <th scope="row">{name}</th><td>{stats.samples}</td><td>{ratio(stats.validity)}</td><td>{ratio(stats.correctness)}</td>
        <td>{ratio(stats.coverage)}</td><td>{ratio(stats.consistency)}</td><td>{seconds(stats.median)}</td><td>{seconds(stats.p90)}</td>
        <td>{numeric(stats.steps)}</td><td>{numeric(stats.tools)}</td><td>{numeric(stats.modelCalls)}</td>
        <td>{numeric(stats.tokensIn,0)}</td><td>{numeric(stats.tokensOut,0)}</td><td>{numeric(stats.messages)}</td>
        <td>{numeric(stats.issues)}</td><td>{stats.revisions}</td><td>{stats.repairs}</td>
      </tr>)}</tbody>
    </table></div>
    <p className="graph-footnote">Objective match compares the plan with the validator’s reference optimum. Consistency is the most frequent assignment’s share per repeated case. A repair turns an invalid initial proposal into a valid final plan.</p>
  </GraphPanel>;
}

function TrialTable({ rows,config,page,setPage }: { rows:Trial[];config:Config;page:number;setPage:(index:number)=>void }) {
  const pages = Math.max(1,Math.ceil(rows.length/pageSize));
  const index = Math.min(page,pages-1);
  const visible=rows.slice(index*pageSize,index*pageSize+pageSize);
  return <GraphPanel title="Trial records" sub="Measured outcomes, reference seating, and resource use for each seed."
    actions={<a href="/api/benchmark.csv" className="button secondary compact"><ArrowDownToLine size={15} /> Download all trials</a>}>
    <div className="table-wrap"><table className="analytics-table">
      <thead><tr>{['Incident','Method','Seed','Outcome','Seats','Reference','Time','Issues','Steps','Tools','Model calls','Input tokens','Output tokens','Messages','Broadcasts','Revisions','Invalid replies']
        .map(name=><th key={name} scope="col">{name}</th>)}</tr></thead>
      <tbody>{visible.map(row=><tr key={`${row.scenario}-${row.method}-${row.seed}`}>
        <th scope="row">{config.scenarios.find(item=>item.id===row.scenario)?.name ?? row.scenario}</th>
        <td>{config.methods.find(item=>item.id===row.method)?.name ?? row.method}</td><td>{row.seed}</td>
        <td><span className={`metric-pill ${row.valid ? 'good' : 'bad'}`}>{row.optimal ? 'Optimal' : row.valid ? 'Feasible' : 'Rejected'}</span></td>
        <td>{row.seated}/{row.total}</td><td>{row.referenceSeated}/{row.total}</td><td>{seconds(row.runtimeMs)}</td>
        <td>{row.issues}</td><td>{row.steps}</td><td>{row.toolCalls}</td><td>{row.modelCalls}</td>
        <td>{row.inputTokens}</td><td>{row.outputTokens}</td><td>{row.messages}</td><td>{row.broadcasts}</td><td>{row.revisions}</td>
        <td>{row.invalidReplies ?? 0}</td>
      </tr>)}</tbody>
    </table></div>
    <div className="analytics-pagination"><span>{rows.length ? `${index*pageSize+1}–${index*pageSize+visible.length} of ${rows.length} trials` : 'No trials match these filters.'}</span>
      <button className="button secondary compact" disabled={index===0} onClick={()=>setPage(index-1)}>Previous</button>
      <button className="button secondary compact" disabled={index>=pages-1} onClick={()=>setPage(index+1)}>Next</button></div>
  </GraphPanel>;
}

function Interventions({ impact,load }: { impact:Impact[];load:(key:string)=>void }) {
  return <GraphPanel title="Intervention impact" sub="Recorded controls use the same scenario, method, and seed with support toggled."
    actions={<span className="tag"><Zap size={13} /> Rule engine controls</span>}>
    <div className="impact-grid">{impact.map(item=><article className="impact-card" key={item.id}>
      <h3>{item.action}</h3><div className="impact-number"><strong>{item.baseline}</strong><ArrowRight size={18} /><strong>{item.enabled}</strong><small>/{item.total} seats</small></div>
      <div className="impact-rail" aria-hidden="true"><i style={{width:ratio(item.enabled/item.total)}} /><b style={{width:ratio(item.baseline/item.total)}} /></div>
      <button className="text-link" onClick={()=>load(item.id)}>Open recovery replay <ArrowRight size={14} /></button>
    </article>)}</div>
  </GraphPanel>;
}

function RunDiagnostics({ config, presented, inspect }: {
  config:Config; presented?:Result; inspect:(result:Result)=>void;
}) {
  const [run,setRun]=useState<Result>();
  const [history,setHistory]=useState<History[]>([]);
  const [selected,setSelected]=useState(presented?.id ?? 'example');
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    getJSON<History[]>('/api/runs').then(rows=>{if(active) setHistory(rows);}).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    let active=true;
    if (presented?.id===selected) return;
    const url = selected==='example' ? '/api/examples/reflection' : `/api/runs/${selected}`;
    getJSON<Result>(url).then(value=>{if(active){setRun(value);setError('');}})
      .catch(value=>{if(active){setRun(undefined);setError((value as Error).message);}});
    return ()=>{active=false;};
  },[presented?.id,selected]);
  const current = presented?.id===selected ? presented : run;
  const latestEvent = useMemo(() => {
    const counts:Record<string,number>={};
    current?.events.forEach(event=>{counts[event.agent]=(counts[event.agent] ?? 0)+1;});
    return Object.entries(counts).sort((a,b)=>b[1]-a[1]);
  },[current]);
  const values = current ? [
    { label:'Committed seats', value:current.assessment.valid ? current.assessment.seated : 0 },
    { label:'Pending students', value:current.pendingStudents },
    { label:'Violations before review', value:current.beforeReview.issues.length },
    { label:'Violations at finish', value:current.assessment.issues.length },
    { label:'Student-minutes of delay', value:current.assessment.delay },
    { label:'Schedule moves', value:current.assessment.moves },
    { label:'Messages', value:current.metrics.messages },
    { label:'Broadcasts', value:current.metrics.broadcasts },
    { label:'Steps', value:current.metrics.steps },
    { label:'Tool calls', value:current.metrics.toolCalls },
    { label:'Model calls', value:current.metrics.modelCalls },
    { label:'Input tokens', value:current.metrics.inputTokens },
    { label:'Output tokens', value:current.metrics.outputTokens },
    { label:'Revisions', value:current.metrics.revisions },
    { label:'Interventions', value:current.interventions?.length ?? '—' },
    { label:'Notices queued', value:current.dispatch?.count ?? '—' },
    { label:'Episodes recalled', value:current.retrieved.length },
    { label:'Policies retrieved', value:current.policies.length },
    { label:'Wall time', value:seconds(current.metrics.runtimeMs) },
  ] : [];
  return <GraphPanel title="Run diagnostics" sub="Inspect a recorded execution’s decisions, resource use, and agent activity."
    actions={<select aria-label="Diagnostic run" className="analytics-select" value={selected} onChange={event=>setSelected(event.target.value)}>
      <option value="example">Recorded hall closure</option>
      {presented && !history.some(item=>item.id===presented.id) && <option value={presented.id}>Current execution · {presented.id}</option>}
      {history.map(item=><option key={item.id} value={item.id}>{config.scenarios.find(x=>x.id===item.scenario)?.name} · {item.id}</option>)}
    </select>}>
    {error && <div className="error-banner" role="alert">{error}</div>}
    {current ? <div className="diagnostics-body">
      <div className="diagnostics-figures">
        <div className="diagnostics-summary"><strong>{config.scenarios.find(item=>item.id===current.scenario)?.name} · {current.assessment.status}</strong>
          <button className="text-link" onClick={()=>inspect(current)}>Open in live operations <ArrowRight size={14} /></button></div>
        <dl className="diagnostics-list">{values.map(item=><div key={item.label}><dt>{item.label}</dt>
          <dd>{typeof item.value==='number' ? numeric(item.value,0) : item.value}</dd></div>)}</dl>
      </div>
      <div className="diagnostics-events"><h3><Network size={15} /> Events by agent</h3>
        {latestEvent.map(([agent,count])=><div key={agent}><span>{agents[agent as keyof typeof agents]?.name ?? agent}</span>
          <i aria-hidden="true"><b style={{width:ratio(count/(latestEvent[0]?.[1] || 1))}} /></i>
          <strong>{count}</strong></div>)}
      </div>
    </div> : !error && <p className="analytics-loading">Loading recorded metrics…</p>}
  </GraphPanel>;
}

export function Analytics({ config, current, inspect, showImpact }: {
  config:Config;current?:Result;inspect:(result:Result)=>void;showImpact:(key:string)=>void;
}) {
  const [benchmark,setBenchmark]=useState<Benchmark>();
  const [impact,setImpact]=useState<Impact[]>([]);
  const [scenario,setScenario]=useState('');
  const [method,setMethod]=useState('');
  const [page,setPage]=useState(0);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    getJSON<Benchmark>('/api/benchmark').then(value=>{if(active)setBenchmark(value);}).catch(err=>{if(active)setError(err.message);});
    getJSON<Impact[]>('/api/impact').then(value=>{if(active)setImpact(value);}).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  const rows=useMemo(()=>benchmark?.runs.filter(row=>(!scenario||row.scenario===scenario)&&(!method||row.method===method)) ?? [],
    [benchmark,scenario,method]);
  const all=useMemo(()=>aggregate(rows),[rows]);
  const byMethod=useMemo(()=>config.methods.map(item=>({id:item.id,name:item.name,stats:aggregate(rows.filter(row=>row.method===item.id))}))
    .filter(item=>item.stats.samples),[config.methods,rows]);

  function filter(caseId:string,methodId:string) {
    setScenario(caseId); setMethod(methodId); setPage(0);
  }

  return <>
    <PageTitle kicker="RESEARCH / EVIDENCE" title="Analytics" subtitle="Inspect measured outcomes, execution costs, intervention impact, and individual runs."
      actions={<a className="button secondary" href="/api/benchmark.csv"><ArrowDownToLine size={16} /> Export benchmark</a>} />
    {error && <div className="error-banner" role="alert">{error}</div>}
    <section className="panel analytics-filter" aria-label="Benchmark filters">
      <div><Database size={18} /><div><strong>Measured benchmark</strong><small>{benchmark ? `${benchmark.cases.length} scenarios · ${benchmark.repeats} seeds per method · ${benchmark.engine === 'model' ? 'Local model' : 'Rule engine'}` : 'Loading measured trials'}</small></div></div>
      <label>Scenario<select aria-label="Analytics scenario" value={scenario} onChange={event=>filter(event.target.value,method)}>
        <option value="">All scenarios</option>{config.scenarios.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Reasoning method<select aria-label="Analytics method" value={method} onChange={event=>filter(scenario,event.target.value)}>
        <option value="">All methods</option>{config.methods.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <button className="button secondary compact" onClick={()=>filter('','')} disabled={!scenario&&!method}><RotateCcw size={14} /> Reset</button>
    </section>
    <div className="analytics-kpis">
      {[
        {icon:FlaskConical, label:'Measured trials', value:numeric(all.samples,0), caption:`${byMethod.length} reasoning methods`, color:'lavender'},
        {icon:ShieldCheck, label:'Valid plans', value:ratio(all.validity), caption:`${all.valid} of ${all.samples} passed validation`, color:'aqua'},
        {icon:Target, label:'Objective match', value:ratio(all.correctness), caption:`${all.optimal} matched the reference`, color:'amber'},
        {icon:Ticket, label:'Seat coverage', value:ratio(all.coverage), caption:'Mean share of affected students', color:'aqua'},
        {icon:Clock3, label:'Median runtime', value:seconds(all.median), caption:`${seconds(all.p90)} at the 90th percentile`, color:'coral'},
      ].map(({icon:Icon,label,value,caption,color})=><article className="panel analytics-kpi" key={label}>
        <span className={`case-icon ${color}`}><Icon size={17} /></span><span>{label}</span>
        <strong>{all.samples ? value : '—'}</strong><small>{caption}</small>
      </article>)}
    </div>
    {!!byMethod.length && <>
      <div className="analytics-pair"><OutcomePlot byMethod={byMethod} /><EfficiencyPlot rows={byMethod} /></div>
      <ScenarioMatrix config={config} trials={benchmark?.runs ?? []} scenario={scenario} method={method} focus={filter} />
    </>}
    {!!impact.length && <Interventions impact={impact} load={showImpact} />}
    <RunDiagnostics config={config} presented={current} inspect={inspect} />
    {!!byMethod.length && <MethodTable rows={byMethod} />}
    {benchmark && <TrialTable rows={rows} config={config} page={page} setPage={setPage} />}
    {!benchmark && !error && <div className="analytics-status"><Activity size={20} /> Loading benchmark data…</div>}
  </>;
}
