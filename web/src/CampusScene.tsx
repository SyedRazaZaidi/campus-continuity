import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { Group, Mesh, MeshBasicMaterial, MathUtils, Vector3, PCFSoftShadowMap } from 'three';
import { expandedCampus, type Layer, type RoomState } from './mapState';
import { softwareRendering } from './CampusRenderer';
import type { Room } from './types';

export function Sun({rooms}:{rooms:Room[]}) {
  const {gl,invalidate}=useThree();
  useLayoutEffect(()=>{
    gl.shadowMap.enabled=true;
    gl.shadowMap.type=PCFSoftShadowMap;
    gl.shadowMap.autoUpdate=false;
    gl.shadowMap.needsUpdate=true;
    invalidate();
  },[rooms,gl,invalidate]);
  return <>
    <hemisphereLight args={['#fffaff','#d6e5ea',1.79]}/>
    <directionalLight position={[-19,31,15]} color="#fff0d4" intensity={2.16} castShadow
      shadow-mapSize-width={2048} shadow-mapSize-height={2048}
      shadow-camera-left={-24} shadow-camera-right={30} shadow-camera-bottom={-22} shadow-camera-top={22}
      shadow-camera-near={.5} shadow-camera-far={90} shadow-bias={-.00024} shadow-normalBias={.042}/>
    <directionalLight position={[16,14,-18]} color="#b6eaff" intensity={.68}/>
    <fog attach="fog" args={['#dcf3f8',59,89]}/>
  </>;
}

function Beacon({r,color,moving}:{r:number;color:string;moving:boolean}) {
  const wave=useRef<Group>(null);
  const time=useRef(0);
  useFrame((_,dt)=>{
    if(moving)time.current+=Math.min(dt,.19);
    wave.current?.children.forEach((obj,index)=>{
      const p=(time.current*.52+index*.5)%1;
      obj.scale.setScalar(.95+p*.32);
      ((obj as Mesh).material as MeshBasicMaterial).opacity=(1-p)*.87;
    });
  });
  return <group ref={wave} position={[0,.16,0]}>
    {[0,1].map(i=><mesh key={i} rotation={[-Math.PI/2,0,0]}>
      <ringGeometry args={[r,r+.105,80]}/><meshBasicMaterial color={color} transparent opacity={.83} depthWrite={false}/>
    </mesh>)}
  </group>;
}
export function Indicators({room,state,selected,layer,seats,delta,moving}:{room:Room;state:RoomState;selected:boolean;layer:Layer;seats:number;delta:number;moving:boolean}) {
  const {width:w,depth:d,height:h}=room;
  const accent=state==='closed'?'#ff4a28':state==='assigned'?'#00ca91':state==='standby'?'#ffad26':'#0088ee';
  const height=layer==='difference'?Math.min(4.7,Math.abs(delta)/26):layer==='seats'?Math.min(4.7,room.capacity/35):0;
  return <group position={[room.x,0,room.z]}>
    {(state!=='open'||selected)&&<>
      <mesh position={[0,.125,0]}><boxGeometry args={[w+.98,.082,d+.9]}/><meshBasicMaterial color={accent}/></mesh>
      <Beacon color={accent} r={Math.hypot(w,d)/2+.1} moving={moving}/>
    </>}
    {height>.001&&<MetricTower base={h+.29} height={height} hue={layer==='difference'?(delta>0?'#00b285':'#f35539'):'#156cb6'}
      progress={layer==='difference'?1:seats/room.capacity}/>}
  </group>;
}

function MetricTower({ height, base, hue, progress }: { height: number; base: number; hue: string; progress: number }) {
  const group = useRef<import('three').Group>(null);
  const { invalidate } = useThree();
  const moved = useRef(false);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  useLayoutEffect(() => {
    if (!group.current) return;
    group.current.scale.y = reducedMotion ? 1 : .04;
    moved.current = reducedMotion;
    invalidate();
  }, [height, progress, reducedMotion, invalidate]);
  useFrame((_, dt) => {
    if (!group.current || moved.current) return;
    group.current.scale.y = MathUtils.damp(group.current.scale.y,1,8,Math.min(dt,.07));
    moved.current = group.current.scale.y > .994;
    if (!moved.current) invalidate();
  });
  const solid = Math.min(1,progress)*height;
  return <group ref={group} position={[.06,base,0]}>
    <mesh position={[0,height/2,0]}><boxGeometry args={[.62,height,.62]} />
      <meshBasicMaterial color={hue} transparent opacity={.26} depthWrite={false} /></mesh>
    {solid > .01 && <mesh position={[0,solid/2,0]}><boxGeometry args={[.53,solid,.53]} />
      <meshBasicMaterial color={hue === '#156cb6' ? '#00386e' : hue} /></mesh>}
    <mesh position={[0,height+.013,0]}><boxGeometry args={[.73,.031,.73]} /><meshBasicMaterial color={hue} /></mesh>
  </group>;
}

export function CameraRig({rooms,labels,zoom,angle,pitch,layer,target,reduced,preview,moving}:{
  rooms:Room[];labels:MutableRefObject<Record<string,HTMLButtonElement|null>>;zoom:number;angle:number;
  pitch:number; layer:Layer; target?:Room; reduced:boolean;preview:boolean;moving:boolean;
}) {
  const {camera,size,invalidate,gl}=useThree();
  const software=softwareRendering(gl);
  const point=useMemo(()=>new Vector3(),[]);
  const wide=expandedCampus(rooms);
  const pose=useRef<number[] | undefined>(undefined);
  const previous=useRef(0);
  const drift=useRef(0);
  useEffect(()=>invalidate(),[invalidate,rooms,size,zoom,angle,pitch,layer,target,moving]);
  useFrame(({clock},dt)=>{
    const metrics=layer==='seats'||layer==='difference';
    const span=wide?49.8:34.8;
    const fit=Math.min(size.width/span,size.height/((wide?22:19.4)+(metrics?4:0)));
    const atHome=!target&&zoom===1&&angle===.31&&pitch===31;
    if(moving && atHome)drift.current+=Math.min(.1,dt);
    const turn=!software&&atHome?Math.sin(drift.current*(preview?.26:.16))*(preview?.147:.044):0;
    const view=preview?[.31+turn,27,-6.7,2.2,-2.24,Math.max(size.width/24,size.height/16)]
      : [angle+turn,pitch,target?.x??(wide?4.7:-.2),target?target.height*.47:metrics?3.67:2.52,
          target?.z??0,target?Math.min(size.width/12.6,size.height/10.9):fit*zoom];
    if(!pose.current)pose.current=[view[0]+.115,...view.slice(1,5),view[5]*.945];
    const now=pose.current;
    const delta=Math.min(.1,Math.max(dt,clock.elapsedTime-previous.current));
    previous.current=clock.elapsedTime;
    let pending=false;
    for(let i=0;i<view.length;i++){
      if(reduced||software||Math.abs(now[i]-view[i])<.0002)now[i]=view[i];
      else {now[i]=MathUtils.damp(now[i],view[i],5.3,delta);pending=true;}
    }
    if(pending&&!moving&&!reduced)invalidate();
    const [yaw,y,x,h,z,scale]=now;
    if('zoom' in camera&&Math.abs(camera.zoom-scale)>.001){camera.zoom=scale;camera.updateProjectionMatrix();}
    camera.position.set(x+Math.sin(yaw)*39,y+h,z+Math.cos(yaw)*39);
    camera.lookAt(x,h,z);
    camera.updateMatrixWorld();
    const placed:number[][]=[];
    for(const room of rooms){
      const marker=labels.current[room.id];
      if(!marker)continue;
      point.set(room.x,room.height+.56,room.z+(room.id==='AT'?1.23:0)).project(camera);
      const left=(point.x+1)*.5*size.width;
      let top=(1-point.y)*.5*size.height;
      if(!target&&zoom===1){
        const nearTools=Math.abs(left-size.width*.5)<230||size.width<=740;
        top=Math.max(nearTools?77:25,Math.min(size.height-26,top));
      }
      const width=size.width<760?51:118;
      for(const [px,py] of placed)if(Math.abs(px-left)<width&&Math.abs(py-top)<35)top=py+37;
      placed.push([left,top]);
      marker.style.left=left+'px';marker.style.top=top+'px';
      marker.style.visibility=target&&room.id!==target.id?'hidden':'visible';
    }
  });
  return null;
}
