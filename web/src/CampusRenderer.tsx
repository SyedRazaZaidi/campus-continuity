import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { DepthTexture, Group, Matrix4, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial,
  SRGBColorSpace, Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';

// On devices using a software rasterizer, redraw static architecture only when the
// view changes. Copy its depth as well so pedestrians still disappear behind walls.
const modes = new WeakMap<WebGLRenderer,boolean>();
export function softwareRendering(gl:WebGLRenderer){
  if (!modes.has(gl)) {
    const ctx=gl.getContext();
    const ext=ctx.getExtension('WEBGL_debug_renderer_info');
    modes.set(gl,!!ext&&/swiftshader|llvmpipe|software rasterizer|softpipe/i.test(ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL)));
  }
  return modes.get(gl)!;
}
function createPass(){
  const target=new WebGLRenderTarget(1,1,{samples:4,depthTexture:new DepthTexture(1,1),colorSpace:SRGBColorSpace});
  const material=new ShaderMaterial({
    uniforms:{ground:{value:target.texture},depthMap:{value:target.depthTexture}},
    vertexShader:`
      varying vec2 coords;
      void main(){coords=uv;gl_Position=vec4(position.xy,0.0,1.0);}
    `,
    fragmentShader:`
      varying vec2 coords;
      uniform sampler2D ground;
      uniform sampler2D depthMap;
      void main(){
        gl_FragColor=texture2D(ground,coords);
        gl_FragDepth=texture2D(depthMap,coords).r;
        #include <colorspace_fragment>
      }
    `
  });
  const quad=new Mesh(new PlaneGeometry(2,2),material);
  quad.frustumCulled=false;
  const scene=new Scene();
  scene.add(quad);
  return {target,quad,scene,orthographic:new OrthographicCamera(),size:new Vector2(),projection:new Matrix4(),view:new Matrix4()};
}
export function CampusRenderer({scenery,children,sleeping}:{scenery:ReactNode;children:ReactNode;sleeping:boolean}) {
  const {gl}=useThree();
  const base=useRef<Group>(null);
  const movers=useRef<Group>(null);
  const pass=useMemo(()=>softwareRendering(gl)?createPass():undefined,[gl]);
  useLayoutEffect(()=>()=>{ if(pass){
    pass.target.dispose();pass.quad.geometry.dispose();pass.quad.material.dispose();
  }},[pass]);
  useFrame(({scene,camera})=>{
    if(sleeping)return;
    if(!pass||!base.current||!movers.current){gl.render(scene,camera);return;}
    const {target,size,view,projection}=pass;
    gl.getDrawingBufferSize(size);
    if(target.width!==size.x||target.height!==size.y||!view.equals(camera.matrixWorld)||
      !projection.equals(camera.projectionMatrix)||gl.shadowMap.needsUpdate){
      target.setSize(size.x,size.y);
      base.current.visible=true;
      movers.current.visible=false;
      gl.setRenderTarget(target);
      gl.render(scene,camera);
      gl.setRenderTarget(null);
      view.copy(camera.matrixWorld);
      projection.copy(camera.projectionMatrix);
    }
    base.current.visible=false;
    movers.current.visible=true;
    gl.render(pass.scene,pass.orthographic);
    gl.autoClear=false;
    gl.render(scene,camera);
    gl.autoClear=true;
  },1);
  return <><group ref={base}>{scenery}</group><group ref={movers}>{children}</group></>;
}
