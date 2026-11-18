import * as THREE from 'three';

function backdrop(){
  const canvas=document.createElement('canvas');
  canvas.width=768;canvas.height=512;
  const ctx=canvas.getContext('2d');
  const light=ctx.createRadialGradient(360,196,18,384,240,510);
  light.addColorStop(0,'#41535c');light.addColorStop(.60,'#2e3c45');light.addColorStop(1,'#202c34');
  ctx.fillStyle=light;ctx.fillRect(0,0,canvas.width,canvas.height);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  return texture;
}

function softboxEnvironment(renderer){
  const studio=new THREE.Scene();studio.background=new THREE.Color(0x687580);
  const plane=new THREE.PlaneGeometry(1,1);
  const cards=[
    {at:[-4,-5,7],size:[6,5],color:0xfff3dd,power:5.0},
    {at:[5,2,5],size:[3,7],color:0xdeedff,power:4.1},
    {at:[-4,5,2],size:[1.6,7],color:0xc6d9e6,power:4.8},
    {at:[2,-4,1],size:[5,1.2],color:0xffffff,power:1.8}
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
  const sky=new THREE.HemisphereLight(0xe7f5ff,0x50606d,.70);
  sky.position.set(0,0,1);scene.add(sky);
  const key=new THREE.DirectionalLight(0xffefd9,2.0);
  key.position.set(-4,-5,10);key.castShadow=true;
  key.shadow.mapSize.set(2048,2048);
  Object.assign(key.shadow.camera,{left:-12,right:12,top:15,bottom:-12});
  key.shadow.normalBias=.012;key.shadow.bias=-.00018;key.shadow.radius=2.7;scene.add(key);
  const rim=new THREE.DirectionalLight(0xc0dcff,1.25);rim.position.set(4,5,6);scene.add(rim);
  const fill=new THREE.DirectionalLight(0xe8f2fb,.62);fill.position.set(5,-4,3);scene.add(fill);
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(200,200),
    new THREE.ShadowMaterial({color:0x08101a,opacity:.24,depthWrite:false}));
  shadow.position.z=-.86;shadow.receiveShadow=true;scene.add(shadow);
  return {shadow,dispose(){
    background.dispose();environment.dispose();shadow.geometry.dispose();shadow.material.dispose();
    key.shadow.dispose();
  }};
}
