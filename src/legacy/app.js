/* AUTO-EXTRACTED from C3/index.html by scripts/extract-legacy.mjs — do not edit by hand. */
/* app code (was a module script): wrapped so its top-level names stay private and strict, like a module */
export function startLegacyApp(){"use strict";
const THREE=window.THREE3,{OrbitControls}=THREE;
const $=s=>document.querySelector(s),Core=window.Chem3DCore,root=document.documentElement;
const MODS={atom:['Quantum Atom','--atom','☁️','Electron probability clouds from real wavefunctions','orb'],orbital:['Orbital Shapes','--orb','🔮','s, p, d, f orbital lobes with phase colours','orb'],
 vsepr:['VSEPR Geometry','--vsepr','🧬','Live 3D structure from any SMILES','mol'],hyb:['Hybridization','--hyb','⚡','Hybridization & geometry for every atom','mol'],
 ox:['Oxidation States','--ox','⚖️','Oxidation numbers for any compound','mol'],mb:['Molecule Builder','--mb','🏗️','Build any molecule, ion or acid in 3D','mol'],organic:['Organic Structures','--organic','🔗','Chains, rings and aromatics','mol']};
const PRE={
 vsepr:[['H₂O','H2O'],['NH₃','NH3'],['CH₄','CH4'],['CO₂','CO2'],['SO₂','SO2'],['SF₄','SF4'],['ClF₃','ClF3'],['XeF₄','XeF4'],['SF₆','SF6'],['I₃⁻','I3-'],['NH₄⁺','NH4+'],['H₃O⁺','H3O+']],
 hyb:[['Ethyne','C2H2'],['Ethene','C2H4'],['Ethane','C2H6'],['Benzene','C6H6'],['CO₂','CO2'],['HCN','HCN'],['BF₃','BF3'],['PCl₅','PCl5']],
 ox:[['H₂SO₄','H2SO4'],['HNO₃','HNO3'],['KMnO₄','KMnO4'],['K₂Cr₂O₇','K2Cr2O7'],['H₂O₂','H2O2'],['NaH','NaH'],['Fe₂O₃','Fe2O3'],['NH₄NO₃','NH4NO3'],['CH₃COOH','CH3COOH'],['C₂H₅OH','C2H5OH'],['MnO₄⁻','MnO4-'],['CaCO₃','CaCO3']],
 mb:[['Water','water'],['Sulfuric acid','sulphuric acid'],['Glycine','NH2CH2COOH'],['Urea','NH2CONH2'],['Acetic acid','CH3COOH'],['Phenol','C6H5OH'],['Sulfuric acid','H2SO4'],['Ammonium nitrate','NH4NO3']],
 organic:[['2-Methylbutane','2-methylbutane'],['Propan-2-ol','propan-2-ol'],['Butanoic acid','butanoic acid'],['Ethyl ethanoate','ethyl ethanoate'],['Cyclohexanol','cyclohexanol'],['Isobutane','isobutane'],['Neopentane','neopentane'],['Butane','C4H10'],['Isobutane','CH3CH(CH3)CH3'],['Propene','CH3CH=CH2'],['Ethanol','C2H5OH'],['Acetone','CH3COCH3'],['Acetic acid','CH3COOH'],['Ethyl acetate','CH3COOC2H5'],['Benzene','C6H6'],['Toluene','C6H5CH3'],['Naphthalene','C10H8'],['Glycine','NH2CH2COOH']]};
/* ── renderer (on-demand, no idle loop) ── */
const cv=$('#cv'),ren=new THREE.WebGLRenderer({canvas:cv,antialias:true});
ren.setPixelRatio(Math.min(devicePixelRatio,2));ren.toneMapping=THREE.ACESFilmicToneMapping;ren.toneMappingExposure=1.1;
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(45,1,.1,300);
scene.add(new THREE.HemisphereLight(0xffffff,0x556677,1.15));const dl=new THREE.DirectionalLight(0xffffff,1.7);dl.position.set(3,5,4);scene.add(dl);
const ctl=new OrbitControls(cam,cv);ctl.enablePan=false;ctl.minDistance=2;
let raf=0,LB=[];const req=()=>{raf||(raf=requestAnimationFrame(()=>{raf=0;ren.render(scene,cam);lbPos()}))};ctl.addEventListener('change',req);
const v3=new THREE.Vector3(),HOME=new THREE.Vector3(0,2,10);
function lbPos(){const W=innerWidth,H=innerHeight;LB.forEach(([el,p])=>{v3.copy(p).project(cam);el.style.display=v3.z>1?'none':'block';el.style.left=(v3.x*.5+.5)*W+'px';el.style.top=(-v3.y*.5+.5)*H+'px'})}
function theme(t){root.dataset.theme=t;(window.PTD=window.PTD||{value:0}).value=t==='dark'?1:0;try{if(mode==='atom')QN.on?qnBuild():AT.pools&&atomBuild()}catch(e){}ren.setClearColor(getComputedStyle(root).getPropertyValue('--bg2').trim());document.querySelectorAll('#th1,#th2').forEach(b=>b.textContent=t==='dark'?'☀️':'🌙');req()}
$('#th1').onclick=$('#th2').onclick=()=>theme(root.dataset.theme==='dark'?'light':'dark');theme('light');
/* ── bottom sheet: transform only, canvas never resizes ── */
const sh=$('#sheet'),snaps=[.22,.5,.88];let frac=.5;
function view(){const W=innerWidth,H=innerHeight;ren.setSize(W,H,false);cam.aspect=W/H;cam.setViewOffset(W,H,0,frac*H/2,W,H);cam.updateProjectionMatrix();req()}
function snap(i){frac=snaps[i];const hid=.9-frac;sh.style.transform=`translateY(${hid*100}dvh)`;$('#body').style.setProperty('--pb',`calc(${hid*100}dvh + 24px)`);view()}
let dy=null,base=0;const gp=$('#grip');
gp.onpointerdown=e=>{dy=e.clientY;base=(.9-frac)*innerHeight;sh.style.transition='none';gp.setPointerCapture(e.pointerId)};
gp.onpointermove=e=>{if(dy!==null)sh.style.transform=`translateY(${Math.max(0,Math.min((.9-snaps[0])*innerHeight,base+e.clientY-dy))}px)`};
gp.onpointerup=e=>{if(dy===null)return;const vis=(innerHeight*.9-(base+e.clientY-dy))/innerHeight;sh.style.transition='';dy=null;snap(snaps.reduce((b,s,i)=>Math.abs(s-vis)<Math.abs(snaps[b]-vis)?i:b,0))};
addEventListener('resize',view);
/* ── navigation ── */
let mode=null,grp=null,eT=null,lens='el';
Object.entries(MODS).forEach(([k,m],n)=>{const b=document.createElement('div');b.className='mc'+(n>3?' fw':'');b.style.setProperty('--c',`var(${m[1]})`);b.innerHTML=`<div><div class=ci>${m[2]}</div><div><div class=ct>${m[0]}</div><div class=cd>${m[3]}</div></div></div><span class=ca>→</span>`;b.onclick=()=>open(k);$('#grid').appendChild(b)});
const clear=()=>{clearInterval(eT);if(grp){scene.remove(grp);grp.traverse(o=>{o.geometry?.dispose();o.material?.dispose?.()});grp=null}LB=[];$('#lbl').innerHTML='';atomMesh=null;sel=-1};
function open(k){clear();mode=k;const M=MODS[k];root.style.setProperty('--acc',`var(${M[1]})`);$('#ttl').textContent=M[0];$('#fm').textContent='';
 $('#land').classList.remove('on');$('#cvload').style.display='flex';setTimeout(()=>$('#cvload').style.display='none',550);$('#mod').classList.add('on');cv.style.display='block';sh.style.display='flex';
 const isMol=M[4]==='mol';$('#lb').style.display=$('#an').style.display=isMol?'grid':'none';
 lens={vsepr:'vsepr',hyb:'hyb',ox:'ox'}[k]||'el';showLP=k==='vsepr';hybView=k==='hyb';
 isMol?molUI(k):orbUI(k);window.C3Bridge&&window.C3Bridge.onOpen&&window.C3Bridge.onOpen(k);snap(1);}
$('#back').onclick=()=>{clear();mode=null;$('#mod').classList.remove('on');$('#land').classList.add('on');cv.style.display='none';sh.style.display='none'};
const err=m=>{$('#em').textContent=m;$('#eo').classList.add('on')};$('#ok').onclick=()=>$('#eo').classList.remove('on');
const st=t=>$('#st').textContent=t,Yv=new THREE.Vector3(0,1,0),D=new THREE.Object3D();
function seg(el,labs,cur,cb){el.innerHTML='';labs.forEach((l,i)=>{const b=document.createElement('button');b.className='chip'+(i===cur?' on':'');b.textContent=l;b.onclick=()=>{[...el.children].forEach((c,j)=>c.classList.toggle('on',j===i));cb(i)};el.appendChild(b)})}
/* ═══ MOLECULE ENGINE (VSEPR · Hybridization · Oxidation · Builder · Organic) ═══ */
const COL={1:0xffffff,5:0xffb5b5,6:0x909090,7:0x3050f8,8:0xff0d0d,9:0x90e050,15:0xff8000,16:0xffd02f,17:0x1ff01f,35:0xa62929,53:0x940094,54:0x429eb0};
const HC={'sp':0x4DB89E,'sp²':0xE07B5A,'sp³':0x5B9BD5,'sp³d':0x9B7FD4,'sp³d²':0xE07BB5};
const rad=z=>z===1?.3:z<=10?.5:z<=18?.62:.75;
let atoms,info,BG,PW,atomMesh,baseCol=[],sel=-1,style=0,showLP=false,labOn=false,angOn=false;
function colFor(i){const r=info[i];
 if(lens==='ox'){const c=new THREE.Color(0x9a9a9a);return r.os?c.lerp(new THREE.Color(r.os>0?0x2f6fed:0xe5484d),Math.max(.3,Math.min(Math.abs(r.os)/5,1))):c}
 if(lens==='hyb'&&HC[r.hyb])return new THREE.Color(HC[r.hyb]);return new THREE.Color(COL[atoms[i].z]||0xff69b4)}
function angText(i){const nb=BG.filter(b=>b[0]===i||b[1]===i).map(b=>b[0]===i?b[1]:b[0]),s=new Set();
 for(let a=0;a<nb.length;a++)for(let b=a+1;b<nb.length;b++)s.add((PW[nb[a]].clone().sub(PW[i]).angleTo(PW[nb[b]].clone().sub(PW[i]))*180/Math.PI).toFixed(1));return[...s].slice(0,3).join(' / ')+(s.size?'°':'')}
function labels(){LB=[];const L=$('#lbl');L.innerHTML='';if(mode==='hyb'&&hybView&&atoms){if(labOn)hybLabels.forEach(([t,p])=>{const el=document.createElement('div');el.textContent=t;L.appendChild(el);LB.push([el,p])});req();return}if(!atoms)return;const heavy=atoms.some(a=>a.z>1);
 atoms.forEach((a,i)=>{const r=info[i];if(heavy&&a.z===1&&!labOn)return;let t='';
  if(labOn&&(a.z>1||!heavy)){t=lens==='ox'?Core.fmtOS(r.os):lens==='hyb'&&r.hyb!=='—'?r.hyb:lens==='vsepr'&&r.n>1&&r.shape!=='—'?r.shape:r.sym}
  if(angOn&&r.n>1&&a.z>1)t=(t+' '+angText(i)).trim();
  if(!t)return;const el=document.createElement('div');el.textContent=t;L.appendChild(el);LB.push([el,PW[i]])});req()}
function show(A,B,refit){if(mode==='hyb'&&hybView)return showHyb(A,B,refit);
 if(grp){scene.remove(grp);grp.traverse(o=>{o.geometry?.dispose();o.material?.dispose?.()})}
 grp=new THREE.Group();BG=B;
 const P=A.map(a=>new THREE.Vector3(a.x,a.y,a.z3)),c=new THREE.Vector3();P.forEach(p=>c.add(p));c.divideScalar(P.length||1);P.forEach(p=>p.sub(c));
 let L=0;B.forEach(([a,b])=>L+=P[a].distanceTo(P[b]));L=B.length&&L?L/B.length:1;P.forEach(p=>p.multiplyScalar(1.5/L));PW=P;
 const SC=[.55,1.9,.16][style],BR=[.06,0,.11][style],mat=()=>new THREE.MeshStandardMaterial({roughness:.3,metalness:.04});
 atomMesh=new THREE.InstancedMesh(new THREE.SphereGeometry(1,32,24),mat(),A.length);baseCol=[];let R=0;
 A.forEach((a,i)=>{D.position.copy(P[i]);D.quaternion.identity();D.scale.setScalar(rad(a.z)*SC);D.updateMatrix();atomMesh.setMatrixAt(i,D.matrix);
  const col=colFor(i);baseCol.push(col);atomMesh.setColorAt(i,col);R=Math.max(R,P[i].length()+rad(a.z)*SC+.3)});
 grp.add(atomMesh);
 if(BR){const k0=BR/.06,offs=o=>(o===2?[-.12,.12]:o>=3?[-.19,0,.19]:[0]).map(f=>f*Math.max(1,k0)),n=B.reduce((s,b)=>s+offs(b[2]).length*2,0);
  const bm=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,16),mat(),n);let k=0;const X=new THREE.Vector3(1,0,0);
  B.forEach(([a,b,o])=>{const d=new THREE.Vector3().subVectors(P[b],P[a]),len=d.length();d.normalize();
   const pp=new THREE.Vector3().crossVectors(d,Math.abs(d.y)>.9?X:Yv).normalize(),mid=new THREE.Vector3().addVectors(P[a],P[b]).multiplyScalar(.5);
   offs(o).forEach(f=>[0,1].forEach(h=>{const s=h?mid:P[a],e=h?P[b]:mid;D.position.addVectors(s,e).multiplyScalar(.5).addScaledVector(pp,f);
    D.quaternion.setFromUnitVectors(Yv,d);const t=(o>1?.75:1)*BR;D.scale.set(t,len/2,t);D.updateMatrix();bm.setMatrixAt(k,D.matrix);bm.setColorAt(k++,baseCol[h?b:a])}))});
  grp.add(bm)}
 if(showLP&&style!==1){const Ls=[];A.forEach((a,i)=>{if(a.z>1)(a.lps||[]).forEach(d=>Ls.push([i,d]))});
  if(Ls.length){const lm=new THREE.InstancedMesh(new THREE.SphereGeometry(1,20,14),new THREE.MeshStandardMaterial({color:0xffd34d,transparent:true,opacity:.4,roughness:.5,depthWrite:false}),Ls.length);
   Ls.forEach(([i,d],k)=>{const dv=new THREE.Vector3(...d);D.position.copy(P[i]).addScaledVector(dv,rad(A[i].z)*SC+.38);D.quaternion.setFromUnitVectors(Yv,dv);D.scale.set(.26,.5,.26);D.updateMatrix();lm.setMatrixAt(k,D.matrix)});grp.add(lm)}}
 scene.add(grp);labels();
 if(refit){const dist=R*2.7+2;cam.position.set(0,dist*.25,dist);HOME.copy(cam.position);ctl.maxDistance=dist*4;ctl.target.set(0,0,0);ctl.update()}req()}
let hybView=false,hybLabels=[];
function osWhy(i){const q=atoms[i].q,parts=BG.filter(b=>b[0]===i||b[1]===i).map(b=>{const j=b[0]===i?b[1]:b[0],d=(Core.EN[atoms[j].z]||2)-(Core.EN[atoms[i].z]||2),v=d>.001?b[2]:d<-.001?-b[2]:0;
 return v?`${v>0?'+':'−'}${Math.abs(v)} (${info[j].sym}${b[2]>1?(b[2]===2?'=':'≡'):'–'})`:null}).filter(Boolean);
 const t=[q?'charge '+Core.fmtOS(q):'',...parts].filter(Boolean).join(' ');return t?'= '+t:''}
function showHyb(A,B,refit){
 if(grp){scene.remove(grp);grp.traverse(o=>{o.geometry?.dispose();o.material?.dispose?.()})}
 grp=new THREE.Group();BG=B;hybLabels=[];
 const P=A.map(a=>new THREE.Vector3(a.x,a.y,a.z3)),c0=new THREE.Vector3();P.forEach(p=>c0.add(p));c0.divideScalar(P.length||1);P.forEach(p=>p.sub(c0));
 let L=0;B.forEach(([a,b])=>L+=P[a].distanceTo(P[b]));L=B.length&&L?L/B.length:1;P.forEach(p=>p.multiplyScalar(1.5/L));PW=P;
 const Lb=1.5,geo=new THREE.SphereGeometry(1,24,16),Xv=new THREE.Vector3(1,0,0);
 const mat=(c,o)=>new THREE.MeshStandardMaterial({color:c,transparent:true,opacity:o,roughness:.35,depthWrite:false});
 const lobe=(pos,dir,len,wid,m)=>{const e=new THREE.Mesh(geo,m);e.position.copy(pos);e.quaternion.setFromUnitVectors(Yv,dir);e.scale.set(wid,len,wid);grp.add(e)};
 const nb=A.map(()=>[]);B.forEach(([a,b,o])=>{nb[a].push([b,o]);nb[b].push([a,o])});
 const dirTo=(i,j)=>P[j].clone().sub(P[i]).normalize();
 const perp=ax=>{const ref=Math.abs(ax.y)<.9?Yv:Xv,u=ref.clone().sub(ax.clone().multiplyScalar(ref.dot(ax))).normalize();return[u,new THREE.Vector3().crossVectors(ax,u).normalize()]};
 const npi=i=>nb[i].reduce((s,[,o])=>s+o-1,0),pd=A.map(()=>[]),taken=A.map(()=>0);
 A.forEach((a,i)=>{if(a.z<2||!npi(i)||nb[i].length<2)return;const u=dirTo(i,nb[i][0][0]),v=dirTo(i,nb[i][1][0]),nrm=new THREE.Vector3().crossVectors(u,v);
  pd[i]=npi(i)===1&&nrm.length()>.2?[nrm.normalize()]:perp(u).slice(0,npi(i))});
 A.forEach((a,i)=>{if(a.z<2||!npi(i)||nb[i].length!==1)return;const j=nb[i][0][0],base=pd[j].length?pd[j]:perp(dirTo(i,j)),s=taken[j];
  const got=base.slice(s,s+npi(i));taken[j]+=npi(i);pd[i]=(got.length?got:base.slice(0,npi(i))).map(v=>v.clone())});
 const HCs={'sp':0x4DB89E,'sp²':0xE07B5A,'sp³':0x5B9BD5,'sp³d':0x9B7FD4,'sp³d²':0xE07BB5},hm={};
 const hmat=h=>hm[h]||(hm[h]=mat(HCs[h]||0x9B7FD4,.55)),lpm=mat(0xffd34d,.5),bkm=mat(0x9db8ff,.4),h1=mat(0xbfc5d2,.38),pm=mat(0xB07BFF,.5);
 A.forEach((a,i)=>{const r=info[i];
  if(a.z===1){const s=new THREE.Mesh(geo,h1);s.position.copy(P[i]);s.scale.setScalar(.36*Lb);grp.add(s);hybLabels.push(['1s',P[i].clone().add(new THREE.Vector3(0,-.5*Lb,0))]);return}
  if(!r.sn||!HCs[r.hyb])return;
  const dirs=nb[i].map(([j])=>dirTo(i,j)).concat((a.lps||[]).slice(0,r.lp).map(d=>new THREE.Vector3(d[0],d[1],d[2])));
  dirs.forEach((d,k)=>{const isLP=k>=nb[i].length;lobe(P[i].clone().addScaledVector(d,.36*Lb),d,.30*Lb,(isLP?.21:.17)*Lb,isLP?lpm:hmat(r.hyb));lobe(P[i].clone().addScaledVector(d,-.07*Lb),d,.09*Lb,.06*Lb,bkm)});
  hybLabels.push([r.hyb,P[i].clone().addScaledVector(dirs[0]||Yv,.85*Lb)]);
  pd[i].forEach(d=>{[1,-1].forEach(sg=>lobe(P[i].clone().addScaledVector(d,sg*.34*Lb),d,.30*Lb,.16*Lb,pm));hybLabels.push(['2p',P[i].clone().addScaledVector(d,.75*Lb)])})});
 const cyl=new THREE.CylinderGeometry(1,1,1,8),cm=new THREE.MeshStandardMaterial({color:0x777777});
 B.forEach(([a,b,o])=>{const mid=P[a].clone().add(P[b]).multiplyScalar(.5),d=P[b].clone().sub(P[a]),len=d.length();d.normalize();
  const ax=new THREE.Mesh(cyl,cm);ax.position.copy(mid);ax.quaternion.setFromUnitVectors(Yv,d);ax.scale.set(.02,len,.02);grp.add(ax);
  hybLabels.push(['σ',mid.clone().add(new THREE.Vector3(0,.28*Lb,0))]);
  if(o>1&&pd[a].length&&pd[b].length)pd[b].slice(0,o-1).forEach(q=>{let best=pd[a][0],bd=-1;pd[a].forEach(p=>{const dd=Math.abs(p.dot(q));if(dd>bd){bd=dd;best=p}});
   const s=Math.sign(best.dot(q))||1;
   [1,-1].forEach(sg=>{const ln=new THREE.Line(new THREE.BufferGeometry().setFromPoints([P[a].clone().addScaledVector(best,sg*.62*Lb),P[b].clone().addScaledVector(q,sg*s*.62*Lb)]),new THREE.LineDashedMaterial({color:0x666666,dashSize:.08,gapSize:.06}));ln.computeLineDistances();grp.add(ln)});
   hybLabels.push(['π',mid.clone().addScaledVector(best,.78*Lb)])})});
 atomMesh=new THREE.InstancedMesh(new THREE.SphereGeometry(1,16,12),new THREE.MeshStandardMaterial({roughness:.4}),A.length);baseCol=[];let R=0;
 A.forEach((a,i)=>{D.position.copy(P[i]);D.quaternion.identity();D.scale.setScalar(a.z===1?.1:.16);D.updateMatrix();atomMesh.setMatrixAt(i,D.matrix);
  const col=new THREE.Color(a.z===1?0x888888:(COL[a.z]||0xff69b4));baseCol.push(col);atomMesh.setColorAt(i,col);R=Math.max(R,P[i].length()+Lb*.9)});
 grp.add(atomMesh);scene.add(grp);labels();
 if(refit){const dist=R*2.6+2;cam.position.set(0,dist*.2,dist);HOME.copy(cam.position);ctl.maxDistance=dist*4;ctl.target.set(0,0,0);ctl.update()}req()}
function select(i){
 if(sel>=0&&baseCol[sel])atomMesh.setColorAt(sel,baseCol[sel]);sel=i;const r=info[i];atomMesh.setColorAt(i,new THREE.Color(0xffd34d));atomMesh.instanceColor.needsUpdate=true;
 const c=$('#card');c.hidden=false;
 c.innerHTML=`<b style="font-size:18px">${r.sym}</b> <span class=m>atom ${i+1}</span><br>Oxidation state <b>${Core.fmtOS(r.os)}</b> <span class=m>${osWhy(i)}</span><br>`+(r.sn?`Steric number <b>${r.sn}</b> (${r.n} bond partner${r.n===1?'':'s'} + ${r.lp} lone pair${r.lp===1?'':'s'})<br>Hybridization <b>${r.hyb}</b> · Shape <b>${r.shape}</b>`+(r.n>1?`<br>Measured angles <b>${angText(i)}</b>`:''):'d-block: no VSEPR shape (oxidation state only)');
 document.querySelectorAll('#rows tr').forEach(t=>t.classList.toggle('sel',+t.dataset.i===i));req()}
let down=null;const ray=new THREE.Raycaster();
cv.addEventListener('pointerdown',e=>down=[e.clientX,e.clientY]);
cv.addEventListener('pointerup',e=>{if(!down||!atomMesh||MODS[mode]?.[4]!=='mol')return;
 if(Math.hypot(e.clientX-down[0],e.clientY-down[1])<6){ray.setFromCamera(new THREE.Vector2(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1),cam);const h=ray.intersectObject(atomMesh)[0];if(h)select(h.instanceId)}down=null});
function report(){$('#fm').textContent=Core.formula(atoms);const hv=info.filter(r=>r.z>1),L=hv.length?hv:info;
 $('#rows').innerHTML=L.map(r=>`<tr data-i="${r.i}"><td><b>${r.sym}</b><span class=m> ${r.i+1}</span></td><td class="ox ${lens==='ox'?'hl ':''}${r.os>0?'p':r.os<0?'n':''}">${Core.fmtOS(r.os)}</td><td class="${lens==='hyb'?'hl':''}">${r.hyb}</td><td class="${lens==='vsepr'?'hl':''}">${r.shape}</td></tr>`).join('');
 document.querySelectorAll('#rows tr').forEach(t=>t.onclick=()=>select(+t.dataset.i));$('#card').hidden=true;sel=-1}
let isoOn=false;
function smart(t){t=(t||'').trim();if(window.C3Runtime){const R=window.C3Runtime.resolveForViewer(t);if(R)return R}
 const viaName=r=>{if(r.err)return{err:r.err};const G=Core.resolve(r.src);if(G.atoms)G.note=r.note;return G};
 if(!/^smiles:/i.test(t)&&/[a-z]{4,}/.test(t)){const r=viaName(Core.fromName(t));if(r.atoms)return r;const G=Core.resolve(t);return G.atoms?G:r}
 const G=Core.resolve(t);if(G.atoms)return G;const r=viaName(Core.fromName(t));return r.atoms?r:G}
function isoPanel(){const box=$('#iso');if(!atoms||!box)return;box.innerHTML='<p class="note">Counting isomers…</p>';
 setTimeout(()=>{const r=Core.isomers(atoms,BG);if(r.err){box.innerHTML=`<p class="note">${r.err}</p>`;return}
  box.innerHTML=`<h4>Isomers of ${Core.formula(atoms)}</h4><div class="stats"><div><small>Structural isomers</small><b>${r.total}${r.capped?'+':''}</b></div><div><small>With stereoisomers${r.chiral>1?' (max)':''}</small><b>${r.stereo}</b></div><div><small>Chiral isomers</small><b>${r.chiral}</b></div><div><small>cis / trans (E/Z)</small><b>${r.geom}</b></div></div>
  <h4>Relative to your molecule</h4><table><tbody><tr><td>Chain isomers</td><td>${r.rel.chain}</td></tr><tr><td>Position isomers</td><td>${r.rel.position}</td></tr><tr><td>Functional-group isomers</td><td>${r.rel.functional}</td></tr><tr><td>Ring–chain isomers</td><td>${r.rel.ring}</td></tr></tbody></table>
  <h4>By class</h4><table><tbody>${r.classes.map(([k,v])=>`<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</tbody></table>
  <p class="note">Constitutional isomers with at most one ring; peroxides, enols and allenes are excluded. Stereo counts are an upper bound when a molecule has several stereocentres (meso forms are not merged). ${r.capped?'Search stopped early — more may exist.':''}</p>`},40)}
function build(smi){smi=(smi||'').trim();if(!smi)return;st('Building…');
 try{const G=smart(smi);if(!G.atoms)throw new Error(G.err);const note=G.note||'';
  const inf=Core.analyze(G.atoms,G.bonds);
  G.atoms.forEach((a,i)=>{const mx={5:3,6:4,7:3,8:2,9:1}[a.z];if(mx!==undefined&&inf[i].sum>mx+Math.abs(a.q))throw new Error(`${inf[i].sym} cannot form ${inf[i].sum} bonds here (period-2 octet limit).`)});
  Core.embed3D(G.atoms,G.bonds,inf);if(G.atoms.length>1&&!Core.valid3D(G.atoms))throw new Error('Could not build a stable 3D geometry.');
  atoms=G.atoms;info=inf;show(atoms,G.bonds,true);report();window.C3Bridge&&window.C3Bridge.onBuild&&window.C3Bridge.onBuild({atoms:G.atoms,bonds:G.bonds,input:smi,mode});if(isoOn)isoPanel();st(`${note?note+' · ':''}${atoms.length} atoms (${atoms.filter(a=>a.z===1).length} H) · tap an atom to inspect`)}
 catch(e){st('⚠ '+e.message);err(e.message)}}
function molUI(k){isoOn=false;
 $('#body').innerHTML=`<div class="row"><input type="text" id="in" autocapitalize="off" spellcheck="false" aria-label="Formula" placeholder="Name or formula: 2-methylbutane, ethanol, H2SO4, CH3COOH"><button id="go">Build</button></div>
 <div class="chips" id="chips"></div><div class="chips" id="opts"></div><div id="st"></div><div id="card" hidden></div>
 <h4>Atoms — derived from the bond graph</h4><table><thead><tr><th>Atom</th><th>Ox. state</th><th>Hybrid.</th><th>Shape</th></tr></thead><tbody id="rows"></tbody></table>
 <div id="iso"></div><p class="note">Type an IUPAC name (2-methylbutane, propan-2-ol, ethyl ethanoate — spelling mistakes are corrected), a common name (acetone, sulfuric acid), or a formula (H2SO4, CH3COOH, C4H10). iso-, neo-, sec- and tert- groups work, and SMILES too. Tap Isomers to count structural and stereo isomers by type. Hybridization uses steric number, so resonance (e.g. amide N) is not corrected.</p>`;
 const P=PRE[k];$('#in').value=P[0][1];
 P.forEach(([l,s])=>{const b=document.createElement('button');b.className='chip';b.textContent=l;b.onclick=()=>{$('#in').value=s;build(s)};$('#chips').appendChild(b)});
 const o=$('#opts');if(k==='hyb')['Orbital diagram','Ball & stick'].forEach((l,i)=>{const b=document.createElement('button');b.className='chip'+((i===0)===hybView?' on':'');b.textContent=l;b.dataset.v=i;b.onclick=()=>{hybView=i===0;o.querySelectorAll('[data-v]').forEach(x=>x.classList.toggle('on',(+x.dataset.v===0)===hybView));if(atoms)show(atoms,BG,false)};o.appendChild(b)});['Ball & stick','Space-filling','Sticks'].forEach((l,i)=>{const b=document.createElement('button');b.className='chip'+(i===style?' on':'');b.textContent=l;b.dataset.s=i;b.onclick=()=>{style=i;o.querySelectorAll('[data-s]').forEach(x=>x.classList.toggle('on',+x.dataset.s===i));if(atoms)show(atoms,BG,false)};o.appendChild(b)});
 const lp=document.createElement('button');lp.className='chip'+(showLP?' on':'');lp.textContent='Lone pairs';lp.onclick=()=>{showLP=!showLP;lp.classList.toggle('on',showLP);if(atoms)show(atoms,BG,false)};o.appendChild(lp);
 if(k==='organic'||k==='mb'){const b=document.createElement('button');b.className='chip';b.textContent='Isomers';b.onclick=()=>{isoOn=!isoOn;b.classList.toggle('on',isoOn);if(isoOn)isoPanel();else $('#iso').innerHTML=''};o.appendChild(b)}
 $('#go').onclick=()=>build($('#in').value);$('#in').onkeydown=e=>{if(e.key==='Enter')build(e.target.value)};
 $('#lb').classList.toggle('on',labOn);build(P[0][1])}
$('#lb').onclick=()=>{labOn=!labOn;$('#lb').classList.toggle('on',labOn);labels()};$('#an').onclick=()=>{angOn=!angOn;$('#an').classList.toggle('on',angOn);labels()};
/* ═══ ORBITAL ENGINE: generic hydrogenic ψ = e^(−ρ/2)·L(ρ)·Y(x,y,z) for any n, l≤3, m ═══ */
const NM='spdf',PN=[[''],['y','z','x'],['xy','yz','z²','xz','x²−y²'],['y(3x²−y²)','xyz','yz²','z³','xz²','z(x²−y²)','x(x²−3y²)']];
const Yp=(l,m,x,y,z)=>{const r2=x*x+y*y+z*z;return l===0?1:l===1?[y,z,x][m+1]:l===2?[x*y,y*z,(3*z*z-r2)/2,x*z,(x*x-y*y)/2][m+2]:
 [y*(3*x*x-y*y),x*y*z,y*(5*z*z-r2)/4,z*(5*z*z-3*r2)/4,x*(5*z*z-r2)/4,z*(x*x-y*y),x*(x*x-3*y*y)][m+3]};
const Lg=(k,a,x)=>{if(k===0)return 1;let l0=1,l1=1+a-x;for(let i=1;i<k;i++){const l2=((2*i+1+a-x)*l1-(i+a)*l0)/(i+1);l0=l1;l1=l2}return l1};
const psi=(n,l,m,x,y,z)=>{const rho=2*Math.sqrt(x*x+y*y+z*z)/n;return Math.exp(-rho/2)*Lg(n-l-1,2*l+1,rho)*Math.pow(2/n,l)*Yp(l,m,x,y,z)};
function extent(n,l){const dr=.05,rm=4*n*n+12,a=[];let tot=0;for(let r=dr;r<rm;r+=dr){const rho=2*r/n,R=Math.pow(rho,l)*Math.exp(-rho/2)*Lg(n-l-1,2*l+1,rho),d=r*r*R*R;tot+=d;a.push(d)}
 let c=0;for(let i=0;i<a.length;i++){c+=a[i];if(c>.985*tot)return(i+1)*dr*1.05}return rm}
function sample(n,l,m,N,ext){const rnd=()=>(Math.random()*2-1)*ext;let pm=0;for(let i=0;i<6000;i++){const v=psi(n,l,m,rnd(),rnd(),rnd());pm=Math.max(pm,v*v)}pm*=1.25;
 const P=new Float32Array(N*3),S=new Int8Array(N);let k=0,t=0;
 while(k<N&&t<N*160){t++;const x=rnd(),y=rnd(),z=rnd(),v=psi(n,l,m,x,y,z);if(Math.random()*pm<v*v){P[3*k]=x;P[3*k+1]=y;P[3*k+2]=z;S[k]=v>0?1:-1;k++}}
 return{P,S,k}}
const ptsMat=(s,adj)=>new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uS:{value:s*Math.min(devicePixelRatio,2)},uDark:(window.PTD=window.PTD||{value:0}),uAdj:{value:adj?1:0}},
 vertexShader:'attribute vec3 col;attribute float a;varying vec3 vc;varying float va;uniform float uS;void main(){vc=col;va=a;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=uS*(30./-mv.z);gl_Position=projectionMatrix*mv;}',
 fragmentShader:'varying vec3 vc;varying float va;uniform float uDark;uniform float uAdj;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;vec3 c=vc;if(uAdj>.5&&uDark<.5)c=pow(vc,vec3(1.7))*.88;float a=uAdj>.5?smoothstep(.5,.25,r)*va:smoothstep(.5,.1,r)*va;gl_FragColor=vec4(c,a);}'});
const mkPts=(pos,col,al,s,adj)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('col',new THREE.BufferAttribute(col,3));g.setAttribute('a',new THREE.BufferAttribute(al,1));const p=new THREE.Points(g,ptsMat(s,adj));p.frustumCulled=false;return p};
let MC=null,O={n:1,l:0,m:0,N:6000,iso:.14,view:0,el:true},tm=0,token=0;
async function orbBuild(){const my=++token;const{n,l,m}=O;clear2();axes(5.2);const ext=extent(n,l),sc=4/ext;
 const nm=`${n}${NM[l]}`+(l?`<sub>${PN[l][m+l]}</sub>`:'');
 $('#stats').innerHTML=`<div><small>Orbital</small><b>${nm}</b></div><div><small>Radial nodes</small><b>${n-l-1}</b></div><div><small>Angular nodes</small><b>${l}</b></div><div><small>Total nodes</small><b>${n-1}</b></div>`;
 $('#fm').innerHTML=nm;$('#form').textContent=`ψ(${n},${l},${m}) = R${n}${l}(r) · Yₗᵐ(θ,φ)  — real harmonic, generic Laguerre radial part`;
 const ph=mode==='orbital',pc=new THREE.Color(ph?0xE07B5A:0x5B9BD5),nc=new THREE.Color(ph?0x5B9BD5:0x5B9BD5);let o=null;
 if(O.view!==1){o=sample(n,l,m,O.N,ext);const k=o.k,pos=new Float32Array(k*3),col=new Float32Array(k*3);
  for(let i=0;i<k;i++){pos[3*i]=o.P[3*i]*sc;pos[3*i+1]=o.P[3*i+1]*sc;pos[3*i+2]=o.P[3*i+2]*sc;const c=o.S[i]>0?pc:nc;col.set([c.r,c.g,c.b],3*i)}
  grp.add(mkPts(pos,col,new Float32Array(k).fill(.85),1.25))}
 if(O.view!==0){try{if(!MC)MC=THREE.MarchingCubes;if(my!==token)return;
  const R=56,h=R/2,fp=new Float32Array(R**3),fn=new Float32Array(R**3);let mx=1e-9;
  for(let z=0;z<R;z++)for(let y=0;y<R;y++)for(let x=0;x<R;x++){const v=psi(n,l,m,(x-h)/h*ext,(y-h)/h*ext,(z-h)/h*ext),i=x+y*R+z*R*R;if(v>0)fp[i]=v;else fn[i]=-v;mx=Math.max(mx,Math.abs(v))}
  [[fp,pc],[fn,nc]].forEach(([f,c])=>{for(let i=0;i<f.length;i++)f[i]/=mx;const mc=new MC(R,new THREE.MeshStandardMaterial({color:c,transparent:true,opacity:.85,side:THREE.DoubleSide,roughness:.35}),false,false,250000);
   mc.isolation=O.iso;mc.field.set(f);mc.scale.setScalar(4);mc.frustumCulled=false;mc.update();grp.add(mc)})}
  catch(e){st('Surface unavailable: '+e.message)}}
 if(O.el&&o&&o.k){const K=28,pos=new Float32Array(K*3),col=new Float32Array(K*3),al=new Float32Array(K);for(let i=0;i<K;i++){col.set([1,.83,.3],3*i);al[i]=Math.pow(1-i/K,1.6)}
  const e=mkPts(pos,col,al,5);grp.add(e);eT=setInterval(()=>{const i=(Math.random()*o.k)|0;pos.copyWithin(3,0,3*(K-1));pos[0]=o.P[3*i]*sc;pos[1]=o.P[3*i+1]*sc;pos[2]=o.P[3*i+2]*sc;e.geometry.attributes.position.needsUpdate=true;req()},110)}
 if(my===token){if(O.fit){O.fit=false;cam.position.set(0,1.5,13);HOME.copy(cam.position)}ctl.target.set(0,0,0);ctl.maxDistance=40;ctl.update();req()}}
function clear2(){clearInterval(eT);LB=[];$('#lbl').innerHTML='';if(grp){scene.remove(grp);grp.traverse(o=>{o.geometry?.dispose();o.material?.dispose?.()})}grp=new THREE.Group();scene.add(grp)}
const sched=()=>{clearTimeout(tm);tm=setTimeout(orbBuild,90)};
const ORBS={s:[0,0],px:[1,1],py:[1,-1],pz:[1,0],dz2:[2,0],dxz:[2,1],dyz:[2,-1],dxy:[2,-2],dx2:[2,2]};
function axes(len){[[1,0,0,0xe5484d,'x'],[0,1,0,0x5BC86F,'y'],[0,0,1,0x5B9BD5,'z']].forEach(([x,y,z,col,t])=>{
 grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-x*len,-y*len,-z*len),new THREE.Vector3(x*len,y*len,z*len)]),new THREE.LineBasicMaterial({color:col,transparent:true,opacity:.5})));
 const el=document.createElement('div');el.textContent=t;el.style.color='#'+col.toString(16).padStart(6,'0');$('#lbl').appendChild(el);LB.push([el,new THREE.Vector3(x*len*1.08,y*len*1.08,z*len*1.08)])})}
function orbUI(k){if(k==='atom')return atomUI();$('#body').innerHTML='<div class="chips" id="ms"></div><div id="ob"></div>';
 seg($('#ms'),['Single orbital','Bond overlap'],0,i=>i?bondUI():singleUI());singleUI()}
function singleUI(){clearTimeout(tm);token++;O={n:3,l:2,m:0,N:6000,iso:.14,view:1,el:false,fit:true};
 $('#ob').innerHTML=`<div class="stats" id="stats"></div><p class="note" id="form" style="margin:8px 0 0"></p><div id="st"></div>
 <h4>Pick an orbital</h4><div class="chips wrap" id="mch"></div>
 <div class="sl"><span>Principal n</span><b id="nv"></b></div><input type="range" id="rn" min="1" max="6" value="3">
 <div class="sl"><span>Subshell l (s p d f)</span><b id="lv"></b></div><input type="range" id="rl" min="0" max="2" value="2">
 <div class="sl"><span>Dots</span><b id="dv">6000</b></div><input type="range" id="rd" min="1500" max="15000" step="500" value="6000">
 <div class="sl"><span>Surface level</span><b id="iv">0.14</b></div><input type="range" id="ri" min="4" max="40" value="14">
 <h4>View</h4><div class="chips" id="vw"></div>`;
 const sync=()=>{O.l=Math.min(O.l,O.n-1,3);O.m=Math.max(-O.l,Math.min(O.l,O.m));$('#rl').max=Math.min(O.n-1,3);$('#rl').value=O.l;$('#nv').textContent=O.n;$('#lv').textContent=O.l+' ('+NM[O.l]+')';
  const mc=$('#mch');mc.innerHTML='';for(let m=-O.l;m<=O.l;m++){const b=document.createElement('button');b.className='chip'+(m===O.m?' on':'');b.innerHTML=O.n+NM[O.l]+(O.l?'<sub>'+PN[O.l][m+O.l]+'</sub>':'');b.onclick=()=>{O.m=m;sync();sched()};mc.appendChild(b)}};
 $('#rn').oninput=e=>{O.n=+e.target.value;sync();sched()};$('#rl').oninput=e=>{O.l=+e.target.value;sync();sched()};
 $('#rd').oninput=e=>{O.N=+e.target.value;$('#dv').textContent=O.N;sched()};$('#ri').oninput=e=>{O.iso=e.target.value/100;$('#iv').textContent=O.iso.toFixed(2);sched()};
 seg($('#vw'),['Cloud','Surface','Both'],O.view,i=>{O.view=i;orbBuild()});sync();clear2();orbBuild()}
/* two-centre LCAO: ψ = ψA ± ψB on a shared grid, overlap S computed numerically */
let Bd={a:'pz',b:'pz',d:4.5,mode:0},bfirst=true;
const schedB=()=>{clearTimeout(tm);tm=setTimeout(bondBuild,110)};
function bondUI(){clearTimeout(tm);token++;Bd={a:'pz',b:'pz',d:4.5,mode:0};bfirst=true;
 $('#ob').innerHTML=`<div class="stats" id="bs"></div><div id="st"></div>
 <h4>Atom A orbital</h4><div class="chips wrap" id="ca"></div><h4>Atom B orbital</h4><div class="chips wrap" id="cb2"></div>
 <div class="sl"><span>Internuclear distance (a₀)</span><b id="dd">4.5</b></div><input type="range" id="rdd" min="10" max="140" value="45">
 <h4>Show</h4><div class="chips" id="cm"></div>
 <p class="note">Orange = positive phase, blue = negative; the blue axis is the internuclear axis (z). Bonding MOs pile density between the nuclei, antibonding ones have a node there. End-on p_z + p_z overlap gives σ, side-on pₓ + pₓ gives π, and orthogonal pairs (pₓ with p_z) have zero overlap. Drag the distance slider to watch the overlap grow.</p>`;
 const names=Object.keys(ORBS),lab=k=>k.replace('dz2','dz²').replace('dx2','dx²−y²');
 [['ca','a'],['cb2','b']].forEach(([id,key])=>seg($('#'+id),names.map(lab),names.indexOf(Bd[key]),i=>{Bd[key]=names[i];schedB()}));
 seg($('#cm'),['Bonding MO','Antibonding MO','Separate atoms'],0,i=>{Bd.mode=i;schedB()});
 $('#rdd').oninput=e=>{Bd.d=e.target.value/10;$('#dd').textContent=Bd.d.toFixed(1);schedB()};clear2();bondBuild()}
async function bondBuild(){const my=++token;clear2();axes(6);const{a,b,d,mode:md}=Bd,[la,ma]=ORBS[a],[lb,mb]=ORBS[b];
 try{if(!MC)MC=THREE.MarchingCubes}catch(e){st('Surfaces unavailable: '+e.message);return}
 if(my!==token)return;
 const E=d/2+.55*Math.max(extent(la+1,la),extent(lb+1,lb)),R=64,h2=R/2,k=.5,fa=new Float32Array(R**3),fb=new Float32Array(R**3);
 for(let z=0;z<R;z++)for(let y=0;y<R;y++)for(let x=0;x<R;x++){const X=(x-h2)/h2*E,Y=(y-h2)/h2*E,Z=(z-h2)/h2*E,i=x+y*R+z*R*R;fa[i]=psi(la+1,la,ma,X,Y,Z+d/2);fb[i]=psi(lb+1,lb,mb,X,Y,Z-d/2)}
 const dV=Math.pow(2*E/R,3);let na=0,nb=0,S=0;for(let i=0;i<fa.length;i++){na+=fa[i]*fa[i];nb+=fb[i]*fb[i]}
 na=Math.sqrt(na*dV);nb=Math.sqrt(nb*dV);for(let i=0;i<fa.length;i++){fa[i]/=na;fb[i]/=nb;S+=fa[i]*fb[i]}S*=dV;
 let sp=0,sn2=0;for(let z=0;z<R;z++){if(Math.abs((z-h2)/h2*E)>=d/2)continue;for(let y=0;y<R;y++)for(let x=0;x<R;x++){const i=x+y*R+z*R*R;sp+=(fa[i]+fb[i])**2;sn2+=(fa[i]-fb[i])**2}}
 const df=(sp-sn2)/(sp+sn2+1e-12),ort=Math.abs(S)<.03&&Math.abs(df)<.05,bs=df>=0?1:-1,sign=md===1?-bs:bs,tp=['σ','π','δ'][Math.abs(ma)]||'σ';
 const parts=f=>{const p=new Float32Array(f.length),n=new Float32Array(f.length);let mx=1e-12;for(let i=0;i<f.length;i++){const v=f[i];if(v>0)p[i]=v;else n[i]=-v;if(Math.abs(v)>mx)mx=Math.abs(v)}for(let i=0;i<f.length;i++){p[i]/=mx;n[i]/=mx}return[p,n]};
 const surf=(f,col,op)=>{const mc=new MC(R,new THREE.MeshStandardMaterial({color:col,transparent:true,opacity:op,side:THREE.DoubleSide,roughness:.35}),false,false,200000);mc.isolation=.12;mc.field.set(f);mc.scale.setScalar(E*k);mc.frustumCulled=false;mc.update();grp.add(mc)};
 if(md===2)[fa,fb].forEach(f=>{const[p,n]=parts(f);surf(p,0xE07B5A,.5);surf(n,0x5B9BD5,.5)});
 else{const c=new Float32Array(fa.length);for(let i=0;i<c.length;i++)c[i]=fa[i]+sign*fb[i];const[p,n]=parts(c);surf(p,0xE07B5A,.85);surf(n,0x5B9BD5,.85)}
 [[-d/2,'A'],[d/2,'B']].forEach(([z,t])=>{const m=new THREE.Mesh(new THREE.SphereGeometry(.1,16,12),new THREE.MeshStandardMaterial({color:0x333333}));m.position.set(0,0,z*k);grp.add(m);
  const el=document.createElement('div');el.textContent=t;$('#lbl').appendChild(el);LB.push([el,new THREE.Vector3(.15,.28,z*k)])});
 const res=ort?'Non-bonding (orthogonal)':md===2?'Separate atoms':md===0?tp+' bonding':tp+'* antibonding';
 $('#bs').innerHTML=`<div><small>Overlap S (as drawn)</small><b>${S.toFixed(3)}</b></div><div><small>Result</small><b>${res}</b></div>`;$('#fm').textContent=`A ${a} · B ${b}`;st('');
 if(bfirst){bfirst=false;cam.position.set(0,4,15);HOME.copy(cam.position);ctl.target.set(0,0,0);ctl.maxDistance=40;ctl.update()}req()}
/* ── multi-electron atom: Aufbau configuration, Slater Z_eff, one colour per subshell ── */
const NS={1:1,2:2,3:3,4:3.7,5:4,6:4.2},PAL=['#ff5964','#ffa94d','#ffd93d','#6bcb77','#4d96ff','#9b5de5','#00bbf9','#f15bb5','#00f5d4','#c77dff','#fb8500','#8ecae6','#e76f51','#2a9d8f','#e9c46a'];
const ORD=[[1,0],[2,0],[2,1],[3,0],[3,1],[4,0],[3,2],[4,1],[5,0],[4,2],[5,1],[6,0],[4,3],[5,2],[6,1]];
const sup=n=>String(n).replace(/\d/g,d=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);
function config(Z){let r=Z;const cfg=[];ORD.forEach(([n,l])=>{if(r<=0)return;const e=Math.min(r,2*(2*l+1));cfg.push({n,l,e});r-=e});
 const ex={24:{'4,0':1,'3,2':5},29:{'4,0':1,'3,2':10},41:{'5,0':1,'4,2':4},42:{'5,0':1,'4,2':5},44:{'5,0':1,'4,2':7},45:{'5,0':1,'4,2':8},46:{'5,0':0,'4,2':10},47:{'5,0':1,'4,2':10}}[Z];
 if(ex)cfg.forEach(s=>{const k=s.n+','+s.l;if(k in ex)s.e=ex[k]});return cfg.filter(s=>s.e>0)}
function zeff(cfg,Z){const grpk=s=>s.l<=1?s.n+'sp':s.n+'l'+s.l;
 return cfg.map(s=>{let S=0;cfg.forEach(t=>{const e=t.e-(t===s?1:0);if(!e)return;
  if(grpk(t)===grpk(s))S+=e*(s.n===1?.30:.35);
  else if(s.l<=1){if(t.n===s.n-1)S+=e*.85;else if(t.n<s.n-1)S+=e}
  else if(t.n<s.n||(t.n===s.n&&t.l<s.l))S+=e});return Math.max(.3,Z-S)})}
let AT={Z:6,hide:{},cl:true,el:true,pools:null,dens:.65};
function atomPools(){const cfg=config(AT.Z),zs=zeff(cfg,AT.Z);
 const subs=cfg.map((s,i)=>({...s,i,zs:zs[i],k:(NS[s.n]||s.n)/(s.n*zs[i]),ext:extent(s.n,s.l),col:new THREE.Color(PAL[i%PAL.length]),orbs:[]}));
 const rmax=Math.max(...subs.map(s=>s.ext*s.k)),per=Math.max(400,Math.round(64000/AT.Z)),els=[];
 subs.forEach(s=>{const nm=Math.min(s.e,2*s.l+1),extra=Math.max(0,s.e-(2*s.l+1));
  for(let j=0;j<nm;j++){const occ=j<extra?2:1,sm=qnSample(s.n,s.l,j-s.l,per*occ,s.ext),S=new Float32Array(sm.k*3);
   let c=0;for(let q=0;q<sm.k;q++){const x=sm.P[3*q]*s.k,y=sm.P[3*q+1]*s.k,z=sm.P[3*q+2]*s.k,r=Math.hypot(x,y,z)||1e-9;if(r>rmax)continue;const f=4.6*Math.pow(r/rmax,.55)/r;S[3*c]=x*f;S[3*c+1]=y*f;S[3*c+2]=z*f;c++}
   const orb={S,k:c,sub:s};s.orbs.push(orb);for(let q=0;q<occ;q++)els.push(orb)}});
 return{cfg,subs,els,zs}}
function atomBuild(){clearInterval(eT);clear2();const fresh=!AT.pools;if(fresh)AT.pools=atomPools();const{cfg,subs,els,zs}=AT.pools,vis=s=>!AT.hide[s.i];
 grp.add(Object.assign(new THREE.Mesh(new THREE.SphereGeometry(.2,20,14),new THREE.MeshStandardMaterial(root.dataset.theme==='dark'?{color:0xffffff,emissive:0xffcc66,emissiveIntensity:.8}:{color:0x6b4423,emissive:0xff8a1f,emissiveIntensity:.35})),{}));
 if(AT.cl){let n=0;const kd=o=>Math.max(1,Math.floor(o.k*AT.dens));subs.filter(vis).forEach(s=>s.orbs.forEach(o=>n+=kd(o)));const pos=new Float32Array(n*3),col=new Float32Array(n*3);let p=0;
  subs.filter(vis).forEach(s=>s.orbs.forEach(o=>{const m=kd(o);pos.set(o.S.subarray(0,m*3),p*3);for(let q=0;q<m;q++)col.set([s.col.r,s.col.g,s.col.b],(p+q)*3);p+=m}));
  for(let i=n-1;i>0;i--){const j=(Math.random()*(i+1))|0;for(let c=0;c<3;c++){let t=pos[3*i+c];pos[3*i+c]=pos[3*j+c];pos[3*j+c]=t;t=col[3*i+c];col[3*i+c]=col[3*j+c];col[3*j+c]=t}}
  grp.add(mkPts(pos,col,new Float32Array(n).fill(.75),1.6,true))}
 const mine=els.filter(o=>vis(o.sub));
 if(AT.el&&mine.length){const K=mine.length,pos=new Float32Array(K*3),col=new Float32Array(K*3);
  const hop=()=>mine.forEach((o,i)=>{const q=(Math.random()*o.k)|0;pos[3*i]=o.S[3*q];pos[3*i+1]=o.S[3*q+1];pos[3*i+2]=o.S[3*q+2]});
  mine.forEach((o,i)=>col.set([o.sub.col.r,o.sub.col.g,o.sub.col.b],3*i));hop();
  const e=mkPts(pos,col,new Float32Array(K).fill(1),5.5,true);grp.add(e);eT=setInterval(()=>{hop();e.geometry.attributes.position.needsUpdate=true;req()},140)}
 if(fresh){const leg=$('#leg');leg.innerHTML='';subs.forEach(s=>{const b=document.createElement('button');b.className='chip';b.style.borderColor=PAL[s.i%PAL.length];
   const up=()=>{b.style.background=AT.hide[s.i]?'':PAL[s.i%PAL.length];b.style.color=AT.hide[s.i]?'':'#1a1714'};b.textContent=`${s.n}${NM[s.l]}${sup(s.e)}`;up();
   b.onclick=()=>{AT.hide[s.i]=!AT.hide[s.i];up();atomBuild()};leg.appendChild(b)});
  $('#cfg').textContent=cfg.map(s=>`${s.n}${NM[s.l]}${sup(s.e)}`).join(' ');
  $('#astats').innerHTML=`<div><small>Element</small><b>${Core.SYM[AT.Z]}</b></div><div><small>Electrons</small><b>${AT.Z}</b></div><div><small>Subshells</small><b>${cfg.length}</b></div><div><small>Outer Z_eff</small><b>${zs[zs.length-1].toFixed(2)}</b></div>`;
  $('#fm').textContent=`${Core.SYM[AT.Z]} · Z=${AT.Z}`;cam.position.set(0,2,12);HOME.copy(cam.position);ctl.target.set(0,0,0);ctl.maxDistance=40;ctl.update()}
 req()}
const sched2=()=>{clearTimeout(tm);tm=setTimeout(atomBuild,120)};
const HEAT=[[.12,.25,.9],[.05,.75,.9],[.25,.85,.35],[.98,.86,.1]],heat=t=>{const x=Math.max(0,Math.min(.9999,t))*3,i=x|0,f=x-i,a=HEAT[i],b=HEAT[i+1];return[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f]};
let QN={on:false};const schedQ=()=>{clearTimeout(tm);tm=setTimeout(qnBuild,90)};
const qnMat=(s,cut)=>new THREE.ShaderMaterial({depthWrite:true,uniforms:{uS:{value:s*Math.min(devicePixelRatio,2)},uDark:(window.PTD=window.PTD||{value:0}),uR:{value:3.3},uCut:{value:cut?1:0}},
 vertexShader:'attribute vec3 col;varying vec3 vc;varying float vk;uniform float uS;uniform float uR;void main(){vc=col;vec4 mv=modelViewMatrix*vec4(position,1.);vec4 o=modelViewMatrix*vec4(0.,0.,0.,1.);vk=clamp((o.z-mv.z)/uR*.5+.5,0.,1.);gl_PointSize=uS*(30./-mv.z);gl_Position=projectionMatrix*mv;}',
 fragmentShader:'varying vec3 vc;varying float vk;uniform float uDark;uniform float uCut;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;if(uCut>.5&&vk<.5)discard;vec3 c=vc;if(uDark<.5)c=pow(vc,vec3(1.5))*.9;c*=(.65+.35*(1.-r*2.))*mix(1.,.45,vk);gl_FragColor=vec4(c,1.);}'});
/* fast exact sampler: radial from inverse CDF of r^2 R^2, angle by rejection on |Y|^2 */
function qnSample(n,l,m,N,ext){const M=1500,cdf=new Float32Array(M+1),Rr=r=>{const rho=2*r/n;return Math.pow(rho,l)*Math.exp(-rho/2)*Lg(n-l-1,2*l+1,rho)};let acc=0,Pm=1e-12;
 for(let i=1;i<=M;i++){const r=ext*(i-.5)/M,v=r*r*Rr(r)**2;if(v>Pm)Pm=v;acc+=v;cdf[i]=acc}for(let i=1;i<=M;i++)cdf[i]/=acc;
 const u=[0,0,0],dir=()=>{let x,y,z,q;do{x=Math.random()*2-1;y=Math.random()*2-1;z=Math.random()*2-1;q=x*x+y*y+z*z}while(q>1||q<1e-4);q=Math.sqrt(q);u[0]=x/q;u[1]=y/q;u[2]=z/q};
 let Ym=0;for(let i=0;i<4000;i++){dir();Ym=Math.max(Ym,Math.abs(Yp(l,m,u[0],u[1],u[2])))}Ym*=1.05;
 const P=new Float32Array(N*3),S=new Int8Array(N),T=new Float32Array(N);let k=0,t=0;
 while(k<N&&t<N*80){t++;dir();const y=Yp(l,m,u[0],u[1],u[2]);if(Math.random()*Ym*Ym>y*y)continue;
  const q=Math.random();let lo=0,hi=M;while(hi-lo>1){const mid=(lo+hi)>>1;if(cdf[mid]<q)lo=mid;else hi=mid}
  const r=ext*(hi-1+Math.random())/M,rr=Rr(r);P[3*k]=u[0]*r;P[3*k+1]=u[1]*r;P[3*k+2]=u[2]*r;S[k]=rr*y>0?1:-1;T[k]=Math.pow(Math.min(1,r*r*rr*rr/Pm),.6);k++}
 return{P,S,T,k}}
function qnBuild(){clearInterval(eT);clear2();grp.rotation.x=-Math.PI/2;const{n,l,m,N,nuc,den,cut,hue}=QN,ext=extent(n,l),sc=3.3/ext,nm=`${n}${NM[l]}`+(l?`<sub>${PN[l][m+l]}</sub>`:'');
 $('#astats').innerHTML=`<div><small>Orbital</small><b>${nm}</b></div><div><small>Radial nodes</small><b>${n-l-1}</b></div><div><small>Angular nodes</small><b>${l}</b></div><div><small>Total nodes</small><b>${n-1}</b></div>`;$('#fm').innerHTML=nm;
 const o=qnSample(n,l,m,N,ext),k=o.k,pos=new Float32Array(k*3),col=new Float32Array(k*3),HUE=[[.72,.9,.12],[.98,.62,.05],[.05,.72,.9]];
 for(let i=0;i<k;i++){pos[3*i]=o.P[3*i]*sc;pos[3*i+1]=o.P[3*i+1]*sc;pos[3*i+2]=o.P[3*i+2]*sc;col.set(den?heat(o.T[i]):hue>2?(o.S[i]>0?[.88,.48,.35]:[.36,.61,.84]):HUE[hue],3*i)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('col',new THREE.BufferAttribute(col,3));const P=new THREE.Points(g,qnMat(.75,cut));P.frustumCulled=false;grp.add(P);
 if(nuc)grp.add(new THREE.Mesh(new THREE.SphereGeometry(.12,16,12),new THREE.MeshStandardMaterial({color:0xd62839,emissive:0xd62839,emissiveIntensity:.5})));
 cam.position.set(0,1.5,13);HOME.copy(cam.position);ctl.target.set(0,0,0);ctl.maxDistance=40;ctl.update();req()}
function qnUI(){clearTimeout(tm);token++;QN={on:true,n:4,l:1,m:0,N:120000,nuc:true,den:false,cut:true,hue:0};
 $('#ab').innerHTML=`<div class="stats" id="astats"></div><div id="st"></div>
 <div class="sl"><span>Principal (n)</span><b id="nv"></b></div><input type="range" id="rn" min="1" max="6" value="4">
 <div class="sl"><span>Azimuthal (l)</span><b id="lv"></b></div><input type="range" id="rl" min="0" max="3" value="1">
 <div class="sl"><span>Magnetic (m)</span><b id="mv"></b></div><input type="range" id="rm" min="-1" max="1" value="0">
 <div class="sl"><span>Dot count</span><b id="dv">120k</b></div><input type="range" id="rd" min="10000" max="400000" step="10000" value="120000">
 <h4>Colour</h4><div class="chips" id="qc"></div><div class="chips" id="qt" style="margin-top:8px"></div>
 <p class="note">Dots are sampled from the true |&psi;|&sup2; (radial inverse-CDF + angular rejection), so nodes are real gaps. Cut-away hides the half of the cloud facing you so the nested shells show; drag to rotate. Density colouring = radial probability.</p>`;
 const sync=()=>{QN.l=Math.min(QN.l,QN.n-1,3);QN.m=Math.max(-QN.l,Math.min(QN.l,QN.m));const L=$('#rl'),M=$('#rm');L.max=Math.min(QN.n-1,3);L.value=QN.l;M.min=-QN.l;M.max=QN.l;M.value=QN.m;$('#nv').textContent=QN.n;$('#lv').textContent=QN.l+' ('+NM[QN.l]+')';$('#mv').textContent=QN.m};
 $('#rn').oninput=e=>{QN.n=+e.target.value;sync();schedQ()};$('#rl').oninput=e=>{QN.l=+e.target.value;sync();schedQ()};$('#rm').oninput=e=>{QN.m=+e.target.value;sync();schedQ()};
 $('#rd').oninput=e=>{QN.N=+e.target.value;$('#dv').textContent=QN.N/1000+'k';schedQ()};
 seg($('#qc'),['Lime','Amber','Cyan','Phase'],0,i=>{QN.hue=i;qnBuild()});
 [['Show nucleus','nuc'],['Density colouring','den'],['Cut-away','cut']].forEach(([t,k])=>{const b=document.createElement('button'),up=()=>b.className='chip'+(QN[k]?' on':'');b.textContent=t;up();b.onclick=()=>{QN[k]=!QN[k];up();qnBuild()};$('#qt').appendChild(b)});
 sync();qnBuild()}
function atomUI(){clearTimeout(tm);token++;$('#body').innerHTML='<div class="chips" id="at"></div><div id="ab"></div>';
 seg($('#at'),['Orbital','Multi-electron atom'],0,i=>{clearTimeout(tm);token++;QN.on=!i;i?atomUI2():qnUI()});qnUI()}
function atomUI2(){clearTimeout(tm);token++;AT={Z:6,hide:{},cl:true,el:true,pools:null,dens:.65};
 $('#ab').innerHTML=`<div class="stats" id="astats"></div><p class="note" id="cfg" style="margin:8px 0 0;font-family:'JetBrains Mono',monospace"></p><div id="st"></div>
 <div class="sl"><span>Atomic number Z</span><b id="zv">6</b></div><input type="range" id="rz" min="1" max="54" value="6">
 <div id="dw"><div class="sl"><span>Dot density</span><b id="dv">65%</b></div><input type="range" id="rd" min="15" max="100" value="65"></div>
 <h4>Subshells — tap to show / hide</h4><div class="chips wrap" id="leg"></div><h4>View</h4><div class="chips" id="av"></div>
 <p class="note">Every electron is drawn live: it jumps between positions sampled from its own orbital. Colour = subshell; dots are drawn from the exact |&psi;|&sup2;, so radial nodes show as real gaps. Sizes come from Slater effective nuclear charge; radii are compressed so inner shells stay visible.</p>`;
 $('#rz').oninput=e=>{AT.Z=+e.target.value;AT.pools=null;AT.hide={};$('#zv').textContent=AT.Z;sched2()};
 $('#rd').oninput=e=>{AT.dens=e.target.value/100;$('#dv').textContent=e.target.value+'%';sched2()};
 seg($('#av'),['Clouds + electrons','Electrons only','Clouds only'],0,i=>{AT.cl=i!==1;AT.el=i!==2;$('#dw').style.display=AT.cl?'':'none';atomBuild()});clear2();atomBuild()}
const TEACH={
  atom:[{title:'The Quantum Model',body:'Electrons exist as probability clouds described by ψ(r,θ,φ). Each dot is a possible electron position.',formula:'ψ = Rₙₗ(r) · Yₗᵐ(θ,φ)'},{title:'Quantum Numbers',body:'n = shell size, l = orbital shape, m = orientation. Together they define every orbital.',formula:'n≥1 0≤l≤n−1 −l≤m≤l'},{title:'Nodes',body:'Nodes are surfaces of zero probability. Radial nodes = n−l−1. Angular nodes = l. Total nodes = n−1.',formula:'Total nodes = n − 1'},{title:'Probability Density',body:'Denser dot regions = higher probability. We sample by rejection: generate random (r,θ,φ) and keep with probability |ψ|².',formula:'P = |ψ|² · r² sinθ'}],
  orbital:[{title:'s Orbitals (l = 0)',body:'1s is a perfect sphere. 2s has 1 radial node. 3s has 2 radial nodes. All s orbitals have no angular dependence.',formula:'Angular nodes = 0 Radial nodes = n−1'},{title:'p Orbitals (l = 1)',body:'Dumbbell shape. px, py, pz are identical but perpendicular. Orange lobe = positive phase, blue = negative.',formula:'Angular nodes = 1 Three orientations: x, y, z'},{title:'d Orbitals (l = 2)',body:'Five d orbitals. dz² = torus + axial lobes. dx²−y² = 4 lobes on axes. dxy/dxz/dyz = 4 lobes between axes.',formula:'Angular nodes = 2 Five orientations'},{title:'Phase & Bonding',body:'Phase determines overlap. Same phase = constructive → bonding MO. Opposite phase = destructive → antibonding.',formula:'σ bond: head-on same-phase overlap'}],
  vsepr:[{title:'VSEPR Theory',body:'Valence Shell Electron Pair Repulsion: electron pairs maximize separation. Lone pairs occupy more space, compressing angles.',formula:'Steric Number = Bond Pairs + Lone Pairs'},{title:'Core Geometries',body:'SN2=Linear(180°), SN3=Trig.planar(120°), SN4=Tetrahedral(109.5°), SN5=TBP(90/120°), SN6=Octahedral(90°), SN7=PBP(72/90°)',formula:'LP−LP > LP−BP > BP−BP'},{title:'Lone Pair Effect',body:'H₂O: SN=4, 2 LP → bent at 104.5°. NH₃: SN=4, 1 LP → trigonal pyramidal at 107°. Each LP compresses ~2.5°.',formula:'Extra LP repulsion → smaller angle'},{title:'Wedge-Dash Notation',body:'Filled wedge (▶) = bond toward viewer. Dashed wedge (- - -) = bond away. Solid line = in plane.',formula:'Used to show 3D structure in 2D'}],
  hyb:[{title:'Hybridization Types',body:'sp (SN=2): 2 orbitals at 180°. sp² (SN=3): 3 orbitals at 120°. sp³ (SN=4): 4 orbitals at 109.5°. sp³d (SN=5): 5 at 90/120°. sp³d² (SN=6): 6 at 90°.',formula:'SN determines hybridization'},{title:'Why Hybridize?',body:'Carbon ground state has only 2 unpaired e⁻ but forms 4 equal bonds. Atomic orbitals mix to create equal hybrid orbitals.',formula:'C: 1s² 2s² 2p² → sp³: 4 equal orbitals'},{title:'σ vs π Bonds',body:'σ bond: head-on overlap. Every single bond = 1σ. π bond: side-on p overlap. Double = 1σ+1π. Triple = 1σ+2π.',formula:'Double = 1σ+1π Triple = 1σ+2π'},{title:'Counting in C₂H₄',body:'Ethylene: each C is sp². σ = C−C + 4 C−H = 5σ. Unhybridized p orbitals form 1π bond.',formula:'sp² C: 3σ bonds + 1 p orbital for π'}],
  ox:[{title:'What is Oxidation State?',body:'The hypothetical charge if all bonds were fully ionic. Used to track electron transfer in redox.',formula:'Σ(OS × atom count) = overall charge'},{title:'Priority Rules',body:'1) Pure element = 0. 2) F = −1. 3) Group 1 = +1. 4) Group 2 = +2. 5) H = +1 (−1 in hydrides). 6) O = −2.',formula:'Higher electronegativity → more negative OS'},{title:'Solving by Algebra',body:'Fix all known elements. Set unknown = x. Write sum equation = overall charge. Solve for x.',formula:'H₂SO₄: 2(+1)+x+4(−2)=0 → S=+6'},{title:'Special Cases',body:'Peroxides: O=−1 (H₂O₂). Superoxides: O=−½ (KO₂). Metal hydrides: H=−1 (NaH).',formula:'KMnO₄: +1+x+4(−2)=0 → Mn=+7'}],
  mb:[{title:'Structure Databases',body:'Type a SMILES string. A parser builds the bond graph, then geometry, hybridization and oxidation states are all derived from it — no per-molecule tables.',formula:'SMILES → graph → VSEPR slots → force field'},{title:'Force-Field Relaxation',body:'After building the bond network, a simplified molecular mechanics optimizes geometry: bond stretching, angle bending, van der Waals repulsion.',formula:'E = Σk_bond(r−r₀)² + Σk_angle(θ−θ₀)²'},{title:'What You Can Build',body:'Alkanes, alkenes, alkynes, alcohols, carboxylic acids, aldehydes, amines, nitriles, haloalkanes, common ions, oxoacids, noble gas compounds.',formula:'Type a SMILES and press Build'},{title:'Reading the Structure',body:'Each atom = sphere colored by CPK (C=grey, O=red, N=blue, S=yellow, Cl=green). Bonds = grey cylinders. Double/triple bonds show parallel cylinders.',formula:'CPK colors: standard chemistry convention'}],
  organic:[{title:'Carbon Hybridization',body:'C with 4 single bonds = sp³ (tetrahedral, 109.5°). C with 1 double bond = sp² (trigonal planar, 120°). C with 1 triple bond = sp (linear, 180°).',formula:'Bond count determines hybridization'},{title:'Alkanes (CₙH₂ₙ₊₂)',body:'Only C-C and C-H single bonds. All carbons sp³. Maximum hydrogen. General formula CₙH₂ₙ₊₂.',formula:'Saturation rule: all single bonds'},{title:'Alkenes (CₙH₂ₙ)',body:'At least one C=C double bond. Carbons in C=C are sp² (120°). One π bond from unhybridized p orbital.',formula:'One degree of unsaturation per C=C'},{title:'Alkynes (CₙH₂ₙ₋₂)',body:'At least one C≡C triple bond. Carbons in C≡C are sp (180°). Two π bonds from two unhybridized p orbitals.',formula:'Two degrees of unsaturation per C≡C'}],
};

/* ── teaching board, screenshot, reset view, falling symbols ── */
let tS=[],tI=0;const tc=()=>$('#tov').classList.remove('on');
const tr=()=>{const s=tS[tI],n=tS.length;$('#tind').textContent=`Step ${tI+1} of ${n}`;$('#tdots').innerHTML=tS.map((_,i)=>`<div class="tdot${i===tI?' on':''}"></div>`).join('');
 $('#tboard').innerHTML=`<div class="tstep"><div class="btitle">${s.title}</div><div class="bbody">${s.body}</div>${s.formula?`<code class="bform">${s.formula}</code>`:''}</div>`;$('#tnext').textContent=tI<n-1?'Next →':'Done ✓'};
$('#tch').onclick=()=>{tS=TEACH[mode]||[];if(!tS.length)return;tI=0;tr();$('#tov').classList.add('on')};
$('#tcls').onclick=tc;$('#tprev').onclick=()=>{if(tI>0){tI--;tr()}};$('#tnext').onclick=()=>{if(tI<tS.length-1){tI++;tr()}else tc()};
$('#eo').onclick=e=>{if(e.target.id==='eo')$('#eo').classList.remove('on')};
$('#rc').onclick=()=>{cam.position.copy(HOME);ctl.target.set(0,0,0);ctl.update();req()};
$('#shot').onclick=()=>{ren.render(scene,cam);const f=$('#ssfl');f.style.opacity=.9;setTimeout(()=>f.style.opacity=0,110);
 cv.toBlob(async b=>{const file=new File([b],`chem3d-${mode}.png`,{type:'image/png'});
  try{if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file]});return}}catch(e){}
  const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=file.name;a.click()})};
['H₂O','CO₂','sp³','ψ','σ','π','NH₃','CH₄','e⁻','Δ','NaCl','O₃','Fe³⁺','C₆H₆'].forEach((t,i)=>{const s=document.createElement('span');s.textContent=t;s.style.left=(i*7.3+2)%96+'%';s.style.animationDelay=(-i*1.45)+'s';s.style.animationDuration=(16+i%5*3)+'s';$('#lbg').appendChild(s)});
view();

window.C3Legacy={open:k=>open(k),build:s=>build(s),home:()=>$("#back").onclick(),state:()=>({mode,atoms,bonds:BG})};
}
