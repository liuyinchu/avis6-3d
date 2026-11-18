// Table 2-6 in the reference frame M (metres). The viewer keeps its established
// numbering, Z-up orientation and external shell. One rigid registration fits all stations.
const source={
  K1:[-.058,.282,-.008], K2:[-.216,-.191,-.008], K3:[.273,-.092,-.008],
  A1:[-.672,.311,-.014], A2:[.067,.737,-.014], A3:[.605,.426,-.014],
  A4:[-.627,-.328,-.260], A5:[.597,-.379,-.260], A6:[.030,.707,-.260],
  S1:[-.636,-.320,-.060], S2:[.595,-.391,-.060], S3:[.041,.711,-.060]
};
export const frameYaw=Math.PI/3;
const scale=3.36,cos=Math.cos(frameYaw),sin=Math.sin(frameYaw);
export const sensorMassHeight=.27;
export const pivotHeight=.123+sensorMassHeight-scale*source.S1[2];

function inPlatform(id){
  const [x,tableY,z]=source[id];
  // A2: retain both table magnitudes; take its sector from the installation
  // drawing. A1 and A3 rotated +/-120 degrees independently predict Y = -0.737 m.
  const y=id==='A2'?-Math.abs(tableY):tableY;
  return [scale*(cos*x-sin*y),scale*(sin*x+cos*y),pivotHeight+scale*z];
}

export function buildLayout(hexRotation){
  // The sensor stations fix the registration. The reference's K3/A3, K2/A2
  // and K1/A1 then occupy the viewer's B/H stations 1, 2 and 3 respectively.
  const horizontal=['A3','A2','A1'].map(id=>{
    const point=inPlatform(id),edgeNormal=hexRotation+Math.PI/6;
    const sector=Math.round((Math.atan2(point[1],point[0])-edgeNormal)/(Math.PI/3));
    return {point,angle:edgeNormal+sector*Math.PI/3+Math.PI/2};
  });
  const suspension=['K3','K2','K1'].map((id,i)=>{
    const anchor=inPlatform(id),{point,angle}=horizontal[i];
    return {root:[point[0]-.55*Math.cos(angle),point[1]-.55*Math.sin(angle)],
      tip:anchor.slice(0,2),anchorZ:anchor[2]};
  });
  const sensors=['S1','S2','S3'].map((id,i)=>({point:inPlatform(id),angle:Math.PI/6+i*2*Math.PI/3}));
  return {horizontal,suspension,sensors,vertical:['A4','A5','A6'].map(inPlatform)};
}

// Reference cadence for the existing prescribed single-axis demonstrations.
// Each of the three spring stations has its own horizontal/vertical stiffness and damping.
const suspendedMass=1400,principalInertia=[610,610,660];
const kh=27510,kv=90528,ch=150,cv=150;
const springPoints=[source.K1,source.K2,source.K3];
const rate=(k,c,m)=>Math.sqrt(k/m-(c/(2*m))**2);

function angularRate(axis){
  const [ux,uy,uz]=axis;
  const inertia=principalInertia.reduce((sum,j,i)=>sum+j*axis[i]**2,0);
  let k=0,c=0;
  for(const [x,y,z] of springPoints){
    const dx=uy*z-uz*y,dy=uz*x-ux*z,dz=ux*y-uy*x;
    k+=kh*(dx*dx+dy*dy)+kv*dz*dz;
    c+=ch*(dx*dx+dy*dy)+cv*dz*dz;
  }
  return rate(k,c,inertia);
}
export const motionRates={
  x:rate(3*kh,3*ch,suspendedMass),y:rate(3*kh,3*ch,suspendedMass),z:rate(3*kv,3*cv,suspendedMass),
  rx:angularRate([cos,-sin,0]),ry:angularRate([sin,cos,0]),rz:angularRate([0,0,1])
};
// Display excursion, not a hardware travel rating.
export const motionLimits={translation:.12,rotation:2.5*Math.PI/180};
