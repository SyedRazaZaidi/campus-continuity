import { memo, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group, Shape } from 'three';
import { useMotionTime } from './CampusMotion';
import { Model, ModelView } from './Architecture';
import { campusPoints, expandedCampus, walkway, type MapEdge, type Point } from './mapState';
import type { Room } from './types';

function seedRandom(seed:number) {
  return () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
const white='#fff4da',pathColor='#f7e5c7';
const palette=['#89b847','#5a9c50','#9dc346','#4b9770','#559e5b','#82b447','#437e59'];
const trunks='#945836';
function landscape(rooms:Room[],edges:MapEdge[]) {
  const m=new Model(), ground=new Model(), random=seedRandom(76);
  const site=campusPoints(rooms), wide=expandedCampus(rooms), right=wide?26.7:15.85;
  const routes=edges.map(([a,b])=>walkway(site,[a,b]));
  function tree(x:number,z:number,s:number,kind:number){
    const color=palette[Math.floor(random()*palette.length)];
    m.disk(x,.46*s,z,.075*s,.93*s,trunks);
    if(kind===0) {
      for(let i=0;i<3;i++)m.add('pine',[x,(.81+i*.47)*s,z],[(.55-i*.085)*s,1.23*s,(.55-i*.085)*s],i===2?'#4f9870':'#207961');
    }else if(kind===1){
      m.add('leaf',[x,1.09*s,z],[.35*s,1.11*s,.35*s],'#518e53');
    }else{
      const blossom=kind===6;
      m.add('leaf',[x,1.26*s,z],[.68*s,.76*s,.65*s],blossom?'#f59ea1':color,[0,random()*5,.2]);
      for(let n=0;n<3;n++){
        const angle=n*2.094+x;
        m.add('leaf',[x+Math.cos(angle)*.39*s,(1.04+random()*.26)*s,z+Math.sin(angle)*.41*s],[.42*s,.52*s,.46*s],blossom?'#ffb3ad':color,[0,angle,0]);
      }
    }
  }
  function bed(x:number,z:number,w:number,d:number){
    ground.box(x,.035,z,w,.06,d,'#69a654');
    for(let i=0;i<w*d*3.5;i++){
      const X=x+(random()-.5)*w,Z=z+(random()-.5)*d;
      m.add('leaf',[X,.15,Z],[.21,.19,.2],i%3?'#589654':'#97c04c');
      if(i%2)m.add('leaf',[X,.33,Z],[.115,.083,.1],['#f69665','#fffade','#fb8095'][i%3]);
    }
  }
  const lamp=(x:number,z:number)=>{
    m.disk(x,.64,z,.037,1.26,'#294453');
    m.disk(x,1.28,z,.11,.23,'#fff5b8');
    m.disk(x,1.42,z,.14,.064,'#294453');
  };
  // Two offset bands form a limestone promenade along the shore.
  for(const [z,d,c] of [[-10.4,.8,white],[10.48,.96,pathColor],[13.14,.85,white]] as const)
    ground.box((right-17)/2,.012,z,right+15.52,.022,d,c);
  ground.box(0,.019,11.82,80,.03,1.82,'#627784');
  for(const z of [10.99,12.65])ground.box(0,.042,z,80,.014,.052,white);
  for(let x=-36;x<37;x+=1.11)ground.box(x,.04,11.82,.52,.014,.044,white);
  for(const x of [-5.25,14.85]){
    for(let i=0;i<8;i++)ground.box(x,.059,11.12+.20*i,1.27,.022,.091,'#fff5d9');
    for(const offset of [-1.1,1.1])lamp(x+offset,10.69);
  }
  for(let x=-17;x<right;x+=2.4){
    if(Math.abs(x+5.25)>1.52)tree(x,9.95,.63+random()*.33,2);
    tree(x+.3,13.67,.65+random()*.44,random()>.34?3:6);
  }
  for(let i=0;i<52;i++){
    const x=-15.2+random()*(right+13.65),z=-9.34+random()*.87;
    if(z<-9.04||x>8.8||x< -14)tree(x,z,.6+random()*.68,i%5);
  }
  for(const side of [-15.62,right-1]){
    for(let i=0;i<24;i++)tree(side+random()*.82,-8+i*.73,.45+random()*.79,i%5);
    ground.box(side-.11,.019,.3,.66,.032,19.4,pathColor);
  }
  for(let i=0;i<85;i++){
    const x=-21+random()*(right+28),z=14.8+random()*6.8;
    tree(x,z,.68+random()*.92,i%5);
  }
  for(const [x,z,s,k] of [
    [-13.6,-1,.93,4],[-14.3,.8,.69,3],[-12.75,.7,.64,6],[-8.81,1.31,.91,2],
    [-8.0,2.52,.87,1],[-8.1,3.54,.7,1],[-7.17,-4.93,.85,1],[-6.68,-6.17,.9,1],
    [-6.5,-7.4,1.08,2],[-6,-2.26,.79,6],[-3.86,-2.18,.76,4],[-2.34,-2.14,.62,2],
    [.6,-5.23,.86,1],[1.13,-6.45,.83,1],[-.38,-4.3,.72,1],[1.35,-1.58,.78,6],
    [2.89,-1.52,.76,6],[6.42,-2.09,.86,3],[7.92,-2.22,.68,5],
    [9.5,-4.54,.95,1],[10.65,-3.28,1.14,1],[12.7,-2.75,.85,6],[13.65,-3.52,.84,3],
    [6.27,1.95,.64,4],[5.73,3.45,.81,1],[2.92,2.11,.91,2],[2.78,4.02,.76,1],
    [3.18,5.42,.82,1],[-3.87,1.35,.83,6],[-4.83,2.8,1.03,4],[-4.42,4.32,.72,3],
    [-4.08,5.5,.8,1],[-7.95,7.93,1.06,4],[-10.13,8.19,.79,6],[-12.85,7.41,.93,1],
    [7.1,5.68,.86,4],[6.77,7,.73,6],[13.34,6.27,1.15,1],[13.53,7.61,1,1],
    [13.71,3.61,.67,2],[2.1,9.93,.8,1],[-3.41,9.92,.8,1]
  ])tree(x,z,s,k);
  if(wide)for(let i=0;i<15;i++) tree(17.45+random()*.45,-7+i*1.06,.65+random()*.33,i%6);
  for(const [x,z,w,d] of [[-11,.95,3,.44],[-9,7.15,2,.53],[-7.41,-6.25,.62,3.2],[2.85,-3.49,1.73,.61],[11.5,4.91,3.61,.56],[-4.04,3.54,.62,1.54],[2.02,4.16,.55,2.5],[.78,-1.39,3,.52],[9.91,-2.44,2.82,.52],[-2.42,-1.28,2.14,.51]])bed(x,z,w,d);
  for(const x of [-12.5,-8.81,-4.7,-2.14,.27,2.45,5.61,8.33,13.09])lamp(x,-.99);
  for(const x of [-13,-10.51,-7.33,-3.6,2.93,6.09,9.5,13])lamp(x,10.8);
  // Entrance arch, quad and a central fountain.
  for(const x of [-6.16,-4.34]){
    m.box(x,.53,10.3,.22,1.06,.24,ivoryStone);
    m.box(x,1.03,10.3,.32,.18,.36,white);
  }
  m.box(-5.25,1.19,10.3,2.22,.28,.29,'#196260');
  m.box(-5.25,1.37,10.3,2.35,.095,.41,white);
  ground.disk(-1.04,.031,1.98,2.25,.033,pathColor);
  ground.disk(-1.04,.061,1.98,1.65,.024,ivoryStone);
  m.disk(-1.04,.12,1.98,1.34,.24,white);
  m.disk(-1.04,.25,1.98,1.21,.04,'#4abac2');
  m.disk(-1.04,.56,1.98,.145,.61,white);
  m.disk(-1.04,.87,1.98,.47,.09,white);
  m.disk(-1.04,.93,1.98,.43,.041,'#68d7d4');
  for(const sign of [-1,1]) {
    m.box(-1.04+sign*1.86,.23,1.98,.29,.14,1.55,'#cb8354');
    m.box(-1.04+sign*1.99,.38,1.98,.07,.28,1.55,'#bf7345');
  }
  // Campus tennis courts.
  for(const xx of [10.51,13.01]){
    ground.box(xx,.038,-6.71,2.41,.06,4.04,'#558e95');
    ground.box(xx,.076,-6.71,1.96,.018,3.47,'#509cbf');
    for(const x of [xx-.97,xx+.97])ground.box(x,.09,-6.71,.035,.014,3.47,white);
    for(const z of [-8.43,-7.62,-5.8,-4.99])ground.box(xx,.09,z,1.97,.014,.038,white);
    ground.box(xx,.09,-6.71,.033,.016,1.82,white);
    m.box(xx,.18,-6.71,2.28,.21,.036,'#36555b');
    m.box(xx,.3,-6.71,2.28,.036,.04,white);
  }
  routes.forEach((route,n)=>{
    const width=n===2?.94:edges[n][3]==='south-shuttle'?.77:.64;
    for(let j=1;j<route.length;j++){
      const [x,z]=route[j-1],[xx,zz]=route[j];
      ground.strip(x,z,xx,zz,.046,width,.045,pathColor);
      ground.disk(xx,.045,zz,width/2,.047,pathColor);
    }
  });
  // A low distant residential shore gives the camera something to reveal when orbiting.
  for(let i=0;i<50;i++){
    const x=random()*77-38,z=-26-random()*15,h=1+random()*6;
    m.box(x,h/2,z,1.45+random()*3,h,2+random()*2,['#b3cbca','#ffebd2','#d9c8b0'][i%3]);
    m.box(x,h+.15,z,1.1,.34,1,'#baccbe');
  }
  for(let i=0;i<128;i++) tree(random()*80-38,-21-random()*5,.52+random()*.99,i%5);
  ground.box(0,-.39,-45,170,.56,50,'#9fc480');
  return {m,ground};
}
const ivoryStone='#ddc7a3';

function Shore({right}:{right:number}) {
  const outline=useMemo(()=>{
    const shape=new Shape();
    shape.moveTo(-17,-10);
    shape.lineTo(-17,6.12);
    shape.quadraticCurveTo(-17,11.6,-11.5,11.62);
    shape.bezierCurveTo(-4,11.59,3,10.87,right-4.5,11.76);
    shape.quadraticCurveTo(right+.59,11.96,right,5);
    shape.bezierCurveTo(right-.37,-1,right+1.41,-6,right+.35,-10);
    shape.lineTo(54,-10);
    shape.lineTo(54,-65);
    shape.lineTo(-54,-65);
    shape.lineTo(-54,-10);
    shape.closePath();
    return shape;
  },[right]);
  return <>
    <mesh rotation={[-Math.PI/2,0,0]} position={[0,-.59,0]} receiveShadow>
      <extrudeGeometry args={[outline,{depth:.57,bevelEnabled:true,bevelSegments:2,bevelSize:.08,bevelThickness:.02}]}/>
      <meshLambertMaterial color="#acd776" />
    </mesh>
    <mesh rotation={[-Math.PI/2,0,0]} position={[0,-.73,0]} scale={[1.018,1.038,1]} receiveShadow>
      <extrudeGeometry args={[outline,{depth:.58,bevelEnabled:false}]}/>
      <meshLambertMaterial color="#ffe8bd" />
    </mesh>
    <mesh rotation={[-Math.PI/2,0,0]} position={[0,-.56,0]} receiveShadow>
      <planeGeometry args={[250,220]}/>
      <meshLambertMaterial color="#48c4cf"/>
    </mesh>
  </>;
}

export function Water({moving}:{moving:boolean}) {
  const ripple=useRef<Group>(null);
  const spray=useRef<Group>(null);
  const glints=useMemo(()=>{
    const m=new Model(),rand=seedRandom(12);
    for(let i=0;i<700;i++)m.box(rand()*86-43,-.537,rand()*32-21,.14+rand()*.89,.012,.021+rand()*.056,['#8eedeb','#65cfd3','#37b7c4','#dafbfa'][i%4]);
    return m;
  },[]);
  const time=useMotionTime(moving);
  useFrame(()=>{
    const t=time.current;
    if(ripple.current)ripple.current.position.x=Math.sin(.61*t)*.42;
    spray.current?.children.forEach((drop,i)=>{
      const theta=i*2.39996,progress=(i*.079+t*.96)%1;
      const r=.23+progress*.84;
      drop.position.set(Math.sin(theta)*r,.94+progress*1.87-progress*progress*2.55,Math.cos(theta)*r);
    });
  });
  return <>
    <group ref={ripple}><ModelView model={glints} shadow={false}/></group>
    <group ref={spray} position={[-1.04,0,1.98]}>{Array.from({length:34},(_,i)=>
      <mesh key={i} scale={[.035,.085,.035]}><icosahedronGeometry/><meshBasicMaterial color="#edffff"/></mesh>)}</group>
  </>;
}
export const Park=memo(function Park({rooms,edges}:{rooms:Room[];edges:MapEdge[]}){
  const {ground,m}=useMemo(()=>landscape(rooms,edges),[rooms,edges]);
  return <>
    <Shore right={expandedCampus(rooms)?26.7:15.85}/>
    <ModelView model={ground} shadow={false}/>
    <ModelView model={m}/>

  </>;
});
