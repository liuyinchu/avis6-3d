import * as THREE from 'three';
import {layout,parts,TAU,RADIUS,HEX_ROTATION,REST_Z,BODY_HEIGHT,LEAF_Z} from './config.js';
import {V,createFabricator,hexShape,circleHole,rectangleHole,withinHex,roundedPolygon} from './geometry.js';
import {buildFoundation,buildOuterFace,buildCompartments,buildCovers,buildColumnFoot,buildSensor} from './structure.js';
import {buildCantilever,buildFlexibleRod,updateCantilever} from './flexure.js';
import {pivotHeight,sensorMassHeight} from './mounts.js';
export {REST_Z} from './config.js';

export function buildPlatform(){
  const f=createFabricator();
  const root=new THREE.Group();root.name='AVIS6-Refined';
  const rigid=new THREE.Group();rigid.name='L2-Rigid';rigid.position.z=REST_Z;root.add(rigid);
  const groups={},labels=[],arrows=[],directionLabels=[],directionAssets=new Set(),leaves=[],rods=[],sidePanels=[];
  const group=(part,parent=root)=>{const g=new THREE.Group();g.userData.part=part;parent.add(g);(groups[part]??=[]).push(g);return g;};
  const members=new Map(),actuators=[],motorSections=new Map();
  function member(parent,id){
    const frame=new THREE.Group();
    frame.userData.member=id;
    parent.add(frame);
    if(!members.has(id))members.set(id,{id,part:parent.userData.part,roots:[]});
    members.get(id).roots.push(frame);
    return frame;
  }
  function motorSection(id,parent,view){
    const cover=new THREE.Group();
    parent.add(cover);
    const section={cover,view,surfaces:[]};
    motorSections.set(id,section);
    return section;
  }
  function sectionSurface(section,mesh,cutGeometry){
    section.surfaces.push({mesh,whole:mesh.geometry,cutGeometry});
  }
  function memberOf(object){
    for(let node=object;node;node=node.parent)if(node.userData.member)return node.userData.member;
    return null;
  }
  const tag=(text,parent,p,part,coverAnchor=null)=>labels.push({text,parent,position:V(...p),part,coverAnchor});
  const arrow=(parent,p,dir,color,length,metadata)=>{
    const a=new THREE.Group();a.position.copy(V(...p));
    a.quaternion.setFromUnitVectors(V(0,1,0),V(...dir).normalize());
    const head=.20,shaft=new THREE.CylinderGeometry(.04,.04,length-head,12),cone=new THREE.ConeGeometry(.115,head,18);
    const material=new THREE.MeshBasicMaterial({color,depthTest:false,depthWrite:false,transparent:true,opacity:.96,toneMapped:false});
    const stem=new THREE.Mesh(shaft,material),tip=new THREE.Mesh(cone,material);
    stem.position.y=(length-head)/2;tip.position.y=length-head/2;
    [stem,tip].forEach(m=>{m.renderOrder=500;m.userData.direction=true;a.add(m);});
    [shaft,cone,material].forEach(asset=>directionAssets.add(asset));
    a.visible=false;parent.add(a);arrows.push({object:a,...metadata});
    directionLabels.push({parent:a,position:V(0,length+.10,0),text:metadata.text,part:metadata.part,color:'#'+color.toString(16).padStart(6,'0')});
  };
  const plate=(parent,part,r,z,h,key='aluminum',holes=[],bevel=.012)=>f.extrude(hexShape(r,holes),h,key,parent,part,V(0,0,z),bevel);
  const surfacePattern=(radius,step,exclusions=[])=>{
    const holes=[];for(let x=-radius;x<=radius;x+=step)for(let y=-radius;y<=radius;y+=step){
      if(withinHex(x,y,radius)&&exclusions.every(p=>Math.hypot(x-p[0],y-p[1])>.6))holes.push(circleHole(x,y,.021));
    }return holes;
  };

  const base=group('base');base.name='L1-Fixed';
  buildFoundation(f,base);
  f.nameplate(base,'base','AVIS Six  -  L1',.78,.12,V(.48,-3.902,.07),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI/2,0,0)));
  tag('L1',base,[0,-3.72,.23],'base');

  // L2 shell, bored bottom plate, perimeter skin and perforated internal partition network.
  const floor=group('platform',rigid),frame=group('platform',rigid),panels=group('platform',rigid),lid=group('platform',rigid);
  const inner=group('platform',rigid);
  const clearanceHoles=layout.suspension.map(({root:[x,y]})=>new THREE.Path(circleHole(x,y,.47).getPoints(32)));
  const floorHoles=surfacePattern(3.18,.43,layout.suspension.map(p=>p.root));
  plate(floor,'platform',RADIUS,0,.115,'light',[...clearanceHoles,...floorHoles],.009);
  // Machined rim around each tower clearance is attached only to L2.
  layout.suspension.forEach(({root:[x,y]})=>{
    f.ring(floor,'platform',x,y,.123,.506,.47,.022,'steel');
    for(let i=0;i<4;i++){
      const a=(i+.5)*TAU/4;
      f.bolt(floor,'platform',x+.488*Math.cos(a),y+.488*Math.sin(a),.15,.014);
    }
  });
  for(let i=0;i<6;i++){
    const a=HEX_ROTATION+i*TAU/6,b=a+TAU/6;
    const p=[RADIUS*Math.cos(a),RADIUS*Math.sin(a)],q=[RADIUS*Math.cos(b),RADIUS*Math.sin(b)];
    const heading=Math.atan2(q[1]-p[1],q[0]-p[0]);
    const motorFace=layout.horizontal.find(({angle})=>Math.cos(angle-heading)>.999);
    sidePanels.push(buildOuterFace(f,panels,p,q,motorFace));
    const post=f.box(frame,'platform',(RADIUS-.08)*Math.cos(a),(RADIUS-.08)*Math.sin(a),.94,.11,.11,1.65,'steel',.012);post.rotation.z=a;
    const center=V((p[0]+q[0])/2,(p[1]+q[1])/2,1.75);
    const rail=f.box(frame,'platform',...center.toArray(),RADIUS+.025,.15,.09,'aluminum',.012);
    rail.rotation.z=Math.atan2(q[1]-p[1],q[0]-p[0]);
    for(let j=0;j<11;j++){
      const t=(j+.5)/11;
      f.bolt(frame,'platform',p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,1.806,.024);
    }
  }
  const covers=buildCovers(f,lid);
  covers.showInstalled(false);
  buildCompartments(f,inner);
  tag('L2',floor,[2.1,-1.4,.124],'platform',covers.anchor);

  // Fixed columns, root clamps and flexible blue leaves, matching the actual platform photo.
  const columnFrame=group('suspension'),leafFrame=group('suspension'),rodFrame=group('suspension'),anchorFrame=group('suspension',rigid);
  layout.suspension.forEach(({root:[x,y],tip:[tx,ty],anchorZ},i)=>{
    const id='B'+(i+1);
    const columns=member(columnFrame,id),leafGroup=member(leafFrame,id);
    const rodGroup=member(rodFrame,id),anchors=member(anchorFrame,id);
    const columnYaw=layout.horizontal[i].angle;
    buildColumnFoot(f,columns,x,y,columnYaw);
    const leaf=buildCantilever(f,columns,leafGroup,V(x,y,LEAF_Z),V(tx,ty,LEAF_Z-.085),columnYaw,id);
    const rod=buildFlexibleRod(f,rodGroup,id);
    const anchor=new THREE.Group();anchor.name=id+'-LoadPoint';anchor.position.set(tx,ty,anchorZ);anchors.add(anchor);
    const footZ=.124-anchorZ;
    f.box(anchor,'suspension',0,0,footZ+.022,.31,.26,.044,'steel',.012);
    const saddleBase=footZ+.044,saddleTop=-.045;
    for(const side of [-1,1]){
      f.box(anchor,'suspension',side*.085,0,(saddleBase+saddleTop)/2,.047,.15,saddleTop-saddleBase,'machined',.008);
      f.bolt(anchor,'suspension',side*.12,.088,footZ+.048,.018);
    }
    f.box(anchor,'suspension',0,0,-.06,.25,.20,.052,'steel',.012);
    f.sphere(anchor,'suspension',0,0,0,.052,'silver');
    leaves.push(leaf);
    rods.push({mesh:rod,anchor:anchor.position.clone(),length:leaf.tip.z-REST_Z-anchorZ,index:i});
    tag(id,leaf.tipJoint,[0,0,.045],'suspension');
  });

  // Horizontal motors: in L2, adjacent to the suspension roots. No H stator or
  // support is placed in the L1/L2 gap. The fixed attachment is via the L1 pillar.
  const hFixed=group('horizontal'),hMoving=group('horizontal',rigid);
  const hBodies=[];
  layout.horizontal.forEach(({point:[x,y,localZ],angle},i)=>{
    const id='H'+(i+1);
    const fixed=member(hFixed,id);fixed.position.set(x,y,REST_Z+localZ);fixed.rotation.z=angle;
    const stator=new THREE.Group();stator.name=id+'-Fixed';fixed.add(stator);
    const normal=V(-Math.sin(angle),Math.cos(angle),0);
    const openSide=normal.x*x+normal.y*y>=0?1:-1;
    const view=normal.multiplyScalar(openSide).addScaledVector(V(Math.cos(angle),Math.sin(angle),0),.30);
    view.z=.52;
    const section=motorSection(id,stator,view.normalize());
    f.box(stator,'horizontal',-.36,0,-.18,.75,.30,.085,'steel',.012);
    f.box(stator,'horizontal',-.60,0,-.04,.10,.36,.39,'aluminum',.015);
    f.box(stator,'horizontal',0,0,-.205,.82,.44,.075,'dark',.018);
    for(const side of [-1,1]){
      const cheek=side===openSide?section.cover:stator;
      if(side===openSide){
        const plate=roundedPolygon([[-.38,-.17],[.38,-.17],[.38,.17],[-.38,.17]],.08);
        plate.holes.push(rectangleHole(0,0,.44,.10,.22));
        const cover=f.extrude(plate,.069,'machined',cheek,'horizontal',V(0,side*.152,.005),.008);
        cover.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(-side,0,0),V(0,0,1),V(0,side,0)));
        for(const u of [-.28,.28])for(const z of [-.096,.106])f.bolt(cheek,'horizontal',u,side*.229,z,.021,V(0,side,0));
      }else{
        f.box(cheek,'horizontal',0,side*.175,.005,.76,.10,.34,'aluminum',.018);
      }
      f.box(cheek,'horizontal',0,side*.135,.005,.61,.035,.24,'black',.005);
      for(const u of [-.27,.27])f.bolt(cheek,'horizontal',u,side*.177,.184,.026);
    }
    f.box(section.cover,'horizontal',0,0,.204,.79,.43,.05,'steel',.012);
    f.nameplate(section.cover,'horizontal','H'+(i+1)+'  /  VCM',.53,.15,V(0,0,.232));
    // Two guide bushings leave a visible copper winding and air gap.
    for(const u of [-.30,.30]){
      const bearing=f.ring(stator,'horizontal',u,0,0,.115,.051,.055,'dark');bearing.rotation.y=Math.PI/2;
    }
    const mover=member(hMoving,id);mover.name=id+'-Moving';mover.position.set(x,y,localZ);mover.rotation.z=angle;
    actuators.push({id,part:'horizontal',rest:mover.position.clone(),axis:V(1,0,0).applyQuaternion(fixed.quaternion)});
    const core=f.cylinder(mover,'horizontal',0,0,0,.082,.30,'black',32);core.quaternion.setFromUnitVectors(V(0,1,0),V(1,0,0));
    for(let j=0;j<15;j++){const turn=f.torus(mover,'horizontal',-.13+j*.018,0,0,.091,.006,'copper');turn.rotation.y=Math.PI/2;}
    const shaft=f.cylinder(mover,'horizontal',.30,0,0,.038,.60,'silver',24);shaft.quaternion.setFromUnitVectors(V(0,1,0),V(1,0,0));
    const h=localZ-.16;
    f.box(mover,'horizontal',.60,0,-h/2,.12,.28,h,'aluminum',.018);
    f.box(mover,'horizontal',.60,0,-h,.40,.43,.07,'steel',.015);
    for(const u of [-.11,.11])for(const v of [-.14,.14])f.bolt(mover,'horizontal',.6+u,v,-h+.05,.026);
    f.bolt(mover,'horizontal',.68,0,0,.033,V(1,0,0));
    tag('H'+(i+1),mover,[.46,0,.034],'horizontal');
    arrow(fixed,[0,0,.36],[1,0,0],0x1e66f5,.95,{kind:'force',part:'horizontal',text:'H'+(i+1)+' +'});
    hBodies.push({stator});
  });

  const vFixedFrame=group('vertical'),vMovingFrame=group('vertical',rigid);
  layout.vertical.forEach(([x,y,localZ],i)=>{
    const id='V'+(i+1),fixed=member(vFixedFrame,id),moving=member(vMovingFrame,id);
    const z=REST_Z+localZ,opening=Math.atan2(y,x);
    fixed.position.set(x,y,z);moving.position.set(x,y,localZ);
    fixed.name=id+'-Fixed';moving.name=id+'-Moving';
    // Bedplate stays on L1; the riser terminates at the measured actuator station.
    f.box(fixed,'vertical',0,0,.30-z,.60,.59,.16,'aluminum',.025);
    for(const dx of [-.22,.22])for(const dy of [-.21,.21])f.bolt(fixed,'vertical',dx,dy,.40-z,.029);
    const riserBottom=.38-z,riserTop=-.345;
    const riser=f.box(fixed,'vertical',0,0,(riserBottom+riserTop)/2,.39,.42,riserTop-riserBottom,'machined',.016);
    riser.rotation.z=opening;
    const section=motorSection(id,fixed,V(Math.cos(opening),Math.sin(opening),.12).normalize());
    const bracket=new THREE.Group();bracket.rotation.z=opening;section.cover.add(bracket);
    for(const side of [-1,1])f.box(bracket,'vertical',0,side*.263,-.145,.43,.047,.40,'machined',.008);
    const face=roundedPolygon([[-.282,-.20],[.282,-.20],[.282,.20],[-.282,.20]],.065);
    face.holes.push(rectangleHole(0,0,.31,.18,.16));
    const front=f.extrude(face,.034,'machined',bracket,'vertical',V(.235,0,-.145),.005);
    front.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0,1,0),V(0,0,1),V(1,0,0)));
    for(const u of [-.212,.212])for(const h of [-.286,-.006])f.bolt(bracket,'vertical',.274,u,h,.019,V(1,0,0));
    const body=f.cylinder(fixed,'vertical',0,0,-.153,.23,.338,'dark',48);
    const lower=f.ring(fixed,'vertical',0,0,-.35,.265,.13,.06,'steel');
    const upper=f.ring(fixed,'vertical',0,0,.012,.263,.115,.056,'light');
    sectionSurface(section,body,()=>f.halfSleeve(.23,.115,.338,opening,true));
    sectionSurface(section,lower,()=>f.halfSleeve(.265,.13,.06,opening));
    sectionSurface(section,upper,()=>f.halfSleeve(.263,.115,.056,opening));
    for(let j=0;j<6;j++){
      const a=j*TAU/6,parent=Math.cos(a-opening)>0?section.cover:fixed;
      f.bolt(parent,'vertical',.205*Math.cos(a),.205*Math.sin(a),.071,.022);
    }
    for(let j=0;j<9;j++){
      const turn=f.torus(fixed,'vertical',0,0,-.298+j*.036,.232,.008,'copper');
      sectionSurface(section,turn,()=>f.halfTurn(.232,.008,opening));
    }
    f.cylinder(moving,'vertical',0,0,0,.105,.30,'copper',32).name=id+'-Plunger';
    actuators.push({id,part:'vertical',rest:moving.position.clone(),axis:V(0,0,1)});
    const floorZ=-localZ,shaftBottom=.085,shaftTop=floorZ-.03;
    f.cylinder(moving,'vertical',0,0,(shaftBottom+shaftTop)/2,.043,shaftTop-shaftBottom,'silver',24);
    f.cylinder(moving,'vertical',0,0,floorZ-.08,.063,.095,'steel',6);
    f.box(moving,'vertical',0,0,floorZ-.009,.30,.29,.06,'light',.015);
    for(const dx of [-.10,.10])for(const dy of [-.10,.10])f.bolt(moving,'vertical',dx,dy,floorZ+.025,.022);
    tag(id,fixed,[.20*Math.cos(opening),.20*Math.sin(opening),.071],'vertical');
    arrow(fixed,[.32,0,.08],[0,0,1],0xfe640b,.95,{kind:'force',part:'vertical',text:id+' +'});
  });

  const sensorGroup=group('sensors',rigid);
  layout.sensors.forEach(({point:[x,y,localZ],angle},i)=>{
    const id='S'+(i+1),sensor=member(sensorGroup,id);
    sensor.position.set(x,y,localZ-sensorMassHeight);sensor.rotation.z=angle;
    buildSensor(f,sensor,id,Math.atan2(y,x)+.30);
    const mass=new THREE.Group();mass.name=id+'-Mass';mass.position.z=sensorMassHeight;sensor.add(mass);
    tag(id,sensor,[0,0,.86],'sensors');
    arrow(mass,[0,0,0],[1,0,0],0xd20f39,.72,{kind:'sensor',part:'sensors',text:id+'·X'});
    arrow(mass,[0,0,0],[0,1,0],0x40a02b,.72,{kind:'sensor',part:'sensors',text:id+'·Y'});
    arrow(mass,[0,0,0],[0,0,1],0x1e66f5,.72,{kind:'sensor',part:'sensors',text:id+'·Z'});
  });
  const pivot=V(0,0,pivotHeight),rotatedPivot=V();
  const coordinate=new THREE.Group();coordinate.name='Platform-Datum';coordinate.position.copy(pivot);rigid.add(coordinate);
  arrow(coordinate,[0,0,0],[1,0,0],0xd20f39,1.45,{kind:'global',part:null,text:'X'});
  arrow(coordinate,[0,0,0],[0,1,0],0x40a02b,1.45,{kind:'global',part:null,text:'Y'});
  arrow(coordinate,[0,0,0],[0,0,1],0x1e66f5,1.45,{kind:'global',part:null,text:'Z'});
  f.flushBolts();
  // Check the actual assembled stator meshes, not only their nominal centers.
  // This catches regressions that place H hardware in the L1/L2 gap.
  root.updateMatrixWorld(true);
  const horizontalClearance = hBodies.map(({stator},index)=>{
    const bounds=new THREE.Box3().setFromObject(stator);
    if(bounds.min.z<REST_Z+.115 || bounds.max.z>REST_Z+BODY_HEIGHT) throw new Error('H'+(index+1)+' is outside the L2 installation envelope');
    return {part:'H'+(index+1),minZ:Number(bounds.min.z.toFixed(3)),maxZ:Number(bounds.max.z.toFixed(3))};
  });
  console.info('AVIS-6 assembly envelope verified',JSON.stringify({L2:[REST_Z+.115,REST_Z+BODY_HEIGHT],H:horizontalClearance}));

  let selection=null,selectionMember=null,sectionMember=null,isolation=null,lastPose=null,mode='internal',explode=0,axesEnabled=false,installed=false;
  const visible=Object.fromEntries(Object.keys(parts).map(k=>[k,true]));
  function update(pose,e=0){
    if(e===explode&&lastPose&&Object.keys(lastPose).every(key=>lastPose[key]===pose[key]))return false;
    lastPose={...pose};
    explode=e;
    rigid.rotation.set(pose.rx,pose.ry,pose.rz,'XYZ');
    rotatedPivot.copy(pivot).applyQuaternion(rigid.quaternion);
    rigid.position.set(pose.x,pose.y,REST_Z+pose.z+e*1.6).add(pivot).sub(rotatedPivot);
    columnFrame.position.z=leafFrame.position.z=hFixed.position.z=e*1.6;
    lid.position.z=e*2.4;panels.position.z=e*.4;
    sidePanels.forEach(p=>p.object.position.copy(p.rest).addScaledVector(p.outward,e*1.5));
    rods.forEach(({mesh,anchor,length,index})=>{
      const leaf=leaves[index],lower=rigid.localToWorld(anchor.clone());
      const dx=lower.x-leaf.tip.x,dy=lower.y-leaf.tip.y;
      const drop=Math.sqrt(Math.max(0,length*length-dx*dx-dy*dy));
      const upperLocal=V(leaf.tip.x,leaf.tip.y,lower.z+drop-leafFrame.position.z);
      updateCantilever(leaf,upperLocal);
      const upper=leafFrame.localToWorld(upperLocal.clone()),vector=upper.clone().sub(lower);
      mesh.position.copy(lower.clone().add(upper).multiplyScalar(.5));mesh.quaternion.setFromUnitVectors(V(0,1,0),vector.clone().normalize());mesh.scale.y=vector.length();
    });
    return true;
  }
  function axialDisplacements(){
    const offset=V(lastPose.x,lastPose.y,lastPose.z),delta=V();
    // Measure the assembled mover relative to its zero-pose center along the fixed stator axis.
    // Exploded-view offsets only affect the displayed assembly.
    return actuators.map(({id,rest,axis})=>{
      delta.copy(rest).sub(pivot).applyQuaternion(rigid.quaternion).add(pivot).sub(rest).add(offset);
      return {id,value:delta.dot(axis)};
    });
  }
  function applyVisibility(){
    const shown=part=>isolation?part===isolation.part:visible[part];
    Object.entries(groups).forEach(([part,items])=>items.forEach(g=>g.visible=shown(part)));
    members.forEach(({id,roots})=>roots.forEach(frame=>frame.visible=!isolation?.member||id===isolation.member));
    lid.visible=shown('platform')&&['assembly','exploded'].includes(mode);
    const fullyOpen=mode==='cutaway';
    panels.visible=frame.visible=inner.visible=shown('platform')&&!fullyOpen;
    sidePanels.forEach(panel=>panel.object.visible=true);
    applyDirections();
  }
  function setIsolation(part,member=null){
    isolation=part?{part,member}:null;applyVisibility();
  }
  function setMode(value){
    if(value==='assembly')setSection(null);
    mode=value;applyVisibility();
  }
  function setInstalled(value){installed=Boolean(value);covers.showInstalled(installed);}
  function setVisible(part,value){visible[part]=value;applyVisibility();}
  function applyDirections(){
    arrows.forEach(a=>{
      const relevant=a.kind==='global'?selection!=='sensors':a.kind==='sensor'?selection==='sensors':(!selection||selection===a.part);
      const matchesMember=!selectionMember||a.kind==='global'||memberOf(a.object)===selectionMember;
      a.object.visible=axesEnabled&&relevant&&matchesMember&&!(isolation&&a.kind==='global');
    });
  }
  function setAxes(value){axesEnabled=Boolean(value);applyDirections();}
  function setSection(id){
    if(id===sectionMember)return false;
    if(id!==null&&(!motorSections.has(id)||id!==selectionMember))return false;
    function apply(memberId,open){
      const section=motorSections.get(memberId);
      if(!section)return;
      section.cover.visible=!open;
      for(const {mesh,whole,cutGeometry} of section.surfaces)mesh.geometry=open?cutGeometry():whole;
    }
    apply(sectionMember,false);
    sectionMember=id;
    apply(id,true);
    return true;
  }
  function select(part,id=null){
    selection=part;
    selectionMember=members.get(id)?.part===part?id:null;
    const restored=sectionMember!==null&&sectionMember!==selectionMember&&setSection(null);
    f.highlight(part,members.get(selectionMember)?.roots);
    applyDirections();
    return restored;
  }
  function getFitPoints(part,id=null){
    root.updateMatrixWorld(true);const points=[],seen=new Set();
    const target=members.get(id);
    const roots=target&&target.part===part?target.roots:(part?groups[part]:[root]);
    roots.forEach(group=>group.traverse(object=>{
      if(!object.isMesh||object.userData.direction||seen.has(object))return;
      seen.add(object);
      for(let parent=object;parent;parent=parent.parent)if(!parent.visible)return;
      let bounds;
      if(object.isInstancedMesh){if(!object.boundingBox)object.computeBoundingBox();bounds=object.boundingBox;}
      else{if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();bounds=object.geometry.boundingBox;}
      if(!bounds||bounds.isEmpty())return;
      const hull=object.geometry.userData.fitOutline;
      if(hull&&!object.isInstancedMesh){for(const point of hull)points.push(point.clone().applyMatrix4(object.matrixWorld));return;}
      for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z])points.push(V(x,y,z).applyMatrix4(object.matrixWorld));
    }));
    return points;
  }
  function getBounds(part){return new THREE.Box3().setFromPoints(getFitPoints(part));}
  update({x:0,y:0,z:0,rx:0,ry:0,rz:0});applyVisibility();
  return {root,rigid,groups,labels,members,memberOf,actuators,axialDisplacements,setSection,sectionView:id=>motorSections.get(id)?.view,directionLabels,pickables:f.pickables,update,setMode,setInstalled,setVisible,setIsolation,setAxes,select,getBounds,getFitPoints,
    getState:()=>({mode,explode,installed,isolation,visible:{...visible},selection,selectionMember,sectionMember}),dispose:()=>{f.dispose();directionAssets.forEach(a=>a.dispose());}};
}
