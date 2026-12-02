import * as THREE from 'three';

function backdrop(){
  const canvas=document.createElement('canvas');
  canvas.width=768;canvas.height=512;
  const ctx=canvas.getContext('2d');
  // Soft Catppuccin Latte studio cyclorama: luminous overhead sweep into Mantle/Crust horizon.
  const sweep=ctx.createLinearGradient(0,0,0,canvas.height);
  sweep.addColorStop(0,'#e3e7f0');
  sweep.addColorStop(.42,'#eff1f5');
  sweep.addColorStop(.78,'#e6e9ef');
  sweep.addColorStop(1,'#d8dde8');
  ctx.fillStyle=sweep;ctx.fillRect(0,0,canvas.width,canvas.height);

  const glow=ctx.createRadialGradient(384,188,24,384,230,490);
  glow.addColorStop(0,'rgba(255,255,255,0.68)');
  glow.addColorStop(.52,'rgba(239,241,245,0.18)');
  glow.addColorStop(1,'rgba(188,192,204,0.28)');
  ctx.fillStyle=glow;ctx.fillRect(0,0,canvas.width,canvas.height);

  const tint=ctx.createRadialGradient(130,80,10,130,80,440);
  tint.addColorStop(0,'rgba(114,135,253,0.06)');
  tint.addColorStop(1,'rgba(114,135,253,0)');
  ctx.fillStyle=tint;ctx.fillRect(0,0,canvas.width,canvas.height);

  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

function softboxEnvironment(renderer){
  const studio=new THREE.Scene();studio.background=new THREE.Color(0x5a6278);
  const plane=new THREE.PlaneGeometry(1,1);
  // Bright studio softboxes paired with dark negative-fill cards give brushed aluminum crisp definition.
  const cards=[
    {at:[-4,-5,7],size:[6,5],color:0xfff6e8,power:4.9},
    {at:[5,2,5],size:[3.2,7],color:0xe0ecff,power:4.3},
    {at:[-4,5,2.4],size:[1.8,7],color:0xd4dcff,power:4.6},
    {at:[2,-4,1.2],size:[5,1.4],color:0xffffff,power:2.1},
    {at:[6,-3,2.5],size:[2.4,5.5],color:0x1b1e2b,power:1.0},
    {at:[-6,1,2.0],size:[2.2,5.0],color:0x232638,power:1.0}
  ];
  for(const {at,size,color,power} of cards){
    const material=new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide});
    material.color.multiplyScalar(power);
    const card=new THREE.Mesh(plane,material);
    card.position.set(...at);card.scale.set(...size,1);card.lookAt(0,0,0);studio.add(card);
  }
  const generator=new THREE.PMREMGenerator(renderer);
  const environment=generator.fromScene(studio,.04,.1,40);
  studio.children.forEach(card=>card.material.dispose());plane.dispose();generator.dispose();
  return environment;
}

export function createStudio(scene,renderer){
  const background=backdrop(),environment=softboxEnvironment(renderer);
  scene.background=background;scene.environment=environment.texture;
  const sky=new THREE.HemisphereLight(0xf3f6ff,0x8b93ab,.78);
  sky.position.set(0,0,1);scene.add(sky);
  const key=new THREE.DirectionalLight(0xfff4e2,2.05);
  key.position.set(-4,-5,10);key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);
  Object.assign(key.shadow.camera,{left:-12,right:12,top:15,bottom:-12});
  key.shadow.normalBias=.012;key.shadow.bias=-.00018;key.shadow.radius=2.8;scene.add(key);
  const rim=new THREE.DirectionalLight(0xc9dcff,1.32);rim.position.set(4,5,6);scene.add(rim);
  const fill=new THREE.DirectionalLight(0xeef2fa,.66);fill.position.set(5,-4,3);scene.add(fill);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(200,200),
    new THREE.ShadowMaterial({color:0x383b54,opacity:.22,depthWrite:false}));
  shadow.position.z=-.86;shadow.receiveShadow=true;scene.add(shadow);
  return {shadow,dispose(){
    background.dispose();environment.dispose();shadow.geometry.dispose();shadow.material.dispose();
    key.shadow.dispose();
  }};
}
