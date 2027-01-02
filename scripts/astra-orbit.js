// Build with three 0.180.0 and esbuild 0.25.11 --bundle --minify --outfile=public/astra/assets/orbit.js
import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

function orbit(host) {
  const canvas=document.createElement('canvas');
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true});
  if(!gl)return;
  const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-2.38,2.38,2.38,-2.38,.1,35);
  camera.position.set(0,.05,10);
  const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment();
  scene.environment=pmrem.fromScene(room,.035).texture;
  pmrem.dispose();room.dispose();
  const group=(parent,x=0,y=0,z=0)=>{
    const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g;
  };
  function mesh(parent,geometry,material,x,y,z){
    const m=new T.Mesh(geometry,material);parent.add(m);m.position.set(x,y,z);return m;
  }
  const sphere=new T.SphereGeometry(1,48,32);
  function bubble(parent,mat,x,y,z,w,h,d){
    const o=mesh(parent,sphere,mat,x,y,z);o.scale.set(w,h,d);return o;
  }
  const box=(parent,mat,x,y,z,w,h,d,r)=>mesh(parent,new RoundedBoxGeometry(w,h,d,8,r),mat,x,y,z);
  const ring=(parent,mat,x,y,z,r,t)=>mesh(parent,new T.TorusGeometry(r,t,12,88),mat,x,y,z);
  const paint=(color,metalness,roughness,extra={})=>new T.MeshPhysicalMaterial({color,metalness,roughness,clearcoat:.85,...extra});
  const pearl=paint(0xedeaff,.39,.25,{iridescence:.39});
  const chrome=paint(0x8888fb,.76,.2);
  const glass=paint(0x080832,.37,.23,{clearcoat:.5,envMapIntensity:.24});
  const neon=new T.MeshBasicMaterial({color:0x9affff});
  const blue=paint(0x4847ef,.45,.24,{emissive:0x2713ab});
  const light=(color,intensity,x,y,z)=>groupLight(new T.DirectionalLight(color,intensity),x,y,z);
  function groupLight(l,x,y,z){scene.add(l);l.position.set(x,y,z)}
  light(0xfffbf0,2.05,4,5,4);light(0x8fc9ff,3,-4,2,-2);light(0xffa1ee,3,4,0,-3);
  light(0x8775f6,.83,0,-4,1);
  const bot=group(scene),head=group(bot,0,.49),eyes=[];
  box(head,pearl,0,0,0,2.47,1.88,1.82,.87);
  box(head,chrome,0,-.02,.37,2.24,1.58,1.32,.65);
  box(head,glass,0,-.03,.45,2.16,1.5,1.34,.67);
  for (const side of [-1,1]){
    const ear=group(head,side*1.19,0,0);
    bubble(ear,chrome,0,0,0,.22,.43,.43);
    ring(ear,neon,side*.155,0,0,.29,.022).rotation.y=Math.PI/2;
    bubble(ear,pearl,side*.14,0,0,.115,.275,.275);
    const eye=group(head,side*.447,.005,1.12);
    eyes.push(eye);
    bubble(eye,neon,0,0,0,.103,.222,.037);
    const glow=new T.PointLight(0x39ddff,.16,.52);eye.add(glow);glow.position.z=.16;
  }
  const smile=new T.QuadraticBezierCurve3(new T.Vector3(-.135,-.194,1.123),new T.Vector3(0,-.335,1.14),new T.Vector3(.135,-.194,1.123));
  mesh(head,new T.TubeGeometry(smile,22,.026,9,false),neon,0,0,0);
  const halo=group(head,0,1.22,0);halo.rotation.x=1.33;
  ring(halo,chrome,0,0,0,.55,.056);ring(halo,neon,0,0,.04,.55,.018);
  bubble(bot,chrome,0,-.52,0,.55,.19,.53);
  bubble(bot,pearl,0,-1,0,.72,.73,.64);
  bubble(bot,blue,0,-.972,.615,.282,.282,.09);
  ring(bot,chrome,0,-.97,.626,.28,.028);
  function gleam(parent,x,y,z,s){
    const shape=new T.Shape();shape.moveTo(0,1);
    shape.quadraticCurveTo(.17,.15,.85,0);shape.quadraticCurveTo(.17,-.15,0,-1);
    shape.quadraticCurveTo(-.17,-.15,-.85,0);shape.quadraticCurveTo(-.17,.15,0,1);
    const star=mesh(parent,new T.ShapeGeometry(shape),neon,x,y,z);star.scale.setScalar(s);return star;
  }
  gleam(bot,0,-.97,.711,.2);
  const arms=[-1,1].map(side=>{
    const arm=group(bot,.81*side,-.72,0);
    bubble(arm,chrome,0,0,0,.18,.18,.18);
    bubble(arm,pearl,0,-.34,.03,.235,.505,.26);
    return arm;
  });
  arms[0].rotation.z=-.33;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let x=0,y=0,tx=0,ty=0,last=-100,waved=-3000,visible=false,frame=0;
  function render(now){
    frame=0;
    if(!visible||document.hidden)return;
    const still=reduced.matches;
    if(!still)frame=requestAnimationFrame(render);
    if(!still&&now-last<40)return;
    last=now;
    const t=still?0:now/1000;
    x=still?0:x+.12*(tx-x);y=still?0:y+.12*(ty-y);
    bot.position.y=Math.sin(t*1.8)*.085;
    bot.rotation.set(.03,.29+x*.13,-.075+.038*Math.sin(t*1.7));
    head.rotation.set(y*.19,x*.35-.065,.16+.04*Math.cos(t*1.8));
    halo.rotation.y=.15*Math.cos(t*1.45);
    const wave=still?0:Math.max(0,1-(now-waved)/1600);
    arms[1].rotation.z=.92+.11*Math.sin(t*2)+wave*(1.46+.65*Math.sin(t*15));
    arms[0].rotation.z=-.45-.1*Math.cos(t*2);
    const blink=1-.93*Math.exp(-Math.pow(((t+1.1)%4-2)/.091,2));
    eyes.forEach(eye=>eye.scale.y=blink);
    renderer.render(scene,camera);
    if(!canvas.parentNode)host.append(canvas);
  }
  function resume(){cancelAnimationFrame(frame);last=-100;frame=requestAnimationFrame(render)}
  new ResizeObserver(()=>{
    const width=Math.min(820,Math.round(host.clientWidth*Math.min(2,devicePixelRatio)));
    if(width>0){renderer.setSize(width,width,false);resume()}
  }).observe(host);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;resume()}).observe(host);
  document.addEventListener('visibilitychange',resume);
  reduced.addEventListener('change',resume);
  window.addEventListener('pointermove',e=>{
    tx=e.clientX/innerWidth*2-1;ty=Math.min(1,e.clientY/250-.65);
  },{passive:true});
  host.addEventListener('click',()=>{waved=performance.now()});
  canvas.addEventListener('webglcontextlost',()=>{visible=false;canvas.remove();host.disabled=true});
  host.disabled=false;
}
const host=document.getElementById('orb');
if(host)try{orbit(host)}catch{host.disabled=true}
