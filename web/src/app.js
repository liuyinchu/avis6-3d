import {PlatformViewer} from './viewer.js';
import {parts,dofs} from './config.js';

const $=selector=>document.querySelector(selector);
const all=selector=>[...document.querySelectorAll(selector)];
let viewer,selected=null,selectedMember=null,toastTimer;
const channelButtons=new Map();

function paintRange(input){
  const portion=(Number(input.value)-Number(input.min))/(Number(input.max)-Number(input.min));
  input.style.setProperty('--fill',100*portion+'%');
}
all('input[type=range]').forEach(input=>{paintRange(input);input.addEventListener('input',()=>paintRange(input));});

function syncSegmented(container,animate=true){
  if(!container)return;
  const thumb=container.querySelector('.seg-thumb');
  const active=container.querySelector('button[aria-selected="true"],button[aria-pressed="true"],button.active');
  if(!thumb||!active||!active.offsetWidth)return;
  if(!animate)container.dataset.animated='false';
  thumb.style.setProperty('--thumb-x',active.offsetLeft+'px');
  thumb.style.setProperty('--thumb-w',active.offsetWidth+'px');
  container.dataset.ready='true';
  if(!animate){
    requestAnimationFrame(()=>{container.dataset.animated='true';});
  }else{
    container.dataset.animated='true';
  }
}
function syncAllSegmented(animate=false){
  all('.segmented').forEach(seg=>syncSegmented(seg,animate));
}
window.addEventListener('resize',()=>syncAllSegmented(false));

let returnPreset=null;
const visibility=Object.fromEntries(Object.keys(parts).map(key=>[key,true]));
function toast(text){
  $('#toast').textContent=text;$('#toast').classList.add('visible');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),2600);
}
const compactRail=window.matchMedia('(max-width:860px)');
let drawerTrigger=null;
function setRailTab(name){
  all('[data-rail-tab]').forEach(tab=>{
    const active=tab.dataset.railTab===name;
    tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden=!active;
  });
  syncSegmented($('.rail-tabs'),true);
}
function openDrawer(name){
  if(name)setRailTab(name);
  const open=Boolean(name)&&compactRail.matches,rail=$('#control-rail');
  const wasOpen=document.body.classList.contains('show-rail');
  if(open&&!wasOpen)drawerTrigger=document.activeElement;
  document.body.classList.toggle('show-rail',open);$('#panel-backdrop').hidden=!open;
  $('#parts-button').setAttribute('aria-expanded',String(open));
  $('.viewer-column').inert=open;$('.app-header').inert=open;
  if(open){
    rail.setAttribute('role','dialog');rail.setAttribute('aria-modal','true');
    requestAnimationFrame(()=>syncAllSegmented(false));
    $('#tab-'+name).focus({preventScroll:true});
  }else{
    rail.removeAttribute('role');rail.removeAttribute('aria-modal');
    if(wasOpen&&compactRail.matches)(drawerTrigger?.isConnected&&drawerTrigger!==document.body?drawerTrigger:$('#parts-button')).focus({preventScroll:true});
    drawerTrigger=null;
  }
}
all('[data-rail-tab]').forEach(tab=>{
  tab.addEventListener('click',()=>setRailTab(tab.dataset.railTab));
  tab.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();
    const next=event.key==='Home'?'parts':event.key==='End'?'settings':tab.dataset.railTab==='parts'?'settings':'parts';
    setRailTab(next);$('#tab-'+next).focus();
  });
});
$('#parts-button').addEventListener('click',()=>openDrawer($('[data-rail-tab][aria-selected=true]').dataset.railTab));
$('#panel-backdrop').addEventListener('click',()=>openDrawer(null));
$('[data-close-drawer]').addEventListener('click',()=>openDrawer(null));
compactRail.addEventListener('change',()=>{openDrawer(null);requestAnimationFrame(()=>syncAllSegmented(false));});
$('#control-rail').addEventListener('keydown',event=>{
  if(event.key!=='Tab'||!document.body.classList.contains('show-rail'))return;
  const items=all('#control-rail button,#control-rail input').filter(el=>el.tabIndex>=0&&el.offsetWidth&&!el.disabled);
  const first=items[0],last=items[items.length-1];
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
  if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
});
function setFocusView(value){
  openDrawer(null);
  document.body.classList.toggle('focus-view-open',value);
  const button=$('#focus-view'),text=value?'退出专注':'专注视图';
  button.setAttribute('aria-pressed',String(value));button.setAttribute('aria-label',text);
  button.title=text+' (F)';button.querySelector('span').textContent=text;
  requestAnimationFrame(()=>syncAllSegmented(false));
}
function syncContext(){
  const chosen=Boolean(selected),isolated=Boolean(viewer?.returnView);
  $('#gesture-hint').hidden=chosen;
  for(const id of ['selection-name','context-locate','isolate-button','context-details'])$('#'+id).hidden=!chosen;
  const selectionEl=$('#selection-name');
  selectionEl.textContent=chosen?(selectedMember?selectedMember+' · ':'')+parts[selected].name:'';
  if(chosen)selectionEl.style.setProperty('--selection-color',parts[selected].color);
  $('#isolate-button').textContent=isolated?'返回总装':'单独查看';
  $('#isolate-button').setAttribute('aria-pressed',String(isolated));
  document.body.classList.toggle('has-selection',chosen);
}
function restoreIsolation(){
  if(!viewer?.returnView)return;
  viewer.restoreIsolation();
  all('[data-view]').forEach(button=>{
    const active=button.dataset.view===returnPreset;
    button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));
  });
  returnPreset=null;syncSectionButton();syncContext();updateRotationButton();
}
function toggleIsolation(){
  if(!selected)return;
  if(viewer.returnView)restoreIsolation();
  else{
    returnPreset=$('[data-view].active')?.dataset.view;
    viewer.isolate(selected,selectedMember);viewer.onOrbit();syncContext();
  }
  openDrawer(null);
}
$('#focus-view').addEventListener('click',()=>setFocusView(!document.body.classList.contains('focus-view-open')));
$('#isolate-button').addEventListener('click',toggleIsolation);
$('#context-locate').addEventListener('click',()=>{if(selected)locate(selected,selectedMember);});
$('#context-details').addEventListener('click',()=>{
  setFocusView(false);openDrawer('parts');$('#inspector').scrollIntoView({block:'nearest',behavior:'smooth'});
});

function locate(part,member=null){
  if(!visibility[part]&&!viewer.returnView)setVisibility(part,true);
  if(!viewer.returnView&&['horizontal','sensors','suspension'].includes(part)&&['internal','assembly'].includes(viewer.state.mode))mode('cutaway');
  if(selected!==part||selectedMember!==member)showInspector(part,member,false);
  viewer.focus(part,member);
  viewer.onOrbit();
  openDrawer(null);
}
function bindInspectorActions(part,member){
  $('#focus-part')?.addEventListener('click',()=>locate(part,member));
  syncSectionButton();
  $('#section-part')?.addEventListener('click',()=>{
    const open=viewer.model.getState().sectionMember!==member;
    viewer.setSection(open?member:null);
    syncSectionButton();
    if(open){
      if(!viewer.returnView&&viewer.state.mode==='assembly')mode('cutaway');
      locate(part,member);
    }
  });
}
function showInspector(part,member=null,openPanel=true){
  const samePart=Boolean(part)&&selected===part;
  const retarget=viewer?.returnView&&(selected!==part||selectedMember!==member);
  if(!part)restoreIsolation();
  selected=part;selectedMember=member;
  viewer?.select(part,member);
  if(part&&retarget)viewer.isolate(part,member);
  syncContext();
  const inspector=$('#inspector');
  inspector.classList.toggle('empty',!part);
  if(part){
    const info=parts[part];
    const motor=member&&['horizontal','vertical'].includes(part);
    const sectionButton=motor?'<button class="focus-part" id="section-part" aria-pressed="false">查看动子</button>':'';
    const badge=member?'<span class="inspector-id">'+member+'</span>':'';
    const actionsHtml='<button class="focus-part" id="focus-part"><svg><use href="#i-focus"/></svg>定位'+(member?' '+member:'这个部件')+'</button>'+sectionButton;
    inspector.style.setProperty('--component-color',info.color);
    if(samePart&&inspector.querySelector('.member-choices')){
      inspector.querySelector('h3').innerHTML=badge+info.name;
      inspector.querySelectorAll('[data-member]').forEach(btn=>{
        btn.setAttribute('aria-pressed',String((btn.dataset.member||null)===member));
      });
      inspector.querySelector('.part-actions').innerHTML=actionsHtml;
      bindInspectorActions(part,member);
      syncSegmented(inspector.querySelector('.member-choices'),true);
    }else{
      const ids=[...viewer.model.members.values()].filter(item=>item.part===part).map(item=>item.id);
      const choices=ids.length?'<div class="member-choices segmented" role="group" aria-label="部件编号"><span class="seg-thumb" aria-hidden="true"></span>'+
        [null,...ids].map(id=>'<button type="button" data-member="'+(id??'')+'" aria-pressed="'+(id===member)+'">'+(id??'整组')+'</button>').join('')+'</div>':'';
      inspector.innerHTML='<h3>'+badge+info.name+'</h3>'+choices+'<p>'+info.description+'</p><dl class="inspector-facts">'+
        info.facts.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+
        '</dl><div class="part-actions">'+actionsHtml+'</div>';
      bindInspectorActions(part,member);
      requestAnimationFrame(()=>{
        syncSegmented(inspector.querySelector('.member-choices'),false);
        inspector.scrollIntoView({block:'nearest',behavior:'smooth'});
      });
    }
  }else{
    inspector.replaceChildren();
  }
  all('.part-row').forEach(row=>row.classList.toggle('selected',row.dataset.part===part));
  all('.part-select').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.part===part)));
  channelButtons.forEach((button,id)=>button.setAttribute('aria-pressed',String(id===member)));
  if(openPanel&&part)setRailTab('parts');
}
$('#inspector').addEventListener('click',event=>{
  const choice=event.target.closest('[data-member]');
  if(!choice)return;
  const id=choice.dataset.member;
  showInspector(selected,id||null,false);
  $('#inspector [data-member="'+id+'"]').focus({preventScroll:true});
});
function syncSectionButton(){
  const button=$('#section-part');
  if(!button)return;
  const open=viewer.model.getState().sectionMember===selectedMember;
  button.setAttribute('aria-pressed',String(open));
  button.textContent=open?'还原定子':'查看动子';
}
function setChannelsOpen(open){
  $('#channel-panel').hidden=!open;
  $('#channels-toggle').setAttribute('aria-expanded',String(open));
  if(open)syncChannels();
}
function syncChannels(){
  if($('#channel-panel').hidden)return;
  const limit=.50;
  viewer.model.axialDisplacements().forEach(({id,value})=>{
    const button=channelButtons.get(id);
    const rounded=Math.abs(value)<.0005?0:value;
    const text=(rounded>0?'+':rounded<0?'−':'')+Math.abs(rounded).toFixed(3);
    const number=button.querySelector('.channel-value');
    if(number.textContent===text)return;
    number.textContent=text;
    button.classList.toggle('negative',rounded<0);
    button.style.setProperty('--extent',(50*Math.min(1,Math.abs(rounded)/limit)).toFixed(2)+'%');
  });
}
function initChannels(){
  const container=$('#channel-readings');
  container.innerHTML=viewer.model.actuators.map(({id,part})=>
    '<button type="button" class="channel-reading" data-channel="'+id+'" title="定位 '+id+'" aria-pressed="false" style="--channel-color:'+parts[part].color+'">'+
    '<span class="channel-id">'+id+'</span><span class="channel-bar" aria-hidden="true"><i></i></span><span class="channel-value">0.000</span></button>').join('');
  all('[data-channel]').forEach(button=>{
    const id=button.dataset.channel;
    const part=viewer.model.members.get(id).part;
    channelButtons.set(id,button);
    button.addEventListener('click',()=>locate(part,id));
    button.addEventListener('pointerenter',()=>viewer?.setHover(part,id));
    button.addEventListener('pointerleave',()=>viewer?.setHover(null));
  });
  $('#channels-toggle').addEventListener('click',()=>setChannelsOpen($('#channel-panel').hidden));
}
function searchParts(){
  const query=$('#part-query').value.trim().replace(/\s+/g,'').toUpperCase(),results=$('#search-results');
  $('#parts-tree').hidden=Boolean(query);results.hidden=!query;results.replaceChildren();
  if(!query||!viewer)return;
  for(const [part,info] of Object.entries(parts)){
    const groupMatch=(info.symbol+info.name).toUpperCase().includes(query);
    const ids=[...viewer.model.members.values()].filter(m=>m.part===part).map(m=>m.id);
    const matches=ids.filter(id=>(id+info.name).toUpperCase().includes(query));
    for(const id of [...(groupMatch?[null]:[]),...matches]){
      const button=document.createElement('button');
      button.type='button';button.dataset.part=part;button.dataset.member=id??'';
      const code=document.createElement('b');code.textContent=id??info.symbol;
      const label=document.createElement('span');label.textContent=info.name.replace(info.symbol+' ','');
      button.append(code,label);results.append(button);
    }
  }
  if(!results.childElementCount){
    const empty=document.createElement('p');empty.textContent='未找到匹配部件';empty.setAttribute('role','status');results.append(empty);
  }
}
function clearSearch(){$('#part-query').value='';searchParts();}
$('#part-query').addEventListener('input',searchParts);
$('#part-query').addEventListener('keydown',event=>{
  if(event.isComposing)return;
  const first=$('#search-results button');
  if(event.key==='Enter'&&first){event.preventDefault();first.click();}
  if(event.key==='ArrowDown'&&first){event.preventDefault();first.focus();}
  if(event.key==='Escape'&&event.currentTarget.value){event.preventDefault();event.stopPropagation();clearSearch();}
});
$('#search-results').addEventListener('keydown',event=>{
  const buttons=all('#search-results button');
  const idx=buttons.indexOf(document.activeElement);
  if(idx<0)return;
  if(event.key==='ArrowDown'){event.preventDefault();buttons[(idx+1)%buttons.length].focus();}
  if(event.key==='ArrowUp'){event.preventDefault();idx===0?$('#part-query').focus():buttons[idx-1].focus();}
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();clearSearch();$('#part-query').focus();}
});
$('#search-results').addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button)return;
  const {part,member}=button.dataset;
  clearSearch();locate(part,member||null);$('#scene').focus({preventScroll:true});
});
function setVisibility(part,value){
  restoreIsolation();
  visibility[part]=value;viewer.setVisible(part,value);
  const button=$('.visibility-button[data-part="'+part+'"]');
  button.setAttribute('aria-pressed',String(value));
  button.setAttribute('aria-label',(value?'隐藏':'显示')+parts[part].name);
  $('.part-row[data-part="'+part+'"]')?.classList.toggle('is-hidden',!value);
  if(!value&&selected===part)showInspector(null);
}
function updateRotationButton(){$('#rotate-button').setAttribute('aria-pressed',String(viewer.controls.autoRotate));}
function view(name){
  viewer.setView(name);
  const preset=name==='plan'?'top':name;
  all('[data-view]').forEach(button=>{button.classList.toggle('active',button.dataset.view===preset);button.setAttribute('aria-pressed',String(button.dataset.view===preset));});
  updateRotationButton();openDrawer(null);
}
function setCover(installed,frame=true){
  viewer.setInstalled(installed);
  all('[data-cover]').forEach(button=>button.setAttribute('aria-pressed',String((button.dataset.cover==='installed')===installed)));
  syncSegmented($('#cover-options'),true);
  if(!frame)return;
  if(viewer.state.mode==='assembly')view(installed?'photo':'iso');
  else{viewer.fit();updateRotationButton();}
}
function referenceView(){
  if(!['#as-built','#plan'].includes(location.hash))return;
  showInspector(null);
  if(!visibility.platform)setVisibility('platform',true);
  if(location.hash==='#plan'){mode('internal');view('plan');}
  else{mode('assembly');setCover(true);}
}
function mode(name,amount){
  restoreIsolation();
  const previous=viewer.state.mode,oldSpacing=viewer.state.explode;
  viewer.setMode(name);
  syncSectionButton();
  const value=amount??(name==='exploded'?1:0);
  viewer.setExplode(value);
  const showCovers=['assembly','exploded'].includes(name);
  $('#cover-options').hidden=!showCovers;
  if(showCovers)requestAnimationFrame(()=>syncSegmented($('#cover-options'),false));
  if(name!==previous&&oldSpacing===value)viewer.fit();
  $('#explode').value=String(Math.round(value*100));paintRange($('#explode'));
  $('#explode-value').textContent=Math.round(value*100)+'%';
  all('[data-mode]').forEach(button=>{button.classList.toggle('active',button.dataset.mode===name);button.setAttribute('aria-pressed',String(button.dataset.mode===name));});
  syncSegmented($('.mode-switch'),true);
}
function syncMotion(){
  if(!viewer)return;
  const {playing,dof,phase,amplitude}=viewer.state;
  $('#play-button').setAttribute('aria-pressed',String(playing));
  $('#play-button').setAttribute('aria-label',playing?'暂停运动演示':'播放运动演示');
  $('#play-button use').setAttribute('href',playing?'#i-pause':'#i-play');
  $('#play-label').textContent=playing?'暂停':'播放';
  const normalized=Math.sin(phase)*amplitude;
  const rawValue=dof.startsWith('r')?viewer.pose[dof]*180/Math.PI:normalized*100;
  const value=Math.abs(rawValue)<.00005?0:rawValue;
  $('#motion-readout').textContent=dof.toUpperCase()+'  '+(value>0?'+':'')+value.toFixed(dof.startsWith('r')?1:0)+(dof.startsWith('r')?'°':'%');
  const degrees=playing?((phase*180/Math.PI)%360+360)%360:Math.max(0,Math.min(360,phase*180/Math.PI));
  $('#phase').value=String(degrees);paintRange($('#phase'));
  $('#phase-value').textContent=Math.round(degrees)+'°';
  const position=degrees/360;
  const cx=String(2+position*120),cy=String(16-12*Math.sin(phase));
  $('#wave-dot').setAttribute('cx',cx);
  $('#wave-dot').setAttribute('cy',cy);
  const halo=$('#wave-halo');
  if(halo){halo.setAttribute('cx',cx);halo.setAttribute('cy',cy);}
  $('.motion-panel').classList.toggle('playing',playing);
}
function setDOF(dof){
  viewer.setDof(dof);$('#motion-caption').textContent=dofs[dof];
  all('[data-dof]').forEach(button=>{button.classList.toggle('active',button.dataset.dof===dof);button.setAttribute('aria-pressed',String(button.dataset.dof===dof));});
  syncMotion();
}
function reset(){
  restoreIsolation();setFocusView(false);setRailTab('parts');clearSearch();
  viewer.resetMotion();setDOF('z');viewer.setAmplitude(.5);viewer.setSpeed(1);
  $('#amplitude').value='50';paintRange($('#amplitude'));$('#amplitude-value').textContent='50%';
  all('[data-speed]').forEach(b=>{b.classList.toggle('active',b.dataset.speed==='1');b.setAttribute('aria-pressed',String(b.dataset.speed==='1'));});
  syncSegmented($('.speed-options'),true);
  Object.keys(parts).forEach(part=>setVisibility(part,true));
  setCover(false,false);mode('internal');viewer.setLabels(true);viewer.setAxes(false);viewer.setGrid(false);
  $('#labels-toggle').checked=true;$('#axes-toggle').checked=false;$('#grid-toggle').checked=false;$('#axes-key').hidden=true;
  setChannelsOpen(false);showInspector(null);view('iso');syncMotion();toast('场景已复位');
}

const codes={base:'固定结构',platform:'运动结构',suspension:'B1 · B2 · B3',horizontal:'H1 · H2 · H3',vertical:'V1 · V2 · V3',sensors:'S1 · S2 · S3'};
$('#parts-tree').innerHTML=Object.entries(parts).map(([id,part])=>
  '<div class="part-row" data-part="'+id+'" style="--row-color:'+part.color+'">'+
    '<button class="part-select" data-part="'+id+'" aria-pressed="false" aria-label="选择'+part.name+'">'+
      '<span class="part-symbol" style="--part-color:'+part.color+'">'+part.symbol+'</span>'+
      '<span class="part-copy">'+part.name.replace(part.symbol+' ','')+'<small>'+codes[id]+'</small></span>'+
    '</button>'+
    '<button class="visibility-button" data-part="'+id+'" aria-label="隐藏'+part.name+'" aria-pressed="true"><svg><use href="#i-eye"/></svg></button>'+
  '</div>').join('');
showInspector(null);

const wavePoints=Array.from({length:65},(_,i)=>[2+i*120/64,16-12*Math.sin(i*Math.PI*2/64)]);
const waveLine=wavePoints.map(([x,y],i)=>(i?'L':'M')+x.toFixed(2)+','+y.toFixed(2)).join(' ');
$('.motion-wave .wave-line').setAttribute('d',waveLine);
$('.motion-wave .wave-area').setAttribute('d',waveLine+' L122,16 L2,16 Z');

try{
  viewer=new PlatformViewer($('#scene'),$('#scene-labels'),(part,member)=>showInspector(part,member),()=>{
    all('[data-view]').forEach(b=>{b.classList.remove('active');b.setAttribute('aria-pressed','false');});
    updateRotationButton();
  });
  viewer.onLocate=locate;
  viewer.onMotion=()=>{syncMotion();syncChannels();};
  initChannels();
  all('.part-row').forEach(row=>{
    row.addEventListener('pointerenter',()=>viewer.setHover(row.dataset.part));
    row.addEventListener('pointerleave',()=>viewer.setHover(null));
  });
  all('.part-select').forEach(button=>button.addEventListener('click',()=>showInspector(selected===button.dataset.part&&!selectedMember?null:button.dataset.part)));
  all('.visibility-button').forEach(button=>button.addEventListener('click',()=>setVisibility(button.dataset.part,!visibility[button.dataset.part])));
  all('[data-view]').forEach(button=>button.addEventListener('click',()=>view(button.dataset.view)));
  all('[data-mode]').forEach(button=>button.addEventListener('click',()=>{mode(button.dataset.mode);updateRotationButton();}));
  all('[data-cover]').forEach(button=>button.addEventListener('click',()=>setCover(button.dataset.cover==='installed')));
  all('[data-dof]').forEach(button=>button.addEventListener('click',()=>setDOF(button.dataset.dof)));
  all('[data-speed]').forEach(button=>button.addEventListener('click',()=>{
    viewer.setSpeed(Number(button.dataset.speed));
    all('[data-speed]').forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-pressed',String(b===button));});
    syncSegmented($('.speed-options'),true);
  }));
  all('[data-explode-preset]').forEach(button=>button.addEventListener('click',()=>{
    const pct=Number(button.dataset.explodePreset);
    mode(pct?'exploded':'internal',pct/100);
  }));
  $('#labels-toggle').addEventListener('change',e=>viewer.setLabels(e.target.checked));
  $('#axes-toggle').addEventListener('change',e=>{viewer.setAxes(e.target.checked);$('#axes-key').hidden=!e.target.checked;});
  $('#grid-toggle').addEventListener('change',e=>viewer.setGrid(e.target.checked));
  $('#explode').addEventListener('input',e=>{const amount=Number(e.target.value)/100;mode(amount?'exploded':'internal',amount);});
  $('#amplitude').addEventListener('input',e=>{viewer.setAmplitude(Number(e.target.value)/100);$('#amplitude-value').textContent=e.target.value+'%';syncMotion();});
  $('#phase').addEventListener('input',e=>{viewer.setPhase(Number(e.target.value)*Math.PI/180);syncMotion();});
  $('#play-button').addEventListener('click',()=>{viewer.play(!viewer.state.playing);syncMotion();});
  $('#motion-reset').addEventListener('click',()=>{viewer.resetMotion();syncMotion();});
  $('#rotate-button').addEventListener('click',()=>{viewer.setAutoRotate(!viewer.controls.autoRotate);updateRotationButton();});
  $('#fit-button').addEventListener('click',()=>{viewer.fit();updateRotationButton();});
  $('#zoom-in').addEventListener('click',()=>viewer.zoom(.82));
  $('#zoom-out').addEventListener('click',()=>viewer.zoom(1.22));
  $('#reset-button').addEventListener('click',reset);
  $('#export-button').addEventListener('click',async()=>{
    try{await viewer.exportPNG();toast('当前视图已导出');}catch(error){toast('导出失败，请重试');console.error(error);}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden){viewer.play(false);viewer.setAutoRotate(false);syncMotion();updateRotationButton();}});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      if(document.body.classList.contains('show-rail'))openDrawer(null);
      else if(document.body.classList.contains('focus-view-open')){setFocusView(false);$('#focus-view').focus();}
      else if(viewer.returnView)restoreIsolation();
      else showInspector(null);
      return;
    }
    if(event.metaKey||event.ctrlKey||event.altKey||event.repeat||document.body.classList.contains('show-rail'))return;
    if(['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName)||document.activeElement?.isContentEditable)return;
    if(event.key==='/'){
      event.preventDefault();setFocusView(false);openDrawer('parts');
      requestAnimationFrame(()=>{$('#part-query').focus();$('#part-query').select();});
      return;
    }
    if(event.code==='KeyF'){event.preventDefault();setFocusView(!document.body.classList.contains('focus-view-open'));return;}
    if(event.code==='KeyI'&&selected){event.preventDefault();toggleIsolation();return;}
    if(['BUTTON','A'].includes(document.activeElement?.tagName))return;
    if(event.code==='Space'){event.preventDefault();viewer.play(!viewer.state.playing);syncMotion();}
    if(event.key==='+'||event.key==='='){event.preventDefault();viewer.zoom(.82);}
    if(event.key==='-'){event.preventDefault();viewer.zoom(1.22);}
  });
  syncMotion();
  window.addEventListener('hashchange',referenceView);referenceView();
  requestAnimationFrame(()=>{
    syncAllSegmented(false);
    $('#loading').classList.add('hidden');
    $('#render-status').textContent='三维模型已就绪';
  });
}catch(error){
  console.error(error);$('#loading').classList.add('error');
  $('#loading strong').textContent='三维场景暂时无法启动';
  $('#loading span').textContent='请刷新页面，或使用支持 WebGL 2 并启用图形加速的浏览器。';
  $('#render-status').textContent='WebGL 不可用';
  all('button').forEach(button=>button.disabled=true);
}
