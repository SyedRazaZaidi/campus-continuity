import { Canvas } from '@react-three/fiber';
import { Accessibility, Building2, ChartNoAxesColumn, Crosshair, GitCompareArrows, Layers3,
  Maximize2, Minimize2, Minus, Plus, RotateCw, LocateFixed, Pause, Play, Tags, X } from 'lucide-react';
import { Component, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { CameraRig, Indicators, Sun } from './CampusScene';
import { Architecture } from './Architecture';
import { CampusRenderer } from './CampusRenderer';
import { Park, Water } from './Park';
import { AnimationClock, Transit, Flows } from './CampusMotion';
import { campusPoints, expandedCampus, getRoute, planRoutes, roomState, seatsByRoom,
  stateColor, stateName, plotRoom, type Layer, type MapEdge } from './mapState';
import type { Campus, Room, Sitting } from './types';

const layers = [
  { id: 'status', label: 'Site status', icon: Layers3, description: 'Room availability and active assignments' },
  { id: 'seats', label: 'Seat load', icon: ChartNoAxesColumn, description: 'Tower height shows capacity. The solid fill shows assigned seats.' },
  { id: 'access', label: 'Step-free access', icon: Accessibility, description: 'Select a room to see its route from the arrival gate.' },
  { id: 'difference', label: 'A/B difference', icon: GitCompareArrows, description: 'Towers show the change in assigned seats from Run A to Run B.' },
] as const;

const defaultAngle = .31;
const defaultPitch = 31;
const emptyPlan: Sitting[] = [];
const signed = (value: number) => value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : '0';

class WebGLBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return reduced;
}

export function CampusMap({ rooms, edges, campus, plan, selected, onSelect, queued, difference, caption, preview=false, dock, embedded=false, sleeping=false, restore=0 }: {
  rooms: Room[]; edges: MapEdge[]; campus?: Campus; plan: Sitting[];
  selected: string; onSelect: (id: string) => void; queued: string[];
  difference?: { a: Sitting[]; b: Sitting[] }; caption?: string; preview?:boolean; dock?:ReactNode; embedded?:boolean; sleeping?:boolean; restore?:number;
}) {
  const [zoom, setZoom] = useState(1);
  const [angle, setAngle] = useState(defaultAngle);
  const [pitch, setPitch] = useState(defaultPitch);
  const [layer, setLayer] = useState<Layer>('status');
  const [expanded, setExpanded] = useState(false);
  const [visibleError, setVisibleError] = useState(()=>{
    try {
      const test=document.createElement('canvas').getContext('webgl2');
      test?.getExtension('WEBGL_lose_context')?.loseContext();
      return !test;
    }catch{return true;}
  });
  const [ready,setReady]=useState(false);
  const mount=useRef<HTMLDivElement>(null);
  const [onScreen,setOnScreen]=useState(true);
  useEffect(()=>{
    if(!mount.current)return;
    const observer=new IntersectionObserver(([entry])=>setOnScreen(entry.isIntersecting));
    observer.observe(mount.current);
    return ()=>observer.disconnect();
  },[]);
  const reduced = useReducedMotion();
  const [paused,setPaused]=useState(false);
  const [hidePins,setHidePins]=useState(false);
  const [target,setTarget]=useState<string>();
  const [inspecting,setInspecting]=useState(false);
  const moving=!reduced&&!paused&&!sleeping&&onScreen;
  const drag = useRef<{x:number; y:number; angle:number; pitch:number} | null>(null);
  const markers = useRef<Record<string, HTMLButtonElement | null>>({});
  const expandButton = useRef<HTMLButtonElement>(null);
  const room = rooms.find(item => item.id === selected) ?? rooms[0];
  const plots = useMemo(()=>rooms.map(plotRoom),[rooms]);
  const activeLayer = layer === 'difference' && !difference ? 'status' : layer;
  const area = expandedCampus(rooms) ? 'North + South campus' : 'North campus';
  const seats = useMemo(() => seatsByRoom(plan), [plan]);
  const baselineSeats = useMemo(() => seatsByRoom(difference?.a ?? emptyPlan), [difference?.a]);
  const comparisonSeats = useMemo(() => seatsByRoom(difference?.b ?? emptyPlan), [difference?.b]);
  const delta = (id: string) => (comparisonSeats[id] ?? 0) - (baselineSeats[id] ?? 0);
  const currentSitting = plan.find(row => row.room === room?.id);
  const access = room ? getRoute(campus, room.id, currentSitting?.start ?? 600) : null;
  const later = room ? getRoute(campus, room.id, 630) : null;
  const usableRoute = access ?? later;
  const paths = useMemo(() => {
    if (activeLayer !== 'access') return planRoutes(campus, plan);
    if (!usableRoute?.path) return [];
    return [usableRoute.path];
  }, [activeLayer, campus, plan, usableRoute]);
  const blocked = useMemo(() => campus
    ? edges.filter(edge => edge[3] && campus.routesDown.includes(edge[3]) && !(edge[3]==='south-shuttle'&&campus.laterRoutes?.SA&&paths.some(p=>p.includes('south')))) : [], [paths,campus,edges]);

  const visibleLayers = layers.filter(item => item.id !== 'difference' || difference);
  const positions = useMemo(() => campusPoints(plots), [plots]);
  const fallbackX = (x:number) => (expandedCampus(plots) ? 40 + x * 2.16 : 50 + x * 2.63);
  const fallbackZ = (z:number) => 48 + z * 3.4;

  useEffect(()=>{if(sleeping)setExpanded(false);},[sleeping]);
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setExpanded(false); expandButton.current?.focus(); }
    };
    window.addEventListener('keydown',keydown);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown',keydown);
    };
  }, [expanded]);

  function reset() {
    setZoom(1); setTarget(undefined); setInspecting(false);
    setAngle(defaultAngle);
    setPitch(defaultPitch);
  }

  useEffect(()=>{
    if(!restore)return;
    reset();setLayer('status');setHidePins(false);
  },[restore]);
  function visit(id:string){
    if(target)setTarget(id);
    onSelect(id);setInspecting(true);
  }

  function startOrbit(event: PointerEvent<HTMLDivElement>) {
    if (preview||event.button !== 0) return;
    drag.current = { x:event.clientX,y:event.clientY,angle,pitch };
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  }

  function moveOrbit(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current || Math.hypot(drag.current.x-event.clientX,drag.current.y-event.clientY)<4) return;
    setAngle(Math.max(-.75, Math.min(1.18,drag.current.angle+(drag.current.x-event.clientX)/235)));
    setPitch(Math.max(18, Math.min(47,drag.current.pitch+(event.clientY-drag.current.y)*.10)));
  }

  function stopOrbit() { drag.current=null; }

  function marker(item: Room, flat = false) {
    const state = roomState(item,campus,plan,queued);
    const display = activeLayer === 'seats' ? `${seats[item.id] ?? 0}/${item.capacity}`
      : activeLayer === 'difference' ? signed(delta(item.id))
      : activeLayer === 'access' ? campus?.rooms[item.id] ? `${campus.rooms[item.id]?.minutes}m` : campus ? campus.laterRoutes?.[item.id] ? 'Later' : 'Blocked' : '–'
      : state==='assigned' ? String(seats[item.id]??0) : state==='closed' ? '×' : item.id;
    const style = { '--room-signal':stateColor[state], ...(flat ? {left:`${fallbackX(item.x)}%`,top:`${fallbackZ(item.z)}%`} : {}) } as React.CSSProperties;
    return <button type="button" key={item.id} className={`marker twin-marker ${state} ${room?.id === item.id ? 'selected' : ''}`}
      ref={flat ? undefined : element => { markers.current[item.id]=element; }}
      style={style} onClick={() => visit(item.id)}
      aria-label={`${item.name}, ${item.capacity} seats, ${state}`} aria-pressed={room?.id === item.id}>
      <i /><b>{display}</b><span>{item.name}</span>
    </button>;
  }

  const fallback = preview ? <div className="cover-photo"/> : <div className="map-fallback" aria-label="Campus room diagram">
    <svg viewBox="0 0 1000 580" preserveAspectRatio="none" role="img" aria-label="Campus site plan">
      <rect x="43" y="55" width="910" height="450" rx="15" fill="#e3eddf" stroke="#b9cfb3" />
      {edges.map(([a,b]) => positions[a] && positions[b] && <line key={a+b} x1={fallbackX(positions[a][0])*10} y1={fallbackZ(positions[a][1])*5.8}
        x2={fallbackX(positions[b][0])*10} y2={fallbackZ(positions[b][1])*5.8} stroke="#617b87" strokeWidth="4" />)}
      {plots.map(item => <rect key={item.id} x={fallbackX(item.x)*10-item.width*7} y={fallbackZ(item.z)*5.8-item.depth*12}
        width={item.width*14} height={item.depth*24} rx="4" fill={stateColor[roomState(item,campus,plan,queued)]} fillOpacity=".24"
        stroke={stateColor[roomState(item,campus,plan,queued)]} />)}
    </svg>
    {plots.map(item => marker(item,true))}
  </div>;

  return <div ref={mount} className={`twin-atlas ${ready?"scene-ready":""} ${preview?'campus-cover':''} ${embedded?'in-player':''} ${expanded ? 'atlas-expanded' : ''}`} role="region" aria-label="Campus digital twin">
    {!preview && <div className="atlas-toolbar">
      <div className="atlas-layers" aria-label="Map data layer">{visibleLayers.map(({id,label,icon:Icon}) =>
        <button type="button" key={id} aria-pressed={id === activeLayer} onClick={() => {setLayer(id);setHidePins(false);setTarget(undefined);setInspecting(false);setZoom(1);}}><Icon size={15} />{label}</button>)}</div>
      {(!embedded||visibleError) && <button type="button" ref={expandButton} className="atlas-expand" onClick={() => setExpanded(value => !value)}
        aria-label={expanded ? 'Close expanded map' : 'Expand map'} title={expanded ? 'Close expanded map' : 'Expand map'}>
        {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}<span>{expanded ? 'Close' : 'Expand'}</span>
      </button>}
    </div>}
    <div className={`campus-stage twin-stage atlas-layer-${activeLayer}`}>
      {visibleError ? fallback : <WebGLBoundary fallback={fallback}>
        <div className="map-canvas" onPointerDown={startOrbit} onPointerMove={moveOrbit} onPointerUp={stopOrbit}
          onPointerCancel={stopOrbit} onLostPointerCapture={stopOrbit}>
          <Canvas orthographic frameloop="demand" dpr={[1,1.5]}
            gl={{ alpha:true,antialias:true,powerPreference:'high-performance' }}
            camera={{position:[10,29,32],near:.1,far:100,zoom:28}}
            onCreated={({gl}) => {
              gl.domElement.addEventListener('webglcontextlost', () => setVisibleError(true), {once:true});
              requestAnimationFrame(()=>requestAnimationFrame(()=>setReady(true)));
            }}>
            <AnimationClock running={moving} />
            {!preview&&plots.map(item=><mesh key={'hit-'+item.id}
              visible={false} position={[item.x,item.height*.42,item.z]}
              onClick={event=>{ if(event.delta<5){event.stopPropagation();visit(item.id);} }}>
              <boxGeometry args={[item.width,item.height*.84,item.depth]}/>
            </mesh>)}
            <Sun rooms={plots}/>
            <CampusRenderer sleeping={sleeping} scenery={<><Park rooms={plots} edges={edges}/><Architecture rooms={plots}/></>}>
            <Water moving={moving}/>
            <Transit moving={moving}/>
            {!preview && plots.map(item => <Indicators key={item.id} room={item} state={roomState(item,campus,plan,queued)}
              selected={inspecting && room?.id === item.id} layer={activeLayer} seats={seats[item.id] ?? 0} delta={delta(item.id)} moving={moving} />)}
            <Flows rooms={plots} edges={edges} paths={paths} blocked={blocked} moving={moving} />
            </CampusRenderer>
            <CameraRig rooms={plots} labels={markers} zoom={zoom} angle={angle} pitch={pitch} layer={activeLayer}
              reduced={reduced} preview={preview} moving={moving} target={plots.find(item=>item.id===target)} />
          </Canvas>
        </div>
        {!preview && !ready && <div className="building-scene" role="status"><span className="spinner"/>Opening campus…</div>}
        {!preview && <div className="map-labels" hidden={hidePins||sleeping}>{rooms.map(item => marker(item))}</div>}
      </WebGLBoundary>}
      {!preview && <>
      {!embedded && <div className="atlas-site">
        <span><Building2 size={15} /> {area}</span><small>{caption ?? `${rooms.length} monitored facilities`}</small>
      </div>}
      {!visibleError && <div className="atlas-controls" aria-label="Map controls">
        {embedded&&<button ref={expandButton} type="button" onClick={()=>setExpanded(value=>!value)}
          aria-label={expanded?'Close expanded map':'Expand map'} title={expanded?'Close expanded map':'Expand map'}>
          {expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>}
        <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoom>=1.78} onClick={() => {setTarget(undefined);setZoom(value=>Math.min(1.8,value+.15));}}><Plus size={17} /></button>
        <button type="button" aria-label="Zoom out" title="Zoom out" disabled={zoom<=.73} onClick={() => {setTarget(undefined);setZoom(value=>Math.max(.72,value-.15));}}><Minus size={17} /></button>
        <button type="button" aria-label="Rotate campus map" title="Rotate campus map" onClick={() => setAngle(value=>value>=.89 ? -.5 : value+.28)}><RotateCw size={16} /></button>
        <button type="button" aria-label="Reset map view" title="Reset map view" onClick={reset}><Crosshair size={17} /></button>
        <button type="button" aria-label={hidePins?'Show room labels':'Hide room labels'} title={hidePins?'Show room labels':'Hide room labels'} onClick={()=>setHidePins(v=>!v)}><Tags size={16}/></button>
        {!reduced&&<button type="button" aria-label={paused?'Resume map motion':'Pause map motion'} title={paused?'Resume map motion':'Pause map motion'} onClick={()=>setPaused(v=>!v)}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>}
      </div>}
      {!inspecting && !expanded && dock}
      {room && (!embedded||inspecting||expanded) && <div className="atlas-room" aria-live="polite">
        <i style={{background:stateColor[roomState(room,campus,plan,queued)]}} />
        <div><strong>{room.name}</strong><small>{stateName[roomState(room,campus,plan,queued)]}
          {' · '}{activeLayer === 'difference' ? `A ${baselineSeats[room.id] ?? 0} / B ${comparisonSeats[room.id] ?? 0} seats`
            : activeLayer === 'access' ? access ? `${access.minutes} min step-free` : later ? `${later.minutes} min from the later slot` : campus ? 'No step-free route' : 'Run an exercise to verify access'
            : `${seats[room.id] ?? 0} / ${room.capacity} seats`}</small></div>
        {!visibleError && <button className="atlas-visit" type="button" onClick={()=>target?reset():setTarget(room.id)}><LocateFixed size={14}/>{target?'Show campus':'Zoom to room'}</button>}
        {inspecting&&<button className="room-dismiss" type="button" aria-label="Close room" onClick={reset}><X size={16}/></button>}
      </div>}
      </>}
    </div>
    {!preview && <div className="atlas-footer">
      {activeLayer === 'status' ? <div className="atlas-legend">
        {(['open','assigned','closed','standby'] as const).map(key =>
          <span key={key}><i style={{background:stateColor[key]}} />{stateName[key]}</span>)}
      </div> : <span>{layers.find(item=>item.id===activeLayer)?.description}</span>}
      <span className="atlas-orbit-hint">{visibleError?'2D plan · Select a room':'Select a building · Drag to rotate'}</span>
    </div>}
  </div>;
}
