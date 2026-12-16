import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { Color, InstancedMesh, Object3D } from 'three';
import type { Room } from './types';

type V = [number,number,number];
type Shape = 'box'|'round'|'leaf'|'pine'|'spire'|'dome';
type Part = {position:V; size:V; color:string; rotation:V};

// Group repeated details by geometry. A whole street of windows uses a single draw call.
export class Model {
  parts = new Map<Shape,Part[]>();
  add(shape:Shape,position:V,size:V,color:string,rotation:V=[0,0,0]) {
    if(!this.parts.has(shape)) this.parts.set(shape,[]);
    this.parts.get(shape)!.push({position,size,color,rotation});
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,yaw=0) {
    this.add('box',[x,y,z],[w,h,d],color,[0,yaw,0]);
  }
  disk(x:number,y:number,z:number,r:number,h:number,color:string) {
    this.add('round',[x,y,z],[r,h,r],color);
  }
  strip(x:number,z:number,xx:number,zz:number,y:number,w:number,h:number,color:string) {
    const dx=xx-x,dz=zz-z;
    this.box((xx+x)*.5,y,(zz+z)*.5,Math.hypot(dx,dz)+.02,h,w,color,-Math.atan2(dz,dx));
  }
}

function Batch({shape,parts,shadow}:{shape:Shape;parts:Part[];shadow:boolean}) {
  const ref=useRef<InstancedMesh>(null);
  useLayoutEffect(()=>{
    const batch=ref.current!;
    const part=new Object3D(),color=new Color();
    parts.forEach(({position,size,color:tint,rotation},i)=>{
      part.position.set(...position);
      part.scale.set(...size);
      part.rotation.set(...rotation,'YXZ');
      part.updateMatrix();
      batch.setMatrixAt(i,part.matrix);
      batch.setColorAt(i,color.set(tint));
    });
    batch.instanceMatrix.needsUpdate=true;
    if(batch.instanceColor)batch.instanceColor.needsUpdate=true;
    batch.computeBoundingSphere();
  },[parts]);
  return <instancedMesh ref={ref} args={[undefined,undefined,parts.length]} castShadow={shadow} receiveShadow>
    {shape==='round'? <cylinderGeometry args={[1,1,1,28]}/>:
     shape==='leaf'? <icosahedronGeometry args={[1,1]}/>:
     shape==='pine'? <coneGeometry args={[1,1,9]}/>:
     shape==='spire'? <coneGeometry args={[1,1,4,1,false,Math.PI/4]}/>:
     shape==='dome'? <sphereGeometry args={[1,32,12,0,Math.PI*2,0,Math.PI/2]}/>:<boxGeometry/>}
    <meshLambertMaterial />
  </instancedMesh>;
}
export const ModelView=memo(function ModelView({model,shadow=true}:{model:Model;shadow?:boolean}) {
  return <>{Array.from(model.parts,([shape,parts])=><Batch key={shape} shape={shape} parts={parts} shadow={shadow}/>)}</>;
});

const ivory='#fff3dc', trim='#fffaf0', stone='#d4c7ab', brick='#d17d56', bronze='#b75d42', deep='#234458';
const copper='#43848a', patina='#67b1aa';
const windows=['#31657c','#80bbcc','#4588a6','#559ab2','#284f68','#78b2c5'];

function designBuilding(model:Model,room:Room) {
  const {x:X,z:Z,id,width:w,depth:d}=room;
  const b=(x:number,y:number,z:number,W:number,H:number,D:number,c:string)=>model.box(X+x,y,Z+z,W,H,D,c);
  const disk=(x:number,y:number,z:number,r:number,h:number,c:string)=>model.disk(X+x,y,Z+z,r,h,c);
  const pillared=(x:number,z:number,length:number,n:number,h:number)=>{
    for(let i=0;i<n;i++){
      const u=x+length*(i/(n-1)-.5);
      disk(u,.25+h/2,z,.085,h,ivory);
      for(const y of [.33,h+.16])b(u,y,z,.23,.16,.23,trim);
    }
    b(x,h+.29,z,length+.48,.22,.46,ivory);
    b(x,h+.45,z,length+.62,.11,.58,trim);
  };
  const wing=(x:number,z:number,y:number,W:number,D:number,H:number,floors:number,base:string,modern=false)=>{
    b(x,y+H*.5,z,W,H,D,base);
    for(let fl=0;fl<floors;fl++){
      const step=H/floors;
      const pos=y+step*(fl+.51);
      const shades=modern ? step*.86 : step*.64;
      const cols=Math.round(W/(modern?.43:.55));
      const rows=Math.round(D/.49);
      for(const sign of [-1,1]){
        for(let i=0;i<cols;i++){
          const c=windows[(i+fl*4+(sign+1))%windows.length];
          const cx=x+((i+.5)/cols-.5)*W;
          b(cx,pos,z+sign*(D/2+.011),W/cols*(modern?.93:.59),shades,.04,modern?c:i%5===3?'#5892a0':deep);
          if(!modern) {
            b(cx,pos-shades*.5,z+sign*(D/2+.035),W/cols*.71,.05,.09,ivory);
            b(cx,pos+.085,z+sign*(D/2+.04),W/cols*.59,.03,.03,stone);
          }
        }
        for(let i=0;i<rows;i++){
          b(x+sign*(W/2+.015),pos,z+((i+.5)/rows-.5)*D,.04,shades,D/rows*(modern?.91:.54),modern?windows[(fl+i*5)%6]:deep);
        }
      }
      if(modern || fl===floors-1)b(x,y+step*(fl+1),z,W+.17,.09,D+.17,modern?trim:ivory);
    }
    b(x,y+H+.075,z,W+.26,.105,D+.26,trim);
    b(x,y+H+.14,z,W-.13,.07,D-.13,'#c9d3c9');
  };
  const gable=(x:number,z:number,y:number,W:number,D:number,rise:number,color:string)=>{
    const a=Math.atan2(rise,D/2),len=Math.hypot(D/2,rise);
    for(const side of [-1,1]){
      model.add('box',[X+x,y+rise/2,Z+z+side*D*.25],[W,.13,len+.09],color,[side*a,0,0]);
      for(let i=0;i<Math.floor(W/.36);i++)model.add('box',[X+x+.19-W/2+i*.36,y+rise/2+.074,Z+z+side*D*.25],[.024,.022,len],color===copper?patina:'#ea9972',[side*a,0,0]);
    }
    b(x,y+rise+.03,z,W+.04,.12,.13,color);
    for(let i=0;i<10;i++) b(x,y+i*rise*.1,z,W-.27,rise*.11,D*(1-i*.1)-.05,ivory);
  };
  const solar=(x:number,y:number,z:number,cols:number,rows:number)=>{
    for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
      const px=x+.47*i,pz=z+.42*j;
      model.add('box',[X+px,y,Z+pz],[.445,.06,.39],'#224c72',[.21,0,0]);
      b(px,y+.035,pz,.42,.012,.016,'#85b3cc');
    }
  };
  const lawn=(x:number,z:number,y:number,W:number,D:number)=>{
    b(x,y,z,W,.08,D,'#9dbf71');
    for(let i=0;i<Math.floor(W/.36);i++)model.add('leaf',[X+x-W/2+.18+i*.36,y+.13,Z+z-D/2+.09],[.22,.17,.21],i%2?'#5da066':'#7eae57');
  };
  b(0,.095,0,w+.78,.18,d+.68,stone);
  b(0,.19,0,w+.52,.11,d+.46,ivory);
  for(let i=0;i<4;i++)b(0,.05+.047*i,d/2+.61-i*.13,1.75-i*.09,.09,.33,trim);
  if(id==='AT'){
    // Clock tower with a copper spire, brick wings and a stone arcade.
    wing(0,0,.24,w,d,2.47,3,brick);
    gable(0,0,2.87,w+.34,d+.3,.76,bronze);
    for(const side of [-1,1]){
      b(side*2.62,1.54,1.84,.19,2.6,.16,ivory);
      b(side*1.14,1.54,1.84,.16,2.6,.16,ivory);
      b(side*2.12,3.48,-.36,.33,.72,.34,brick);
      b(side*2.12,3.85,-.36,.4,.12,.42,ivory);
    }
    b(0,2.15,1.28,1.42,4.1,1.23,ivory);
    b(0,1.27,1.93,1.15,2.12,.07,deep);
    pillared(0,2.23,2.18,4,2.18);
    for(const y of [2.92,4.11]) b(0,y,1.28,1.59,.12,1.38,trim);
    for(const [side,dx,dz] of [[0,0,.625],[1,.71,0],[-1,-.71,0]]){
      const rot:V=[Math.PI/2,side*Math.PI/2,0];
      for(const [i,r] of [.454,.375,.051].entries())model.add('round',[X+dx+side*i*.024,3.51,Z+1.28+dz+(side===0?i*.024:0)],[r,.052,r],i===1?'#fff7d8':deep,rot);
    }
    b(0,3.63,1.965,.038,.25,.03,deep);
    model.add('box',[X-.095,3.46,Z+1.967],[.22,.043,.026],deep,[0,0,.45]);
    b(0,4.4,1.28,1.22,.56,1.08,copper);
    for(let i=-2;i<3;i++)b(i*.232,4.4,1.84,.105,.42,.04,deep);
    b(0,4.71,1.28,1.65,.1,1.46,ivory);
    model.add('spire',[X,5.36,Z+1.28],[1.28,1.35,1.13],copper);
    disk(0,6.1,1.28,.035,.35,'#d89046');
    model.add('leaf',[X,6.31,Z+1.28],[.095,.095,.095],'#ffb757');
  }else if(id==='AN'||id==='SA'){
    const r=w*.48, H=id==='AN'?1.92:2.53;
    disk(0,H/2+.2,0,r,H,deep);
    for(let i=0;i<26;i++){
      const angle=i*Math.PI*2/26;
      disk(Math.sin(angle)*r,H/2+.24,Math.cos(angle)*r,.077,H,ivory);
    }
    for(const y of [.31,H+.15,H+.35]) disk(0,y,0,r+.17,.14,ivory);
    disk(0,H+.48,0,r*.83,.22,copper);
    model.add('dome',[X,H+.55,Z],[r*.78,.86,r*.78],patina);
    disk(0,H+1.41,0,.27,.08,trim);
    disk(0,H+1.53,0,.18,.25,copper);
    pillared(0,r+.17,1.48,4,1.14);
  }else if(id==='CD'||id==='PH'){
    wing(0,0,.24,w,d-.34,1.98,2,bronze);
    gable(0,0,2.35,w+.3,d+.05,.84,copper);
    pillared(0,d/2+.08,w-.35,8,1.94);
    gable(0,d/2+.11,2.65,w+.04,.76,.18,copper);
    for(const i of [-1,0,1]){
      b(i*1.25,2.86,.77,.6,.55,.56,ivory);
      b(i*1.25,2.86,1.066,.4,.36,.05,deep);
      b(i*1.25,3.17,.77,.74,.08,.69,copper);
    }
  }else if(id==='MR'){
    wing(0,0,.24,w,d,1.55,2,'#416a7c',true);
    wing(-.55,-.26,1.91,w-1.1,d-.52,1.63,2,'#466f82',true);
    wing(-1.07,-.42,3.67,w-2.14,d-.84,1.52,2,'#436979',true);
    for(let i=0;i<8;i++)b(-2.81+i*.497,3.62,1.1,.075,3.4,.24,ivory);
    lawn(2.34,0,1.99,.91,d-.21);
    lawn(1.23,-.19,3.74,.87,d-.86);
    lawn(-1.08,-.47,5.42,3.44,2.33);
    b(-1.65,5.59,-.86,1.7,.32,.81,ivory);
    solar(-2.34,5.83,-1.04,4,2);
    for(const i of [-1,1])b(i*.89,.96,2,.11,1.53,.1,ivory);
    b(0,1.71,1.96,2.25,.15,.91,ivory);
  }else if(id==='GR'){
    wing(0,0,.24,w,d,1.82,2,ivory);
    for(let i=-1;i<=1;i++){
      const edge=i*1.51;
      model.add('box',[X+edge,2.55,Z],[1.66,.14,d+.28],bronze,[0,0,.44]);
      b(edge+.68,2.46,0,.09,.74,d+.03,'#70adbc');
      for(let j=0;j<6;j++) b(edge+.5-j*.21,2.35-j*.043,0,.23,.76-j*.086,d-.05,ivory);
    }
    for(let i=-5;i<=5;i++)b(i*.43,1.12,d/2+.11,.12,1.75,.26,'#d89753');
    b(0,1.91,d/2+.25,w+.25,.13,.71,trim);
  }else{
    const h=id==='BY'?2.83:id==='OL'?2.48:1.86;
    wing(0,0,.24,w,d,h,id==='VX'?2:3,'#325e74',true);
    if(id==='BY') {
      b(-1.61,1.82,1.65,1.03,3.25,.82,'#e2a05a');
      for(let i=0;i<5;i++)b(-1.96+i*.17,1.86,2.073,.065,2.39,.02,ivory);
    }else{
      for(let i=0;i<6;i++)b(.29+i*.31,.3+h*.5,d/2+.08,.074,h,.32,copper);
    }
    b(0,1.29,d/2+.17,1.63,.1,.72,trim);
    b(-w*.32,h+.61,-.71,.83,.43,.78,stone);
    b(-w*.32,h+.85,-.71,.91,.1,.84,trim);
    solar(-.8,h+.56,-1.08,6,5);
  }
}
export const Architecture=memo(function Architecture({rooms}:{rooms:Room[]}) {
  const model=useMemo(()=>{const m=new Model();rooms.forEach(room=>designBuilding(m,room));return m;},[rooms]);
  return <ModelView model={model}/>;
});
