import '@fontsource-variable/inter/wght.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './style.css';
import './studio.css';
import './atlas.css';
import './fieldwork.css';
import './player.css';
import { StrictMode, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, RotateCcw, Check, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, AudioLines, BookOpen,
  CalendarClock, ChevronDown, ChevronRight, CircleHelp, ListChecks, Presentation,
  History as HistoryIcon, Map as MapIcon, MapPin, Maximize2, Menu, Minimize2, Network, Pause, Play, Search,
  ShieldCheck, SkipBack, SkipForward, SlidersHorizontal, X,
} from 'lucide-react';
import { MapView } from './MapView';
import { Compare } from './Compare';
import { Analytics } from './Analytics';
import { CommunicationStage, Transmission } from './CommunicationStage';
import { hallClosureChapters } from './guidedRun';
import { AgentNetwork, IncidentLibrary, Overview, PageTitle, ProtocolLibrary } from './StudioPages';
import { agentIds, agents, currentView, views, type View } from './registry';
import {
  clock, getJSON, latest, mapScope, streamRun, type AgentId, type Assessment, type Config, type Engine,
  type History, type InterventionPair, type Result, type Room, type Sitting, type Trace,
} from './types';

function Brand({ onClick }: { onClick: (event: MouseEvent<HTMLAnchorElement>) => void }) {
  return <a className="brand" href="/" onClick={onClick} aria-label="Campus Continuity home">
    <span className="brand-icon"><svg viewBox="0 0 30 30" width="26" height="26" fill="none" aria-hidden="true">
      <path d="M5 11.5 15 6l10 5.5-10 5.6L5 11.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="m5 15 10 5.5L25 15M5 18.5l10 5.5 10-5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg></span><span>Campus Continuity<small>OPERATIONS STUDIO</small></span>
  </a>;
}

function PanelTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <div className="panel-title">{icon}<h2>{children}</h2></div>;
}

function Empty({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <div className="empty">{icon}<p>{children}</p></div>;
}

function AgentAvatar({ id }: { id: AgentId }) {
  const { icon: Icon, color } = agents[id];
  return <span className={`agent-icon ${color}`}><Icon size={15} strokeWidth={1.75} /></span>;
}

function Replay({ events, cursor, setCursor, playing, setPlaying, running, filtered, setFilter }: {
  events: Trace[]; cursor: number; setCursor: (cursor: number) => void;
  playing: boolean; setPlaying: (playing: boolean) => void; running: boolean;
  filtered: AgentId | ''; setFilter: (id: AgentId | '') => void;
}) {
  const [expanded, setExpanded] = useState<number | null>(null);
  const [tab, setTab] = useState<'all' | 'signals'>('all');
  const visible = events.filter(event =>
    (!filtered || event.agent === filtered || event.to === filtered)
    && (tab === 'all' || ['broadcast', 'intervention', 'dispatch', 'proposal', 'memory', 'adaptation', 'reflection', 'revision', 'finish'].includes(event.kind)),
  );
  const feed = [...visible].reverse();
  return <section className="panel trace-panel">
    <div className="panel-header"><PanelTitle icon={<AudioLines size={17} />}>Execution trace</PanelTitle>
      <div className="trace-tabs" aria-label="Trace filters">
        <select className="trace-agent-select" aria-label="Filter trace by agent" value={filtered}
          onChange={event => setFilter(event.target.value as AgentId | '')}>
          <option value="">All agents</option>
          {agentIds.map(id => <option value={id} key={id}>{agents[id].name}</option>)}
        </select>
        <button className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}>All events</button>
        <button className={tab === 'signals' ? 'active' : ''} onClick={() => setTab('signals')}>Key events</button>
      </div>
    </div>
    <div className="replay-toolbar">
      <button className="icon-button" aria-label="Previous event" title="Previous event" disabled={!events.length || running || cursor <= 1}
        onClick={() => { setPlaying(false); setCursor(cursor - 1); }}><SkipBack size={15} /></button>
      <button className="icon-button play-control" aria-label={playing ? 'Pause replay' : 'Play replay'}
        title={playing ? 'Pause replay' : 'Play replay'} disabled={!events.length || running}
        onClick={() => { if (!playing && cursor >= events.length) setCursor(1); setPlaying(!playing); }}>
        {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
      </button>
      <button className="icon-button" aria-label="Next event" title="Next event" disabled={cursor >= events.length || running}
        onClick={() => { setPlaying(false); setCursor(cursor + 1); }}><SkipForward size={15} /></button>
      <input aria-label="Replay position" type="range" min={events.length ? 1 : 0} max={Math.max(1, events.length)}
        value={cursor} disabled={!events.length || running} style={{ '--progress': `${cursor / Math.max(1, events.length) * 100}%` } as React.CSSProperties}
        onChange={event => { setPlaying(false); setCursor(Number(event.target.value)); }} />
      <span className="mono">{String(cursor).padStart(2, '0')} / {String(events.length).padStart(2, '0')}</span>
    </div>
    {feed.length ? <div className="event-list">
      {feed.map(event => <article key={event.seq} className={`trace-event ${event.seq === cursor ? 'current' : ''} ${event.seq > cursor ? 'future' : ''}`}>
        <button className="trace-entry" onClick={() => {
          if (!running) { setPlaying(false); setCursor(event.seq); }
          setExpanded(expanded === event.seq ? null : event.seq);
        }} aria-expanded={expanded === event.seq}>
          <AgentAvatar id={event.agent} />
          <span className="event-copy"><strong>{event.title}</strong><small>{agents[event.agent].name}
            {event.to && <> <ArrowRight size={10} /> {event.to === 'all' ? 'All agents' : agents[event.to].name}</>} · {event.kind}</small></span>
          <time className="mono">{clock(event.minute)}</time><ChevronRight size={14} />
        </button>
        {expanded === event.seq && <div className="event-detail">
          <p>{event.detail}</p>
          {!!Object.keys(event.data).length && <details><summary>Event data</summary><pre>{JSON.stringify(event.data, null, 2)}</pre></details>}
        </div>}
      </article>)}
    </div> : <Empty icon={<Activity size={22} />}>{events.length ? 'No events match this filter.' : 'Run the simulation to follow agent messages and replay decisions.'}</Empty>}
  </section>;
}

function RoomDetails({ room, campus, assessment, result, queued }: {
  room: Room | undefined; campus?: Result['campus']; assessment?: Assessment; result?: Result; queued: boolean;
}) {
  if (!room) return null;
  const route = campus?.rooms[room.id];
  const later = campus?.laterRoutes?.[room.id];
  const ready = campus?.equipmentReady?.[room.id];
  const closed = campus?.closed.includes(room.id) || (!campus && queued);
  const equipment = campus?.equipmentDown.includes(room.id);
  return <section className="panel room-panel">
    <div className="panel-header"><PanelTitle icon={<MapPin size={16} />}>Room inspector</PanelTitle><span className="tag mono">{room.id}</span></div>
    <div className="room-content">
      <h3>{room.name}</h3>
      <p className={closed || equipment || route === null ? 'warn' : 'mint-text'}>
        <span className="status-dot" /> {closed ? 'Closed' : equipment ? ready ? `Equipment ready at ${clock(ready)}` : 'Equipment unavailable' : route === null ? later ? 'Transfer available at 10:30' : 'Step-free route blocked' : 'Available'}
      </p>
      <dl className="room-facts"><div><dt>Capacity</dt><dd>{room.capacity} seats</dd></div>
        <div><dt>Floor</dt><dd>{room.floor ? room.floor : 'Ground'}</dd></div>
        <div><dt>Equipment</dt><dd>{room.equipment === 'computer' ? 'Computer lab' : 'Standard'}</dd></div>
        <div><dt>Step-free</dt><dd>{!campus ? 'Awaiting run' : route ? `${route.minutes} min` : later ? `${later.minutes} min from 10:30` : 'Blocked'}</dd></div></dl>
      {assessment && <div className="assessment">
        <div><ShieldCheck size={15} /><strong>{assessment.status}</strong></div>
        <p>{assessment.seated} / {assessment.total} proposed seats · {assessment.issues.length} violations</p>
        {!!assessment.issues.length && <ul>{assessment.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
      </div>}
      {result?.retrieved.length ? <p className="memory-note"><BookOpen size={14} /> Retrieved incident {result.retrieved[0].runId}</p> : null}
    </div>
  </section>;
}

function RecoveryPlan({ config, plan, assessment, committed }: {
  config: Config; plan: Sitting[]; assessment: Assessment; committed: boolean;
}) {
  const placed = plan.reduce((total, row) => total + row.students, 0);
  return <section className="panel recovery-panel">
    <div className="panel-header">
      <div><PanelTitle icon={<CalendarClock size={16} />}>{committed ? 'Recovery plan' : 'Provisional plan'}</PanelTitle>
        <p>{placed} of {assessment.total} students placed · {assessment.total - placed} pending</p></div>
      <span className={`result-label ${assessment.status.toLowerCase()}`}>{assessment.status}</span>
    </div>
    {plan.length ? <div className="table-wrap"><table>
      <thead><tr><th>Exam</th><th>Room</th><th>Start</th><th>Students</th><th>Invigilation</th></tr></thead>
      <tbody>{plan.map(row => <tr key={`${row.cohort}-${row.room}-${row.start}`}>
        <td>{row.cohort}<small className="table-sub">Sections {row.sections.map(section => String.fromCharCode(65 + section)).join(', ')}</small></td>
        <td>{config.rooms.find(room => room.id === row.room)?.name ?? row.room}</td>
        <td className="mono">{clock(row.start)}</td><td>{row.students}</td>
        <td>{row.staff.map(person => config.staff[person] ?? person).join(', ') || 'Unassigned'}</td>
      </tr>)}</tbody>
    </table></div> : <Empty icon={<CalendarClock size={22} />}>All affected students are pending a valid assignment.</Empty>}
  </section>;
}

function AllocationSummary({ config, plan, assessment, committed }: {
  config:Config; plan:Sitting[]; assessment:Assessment; committed:boolean;
}) {
  const groups=new Map<string,{room:Room;start:number;seats:number}>();
  for (const row of plan) {
    const room=config.rooms.find(item=>item.id===row.room);
    if (!room) continue;
    const key=`${row.room}/${row.start}`;
    const previous=groups.get(key);
    groups.set(key,{room,start:row.start,seats:(previous?.seats ?? 0)+row.students});
  }
  if (!groups.size) return null;
  return <div className="allocation-visual" aria-label="Room capacity used">
    <div className="allocation-caption"><span>{committed?'Confirmed seating':'Proposed seating'}</span>
      <strong>{plan.reduce((sum,row)=>sum+row.students,0)} of {assessment.total}</strong><small>students placed</small></div>
    {[...groups.values()].map(({room,start,seats})=><article key={`${room.id}/${start}`} className="allocation-room">
      <div><MapPin size={17}/><h3>{room.name}</h3><time>{clock(start)}</time></div>
      <div className="allocation-meter" role="meter" aria-label={`${room.name} seating at ${clock(start)}`}
        aria-valuemin={0} aria-valuemax={room.capacity} aria-valuenow={Math.min(room.capacity,seats)}
        aria-valuetext={`${seats} of ${room.capacity} seats`}><i style={{width:`${Math.min(100,seats/room.capacity*100)}%`}}/></div>
      <p><strong>{seats}</strong> of {room.capacity} seats used</p>
    </article>)}
  </div>;
}

function HistoryPage({ config, openRun }: { config: Config; openRun: (id: string) => void }) {
  const [rows, setRows] = useState<History[]>();
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { getJSON<History[]>('/api/runs').then(setRows).catch(err => setError(err.message)); }, []);
  const visible = rows?.filter(row => {
    const name = config.scenarios.find(item => item.id === row.scenario)?.name ?? '';
    return `${name} ${row.id} ${row.assessment.status}`.toLowerCase().includes(query.trim().toLowerCase());
  });
  return <>
    <PageTitle kicker="RESEARCH / EXECUTION RECORDS" title="Run archive" subtitle="Reopen a recorded trace and inspect the decisions made during that session." />
    <div className="protocol-search"><Search size={18} /><input type="search" aria-label="Search runs"
      value={query} onChange={event => setQuery(event.target.value)} placeholder="Find a scenario, run ID, or outcome" /></div>
    <section className="panel history-panel">
      <div className="panel-header"><PanelTitle icon={<HistoryIcon size={17} />}>Recorded sessions</PanelTitle>
        <span className="tag">{visible?.length ?? 0} runs</span></div>
      {error ? <p className="error-banner">{error}</p> : visible?.length ? <div className="table-wrap"><table>
        <thead><tr><th>Scenario</th><th>Method</th><th>Engine</th><th>Outcome</th><th>Date</th><th><span className="sr-only">Replay</span></th></tr></thead>
        <tbody>{visible.map(row => <tr key={row.id}>
          <td>{config.scenarios.find(item => item.id === row.scenario)?.name}<small className="table-sub mono">{row.id}</small></td>
          <td>{config.methods.find(item => item.id === row.method)?.name}</td><td>{row.engine === 'model' ? 'LLM' : 'Rules'}</td>
          <td><span className={`result-label ${row.assessment.status.toLowerCase()}`}>{row.assessment.status}</span></td>
          <td>{new Date(row.created).toLocaleString()}</td>
          <td><button className="icon-button" aria-label={`Replay ${row.id}`} onClick={() => openRun(row.id)}><ArrowUpRight size={16} /></button></td>
        </tr>)}</tbody>
      </table></div> : <Empty icon={<HistoryIcon size={22} />}>{rows?.length ? 'No sessions match your search.' : rows ? 'Run a simulation to create the first session.' : 'Loading sessions…'}</Empty>}
    </section>
  </>;
}

function scopeId() {
  const key = 'continuity-scope';
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const created = globalThis.crypto?.randomUUID?.() ?? `session-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  localStorage.setItem(key, created);
  return created;
}

function App() {
  const [view, setView] = useState<View>(currentView);
  const [config, setConfig] = useState<Config>();
  const [scenarioId, setScenario] = useState('hall-closure');
  const [settings, setSettings] = useState({ method: 'reflect', engine: 'rules' as Engine, memory: true, staged: true, support: true });
  const [events, setEvents] = useState<Trace[]>([]);
  const [result, setResult] = useState<Result>();
  const [running, setRunning] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [guided, setGuided] = useState<number | null>(null);
  const [guideReplays,setGuideReplays]=useState(0);
  const [stage, setStage] = useState<'messages' | 'map' | 'plan'>('map');
  const [auto,setAuto]=useState(false);
  const [cameraReset,setCameraReset]=useState(0);
  const [held,setHeld]=useState(false);
  const [follow,setFollow]=useState(true);
  const [focused,setFocused]=useState(false);
  const focusButton=useRef<HTMLButtonElement>(null);
  const visualStage=useRef<HTMLElement>(null);
  const [customReady,setCustomReady] = useState(false);
  const size = useRef(0);
  const [selected, setSelected] = useState('AT');
  const [filter, setFilter] = useState<AgentId | ''>('');
  const [tab, setTab] = useState<'trace' | 'plan'>('trace');
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState('');
  const [scope] = useState(scopeId);
  const [loadingExample,setLoadingExample] = useState(false);
  const guide = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const handler = () => { setView(currentView()); setFocused(false); setMenuOpen(false); };
    window.addEventListener('popstate', handler);
    window.addEventListener('hashchange', handler);
    getJSON<Config>('/api/config').then(response => {
      setConfig(response);
      setSettings(current => ({ ...current, engine: response.modelAvailable ? 'model' : 'rules' }));
    }).catch(err => setError(err.message));
    return () => {
      window.removeEventListener('popstate', handler);
      window.removeEventListener('hashchange', handler);
    };
  }, []);

  const playbackKind=events.at(cursor-1)?.kind;
  useEffect(() => {
    if (!playing) return;
    const delay=playbackKind==='broadcast' ? 2250 : playbackKind==='message' ? 1750 : 840;
    const interval=window.setInterval(()=>setCursor(value=>Math.min(size.current,value+1)),delay);
    return ()=>window.clearInterval(interval);
  },[playing,cursor,playbackKind]);

  useEffect(() => {
    if (playing && !running && cursor >= events.length) setPlaying(false);
  }, [cursor,events.length,playing,running]);

  const isGuided=guided!==null;
  const chapters = useMemo(() => result && isGuided ? hallClosureChapters(result) : [], [result,isGuided]);
  const chapter = guided === null ? undefined : chapters[guided];

  useEffect(() => {
    if (!chapter || held || view!=='operations') return;
    const index = chapter.events.findIndex(event => event.seq === cursor);
    const nextEvent=chapter.events[index+1];
    if(index<0 || (!nextEvent&&!auto))return;
    const timer=window.setTimeout(()=>{
      if(nextEvent){
        setCursor(nextEvent.seq);
        if(follow){
          if(['proposal','revision','finish'].includes(nextEvent.kind))setStage('map');
          if(nextEvent.kind==='message')setStage('messages');
        }
      }else if(guided!==null&&guided+1<chapters.length){
        showChapter(guided+1);
      }else{
        setAuto(false);
        showFinal();
      }
    }, nextEvent ? 3000 : 4600);
    return ()=>window.clearTimeout(timer);
  }, [chapter,cursor,guideReplays,auto,held,follow,view]);

  useEffect(() => {
    if (!focused) return;
    const previous=document.body.style.overflow;
    document.body.style.overflow='hidden';
    focusButton.current?.focus();
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'&&!visualStage.current?.querySelector('.atlas-expanded')) {setFocused(false);focusButton.current?.focus();}
    };
    window.addEventListener('keydown',escape);
    return ()=>{
      document.body.style.overflow=previous;
      window.removeEventListener('keydown',escape);
    };
  },[focused]);

  const route = views.find(item => item.id === view)!;
  const scenario = config?.scenarios.find(item => item.id === scenarioId);
  const activeMethod = config?.methods.find(item => item.id === settings.method);
  const shown = events.slice(0, cursor);
  const currentEvent = shown.at(-1);
  const campus = latest(shown, event => event.data.campus);
  const plan = latest(shown, event => event.data.plan) ?? [];
  const assessment = latest(shown, event => event.data.assessment);
  const mapData=useMemo(()=>config?mapScope(config,scenario?.extended):undefined,[config,scenario?.extended]);
  const incident = scenario?.incidents[0];
  const queued = incident?.kind === 'closure' ? incident.targets : [];
  const room = config?.rooms.find(item => item.id === selected);
  const mode = settings.engine === 'model' ? 'Local model' : 'Rule engine';

  function go(destination: View) {
    const next = views.find(item => item.id === destination);
    if (!next) return;
    if (window.location.pathname !== next.path || window.location.hash) {
      window.history.pushState({}, '', next.path);
    }
    setView(destination);
    setFocused(false);
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }

  function navigate(event: MouseEvent<HTMLAnchorElement>, destination: View) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    go(destination);
  }

  function clearRun() {
    size.current=0;
    setPlaying(false); setGuided(null); setFocused(false); setStage('map');setAuto(false);setHeld(false);setFollow(true); setResult(undefined); setEvents([]); setCursor(0);
    setFilter(''); setError(''); setTab('trace');
  }

  function selectCase(id: string) {
    if (running || id === scenarioId) return;
    const next = config?.scenarios.find(item => item.id === id);
    if (!next) return;
    clearRun();
    setScenario(id);
    setSettings(current => ({ ...current, staged: next.staggable, support: true }));
    setSelected(next.cohorts[0]?.origin ?? 'AT');
  }

  function changeSettings(update: Partial<typeof settings>) {
    clearRun();
    setSettings(current => ({ ...current, ...update }));
  }

  async function startRun() {
    clearRun();
    setRunning(true);
    setPlaying(true);
    try {
      const data = await streamRun({ scenario: scenarioId, ...settings, scope, seed: 31 }, event => {
        size.current=event.seq;
        setEvents(previous => [...previous,event]);
        if (event.seq===1) setCursor(1);
      });
      setResult(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  }

  function inspectRun(run: Result, cue?: number) {
    if (running) {
      setError('Wait for the active simulation to finish before opening a saved run.');
      return;
    }
    clearRun();
    setScenario(run.scenario);
    setSettings({ method: run.method, engine: config?.modelAvailable ? run.engine : 'rules', staged: run.staged, memory: true, support: run.support ?? true });
    setSelected(config?.scenarios.find(item => item.id === run.scenario)?.cohorts[0]?.origin ?? 'AT');
    size.current=run.events.length;
    setEvents(run.events); setCursor(cue ?? run.events.length); setResult(run);
    go('operations');
  }

  async function openRun(id: string) {
    try {
      inspectRun(await getJSON<Result>(`/api/runs/${id}`));
    } catch (err) { setError((err as Error).message); }
  }

  async function showExample(key: string) {
    if (running || loadingExample) return;
    setLoadingExample(true);
    try {
      const payload = await getJSON<Result | InterventionPair>(`/api/examples/${key}`);
      const run = 'pair' in payload ? payload.pair.enabled : payload;
      const start = key === 'reflection' ? hallClosureChapters(run)[0]?.events[0]?.seq : undefined;
      guide.current?.close();
      inspectRun(run,start);
      if (start !== undefined) setGuided(0);
    } catch (err) {
      setError((err as Error).message);
      guide.current?.close();
    } finally {
      setLoadingExample(false);
    }
  }

  function saveTrace() {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `campus-run-${result.id}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }

  function showChapter(index: number) {
    const target=chapters[index]?.events[0];
    if(!target) return;
    setGuided(index);
    setCursor(target.seq);
    setPlaying(false);
    setHeld(false);
    if(follow || stage==='plan') setStage(index===1||index===3||index===0&&auto?'messages':'map');
  }

  function playChapter() {
    if (!chapter) return;
    showChapter(guided??0);
    setGuideReplays(value=>value+1);
  }

  function showFinal() {
    if (!result) return;
    setPlaying(false);
    setAuto(false);
    setCursor(events.length);
    setStage('plan');
    requestAnimationFrame(()=>visualStage.current?.scrollIntoView({block:'start'}));
  }

  const stages = [
    { id:'map', label:'Campus map', icon:MapIcon },
    { id:'messages', label:'Agent messages', icon:Network },
    { id:'plan', label:'Room assignments', icon:ListChecks },
  ] as const;
  const stepIndex = guided ?? 0;

  const onStage=view==='operations'&&(events.length>0||running);
  const lastChapter=stepIndex===chapters.length-1;
  const selectView=(next:typeof stage)=>{setFollow(false);setStage(next);if(auto){setHeld(true);setAuto(false);}};
  const pauseDemo=()=>{
    if(auto){setAuto(false);setHeld(true);}
    else {
      if(stage==='plan'||(lastChapter&&currentEvent?.kind==='finish')){
        setGuided(0);setCursor(chapters[0].events[0].seq);setStage('messages');
      }
      if(stepIndex===0)setStage('messages');
      setCameraReset(v=>v+1);setAuto(true);setHeld(false);setFollow(true);
    }
  };
  useEffect(()=>{
    if(!onStage || !chapter)return;
    const keys=(e:KeyboardEvent)=>{
      if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||guide.current?.open||menuOpen)return;
      if(e.target instanceof HTMLElement && (e.target.isContentEditable||e.target.closest('input,select,textarea,details'))) return;
      if(e.key==='ArrowLeft'&&stepIndex>0){ e.preventDefault();showChapter(stepIndex-1); }
      if(e.key==='ArrowRight'){ e.preventDefault();if(lastChapter)showFinal();else showChapter(stepIndex+1); }
    };
    window.addEventListener('keydown',keys);
    return ()=>window.removeEventListener('keydown',keys);
  });
  const simulation = config && scenario && <div className="simulation-workspace">
    {!onStage && <PageTitle kicker="CAMPUS SIMULATION" title="Simulation"
      subtitle={scenario.name+' · '+scenario.studentCount+' students affected'}/>}
    {!events.length && !running ? <div className="simulation-launch">
      <section className="panel launch-card launch-guide">
        <span className="launch-icon"><Presentation size={23} /></span>
        <div><h2>Start with the guided demo</h2><p>Follow a recorded hall closure in five steps. You’ll see who sends each message and why the first room plan changes.</p></div>
        <button className={`button ${customReady?'secondary':'primary'}`} onClick={()=>showExample('reflection')} disabled={loadingExample}>
          {loadingExample?'Opening demo…':'Start guided demo'} <ArrowRight size={16} />
        </button>
      </section>
      <section className="panel launch-card">
        <span className="launch-icon"><Play size={23} /></span>
        <div><h2>Run {scenario.name.toLowerCase()}</h2><p>Use {activeMethod?.name} to simulate this incident and watch the messages arrive as the agents work.</p></div>
        <div className="launch-actions"><button className={`button ${customReady?'primary':'secondary'}`} onClick={startRun}><Play size={15} /> Run simulation</button>
          <button className="text-link" onClick={()=>go('incidents')}>Choose another scenario <ArrowUpRight size={15}/></button></div>
      </section>
    </div> : <>
      <section ref={visualStage} className={`simulation-stage ${focused?'simulation-focused':''}`}
        role={focused?'dialog':undefined} aria-modal={focused||undefined} aria-label="Simulation visualization">
        <header className="player-header">
          <div className="player-title">
            {!focused&&<button className="icon-button mobile-menu" aria-label="Open navigation" aria-expanded={menuOpen} onClick={()=>setMenuOpen(true)}><Menu size={20}/></button>}
            <div><small>{chapter?'Guided demo':running?'Live simulation':'Run replay'}</small><h1>{scenario.name}</h1></div>
          </div>
          <div className="simulation-tabs" aria-label="Simulation view">{stages.map(({id,label,icon:Icon})=>
            <button type="button" key={id} aria-pressed={stage===id} onClick={()=>selectView(id)}><Icon size={16}/>{label}</button>)}</div>
          <div className="player-tools">
            {!focused && <button className="icon-button" title="Presentation guide" aria-label="Open presentation guide" onClick={()=>guide.current?.showModal()}><CircleHelp size={17}/></button>}
            {!focused && <a href="/api/project-package" className="icon-button" aria-label="Download project" title="Download project"><ArrowDownToLine size={17}/></a>}
            <button ref={focusButton} type="button" className="button secondary compact" onClick={()=>setFocused(value=>!value)}>
              {focused ? <Minimize2 size={15}/> : <Maximize2 size={15}/>} {focused?'Exit focus':'Focus view'}
            </button>
          </div>
        </header>
        <div className="player-screen">
          <div className="map-screen" aria-hidden={stage!=='map'} inert={stage!=='map'}>
            {mapData&&<MapView {...mapData} campus={campus} plan={plan} queued={queued} selected={selected} onSelect={setSelected}
              caption={scenario.name} embedded restore={cameraReset} sleeping={stage!=='map'} dock={<Transmission key={guideReplays} event={currentEvent} open={()=>selectView('messages')}/>}/>}
          </div>
          {stage==='messages' && <CommunicationStage event={currentEvent} key={guideReplays}/>}
          {stage==='plan' && <div className="plan-screen">
            {assessment ? <>
              <AllocationSummary config={config} plan={plan} assessment={assessment} committed={currentEvent?.kind==='finish'}/>
              <RecoveryPlan config={config} plan={plan} assessment={assessment} committed={currentEvent?.kind==='finish'}/>
            </> : <Empty icon={<ListChecks size={24}/>}>
              The agents are still looking for rooms. {chapter?<button className="text-link" onClick={()=>{setGuided(chapters.length-1);showFinal();}}>Jump to the final assignments <ArrowRight size={14}/></button>:'A plan appears after the first proposal.'}
            </Empty>}
          </div>}
        </div>
        {chapter ? <section className="story-panel" aria-label="Guided demo controls">
          <div className="story-row">
            <div className="story-text" key={chapter.label} aria-live="polite">
              <small>Step {stepIndex+1} of {chapters.length} <i/> {chapter.figure} {chapter.figureLabel}</small>
              <h2>{chapter.title}</h2><p>{chapter.explanation}</p>
            </div>
            <div className="story-actions">
              <button type="button" className="button secondary" onClick={pauseDemo}>{auto?<Pause size={15}/>:<Play size={15}/>}
                {auto?'Pause':held?'Resume':lastChapter&&stage==='plan'?'Play again':'Play all'}</button>
              <button type="button" className="button secondary" aria-label="Back" title="Back" disabled={stepIndex===0} onClick={()=>showChapter(stepIndex-1)}><ArrowLeft size={16}/></button>
              {!lastChapter ? <button type="button" className="button primary" onClick={()=>showChapter(stepIndex+1)}>Next: {chapters[stepIndex+1].label} <ArrowRight size={16}/></button>
                :stage==='plan'?<button type="button" className="button primary" onClick={()=>go('incidents')}>Try another scenario <ArrowRight size={16}/></button>
                :<button type="button" className="button primary" onClick={showFinal}>See room assignments <ArrowRight size={16}/></button>}
            </div>
          </div>
          <div className="story-progress">
            <div className="story-stops" aria-label="Demo steps">
              {chapters.map((item,index)=><button key={item.label} type="button" aria-label={'Step '+(index+1)+', '+item.label} aria-current={index===stepIndex?'step':undefined}
                className={index<stepIndex?'visited':''} onClick={()=>showChapter(index)}>
                <i>{index<stepIndex?<Check size={12}/>:index+1}</i><span>{item.label}</span></button>)}
            </div>
            <button type="button" className="text-link" onClick={playChapter} title="Replay this step" aria-label="Replay this step"><RotateCcw size={14}/><span>Replay this step</span></button>
          </div>
        </section> : <section className="panel run-transport" aria-label="Replay controls">
        <div><i className={`simulation-dot ${running || playing ? 'active' : ''}`} />
          <div><strong>{running ? 'Simulation running' : cursor>=events.length && result ? result.assessment.status : 'Run replay'}</strong>
          <small>{activeMethod?.name} · {result ? result.engine==='model' ? 'Local model' : 'Rule engine' : mode}</small></div></div>
        <div className="run-transport-actions">
          <button className="button secondary compact" onClick={()=>{
            if (cursor>=events.length && !running) setCursor(1);
            setPlaying(value=>!value);
          }}>{playing ? <Pause size={14}/> : <Play size={14}/>} {playing?'Pause':'Play replay'}</button>
          {result && <button className="button secondary compact" onClick={showFinal}>See result <ArrowRight size={14}/></button>}
        </div>
        <label className="run-scrubber"><span>Event {cursor} of {events.length}</span><input aria-label="Run replay position"
          type="range" min={events.length?1:0} max={Math.max(1,events.length)} value={cursor}
          onChange={event=>{setPlaying(false);setCursor(Number(event.target.value));}}/></label>
      </section>}
      </section>
      <div className="below-player">
      {chapter && <button className="text-link leave-guide" onClick={()=>{setGuided(null);setAuto(false);setPlaying(false);}}>Explore on my own <ArrowUpRight size={14}/></button>}
      {stage==='map' && <details className="panel simulation-more map-details"><summary><span><MapPin size={17}/> Selected room details</span> <ChevronDown size={16}/></summary>
        <RoomDetails room={room} campus={campus} assessment={assessment} result={result} queued={queued.includes(selected)}/>
      </details>}
      <details className="panel simulation-more">
        <summary><span><Activity size={18}/> Technical details</span><ChevronDown size={17}/></summary>
        <div className="ops-workbench">
          <div className="ops-tabrow">
            <div className="segment" aria-label="Technical output">
              <button aria-pressed={tab==='trace'} onClick={()=>setTab('trace')}>Execution trace</button>
              <button aria-pressed={tab==='plan'} onClick={()=>setTab('plan')}>Recovery plan</button>
            </div>
            {result && <button className="button secondary compact" onClick={saveTrace}><ArrowDownToLine size={15} /> Export trace</button>}
          </div>
          {tab==='trace' ? <Replay events={events} cursor={cursor} setCursor={value=>{setGuided(null);setCursor(value);}} playing={playing}
            setPlaying={value=>{setGuided(null);setPlaying(value);}} running={running} filtered={filter} setFilter={setFilter}/>
            : assessment ? <RecoveryPlan config={config} plan={plan} assessment={assessment} committed={currentEvent?.kind==='finish'}/>
            : <Empty icon={<CalendarClock size={22}/>}>A recovery plan will appear once proposed.</Empty>}
        </div>
      </details>
      {!chapter && !running && result && <div className="new-simulation">
        <button className="button secondary" onClick={()=>{clearRun();setCustomReady(false);}}>Start another simulation <ArrowRight size={15}/></button>
      </div>}
    </div></>}
  </div>;

  return <div className={`app-shell studio-shell ${onStage?"showing-player":""}`}>
    {menuOpen && <button className="sidebar-overlay" aria-label="Close navigation" onClick={() => setMenuOpen(false)} />}
    <aside className={`studio-sidebar ${menuOpen ? 'shown' : ''}`}>
      <Brand onClick={event => navigate(event, 'overview')} />
      <nav aria-label="Main navigation">
        {['Workspace', 'Research'].map(section => <div className="nav-group" key={section}>
          <span>{section}</span>
          {views.filter(item => item.section === section).map(({ id, path, label, icon: Icon }) =>
            <a key={id} href={path} aria-current={view === id ? 'page' : undefined} onClick={event => navigate(event, id)}>
              <Icon size={17} strokeWidth={1.8} /> {label}{id === 'operations' && running && <i className="status-dot" />}
            </a>)}
        </div>)}
      </nav>
      <div className="sidebar-footer">
        <div className="sidebar-environment"><span className="system-status"><i /> SIMULATION ENVIRONMENT</span><p>Fictional campus · Academic exercise</p></div>
        <button className="sidebar-help" aria-label="Open project guide" onClick={() => guide.current?.showModal()}><CircleHelp size={17} /> Project guide <ArrowUpRight size={14} /></button>
      </div>
    </aside>

    <div className="studio-body">
      {!onStage&&<header className="studio-topbar"><div>
        <button className="icon-button mobile-menu" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}><Menu size={20} /></button>
        <span>Campus Continuity</span><ChevronRight size={13} /><strong>{route.label}</strong></div>
        <div><span className="runtime-chip"><i className="status-dot" /> {config ? mode : 'Connecting'}</span>
          <button className="top-presentation" onClick={()=>guide.current?.showModal()} aria-label="Open presentation guide"><Presentation size={16} /><span>Demo guide</span></button>
          <a href="/api/project-package" className="top-download" aria-label="Download project" title="Download project"><ArrowDownToLine size={17} /></a></div>
      </header>}
      <main className="workspace studio-workspace" key={view}>
        {error && <div className="error-banner" role="alert">{error}<button className="icon-button" aria-label="Dismiss error" onClick={() => setError('')}><X size={15} /></button></div>}
        {!config ? <div className="loading-screen"><span className="spinner" /> Loading Campus Continuity…</div> :
          view === 'overview' ? <Overview config={config} selectCase={id => { selectCase(id); go('incidents'); }} go={go}
            launch={()=>showExample('reflection')} loading={loadingExample || running} /> :
          view === 'incidents' && scenario ? <IncidentLibrary config={config} scenario={scenario} settings={settings}
            running={running} select={selectCase} change={changeSettings} launch={() => { clearRun();setCustomReady(true);go('operations'); }} /> :
          view === 'agents' ? <AgentNetwork events={events} /> :
          view === 'experiments' ? <Compare config={config} engine={settings.engine} scope={scope} inspectRun={inspectRun} goAnalytics={()=>go('analytics')} /> :
          view === 'analytics' ? <Analytics config={config} current={result} inspect={inspectRun} showImpact={showExample} /> :
          view === 'runs' ? <HistoryPage config={config} openRun={openRun} /> :
          view === 'protocols' ? <ProtocolLibrary config={config} /> : simulation}
        <footer className="footer"><span>Campus Continuity · Agent-based modeling</span><span>{agentIds.length} decision-making roles</span></footer>
      </main>
    </div>

    <dialog ref={guide} className="guide-dialog presenter-dialog" onClick={event => { if (event.target === guide.current) guide.current?.close(); }}>
      <div className="guide-header"><PanelTitle icon={<Presentation size={19} />}>Presentation guide</PanelTitle>
        <button className="icon-button" aria-label="Close guide" onClick={() => guide.current?.close()}><X size={19} /></button></div>
      <p className="presenter-intro">A five-minute walkthrough of the simulator, a decision that changed, and the measured results.</p>
      <ol className="presenter-steps">
        <li><div><strong>Introduce the incident</strong><p>Atlas Hall closes during exam operations. Facilities checks rooms, Accessibility verifies routes, and the Coordinator proposes a plan.</p></div></li>
        <li><div><strong>Show the decision change</strong><p>Press Play all to watch the map and agent messages together. Use Next to present the five steps at your own pace.</p></div></li>
        <li><div><strong>Show the evidence</strong><p>Open Analytics to explain validity, objective match, and runtime. In Experiment Lab, the recorded support comparison isolates the backup uplink’s effect.</p></div></li>
      </ol>
      <div className="guide-actions">
        <button className="button primary" disabled={loadingExample || running} onClick={()=>showExample('reflection')}><Play size={14} /> {loadingExample ? 'Opening replay…' : 'Open recorded demo'}</button>
        <a className="button secondary" href="/assets/campus-tour.mp4" download><ArrowDownToLine size={15}/> Demo video</a>
        <a className="button secondary" href="/api/presenter-guide"><BookOpen size={15} /> Full walkthrough</a>
        <a className="button secondary" href="/api/project-package"><ArrowDownToLine size={15} /> Download project</a>
      </div>
    </dialog>
  </div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
