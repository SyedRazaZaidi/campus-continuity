import { ArrowRight, ArrowUpRight, FlaskConical, GitCompareArrows, Play, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { MapView } from './MapView';
import { PageTitle } from './StudioPages';
import { getJSON, latest, mapScope, streamRun, type Config, type Engine, type InterventionPair, type Result } from './types';

const format = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 1 });
const finalSeats = (item: Result) => item.assessment.valid ? item.assessment.seated : 0;

function replayState(result: Result | undefined, position: number) {
  const events = result?.events.slice(0, Math.max(1, Math.ceil(result.events.length*position/100))) ?? [];
  return {
    campus: latest(events, event => event.data.campus),
    plan: latest(events, event => event.data.plan) ?? [],
    event: events.at(-1),
  };
}

export function Compare({ config, engine, scope, inspectRun, goAnalytics }: {
  config: Config; engine: Engine; scope: string; inspectRun: (run: Result) => void; goAnalytics: () => void;
}) {
  const [scenario, setScenario] = useState('hall-closure');
  const [left, setLeft] = useState('direct');
  const [right, setRight] = useState('reflect');
  const [runEngine, setRunEngine] = useState<Engine>(engine);
  const [comparison, setComparison] = useState<Result[]>([]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [room, setRoom] = useState('AT');
  const [position, setPosition] = useState(100);
  const [playing, setPlaying] = useState(false);
  const [side, setSide] = useState(0);
  const [testSupport, setTestSupport] = useState(false);
  const [recorded, setRecorded] = useState(false);
  const selectedCase = config.scenarios.find(item => item.id === (comparison[0]?.scenario ?? scenario));
  const extended = selectedCase?.extended ?? false;
  const mapData=useMemo(()=>mapScope(config,extended),[config,extended]);
  const active = comparison[side];
  const snapshots = comparison.map(item => replayState(item,position));
  const current = snapshots[side];

  useEffect(() => {
    if (!playing) return;
    const interval = window.setInterval(() => setPosition(value => Math.min(100,value+4)),260);
    return () => window.clearInterval(interval);
  }, [playing]);

  useEffect(() => {
    if (position >= 100 && playing) setPlaying(false);
  }, [playing,position]);

  function resetComparison() {
    setComparison([]);
    setRecorded(false);
    setPlaying(false);
    setPosition(100);
    setSide(0);
  }

  async function runPair() {
    resetComparison();
    setError('');
    try {
      for (const [index, method] of [left,right].entries()) {
        setStatus(`Running ${index===0 ? 'A' : 'B'}…`);
        const output = await streamRun({ scenario, method, engine:runEngine, seed:31,scope,
          staged:false,memory:false,support:!extended || !testSupport || index===1 }, () => {});
        setComparison(previous => [...previous,output]);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStatus('');
    }
  }

  async function loadExample() {
    setError('');
    setStatus('Opening example…');
    try {
      const record=await getJSON<InterventionPair>('/api/examples/infrastructure');
      const {disabled,enabled}=record.pair;
      setScenario(enabled.scenario); setLeft(disabled.method); setRight(enabled.method); setRunEngine(enabled.engine);
      setTestSupport(true); setComparison([disabled,enabled]); setSide(1); setPosition(100); setPlaying(false);
      setRecorded(true); setRoom('BY');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStatus('');
    }
  }

  const comparisonReady = comparison.length===2;
  const delta = comparisonReady ? finalSeats(comparison[1])-finalSeats(comparison[0]) : 0;
  const noRunSubtitle = 'Start a paired run or load the recorded infrastructure example.';
  return <>
    <PageTitle kicker="RESEARCH / COMPARISON" title="Experiment lab"
      subtitle="Replay two strategies on the same campus. Switch between runs without moving the camera."
      actions={<button className="button secondary" onClick={goAnalytics}>View analytics <ArrowUpRight size={16} /></button>} />
    {error && <div className="error-banner" role="alert">{error}</div>}
    <section className="panel comparison-lab atlas-lab">
      <div className="studio-panel-head">
        <div><h2><SlidersHorizontal size={17} /> Paired simulation</h2><p>Choose the scenario, reasoning modes, and execution engine.</p></div>
        <button className="button secondary compact" onClick={loadExample} disabled={!!status}><FlaskConical size={15} /> Load recorded example</button>
      </div>
      <div className="comparison-controls atlas-comparison-controls">
        <label>Incident<select aria-label="Incident" value={scenario} onChange={event => {
          const id = event.target.value;
          setScenario(id); setRoom(config.scenarios.find(item=>item.id===id)?.cohorts[0]?.origin ?? 'AT'); resetComparison();
        }} disabled={!!status}>{config.scenarios.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Method A<select aria-label="Method A" disabled={!!status} value={left} onChange={event=>{ setLeft(event.target.value); resetComparison(); }}>
          {config.methods.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Method B<select aria-label="Method B" disabled={!!status} value={right} onChange={event=>{ setRight(event.target.value); resetComparison(); }}>
          {config.methods.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Engine<select aria-label="Comparison engine" value={runEngine} disabled={!!status}
          onChange={event => {setRunEngine(event.target.value as Engine); resetComparison();}}>
          {config.modelAvailable && <option value="model">Local model</option>}<option value="rules">Rules</option></select></label>
        <button className="button primary" onClick={runPair} disabled={!!status}>
          {status ? <span className="spinner" /> : <Play size={14} fill="currentColor" />}{status || 'Run comparison'}
        </button>
      </div>
      {extended && <label className="switch-label comparison-switch"><input type="checkbox" checked={testSupport} disabled={!!status}
        onChange={event=>{setTestSupport(event.target.checked); resetComparison();}} /><span>Disable support interventions for Method A</span></label>}
    </section>

    <section className="panel compare-atlas-panel">
      <header className="studio-panel-head comparison-stage-heading">
        <div><h2><GitCompareArrows size={17} /> Shared campus view</h2><p>{active
          ? `${current?.event?.title ?? 'Run ready'}${recorded ? ' · Recorded example' : ''}` : noRunSubtitle}</p></div>
        {comparison.length > 0 && <div className="segment" aria-label="View comparison run">{comparison.map((item,index) =>
          <button type="button" key={item.id} aria-pressed={index===side} onClick={()=>setSide(index)}>
            Run {index===0 ? 'A' : 'B'}
          </button>)}</div>}
      </header>
      {comparisonReady && <div className="shared-replay">
        <button className="icon-button" aria-label={playing ? 'Pause comparison replay' : 'Play comparison replay'}
          title={playing ? 'Pause comparison replay' : 'Play comparison replay'}
          onClick={() => { if (position===100) setPosition(0); setPlaying(value => !value); }}>
          {playing ? <span className="atlas-pause" /> : <Play size={15} />}
        </button>
        <label>Replay progress<input type="range" min="0" max="100" value={position} aria-valuetext={`${position} percent`}
          onChange={event=>{setPlaying(false);setPosition(Number(event.target.value));}} /></label>
        <span className="mono">{position}%</span>
        <button className="icon-button" aria-label="Restart comparison replay" title="Restart comparison replay"
          onClick={()=>{setPlaying(false);setPosition(0);}}><RotateCcw size={15} /></button>
      </div>}
      <MapView {...mapData} campus={current?.campus} plan={current?.plan ?? []} selected={room}
        onSelect={setRoom} queued={selectedCase?.incidents[0]?.kind==='closure' ? selectedCase.incidents[0].targets : []}
        difference={comparisonReady ? {a:snapshots[0].plan,b:snapshots[1].plan} : undefined}
        caption={active ? `Run ${side===0 ? 'A' : 'B'} · ${config.methods.find(item=>item.id===active.method)?.name}` : selectedCase?.name} />
    </section>
    {!!comparison.length && <section className="paired-outcomes" aria-label="Final outcomes">
      {comparison.map((item,index)=><article key={item.id} className={`panel pair-score ${index===side ? 'pair-selected' : ''}`}>
        <div className="pair-score-heading"><span className="pair-letter">{index===0 ? 'A' : 'B'}</span><div>
          <h2>{config.methods.find(method=>method.id===item.method)?.name}</h2><p>{item.assessment.status}{extended ? ` · Support ${item.support===false ? 'off' : 'on'}` : ''}</p>
        </div><button className="text-link" onClick={()=>inspectRun(item)}>Open replay <ArrowRight size={14} /></button></div>
        <div className="pair-score-metrics"><div><strong>{finalSeats(item)}/{item.assessment.total}</strong><span>Final seats</span></div>
          <div><strong>{format(item.metrics.runtimeMs)} ms</strong><span>Runtime</span></div>
          <div><strong>{item.metrics.modelCalls}</strong><span>Model calls</span></div>
          <div><strong>{item.interventions?.length ?? 0}</strong><span>Interventions</span></div></div>
      </article>)}
      {comparisonReady && <p className="pair-delta">Run B seats {delta===0 ? 'the same number of students as Run A.' : `${Math.abs(delta)} ${delta>0 ? 'more' : 'fewer'} students than Run A.`}</p>}
    </section>}
  </>;
}
