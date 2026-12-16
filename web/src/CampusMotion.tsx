import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, Group, InstancedMesh, Object3D, Vector3 } from 'three';
import { softwareRendering } from './CampusRenderer';
import { Model, ModelView } from './Architecture';
import { campusPoints, walkway, type Point, type MapEdge } from './mapState';
import type { Room } from './types';

export function AnimationClock({running}:{running:boolean}) {
  const {invalidate,gl}=useThree();
  useEffect(()=>{
    invalidate();
    if(!running)return;
    const tick=window.setInterval(()=>{ if(!document.hidden) invalidate(); },softwareRendering(gl)?85:30);
    return ()=>window.clearInterval(tick);
  },[running,invalidate,gl]);
  return null;
}

// Freeze the scene where it is when playback is suspended or the map is hidden.
export function useMotionTime(moving:boolean){
  const elapsed=useRef(0);
  useFrame((_,dt)=>{if(moving)elapsed.current+=Math.min(.19,dt);},-1);
  return elapsed;
}
const paint=['#ffb450','#2e7770','#fff6d2','#e2604f','#6889c0'];
function vehicle(color:string,bus=false){
  const m=new Model();
  const length=bus?2.28:1.03;
  m.box(0,.22,0,length,.27,.49,color);
  m.box(0,.44,0,length*(bus?.98:.64),bus?.28:.21,.43,'#263d50');
  m.box(0,bus?.63:.56,0,length*(bus?1:.56),.084,.46,bus?'#fffbee':color);
  for(const sign of [-1,1]){
    m.box(.48*length,.24,.16*sign,.09,.095,.11,'#fff8bd');
    m.box(.05,.43,.216*sign,.052,.21,.022,color);
    if(bus)for(let j=0;j<6;j++)m.box(-.99+j*.38,.47,sign*.221,.051,.28,.036,'#e4e4d2');
    for(const side of [-1,1])m.add('round',[side*length*.325,.134,sign*.235],[.11,.065,.11],'#203346',[Math.PI/2,0,0]);
  }
  return m;
}

function sailboat(color:string){
  const m=new Model();
  m.box(0,.05,0,1.35,.19,.38,'#fff6de');
  m.box(.14,.1,0,1.42,.08,.31,color);
  m.disk(0,.91,0,.026,1.7,'#755e48');
  for(let j=0;j<13;j++){
    const k=1-j/13;
    m.box(-.31*k-.03,.34+.105*j,0,.62*k,.113,.042,'#fff9dd');
    m.box(.28*k+.055,.35+.091*j,0,.52*k,.094,.04,color);
  }
  for(const sign of [-1,1])m.strip(-.58,sign*.17,-1.86,sign*.43,.05,.046,.024,'#eaffff');
  return m;
}
export function Transit({moving}:{moving:boolean}){
  const vehicles=useRef<Group>(null);
  const cars=useMemo(()=>paint.map((color,i)=>vehicle(color,i===1)),[]);
  const boats=useMemo(()=>[sailboat('#f57f4e'),sailboat('#ffc153')],[]);
  const time=useMotionTime(moving);
  useFrame(()=>{
    vehicles.current?.children.forEach((v,i)=>{
      const t=time.current;
      const dir=i%2?-1:1;
      if(i<cars.length){
        // Space traffic by lane so neighboring vehicles never overtake.
        v.position.set((((t*2.4+[9,16,31,47,55][i])%66)-33)*dir,.06,11.82+dir*.435);
      }else{
        v.position.set((((t*.73+23*(i-4))%64)-32)*dir,-.49+Math.sin(t*1.8)*.026,i===5?-13.95:-17.08);
        v.rotation.z=Math.sin(t*1.52)*.066;
      }
      v.rotation.y=dir===1?0:Math.PI;
    });
  });
  return <group ref={vehicles}>{[...cars,...boats].map((m,i)=><group key={i}><ModelView model={m} shadow={false}/></group>)}</group>;
}

function itinerary(route:Point[]){
  const parts=route.slice(1).map(([x,z],i)=>{
    const [px,pz]=route[i];
    return {x:px,z:pz,dir:Math.atan2(z-pz,x-px),len:Math.hypot(x-px,z-pz)};
  });
  const len=parts.reduce((sum,part)=>sum+part.len,0);
  return {len,locate(distance:number,target:Vector3,side=0){
    let s=distance%len;
    for(const p of parts){
      if(s>p.len){s-=p.len;continue;}
      const sin=Math.sin(p.dir),cos=Math.cos(p.dir);
      target.set(p.x+cos*s-sin*side,.08,p.z+sin*s+cos*side);
      return p.dir;
    }
    return 0;
  }};
}
type Trip=ReturnType<typeof itinerary>;
const shirts=['#e8734b','#276686','#fff2d5','#994969','#f49c30','#398976'];
const skin=['#985536','#a3664e','#ffa874','#ffcc92'];
function People({ways,moving}:{ways:Trip[];moving:boolean}){
  const ref=useRef<InstancedMesh>(null);
  const scratch=useMemo(()=>({part:new Object3D(),color:new Color(),pos:new Vector3()}),[]);
  const count=ways.length*3;
  const time=useMotionTime(moving);
  useFrame(()=>{
    if(!ref.current||!count)return;
    const t=time.current;
    const {part,color,pos}=scratch;
    let n=0;
    for(let i=0;i<count;i++){
      const way=ways[i%ways.length],p=(i*.613+t*(.62+.07*(i%4))/way.len)%2;
      const phase=t*9+i*9;
      const dir=way.locate((p>1?2-p:p)*way.len,pos,p>1?-.115:.115)+(p>1?Math.PI:0);
      const hue=shirts[i%shirts.length];
      const build=(x:number,y:number,z:number,w:number,h:number,d:number,c:string,rot=0)=>{
        part.position.set(pos.x+x*Math.cos(dir)-z*Math.sin(dir),pos.y+y+Math.abs(Math.sin(phase))*.008,pos.z+x*Math.sin(dir)+z*Math.cos(dir));
        part.scale.set(w,h,d);
        part.rotation.set(0,-dir,rot,'YXZ');part.updateMatrix();
        ref.current!.setMatrixAt(n,part.matrix);
        if(!ref.current!.instanceColor||t<.2||!ref.current!.userData.ready)ref.current!.setColorAt(n,color.set(c));
        n++;
      };
      build(0,.235,0,.101,.179,.137,hue);
      build(0,.366,0,.104,.107,.11,skin[i%4]);
      build(-.01,.421,0,.121,.056,.122,'#453530');
      build(-.063,.24,0,.065,.101,.102,'#34445a');
      for(const sign of [-1,1]){
        const stride=sign*Math.sin(phase)*.47;
        build(.052*stride,.087,.037*sign,.049,.171,.052,'#203251',stride);
        build(-.054*stride,.237,.089*sign,.042,.137,.039,hue,-stride);
      }
    }
    ref.current.userData.ready=true;
    ref.current.instanceMatrix.needsUpdate=true;
    if(ref.current.instanceColor)ref.current.instanceColor.needsUpdate=true;
  });
  return <instancedMesh ref={ref} key={count} frustumCulled={false} args={[undefined,undefined,count*8]}><boxGeometry/><meshLambertMaterial/></instancedMesh>;
}
function Tracer({trip,moving,index}:{trip:Trip;moving:boolean;index:number}){
  const train=useRef<Group>(null),p=useMemo(()=>new Vector3(),[]);
  const time=useMotionTime(moving);
  useFrame(()=>{
    const t=time.current+1;
    train.current?.children.forEach((v,i)=>{
      trip.locate((t*3.29+trip.len*(index*.53+1)-i*.16)%trip.len,p);
      v.position.set(p.x,.23,p.z);
    });
  });
  return <group ref={train}>{Array.from({length:8},(_,i)=>
    <mesh key={i} scale={(8-i)/8*.139}><icosahedronGeometry args={[1,1]}/><meshBasicMaterial color={i?'#63fff1':'#ffffff'}/></mesh>)}</group>;
}
export function Flows({rooms,edges,paths,blocked,moving}:{rooms:Room[]; edges:MapEdge[]; paths:string[][];blocked:MapEdge[];moving:boolean}){
  const site=useMemo(()=>campusPoints(rooms),[rooms]);
  const ways=useMemo(()=>edges.filter(edge=>!blocked.includes(edge)).map(([a,b])=>walkway(site,[a,b])).filter(path=>path.length>1).map(itinerary),[site,edges,blocked]);
  const {lanes,trips}=useMemo(()=>{
    const lanes=new Model(),trips:Trip[]=[];
    function mark(path:string[],closed:boolean){
      const points=walkway(site,path);
      if(points.length<2)return;
      if(!closed)trips.push(itinerary(points));
      for(let j=1;j<points.length;j++){
        const [x,z]=points[j-1],[xx,zz]=points[j];
        lanes.strip(x,z,xx,zz,.09,.34,.021,closed?'#fd5c41':'#006867');
        lanes.strip(x,z,xx,zz,.11,.138,.017,closed?'#ffd2ac':'#35f6c8');
        lanes.disk(xx,.1,zz,.175,.022,closed?'#ec513b':'#00856c');
      }
    }
    paths.forEach(path=>mark(path,false));
    blocked.forEach(([a,b])=>mark([a,b],true));
    return {lanes,trips};
  },[paths,site,blocked]);
  return <>
    <People ways={ways} moving={moving}/>
    <ModelView model={lanes} shadow={false}/>
    {trips.map((trip,i)=><Tracer key={i} index={i} trip={trip} moving={moving}/>)}
  </>;
}
