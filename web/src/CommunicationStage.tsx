import { ArrowUpRight, ChevronRight, Mail, Radio, X } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { agents, agentIds } from './registry';
import { eventLabel } from './guidedRun';
import { clock, type AgentId, type Trace } from './types';

// Use one trace event for both the campus caption and the expanded diagram.
export function Transmission({event,open}:{event?:Trace; open?:()=>void}) {
  if(!event)return null;
  const {agent,to,kind}=event;
  const sender=agents[agent],receiver=to&&to!=='all'?agents[to]:undefined;
  const Receiver=receiver?.icon??Radio;
  const Sender=sender.icon;
  const message=to==='all'?'Broadcast':to?'Direct message':eventLabel[kind]??'Agent action';
  const content=<>
    <div className="message-route" key={event.seq}>
      <span><Sender size={17}/>{sender.name}</span>
      {to&&<>
        <div className="relay" aria-hidden="true"><i/><b><Mail size={12}/></b><ChevronRight size={12}/></div>
        <span><Receiver size={16}/>{to==='all'?'All agents':receiver?.name}</span>
      </>}
    </div>
    <div className="relay-text"><small>{message} · {clock(event.minute)}</small>
      <strong>{event.title}</strong>{!open&&<p>{event.detail}</p>}</div>
    {open&&<ArrowUpRight size={17}/>}
  </>;
  return open?<button type="button" className="signal-banner" title="Open agent messages" onClick={open}>{content}</button>
    :<div className="signal-banner signal-detail">{content}</div>;
}

type Point={x:number;y:number};
function wire(a:Point,b:Point){
  const dx=b.x-a.x,dy=b.y-a.y;
  return 'M '+a.x+' '+a.y+' Q '+((a.x+b.x)/2-dy*.15)+' '+((a.y+b.y)/2+dx*.15)+' '+b.x+' '+b.y;
}
function Packet({path,index,broadcast,uid}:{path:string;index:number;broadcast:boolean;uid:string}) {
  const delay=(index*.032)+'s';
  const duration=broadcast?'1.32s':'1.15s';
  const motion=<animateMotion path={path} begin={delay} dur={duration} repeatCount="indefinite"/>;
  return <g>
    <path d={path} className="beam-glow" filter={'url(#blur-'+uid+')'}/>
    <path d={path} className="beam-core" pathLength={1}/>
    <path d={path} className="beam-tail" pathLength={1} style={{animationDelay:delay,animationDuration:duration}}/>
    <g className="flow-packet">
      {motion}
      <circle r={broadcast?15:21} fill="currentColor" opacity=".4" filter={'url(#blur-'+uid+')'}/>
      <circle r={broadcast?10:14} fill="#ffdf91" stroke="#fff6cf" strokeWidth="1.5"/>
      <g transform={broadcast?'translate(-6 -6)':'translate(-8 -8)'}><Mail size={broadcast?12:16} stroke="#523209" strokeWidth={2.3}/></g>
    </g>
  </g>;
}
export function CommunicationStage({event}:{event?:Trace}){
  const [inspected,setInspected]=useState<AgentId>();
  const bounds=useRef<HTMLDivElement>(null);
  const [dimensions,setDimensions]=useState([1050,500]);
  const uid=useId().replace(/:/g,'');
  useLayoutEffect(()=>{
    const element=bounds.current!;
    const observer=new ResizeObserver(([{contentRect:{width,height}}])=>setDimensions([width,height]));
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);
  const [w,h]=dimensions;
  const phone=w<620;
  const source=event?.agent??'campus', to=event?.to;
  const broadcast=to==='all';
  const recipients:AgentId[]=broadcast?agentIds.filter(id=>id!==source):to?[to]:[];
  // A non-message event illuminates its owner only. No extra recipients are synthesized.
  const center:AgentId=broadcast||!to?source:'coordinator';
  const ring:AgentId[]=['campus',...agentIds].filter(id=>id!==center) as AgentId[];
  const points={} as Record<AgentId,Point>;
  const cx=w/2,cy=h*.48;
  const rx=Math.min(w*(phone?.36:.39),h*1.06),ry=h*.365;
  points[center]={x:cx,y:cy};
  ring.forEach((id,index)=>{
    const angle=index*Math.PI*2/9-Math.PI/2;
    points[id]={x:cx+Math.cos(angle)*rx,y:cy+Math.sin(angle)*ry};
  });
  return <section className="signal-space" aria-label="Agent communication">
    <div className="signal-field" ref={bounds}>
      <div className="signal-title"><i/>{broadcast?'Campus broadcast':to?'Direct message':'Agent activity'}</div>
      <span className="signal-help">Select an agent to learn its role</span>
      <svg width="100%" height="100%" className="signal-paths" aria-hidden="true">
        <defs>
          <filter id={'blur-'+uid} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="5"/></filter>
          <pattern id={'sky-'+uid} width="137" height="143" patternUnits="userSpaceOnUse">
            {Array.from({length:10},(_,i)=><circle key={i} cx={(155*i*i+83)%133} cy={(74*i+19)%143} r={i%3===0?1.06:.59} fill="#98edec" opacity={.1+i*.033}/>)}
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={'url(#sky-'+uid+')'}/>
        {[.46,.68,1,1.22].map((n,i)=><ellipse key={n} cx={cx} cy={cy} rx={rx*n} ry={ry*n} strokeDasharray={i%2?'2 8':'0'} className="signal-ellipse"/>)}
        {ring.map(id=><path key={id} d={wire(points[center],points[id])} className="signal-idle"/>)}
        <g key={event?.seq}>
          {recipients.map((id,i)=><Packet path={wire(points[source],points[id])} uid={uid} index={i} key={id} broadcast={broadcast}/>)}
        </g>
      </svg>
      {[center,...ring].map(id=>{
        const {x,y}=points[id];
        const {icon:Icon,name,role}=agents[id];
        const recipient=recipients.indexOf(id);
        return <button type="button" key={id} data-node={id}
          className={['signal-node',id===center?'hub':'',id===source?'sends':'',recipient>=0?'receives':''].join(' ')}
          onClick={()=>setInspected(old=>old===id?undefined:id)} aria-label={name+', '+role} aria-pressed={inspected===id}
          style={{left:x,top:y,'--delay':(recipient*.032+(broadcast?1.05:.89))+'s'} as React.CSSProperties}>
          <i className="agent-disc"><Icon size={id===center?29:21} strokeWidth={1.8}/></i>
          <span>{name}</span>
        </button>;
      })}
      {inspected&&<article className="signal-role">
        <div><strong>{agents[inspected].name}</strong><p>{agents[inspected].detail}</p></div>
        <button type="button" onClick={()=>setInspected(undefined)} aria-label="Close role"><X size={16}/></button>
      </article>}
    </div>
    <Transmission event={event}/>
  </section>;
}
