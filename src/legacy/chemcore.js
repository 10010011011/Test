/* AUTO-EXTRACTED from C3/index.html by scripts/extract-legacy.mjs — do not edit by hand. */
/* chemcore.js — everything here is DERIVED from a bond graph (no per-molecule tables).
   atoms: [{z:atomicNumber, q:formalCharge, x,y,z3}]   bonds: [[i,j,order]]            */
(function(g){
const SYM=' H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn'.split(' ');
const EN=[0,2.2,0,.98,1.57,2.04,2.55,3.04,3.44,3.98,0,.93,1.31,1.61,1.9,2.19,2.58,3.16,0,.82,1,1.36,1.54,1.63,1.66,1.55,1.83,1.88,1.91,1.9,1.65,1.81,2.01,2.18,2.55,2.96,3,.82,.95,1.22,1.33,1.6,2.16,1.9,2.2,2.28,2.2,1.93,1.69,1.78,1.96,2.05,2.1,2.66,2.6,.79,.89,1.1,1.12,1.13,1.14,1.13,1.17,1.2,1.2,1.1,1.22,1.23,1.24,1.25,1.1,1.27,1.3,1.5,2.36,1.9,2.2,2.2,2.28,2.54,2,1.62,2.33,2.02,2,2.2,0];
const GRP=[0,1,18,1,2,13,14,15,16,17,18,1,2,13,14,15,16,17,18,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,1,2,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18];
const HYB={2:'sp',3:'sp²',4:'sp³',5:'sp³d',6:'sp³d²'};
const GEO={2:['Linear'],3:['Trigonal planar','Bent'],4:['Tetrahedral','Trigonal pyramidal','Bent'],
  5:['Trigonal bipyramidal','Seesaw','T-shaped','Linear'],6:['Octahedral','Square pyramidal','Square planar','T-shaped','Linear']};
const fmtOS=v=>v>0?'+'+v:v<0?'−'+(-v):'0';

function analyze(atoms,bonds){
  const nb=atoms.map(()=>[]);
  bonds.forEach(([a,b,o])=>{nb[a].push([b,o]);nb[b].push([a,o]);});
  return atoms.map((at,i)=>{
    const Z=at.z,n=nb[i].length,sum=nb[i].reduce((s,x)=>s+x[1],0);
    // Oxidation state: formal charge + bond orders to MORE electronegative neighbours − orders to LESS electronegative ones
    let os=at.q;
    nb[i].forEach(([j,o])=>{const d=(EN[atoms[j].z]||2)-(EN[Z]||2);os+=d>.001?o:d<-.001?-o:0;});
    // VSEPR: only for s/p-block (d-block has no octet rule)
    const gp=GRP[Z],main=gp&&(gp<=2||gp>=13);
    let lp=null,sn=null,hyb='—',shape='—';
    if(main){
      const V=gp<=2?gp:gp-10;
      lp=Math.max(0,Math.floor((V-at.q-sum)/2));sn=n+lp;
      if(n<=1)shape='Terminal';
      else if(GEO[sn]&&GEO[sn][lp])shape=GEO[sn][lp];
      if(n>=1&&HYB[sn])hyb=HYB[sn];
    }
    return{i,sym:SYM[Z]||'?',z:Z,n,os,lp,sn,hyb,shape,sum};
  });
}
function formula(atoms){
  const c={};atoms.forEach(a=>{const s=SYM[a.z]||'?';c[s]=(c[s]||0)+1;});
  const hasC=!!c.C;
  const ks=Object.keys(c).sort((a,b)=>hasC&&(a==='C'||b==='C')?(a==='C'?-1:1):hasC&&(a==='H'||b==='H')?(a==='H'?-1:1):a<b?-1:1);
  const sub=n=>String(n).replace(/\d/g,d=>'₀₁₂₃₄₅₆₇₈₉'[d]);
  const q=atoms.reduce((s,a)=>s+a.q,0);
  const sup=q?(Math.abs(q)>1?Math.abs(q):'').toString().replace(/\d/g,d=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[d])+(q>0?'⁺':'⁻'):'';
  return ks.map(k=>k+(c[k]>1?sub(c[k]):'')).join('')+sup;
}

/* ── SMILES parser: organic subset, aromatic rings (kekulized), brackets, hypervalent. Adds explicit H. ── */
function parseSmiles(s){
  const atoms=[],bonds=[],stack=[],ring={},V={B:[3],C:[4],N:[3,5],O:[2],F:[1],P:[3,5],S:[2,4,6],Cl:[1,3,5,7],Br:[1,3,5,7],I:[1,3,5,7]};
  let prev=-1,bo=1,bx=false;
  const link=(a,b,o,x)=>bonds.push([a,b,o,(!x&&atoms[a].ar&&atoms[b].ar)?1:0]);
  const put=(sym,q,h,org,ar)=>{const z=SYM.indexOf(sym);if(z<1)throw new Error('Unknown element '+sym);
    const k=atoms.length;atoms.push({z,q,org,sym,ar});if(prev>=0)link(prev,k,bo,bx);prev=k;bo=1;bx=false;
    for(let m=0;m<h;m++){atoms.push({z:1,q:0});bonds.push([k,atoms.length-1,1,0]);}};
  try{
    for(let i=0;i<s.length;i++){const c=s[i];
      if(c==='(')stack.push(prev);else if(c===')')prev=stack.pop();
      else if(c==='='){bo=2;bx=true}else if(c==='#'){bo=3;bx=true}else if(c==='-'){bx=true}else if('/\\:'.includes(c)){}
      else if(c==='.')prev=-1;
      else if(/\d/.test(c)){if(ring[c]){const[a,o,x]=ring[c];link(a,prev,Math.max(o,bo),x||bx);delete ring[c]}else ring[c]=[prev,bo,bx];bo=1;bx=false}
      else if(c==='['){const e=s.indexOf(']',i);if(e<0)throw new Error('Unclosed [');
        const m=s.slice(i+1,e).match(/^\d*([A-Z][a-z]?|[cnops])@*(?:H(\d*))?(?:(\++|-+)(\d*))?/);if(!m)throw new Error('Bad bracket atom');
        const sg=m[3]?(m[3][0]==='+'?1:-1):0,q=sg*(m[4]?+m[4]:(m[3]||'').length),ar=/^[a-z]$/.test(m[1]);
        put(ar?m[1].toUpperCase():m[1],q,m[2]===undefined?0:(m[2]===''?1:+m[2]),false,ar);i=e;}
      else if(/[A-Z]/.test(c)){const t=s.slice(i,i+2),sym=(t==='Cl'||t==='Br')?t:c;if(!V[sym])throw new Error('Unsupported atom '+sym);put(sym,0,0,true,false);i+=sym.length-1;}
      else if('cnosp'.includes(c))put(c.toUpperCase(),0,0,true,true);
      else if(c!==' ')throw new Error('Unexpected '+c);
    }
    // aromatic ring bonds → one valid Kekulé structure (backtracking matching)
    const inRing=b=>{const seen=new Set([b[0]]),q=[b[0]];while(q.length){const u=q.pop();for(const e of bonds){if(e===b)continue;
      const v=e[0]===u?e[1]:e[1]===u?e[0]:-1;if(v>=0&&!seen.has(v)){if(v===b[1])return true;seen.add(v);q.push(v)}}}return false};
    bonds.forEach(b=>{if(b[3]&&!inRing(b))b[3]=0});
    const ab=bonds.filter(b=>b[3]);
    if(ab.length){const deg=atoms.map(()=>0);bonds.forEach(([x,y])=>{deg[x]++;deg[y]++});
      const exo=atoms.map(()=>false);bonds.forEach(b=>{if(!b[3]&&b[2]>=2){exo[b[0]]=exo[b[1]]=true}});
      const need=atoms.map((a,k)=>!!a.ar&&!exo[k]&&(a.sym==='C'||(a.sym==='N'&&deg[k]<=2))),used=atoms.map(()=>false);
      const go=()=>{const u=need.findIndex((x,k)=>x&&!used[k]);if(u<0)return true;
        for(const b of ab){const v=b[0]===u?b[1]:b[1]===u?b[0]:-1;if(v<0||!need[v]||used[v])continue;
          used[u]=used[v]=true;b.dbl=1;if(go())return true;used[u]=used[v]=false;b.dbl=0}return false};
      if(!go())throw new Error('Cannot kekulize aromatic ring');
      ab.forEach(b=>{b[2]=b.dbl?2:1});}
    const sum=atoms.map(()=>0);bonds.forEach(([x,y,o])=>{sum[x]+=o;sum[y]+=o});const n0=atoms.length;
    for(let k=0;k<n0;k++){const a=atoms[k];if(!a.org)continue;const v=V[a.sym].find(v=>v>=sum[k]);const h=v===undefined?0:v-sum[k];
      for(let m=0;m<h;m++){atoms.push({z:1,q:0});bonds.push([k,atoms.length-1,1,0]);}}
    return{atoms:atoms.map(({z,q})=>({z,q,x:0,y:0,z3:0})),bonds:bonds.map(b=>[b[0],b[1],b[2],b[3]?1:0])};
  }catch(e){return{err:e.message}}
}

/* ── 3D: ideal VSEPR slots → tree placement → force-field relaxation (closes rings, compresses lone-pair angles) ── */
const RC={1:.31,5:.84,6:.76,7:.71,8:.66,9:.57,14:1.11,15:1.07,16:1.05,17:1.02,35:1.2,53:1.39,54:1.4};
const rc=z=>RC[z]||1.3;
const blen=(a,b,o,ar)=>(rc(a)+rc(b))*(ar?.915:([1,1,.88,.79][o]||.75));
const nz=v=>{const l=Math.hypot(v[0],v[1],v[2])||1;return[v[0]/l,v[1]/l,v[2]/l]};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const E=a=>[Math.cos(a),Math.sin(a),0],TET=[[1,1,1],[1,-1,-1],[-1,1,-1],[-1,-1,1]].map(nz);
const SLOTS={1:[[0,0,1]],2:[[0,0,1],[0,0,-1]],3:[E(0),E(2.0944),E(4.1888)],4:TET,
  5:[[0,0,1],[0,0,-1],E(0),E(2.0944),E(4.1888)],6:[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]};
function rotAxis(k,t){const c=Math.cos(t),s=Math.sin(t);return v=>add(add(mul(v,c),mul(cross(k,v),s)),mul(k,dot(k,v)*(1-c)))}
function rotTo(u,v){const c=dot(u,v);if(c>.99999)return x=>x;
  if(c<-.99999){const p=nz(Math.abs(u[0])<.9?cross(u,[1,0,0]):cross(u,[0,1,0]));return rotAxis(p,Math.PI)}
  return rotAxis(nz(cross(u,v)),Math.acos(c))}
function relax(atoms,bonds,info,nb,asg,flatFirst){
  const n=atoms.length,P=atoms.map(a=>[a.x,a.y,a.z3]),key=(i,j)=>i<j?i*1e4+j:j*1e4+i,L=new Map(),cons=[],skip=new Set();
  bonds.forEach(([a,b,o,ar])=>{const l=blen(atoms[a].z,atoms[b].z,o,ar);L.set(key(a,b),l);cons.push([a,b,l,1]);skip.add(key(a,b))});
  nb.forEach((list,c)=>{const sn=Math.min(6,Math.max(list.length,info[c].sn||list.length)),S=SLOTS[sn],lp=info[c].lp||0;
    for(let x=0;x<list.length;x++)for(let y=x+1;y<list.length;y++){const a=list[x][0],b=list[y][0],sa=asg[c][a],sb=asg[c][b];
      if(sa===undefined||sb===undefined||!S[sa]||!S[sb])continue;
      let th=Math.acos(Math.max(-1,Math.min(1,dot(S[sa],S[sb]))));
      if(sn<=4&&lp&&th>1.8)th-=(sn===4?.0436:.035)*lp;            // −2.5° (sn4) / −2° (sn3) per lone pair
      const la=L.get(key(c,a)),lb=L.get(key(c,b));
      cons.push([a,b,Math.sqrt(Math.max(.01,la*la+lb*lb-2*la*lb*Math.cos(th))),.6]);skip.add(key(a,b));}});
  const rep=[];for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(!skip.has(key(i,j)))rep.push([i,j,(atoms[i].z===1||atoms[j].z===1)?2.0:2.7]);
  const imp=[];nb.forEach((l,c)=>{if(info[c].sn===3&&l.length===3&&!info[c].lp)imp.push([c,l[0][0],l[1][0],l[2][0]])});
  const V=P.map(()=>[0,0,0]);
  const run=(iters,flat)=>{for(let it=0;it<iters;it++){
    const F=P.map(()=>[0,0,0]);
    const push=(i,j,d0,k,r)=>{const v=[P[i][0]-P[j][0],P[i][1]-P[j][1],P[i][2]-P[j][2]],d=Math.hypot(v[0],v[1],v[2])||1e-6;
      if(r&&d>=d0)return;const f=k*(d0-d)/d;for(let m=0;m<3;m++){F[i][m]+=f*v[m];F[j][m]-=f*v[m]}};
    cons.forEach(([i,j,d0,k])=>push(i,j,d0,k,false));rep.forEach(([i,j,d0])=>push(i,j,d0,.12,true));
    imp.forEach(([c,a,b,d])=>{const A=P[a],u=[P[b][0]-A[0],P[b][1]-A[1],P[b][2]-A[2]],v=[P[d][0]-A[0],P[d][1]-A[1],P[d][2]-A[2]],nn=nz(cross(u,v)),h=(P[c][0]-A[0])*nn[0]+(P[c][1]-A[1])*nn[1]+(P[c][2]-A[2])*nn[2];
      for(let m=0;m<3;m++){F[c][m]-=1.5*h*nn[m];[a,b,d].forEach(x=>{F[x][m]+=1.5*h*nn[m]/3})}});
    for(let i=0;i<n;i++)for(let m=0;m<3;m++){V[i][m]=.8*V[i][m]+.12*F[i][m];P[i][m]+=V[i][m]}
    if(flat)P.forEach(p=>{p[2]=0});
  }};
  if(flatFirst){P.forEach(p=>{p[2]=0});run(450,true);P.forEach((p,i)=>{p[2]=((i*7919)%13-6)/45});run(650,false)}else run(1500,false);
  atoms.forEach((a,i)=>{a.x=P[i][0];a.y=P[i][1];a.z3=P[i][2]});
}
function embed3D(atoms,bonds,info){
  const n=atoms.length,nb=atoms.map(()=>[]),asg=atoms.map(()=>({})),pos=Array(n).fill(null),dirs=Array(n),lpd=Array(n);
  bonds.forEach(([a,b,o])=>{nb[a].push([b,o]);nb[b].push([a,o]);});
  const full=i=>{const k=Math.max(1,nb[i].length),sn=Math.min(6,Math.max(k,info[i].sn||k));return SLOTS[sn].slice()};
  const frame=(i,back,t)=>{let S=full(i);if(back){S=S.map(rotTo(S[0],back));if(t)S=S.map(rotAxis(back,t));}
    const k=Math.max(1,nb[i].length);dirs[i]=S.slice(0,k);lpd[i]=S.slice(k);};
  let comp=0;
  for(;;){
    let r=-1;for(let i=0;i<n;i++)if(!pos[i]&&(r<0||nb[i].length>nb[r].length))r=i;
    if(r<0)break;
    pos[r]=[comp++*3.8,0,0];frame(r,null);
    const q=[[r,-1]];
    while(q.length){
      const[i,par]=q.shift();let slot=par<0?0:1;if(par>=0)asg[i][par]=0;
      nb[i].filter(([j])=>j!==par).forEach(([j,o])=>{
        const sl=slot++;asg[i][j]=sl;const d=dirs[i][sl];if(!d||pos[j])return;
        const ar=bonds.find(b=>(b[0]===i&&b[1]===j)||(b[0]===j&&b[1]===i))[3];
        pos[j]=add(pos[i],mul(d,blen(atoms[i].z,atoms[j].z,o,ar)));
        const back=mul(d,-1);let best=0,bs=-1;
        for(let t=0;t<12;t++){frame(j,back,t*Math.PI/6);let md=1e9;
          dirs[j].slice(1).forEach(v=>{const p=add(pos[j],mul(v,1.4));pos.forEach((a,k)=>{if(a&&k!==j)md=Math.min(md,dist(p,a))})});
          if(md>bs){bs=md;best=t}}
        frame(j,back,best*Math.PI/6);q.push([j,i]);
      });
    }
  }
  atoms.forEach((a,i)=>{const p=pos[i]||[0,0,0];a.x=p[0];a.y=p[1];a.z3=p[2];a.lps=lpd[i]||[];});
  if(n>2){const rm=new Set();let ch=true;
    while(ch){ch=false;for(let i=0;i<n;i++)if(!rm.has(i)&&nb[i].filter(([j])=>!rm.has(j)).length<=1){rm.add(i);ch=true}}
    const flat=bonds.some(b=>b[3])||atoms.some((_,i)=>!rm.has(i)&&info[i].sn===3&&nb[i].length===3);
    relax(atoms,bonds,info,nb,asg,false);}
}
function valid3D(atoms){let mn=1e9,mx=0;for(let i=0;i<atoms.length;i++)for(let j=i+1;j<atoms.length;j++){
  const d=Math.hypot(atoms[i].x-atoms[j].x,atoms[i].y-atoms[j].y,atoms[i].z3-atoms[j].z3);mn=Math.min(mn,d);mx=Math.max(mx,d);}
  return atoms.length<2?false:mn>.4&&mx>.8}

/* ── formula → graph: condensed organics, hydrocarbons, Lewis structures, ionic salts ── */
const MET=z=>z>1&&(GRP[z]<=12||(GRP[z]===13&&z>5)||z===50||z===82||z===83);
const VAL={H:[1],B:[3],C:[4],N:[3],O:[2],F:[1],Si:[4],P:[3,5],S:[2,4,6],Cl:[1,3,5,7],Br:[1,3,5,7],I:[1,3,5,7],Se:[2,4,6],As:[3,5],Te:[2,4,6]};
const ZZ=s=>SYM.indexOf(s),SUB='₀₁₂₃₄₅₆₇₈₉',SUP='⁰¹²³⁴⁵⁶⁷⁸⁹',ve=z=>{const g=GRP[z];return g<=2?g:g>=13?g-10:g};
function lex(s){let i=0;
  const num=()=>{let t='';while(i<s.length&&/\d/.test(s[i]))t+=s[i++];return t?+t:1};
  const seq=close=>{const out=[];
    while(i<s.length&&s[i]!==close){const c=s[i];
      if(c==='('||c==='['){const cl=c==='('?')':']';i++;const g=seq(cl);if(s[i]!==cl)throw new Error('Unclosed bracket');i++;out.push({g,n:num()})}
      else if(/[A-Z]/.test(c)){let sym=c;i++;if(i<s.length&&/[a-z]/.test(s[i]))sym+=s[i++];if(ZZ(sym)<1)throw new Error('Unknown element '+sym);out.push({sym,n:num()})}
      else if(c==='='||c==='≡'){out.push({b:c==='='?2:3});i++}else if(c==='-'){out.push({b:1});i++}
      else throw new Error('Unexpected "'+c+'"')}
    return out};
  const r=seq(null);return r}
function comp(items,m=1,c={}){items.forEach(it=>{if(it.sym)c[it.sym]=(c[it.sym]||0)+it.n*m;else if(it.g)comp(it.g,m*it.n,c)});return c}
const ckey=c=>Object.keys(c).sort().map(k=>k+c[k]).join('');
const POLY={SO4:-2,SO3:-2,NO3:-1,NO2:-1,CO3:-2,HCO3:-1,HSO4:-1,PO4:-3,HPO4:-2,H2PO4:-1,ClO4:-1,ClO3:-1,ClO2:-1,ClO:-1,BrO3:-1,IO3:-1,MnO4:-1,CrO4:-2,Cr2O7:-2,OH:-1,CN:-1,SCN:-1};
const POLYK=Object.entries(POLY).map(([f,q])=>[ckey(comp(lex(f))),q,f]);
function splitCharge(s){
  let m=s.match(/^(.*)\((\d*)([+-])\)$/);if(m)return{body:m[1],q:(m[3]==='+'?1:-1)*(m[2]?+m[2]:1)};
  m=s.match(/^(.*[^+-])([+-])$/);if(!m)return{body:s,q:0};
  let t=m[1],sg=m[2]==='+'?1:-1,n=1;
  if(t.includes('^')){const p=t.split('^');t=p[0];n=+p[1]||1}
  else if(/ \d*$/.test(t)){const p=t.split(' ');t=p[0];n=+p[1]||1}
  else{const D=(t.match(/\d+$/)||[''])[0],els=(t.match(/[A-Z]/g)||[]).length;
    if(D){const base=t.slice(0,t.length-D.length);
      if(els===1&&/^[A-Z][a-z]?$/.test(base)){const z=ZZ(base),g=GRP[z],typ=MET(z)?+D:[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,3,2,1,0][g]===+D||g===1&&+D===1?+D:0;
        if(typ){t=base;n=+D}}
      else if(D.length>=2){n=+D.slice(-1);t=t.slice(0,-1)}}}
  return{body:t,q:sg*n}}
function lewis(cmp,q){
  if(ckey(cmp)==='Cr2O7')return parseSmiles('[O-][Cr](=O)(=O)O[Cr](=O)(=O)[O-]');
  if((cmp.C||0)>1)throw new Error('Carbon chains need their hydrogens — e.g. C2H6 or CH3CH3');
  const nH=cmp.H||0,hv=Object.keys(cmp).filter(k=>k!=='H'),A=[],B=[],add=s=>(A.push({s,z:ZZ(s)}),A.length-1),terms=[];let c;
  if(!hv.length){if(nH===2&&!q){const a=add('H');c=a;B.push([a,add('H'),1])}else throw new Error('Unsupported formula')}
  else{
    if(hv.length===1){const s=hv[0],k=cmp[s];
      if(s==='C'&&k>1)throw new Error('Write carbon chains with their hydrogens (C2H6, CH3CH3…)');
      if(k===1)c=add(s);else if(k===2){c=add(s);terms.push(add(s))}else if(k===3){terms.push(add(s));c=add(s);terms.push(add(s))}
      else throw new Error('Cannot guess the structure of '+s+k+' — try SMILES')}
    else{const ones=hv.filter(k=>cmp[k]===1).sort((a,b)=>EN[ZZ(a)]-EN[ZZ(b)]);
      if(!ones.length)throw new Error('Cannot guess how these atoms connect — try SMILES');
      c=add(ones[0]);hv.forEach(s=>{for(let i=0;i<cmp[s]-(s===ones[0]?1:0);i++)terms.push(add(s))})}
    terms.forEach(t=>B.push([c,t,1]));
    if(nH){const oxy=A.map((a,i)=>a.s==='O'&&i!==c?i:-1).filter(i=>i>=0),homo=hv.length===1&&cmp[hv[0]]>1;
      for(let h=0;h<nH;h++){const host=homo?h%A.filter(a=>a.s!=='H').length:(oxy.length&&h<oxy.length?oxy[h]:c);B.push([host,add('H'),1])}}}
  const b=A.map((_,i)=>B.reduce((s,[x,y,o])=>s+(x===i||y===i?o:0),0));
  const T=A.reduce((s,a)=>s+(a.s==='H'?1:ve(a.z)),0)-q;if(T%2)throw new Error('Odd number of electrons (radical) — not supported');
  let R=T-2*B.length;if(R<0)throw new Error('Not enough electrons for these bonds');
  const lp=A.map(()=>0);A.forEach((a,i)=>{if(i===c)return;const x=Math.min(Math.max(0,(a.s==='H'?2:8)-2*b[i]),R);lp[i]=x;R-=x});lp[c]+=R;
  const fc=i=>(A[i].s==='H'?1:ve(A[i].z))-lp[i]-b[i],per2=A[c].z<=10;
  for(let g=0;g<24&&fc(c)>0;g++){
    if(per2&&2*b[c]+lp[c]+2>8)break;let bi=-1,bf=0;
    B.forEach(([x,y,o],k)=>{const t=x===c?y:y===c?x:-1;if(t<0||o>=3||lp[t]<2)return;const f=fc(t);if(f<bf){bf=f;bi=k}});
    if(bi<0)break;const bd=B[bi],t=bd[0]===c?bd[1]:bd[0];bd[2]++;lp[t]-=2;b[c]++;b[t]++}
  if(A.some((_,i)=>Math.abs(fc(i))>2)||A.reduce((s,_,i)=>s+fc(i),0)!==q)throw new Error('No sensible Lewis structure for this formula');
  return{atoms:A.map((a,i)=>({z:a.z,q:fc(i),x:0,y:0,z3:0})),bonds:B.map(([x,y,o])=>[x,y,o,0])}}
function ionic(cmp,body){
  const cands=[];const nh4=/^\(?NH4\)?(\d*)/.exec(body);
  if(nh4&&cmp.N&&cmp.H>=4)cands.push({nh4:true,a:nh4[1]&&body[0]!=='('?1:(nh4[1]?+nh4[1]:1)});
  Object.keys(cmp).filter(k=>MET(ZZ(k))).sort((x,y)=>GRP[ZZ(x)]-GRP[ZZ(y)]).forEach(m=>cands.push({m,a:cmp[m]}));
  for(const cd of cands){
    const rest={...cmp};if(cd.nh4){rest.N-=cd.a;rest.H-=4*cd.a}else delete rest[cd.m];
    Object.keys(rest).forEach(k=>{if(!rest[k])delete rest[k]});const ks=Object.keys(rest);if(!ks.length)continue;
    let an=null,b=0,qa=0;
    for(let bb=Math.min(...ks.map(k=>rest[k]));bb>=1&&!an;bb--){if(ks.some(k=>rest[k]%bb))continue;
      const u={};ks.forEach(k=>u[k]=rest[k]/bb);const hit=POLYK.find(p=>p[0]===ckey(u));if(hit){an={cmp:u,f:hit[2]};b=bb;qa=hit[1]}}
    if(!an&&ks.length===1){const z=ZZ(ks[0]),g=GRP[z];qa=z===1?-1:g===17?-1:g===16?-2:g===15?-3:0;if(qa){an={mono:z};b=rest[ks[0]]}}
    if(!an)continue;
    const qc=cd.nh4?1:-b*qa/cd.a;if(!Number.isInteger(qc)||qc<=0||(cd.nh4&&cd.a!==-b*qa))throw new Error('Charges do not balance for this salt');
    const atoms=[],bonds=[],put=g=>{const o=atoms.length;g.atoms.forEach(a=>atoms.push(a));g.bonds.forEach(([x,y,r,ar])=>bonds.push([x+o,y+o,r,ar]))};
    for(let i=0;i<cd.a;i++)put(cd.nh4?lewis({N:1,H:4},1):{atoms:[{z:ZZ(cd.m),q:qc,x:0,y:0,z3:0}],bonds:[]});
    for(let i=0;i<b;i++)put(an.mono?{atoms:[{z:an.mono,q:qa,x:0,y:0,z3:0}],bonds:[]}:an.f==='Cr2O7'?parseSmiles('[O-][Cr](=O)(=O)O[Cr](=O)(=O)[O-]'):lewis(an.cmp,qa));
    return{atoms,bonds}}
  throw new Error('Could not split this into ions — try SMILES')}
function organic(items,cmp){
  const A=[],B=[];let lead=0;
  const nA=(s,fill,h)=>(A.push({s,fill,h:h||0,sub:false}),A.length-1),bond=(a,b,o=1,ar=0)=>B.push([a,b,o,ar]);
  const free=i=>Math.max(...(VAL[A[i].s]||[4]))-A[i].h-B.reduce((s,[a,b,o])=>s+(a===i?o+(A[b].sub?1:0):b===i?o+(A[a].sub?1:0):0),0);
  const frag=(k,h)=>{const ids=[];for(let i=0;i<k;i++)ids.push(nA('C',true));
    if(k===6&&h===5){ids.forEach((x,i)=>bond(x,ids[(i+1)%6],i%2?1:2,1));return{att:ids[0],cont:ids[0]}}
    if(h===2*k+1){for(let i=1;i<k;i++)bond(ids[i-1],ids[i]);return{att:ids[0],cont:ids[k-1]}}
    if(k===2&&h===3){bond(ids[0],ids[1],2);return{att:ids[0],cont:ids[0]}}
    throw new Error('Several structures fit C'+k+'H'+h+' — write the atoms out (CH3CH2…) or use SMILES')};
  const walk=(its,prev)=>{let pb=1;const pend=[];
    const apply=id=>{pend.forEach(g=>{for(let c=0;c<g.n;c++)walk(g.g,id)});pend.length=0};
    for(let i=0;i<its.length;i++){const it=its[i],nx=its[i+1];
      if(it.b){pb=it.b;continue}
      if(it.g){if(prev===null)pend.push(it);else for(let c=0;c<it.n;c++)walk(it.g,prev);continue}
      const s=it.sym;
      if(s==='H'){if(prev===null)lead+=it.n;else A[prev].h+=it.n;continue}
      if(s==='C'&&it.n>1){if(!nx||nx.sym!=='H')throw new Error('C'+it.n+' needs its H count, e.g. C'+it.n+'H'+(2*it.n+2));
        const f=frag(it.n,nx.n);i++;if(prev!==null)bond(prev,f.att,pb);pb=1;apply(f.att);prev=f.cont;continue}
      if(it.n>1){if(prev===null)throw new Error('Cannot place '+s+it.n);for(let c=0;c<it.n;c++)bond(prev,nA(s,false),pb);pb=1;continue}
      const id=nA(s,false);if(nx&&nx.sym==='H'){A[id].h=nx.n;i++}
      if(lead){A[id].h+=lead;lead=0}
      let adv=true;
      if(s==='O'&&prev!==null&&!A[id].h&&nx&&!nx.b&&A[prev].s==='C'&&free(prev)>=2){A[id].sub=true;bond(prev,id,pb);adv=false}
      else if(prev!==null)bond(prev,id,pb);
      pb=1;apply(id);if(adv)prev=id}
    return prev};
  if(items.length===2&&items[0].sym==='C'&&items[1].sym==='H'&&items[0].n>1&&!items[1].g){const k=items[0].n,h=items[1].n,d=(2*k+2-h)/2;
    if(!Number.isInteger(d)||d<0)throw new Error('Impossible hydrocarbon C'+k+'H'+h);
    const smi=d===0?'C'.repeat(k):d===1&&k>=2?'C=C'+'C'.repeat(k-2):d===2&&k>=2?'C#C'+'C'.repeat(k-2):d===4&&k>=6?'C'.repeat(k-6)+'c1ccccc1':d===7&&k===10?'c1ccc2ccccc2c1':null;
    if(!smi)throw new Error('C'+k+'H'+h+' has several possible structures — use condensed form or SMILES');return parseSmiles(smi)}
  walk(items,null);
  const sum=i=>B.reduce((s,[a,b,o])=>s+(a===i||b===i?o:0),0),need=i=>{const cur=sum(i)+A[i].h,t=(VAL[A[i].s]||[4]).find(x=>x>=cur);return t===undefined?-1:t-cur};
  for(let ch=true;ch;){ch=false;B.forEach(b=>{const[x,y]=b;if(A[x].fill||A[y].fill||b[2]>=3)return;if(need(x)>0&&need(y)>0){b[2]++;ch=true}})}
  const q=A.map(()=>0);
  A.forEach((a,i)=>{if(a.s!=='N'||a.fill||need(i)!==0)return;const os=B.filter(([x,y])=>(x===i&&A[y].s==='O'&&need(y)>0)||(y===i&&A[x].s==='O'&&need(x)>0));
    if(os.length>=2){os[0][2]=2;q[i]=1;const o2=os[1][0]===i?os[1][1]:os[1][0];q[o2]=-1}});
  A.forEach((a,i)=>{if(!a.fill&&need(i)!==0&&!q[i])throw new Error('Valence of '+a.s+' is not satisfied — check the formula')});
  const atoms=A.map((a,i)=>({z:ZZ(a.s),q:q[i],x:0,y:0,z3:0})),bonds=B.map(b=>[b[0],b[1],b[2],b[3]]);
  A.forEach((a,i)=>{const nh=a.fill?Math.max(0,Math.max(...VAL[a.s])-sum(i)):a.h;for(let h=0;h<nh;h++){atoms.push({z:1,q:0,x:0,y:0,z3:0});bonds.push([i,atoms.length-1,1,0])}});
  const hh=atoms.filter(a=>a.z===1).length;if(hh!==(cmp.H||0))throw new Error('Hydrogen count mismatch: formula has '+(cmp.H||0)+', structure has '+hh);
  return{atoms,bonds}}
function resolve(raw){
  let s=(raw||'').trim();if(!s)return{err:'Type a formula (H2SO4, CH3COOH, C2H5OH…) or a SMILES string'};
  if(/^smiles:/i.test(s))return parseSmiles(s.replace(/^smiles:/i,'').trim());
  s=s.replace(/[₀-₉]/g,d=>SUB.indexOf(d)).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g,m=>'^'+[...m].map(d=>SUP.indexOf(d)).join('')).replace(/⁺/g,'+').replace(/[⁻−–]/g,'-');
  if(/[#@\/\\]|\[/.test(s))return parseSmiles(s);
  try{
    const{body,q}=splitCharge(s.replace(/\s+(?=[A-Za-z(])/g,'')),items=lex(body.replace(/\s/g,'')),cmp=comp(items),els=Object.keys(cmp);
    if(items.length===1&&items[0].sym&&items[0].n===1)return{atoms:[{z:ZZ(items[0].sym),q,x:0,y:0,z3:0}],bonds:[]};
    const hasM=els.some(k=>MET(ZZ(k))),nh4=/^\(?NH4\)?\d*/.test(body)&&els.length>2;
    if(!q&&(hasM||nh4))return ionic(cmp,body);
    if(!q&&cmp.C&&cmp.H){try{return organic(items,cmp)}catch(e){try{return lewis(cmp,q)}catch(e2){throw e}}}
    return lewis(cmp,q)
  }catch(e){const r=parseSmiles(s);return r.atoms?r:{err:e.message}}}

/* ── IUPAC names: SymSpell-style segmentation (edit-distance DP over a morpheme lexicon) → SMILES ── */
function dl(a,b,mx){const la=a.length,lb=b.length;if(Math.abs(la-lb)>mx)return mx+1;
  let p2=null,p1=Array.from({length:lb+1},(_,j)=>j);
  for(let i=1;i<=la;i++){const cur=[i];let mn=i;
    for(let j=1;j<=lb;j++){let v=Math.min(p1[j]+1,cur[j-1]+1,p1[j-1]+(a[i-1]===b[j-1]?0:1));
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])v=Math.min(v,p2[j-2]+1);cur[j]=v;if(v<mn)mn=v}
    if(mn>mx)return mx+1;p2=p1;p1=cur}
  return p1[lb]}
const STEM='meth eth prop but pent hex hept oct non dec undec dodec tridec tetradec pentadec hexadec heptadec octadec nonadec eicos'.split(' ');
const nrm=s=>s.replace(/ph/g,'f').replace(/y/g,'i').replace(/ck/g,'k').replace(/([^aeiou])\1+/g,'$1');
const LEX=[],LX=(s,t)=>LEX.push({s,ns:nrm(s),t});
STEM.forEach((s,i)=>LX(s,{k:'stem',n:i+1}));STEM.slice(0,10).forEach((s,i)=>LX(s+'yl',{k:'sub',alk:i+1}));LX('amyl',{k:'sub',alk:5});
LX('buta',{k:'stem',n:4,a:1});[['penta',5],['hexa',6],['hepta',7],['octa',8],['nona',9],['deca',10]].forEach(([s,n])=>LX(s,{k:'mult',n,st:1}));
[['di',2],['tri',3],['tetra',4]].forEach(([s,n])=>LX(s,{k:'mult',n}));
Object.entries({fluoro:'F',chloro:'Cl',bromo:'Br',iodo:'I',hydroxy:'O',amino:'N',nitro:'[N+](=O)[O-]',oxo:'=O',cyano:'C#N',mercapto:'S',phenyl:'c9ccccc9',vinyl:'C=C',allyl:'CC=C',benzyl:'Cc9ccccc9',methoxy:'OC',ethoxy:'OCC',propoxy:'OCCC',butoxy:'OCCCC',formyl:'C=O'}).forEach(([s,v])=>LX(s,{k:'sub',s:v}));
['iso','neo','sec','tert'].forEach(s=>LX(s,{k:'pre',v:s}));LX('cyclo',{k:'cyclo'});LX('n',{k:'nn'});
['ane','ene','yne','an','en','yn'].forEach(s=>LX(s,{k:'sat',v:s[0]==='a'?'ane':s[0]==='e'?'ene':'yne'}));
['ol','al','one','oicacid','amine','amide','nitrile','thiol','oate'].forEach(s=>LX(s,{k:'suf',v:s}));
[['benzene',''],['toluene','C'],['phenol','O'],['aniline','N'],['benzoicacid','C(=O)O'],['benzaldehyde','C=O'],['anisole','OC'],['styrene','C=C'],['benzonitrile','C#N']].forEach(([s,b])=>LX(s,{k:'ring',base:b}));
['alcohol','ether','ketone','chloride','bromide','fluoride','iodide'].forEach(s=>LX(s,{k:'word',v:s}));
[['formate',1],['acetate',2],['propionate',3],['butyrate',4],['valerate',5],['caproate',6]].forEach(([s,n])=>LX(s,{k:'acid',n}));LX('pivalate',{k:'acid',n:5,pre:'neo'});
const TRIV={'acetone':'smiles:CC(=O)C','acetic acid':'CH3COOH','formic acid':'HCOOH','acetaldehyde':'CH3CHO','formaldehyde':'CH2O','acetylene':'C2H2','ethylene':'C2H4','propylene':'CH3CH=CH2','urea':'NH2CONH2','glycine':'NH2CH2COOH','glycerol':'smiles:OCC(O)CO','ethylene glycol':'smiles:OCCO','chloroform':'CHCl3','carbon tetrachloride':'CCl4','glucose':'smiles:OCC(O)C(O)C(O)C(O)C=O','water':'H2O','ammonia':'NH3','hydrogen peroxide':'H2O2','ozone':'O3','sulfuric acid':'H2SO4','nitric acid':'HNO3','phosphoric acid':'H3PO4','hydrochloric acid':'HCl','carbon dioxide':'CO2','carbon monoxide':'CO','sulfur dioxide':'SO2','sulfur trioxide':'SO3','carbonic acid':'H2CO3','sodium chloride':'NaCl','sodium hydroxide':'NaOH','potassium permanganate':'KMnO4','potassium dichromate':'K2Cr2O7','calcium carbonate':'CaCO3','ammonium nitrate':'NH4NO3','iron(III) oxide':'Fe2O3','ferric chloride':'FeCl3','isoprene':'smiles:C=CC(C)=C','isooctane':'smiles:CC(C)CC(C)(C)C','cumene':'smiles:CC(C)c1ccccc1','p-cymene':'smiles:Cc1ccc(C(C)C)cc1','pivalic acid':'smiles:CC(C)(C)C(=O)O','isobutyric acid':'smiles:CC(C)C(=O)O','isovaleric acid':'smiles:CC(C)CC(=O)O','propionic acid':'smiles:CCC(=O)O','butyric acid':'smiles:CCCC(=O)O','isobutyraldehyde':'smiles:CC(C)C=O','neopentyl glycol':'smiles:OCC(C)(C)CO'};
[['methyl','COC(=O)c1ccccc1'],['ethyl','CCOC(=O)c1ccccc1'],['propyl','CCCOC(=O)c1ccccc1'],['isopropyl','CC(C)OC(=O)c1ccccc1'],['butyl','CCCCOC(=O)c1ccccc1'],['isobutyl','CC(C)COC(=O)c1ccccc1'],['tert-butyl','CC(C)(C)OC(=O)c1ccccc1'],['phenyl','O=C(Oc1ccccc1)c1ccccc1']].forEach(([a,s])=>{TRIV[a+' benzoate']='smiles:'+s});
[['form','','formonitrile'],['acet','C','acetonitrile'],['propion','CC','propionitrile'],['butyr','CCC','butyronitrile'],['valer','CCCC','valeronitrile'],['capro','CCCCC','capronitrile'],['isobutyr','CC(C)','isobutyronitrile'],['isovaler','CC(C)C','isovaleronitrile'],['pival','CC(C)(C)','pivalonitrile']].forEach(([s,R,nit])=>{
  [[s+'ic acid','C(=O)O'],[s+'aldehyde','C=O'],[s+'amide','C(N)=O'],[nit,'C#N']].forEach(([k,t])=>{if(!TRIV[k])TRIV[k]='smiles:'+R+t})});
function segment(w,K=6){const nw=nrm(w),L=nw.length,B=Array.from({length:L+1},()=>[]);B[0]=[{cost:0,ed:0,prev:null,e:null}];
  for(let i=1;i<=L;i++){const cand=[];
    for(const e of LEX){const lm=e.ns.length,mx=lm<=2?((e.t.k==='sat'||e.t.k==='suf')?1:0):lm<=5?1:2;
      for(let l=Math.max(1,lm-mx);l<=lm+mx&&l<=i;l++){const j=i-l;if(!B[j].length)continue;
        const sub=nw.slice(j,i),d=dl(sub,e.ns,mx);if(d>mx)continue;
        const add=d+(d&&lm<=2?.8*d:0)+(e.t.k==='nn'&&j>0?9:0)+(d&&sub[0]!==e.ns[0]?.5:0)+.35;
        B[j].forEach((p,pi)=>cand.push({cost:p.cost+add,ed:p.ed+d,prev:[j,pi],e}))}}
    cand.sort((x,y)=>x.cost-y.cost);B[i]=cand.slice(0,K)}
  return B[L].map(f=>{const out=[];let cur=f;while(cur.prev){out.unshift(cur.e);cur=B[cur.prev[0]][cur.prev[1]]}return{toks:out,edits:f.ed,cost:f.cost}})}
const att=(R,X)=>R.replace(/^(\[[^\]]+\]|Cl|Br|[A-Za-z])\d*/,m=>m+'('+X+')');
function alk(n,p){const c=k=>'C'.repeat(Math.max(0,k));
  if(p==='iso'&&n>=3)return c(n-3)+'C(C)C';if(p==='neo'&&n>=5)return c(n-4)+'C(C)(C)C';
  if(p==='sec'&&n>=4)return 'C(C)'+c(n-2);if(p==='tert'&&n>=4)return 'C(C)(C)'+c(n-3);
  if(p)throw new Error(p+'-'+STEM[n-1]+'yl is not a valid group');return c(n)}
function acyl(n,p){
  if(p==='iso'&&n>=4)return alk(n-1,'iso');
  if(p==='neo'&&n===5)return 'C(C)(C)C';if(p==='neo'&&n>=6)return alk(n-1,'neo');
  throw new Error(p+'-'+STEM[n-1]+'… is not a valid name')}
function Rs(w){let m=1,p=null;const out=[];
  w.forEach(t=>{if(t.k==='mult')m=t.n;else if(t.k==='pre')p=t.v;else if(t.k==='nn'||t.k==='wb'){}
    else if(t.k==='sub'){if(p&&!t.alk)throw new Error('"'+p+'" must be followed by an alkyl name');const r=t.alk?alk(t.alk,p):t.s;p=null;for(let i=0;i<m;i++)out.push(r);m=1}
    else throw new Error('Unexpected "'+(t.str||t.k)+'" in a group name')});return out}
function chain(tk,estR){
  let ph=0,Lc=[],M=1,pre=null,n=0,cyc=false,ring=false,base='',preS=null;const sub=[],uns=[],suf=[];
  for(let q=0;q<tk.length;q++){const t=tk[q];
    if(t.k==='loc'){Lc=t.v;continue}if(t.k==='nn'||t.k==='wb')continue;
    if(t.k==='pre'){pre=t.v;continue}if(t.k==='cyclo'){cyc=true;continue}
    if(t.k==='acid'){n=t.n;ph=1;preS=t.pre||pre;pre=null;suf.push({v:'oate',l:[],M:1});continue}
    if(t.k==='ring'){ring=true;base=t.base;ph=1;continue}
    if(ph===0){
      if(t.k==='mult'){const nx=tk.slice(q+1).find(x=>x.k!=='loc'&&x.k!=='wb');
        if(t.st&&nx&&(nx.k==='mult'||nx.k==='sat')){n=t.n;ph=1;preS=pre;pre=null}else M=t.n;continue}
      if(t.k==='stem'){n=t.n;ph=1;preS=pre;pre=null;continue}
      if(t.k==='suf'){suf.push({v:t.v,l:Lc,M});Lc=[];M=1;ph=1;continue}
      if(t.k==='sub'){if(pre&&!t.alk)throw new Error('"'+pre+'" must be followed by an alkyl name');const r=t.alk?alk(t.alk,pre):t.s;pre=null;
        const cnt=M>1?M:(Lc.length||1);if(Lc.length&&Lc.length!==cnt)throw new Error('The number of locants does not match "'+(t.str||'the group')+'"');
        for(let i=0;i<cnt;i++)sub.push({r,l:Lc[i]});Lc=[];M=1;continue}
      throw new Error('Unexpected "'+(t.str||t.k)+'"')}
    if(t.k==='mult'){M=t.n;continue}
    if(t.k==='sat'){if(t.v==='ane'){uns.push({v:'ane',l:[],M:1});continue}uns.push({v:t.v,l:Lc,M});Lc=[];M=1;continue}
    if(t.k==='suf'){suf.push({v:t.v,l:Lc,M});Lc=[];M=1;continue}
    throw new Error('Unexpected "'+(t.str||t.k)+'" after the parent chain')}
  if(!n&&!ring){const am=suf.find(s=>s.v==='amine');
    if(am&&sub.length){const R=sub.map(s=>s.r);return 'N'+R.slice(0,-1).map(r=>'('+r+')').join('')+R[R.length-1]}
    throw new Error('No parent chain found — is the name complete?')}
  if(!ring&&!cyc&&!uns.length&&!suf.length&&!sub.length&&tk.filter(x=>x.k!=='wb'&&x.k!=='nn'&&x.k!=='loc').length===1)throw new Error('"'+((tk.find(x=>x.k==='stem')||{}).str||'that')+'" is only a stem — add -ane, -ene, -yne or a group such as -ol');
  let R2=estR;const oate=suf.find(s=>s.v==='oate');
  if(oate&&!R2){const k=sub.findIndex(s=>s.l===undefined);if(k<0)throw new Error('An ester needs an alkyl group, e.g. ethyl ethanoate');R2=sub.splice(k,1)[0].r}
  if(preS){
    if(ring||cyc||sub.length)throw new Error(preS+'- cannot be combined with ring or substituent names here');
    const u=uns.find(x=>x.v!=='ane'),s0=suf.length===1&&!suf[0].l.length?suf[0].v:null,nm=preS+'-'+STEM[n-1];
    if(!suf.length&&!u){if(preS==='iso'&&n>=4)return 'CC(C)'+'C'.repeat(n-3);if(preS==='neo'&&n>=5)return 'CC(C)(C)'+'C'.repeat(n-4);throw new Error(nm+'ane is not a valid name')}
    if(!suf.length&&u&&u.v==='ene'){if(preS==='iso'&&n===4)return 'C=C(C)C';throw new Error(nm+'ene is ambiguous — give the double-bond position, e.g. 2-methylbut-2-ene')}
    if(s0==='ol'||s0==='amine'||s0==='thiol')return att(alk(n,preS),{ol:'O',amine:'N',thiol:'S'}[s0]);
    if(s0==='al'||s0==='oicacid'||s0==='nitrile'||s0==='amide'||s0==='oate')return att(acyl(n,preS),{al:'C=O',oicacid:'C(=O)O',nitrile:'C#N',amide:'C(=O)N',oate:'C(=O)O'+(R2||'')}[s0]);
    throw new Error(nm+'… with a position number or this ending isn\'t supported — drop the number (e.g. isopentanol) or use the systematic name, e.g. 3-methylbutan-1-ol')}
  const N=ring?6:n,cy=cyc&&!ring;if(cy&&N<3)throw new Error('A ring needs at least 3 carbons');
  const at=Array.from({length:N+1},()=>[]),ord=Array(N+1).fill(1);
  const chk=p=>{if(!(p>=1&&p<=N))throw new Error('Locant '+p+' is outside '+(ring||cy?'the ring':'the chain')+' (1–'+N+')');return p};
  uns.forEach(u=>{if(u.v==='ane')return;const cnt=Math.max(u.M,u.l.length,1);
    if(u.M>1&&u.l.length&&u.l.length!==u.M)throw new Error('Locants do not match the multiplier');
    (u.l.length?u.l:Array.from({length:cnt},(_,i)=>1+2*i)).forEach(p=>{chk(p);if(!cy&&p>=N)throw new Error('A multiple bond at '+p+' needs a carbon '+(p+1));ord[p]=u.v==='ene'?2:3})});
  const TERM={al:['=O'],oicacid:['=O','O'],amide:['=O','N'],nitrile:['#N'],oate:['=O','O'+(R2||'')]};
  suf.forEach(s=>{const cnt=Math.max(s.M,s.l.length,1);
    if(TERM[s.v]){(s.l.length?s.l:cnt>1?[1,N]:[1]).forEach(p=>{if(p!==1&&p!==N)throw new Error('"'+s.v+'" groups can only sit at the ends of a chain');TERM[s.v].forEach(x=>at[chk(p)].push(x))})}
    else{const g={ol:'O',one:'=O',amine:'N',thiol:'S'}[s.v],d0=s.v==='one'&&N>=3&&!cy?2:1;(s.l.length?s.l:Array.from({length:cnt},(_,i)=>d0+i)).forEach(p=>at[chk(p)].push(g))}});
  if(ring&&base)at[1].push(base);
  const st0=Math.min(N,(at[1].length>0)?2:(N>=3&&!ring&&!cy?2:1));
  const wt=x=>x[0]==='='?2:x[0]==='#'?3:1,cap=p=>ring?1-at[p].length:4-((cy)?2:(p>1&&p<N?2:1))-(p>1&&ord[p-1]>1?ord[p-1]-1:0)-(p<N&&ord[p]>1?ord[p]-1:0)-at[p].reduce((s,x)=>s+wt(x),0);
  sub.filter(s=>s.l!==undefined).forEach(s=>at[chk(s.l)].push(s.r));
  sub.filter(s=>s.l===undefined).forEach(s=>{let p=-1;for(let k=0;k<N;k++){const q=(st0-1+k)%N+1;if(cap(q)>=1){p=q;break}}if(p<0)throw new Error('There is no room for all those groups');at[p].push(s.r)});
  let out='';for(let p=1;p<=N;p++)out+=(ring?'c':'C')+(((ring||cy)&&(p===1||p===N))?'1':'')+at[p].map(x=>'('+x+')').join('')+(p<N?['','','=','#'][ord[p]]:'');
  return out}
function assemble(toks){
  toks=toks.map((t,i)=>t.k==='sub'&&t.alk&&toks[i+1]&&toks[i+1].k==='sat'&&toks[i+1].v==='ene'?{k:'stem',n:t.alk,str:t.str}:t);
  const wi=toks.findIndex(t=>t.k==='word');
  if(wi>=0){const R=Rs(toks.slice(0,wi)),lw=toks[wi];if(!R.length)throw new Error('Missing alkyl group');
    if(lw.v==='alcohol')return att(R[0],'O');if(lw.v==='ether')return att(R[0],'O'+(R[1]||R[0]));if(lw.v==='ketone')return att(R[0],'C(=O)'+(R[1]||R[0]));
    return att(R[0],{chloride:'Cl',bromide:'Br',fluoride:'F',iodide:'I'}[lw.v])}
  const wb=toks.findIndex(t=>t.k==='wb');
  if(wb>0&&toks.slice(wb).some(t=>t.k==='acid'||(t.k==='suf'&&t.v==='oate')))return chain(toks.slice(wb+1),Rs(toks.slice(0,wb))[0]);
  return chain(toks)}
const showName=t=>{const o=[];t.forEach((x,i)=>{o.push(x.k==='wb'?' ':x.k==='loc'?'-'+x.v.join(',')+'-':x.k==='nn'||(x.k==='pre'&&(x.v==='sec'||x.v==='tert'))?x.str+'-':x.k==='sat'&&x.str.length===2&&!/^[aeiou]/.test((t.slice(i+1).find(y=>y.k!=='loc')||{}).str||'')?x.v:x.str);
  if(x.k==='stem'&&!x.a){const nx=t.slice(i+1).find(y=>y.k!=='loc');if(nx&&nx.k==='suf'&&nx.v!=='oate')o.push('an')}});
  return o.join('').replace(/-+/g,'-').replace(/^-|-$/g,'').replace(/ -|- /g,' ').replace(/(oic)acid/g,'$1 acid')};
const GST='meth|eth|prop|but|pent|hex|hept|oct|non|dec',
 NEST=new RegExp('(?:\\d-(?:di|tri|tetra)?(?:methyl|ethyl|propyl|butyl|phenyl)|(?:\\d-)?(?:di|tri|tetra)?(?:fluoro|chloro|bromo|iodo|hydroxy|amino|nitro|oxo|cyano|methoxy|ethoxy))(?:'+GST+')yl(?!ene)');
function prepName(x){
  const nS=w=>STEM.indexOf(w)+1,rs=k=>STEM[k-1]+'yl',rx=p=>new RegExp('\\(?'+p+'\\)?','g');
  x=x.replace(/(^|[\s(,-])([tsi])-(?=[a-z]{3})/g,(m,a,c)=>a+{t:'tert',s:'sec',i:'iso'}[c]+'-').replace(/\btertiary\b[\s-]*/g,'tert-').replace(/\bsecondary\b[\s-]*/g,'sec-').replace(/\bnormal\b[\s-]*/g,'n-');
  x=x.replace(rx('2-methyl('+GST+')an-2-yl'),(m,a)=>{const n=nS(a);return n>=3&&n<=9?'tert-'+rs(n+1):m})
   .replace(rx('('+GST+')an-2-yl'),(m,a)=>{const n=nS(a);return n===3?'isopropyl':n>=4?'sec-'+rs(n):m})
   .replace(rx('(\\d+),(\\d+)-dimethyl('+GST+')yl'),(m,a,b,c)=>{const n=nS(c),k=+a;if(a!==b)return m;return k===1&&n>=2&&n<=8?'tert-'+rs(n+2):k===n-1&&n>=3&&n<=8?'neo'+rs(n+2):m})
   .replace(rx('(\\d+)-methyl('+GST+')yl'),(m,l,a)=>{const n=nS(a),k=+l;return k===n-1&&n>=2&&n<=9?'iso'+rs(n+1):k===1&&n>=3&&n<=9?'sec-'+rs(n+1):m});
  if(/^(?:(?:iso|neo|sec|tert|n)-?)?(?:meth|eth|prop|but|pent|hex|hept|oct|non|dec)yl$|^(?:phenyl|benzyl|vinyl|allyl)$/.test(x.trim().replace(/\s+/g,'')))throw new Error('"'+x.trim()+'" is a group, not a molecule \u2014 say what it is attached to, e.g. "'+x.trim()+' alcohol" or "'+x.trim()+' chloride"');
  if(NEST.test(x))throw new Error('Nested substituent names such as (2-chloroethyl) are not supported yet — use iso-, sec-, tert- or neo- groups, or type the SMILES');
  if(/\d-yl(?![a-z])|-ylidene/.test(x))throw new Error('Substituent names like pentan-3-yl are not supported — use iso-, sec-, tert- or neo- groups');
  return x}
function fromName(raw){
  let s0;try{s0=prepName((raw||'').toLowerCase())}catch(e){return{err:e.message}}
  const s=s0.replace(/[()\[\]]/g,'').replace(/(\w)\s+acid\b/g,'$1acid').replace(/\s+/g,' ').trim();
  if(!s)return{err:'Type a name'};
  let tv=null;
  if(!/\d/.test(s)){const nk=nrm(s.replace(/[^a-z]/g,''));let bd=99;
    Object.keys(TRIV).forEach(name=>{const nt=nrm(name.toLowerCase().replace(/[^a-z]/g,'')),thr=Math.max(1,Math.round(nt.length*.18)),d=dl(nk,nt,thr);if(d<=thr&&d<bd&&(d===0||(nk[0]===nt[0]&&/^(iso|neo)/.test(nk)===/^(iso|neo)/.test(nt)))){bd=d;tv={name,d}}})}
  let sys=null,err='';
  try{const parts=[];s.split(' ').filter(Boolean).forEach((w,wi)=>{if(wi)parts.push({k:'wb'});
      (w.match(/\d+(?:,\d+)*|[a-z]+/g)||[]).forEach(p=>{if(/^\d/.test(p)){parts.push({k:'loc',v:p.split(',').map(Number)});return}
        const cs=segment(p);if(!cs.length)throw new Error('Could not recognise "'+p+'"');parts.push({k:'seg',c:cs})})});
    const attempt=sel=>{const toks=[];let edits=0;parts.forEach((p,i)=>{if(p.k==='seg'){const r=p.c[sel[i]||0];edits+=r.edits;r.toks.forEach(e=>toks.push({...e.t,str:e.s}))}else toks.push(p.k==='loc'?{k:'loc',v:p.v}:{k:'wb'})});
      return{smiles:assemble(toks),name:showName(toks),edits}};
    const tries=[{extra:0,sel:{}}];parts.forEach((p,i)=>{if(p.k==='seg')for(let q=1;q<p.c.length;q++)tries.push({extra:p.c[q].cost-p.c[0].cost,sel:{[i]:q}})});
    tries.sort((x,y)=>x.extra-y.extra);
    const eds=sel=>parts.reduce((a,p,i)=>a+(p.k==='seg'?p.c[sel[i]||0].edits:0),0),cap=Math.max(1,Math.floor(s.replace(/[^a-z]/g,'').length/4));let e0=null;
    for(const t of tries){const ed=eds(t.sel);if(ed>cap||(e0===0&&ed>0))continue;
      try{sys=attempt(t.sel);break}catch(e){if(!err)err=e.message;if(e0===null&&/not a valid|ambiguous/.test(e.message))e0=ed}}
    if(!sys&&!err)err='Could not recognise "'+s+'" as a name';}catch(e){err=e.message}
  if(tv&&(tv.d===0||!sys||tv.d<sys.edits))return{src:TRIV[tv.name],name:tv.name,note:'Interpreted as '+tv.name+(tv.d?' (spelling corrected)':'')};
  if(sys)return{src:'smiles:'+sys.smiles,name:sys.name,note:'Interpreted as '+sys.name+(sys.edits?' (spelling corrected)':'')};
  return{err}}

/* ── isomer counting: valence-conserving bond-exchange search + exact canonical form ── */
const HV={C:4,N:3,O:2,S:2,F:1,Cl:1,Br:1,I:1};
function refine(b,col){let k=new Set(col).size;
  for(;;){const sig=col.map((c,i)=>c+'|'+b[i].map((o,j)=>o?o+':'+col[j]:'').filter(Boolean).sort().join(','));
    const u=[...new Set(sig)].sort((x,y)=>x<y?-1:1);col=sig.map(s=>u.indexOf(s));if(u.length===k)return col;k=u.length}}
function canon(b,el){const es=[...new Set(el)].sort();
  const go=c0=>{const c=refine(b,c0),cnt={};c.forEach(x=>cnt[x]=(cnt[x]||0)+1);
    const tie=Object.keys(cnt).filter(x=>cnt[x]>1).map(Number).sort((x,y)=>x-y)[0];
    if(tie===undefined){const o=c.map((x,i)=>[x,i]).sort((x,y)=>x[0]-y[0]).map(x=>x[1]);return o.map(i=>el[i]).join('')+'|'+o.map(i=>o.map(j=>b[i][j]).join('')).join('/')}
    let best=null;c.forEach((x,v)=>{if(x!==tie)return;const nc=c.map(y=>y*2+1);nc[v]=tie*2;const r=go(nc);if(best===null||r<best)best=r});return best};
  return go(el.map(e=>es.indexOf(e)))}
function isomers(atoms,bonds){
  const hv=atoms.map((a,i)=>i).filter(i=>atoms[i].z>1),el=hv.map(i=>SYM[atoms[i].z]),n=el.length;
  if(atoms.some(a=>a.q)||!n||el.some(e=>!HV[e])||!el.includes('C'))return{err:'Isomer counting works on neutral organic formulas (C, H, N, O, S, halogens).'};
  if(n>9)return{err:'Isomer counting is limited to 9 non-hydrogen atoms.'};
  const ix=new Map(hv.map((v,k)=>[v,k])),b0=Array.from({length:n},()=>Array(n).fill(0));
  bonds.forEach(([x,y,o])=>{if(ix.has(x)&&ix.has(y))b0[ix.get(x)][ix.get(y)]=b0[ix.get(y)][ix.get(x)]=o});
  const Hc=(b,i)=>HV[el[i]]-b[i].reduce((s,x)=>s+x,0);if(b0.some((_,i)=>Hc(b0,i)<0))return{err:'Unusual valence — cannot enumerate isomers.'};
  const nE=b=>{let e=0;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(b[i][j])e++;return e};
  const conn=b=>{const s=new Set([0]),st=[0];while(st.length){const u=st.pop();for(let v=0;v<n;v++)if(b[u][v]&&!s.has(v)){s.add(v);st.push(v)}}return s.size===n};
  const ringAt=b=>{const rm=new Set();let ch=true;while(ch){ch=false;for(let i=0;i<n;i++)if(!rm.has(i)){let d=0;for(let j=0;j<n;j++)if(b[i][j]&&!rm.has(j))d++;if(d<=1){rm.add(i);ch=true}}}return[...Array(n).keys()].filter(i=>!rm.has(i))};
  const good=b=>{if(nE(b)-n+1>1)return false;
    for(let i=0;i<n;i++){if(el[i]==='C'&&b[i].filter(x=>x===2).length>1)return false;
      if(el[i]==='O'){for(let j=0;j<n;j++)if(b[i][j]&&el[j]==='O')return false;
        if(Hc(b,i)>0)for(let j=0;j<n;j++)if(b[i][j]&&el[j]==='C'&&b[j].some((x,k)=>x===2&&el[k]==='C'))return false}}
    const ra=nE(b)-n+1===1?ringAt(b):[];if(ra.length&&ra.length<8)for(const i of ra)for(const j of ra)if(i<j&&b[i][j]===3)return false;return true};
  const seen=new Map(),q=[],add=b=>{const k=canon(b,el);if(!seen.has(k)){seen.set(k,b);q.push(b)}};
  add(b0);const t0=Date.now();let capped=false;
  for(let qi=0;qi<q.length;qi++){if(Date.now()-t0>6000){capped=true;break}const b=q[qi];
    for(let c=0;c<n;c++)for(let d=c+1;d<n;d++){if(!b[c][d])continue;
      for(let a=0;a<n;a++)for(let e=a+1;e<n;e++){if((a===c&&e===d)||b[a][e]>=3)continue;
        const nb=b.map(r=>r.slice());nb[a][e]++;nb[e][a]++;nb[c][d]--;nb[d][c]--;
        if(Hc(nb,a)<0||Hc(nb,e)<0||Hc(nb,c)<0||Hc(nb,d)<0||!conn(nb)||nE(nb)-n+1>2)continue;add(nb)}}}
  const es0=[...new Set(el)].sort(),pr=['carboxylic acid','ester','amide','nitrile','aldehyde','ketone','alcohol','amine','ether','haloalkane','alkyne','alkene'];
  const describe=b=>{const nb=i=>b[i].map((o,j)=>o?[j,o]:null).filter(Boolean),g=new Set();
    for(let i=0;i<n;i++){const N=nb(i);
      if(el[i]==='C'){if(N.some(([j,o])=>o===2&&el[j]==='O')){const sO=N.filter(([j,o])=>o===1&&el[j]==='O'),sN=N.some(([j,o])=>o===1&&el[j]==='N');
          g.add(sO.some(([j])=>Hc(b,j)>0)?'carboxylic acid':sO.length?'ester':sN?'amide':Hc(b,i)>0?'aldehyde':'ketone')}
        if(N.some(([j,o])=>o===3&&el[j]==='N'))g.add('nitrile');if(N.some(([j,o])=>o===3&&el[j]==='C'))g.add('alkyne');if(N.some(([j,o])=>o===2&&el[j]==='C'))g.add('alkene')}
      else if(el[i]==='O'&&N.length===1&&Hc(b,i)>0&&el[N[0][0]]==='C'&&N[0][1]===1)g.add('alcohol');
      else if(el[i]==='O'&&N.length===2&&N.every(([j,o])=>o===1&&el[j]==='C'))g.add('ether');
      else if(el[i]==='N'&&N.some(([j,o])=>el[j]==='C'&&o===1))g.add('amine');
      else if(HV[el[i]]===1)g.add('haloalkane')}
    const rings=nE(b)-n+1,cs=[...Array(n).keys()].filter(i=>el[i]==='C'),sm=cs.map(i=>cs.map(j=>b[i][j]?1:0));
    const col=refine(b,el.map(e=>es0.indexOf(e))),ra=rings===1?ringAt(b):[];let ctr=0,ez=0;
    for(let i=0;i<n;i++){if(el[i]!=='C')continue;const N=nb(i),h=Hc(b,i);
      if(N.every(([,o])=>o===1)&&N.length+h===4&&h<=1&&new Set(N.map(([j])=>col[j])).size===N.length)ctr++;
      for(let j=i+1;j<n;j++)if(b[i][j]===2&&el[j]==='C'&&!(ra.includes(i)&&ra.includes(j)&&ra.length<8)){
        const end=x=>{const o=nb(x).filter(([y])=>y!==(x===i?j:i));return(o.length===2&&col[o[0][0]]!==col[o[1][0]])||(o.length===1&&Hc(b,x)===1)};if(end(i)&&end(j))ez++}}
    return{cls:pr.find(x=>g.has(x))||'alkane',ring:rings===1,skel:canon(sm,cs.map(()=>'C')),ctr,ez}};
  const ref=describe(b0),list=[...seen.values()].filter(b=>b===b0||good(b)).map(describe);
  const rel={chain:0,position:0,functional:0,ring:0},cl=new Map();
  list.forEach(d=>{const k=d.cls==='alkane'&&d.ring?'cycloalkane':d.cls+(d.ring&&d.cls!=='alkane'?' (cyclic)':'');cl.set(k,(cl.get(k)||0)+1)});
  let selfSeen=false;list.forEach(d=>{if(!selfSeen&&d.cls===ref.cls&&d.ring===ref.ring&&d.skel===ref.skel&&d.ctr===ref.ctr&&d.ez===ref.ez){selfSeen=true;return}
    rel[d.ring!==ref.ring?'ring':d.cls!==ref.cls?'functional':d.skel!==ref.skel?'chain':'position']++});
  return{total:list.length,stereo:list.reduce((s,d)=>s+Math.pow(2,d.ctr+d.ez),0),classes:[...cl.entries()].sort((a,b)=>b[1]-a[1]),rel,chiral:list.filter(d=>d.ctr).length,geom:list.filter(d=>d.ez).length,capped}}
const api={analyze,formula,fmtOS,SYM,parseSmiles,embed3D,valid3D,resolve,splitCharge,EN,fromName,isomers};
g.Chem3DCore=api;
})(typeof window!=='undefined'?window:globalThis);

export default (typeof window!=="undefined"?window:globalThis).Chem3DCore;
