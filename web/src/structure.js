import * as THREE from 'three';
import {TAU,RADIUS,HEX_ROTATION,layout} from './config.js';
import {V,roundedPolygon,hexShape,circleHole} from './geometry.js';

const apothem=RADIUS*Math.cos(Math.PI/6);
const coverSeat=1.82;

// Sample the large bores independently of the much smaller drilled holes.
function bore(x,y,r){
  return new THREE.Path(circleHole(x,y,r).getPoints(36));
}

export function buildFoundation(f,base){
  const hw=4.16,hd=3.90,corner=.68;
  const outline=roundedPolygon([
    [-hw+corner,-hd],[hw-corner,-hd],[hw,-hd+corner],[hw,hd-corner],
    [hw-corner,hd],[-hw+corner,hd],[-hw,hd-corner],[-hw,-hd+corner]
  ],.14);
  for(const sx of [-1,1])for(const sy of [-1,1]){
    outline.holes.push(bore(sx*3.08,sy*2.73,.43));
  }
  for(const sign of [-1,1]){
    for(let i=-5;i<=5;i++)outline.holes.push(circleHole(i*.54,sign*3.56,.027));
    for(let i=-4;i<=4;i++)outline.holes.push(circleHole(sign*3.77,i*.55,.027));
  }
  for(const [x,y] of layout.vertical){
    for(const dx of [-.40,.40])for(const dy of [-.34,0,.34])outline.holes.push(circleHole(x+dx,y+dy,.023));
  }
  const deck=f.extrude(outline,.29,'machined',base,'base',V(0,0,-.08),.014);
  deck.name='L1-Deck';
  f.cylinder(base,'base',0,0,-.34,3.36,.50,'graphite',128);
  for(const z of [-.59,-.095])f.torus(base,'base',0,0,z,3.35,.031,'edgeBand',128);
  for(let i=0;i<4;i++){
    const a=(i+.5)*TAU/4,x=2.98*Math.cos(a),y=2.98*Math.sin(a);
    f.cylinder(base,'base',x,y,-.695,.245,.22,'steel',40);
    f.cylinder(base,'base',x,y,-.822,.268,.058,'rubber',40);
  }
}

export function buildColumnFoot(f,parent,x,y,angle){
  const base=new THREE.Group();
  base.position.set(x,y,.41);base.rotation.z=angle;parent.add(base);
  f.box(base,'suspension',0,0,-.09,1.15,.82,.19,'machined',.025);
  for(const dx of [-.46,.46])for(const dy of [-.32,.32])f.bolt(base,'suspension',dx,dy,.017,.039);
  const shape=roundedPolygon([[-.52,0],[.52,0],[.255,.60],[-.22,.60]],.075);
  for(const u of [-.32,-.11,.11,.32])shape.holes.push(circleHole(u,.13,.045));
  for(const u of [-.17,0,.17])shape.holes.push(circleHole(u,.39,.034));
  for(const side of [-1,1]){
    const web=f.extrude(shape,.066,'machined',base,'suspension',V(0,side*.239+.033,0),.008);
    web.rotation.x=Math.PI/2;
  }
}

export function buildOuterFace(f,parent,p,q,motorFace){
  const av=V(...p,0),bv=V(...q,0),tangent=bv.clone().sub(av).normalize();
  const center=av.clone().lerp(bv,.5),outward=V(tangent.y,-tangent.x,0);
  const face=new THREE.Group();
  parent.add(face);
  const onEdge=s=>[center.x+tangent.x*s,center.y+tangent.y*s];

  // The open windows face H and S. Short removable X panels span the intervening webs.
  let spans=[[-.63,.60],[.64,1.69]];
  if(motorFace){
    const along=([x,y])=>x*tangent.x+y*tangent.y;
    const depth=([x,y])=>x*outward.x+y*outward.y;
    const sensor=layout.sensors.reduce((a,b)=>depth(a.point)>depth(b.point)?a:b);
    // The cross panel occupies the strip between the motor and sensor service windows.
    spans=[[along(motorFace.point)+.68,along(sensor.point)-.52]];
  }
  for(const [start,end] of spans){
    f.platePanel(face,'platform',onEdge(start),onEdge(end),1.56,'machined',.14,.072,'cross');
  }
  const yaw=Math.atan2(tangent.y,tangent.x);
  for(const z of [.17,1.685]){
    const sill=f.box(face,'platform',center.x,center.y,z,RADIUS-.04,.12,.085,'machined',.009);
    sill.rotation.z=yaw;
  }
  for(const s of [-1.69,1.69]){
    const [x,y]=onEdge(s);
    const jamb=f.box(face,'platform',x,y,.92,.105,.12,1.47,'machined',.009);
    jamb.rotation.z=yaw;
  }
  return {object:face,rest:face.position.clone(),outward};
}

export function buildCompartments(f,inner){
  const panel=(start,end,height,open)=>f.platePanel(inner,'platform',start,end,height,'aluminum',.14,.046,open);
  const triangle=layout.suspension.map(({tip})=>tip.map(v=>v*.78));
  const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  const hub=triangle.flatMap((p,i)=>[mix(p,triangle[(i+2)%3],.16),mix(p,triangle[(i+1)%3],.16)]);
  for(let i=0;i<hub.length;i++)panel(hub[i],hub[(i+1)%hub.length],.75,false);
  function atHub(p){
    for(let i=0;i<hub.length;i++){
      const a=hub[i],b=hub[(i+1)%hub.length],dx=b[0]-a[0],dy=b[1]-a[1];
      const det=p[0]*dy-p[1]*dx;
      if(Math.abs(det)<1e-8)continue;
      const t=(a[0]*dy-a[1]*dx)/det,u=(a[0]*p[1]-a[1]*p[0])/det;
      if(t>=0&&u>=0&&u<=1)return [t*p[0],t*p[1]];
    }
    throw new Error('L2 partition does not meet the central cell');
  }
  for(const {angle,point} of layout.horizontal){
    const face=angle-Math.PI/2,edge=apothem-.09;
    const along=(a,r)=>[r*Math.cos(a),r*Math.sin(a)];
    // Spokes pass between the registered stations; the short cross web closes the back of the H bay.
    const adjacent=face-Math.PI/3;
    for(const a of [face,adjacent]){
      const ray=along(a,1);
      panel(atHub(ray),along(a,edge),1.15,true);
    }
    const rearRadius=Math.hypot(point[0],point[1])*.70;
    panel(along(face,rearRadius),along(adjacent,rearRadius),.54,true);
  }
}

function radialSlot(angle){
  const c=Math.cos(angle),s=Math.sin(angle);
  const points=[[-.27,-.105],[-.27,.105],[.27,.105],[.27,-.105]];
  return roundedPolygon(points.map(([u,v])=>[(1.37+u)*c-v*s,(1.37+u)*s+v*c]),.20,true);
}

export function buildCovers(f,lid){
  const drawing=new THREE.Group(),installed=new THREE.Group(),anchor=new THREE.Object3D();
  drawing.name='L2-DesignCover';installed.name='L2-AdapterPlate';
  lid.add(drawing,installed,anchor);
  const holes=[bore(0,0,.58)];
  for(let i=0;i<6;i++){
    const a=HEX_ROTATION+i*TAU/6,b=a+TAU/6,r=RADIUS-.12;
    for(let j=0;j<15;j++){
      const u=(j+.5)/15;
      holes.push(circleHole(r*((1-u)*Math.cos(a)+u*Math.cos(b)),r*((1-u)*Math.sin(a)+u*Math.sin(b)),.025));
    }
  }
  for(let i=0;i<3;i++){
    const a=Math.PI/2+i*TAU/3,c=Math.cos(a),s=Math.sin(a);
    holes.push(radialSlot(a));
    for(const side of [-1,1])for(let j=0;j<5;j++){
      const r=.96+j*.195,offset=side*.215;
      holes.push(circleHole(r*c-offset*s,r*s+offset*c,.021));
    }
  }
  f.extrude(hexShape(RADIUS,holes),.105,'machined',drawing,'platform',V(0,0,coverSeat),.008);
  // Both alternatives sit on the same upper frame. Their dimensions are relative.
  f.extrude(hexShape(RADIUS+.09),.11,'machined',installed,'platform',V(0,0,coverSeat),.012);
  f.extrude(hexShape(RADIUS+.22),.22,'light',installed,'platform',V(0,0,coverSeat+.112),.012);
  return {
    anchor,
    showInstalled(value){
      drawing.visible=!value;installed.visible=value;
      if(value)anchor.position.set(1.32,-2.74,coverSeat+.337);
      else anchor.position.set(.76,-1.05,coverSeat+.115);
    }
  };
}

export function buildSensor(f,sensor,id,outwardAngle){
  const part='sensors';
  for(let j=0;j<3;j++){
    const a=j*TAU/3,x=.30*Math.cos(a),y=.30*Math.sin(a);
    f.cylinder(sensor,part,x,y,.024,.074,.044,'steel',28);
    f.cylinder(sensor,part,x,y,.087,.042,.11,'silver',24);
    f.cylinder(sensor,part,x,y,.12,.063,.034,'steel',6);
  }
  const turned=(profile,key)=>{
    const points=profile.map(([r,z])=>new THREE.Vector2(r,z));
    const mesh=f.mesh(new THREE.LatheGeometry(points,64),key,sensor,part);
    mesh.rotation.x=Math.PI/2;
    return mesh;
  };
  turned([[0,.13],[.26,.13],[.34,.166],[.407,.232],[.425,.252],[.425,.333],[.414,.350],[0,.35]],'machined');
  f.torus(sensor,part,0,0,.346,.421,.009,'dark');
  const dome=[[.417,.35],[.423,.375],[.423,.49]];
  for(let step=1;step<=16;step++){
    const a=step*Math.PI/32;
    dome.push([.423*Math.cos(a),.49+.37*Math.sin(a)]);
  }
  turned(dome,'green');
  for(let j=0;j<9;j++){
    const a=(j+.5)*TAU/9,normal=V(Math.cos(a),Math.sin(a),0);
    f.bolt(sensor,part,normal.x*.421,normal.y*.421,.285,.018,normal);
  }
  // Panel connector, locknut and contact face attach to the cast lower housing.
  const fittings=new THREE.Group();
  fittings.rotation.z=outwardAngle-sensor.rotation.z; sensor.add(fittings);
  const connector=(x,r,len,key,n)=>{
    const m=f.cylinder(fittings,part,x,0,.266,r,len,key,n);
    m.rotation.set(0,0,-Math.PI/2);
  };
  connector(.425,.080,.066,'steel',6);
  connector(.472,.063,.060,'silver',32);
  connector(.507,.050,.014,'black',32);
  for(let j=0;j<4;j++){
    const a=j*TAU/4;
    f.sphere(fittings,part,.513,.022*Math.cos(a),.266+.022*Math.sin(a),.008,'copper');
  }
  const badge=new THREE.Group();badge.rotation.z=-.65;fittings.add(badge);
  f.nameplate(badge,part,id+' / 3-AXIS',.185,.054,V(.426,0,.299),
    new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0,1,0),V(0,0,1),V(1,0,0))));
}
