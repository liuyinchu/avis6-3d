import * as THREE from 'three';
import {V,circleHole,roundedPolygon} from './geometry.js';

const stations=24,eyeInset=.115,halfThickness=.018;
const tangent=V(),across=V(),normal=V(),basis=new THREE.Matrix4();

export function buildCantilever(f,columnFrame,leafFrame,root,tip,columnYaw,id){
  const part='suspension',yaw=Math.atan2(tip.y-root.y,tip.x-root.x);
  const tower=new THREE.Group();tower.position.set(root.x,root.y,0);tower.rotation.z=columnYaw;columnFrame.add(tower);
  // The web on the motor side carries the fixed H bracket. The upper pocket opens on the other side.
  const shoulder=1.74,seat=root.z-.12,height=seat-shoulder;
  f.box(tower,part,0,0,(.40+shoulder)/2,.43,.44,shoulder-.40,'dark',.018);
  f.box(tower,part,.16,0,shoulder+height/2,.11,.44,height,'steel',.010);
  for(const sign of [-1,1]){
    f.box(tower,part,-.055,sign*.176,shoulder+height/2,.32,.088,height,'dark',.009);
    for(const z of [1.50,1.96,2.55])f.bolt(tower,part,.125,sign*.222,z,.022,V(0,sign,0));
  }
  const heel=new THREE.Group();heel.name=id+'-Root';heel.position.copy(root);heel.rotation.z=yaw;columnFrame.add(heel);
  f.box(heel,part,-.135,0,-.073,.55,.95,.11,'steel',.012);
  const tongue=roundedPolygon([[-.405,-.435],[0,-.435],[0,.435],[-.405,.435]],.022);
  for(const u of [-.295,-.105])for(const v of [-.32,-.107,.107,.32]){
    tongue.holes.push(circleHole(u,v,.029));
    f.bolt(heel,part,u,v,.019,.030);
  }
  f.extrude(tongue,.030,'spring',heel,part,V(0,0,-.015),.003).name=id+'-RootPlate';

  const geometry=new THREE.BufferGeometry(),positions=new Float32Array((stations+1)*4*3),indices=[];
  for(let i=0;i<stations;i++){
    const a=i*4,b=a+4;
    indices.push(a,a+1,b,a+1,b+1,b,a+2,b+2,a+3,a+3,b+2,b+3,a,b,a+2,a+2,b,b+2,a+1,a+3,b+1,a+3,b+3,b+1);
  }
  const end=stations*4;indices.push(0,2,1,1,2,3,end,end+1,end+2,end+1,end+3,end+2);
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));geometry.setIndex(indices);
  const blade=f.mesh(geometry,'spring',leafFrame,part);blade.name=id+'-Blade';blade.material.side=THREE.DoubleSide;
  const tipJoint=new THREE.Group();tipJoint.name=id+'-Eye';tipJoint.position.copy(tip);leafFrame.add(tipJoint);
  const eye=new THREE.Shape();
  eye.moveTo(-eyeInset,-.054);
  eye.bezierCurveTo(-.062,-.054,-.099,-.166,-.012,-.166);
  eye.bezierCurveTo(.081,-.166,.103,-.105,.103,0);
  eye.bezierCurveTo(.103,.105,.081,.166,-.012,.166);
  eye.bezierCurveTo(-.099,.166,-.062,.054,-eyeInset,.054);eye.closePath();
  eye.holes.push(circleHole(0,0,.047));
  f.extrude(eye,.030,'spring',tipJoint,part,V(0,0,-.015),.003).name=id+'-EyePlate';
  const link=roundedPolygon([[-.085,-.12],[.20,-.14],[.23,-.065],[.045,.14],[-.085,.09]],.15);
  link.holes.push(circleHole(0,0,.047));
  f.extrude(link,.044,'machined',tipJoint,part,V(0,0,-.064),.005);
  f.cylinder(tipJoint,part,0,0,.026,.043,.035,'silver',32);
  f.sphere(tipJoint,part,0,0,-.022,.049,'silver');
  return {root,tip,geometry,tipJoint};
}

export function buildFlexibleRod(f,parent,id){
  const rod=f.cylinder(parent,'suspension',0,0,0,.016,1,'silver',20);rod.name=id+'-FlexibleRod';
  for(const sign of [-1,1]){
    const head=f.cylinder(rod,'suspension',0,sign*.485,0,.043,.030,'steel',28);
    head.rotation.set(0,0,0);
  }
  return rod;
}

// Kinematic interpolation with a fixed root position and tangent.
// Measured compliance and force are not inferred from the illustrated leaf dimensions.
export function updateCantilever(leaf,tip){
  const {root,geometry}=leaf,spanX=leaf.tip.x-root.x,spanY=leaf.tip.y-root.y;
  const shiftX=tip.x-leaf.tip.x,shiftY=tip.y-leaf.tip.y,rise=tip.z-root.z;
  const vertices=geometry.attributes.position;
  for(let i=0;i<=stations;i++){
    const t=i/stations,bend=t*t*(3-t)/2,slope=1.5*t*(2-t);
    tangent.set(spanX+slope*shiftX,spanY+slope*shiftY,slope*rise).normalize();
    across.set(-tangent.y,tangent.x,0).normalize();normal.crossVectors(tangent,across);
    const x=root.x+t*spanX+bend*shiftX-t*eyeInset*tangent.x;
    const y=root.y+t*spanY+bend*shiftY-t*eyeInset*tangent.y;
    const z=root.z+bend*rise-t*eyeInset*tangent.z;
    const taper=THREE.MathUtils.clamp((t-.12)/.85,0,1),halfWidth=.435+(.054-.435)*taper;
    for(let j=0;j<4;j++){
      const w=j%2?-halfWidth:halfWidth,h=j<2?halfThickness:-halfThickness;
      vertices.setXYZ(i*4+j,x+w*across.x+h*normal.x,y+w*across.y+h*normal.y,z+h*normal.z);
    }
  }
  leaf.tipJoint.position.copy(tip);leaf.tipJoint.quaternion.setFromRotationMatrix(basis.makeBasis(tangent,across,normal));
  vertices.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere();geometry.computeBoundingBox();
}
