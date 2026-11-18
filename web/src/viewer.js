import * as THREE from 'three';
import {OrbitControls} from 'three/addons/OrbitControls.js';
import {createStudio} from './studio.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {SSAOPass} from 'three/addons/postprocessing/SSAOPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {buildPlatform} from './model.js';
import {parts} from './config.js';
import {frameYaw,motionRates,motionLimits} from './mounts.js';

const vec=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const zeroPose=()=>({x:0,y:0,z:0,rx:0,ry:0,rz:0});
const directions={plan:vec(-.001*Math.cos(frameYaw),-.001*Math.sin(frameYaw),1).normalize(),photo:vec(1,.15,.095).normalize(),iso:vec(.9,-1.32,1.5).normalize(),top:vec(0,-.001,1).normalize(),front:vec(0,-1,.025).normalize(),side:vec(1,0,.025).normalize()};
const shortNames={base:'固定基座',platform:'悬挂平台',suspension:'柔性悬挂',horizontal:'水平电机',vertical:'竖直电机',sensors:'惯性传感器'};
const SVG='http://www.w3.org/2000/svg';

export class PlatformViewer{
  constructor(container,labelContainer,onSelect,onOrbit){
    this.container=container;this.labelContainer=labelContainer;this.onSelect=onSelect;this.onOrbit=onOrbit;
    this.state={mode:'internal',dof:'z',playing:false,amplitude:.5,speed:1,labels:true,axes:false,explode:0,phase:0};
    this.pose=zeroPose();this.explodeCurrent=0;this.lastTime=null;this.disposed=false;this.needsRender=true;
    this.motionDirty=true;this.frameID=null;this.frame=this.frame.bind(this);
    this.scene=new THREE.Scene();
    this.camera=new THREE.PerspectiveCamera(36,1,.05,300);this.camera.up.set(0,0,1);this.camera.position.set(8,-11,12);
    this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
    this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate=false;this.renderer.shadowMap.needsUpdate=true;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.00;
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute('aria-label','AVIS Six 三维装配模型');this.renderer.domElement.setAttribute('role','img');
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost',event=>{
      event.preventDefault();this.state.playing=false;
      document.querySelector('#render-status').textContent='图形上下文已丢失';
      document.querySelector('#loading').className='loading error';
      document.querySelector('#loading strong').textContent='请刷新页面恢复三维场景';
      document.querySelector('#loading span').textContent='浏览器暂时释放了图形资源。';
    });
    this.studio=createStudio(this.scene,this.renderer);
    this.grid=new THREE.GridHelper(50,50,0x9baeb7,0x869ba7);this.grid.rotation.x=Math.PI/2;this.grid.position.z=-.853;
    this.grid.material.transparent=true;this.grid.material.opacity=.24;this.grid.material.depthWrite=false;this.grid.visible=false;this.scene.add(this.grid);
    this.model=buildPlatform();this.scene.add(this.model.root);
    this.composer=new EffectComposer(this.renderer);this.composer.renderTarget1.samples=4;this.composer.renderTarget2.samples=4;
    this.composer.addPass(new RenderPass(this.scene,this.camera));
    this.aoPass=new SSAOPass(this.scene,this.camera,1,1,16);this.aoPass.kernelRadius=.42;this.aoPass.minDistance=.001;this.aoPass.maxDistance=.048;
    this.composer.addPass(this.aoPass);this.composer.addPass(new OutputPass());
    this.controls=new OrbitControls(this.camera,this.renderer.domElement);
    this.controls.enableDamping=true;this.controls.dampingFactor=.09;this.controls.zoomSpeed=.65;
    this.controls.minDistance=1.8;this.controls.maxDistance=110;this.controls.maxPolarAngle=Math.PI*.49;this.controls.minPolarAngle=.001;
    this.controls.screenSpacePanning=true;this.controls.autoRotateSpeed=.6;this.controls.target.set(0,0,1.6);
    // Wheel updates happen synchronously inside OrbitControls. Always invalidate
    // the next frame on change, including changes consumed before the RAF tick.
    this.controls.addEventListener('change',()=>this.invalidate());
    this.controls.addEventListener('start',()=>{this.cameraTransition=null;this.onOrbit();});
    this.raycaster=new THREE.Raycaster();this.pointer=new THREE.Vector2();
    const canvas=this.renderer.domElement,activePointers=new Set();
    canvas.addEventListener('pointerdown',e=>{
      activePointers.add(e.pointerId);
      this.pointerStart=activePointers.size===1&&e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
    });
    canvas.addEventListener('pointermove',e=>{
      const start=this.pointerStart;
      if(start?.id===e.pointerId&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>5)this.pointerStart=null;
    });
    canvas.addEventListener('pointercancel',e=>{activePointers.delete(e.pointerId);this.pointerStart=null;});
    canvas.addEventListener('pointerup',e=>{
      activePointers.delete(e.pointerId);
      const start=this.pointerStart;this.pointerStart=null;
      if(!start||start.id!==e.pointerId||activePointers.size||Math.hypot(e.clientX-start.x,e.clientY-start.y)>5)return;
      const hit=this.pick(e.clientX,e.clientY);
      this.onSelect(hit?.object.userData.part??null,this.model.memberOf(hit?.object));
    });
    this.renderer.domElement.addEventListener('dblclick',e=>{
      const hit=this.pick(e.clientX,e.clientY);
      if(hit)this.onLocate?.(hit.object.userData.part,this.model.memberOf(hit.object));
    });
    // Callout buttons stay clickable without swallowing wheel / trackpad zoom.
    const forwardWheel=e=>{
      e.preventDefault();
      this.renderer.domElement.dispatchEvent(new WheelEvent('wheel',{deltaX:e.deltaX,deltaY:e.deltaY,deltaZ:e.deltaZ,deltaMode:e.deltaMode,clientX:e.clientX,clientY:e.clientY,ctrlKey:e.ctrlKey,shiftKey:e.shiftKey,bubbles:false,cancelable:true}));
    };
    labelContainer.addEventListener('wheel',forwardWheel,{passive:false});
    this.lineLayer=document.querySelector('#callout-lines');
    this.labelItems=this.model.labels.map(item=>{
      const el=document.createElement('button');el.className='scene-label';el.style.setProperty('--tag-color',parts[item.part].color);
      el.innerHTML='<span class="callout-id">'+item.text+'</span><span class="callout-name">'+shortNames[item.part]+'</span>';
      el.setAttribute('aria-label',item.text+' '+parts[item.part].name);
      const member=this.model.members.has(item.text)?item.text:null;
      el.addEventListener('click',()=>this.onSelect(item.part,member));
      el.addEventListener('dblclick',()=>this.onLocate?.(item.part,member));
      labelContainer.appendChild(el);
      const line=document.createElementNS(SVG,'path'),dot=document.createElementNS(SVG,'circle');
      line.setAttribute('stroke',parts[item.part].color);line.setAttribute('fill','none');line.setAttribute('stroke-linejoin','round');
      dot.setAttribute('r','3.2');dot.setAttribute('fill','#f5fafb');dot.setAttribute('stroke',parts[item.part].color);
      this.lineLayer.append(line,dot);return {...item,member,el,line,dot};
    });
    this.directionItems=this.model.directionLabels.map(item=>{
      const el=document.createElement('span');el.className='direction-label';el.style.setProperty('--direction-color',item.color);
      el.textContent=item.text;document.querySelector('#direction-labels').appendChild(el);return {...item,el};
    });
    this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(container);this.resize();
    this.setView('iso',true);
  }
  invalidate(){
    this.needsRender=true;
    if(this.frameID===null&&!this.disposed)this.frameID=requestAnimationFrame(this.frame);
  }
  resize(){
    const width=this.container.clientWidth,height=this.container.clientHeight;
    if(!width||!height||(width===this.width&&height===this.height))return;
    const previousAspect=this.camera.aspect;this.invalidate();
    this.width=width;this.height=height;
    this.camera.aspect=this.width/this.height;this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width,this.height,false);this.composer.setSize(this.width,this.height);
    this.lineLayer?.setAttribute('viewBox','0 0 '+this.width+' '+this.height);
    if(this.homeDistance&&Math.abs(previousAspect-this.camera.aspect)>.2){
      if(this.focusTarget)this.focus(this.focusTarget.part,this.focusTarget.member);
      else this.fit();
    }
  }
  objectVisible(object){for(let current=object;current;current=current.parent)if(!current.visible)return false;return true;}
  pick(x,y){
    const bounds=this.renderer.domElement.getBoundingClientRect();
    this.pointer.set((x-bounds.left)/bounds.width*2-1,-(y-bounds.top)/bounds.height*2+1);this.raycaster.setFromCamera(this.pointer,this.camera);
    return this.raycaster.intersectObjects(this.model.pickables,false).find(hit=>this.objectVisible(hit.object));
  }
  assemblyBounds(part,member=null){
    if(this.model.update(this.pose,this.state.explode))this.renderer.shadowMap.needsUpdate=true;
    const points=this.model.getFitPoints(part,member);
    this.model.update(this.pose,this.explodeCurrent);
    const bounds=new THREE.Box3().setFromPoints(points);
    bounds.fitPoints=points;
    return bounds;
  }
  aim(bounds,direction,instant=false){
    if(bounds.isEmpty())return;
    const azimuth=Math.atan2(direction.y,direction.x);
    const elevation=THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(direction.z,-1,1)),
      Math.PI/2-this.controls.maxPolarAngle,Math.PI/2-this.controls.minPolarAngle);
    direction.set(Math.cos(elevation)*Math.cos(azimuth),Math.cos(elevation)*Math.sin(azimuth),Math.sin(elevation));
    const center=bounds.getCenter(vec()),right=vec(0,0,1).cross(direction).normalize();
    if(right.lengthSq()<.01)right.set(1,0,0);
    const up=direction.clone().cross(right).normalize();
    const tan=Math.tan(THREE.MathUtils.degToRad(this.camera.fov)/2);
    const heightFraction=this.width<550?.83:.91,widthFraction=this.width<550?.89:.93;
    const kx=tan*this.camera.aspect*widthFraction,ky=tan*heightFraction;
    let left=Infinity,rightEdge=-Infinity,bottom=Infinity,top=-Infinity,front=-Infinity;
    const offset=vec();
    // A point at depth z needs |x - targetX| <= (distance - z) * kx, likewise for y.
    // Intersect those intervals to center the silhouette, including in exploded views.
    for(const point of bounds.fitPoints){
      offset.copy(point).sub(center);
      const x=offset.dot(right),y=offset.dot(up),z=offset.dot(direction);
      left=Math.min(left,x-kx*z);rightEdge=Math.max(rightEdge,x+kx*z);
      bottom=Math.min(bottom,y-ky*z);top=Math.max(top,y+ky*z);front=Math.max(front,z);
    }
    const extent=Math.max((rightEdge-left)/(2*kx),(top-bottom)/(2*ky),front+this.camera.near);
    const distance=THREE.MathUtils.clamp(extent*1.018,this.controls.minDistance+.05,100);
    this.homeDistance=distance;
    center.addScaledVector(right,(left+rightEdge)/2).addScaledVector(up,(bottom+top)/2);
    const position=center.clone().addScaledVector(direction,distance);
    this.invalidate();this.controls.autoRotate=false;
    if(instant||window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      this.cameraTransition=null;this.camera.position.copy(position);this.controls.target.copy(center);this.controls.update();
      return;
    }
    const start=this.camera.position.clone().sub(this.controls.target);
    const fromAzimuth=Math.atan2(start.y,start.x),turn=azimuth-fromAzimuth;
    this.cameraTransition={
      start:performance.now(),fromTarget:this.controls.target.clone(),target:center,
      fromDistance:start.length(),distance,fromAzimuth,turn:Math.atan2(Math.sin(turn),Math.cos(turn)),
      fromElevation:Math.atan2(start.z,Math.hypot(start.x,start.y)),elevation
    };
  }
  setView(name,instant=false){this.focusTarget=null;this.aim(this.assemblyBounds(),(directions[name]??directions.iso).clone(),instant);}
  fit(){this.focusTarget=null;this.aim(this.assemblyBounds(),this.camera.position.clone().sub(this.controls.target).normalize());}
  focus(part,member=null){
    this.focusTarget={part,member};
    const bounds=this.assemblyBounds(part,member);
    const direction=this.camera.position.clone().sub(this.controls.target).normalize();
    if(member&&!bounds.isEmpty()){
      const center=bounds.getCenter(vec());
      direction.set(center.x,center.y,0).normalize();
      direction.z=part==='vertical' ? .14 : .86;
      direction.normalize();
      if(this.model.getState().sectionMember===member)direction.copy(this.model.sectionView(member));
    }
    this.aim(bounds,direction);
  }
  setAutoRotate(value){
    if(value)this.cameraTransition=null;
    this.controls.autoRotate=value;
    this.invalidate();
  }
  zoom(scale){
    this.cameraTransition=null;this.controls.autoRotate=false;
    const vector=this.camera.position.clone().sub(this.controls.target);
    vector.setLength(THREE.MathUtils.clamp(vector.length()*scale,this.controls.minDistance,this.controls.maxDistance));
    this.camera.position.copy(this.controls.target).add(vector);this.controls.update();this.invalidate();this.onOrbit();
  }
  setMode(mode){
    if(this.state.mode===mode)return;
    this.state.mode=mode;this.model.setMode(mode);this.renderer.shadowMap.needsUpdate=true;this.invalidate();
  }
  setExplode(value){
    const changed=this.state.explode!==value;this.invalidate();this.state.explode=THREE.MathUtils.clamp(value,0,3);
    if(changed)this.fit();
  }
  isolate(part,member=null){
    if(!this.returnView){
      this.returnView={position:this.camera.position.clone(),target:this.controls.target.clone(),distance:this.homeDistance,
        focus:this.focusTarget,section:this.model.getState().sectionMember,aspect:this.camera.aspect,rotate:this.controls.autoRotate};
    }
    this.model.setIsolation(part,member);this.studio.shadow.visible=part==='base';this.renderer.shadowMap.needsUpdate=true;
    this.focus(part,member);this.invalidate();
  }
  restoreIsolation(){
    const saved=this.returnView;
    if(!saved)return;
    this.returnView=null;this.model.setIsolation(null);
    this.model.setSection(saved.section===this.model.getState().selectionMember?saved.section:null);
    this.studio.shadow.visible=true;this.renderer.shadowMap.needsUpdate=true;
    this.cameraTransition=null;this.focusTarget=saved.focus;this.homeDistance=saved.distance;
    this.camera.position.copy(saved.position);this.controls.target.copy(saved.target);this.controls.update();
    if(Math.abs(saved.aspect-this.camera.aspect)>.15){
      if(saved.focus)this.focus(saved.focus.part,saved.focus.member);else this.fit();
    }
    this.controls.autoRotate=saved.rotate;this.invalidate();
  }
  setInstalled(value){
    this.model.setInstalled(value);this.renderer.shadowMap.needsUpdate=true;this.invalidate();
  }
  setVisible(part,value){this.model.setVisible(part,value);this.renderer.shadowMap.needsUpdate=true;this.invalidate();}
  setSection(member){
    if(this.model.setSection(member))this.renderer.shadowMap.needsUpdate=true;
    this.invalidate();
  }
  select(part,member=null){
    if(this.model.select(part,member))this.renderer.shadowMap.needsUpdate=true;
    this.labelItems.forEach(item=>item.el.setAttribute('aria-pressed',String(item.part===part&&item.member===member)));
    this.invalidate();
  }
  setAxes(value){this.state.axes=value;this.model.setAxes(value);this.invalidate();}
  setLabels(value){this.state.labels=value;this.invalidate();}
  setGrid(value){this.grid.visible=value;this.invalidate();}
  recalculatePose(){
    this.pose=zeroPose();const amount=Math.sin(this.state.phase)*this.state.amplitude;
    this.pose[this.state.dof]=amount*(this.state.dof.startsWith('r')?motionLimits.rotation:motionLimits.translation);this.motionDirty=true;this.invalidate();
  }
  setDof(dof){this.state.dof=dof;this.state.phase=0;this.recalculatePose();}
  setAmplitude(value){this.state.amplitude=THREE.MathUtils.clamp(value,0,1);this.recalculatePose();}
  setSpeed(value){this.state.speed=value;}
  setPhase(value){this.state.playing=false;this.state.phase=value;this.recalculatePose();}
  play(value){this.state.playing=value;this.invalidate();}
  resetMotion(){this.state.playing=false;this.state.phase=0;this.recalculatePose();}
  project(parent,anchor){
    const point=parent.localToWorld(anchor.clone());
    if(this.camera.position.clone().sub(point).dot(this.camera.getWorldDirection(vec()))>0)return null;
    point.project(this.camera);if(point.z< -1||point.z>1||Math.abs(point.x)>1.1||Math.abs(point.y)>1.1)return null;
    return {x:(point.x*.5+.5)*this.width,y:(-.5*point.y+.5)*this.height};
  }
  hideLabel(item){
    item.el.hidden=true;item.line.style.display=item.dot.style.display='none';item.displayed=false;
  }
  updateLabels(){
    const {selection:selected,selectionMember,isolation}=this.model.getState();
    const candidates={left:[],right:[]},compact=this.width<550;
    const boxWidth=compact?38:108,boxHeight=compact?24:28;
    this.labelContainer.classList.toggle('compact',compact);
    this.labelItems.forEach(item=>{
      let visible=this.state.labels&&this.objectVisible(item.parent);
      if(!isolation&&this.state.mode==='assembly'&&['sensors','suspension','horizontal'].includes(item.part))visible=false;
      if(selected)visible=visible&&selected===item.part&&(!selectionMember||selectionMember===item.member);
      else visible=visible&&(this.state.mode==='assembly'?['base','platform','vertical']:['horizontal','vertical','sensors']).includes(item.part);
      const cover=item.coverAnchor&&this.objectVisible(item.coverAnchor);
      const point=visible?this.project(cover?item.coverAnchor:item.parent,cover?vec():item.position):null;
      if(!point){this.hideLabel(item);return;}
      const side=point.x<this.width/2?'left':'right';candidates[side].push({...item,item,point});
    });
    for(const [side,items] of Object.entries(candidates)){
      items.sort((a,b)=>a.point.y-b.point.y);
      if(!items.length)continue;
      const edge=side==='left'?Math.min(...items.map(e=>e.point.x)):Math.max(...items.map(e=>e.point.x));
      const margin=compact?8:15,reach=compact?margin:Math.max(margin,this.width*.22-boxWidth*.4);
      const x=side==='left'?THREE.MathUtils.clamp(edge-boxWidth-36,margin,reach):
        THREE.MathUtils.clamp(edge+36,this.width-boxWidth-reach,this.width-boxWidth-margin);
      const top=side==='left'?50:19,bottom=Math.max(top+boxHeight,this.height-(side==='left'?66:19)-boxHeight);
      const gap=Math.min(boxHeight+12,(bottom-top)/Math.max(1,items.length-1));
      let cursor=top-gap;
      items.forEach(entry=>{entry.y=Math.max(cursor+gap,Math.min(bottom,entry.point.y-boxHeight/2));cursor=entry.y;});
      let ceiling=bottom;
      for(let i=items.length-1;i>=0;i--){items[i].y=Math.min(items[i].y,ceiling);ceiling=items[i].y-gap;}
      items.forEach(entry=>{
        const {item,point}=entry;
        const y=Math.max(top,entry.y),middle=y+boxHeight/2;
        const join=side==='left'?x+boxWidth:x,elbow=side==='left'?join+15:join-15;
        item.box={x,y,w:boxWidth,h:boxHeight};item.anchor=point;item.join=join;item.elbow=elbow;item.displayed=true;
        item.el.hidden=false;item.el.style.transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px)';
        item.el.style.width=boxWidth+'px';item.el.style.height=boxHeight+'px';
        item.line.style.display=item.dot.style.display='';
        item.line.setAttribute('d','M'+point.x+','+point.y+' L'+elbow+','+middle+' L'+join+','+middle);
        item.line.setAttribute('stroke-width',selected?'1.8':'1.3');item.line.setAttribute('opacity',selected?'1':'.78');
        item.dot.setAttribute('cx',String(point.x));item.dot.setAttribute('cy',String(point.y));item.dot.setAttribute('stroke-width','1.5');
      });
    }
    this.directionItems.forEach(item=>{
      const p=this.objectVisible(item.parent)?this.project(item.parent,item.position):null;
      item.displayed=Boolean(p);item.el.hidden=!p;
      if(p){item.point=p;item.el.style.transform='translate('+(p.x+6)+'px,'+(p.y-14)+'px)';}
    });
  }
  updateCompass(){
    const zoom=Math.round(100*this.homeDistance/this.controls.getDistance());
    if(zoom!==this.zoomPercent){
      this.zoomPercent=zoom;document.querySelector('#zoom-value').textContent=zoom+'%';
    }
    if(this.compassOrientation?.equals(this.camera.quaternion))return;
    this.compassOrientation??=new THREE.Quaternion();
    this.compassOrientation.copy(this.camera.quaternion);
    const inverse=this.camera.quaternion.clone().invert();
    const axes=[{name:'X',v:vec(1,0,0),color:'#ed9a8b'},{name:'Y',v:vec(0,1,0),color:'#8ac8a8'},{name:'Z',v:vec(0,0,1),color:'#91bfe1'}];
    axes.forEach(a=>a.v.applyQuaternion(inverse));axes.sort((a,b)=>a.v.z-b.v.z);
    document.querySelector('#compass-svg').innerHTML='<circle cx="50" cy="50" r="27" fill="#26343d" fill-opacity=".9" stroke="#83959b" stroke-width=".8"/>'+axes.map(({name,v,color})=>{
      const x=50+v.x*30,y=50-v.y*30;
      return '<line x1="50" y1="50" x2="'+x+'" y2="'+y+'" stroke="'+color+'" stroke-width="2.1"/><circle cx="'+x+'" cy="'+y+'" r="9" fill="#26343d" stroke="'+color+'" stroke-width="1"/><text x="'+x+'" y="'+(y+3.5)+'" fill="'+color+'" stroke="none" text-anchor="middle" font-size="10" font-family="Arial" font-weight="600">'+name+'</text>';
    }).join('')+'<circle cx="50" cy="50" r="2.5" fill="#6f8798" stroke="none"/>';
  }
  frame(time){
    if(this.disposed)return;
    const dt=this.lastTime===null?0:Math.max(0,(time-this.lastTime)/1000);this.lastTime=time;
    const transition=this.cameraTransition;
    if(transition){
      const progress=THREE.MathUtils.clamp((time-transition.start)/520,0,1);
      const t=progress*progress*(3-2*progress);
      const azimuth=transition.fromAzimuth+transition.turn*t;
      const elevation=THREE.MathUtils.lerp(transition.fromElevation,transition.elevation,t);
      const distance=THREE.MathUtils.lerp(transition.fromDistance,transition.distance,t);
      this.controls.target.lerpVectors(transition.fromTarget,transition.target,t);
      const radius=distance*Math.cos(elevation);
      this.camera.position.set(radius*Math.cos(azimuth),radius*Math.sin(azimuth),distance*Math.sin(elevation)).add(this.controls.target);
      if(progress===1)this.cameraTransition=null;
    }
    const previous=this.explodeCurrent;
    this.explodeCurrent=THREE.MathUtils.lerp(this.explodeCurrent,this.state.explode,1-Math.exp(-7*dt));
    if(Math.abs(this.explodeCurrent-this.state.explode)<.0001)this.explodeCurrent=this.state.explode;
    if(this.state.playing){this.state.phase=(this.state.phase+dt*motionRates[this.state.dof]*this.state.speed)%(Math.PI*2);this.recalculatePose();}
    const cameraChanged=this.controls.update(dt);
    if(this.needsRender||cameraChanged||transition||this.state.playing||previous!==this.explodeCurrent){
      if(this.model.update(this.pose,this.explodeCurrent))this.renderer.shadowMap.needsUpdate=true;
      this.scene.updateMatrixWorld(true);
      this.updateLabels();this.updateCompass();this.composer.render();
      if(this.motionDirty){this.onMotion?.();this.motionDirty=false;}
    }
    this.frameID=null;this.needsRender=false;
    if(this.state.playing||this.controls.autoRotate||this.cameraTransition||cameraChanged||this.explodeCurrent!==this.state.explode){
      this.frameID=requestAnimationFrame(this.frame);
    }else{
      this.lastTime=null;
    }
  }
  async exportPNG(){
    if(this.model.update(this.pose,this.explodeCurrent))this.renderer.shadowMap.needsUpdate=true;
    this.scene.updateMatrixWorld(true);this.updateLabels();this.composer.render();
    const source=this.renderer.domElement,canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;
    const context=canvas.getContext('2d');context.drawImage(source,0,0);
    const scale=canvas.width/this.width;context.scale(scale,scale);
    const pill=(x,y,w,h,r,fill,stroke)=>{
      context.beginPath();context.roundRect(x,y,w,h,r);context.fillStyle=fill;context.fill();
      if(stroke){context.strokeStyle=stroke;context.lineWidth=1;context.stroke();}
    };
    const wordmark=document.querySelector('.brand-wordmark');
    if(wordmark.complete&&wordmark.naturalWidth){
      pill(12,10,102,30,5,'#eaf1ed');
      context.drawImage(wordmark,19,12,88,26);
    }
    this.labelItems.filter(item=>item.displayed).forEach(item=>{
      const {x,y,w,h}=item.box,middle=y+h/2,color=parts[item.part].color;
      context.strokeStyle=color;context.lineWidth=1.4;context.beginPath();
      context.moveTo(item.anchor.x,item.anchor.y);context.lineTo(item.elbow,middle);context.lineTo(item.join,middle);context.stroke();
      context.beginPath();context.arc(item.anchor.x,item.anchor.y,3,0,Math.PI*2);context.fillStyle='#ecf4f1';context.fill();context.stroke();
      pill(x,y,w,h,5,'#25333b','#819699');
      pill(x+4,y+3,w>70?27:w-8,h-6,3,'#3d535b');
      context.fillStyle='#f4f8f6';context.font='600 11px monospace';context.fillText(item.text,x+8,middle+4);
      if(w>70){context.font='11px sans-serif';context.fillText(shortNames[item.part],x+36,middle+4);}
    });
    this.directionItems.filter(item=>item.displayed).forEach(item=>{
      context.font='bold 11px monospace';
      const x=item.point.x+6,y=item.point.y-14;
      pill(x,y,context.measureText(item.text).width+12,20,4,'#f4f8fa',item.color);
      context.fillStyle='#233d46';context.fillText(item.text,x+6,y+14);
    });
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('无法导出图像');
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='AVIS-Six-'+this.state.mode+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  dispose(){
    this.disposed=true;cancelAnimationFrame(this.frameID);this.resizeObserver.disconnect();this.controls.dispose();this.model.dispose();
    this.studio.dispose();this.grid.geometry.dispose();this.grid.material.dispose();this.aoPass.dispose();this.composer.dispose();this.renderer.dispose();
  }
}
