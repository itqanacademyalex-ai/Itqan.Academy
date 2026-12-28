import { BANKS, onlineTopics, TOPIC_LABEL, bankDeck, genTopic, ROUND_SECONDS, loadBanks, banksReady } from './quiz-data.js';
import { Net, serverURL } from './net.js';
import { L, pickL, t, getLang, setLang, applyStatic } from './i18n.js';
import { qrMatrix } from './qr.js';
/* v2 render layer (visual only): active only with ?rv=2, absent = the renderer that ships today */
let R2=null;try{if(new URLSearchParams(location.search).get('rv')==='2')import('./render2.js').then(m=>{R2=m;try{R2.init()}catch(e){}}).catch(()=>{R2=null})}catch(e){}

/* base direction from the first strong character: the right rule for one mixed line,
   and it does not depend on which language the interface is in */
const dirOfText=t=>{const m=String(t).match(/[A-Za-z\u0590-\u08FF]/);return m&&/[\u0590-\u08FF]/.test(m[0])?'rtl':'ltr'};
const FONT='Tahoma,"Segoe UI","Noto Naskh Arabic","Geeza Pro","Segoe UI Emoji","Noto Color Emoji","Apple Color Emoji",Arial,sans-serif';
const $=id=>document.getElementById(id),cv=$('cv'),g=cv.getContext('2d'),CW=900,CH=360,cl=(v,a,b)=>Math.max(a,Math.min(b,v));cv.width=CW;cv.height=CH;

/* ===== عدّادات اللوحة =====
   الخادم هو اللي بيعد؛ هنا بنبعت حدث واحد لكل فتحة صفحة وكل ماتش بيبدأ (محلي).
   الأونلاين بيتحسب على الخادم نفسه لما الماتش يبدأ، فمفيش عدّ مزدوج. */
function statVid(){
  let v='';try{v=localStorage.getItem('itqan_qz_vid')||''}catch(e){}
  if(!v){v=Math.random().toString(36).slice(2,10)+Date.now().toString(36);try{localStorage.setItem('itqan_qz_vid',v)}catch(e){}}
  return v;
}
function statPing(path,body){
  try{
    fetch(serverURL()+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{}),cache:'no-store',keepalive:true}).catch(function(){});
  }catch(e){}
}
const R=(a,b)=>a+Math.floor(Math.random()*(b-a+1)),shf=a=>{for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a},gcd=(a,b)=>b?gcd(b,a%b):a,pick=a=>a[Math.random()*a.length|0];
let dragAim=null,ballScr=null,lastShotType='',msgCol='#ffd84a',lastPick=-1,online=false,me=0,net=null,roomCode='',lastCfg=null,host=false,myReady=false,peerReady=false,onlineLeft=240,peerOn=true,matchStatus='',
    curOrder=null,curAnswered=false,pendingRes=null,pendingScore=null,lobbyMode=false,
    lastKeeper=0,onlineStatus='';
let htT=0;
let half=1,halfLen=120,halfDone=false,offPitch=0,koT=0,koTeam=0,halfT=0,halfSwapped=false;
/* ضربة البداية: اتنين من الفريق اللي بيبدأ واقفين في دايرة النص، واحد بيلعبها للتاني */
let koA=2,koB=3,koPass=0,koFrom=[[.5,.5],[.5,.5]],msgY=0;
let st='menu',nm=['Player 1','Player 2'],score=[0,0],poss=-1,bx=.5,bF=.5,bTo=.5,bT=1,cur,opts=[[],[]],done=false,qT=0,nextQ=0,timeLeft=240,goalsTo=3,topic='mix',msg='',msgT=0,cap='',capT=0,talk=true,S={},hold=[0,0],tk=[0,0],BG2=null;
let AC;function bp(f,d,t){try{AC=AC||new AudioContext();const o=AC.createOscillator(),n=AC.createGain();o.type=t||'sine';o.frequency.value=f;n.gain.value=.08;o.connect(n);n.connect(AC.destination);o.start();n.gain.exponentialRampToValueAtTime(.0001,AC.currentTime+d);o.stop(AC.currentTime+d)}catch(e){}}
function roar(d){if(!talk)return;try{AC=AC||new AudioContext();const n=Math.floor(AC.sampleRate*d),b=AC.createBuffer(1,n,AC.sampleRate),a=b.getChannelData(0);for(let i=0;i<n;i++){const x=i/n;a[i]=(Math.random()*2-1)*(x<.15?x/.15:1-(x-.15)/.85)}const s=AC.createBufferSource(),f=AC.createBiquadFilter(),n2=AC.createGain();s.buffer=b;f.type='bandpass';f.frequency.value=900;n2.gain.value=.9;s.connect(f);f.connect(n2);n2.connect(AC.destination);s.start()}catch(e){}}
/* المعلق راجل: بنختار صوت رجالي بالاسم، ولو الجهاز مفيهوش صوت رجالي بنوطّي النبرة */
const MALE_RE=/(male|maged|magid|majid|majed|nizar|tarik|tarek|hazem|ahmed|omar|khalid|hassan|youssef|mohamed|muhammad|daniel|alex|david|fred|george|james|mark|thomas|guy|arthur|oliver|rishi|ravi|matthew|aaron|eddy|reed|رجل|ماجد|نزار|طارق|حازم|أحمد|محمد)/i;
const FEMALE_RE=/(female|samantha|victoria|karen|moira|tessa|fiona|zira|susan|linda|hoda|salma|zariyah|هالة|سلمى|أنثى|امرأة)/i;
function pickMaleVoice(ar){
 let vs=[];try{vs=(window.speechSynthesis&&speechSynthesis.getVoices())||[]}catch(e){}
 const want=ar?/^ar/i:/^en/i, c=vs.filter(v=>want.test(v.lang||''));
 if(!c.length)return {v:null,male:false,any:null,count:0};
 const isMale=v=>MALE_RE.test(v.name||'')&&!FEMALE_RE.test(v.name||'');
 const m=c.find(isMale);
 return {v:m||null,male:!!m,any:c[0],count:c.length};
}
function speak(t,ex,pre){cap=(pre?pre+' ':'')+t;cap=cap1(cap);capT=3.4;if(!talk||!window.speechSynthesis)return;try{speechSynthesis.cancel();
 const ar=getLang()==='ar',pk=pickMaleVoice(ar),v=pk.v||pk.any,base=pk.male?1:.72,e=ex||.6;
 if(ar&&!v)return; /* no Arabic voice on this machine: keep the ticker, skip the speech */
 const mk=(z,r,pt,vol)=>{const u=new SpeechSynthesisUtterance(z);u.lang=ar?'ar-EG':'en-GB';if(v)u.voice=v;u.rate=r;u.pitch=Math.max(.5,Math.min(2,pt*base));u.volume=vol;return u};
 if(pre)speechSynthesis.speak(mk(pre,1.05,Math.min(2,.9+e*.4),1));speechSynthesis.speak(mk(t,.98+e*.1,Math.min(2,.85+e*.22),Math.min(1,.7+e*.15)))}catch(err){}}
window.__qvoice=()=>{const ar=pickMaleVoice(true),en=pickMaleVoice(false);return {ar:{voice:ar.v&&ar.v.name,any:ar.any&&ar.any.name,male:ar.male,count:ar.count},en:{voice:en.v&&en.v.name,any:en.any&&en.any.name,male:en.male,count:en.count}}};
/* ===== صوت الجمهور: نويز بيتولّد في المتصفح (مفيش ملفات صوت خالص) =====
   طبقتين: هدير واطي من المدرجات + همس وناس بتتكلم فوقه، والاتنين بيتحركوا ببطء. */
let ambG=null,ambS=null,ambS2=null,ambG2=null,ambOn=false;const ambBase=.34;
function startAmb(){try{
 if(!talk)return;
 AC=AC||new AudioContext();if(AC.state=='suspended')AC.resume();
 if(ambG)return;
 const sr=AC.sampleRate,n=sr*6;
 const mk=k=>{const b=AC.createBuffer(1,n,sr),a=b.getChannelData(0);let l=0;for(let i=0;i<n;i++){l=l*k+(Math.random()*2-1)*(1-k);a[i]=l*3}return b};
 ambS=AC.createBufferSource();ambS.buffer=mk(.90);ambS.loop=true;
 ambS2=AC.createBufferSource();ambS2.buffer=mk(.55);ambS2.loop=true;
 const f1=AC.createBiquadFilter();f1.type='lowpass';f1.frequency.value=430;
 const f2=AC.createBiquadFilter();f2.type='bandpass';f2.frequency.value=1250;f2.Q.value=.7;
 ambG2=AC.createGain();ambG2.gain.value=.78;
 ambG=AC.createGain();ambG.gain.value=0;
 ambS.connect(f1);f1.connect(ambG);
 ambS2.connect(f2);f2.connect(ambG2);ambG2.connect(ambG);
 ambG.connect(AC.destination);
 const l1=AC.createOscillator(),g1=AC.createGain();l1.frequency.value=.23;g1.gain.value=.03;l1.connect(g1);g1.connect(ambG.gain);
 const l2=AC.createOscillator(),g2=AC.createGain();l2.frequency.value=.07;g2.gain.value=.05;l2.connect(g2);g2.connect(ambG2.gain);
 ambS.start();ambS2.start();l1.start();l2.start();
 ambG.gain.setTargetAtTime(ambBase,AC.currentTime,1.1);
 ambOn=true;window.__qcrowd={level:ambBase,playing:true};
}catch(e){}}
/* فتح الصوت: أول لمسة أو زرار على الشاشة بيفتح الـ AudioContext ويشغّل الجمهور.
   في الأونلاين الماتش بيبدأ من رسالة السيرفر، مش من زرار، فمن غير ده الصوت بيفضل مقفول. */
function audioUnlock(){try{
 if(!talk)return;
 AC=AC||new (window.AudioContext||window.webkitAudioContext)();
 if(AC.state==='suspended')AC.resume();
 if(!ambG&&(st==='play'||st==='shoot'))startAmb();
}catch(e){}}
document.addEventListener('pointerdown',audioUnlock,{passive:true});
document.addEventListener('keydown',audioUnlock);
/* مستوى الجمهور: بيهدى بين الأسئلة، بيعلى مع التوتر، وبيسكت خالص لما الصوت مقفول */
function crowd(l,s){if(!ambG||!ambOn||!talk)return;const t=AC.currentTime;ambG.gain.cancelScheduledValues(t);ambG.gain.setTargetAtTime(l,t,s||.25);window.__qcrowd={level:l,playing:true}}
function swell(l,h){if(!ambG)return;crowd(l,.12);setTimeout(()=>{if(ambG)crowd(ambBase,.9)},h*1000)}
function stopAmb(){if(ambG){ambOn=false;try{ambG.gain.setTargetAtTime(0,AC.currentTime,.3)}catch(e){}
 const z=ambS,z2=ambS2;setTimeout(()=>{try{z.stop()}catch(e){}try{z2.stop()}catch(e){}},1500);
 ambG=null;ambS=null;ambS2=null;window.__qcrowd={level:0,playing:false}}}

function nO(a,ex){const s=new Set([a]);for(const v of shf([a+1,a-1,a+2,a-2,a+10,a-10].concat(ex||[]))){if(s.size>=4)break;if(v>=0&&v!=a)s.add(v)}let d=3;while(s.size<4)s.add(a+d++);return[...s].map(String)}
const N=(q,a,ex)=>({q,ans:String(a),o:nO(a,ex)}),F=(n,d)=>`<bdi dir=ltr>${n}/${d}</bdi>`;
// ===== Question bank (edit / add types here) =====
/*FRAC-BEGIN*/
function frBox(n,d){const t=n+'/'+d;return '<span class="fr" role="img" aria-label="'+t+'" title="'+t+'"><span class="ft" aria-hidden="true">'+n+'</span><span class="fb" aria-hidden="true">'+d+'</span></span>'}
function fmtText(s){const re=/(\d+)\s*\/\s*(\d+)/g;let out='',last=0,m;
 while((m=re.exec(s))){let st=m.index;const after=s[re.lastIndex]||'';
  if(after==='/'||after==='\u2044')continue;
  const before=st>0?s[st-1]:'';
  if(before&&/[\d.,:\u066b]/.test(before))continue;
  if(before&&/[A-Za-z\u0600-\u06ff_]/.test(before))continue;
  let whole=null;const pre=s.slice(0,st),mm=pre.match(/(\d+)[ \u00a0]+$/);
  if(mm&&(mm.index===0||!/[\d.,A-Za-z_]/.test(pre[mm.index-1]))){whole=mm[1];st=mm.index}
  let num=m[1];
  if(st>0&&/[-\u2212]/.test(s[st-1])&&(st<2||/[\s=+\-\u00d7\u00f7(\[]/.test(s[st-2]))){num=s[st-1]+num;st--}
  out+=s.slice(last,st)+(whole?whole+'\u00a0':'')+frBox(num,m[2]);last=re.lastIndex}
 return out+s.slice(last)}
function fmt(h){if(!h)return '';let out='',i=0;while(i<h.length){const c=h[i];
  if(c==='<'){const j=h.indexOf('>',i);if(j<0){out+=h.slice(i);break}out+=h.slice(i,j+1);i=j+1;continue}
  let j=i;while(j<h.length&&h[j]!=='<')j++;out+=fmtText(h.slice(i,j));i=j}
 return out}
function fitNeed(b,txt){if(!txt||!b.clientWidth)return 0;
 const cs=getComputedStyle(b),f0=parseFloat(cs.fontSize),avail=b.clientWidth-12;
 if(!(avail>0)||!(f0>0))return 0;
 const p=document.createElement('span');
 p.style.cssText='position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;font-weight:700;font-size:'+f0+'px;font-family:'+cs.fontFamily;
 document.body.appendChild(p);let w=0;
 for(const t of String(txt).split(/\s+/)){if(!t)continue;p.textContent=t;const q=p.getBoundingClientRect().width;if(q>w)w=q}
 p.remove();
 return w>avail?Math.max(11,f0*avail/w*.97):0}
function fitQ(){const q0=$('q0'),q1=$('q1'),h0=$('h0'),h1=$('h1');q0.style.fontSize='';q1.style.fontSize='';
 if(h0.scrollHeight<=h0.clientHeight&&h1.scrollHeight<=h1.clientHeight)return;
 /* a percentage here resolves against the parent's 16px, not against the question's own clamp()
    size, so the old loop shrank a long question to about 15px on every screen. Size it from the
    element's own computed px instead, and never go below 14px. */
 const b0=parseFloat(getComputedStyle(q0).fontSize)||44;
 for(let k=95;k>=40;k-=5){const px=b0*k/100;if(px<14)break;const v=px.toFixed(1)+'px';q0.style.fontSize=v;q1.style.fontSize=v;
  if(h0.scrollHeight<=h0.clientHeight&&h1.scrollHeight<=h1.clientHeight)return}}
function fitAll(){if(!cur||!opts[0])return;let need=0;
 for(let i=0;i<4;i++){const f=fitNeed($('b0'+i),opts[0][i]||'');if(f&&(!need||f<need))need=f}
 for(let p=0;p<2;p++)for(let i=0;i<4;i++){const v=opts[p][i];if(v===undefined)continue;const b=$('b'+p+i),sp=b.lastChild;
  sp.style.fontSize=need?need.toFixed(1)+'px':'';
  const ah=b.clientHeight-4,hh=sp.getBoundingClientRect().height;
  if(ah>0&&hh>ah){const f=parseFloat(getComputedStyle(sp).fontSize);sp.style.fontSize=Math.max(9,f*ah/hh*.95).toFixed(1)+'px'}}}
/*FRAC-END*/
// ===== بنوك الأسئلة جاية من shared/quiz-data.js (المصدر الوحيد) =====
const dealer = { deck: {} };
function gen(t) {
  if (t == 'pdf') { if (!deck.length) deck = shf(bank.slice()); return deck.pop(); }
  if (BANKS[t]) { if (!dealer.deck[t] || !dealer.deck[t].length) dealer.deck[t] = bankDeck(t); return dealer.deck[t].pop(); }
  /* بنك الصف مش محمّل (أول فتحة من غير نت): بنلعب بأسئلة مولّدة بدل شاشة فاضية */
  if (t && !/^(mix|mul|add|div|frac|gcf|lcm|pct)$/.test(t)) { bankWarn(); return genTopic('mix') }
  return genTopic(t);
}
let bankWarned=false;
function bankWarn(){
  if(bankWarned) return; bankWarned=true;
  try{ const q=$('qinfo'); if(q) q.textContent=L('The question bank did not load, so this match uses generated questions.','بنك الأسئلة مجاش، فالماتش ده بأسئلة مولّدة.') }catch(e){}
}
const KEYS=[['KeyA','KeyS','KeyD','KeyF'],['KeyJ','KeyK','KeyL','Semicolon']],lab=[['A','S','D','F'],['J','K','L',';']],SH=[[-.4,.3,.9],[0,.45,.85],[.4,.3,.9],[.38,.9,.75]];
for(let p=0;p<2;p++){$('h'+p).innerHTML=`<div class=nm id=nm${p}></div><div class=st id=st${p}></div><div class=bb id=bb${p}><i></i></div><div class=q id=q${p}></div><div class=ob id=ob${p}></div><div class=sw id=sw${p}>${L('Drag the ball to aim!','اسحب الكورة عشان تصوّب!')}<br>${L('direction = where · distance = power','الاتجاه = فين · المسافة = القوة')}</div><div class=kb id=kb${p}></div>`;
 for(let i=0;i<4;i++){const b=document.createElement('button');b.id='b'+p+i;b.innerHTML='<small>'+lab[p][i]+'</small><span></span>';b.onpointerdown=e=>{e.preventDefault();answer(p,i)};$('ob'+p).appendChild(b)}
 [['<',-1],['>',1]].forEach(([t,d])=>{const b=document.createElement('button');b.textContent=t;b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);hold[p]=d};b.onpointerup=b.onpointercancel=()=>{hold[p]=0};$('kb'+p).appendChild(b)});
 const z=$('sw'+p);let s0=null;
 z.onpointerdown=e=>{e.preventDefault();z.setPointerCapture(e.pointerId);s0={x:e.clientX,y:e.clientY,t:performance.now(),pts:[{x:e.clientX,y:e.clientY}]}};
 z.onpointermove=e=>{if(!s0)return;const q=s0.pts[s0.pts.length-1];if(!q||Math.hypot(e.clientX-q.x,e.clientY-q.y)>2)s0.pts.push({x:e.clientX,y:e.clientY})};
 z.onpointerup=e=>{if(!s0)return;const dx=e.clientX-s0.x,dy=e.clientY-s0.y,len=Math.hypot(dx,dy),dt=Math.max(16,performance.now()-s0.t),r=z.getBoundingClientRect();s0.pts.push({x:e.clientX,y:e.clientY});const cb=curveOf(s0.pts);s0=null;if(len<25)return;swipe(p,dx/r.width,-dy/r.height,len/dt,cb)};z.onpointercancel=()=>{s0=null}}
/* سحب على الكورة نفسها: اللاعب يلمس الكورة ويسحب ناحية المرمى.
   المسار كله بيتسجل، مش بس نقطة الفك: شكل السحبة هو اللي بيحدد انحناءة الكورة. */
let dragCb=0;   /* انحناءة السحبة الحالية، عشان المعاينة تبان مقوّسة قبل ما يسيب */
(function(){
 let d0=null;
 const toCv=e=>{const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)*CW/r.width,y:(e.clientY-r.top)*CH/r.height}};
 const canAim=()=>st==='shoot'&&S&&!S.fly&&S.res==null&&(!online?true:S.att===me);   /* محليًا الكورة بتستنى اللاعب دايمًا */
 cv.addEventListener('pointerdown',function(e){
  if(!canAim()||!ballScr)return;
  const c=toCv(e);
  const d=Math.hypot(c.x-ballScr.x,c.y-ballScr.y);
  if(d>115)return;                       /* هدف لمس سخي حول الكورة */
  e.preventDefault();
  try{cv.setPointerCapture(e.pointerId)}catch(err){}
  d0={x0:c.x,y0:c.y,t:performance.now(),pts:[{x:c.x,y:c.y}]};
  dragAim={dx:0,dy:0};dragCb=0;
 },{passive:false});
 cv.addEventListener('pointermove',function(e){
  if(!d0)return;
  e.preventDefault();
  const c=toCv(e);
  dragAim={dx:c.x-d0.x0,dy:c.y-d0.y0};
  const q=d0.pts[d0.pts.length-1];
  if(!q||Math.hypot(c.x-q.x,c.y-q.y)>2)d0.pts.push({x:c.x,y:c.y});
  dragCb=curveOf(d0.pts);
 },{passive:false});
 const endDrag=function(e){
  if(!d0)return;
  const c=toCv(e), dx=c.x-d0.x0, dy=c.y-d0.y0, dt=Math.max(16,performance.now()-d0.t);
  const len=Math.hypot(dx,dy);
  d0.pts.push({x:c.x,y:c.y});
  const cb=curveOf(d0.pts);
  d0=null; dragAim=null; dragCb=0;
  if(len<18)return;
  const seat=online?me:S.att;
  const nx=cl(dx/(CW*.34),-1,1), ny=cl(-dy/(CH*.45),-1,1);
  const sp=(len/CW)/dt;
  swipe(seat,nx,ny,sp,cb);
 };
 cv.addEventListener('pointerup',endDrag);
 cv.addEventListener('pointercancel',function(){d0=null;dragAim=null;dragCb=0});
})();
$('snd').textContent='\u266A';$('snd').onclick=()=>{talk=!talk;$('snd').textContent='\u266A';$('snd').style.textDecoration=talk?'none':'line-through';if(!talk&&window.speechSynthesis)speechSynthesis.cancel();if(!talk)stopAmb();else startAmb()};
const ready=w=>w==0?bx>=.88:bx<=.12,updScore=()=>{$('sc').textContent=score[0]+' - '+score[1]};
// ===== Player simulation (5 v 5) =====
const Pr=(u,v)=>[CW/2+(u-.5)*(690+70*v),78+v*262],Sc=v=>.62+.5*v,dirOf=t=>t?-1:1;
/* كاميرا البث: تقريب وحركة خفيفة تتبع الكورة، وبتقرب أكتر وقت التسديد */
const CAM={z:1,fx:CW/2,fy:182,tz:1,tfx:CW/2,tfy:182};
function camAim(z,fx,fy){CAM.tz=z;CAM.tfx=fx;CAM.tfy=fy}
function camStep(dt){const k=Math.min(1,dt*3.2);CAM.z+=(CAM.tz-CAM.z)*k;CAM.fx+=(CAM.tfx-CAM.fx)*k;CAM.fy+=(CAM.tfy-CAM.fy)*k;
 window.__qcam={z:+CAM.z.toFixed(3),fx:Math.round(CAM.fx),fy:Math.round(CAM.fy)}}
function camOn(){const hw=CW/(2*CAM.z),hh=CH/(2*CAM.z);
 const fx=cl(CAM.fx,hw,CW-hw),fy=cl(CAM.fy,hh,CH-hh);
 g.save();g.translate(CW/2,CH/2);g.scale(CAM.z,CAM.z);g.translate(-fx,-fy);
 /* رجّة صغيرة وقت الجول، وبس أول نص ثانية */
 if(S&&S.res==='goal'&&S.rt<.55&&!RM){const a=(1-S.rt/.55)*5;g.translate(Math.sin(S.rt*95)*a,Math.cos(S.rt*71)*a*.6)}}
function camOff(){g.restore()}
/* كل فريق خمسة على كل الشاشات: حارس + ٤ لاعبين. مفيش تبديل حسب عرض الشاشة. */
const TEAM_N=5;
/* تشكيل الخماسي: [عمق نسبي للكورة، lane] — مدافع، جناحين، مهاجم */
const ROLE=[[0,.5],[-.30,.5],[-.10,.24],[-.10,.76],[.16,.5]];
/* عمق كل دور وهو بيدافع: بيرجع ورا الكورة ناحية مرماه */
const BACK=[0,.30,.20,.20,.07];
const OUT=[1,2,3,4];
let T=[[],[]],H=null,FL=null,bu=.5,bv=.5,BG=null;
/* تشكيل منتشر: كل لاعب ليه عمق وlane ثابتين، مع تحرك خفيف من غير كرة، ومفيش حد بيخرج بره الملعب */
const FORM_CLAMP_U=[0.035,0.965],FORM_CLAMP_V=[0.10,0.90];
function formClamp(u,v){return[cl(u,FORM_CLAMP_U[0],FORM_CLAMP_U[1]),cl(v,FORM_CLAMP_V[0],FORM_CLAMP_V[1])]}
/* مفيش لاعب بيدخل جوّه منطقة المرمى: الملعب بيفضل محافظ على شكله */
const BAND_U=[0.13,0.87];
function tgt(t,i){const d=dirOf(t);
 if(i==0)return formClamp(t?.955:.045,.5+cl((bv-.5)*.45,-.1,.1));
 const o=ROLE[i][0],l=ROLE[i][1];let u,v;const me=T[t]&&T[t][i];
 if(H&&H.t==t&&H.i==i){u=bx;v=cl(me?me.v:.5,.2,.8)}
 else if(poss==t||poss==-1){u=bx+d*o;v=l}
 else{u=bx-d*BACK[i];v=l*.6+bv*.4}
 const pr=pressers(),tm=performance.now()/1000,ph=me?me.ph:0;
 if(!(H&&H.t==t&&H.i==i)&&pr[t]!=i){
  u+=0.020*Math.sin(tm*0.55+ph);
  v+=0.040*Math.sin(tm*0.78+ph*1.7);
  v+=0.022*Math.sin(tm*0.31+ph*0.6);
 }
 const f=formClamp(u,v);return [cl(f[0],BAND_U[0],BAND_U[1]),f[1]]}
function pressers(){const r=[-1,-1];for(let t=0;t<2;t++){if(poss==t)continue;let b=1e9;for(let i=1;i<TEAM_N;i++){const p=T[t]&&T[t][i];if(!p)continue;const dd=Math.hypot(p.u-bu,(p.v-bv)*.6);if(dd<b){b=dd;r[t]=i}}}return r}
function initTeams(){bx=bF=bTo=.5;H=null;FL=null;bu=bv=.5;T=[[],[]];for(let t=0;t<2;t++)for(let i=0;i<TEAM_N;i++){const q=tgt(t,i);T[t][i]={u:q[0],v:q[1],ph:Math.random()*6,sp:0,f:dirOf(t)}}}
function nearest(t,u,v){let b=1e9,r=1;for(let i=1;i<TEAM_N;i++){const p=T[t][i],d=Math.hypot(p.u-u,(p.v-v)*.6);if(d<b){b=d;r=i}}return r}
function fly(t,i,dur){FL={fu:bu,fv:bv,t:0,dur,to:{t,i}};H=null}
function toNear(w,dur){fly(w,nearest(w,bu,bv),dur)}
function holdNear(k){H={t:k,i:nearest(k,bx,.5)};FL=null}
function kickoff(){H=null;FL=null;bu=bv=.5}
function passBall(w){const h=H?H.i:1,o=ROLE[h][0];let c=OUT.filter(i=>i!=h&&ROLE[i][0]>=o-.15);if(!c.length)c=OUT.filter(i=>i!=h);fly(w,c[R(0,c.length-1)],.55)}
function sim(dt){const pr=pressers();
 for(let t=0;t<2;t++)for(let i=0;i<TEAM_N;i++){const p=T[t][i];let q=tgt(t,i);
  /* المدافع بيقرب من الكورة من ناحية مرماه، مش واقف عليها */
  if(poss>=0&&pr[t]==i)q=[bu-dirOf(t)*.05,bv];
  const dx=q[0]-p.u,dy=q[1]-p.v,dd=Math.hypot(dx,dy*.6),sp=Math.min((i==0?.16:.3)*dt,dd*4*dt);
  if(dd>(pr[t]==i&&poss!=-1?.045:.003)){p.u+=dx/dd*sp;p.v+=dy/dd*sp;p.sp=sp/dt;if(Math.abs(dx)>.004)p.f=dx>0?1:-1}else p.sp=0;p.ph+=p.sp*dt*30}
 if(FL){FL.t+=dt/FL.dur;const r=T[FL.to.t][FL.to.i],e=Math.min(1,FL.t);bu=FL.fu+(r.u-FL.fu)*e;bv=FL.fv+(r.v-FL.fv)*e;if(FL.t>=1){H=FL.to;FL=null}}
 else if(H){const p=T[H.t][H.i];bu=p.u+.012*p.f;bv=p.v+.004}
 /* مفيش اتنين على نفس النقطة: أي لاعبين قريبين من بعض بيتزقّوا بعيد شوية */
 for(let t=0;t<2;t++)for(let i=0;i<TEAM_N;i++)for(let j=i+1;j<TEAM_N;j++){const a=T[t][i],b=T[t][j];
  let du=b.u-a.u,dv=(b.v-a.v)*.6,d=Math.hypot(du,dv);
  if(d<.055){if(d<1e-4){du=.002*(j-i);dv=.002;d=Math.hypot(du,dv)}
   const push=(.055-d)/2,ux=du/d,uy=dv/d;
   a.u=cl(a.u-ux*push,.02,.98);a.v=cl(a.v-uy*push,.06,.94);
   b.u=cl(b.u+ux*push,.02,.98);b.v=cl(b.v+uy*push,.06,.94)}}
}
/* ===== لوحات إعلانات حوالين الملعب: شعار أكاديمية اتقان مكرر عليها =====
   نفس ملف الشعار بتاع الموقع (icons/logo.webp) محوّل PNG ومضمّن هنا كـ data URI،
   عشان الشغل يفضل شغال من غير نت. ألوان اللوحات من بالِت الشعار نفسه. */
const LOGO=new Image();LOGO.src='data:image/png;base64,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';LOGO.onload=function(){BG=null;BG2=null};
function adMark(x,cx,cy,sz){if(LOGO.complete&&LOGO.naturalWidth>0)x.drawImage(LOGO,Math.round(cx-sz/2),Math.round(cy-sz/2),Math.max(1,Math.round(sz)),Math.max(1,Math.round(sz)))}
function adWord(x,cx,cy,w,h,ink){                 /* لوحة عليها اسم الأكاديمية بدل الشعار */
 let fs=h*.62;x.font='700 '+fs.toFixed(1)+'px Tahoma,Arial,sans-serif';
 while(fs>5.5&&x.measureText('ITQAN ACADEMY').width>w-7){fs-=.4;x.font='700 '+fs.toFixed(1)+'px Tahoma,Arial,sans-serif'}
 x.fillStyle=ink;x.textAlign='center';x.textBaseline='middle';x.fillText('ITQAN ACADEMY',cx,cy+.5);x.textBaseline='alphabetic'}
/* شريط اللوحات المتحرك: بلاطة واحدة فيها ٤ لوحات (دورة كاملة) بتترسم مرة واحدة وقت التحميل،
   وبعد كده كل فريم بنعمل لها drawImage بإزاحة — رخيص جدًا، ومفيش إعادة بناء للخلفية كل فريم. */
const AD_SPEED=14;            /* بكسل في الثانية ناحية اليمين: بطيء وثابت زي إعلانات الماتش */
const ADT={};
function adTile(h){           /* بلاطة بارتفاع الشريط، فيها ٤ لوحات = دورة واحدة كاملة */
 const key='h'+h;
 if(ADT[key])return ADT[key];
 const FR='#0d1622',FACE=['#f7f4ea','#2f8f8a','#f7f4ea','#1f5f5b'],INK=['#1b2430','#ffffff','#1b2430','#f7f4ea'];
 const pw=74,gp=6,tw=(pw+gp)*4,ph=h-4;
 const c=document.createElement('canvas');c.width=tw;c.height=h;
 const x=c.getContext('2d');x.fillStyle=FR;x.fillRect(0,0,tw,h);
 for(let i=0;i<4;i++){const px=i*(pw+gp);
  x.fillStyle=FACE[i%4];x.fillRect(px,2,pw,ph);
  x.fillStyle='rgba(255,255,255,.20)';x.fillRect(px,2,pw,1.2);
  x.fillStyle='rgba(0,0,0,.22)';x.fillRect(px,2+ph-1.5,pw,1.5);
  if(i%2===1)adWord(x,px+pw/2,2+ph/2,pw,ph,INK[i%4]);else adMark(x,px+pw/2,2+ph/2,ph*.95);
 }
 ADT[key]={c:c,tw:tw,h:h};
 return ADT[key];
}
LOGO.addEventListener('load',function(){for(const k in ADT)delete ADT[k]});  /* لو الشعار اتأخر عن أول فريم، البلاطة تتبني تاني */
function adScroll(x,y0,y1){   /* الشريط كله بيتحرك ناحية اليمين ويلف على نفسه بسلاسة */
 const h=y1-y0,t=adTile(h),off=Math.floor((performance.now()/1000*AD_SPEED)%t.tw);
 window.__qad={off:off,y0:y0,y1:y1,tw:t.tw};
 x.fillStyle='#0d1622';x.fillRect(0,y0,CW,h);
 for(let px=off-t.tw;px<CW;px+=t.tw)x.drawImage(t.c,px,y0);
}
function mkBG(){const c=document.createElement('canvas');c.width=CW;c.height=CH;const x=c.getContext('2d');
 x.fillStyle='#0a1124';x.fillRect(0,0,CW,CH);const pal=['#d33','#eee','#2b6cd9','#f2c230','#3aa05a','#f84','#555'];
 for(let r=0;r<7;r++)for(let k=0;k<130;k++){x.globalAlpha=.55+r*.06;const px=k*7+(r%2)*3,py=6+r*7.5;x.fillStyle=pal[R(0,6)];x.fillRect(px,py+3,5,5);x.fillStyle='#e0ac84';x.beginPath();x.arc(px+2.5,py+1.5,2.2,0,7);x.fill()}
 x.globalAlpha=1;
 x.fillStyle='#1a5a2d';x.fillRect(0,76,CW,CH-76);
 const path=(a,cl2)=>{x.beginPath();a.forEach((q,j)=>{const z=Pr(q[0],q[1]);j?x.lineTo(z[0],z[1]):x.moveTo(z[0],z[1])});if(cl2)x.closePath()};
 for(let k=-3;k<17;k++){x.fillStyle=k%2?'#2f9c4a':'#26823c';path([[k/14,0],[(k+1)/14,0],[(k+1)/14,1],[k/14,1]],1);x.fill()}  /* النجيلة بتكمل بره خطوط الملعب */
 /* نسيج النجيلة: خطوط قص خفيفة + حبيبات عشب، مرة واحدة عند بناء الخلفية */
 for(let i=0;i<5200;i++){const u=Math.random(),v=Math.random(),q=Pr(u,v),sh=Math.random();
  x.fillStyle=sh<.5?'rgba(226,255,214,'+(0.05+Math.random()*0.08).toFixed(3)+')':'rgba(0,26,8,'+(0.07+Math.random()*0.09).toFixed(3)+')';
  x.fillRect(q[0],q[1],1,1+Math.random()*2.2)}
 for(let k=-6;k<34;k++){const q=Pr(k/28,0),q2=Pr((k+1)/28,0),qy=Pr(k/28,1);x.fillStyle=k%2?'rgba(255,255,255,.022)':'rgba(0,0,0,.028)';x.fillRect(q[0],q[1],q2[0]-q[0],qy[1]-q[1])}
 const vg=x.createLinearGradient(0,CH*.18,0,CH);vg.addColorStop(0,'rgba(0,0,0,.10)');vg.addColorStop(.45,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.16)');x.fillStyle=vg;x.fillRect(0,CH*.18,CW,CH-CH*.18);
 x.strokeStyle='rgba(255,255,255,.85)';x.lineWidth=2.5;const L=a=>{path(a);x.stroke()};
 L([[0,0],[1,0],[1,1],[0,1],[0,0]]);L([[.5,0],[.5,1]]);const ci=[];for(let a=0;a<=32;a++)ci.push([.5+.087*Math.cos(a/32*6.283),.5+.135*Math.sin(a/32*6.283)]);L(ci);
 [0,1].forEach(s=>{const f=u=>s?1-u:u;L([[f(0),.204],[f(.157),.204],[f(.157),.796],[f(0),.796]]);L([[f(0),.365],[f(.052),.365],[f(.052),.635],[f(0),.635]])});
 x.fillStyle='#fff';x.beginPath();const cs=Pr(.5,.5);x.arc(cs[0],cs[1],2.2,0,7);x.fill();
 /* مقاسات حقيقية: ملعب 105×68، نقطة الجزاء 11م، قوس الجزاء نصف قطر 9.15م من النقطة */
 const PL=105,PW=68,SPOT=11/PL,ARC_U=9.15/PL,ARC_V=9.15/PW,BOX=16.5/PL,CA_U=1/PL,CA_V=1/PW;
 const arcA=Math.acos((BOX-SPOT)/ARC_U);
 [0,1].forEach(sd=>{const spotU=sd===1?1-SPOT:SPOT,pm=Pr(spotU,.5);
  x.beginPath();x.arc(pm[0],pm[1],2,0,7);x.fill();
  const arc=[];for(let a=-arcA;a<=arcA;a+=0.04){arc.push([sd===1?spotU-ARC_U*Math.cos(a):spotU+ARC_U*Math.cos(a),.5+ARC_V*Math.sin(a)])}
  L(arc);
 });
 /* أقواس الكورنر: ربع دايرة نصف قطر 1م عند كل ركن */
 [[0,0],[0,1],[1,0],[1,1]].forEach(([cu,cv])=>{const pts=[];for(let a=0;a<=Math.PI/2+0.01;a+=Math.PI/24){const du=CA_U*Math.cos(a),dv=CA_V*Math.sin(a);pts.push([cu?1-du:du,cv?1-dv:dv])}L(pts)});
 [0,1].forEach(s=>{const u=s?1:0,e=s?.045:-.045,a=Pr(u,.446),b=Pr(u,.554),a2=Pr(u+e,.446),b2=Pr(u+e,.554),h=41*Sc(.5);
  x.fillStyle='rgba(255,255,255,.28)';[[a2,b2,[b2[0],b2[1]-h],[a2[0],a2[1]-h]],[[a[0],a[1]-h],[a2[0],a2[1]-h],[b2[0],b2[1]-h],[b[0],b[1]-h]]].forEach(q=>{x.beginPath();q.forEach((z,j)=>j?x.lineTo(z[0],z[1]):x.moveTo(z[0],z[1]));x.closePath();x.fill()});
  x.strokeStyle='#fff';x.lineWidth=4;x.beginPath();x.moveTo(a[0],a[1]);x.lineTo(a[0],a[1]-h);x.lineTo(b[0],b[1]-h);x.lineTo(b[0],b[1]);x.stroke()});
 /* فينييت خفيف على حواف الملعب: عمق من غير ما يغمّق اللعب في النص */
 const vgx=x.createRadialGradient(450,214,190,450,214,640);
 vgx.addColorStop(0,'rgba(0,0,0,0)');vgx.addColorStop(.60,'rgba(0,0,0,0)');vgx.addColorStop(1,'rgba(0,0,0,.28)');
 x.fillStyle=vgx;x.fillRect(0,76,CW,CH-76);
 return c}
/* نقطة رسم الكورة: قدام قدم صاحبها وبعيدة عن جسمه، عشان مفيش لاعب يغطيها */
function ballPoint(){const q=Pr(bu,bv),s=Sc(bv);let lift=0,dx=0;
 if(FL){lift=Math.sin(Math.min(1,FL.t)*Math.PI)*26}
 else if(H){const p=T[H.t][H.i];lift=Math.abs(Math.sin(p.ph))*4;dx=(p.f||1)*20*s}
 return {x:q[0]+dx,y:q[1]-(lift+10)*s,r:7.9*s,s:s,gx:q[0]+dx,gy:q[1]}}
function drawBall(){const b=ballPoint();ballSpin+=(FL?0.34:0.06);
 g.fillStyle='rgba(0,0,0,.45)';g.beginPath();g.ellipse(b.gx,b.gy,b.r*1.05,b.r*.5,0,0,7);g.fill();
 g.fillStyle='rgba(12,16,20,.55)';g.beginPath();g.arc(b.x,b.y,b.r+.8,0,7);g.fill();
 panelBall(b.x,b.y,b.r,ballSpin);
 window.__qball={x:b.x,y:b.y,r:b.r+2}}
/* صاحب الكورة: دايرة على الأرض بلون فريقه + سهم فوق راسه */
function ownerMark(t,i,tm){const p=T[t][i],q=Pr(p.u,p.v),s=Sc(p.v),c=TC[t]||'#2f6df0',bob=Math.sin(tm*4)*2;
 g.save();
 g.globalAlpha=.5+.22*Math.sin(tm*5);g.strokeStyle=c;g.lineWidth=3;g.beginPath();g.ellipse(q[0],q[1]+2*s,21*s,8*s,0,0,7);g.stroke();g.globalAlpha=1;
 const y=q[1]-64*s+bob;
 g.fillStyle=c;g.strokeStyle='#fff';g.lineWidth=2.2;g.beginPath();g.moveTo(q[0],y+6*s);g.lineTo(q[0]-7*s,y-4*s);g.lineTo(q[0]+7*s,y-4*s);g.closePath();g.fill();g.stroke();
 g.restore()}
/* ===== شعار اتقان خفيف على دايرة المنتصف: علامة على النجيلة، مش لوحة ===== */
function pitchMark(x){
 if(!LOGO.complete||LOGO.naturalWidth<=0)return;
 const c=Pr(.5,.5),a=Pr(.5+.087,.5),b=Pr(.5,.5+.135);
 const w=Math.abs(a[0]-c[0])*2,h=Math.abs(b[1]-c[1])*2,lw=2.5;   /* lw = تخانة خط الدايرة نفسها */
 /* العلامة بتتمط على عرض الدايرة الداخلي كله وارتفاعها كله: بتلمس الخط من كل ناحية */
 const dw=w-lw,dh=h-lw;
 window.__qmark={cx:+c[0].toFixed(2),cy:+c[1].toFixed(2),dw:+dw.toFixed(2),dh:+dh.toFixed(2),cw:+w.toFixed(2),ch:+h.toFixed(2)};
 x.save();x.globalAlpha=.17;   /* خفيف خالص: بيبان كعلامة على العشب ومش بينافس الكورة ولا اللاعبين */
 x.drawImage(LOGO,c[0]-dw/2,c[1]-dh/2,dw,dh);x.restore();
}
function drawPlay(){if(!BG)BG=mkBG();g.drawImage(BG,0,0);adScroll(g,52,75);pitchMark(g);const tm=performance.now()/1000,col=t=>t?'255,90,90':'90,150,255',e=[];
 if(H&&poss>=0){const h=T[H.t][H.i],a=Pr(h.u,h.v);g.setLineDash([7,7]);g.lineWidth=2.5;g.strokeStyle='rgba('+col(H.t)+',.5)';for(let i=1;i<TEAM_N;i++){if(i==H.i)continue;const q=T[H.t][i],b=Pr(q.u,q.v);g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.stroke()}g.setLineDash([])}
 if(FL){const to=T[FL.to.t][FL.to.i],a=Pr(FL.fu,FL.fv),b=Pr(to.u,to.v),an=Math.atan2(b[1]-a[1],b[0]-a[0]);g.strokeStyle='rgba('+col(FL.to.t)+',.95)';g.fillStyle=g.strokeStyle;g.lineWidth=4;g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.stroke();
  g.beginPath();g.moveTo(b[0],b[1]);g.lineTo(b[0]-14*Math.cos(an-.45),b[1]-14*Math.sin(an-.45));g.lineTo(b[0]-14*Math.cos(an+.45),b[1]-14*Math.sin(an+.45));g.fill();
  g.lineWidth=3;g.beginPath();g.ellipse(b[0],b[1],20+Math.sin(tm*14)*3,8,0,0,7);g.stroke()}
 cornerFlags(tm);
 for(let t=0;t<2;t++)for(let i=0;i<TEAM_N;i++)if(!(H&&H.t==t&&H.i==i))e.push({t,i,v:T[t][i].v});e.sort((a,b)=>a.v-b.v);e.forEach(a=>sprite(a.t,a.i,tm));if(H)sprite(H.t,H.i,tm);
 if(!window.__qformT||performance.now()-window.__qformT>200){window.__qformT=performance.now();
  let u0=9,u1=-9,v0=9,v1=-9;for(let t=0;t<2;t++)for(let i=0;i<TEAM_N;i++){const p2=T[t][i];u0=Math.min(u0,p2.u);u1=Math.max(u1,p2.u);v0=Math.min(v0,p2.v);v1=Math.max(v1,p2.v)}
  window.__qform={n:TEAM_N,uMin:+u0.toFixed(3),uMax:+u1.toFixed(3),vMin:+v0.toFixed(3),vMax:+v1.toFixed(3)}}
 const q=Pr(bu,bv);window.__qplay={x:q[0],y:q[1],bu:bu,bv:bv};
 if(H)ownerMark(H.t,H.i,tm);
 drawBall()}

initTeams();
/* قائمة نوع الأسئلة بتتبني من البنوك اللي وصلت من الخادم. لو لسه مجاتش، القائمة بتفضل
   بالمواضيع الحسابية واللعبة شغالة — أول ما توصل بتتضاف من غير ما نقلب اختيار اللاعب. */
let topicPicked=false;
/* تغيير موضوع الأسئلة من شاشة البداية الجديدة (أو من ملف الطالب) بيبلّغ الشاشة عشان تعرض الاختيار الصح */
function tpSet(v){const s=document.getElementById('tp');if(!s)return;s.value=v;topicPicked=true;try{dispatchEvent(new Event('qf-tp'))}catch(e){}}
function fillTopicSelect(){
  const s=document.getElementById("tp"); if(!s) return;
  const keep=topicPicked?s.value:'';
  Array.prototype.slice.call(s.querySelectorAll('option[data-bank]')).forEach(function(o){o.remove()});
  const f=document.createDocumentFragment();
  Object.keys(BANKS).forEach(function(k){const o=document.createElement("option");o.value=k;o.textContent=BANKS[k].label;o.setAttribute('data-bank','1');f.appendChild(o)});
  s.insertBefore(f,s.firstChild);
  if(keep&&s.querySelector('option[value="'+keep+'"]')) s.value=keep;
  else if(!document.getElementById('pickflow')) { const b=s.querySelector('option[data-bank]'); if(b) s.value=b.value }
  try{dispatchEvent(new Event('qf-banks'))}catch(e){}
}
document.getElementById('tp').addEventListener('change',function(){topicPicked=true});
fillTopicSelect();
loadBanks().then(function(ok){ if(ok) fillTopicSelect(); });


let bank=[],deck=[],deckB={},mode=2,botT=0,botD=1,botAns=false,firstQ=true,qNo=0;
const DIFF={easy:{acc:.42,time:1.55,label:'Easy'},med:{acc:.62,time:1.0,label:'Medium'},hard:{acc:.84,time:.62,label:'Hard'}};
function diffCfg(){const v=($('cd')&&$('cd').value)||'med';return DIFF[v]||DIFF.med}
const esc=z=>z.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
async function pdfText(f){pdfjsLib.GlobalWorkerOptions.workerSrc=window.PDF_WORKER_URL||URL.createObjectURL(new Blob([Uint8Array.from(atob(PW),c=>c.charCodeAt(0))],{type:'text/javascript'}));
 const doc=await pdfjsLib.getDocument({data:await f.arrayBuffer()}).promise,out=[];
 for(let n=1;n<=doc.numPages;n++){const tc=await(await doc.getPage(n)).getTextContent();let cy=null,cu='';
  for(const it of tc.items){if(it.str===undefined)continue;const y=Math.round(it.transform[5]);if(cy!==null&&Math.abs(y-cy)>3){if(cu.trim())out.push(cu.trim());cu=''}cy=y;cu+=it.str+' ';if(it.hasEOL){out.push(cu.trim());cu='';cy=null}}
  if(cu.trim())out.push(cu.trim());out.push('')}return out.join('\n')}
function parseQs(text){text=text.replace(/\r/g,'').replace(/[\u200e\u200f]/g,'');const keyMap={};let m=text.match(/^\s*(answer\s*key|answers?)\s*:?\s*$/im);
 if(m){const tail=text.slice(m.index+m[0].length),re=/(\d{1,3})\s*[.):\-]?\s*\(?([A-Da-d])\)?(?=[\s,;.]|$)/g;text=text.slice(0,m.index);let x;while((x=re.exec(tail)))keyMap[+x[1]]=x[2].toUpperCase()}
 const blocks=[],st0=/^\s*(?:Q(?:uestion)?\s*\.?\s*)?(\d{1,3})\s*[.):\-]\s*(?=\S)/i;let c2=null;
 for(const ln of text.split('\n')){const mm=ln.match(st0);if(mm&&!/^\s*[A-Da-d][.)]/.test(ln)){c2={n:+mm[1],t:ln.slice(mm[0].length)};blocks.push(c2)}else if(c2)c2.t+=' '+ln.trim()}
 const out=[],open=[];let skipped=0;
 for(const b of blocks){let t=b.t.replace(/\s+/g,' ').trim(),ans=null,ansT=null,mt=t.match(/(?:correct\s*answer|answer|ans)\s*[:=\-]\s*\(?([A-Da-d])\)?(?=[\s.),;]|$)/i);
  if(mt){ans=mt[1].toUpperCase();t=(t.slice(0,mt.index)+' '+t.slice(mt.index+mt[0].length)).trim()}
  else{mt=t.match(/(?:correct\s*answer|answer|ans)\s*[:=\-]\s*(.+)$/i);if(mt){ansT=mt[1].trim();t=t.slice(0,mt.index).trim()}}
  const re=/(?:^|\s)\(?([A-Da-d])[.)]\s+/g,seq=[];let x;while((x=re.exec(t))){if(x[1].toUpperCase()==String.fromCharCode(65+seq.length))seq.push({i:x.index,e:re.lastIndex})}
  if(seq.length>=2){const stem=t.slice(0,seq[0].i).trim(),o=seq.map((q,j)=>t.slice(q.e,j+1<seq.length?seq[j+1].i:t.length).trim());let ci=-1;
   if(ans)ci=ans.charCodeAt(0)-65;else if(keyMap[b.n])ci=keyMap[b.n].charCodeAt(0)-65;else if(ansT)ci=o.findIndex(z=>z.toLowerCase()==ansT.toLowerCase());
   o.forEach((z,j)=>{if(/[*]\s*$/.test(z)){ci=j;o[j]=z.replace(/\s*[*]\s*$/,'')}});
   if(stem&&ci>=0&&ci<o.length&&o.every(z=>z)&&new Set(o).size==o.length)out.push({q:esc(stem),ans:o[ci],o});else skipped++}
  else if(ansT&&t)open.push({q:esc(t),ans:ansT});else skipped++}
 const pool=[...new Set([...out.map(z=>z.ans),...open.map(z=>z.ans)])];
 for(const z of open){if(/^\d+$/.test(z.ans)){out.push({q:z.q,ans:z.ans,o:nO(+z.ans)})}else{const d=shf(pool.filter(y=>y!=z.ans)).slice(0,3);if(d.length>=2)out.push({q:z.q,ans:z.ans,o:[z.ans,...d]});else skipped++}}
 return{qs:out,skipped}}
$('qf').onchange=async e=>{const f=e.target.files[0];if(!f)return;const inf=$('qinfo');inf.textContent=L('Reading '+f.name+' …','بنقرا '+f.name+' …');
 try{const txt=/\.pdf$/i.test(f.name)?await pdfText(f):await f.text(),r=parseQs(txt);
  if(r.qs.length<2){inf.textContent=L('No questions found','مفيش أسئلة في الملف')+(txt.trim().length<20?L(' (no selectable text – scanned PDFs are not supported)',' (مفيش نص مقروء – ملفات PDF المصوّرة مش مدعومة)'):'')+L('. Check the format with "Sample format".','. شوف الشكل من "شكل الملف".');return}
  bank=r.qs;deck=[];pfSkipped=r.skipped||0;const o=$('opdf');o.disabled=false;o.textContent=L('My questions ('+bank.length+')','أسئلتي ('+bank.length+')');if($('pfr'))$('pfr').style.display='';tpSet('pdf');inf.textContent=L(''+bank.length+' questions loaded',''+bank.length+' أسئلة اتحمّلت')+(bank.length>300?L(' · over the 300 limit for an online room',' · أكتر من حد ٣٠٠ في غرفة أونلاين'):'')+(r.skipped?L(' ('+r.skipped+' skipped – no answer found)',' ('+r.skipped+' اتخطّوا – مفيش إجابة)'):'')}
 catch(err){inf.textContent=L('Could not read this file.','مش قادرين نقرا الملف ده.')}};
$('smp').onclick=()=>{const mc='1. What is 6 × 7?\nA) 40\nB) 42\nC) 45\nD) 48\nAnswer: B\n\n2. Which planet is called the Red Planet?\nA) Venus\nB) Mars\nC) Jupiter\nD) Saturn\nAnswer: B\n',oa='3. 15 + 27 = ?\nAnswer: 42\n';const o=$('smpov');if(o){$('smptext').textContent=mc;$('smptext2').textContent=oa;o.style.display='flex'}};
/* ===== مراجعة الأسئلة المرفوعة: عدد، معاينة، تحذيرات، تعديل/مسح/خلط ===== */
let pfSkipped=0;
const unesc=z=>String(z).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
function pfRender(){
  const list=$('pflist'); if(!list) return;
  const warn=$('pfwarn'); if(warn) warn.textContent = pfSkipped ? L(pfSkipped+' question(s) could not be read and were skipped.','فيه '+pfSkipped+' سؤال مش مقروء واتخطّى.') : '';
  list.innerHTML='';
  if(!bank.length){ list.innerHTML='<div class="pfio">'+L('No questions loaded.','مفيش أسئلة محمّلة.')+'</div>'; return }
  bank.forEach(function(it,i){
    const row=document.createElement('div'); row.className='pfi'; row.dataset.i=i;
    const right=it.o.indexOf(it.ans);
    row.innerHTML='<div class="pfiq">'+(i+1)+'. '+fmt(it.q)+'</div><div class="pfio">'+
      it.o.map(function(o,j){ return (j===right?'<b>'+fmt(esc(o))+'</b>':fmt(esc(o))) }).join(' · ')+
      '</div><div class="pfib"><button data-act="edit">'+L('Edit','تعديل')+'</button><button data-act="del" class="del">'+L('Delete','مسح')+'</button></div>';
    list.appendChild(row);
  });
}
function pfEdit(i){
  const row=$('pflist').querySelector('.pfi[data-i="'+i+'"]'); if(!row) return;
  const it=bank[i];
  row.innerHTML='<div class="pfedit"><input id="pfeq" value=""><input id="pfe0" value=""><input id="pfe1" value=""><input id="pfe2" value=""><input id="pfe3" value="">'+
    '<select id="pfea"></select><div class="pfib"><button data-act="save">'+L('Save','حفظ')+'</button><button data-act="cancel" class="del">'+L('Cancel','إلغاء')+'</button></div></div>';
  $('pfeq').value=unesc(it.q);
  for(let k=0;k<4;k++){ $('pfe'+k).value=it.o[k]||'' }
  const sel=$('pfea');
  it.o.forEach(function(o,k){ const op=document.createElement('option'); op.value=k; op.textContent=L('correct','الصح')+': '+String.fromCharCode(65+k)+') '+o; if(o===it.ans)op.selected=true; sel.appendChild(op) });
}
function pfSave(i){
  const it=bank[i];
  const q=$('pfeq').value.trim();
  const opts=[0,1,2,3].map(function(k){ return $('pfe'+k).value.trim() }).filter(function(v){ return v!=='' });
  if(!q||opts.length<2) return;
  const right=Math.min(+$('pfea').value||0,opts.length-1);
  it.q=esc(q); it.o=opts; it.ans=opts[right];
  deck=[]; pfRender();
}
function pfOpen(){ if($('pfov')){ $('pfov').style.display='flex'; pfRender() } }
(function(){
  const r=$('pfr'),ov=$('pfov');
  if(r) r.onclick=pfOpen;
  if(!ov) return;
  $('pfdone').onclick=function(){ ov.style.display='none' };
  ov.addEventListener('click',function(e){ if(e.target===ov) ov.style.display='none' });
  $('pfshuf').onclick=function(){ for(let i=bank.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[bank[i],bank[j]]=[bank[j],bank[i]]} deck=[]; pfRender() };
  $('pfclear').onclick=function(){ bank=[];deck=[];pfSkipped=0;pfRender(); $('pfr').style.display='none'; const o=$('opdf'); o.disabled=true; o.textContent=L('My questions (PDF)','أسئلتي (PDF)'); if($('tp').value==='pdf')tpSet('mix'); if($('qinfo'))$('qinfo').textContent=L('Your questions were cleared.','أسئلتك اتشالت.') };
  $('pflist').addEventListener('click',function(e){
    const btn=e.target.closest('button[data-act]'); if(!btn) return;
    const row=e.target.closest('.pfi'); const i=+row.dataset.i; const act=btn.dataset.act;
    if(act==='edit') pfEdit(i);
    else if(act==='save') pfSave(i);
    else if(act==='cancel') pfRender();
    else if(act==='del'){ bank.splice(i,1); deck=[]; pfRender(); const o=$('opdf'); o.textContent=L('My questions ('+bank.length+')','أسئلتي ('+bank.length+')'); if(!bank.length){$('pfr').style.display='none'; o.disabled=true; o.textContent=L('My questions (PDF)','أسئلتي (PDF)'); if($('tp').value==='pdf')tpSet('mix')} }
  });
})();

let possShown=-2;
function paintPoss(){if(possShown===poss)return;possShown=poss;
 try{for(let p=0;p<2;p++){const e=$('nm'+p);if(e)e.textContent=(poss===p?'':'')+nm[p]}
  const h0=$('n0'),h1=$('n1');
  if(h0)h0.textContent=(poss===0?'':'')+nm[0];
  if(h1)h1.textContent=(poss===1?'':'')+(mode==1&&!online?'':'')+nm[1]}catch(e){}}
function updStatus(){ if(online)return updStatusOnline();for(let p=0;p<2;p++){let s;if(st!='shoot'&&done&&lwin==null)s=L('Time up — no answer shown','الوقت خلص — الإجابة مش بتظهر');else if(st!='shoot'&&done&&lwin!=null)s=(lwin===p)?L('Correct — ball won','صح — الكورة معاك'):L('Question closed','السؤال اتقفل');else if(st!='shoot'&&ldone[p])s=L('Out for this question','خلصت محاولاتك في السؤال ده');else if(st!='shoot'&&attempts[p]>=1)s=L('One attempt left','فاضل لك محاولة واحدة');else if(st=='shoot')s=(S.att==p||(mode==1&&!S.fly&&p===0))?(S.rocket?L('Save the rocket! Answer fast!','امنع الصاروخ! جاوب بسرعة!'):L('Drag the ball to shoot!','اسحب الكورة عشان تسدد!')):L('Answer to save the shot!','جاوب عشان تصدّ التسديدة!');else if(poss<0)s=L('Ball in the middle – answer first to win it!','الكورة في النص – جاوب الأول تاخدها!');else if(poss==p)s=ready(p)?L('One more correct answer = SHOT!','إجابة صح كمان = تسديدة!'):L('You have the ball – answer to pass!','الكورة معاك – جاوب تعمل باص!');else s=L('Answer first to steal the ball!','جاوب الأول تسرق الكورة!');$('st'+p).textContent=s}
 paintPoss();
 if(mode==1){let s;if(st=='shoot')s=S.att==1?(S.fly?L('Computer\'s kick — answer to save it','ضربة الكمبيوتر — جاوب عشان تصدّها'):L('Take the computer\'s kick for it','شوطها بدل الكمبيوتر')):L('Computer is in goal','الكمبيوتر في المرمى');else if(done)s='';else if(botAns)s=L('Missed it – your chance!','فوّتها – دي فرصتك!');else if(botT>0)s=L('Thinking…','بيفكر…');else s='';if($('st1').textContent!==s)$('st1').textContent=s}}
function unlock(p){$('h'+p).classList.remove('lock');$('h'+p).classList.remove('closed');for(let i=0;i<4;i++)$('b'+p+i).classList.remove('no')}
let attempts=[0,0],wrongFlag=[false,false],ldone=[false,false],lwin=null;
function newQ(){ if(online)return;tenseUp=0;crowd(ambBase*.5,.35);setTimeout(function(){if(ambG)crowd(ambBase,.9)},1200);attempts=[0,0];wrongFlag=[false,false];ldone=[false,false];lwin=null;statsQStart();const lvl=qNo<5?1:2;qNo++;cur=gen(topic,lvl);
 for(let k=0;k<3&&cur.d&&cur.d>lvl+1;k++)cur=gen(topic,lvl);
 if(!cur.d)cur.d=lvl;opts=[shf(cur.o.slice()),shf(cur.o.slice())];done=false;qT=ROUND_SECONDS;tk=[0,0];const qh=fmt(cur.q);
 for(let p=0;p<2;p++){unlock(p);$('q'+p).innerHTML=qh;for(let i=0;i<4;i++){const b=$('b'+p+i),v=opts[p][i];b.classList.remove('ok');b.style.display=v===undefined?'none':'';b.lastChild.style.fontSize='';b.lastChild.innerHTML='<bdi dir=auto>'+(v===undefined?'':fmt(esc(v)))+'</bdi>';b.lastChild.dataset.raw=v===undefined?'':String(v)}}
 if(mode==1){const d=cur.d||2;const dc=diffCfg();const base=(d<=1?4.8:d==2?6.0:7.6)*dc.time,span=(d<=1?2.8:d==2?3.6:3.8)*dc.time;botD=base+Math.random()*span+(firstQ?1.8:0);botT=botD;botAns=false;firstQ=false;$('bb1').firstChild.style.width='0%'}
 fitAll();fitQ();updStatus();
 if(foulQueue.length){const w2=foulQueue.shift();setTimeout(function(){try{if(st==='play')startShoot(w2,true,cl((Math.random()*2-1)*.22,-.22,.22))}catch(e){}},700)}}
addEventListener('resize',()=>{try{fitAll();fitQ()}catch(e){}});
function answer(p,i){ if(online){ if(st==='shoot'&&S&&S.att!==me)return answerSave(p,i); return answerOnline(p,i) }
 if(st==='shoot'){if(SV&&!SV.res&&S&&p===S.svSeat)answerSaveLocal(p,i);return}
 if(st!='play'||done||tk[p]>0||opts[p][i]===undefined)return;
 if(mode==1&&p==1)return;
 if(ldone[p])return;
 if(opts[p][i]===cur.ans){
  fstreak[p]=0;statsAnswer(p,true);ldone[p]=true;lwin=p;
  /* سرعة: إجابة صح في أقل من ٥ ثواني والكورة عدّت نص الملعب = صاروخ بيشاط فورًا على الخصم */
  const el=(performance.now()-(ST&&ST.q0||0))/1000;
  const fast=el<5&&(p===0?bx>.52:bx<.48);   /* الكورة عدّت نص الملعب */
  resolve(p);
  if(fast)setTimeout(function(){try{fireRocketLocal(p)}catch(e){}},850);
  return;
 }
 statsAnswer(p,false);wrongFlag[p]=true;statsMiss(fmt(cur.q),cur.ans,p);
 /* إجابتين غلط ورا بعض = فاول على اللي غلط، وضربة حرة للخصم */
 fstreak[p]=(fstreak[p]||0)+1;
 if(fstreak[p]>=2){fstreak[p]=0;localFoul(p)}   /* غلطتين متتاليتين = فاول واحد */
 if(attempts[p]>=2)return;
 attempts[p]++;tk[p]=1.8;$('h'+p).classList.add('lock');$('b'+p+i).classList.add('no');bp(150,.25,'sawtooth');
 if(attempts[p]>=2){ldone[p]=true;$('h'+p).classList.add('closed');$('st'+p).textContent=L('Out for this question','\u062e\u0644\u0635\u062a \u0645\u062d\u0627\u0648\u0644\u0627\u062a\u0643 \u0641\u064a \u0627\u0644\u0633\u0624\u0627\u0644 \u062f\u0647');closeIfDone();return}
 $('st'+p).textContent=L('One attempt left','\u0641\u0627\u0636\u0644 \u0644\u0643 \u0645\u062d\u0627\u0648\u0644\u0629 \u0648\u0627\u062d\u062f\u0629');
 updStatus();
}
function closeIfDone(){
 if(!(ldone[0]&&ldone[1]))return;
 for(let p=0;p<2;p++)for(let i=0;i<4;i++)if(opts[p][i]===cur.ans)$('b'+p+i).classList.add('ok');
 if(lwin!=null){resolve(lwin);return}
 revealAnswer();
}
function botAnswer(){
 if(st!='play'||done||mode!=1||botAns)return;botAns=true;
 const d=cur.d||2,acc=diffCfg().acc,ci=opts[1].indexOf(cur.ans);let i=ci;
 if(Math.random()>=acc){const w=[];for(let j=0;j<4;j++)if(j!=ci&&opts[1][j]!==undefined)w.push(j);if(w.length)i=w[Math.random()*w.length|0]}
 if(i===ci){statsAnswer(1,true);ldone[1]=true;if(lwin==null)lwin=1;closeIfDone();return}
 statsAnswer(1,false);attempts[1]++;tk[1]=1.8;$('h1').classList.add('lock');bp(150,.22,'sawtooth');
 if(attempts[1]>=2){ldone[1]=true;$('h1').classList.add('closed');closeIfDone();return}
 updStatus()}
/* ===== ألوان الفريقين: بيختارها المدرّس، ولازم يكونوا متباعدين ===== */
let TC=['#2f6df0','#e03a3a'];
function hexLab(h){h=String(h||'').replace('#','');if(h.length===3)h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
 const r=parseInt(h.slice(0,2),16)/255,g=parseInt(h.slice(2,4),16)/255,b=parseInt(h.slice(4,6),16)/255;
 const f=v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4);
 const R=f(r),G=f(g),B=f(b);
 let x=(R*0.4124+G*0.3576+B*0.1805)/0.95047,y=(R*0.2126+G*0.7152+B*0.0722),z=(R*0.0193+G*0.1192+B*0.9505)/1.08883;
 const k=v=>v>0.008856?Math.cbrt(v):(7.787*v+16/116);
 x=k(x);y=k(y);z=k(z);
 return [116*y-16,500*(x-y),200*(y-z)]}
function colDist(a,b){const A=hexLab(a),B=hexLab(b);return Math.sqrt(Math.pow(A[0]-B[0],2)+Math.pow(A[1]-B[1],2)+Math.pow(A[2]-B[2],2))}

/* ===== شعارات الفرق: ١٢ شعار مرسومين بالكود، كل واحد بألوانه الثابتة ===== */
const NBADGE=12;let BADGE=[0,1];
function bShade(c,f){try{const n=parseInt(c.slice(1),16);let R=(n>>16)&255,G=(n>>8)&255,B=n&255;
 const m=v=>Math.max(0,Math.min(255,Math.round(f<0?v*(1+f):v+(255-v)*f)));return 'rgb('+m(R)+','+m(G)+','+m(B)+')'}catch(e){return c}}
/* كل شعار ليه ألوانه الثابتة، مستقلة عن لون الفريق تماماً */
const BPAL=['#1f7a4d','#8f2f4a','#2b5fa8','#a8731f','#5b3f8f','#0f6f72','#9c2f2f','#3f5f2b','#7a3b6a','#1d4e6f','#8a5a1a','#46506b'];
function drawBadge(x,y,r,id,c,ctx2){
 const pal=BPAL[((id|0)%BPAL.length+BPAL.length)%BPAL.length]||BPAL[0];c=pal;
 const q=ctx2||g;q.save();q.translate(x,y);
 const dk=bShade(c,-.55),lt=bShade(c,.5),W='#fff',GOLD='#e9c45c',BLK='#14171c';
 q.lineJoin='round';q.lineCap='round';
 const ring=(rr,fill,stroke,lw)=>{q.beginPath();q.arc(0,0,rr,0,7);if(fill){q.fillStyle=fill;q.fill()}if(stroke){q.strokeStyle=stroke;q.lineWidth=lw||Math.max(1,r*.1);q.stroke()}};
 const shield=(w,h)=>{q.beginPath();q.moveTo(-w,-h);q.lineTo(w,-h);q.lineTo(w,h*.12);q.quadraticCurveTo(w,h*.78,0,h);q.quadraticCurveTo(-w,h*.78,-w,h*.12);q.closePath()};
 const shFill=(w,h,fill,stroke)=>{shield(w,h);if(fill){q.fillStyle=fill;q.fill()}q.strokeStyle=stroke||BLK;q.lineWidth=Math.max(1,r*.11);q.stroke()};
 const star=(cx,cy,rr,fill)=>{q.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,rad=i%2?rr*.44:rr;
   const px=cx+Math.cos(a)*rad,py=cy+Math.sin(a)*rad;i?q.lineTo(px,py):q.moveTo(px,py)}q.closePath();q.fillStyle=fill||W;q.fill()};
 const crown=(cy,sc)=>{q.save();q.translate(0,cy);q.scale(sc,sc);
   q.beginPath();q.moveTo(-r*.62,0);q.lineTo(-r*.62,-r*.3);q.lineTo(-r*.34,-r*.52);q.lineTo(0,-r*.24);
   q.lineTo(r*.34,-r*.52);q.lineTo(r*.62,-r*.3);q.lineTo(r*.62,0);q.closePath();
   q.fillStyle=GOLD;q.fill();q.strokeStyle=BLK;q.lineWidth=Math.max(1,r*.1);q.stroke();
   q.fillStyle=BLK;[-.34,0,.34].forEach(k=>{q.beginPath();q.arc(k*r,.0+r*.06,r*.055,0,7);q.fill()});
   q.restore()};
 q.fillStyle=W;
 switch(id){
  case 0: /* تاج فوق دايرة */
   crown(-r*.72,1);
   ring(r*.78,c,BLK);ring(r*.6,W,BLK,Math.max(.8,r*.07));star(0,r*.06,r*.34,GOLD);
   break;
  case 1: /* دايرة بحرف/رمز */
   ring(r*.98,dk,BLK);ring(r*.8,c,BLK,Math.max(.8,r*.06));ring(r*.52,W,null);
   q.strokeStyle=c;q.lineWidth=Math.max(1.2,r*.12);
   q.beginPath();q.arc(-r*.12,0,r*.2,0,7);q.stroke();q.beginPath();q.arc(r*.12,0,r*.2,0,7);q.stroke();
   q.fillStyle=BLK;q.beginPath();q.arc(0,0,r*.07,0,7);q.fill();
   break;
  case 2: /* درع طويل بخطوط رأسية */
   shFill(r*.62,r*.95,W);
   q.save();shield(r*.62,r*.95);q.clip();q.fillStyle=c;
   for(let i=-2;i<=2;i+=2)q.fillRect(i*r*.3-r*.15,-r, r*.3, r*2);q.restore();
   shFill(r*.62,r*.95,null,BLK);
   break;
  case 3: /* درع نصين */
   q.save();shield(r*.8,r*.9);q.clip();
   q.fillStyle=c;q.fillRect(-r*1.2,-r*1.2,r*1.2,r*2.4);
   q.fillStyle=W;q.fillRect(0,-r*1.2,r*1.2,r*2.4);
   q.restore();shFill(r*.8,r*.9,null,BLK);
   q.strokeStyle=BLK;q.lineWidth=Math.max(.8,r*.07);q.beginPath();q.moveTo(0,-r*.9);q.lineTo(0,r*.95);q.stroke();
   break;
  case 4: /* كريست دايرة بشريط */
   ring(r*.98,c,BLK);ring(r*.84,W,BLK,Math.max(.8,r*.06));
   q.save();q.beginPath();q.arc(0,0,r*.84,0,7);q.clip();q.fillStyle=dk;q.fillRect(-r,-r*.24,r*2,r*.48);q.restore();
   ring(r*.84,BLK,null);q.strokeStyle=BLK;q.lineWidth=Math.max(.8,r*.06);q.beginPath();q.arc(0,0,r*.84,0,7);q.stroke();
   [-.3,0,.3].forEach(k=>{q.fillStyle=GOLD;q.beginPath();q.arc(k*r,0,r*.07,0,7);q.fill()});
   break;
  case 5: /* نسر فوق درع */
   shFill(r*.8,r*.9,W);
   q.save();shield(r*.8,r*.9);q.clip();q.fillStyle=c;
   q.beginPath();q.moveTo(0,r*.9);q.lineTo(-r*.85,-r*.9);q.lineTo(r*.85,-r*.9);q.closePath();q.fill();q.restore();
   shFill(r*.8,r*.9,null,BLK);
   q.fillStyle=BLK;q.beginPath();q.moveTo(0,-r*.6);q.lineTo(-r*.6,-r*.24);q.lineTo(-r*.22,-r*.1);
   q.lineTo(-r*.42,r*.4);q.lineTo(0,r*.16);q.lineTo(r*.42,r*.4);q.lineTo(r*.22,-r*.1);q.lineTo(r*.6,-r*.24);q.closePath();q.fill();
   break;
  case 6: /* نجمة فوق درع */
   star(0,-r*.66,r*.36,GOLD);
   shFill(r*.78,r*.6,W);
   q.save();shield(r*.78,r*.6);q.clip();q.fillStyle=c;q.fillRect(-r,-r*.6,r*2,r*1.6);q.restore();
   shFill(r*.78,r*.6,null,BLK);
   star(0,r*.12,r*.26,W);
   break;
  case 7: /* شريط مائل */
   ring(r*.98,W,BLK);
   q.save();q.beginPath();q.arc(0,0,r*.98,0,7);q.clip();
   q.fillStyle=c;q.beginPath();q.moveTo(-r*1.2,r*.4);q.lineTo(r*.5,-r*1.2);q.lineTo(r*1.2,-r*1.2);q.lineTo(-r*1.2,r*1.1);q.closePath();q.fill();
   q.restore();ring(r*.98,null,BLK);
   q.fillStyle=GOLD;q.beginPath();q.arc(r*.34,r*.34,r*.12,0,7);q.fill();
   break;
  case 8: /* غار حول كورة */
   ring(r*.98,c,BLK);ring(r*.72,null,W,Math.max(.9,r*.07));
   q.strokeStyle=W;q.lineWidth=Math.max(.9,r*.06);
   for(let i=0;i<12;i++){const a=i*Math.PI/6;q.beginPath();
     q.ellipse(Math.cos(a)*r*.84,Math.sin(a)*r*.84,r*.14,r*.06,a+Math.PI/2,0,7);q.stroke()}
   q.fillStyle=W;q.beginPath();q.arc(0,0,r*.26,0,7);q.fill();
   q.fillStyle=BLK;q.beginPath();q.arc(0,0,r*.1,0,7);q.fill();
   break;
  case 9: /* سهم فوق درع */
   shFill(r*.8,r*.9,c);
   q.save();shield(r*.8,r*.9);q.clip();
   q.strokeStyle=W;q.lineWidth=Math.max(1.4,r*.22);q.beginPath();
   q.moveTo(-r*.46,-r*.34);q.lineTo(0,r*.3);q.lineTo(r*.46,-r*.34);q.stroke();q.restore();
   shFill(r*.8,r*.9,null,BLK);
   break;
  case 10: /* برج في درع */
   shFill(r*.8,r*.9,W);
   q.save();shield(r*.8,r*.9);q.clip();q.fillStyle=c;q.fillRect(-r,-r*.9,r*2,r*.5);q.restore();
   q.fillStyle=BLK;q.fillRect(-r*.34,r*.02,r*.68,r*.78);
   for(let i=-1;i<=1;i++)q.fillRect(i*r*.34-r*.09,-r*.44,r*.18,r*.5);
   shFill(r*.8,r*.9,null,BLK);
   break;
  default: /* برق */
   ring(r*.98,dk,BLK);ring(r*.82,c,BLK,Math.max(.8,r*.06));
   q.fillStyle=GOLD;q.beginPath();q.moveTo(r*.16,-r*.6);q.lineTo(-r*.36,r*.08);q.lineTo(-r*.02,r*.08);
   q.lineTo(-r*.16,r*.62);q.lineTo(r*.4,-r*.1);q.lineTo(r*.04,-r*.1);q.closePath();q.fill();
   q.strokeStyle=BLK;q.lineWidth=Math.max(.7,r*.06);q.stroke();
   break;
 }
 q.restore();
}
function badgeDataURL(seat,size){try{const cv=document.createElement('canvas');cv.width=cv.height=size;
 drawBadge(size/2,size/2,size*.44,BADGE[seat],TC[seat],cv.getContext('2d'));return cv.toDataURL()}catch(e){return ''}}
function paintNameBadges(){try{[0,1].forEach(seat=>{const u=badgeDataURL(seat,72);if(!u)return;
  ['n'+seat,'nm'+seat].forEach(id=>{const e=$(id);if(!e)return;
   e.style.backgroundImage='url("'+u+'")';e.style.backgroundRepeat='no-repeat';e.style.backgroundSize='1.1em 1.1em';
   e.style.backgroundPosition=(seat? 'right':'left')+' center';
   if(seat)e.style.paddingRight='1.35em';else e.style.paddingLeft='1.35em'})})}catch(e){}}
function paintBadgeBoxes(){
 [0,1].forEach(seat=>{const box=$('bd'+seat);if(box)[...box.children].forEach((b,k)=>{b.classList.toggle('sel',k===BADGE[seat]);
  const c2=b.firstChild,q2=c2&&c2.getContext('2d');if(q2){q2.clearRect(0,0,c2.width,c2.height);drawBadge(c2.width/2,c2.height/2,c2.width*.44,k,TC[seat],q2)}});});
}
function buildBadgePickers(){
 [0,1].forEach(seat=>{const box=$('bd'+seat);if(!box||box.children.length)return;
  for(let k=0;k<NBADGE;k++){const b=document.createElement('button');b.type='button';b.className='bdbtn';b.title='';
   const c2=document.createElement('canvas');c2.width=c2.height=52;b.appendChild(c2);
   b.onclick=()=>{BADGE[seat]=k;paintBadgeBoxes();try{localStorage.setItem('qf_badge'+seat,String(k))}catch(e){}};
   box.appendChild(b)}});
 paintBadgeBoxes();
}
try{BADGE[0]=parseInt(localStorage.getItem('qf_badge0')||'0',10)||0;BADGE[1]=parseInt(localStorage.getItem('qf_badge1')||'1',10)||0;}catch(e){}

function applyColours(){try{document.documentElement.style.setProperty('--c0',TC[0]);document.documentElement.style.setProperty('--c1',TC[1]);
 const n0=$('n0'),n1=$('n1');if(n0)n0.style.background=TC[0];if(n1)n1.style.background=TC[1];
 const c0=$('c0'),c1=$('c1');if(c0)c0.value=TC[0];if(c1)c1.value=TC[1];paintBadgeBoxes();paintNameBadges()}catch(e){}}
const PITCH=['#2a8c42','#237a37'];
function pickColour(seat,val){
 const m=$('cmsg'),inp=seat?$('c1'):$('c0');
 const other=TC[1-seat];
 if(colDist(val,other)<30){
  if(m)m.textContent=L('That colour is too close to the other team - pick a clearly different one.','اللون ده قريب من لون الفريق التاني - اختار لون مختلف بوضوح.');
  if(inp)inp.value=TC[seat];return}
 const pd=Math.min(colDist(val,PITCH[0]),colDist(val,PITCH[1]));
 if(pd<24){
  if(m)m.textContent=L('That colour disappears into the pitch - pick a lighter or darker one.','اللون ده بيغيب في لون الملعب - اختار لون أفتح أو أغمق.');
  if(inp)inp.value=TC[seat];return}
 if(m)m.textContent='';
 TC[seat]=val;applyColours()}
try{const c0=$('c0'),c1=$('c1');
 if(c0)c0.addEventListener('input',function(){pickColour(0,c0.value)});
 if(c1)c1.addEventListener('input',function(){pickColour(1,c1.value)});
 applyColours()}catch(e){}
function setMode(m){try{const r=$('cdrow');if(r)r.style.display=(m==1)?'flex':'none'}catch(e){}
 const on=(m==='online');
 mode=on?2:(+m||2);
 online=on;
 document.body.classList.toggle('online',on);
 const s=(mode==1)&&!on;
 document.body.classList.toggle('solo',s);
 $('l1').style.display=s?'none':'';
 $('lb0').textContent=s?L('You','إنت'):L('Blue','الأزرق');
 if(s&&(!$('i0').value||$('i0').value=='Player 1'||$('i0').value=='لاعب ١'))$('i0').value=L('You','إنت');
 if(!s&&['You','إنت','Player 1','لاعب ١'].indexOf($('i0').value)>=0)$('i0').value=L('Player 1','لاعب ١');
 if($('i1')&&['Player 2','لاعب ٢'].indexOf($('i1').value)>=0)$('i1').value=L('Player 2','لاعب ٢');
 if(on){initNet();}
 setOnlineUI(on);
 if(!on&&net){net.quit();roomCode='';me=-1;}
 try{fitAll();fitQ()}catch(e){}}
$('md').onchange=e=>setMode(e.target.value);setMode(2);
function move(x){bF=bx;bTo=cl(x,.05,.95);bT=0}
const you=w=>mode==1&&w==0,sN=w=>mode==1?(w==0?'you':'the computer'):nm[w],cap1=z=>z.charAt(0).toUpperCase()+z.slice(1);
function resolve(w){done=true;statsPossession(w);nextQ=1.1;for(let p=0;p<2;p++){if(mode==1&&w==1&&p==0)continue;for(let i=0;i<4;i++)if(opts[p][i]==cur.ans)$('b'+p+i).classList.add('ok');if(p!==w)$('h'+p).classList.add('closed')}bp(660,.15);const n=nm[w],d=w?-1:1;
 if(poss==-1){poss=w;toNear(w,.3);speak(you(w)?L('You win the ball!','إنت خدت الكورة!'):L(n+' wins the ball!',n+' خد الكورة!'))}
 else if(poss==w){if(ready(w)){startShoot(w);return}const nb=cl(bx+d*.13,.05,.95);move(bx+d*.13);passBall(w);speak((w==0?nb>=.88:nb<=.12)?(you(w)?L('You\'re in the box!','إنت جوّا منطقة الجزاء!'):L(n+' is in the box!',n+' جوّا منطقة الجزاء!')):pickL([['Lovely pass!','باص جميل!'],['Good ball forward!','كورة حلوة لقدّام!'],['Nice touch, they move up the pitch!','لمسة حلوة وطلعوا بالكورة!'],['Neat passing!','تمرير مضبوط!']]))}
 else{poss=w;toNear(w,.3);speak(you(w)?pickL([['You intercept it!','إنت قطعت الكورة!'],['Great tackle!','تدخل حلو!']]):pickL([[sN(w)+' intercepts!',sN(w)+' قطع الكورة!'],[L('What a tackle by '+sN(w)+'!','تدخل جامد من '+sN(w)+'!'),'تدخل جامد من '+sN(w)+'!']]),1.2);bp(400,.2,'square')}updStatus()}
function localFoul(p){const w=1-p;if(online)return;
 if(foulQueue.length<2)foulQueue.push(w);rocketNext=false;
 msg=L('FOUL!','فاول!');msgCol='#ff9a3c';msgT=1.9;bp(180,.3,'square');
 speak(L('Foul by '+nm[p]+'! Free kick for '+nm[w]+'!','فاول من '+nm[p]+'! ضربة حرة لـ'+nm[w]+'!'),1.2);
 /* الفاول بيتنفذ على طول، مش مستني السؤال اللي بعده */
 setTimeout(function(){try{if(foulQueue.length&&st==='play'){const w2=foulQueue.shift();startShoot(w2,true,cl((Math.random()*2-1)*.22,-.22,.22))}}catch(e){}},900)}
function startShoot(w,free,wallX){statsShot(w);st='shoot';msg='';msgT=0;S={att:w,tx:0,ty:0,fly:false,u:0,dur:1,kx:0,res:null,rt:0,wait:9,sx:0,botK:mode==1&&w==0,kdir:0,kre:0,ktx:0,free:!!free,wallX:wallX||0,rocket:!!rocketNext};rocketNext=false;
 const pickT=(free?['free']:['close','long','free'].filter(function(t){return t!==lastShotType}));
 S.type=pickT[Math.floor(Math.random()*pickT.length)];lastShotType=S.type;
 /* اللي بيشوط واقف على الملعب بعيد عن المرمى، مش جوّاه: المسافة دي بتخلي التسديدة تسديدة */
 const TY={close:{dur:.62,bend:.05,arc:10,y0:278},long:{dur:1.15,bend:.30,arc:34,y0:312},free:{dur:1.05,bend:.32,arc:30,y0:312}}[S.type];
 S.tdur=TY.dur;S.bendK=TY.bend;S.arc=TY.arc;S.y0=TY.y0;
 msgT=1.7;msg=S.rocket?L('ROCKET!','صاروخ!'):S.type==='free'?L('FREE KICK!','ضربة حرة!'):S.type==='close'?L('CLOSE RANGE!','تسديدة من قريب!'):L('LONG SHOT!','تسديدة من بعيد!');hold=[0,0];
 for(let p=0;p<2;p++){$('ob'+p).style.display='none';$('sw'+p).style.display=p==w?'flex':'none';$('kb'+p).style.display='none';   /* مفيش أسهم: الحارس بيجاوب سؤاله */$('q'+p).textContent=p==w?L('Scoring chance!','فرصة تسجيل!'):L('You are the keeper!','إنت الحارس!');unlock(p)}
 if(mode==1&&w==1){$('q0').textContent=L('Drag the ball to shoot!','اسحب الكورة عشان تسدد!');$('sw0').style.display='flex'}
 updStatus();speak(mode==1&&w==1?L('The computer is through on goal! Take the shot, then save it.','الكمبيوتر لوحده قدام المرمى! شوط الكورة وبعدها اصدّها.'):(you(w)?L('You\'re one on one with the keeper! Drag the ball to shoot!','إنت واحد قدام الحارس! اسحب الكورة عشان تسدد!'):L(nm[w]+' is one on one with the keeper! Drag the ball to shoot!',nm[w]+' واحد قدام الحارس! اسحب عشان يسدد!')),1.3);bp(500,.25)}
function backUI(){for(let p=0;p<2;p++){$('ob'+p).style.display='';$('sw'+p).style.display='none';$('kb'+p).style.display='none'}}
let fstreak=[0,0],foulQueue=[];
const RM=(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches),pwOf=sp=>cl((sp-.35)/1.15,0,1),KEEP_SPEED=.95;
/* ===== انحناءة التسديدة من شكل السحبة =====
   curveOf: أقصى انحراف للمسار عن الخط المستقيم بين أول نقطة وآخر نقطة، كنسبة من طول الوتر.
   12% انحراف = انحناءة كاملة (1). سحبة مستقيمة = 0، فالكورة تروح مستقيمة زي ما هي.
   الإشارة: موجب = الإصبع بيتقوس ناحية يمين الشاشة، فالكورة بتنحنى ناحية اليمين برضه. */
function curveOf(pts){if(!pts||pts.length<3)return 0;
 const a=pts[0],b=pts[pts.length-1],dx=b.x-a.x,dy=b.y-a.y,L=Math.hypot(dx,dy);
 if(L<40)return 0;
 const nx=-dy/L,ny=dx/L;let best=0;
 for(let i=1;i<pts.length-1;i++){const d=(pts[i].x-a.x)*nx+(pts[i].y-a.y)*ny;if(Math.abs(d)>Math.abs(best))best=d}
 return cl(best/L/.12,-1,1)}
const BEND_MAX=.070;   /* أقصى تقويسة: 7% من عرض الملعب (~63px على 900) — باينة ومسيطر عليها */
function bendOf(cb,tx,pw){const b=(cb==null||!isFinite(cb))?(tx>=0?1:-1)*(0.022+0.030*cl(pw||0,0,1)):cl(+cb,-1,1)*BEND_MAX;return b*CW}
function shotAt(tx,ty,dur,pw,cb){if(st!='shoot'||S.fly)return;S.tx=cl(tx,-1,1);S.ty=cl(ty,.06,1.15);S.pw=cl(pw||0,0,1);
 if(S.rocket)S.pw=1;   /* الصاروخ أقوى وأسرع من أي تسديدة عادية */
 S.dur=(S.tdur||dur)*(1.15-0.30*S.pw)*(S.rocket?.62:1);S.fly=true;
 /* الانحناءة من شكل السحبة: مقوّسة يمين/شمال على قد ما الإصبع قوّس، ومستقيمة لو السحبة مستقيمة */
 S.bend=bendOf(cb,S.tx,S.pw);S.u=0;window.__qshot=S.type;S.spk=false;S.geo=shotGeo(cl(tx,-1,1),cl(ty,.06,1.15));
 if(!S.geo)openSaveLocal(S.att);if(S.botK){S.kre=.16+Math.random()*.22;S.ktx=cl(tx+(Math.random()*2-1)*.26,-.45,.45);S.kdir=0}bp(300,.15,'square');swell(.62,2.4);speak(pick(['He shoots!','Here comes the shot!']),1.4)}
function swipe(p,nx,ny,sp,cb){ if(online)return swipeOnline(p,nx,ny,sp,null,cb);if(st!='shoot'||S.att!=p)return;shotAt(cl(nx*2.2,-1,1),cl(ny*1.4,.06,1.15),cl(1.25-sp*.5,.55,1.25),pwOf(sp),cb)}
/* برّه/عارضة/حائط: النتيجة من الشكل الهندسي. على المرمى: الحارس بيجاوب. */
function shotGeo(tx,ty){const sh=S;
 if((Math.abs(Math.abs(tx)-.5)<.03&&ty<1.02)||(Math.abs(ty-1)<.04&&Math.abs(tx)<.5))return 'post';
 if(Math.abs(tx)>.58)return 'wide';if(ty>1)return 'over';
 if(sh.free&&Math.abs(tx-(sh.wallX||0))<.115&&ty<.62)return 'wall';
 return null}
/* سؤال الحارس في اللعب المحلي: نفس الميكانيكا، ٥ ثواني، والقرار واحد */
let SV=null;
function openSaveLocal(w){
 let it=gen(topic,2),k=0;while(k++<5&&cur&&it.q===cur.q)it=gen(topic,2);
 const o=shf(it.o.slice());
 SV={seat:1-w,q:it.q,o:o,correct:o.indexOf(it.ans),t:5,res:null};
 const who=(mode==1)?0:1-w;      /* في السولو نفس الطالب بيجاوب */
 S.svSeat=who;
 $('q'+who).innerHTML=fmt(it.q);
 opts[who]=o.slice();
 for(let i=0;i<4;i++){const b=$('b'+who+i),v=o[i];b.classList.remove('ok','no');b.style.display=v===undefined?'none':'';b.lastChild.style.fontSize='';b.lastChild.innerHTML='<bdi dir=auto>'+(v===undefined?'':fmt(esc(v)))+'</bdi>';b.lastChild.dataset.raw=v===undefined?'':String(v)}
 $('ob'+who).style.display='grid';$('kb'+who).style.display='none';$('sw'+who).style.display='none';
 saveBar(who,1);
 updStatus();
}
function answerSaveLocal(p,i){
 if(!SV||SV.res)return;
 SV.res=(i===SV.correct)?'save':'goal';
 for(let k=0;k<4;k++)if(k===SV.correct)$('b'+p+k).classList.add('ok');
 if(S.u>=1)finishShot(SV.res);
}
function finishShot(r){const k=1-S.att;hideSaveBar();
 S.res=r;S.rt=0;S.sx=S.kx;
 if(r=='goal'){score[S.att]++;updScore();startCeleb(S.att);msg=L('GOAL!','جووول!');msgCol='#5ce08a';msgT=2.8;speak(you(S.att)?pickL([['What a strike!','تسديدة جامدة!'],['You score!','إنت سجلت!'],['Unbelievable!','حاجة مش معقولة!']]):pickL([[L('What a strike by '+sN(S.att)+'!','تسديدة جامدة من '+sN(S.att)+'!'),'تسديدة جامدة من '+sN(S.att)+'!'],[L('It\'s in! '+cap1(sN(S.att))+' finds the net!','جووول! '+cap1(sN(S.att))+' في الشبكة!'),'جووول! '+cap1(sN(S.att))+' في الشبكة!'],['Unbelievable from '+sN(S.att)+'!','حاجة مش معقولة من '+sN(S.att)+'!']]),2,L('Goaaal! Goal! Goal!','جوووول! جول! جول!'));roar(3);swell(.5,3.4);bp(660,.5,'triangle');poss=-1;bx=bF=bTo=.5;bT=1;kickoff();kickoff()}
 else{msg=r=='save'?L('SAVED!','تصدي!'):r=='post'?L('OFF THE POST!','في القائم!'):r=='wide'?L('WIDE!','برّه!'):r=='wall'?L('BLOCKED BY THE WALL!','الحائط صدّها!'):L('OVER THE BAR!','فوق العارضة!');msgCol=r=='save'?'#7fc4ff':r=='post'?'#ffd84a':r=='wall'?'#ff9a5a':'#ffb04a';msgT=2.6;speak(r=='save'?(you(k)?L('What a save!','تصدي جامد!'):L('What a save by '+sN(k)+'!','تصدي جامد من '+sN(k)+'!')):r=='post'?L('It hits the post!','خبطت في القائم!'):r=='wide'?L('Oh, just wide!','برّه بشويش!'):L('Over the bar!','فوق العارضة!'),1.5,r=='save'?L('Oh! Brilliant!','أوه! تحفة!'):L('Ooooh!','أووووه!'));bp(220,.3);if(r=='save'){roar(1.4);swell(.3,1.6)}else swell(.28,1.4);poss=k;bx=bF=bTo=k?.7:.3;bT=1;holdNear(k)}}
let paused=false;
function timeUp(){ if(done)return;done=true;nextQ=1.1;for(let p=0;p<2;p++){$('h'+p).classList.add('closed')}msg=L('TIME UP','الوقت خلص');msgCol='#ffd84a';msgT=1.5;updStatus()}
function revealAnswer(){ if(done)return;done=true;nextQ=1.7;for(let p=0;p<2;p++)for(let i=0;i<4;i++)if(opts[p][i]==cur.ans)$('b'+p+i).classList.add('ok');msg=L('ANSWER','الإجابة');msgCol='#9fe6b4';msgT=1.5;speak(L('The answer is '+cur.ans,'الإجابة هي '+cur.ans),1.2)}
/* الإيقاف: محلياً بيوقف اللعبة على الجهاز، وأونلاين بيتبعت للخادم فيوقف
   الساعة والسؤال عند الاتنين. نفس الزرار ونفس الشاشة في الحالتين. */
function paintPause(){const o=$('pauseov');if(o)o.style.display=paused?'flex':'none';
 if(paused){try{speechSynthesis.cancel()}catch(e){}stopAmb()}else startAmb()}
function setPaused(on){on=!!on;
 if(st!='play'&&st!='shoot')return;
 if(online){if(!net)return;net.send({t:'pause',on:on});return}
 if(on===paused)return;
 paused=on;paintPause()}
function restartMatch(){ if(online)return;setPaused(false);const b=$('go');if(b&&b.onclick)b.onclick()}
let mtMode='desc',endHead='',endScore=[0,0];
let rocketNext=false,curSave=null,tenseUp=0;
/* ===== احتفال الهدف: صاحب الهدف يرفع إيديه ويجري، والزمايل يجوا ناحيته، وبعدها الكل يرجع ===== */
let msgPop=0,CEL=null;
function startCeleb(t){let bi=0,bd=9;for(let i=0;i<TEAM_N;i++){const p=T[t][i],d=t?p.u:1-p.u;if(d<bd){bd=d;bi=i}}
 /* الاحتفال بيبدأ لما الكاميرا ترجع للملعب (بعد لقطة الهدف)، مش وهو لسه في لقطة الشوت */
 CEL={t:t,i:bi,at:performance.now()+2500};msgPop=performance.now()}
/* شريط الخمس ثواني: بيجري لحد ما الحارس يجاوب أو الوقت يخلص */
let svBar=null;
function saveBar(who,frac){const h=$('h'+who);if(!h)return;
 if(!svBar){svBar=document.createElement('div');svBar.id='svbar';
  svBar.style.cssText='height:9px;border-radius:5px;background:linear-gradient(90deg,#ff5a3c,#ffd84a);margin:2px 0 8px;box-shadow:0 0 10px rgba(255,140,60,.75);transition:width .12s linear'}
 if(svBar.parentNode!==h)h.insertBefore(svBar,h.firstChild);
 svBar.style.width=(cl(frac,0,1)*100).toFixed(1)+'%'}
function hideSaveBar(){if(svBar&&svBar.parentNode)svBar.parentNode.removeChild(svBar)}
/* شريط نافذة الصاروخ: بيبان في كل سؤال طول ما الكورة في نص ملعب الخصم */
let rockBar=null;
function rockWindowBar(who,frac){const h=$('h'+who);if(!h)return;
 if(!rockBar){rockBar=document.createElement('div');rockBar.id='rockbar';
  rockBar.style.cssText='height:7px;border-radius:4px;background:linear-gradient(90deg,#ffb347,#ff6a3c);margin:0 0 6px;opacity:.92;transition:width .12s linear'}
 if(rockBar.parentNode!==h)h.insertBefore(rockBar,h.firstChild);
 rockBar.style.width=(cl(frac,0,1)*100).toFixed(1)+'%'}
function hideRockBar(){if(rockBar&&rockBar.parentNode)rockBar.parentNode.removeChild(rockBar)}
/* الصاروخ: الكورة بتتشاط فجأة على مرمى الخصم، والخصم بيدافع بسؤال في ٥ ثواني */
function fireRocketLocal(w){
 if(st!=='play'&&st!=='shoot')return;
 rocketNext=true;st='play';startShoot(w);
 const side=Math.random()<.5?-1:1;shotAt(cl(side*(.34+Math.random()*.10),-.46,.46),.93,1,1);}
/* ===== إحصائيات الماتش: بتتجمع من نفس الأحداث في الأونلاين واللوكال ===== */
let ST=null,missPend=[null,null];
function okAnswerText(seat){ try{ const b=document.querySelector('#ob'+seat+' button.ok'); if(!b||!b.lastChild)return ''; const r=b.lastChild.dataset?b.lastChild.dataset.raw:''; return r?String(r).trim():String(b.lastChild.textContent).trim() }catch(e){ return '' } }
function statsInit(){ ST={poss:[0,0],wins:[0,0],shots:[0,0],saves:[0,0],att:[0,0],ok:[0,0],fast:[null,null],streak:[0,0],best:[0,0],miss:[],q0:0,qkey:null} }
function statsQStart(){ if(!ST)statsInit(); ST.q0=performance.now(); ST.cur={q:'',ans:'',got:[false,false]} }
function statsAnswer(p,right){ if(!ST)return; ST.att[p]++; if(right){ ST.ok[p]++; ST.streak[p]++; if(ST.streak[p]>ST.best[p])ST.best[p]=ST.streak[p]; const t=(performance.now()-(ST.q0||performance.now()))/1000; if(ST.fast[p]==null||t<ST.fast[p])ST.fast[p]=t; } else { ST.streak[p]=0 } }
function statsPossession(p){ if(!ST)return; if(p>=0)ST.wins[p]++ }
function statsTick(dt){ if(ST&&poss>=0&&st==='play')ST.poss[poss]+=dt }
function statsShot(p){ if(ST)ST.shots[p]++ }
function statsSave(p){ if(ST)ST.saves[p]++ }
function statsMiss(q,ans,who){ if(!ST)return; const key=String(q).slice(0,80)+'|'+String(ans); if(ST.qkey===key)return; ST.qkey=key; ST.miss.push({q:q,ans:ans,who:who}) }
function statsTotals(){ const t={poss:[0,0],shots:[0,0],saves:[0,0],att:[0,0],ok:[0,0],fast:[null,null],best:[0,0]}; if(!ST)return t;
  t.poss=ST.poss.slice();t.shots=ST.shots.slice();t.saves=ST.saves.slice();t.att=ST.att.slice();t.ok=ST.ok.slice();t.fast=ST.fast.slice();t.best=ST.best.slice(); return t }
function fmtPct(a,b){ if(!b)return L('—','—'); return Math.round(a*100/b)+'%' }
function endStatsHtml(){
  const t=statsTotals(), tot=t.poss[0]+t.poss[1];
  const row=(label,a,b)=>'<tr><td>'+label+'</td><td>'+a+'</td><td>'+b+'</td></tr>';
  let html='<thead><tr><th></th><th>'+esc(nm[0])+'</th><th>'+esc(mode==1&&!online?L('Computer','الكمبيوتر'):nm[1])+'</th></tr></thead><tbody>';
  html+=row(L('Score','النتيجة'),score[0],score[1]);
  html+=row(L('Possession','الاستحواذ'),tot?Math.round(t.poss[0]*100/tot)+'%':L('—','—'),tot?Math.round(t.poss[1]*100/tot)+'%':L('—','—'));
  html+=row(L('Shots','التسديدات'),t.shots[0],t.shots[1]);
  html+=row(L('Saves','التصديات'),t.saves[0],t.saves[1]);
  html+=row(L('Answer accuracy','دقة الإجابات'),fmtPct(t.ok[0],t.att[0]),fmtPct(t.ok[1],t.att[1]));
  html+=row(L('Fastest answer','أسرع إجابة'),t.fast[0]!=null?t.fast[0].toFixed(1)+'s':L('—','—'),t.fast[1]!=null?t.fast[1].toFixed(1)+'s':L('—','—'));
  html+=row(L('Best streak','أطول سلسلة'),t.best[0],t.best[1]);
  html+='</tbody>';
  return html;
}
function endPomText(){
  const t=statsTotals();
  const pts=[0,1].map(function(p){ return score[p]*3 + t.saves[p]*1.5 + t.ok[p]*0.6 + (t.fast[p]!=null?1:0) });
  let best=pts[0]===pts[1]?-1:(pts[0]>pts[1]?0:1);
  if(best<0)return '';
  return L('Player of the match','لاعب الماتش')+': '+esc(best===0?nm[0]:(mode==1&&!online?L('Computer','الكمبيوتر'):nm[1]));
}
function endMissHtml(){
  if(!ST||!ST.miss.length)return '<div class="endm">'+L('No missed questions.','مفيش أسئلة اتغلط فيها.')+'</div>';
  return ST.miss.slice(-40).map(function(m){
    const who=m.who===2?L('both','الاتنين'):esc(m.who===0?nm[0]:(mode==1&&!online?L('Computer','الكمبيوتر'):nm[1]));
    return '<div class="endm">'+m.q+' — <b>'+fmt(esc(m.ans))+'</b> · <i>'+L('missed by','غلط فيها')+' '+who+'</i></div>';
  }).join('');
}
function showEnd(){
  const ov=$('endov'); if(!ov) return;
  if($('endhead'))$('endhead').textContent=endHead;
  if($('endtable'))$('endtable').innerHTML=endStatsHtml();
  if($('endpom'))$('endpom').textContent=endPomText();
  if($('endmiss')){ $('endmiss').innerHTML=endMissHtml(); $('endmiss').style.display='none' }
  if($('endrev'))$('endrev').textContent=L('Review mistakes','راجع الأخطاء');
  ov.style.display='flex';
}
function hideQuestionPanels(){
  try{
    for(let p=0;p<2;p++){ const q=$('q'+p); if(q)q.textContent=''; const ob=$('ob'+p); if(ob)ob.style.display='none'; const sw=$('sw'+p); if(sw)sw.style.display='none'; const kb=$('kb'+p); if(kb)kb.style.display='none' }
  }catch(e){}
}
function endHtml(){return endHead+'<br>'+L('Final score: ','النتيجة النهائية: ')+endScore[0]+' - '+endScore[1]}
function renderMt(){const m=$('mt');if(!m)return;if(mtMode==='desc')m.innerHTML=t('menu_desc');else if(mtMode==='end')m.innerHTML=endHtml();else m.innerHTML='Quiz Football'}
function exitMatch(){ if(online){leaveRoom();return}setPaused(false);st='menu';stopAmb();$('menu').style.display='flex';mtMode='brand';renderMt();$('go').textContent=L('Start match','ابدأ الماتش')}
function finish(){ if(online)return;st='end';hideQuestionPanels();const r=score[0]>score[1]?(mode==1?L('You win!','إنت كسبت!'):L(''+nm[0]+' wins!',''+nm[0]+' كسب!')):score[1]>score[0]?(mode==1?L('The computer wins this one!','الكمبيوتر كسب المرة دي!'):L(''+nm[1]+' wins!',''+nm[1]+' كسب!')):L('It\'s a draw!','تعادل!');endHead=r;endScore=score.slice();mtMode='end';renderMt();showEnd();$('go').textContent=L('Play again','العب تاني');$('menu').style.display='flex';speak('Full time! '+r.replace(/[^\w\s!\']/g,''));bp(880,.5,'triangle');roar(2);stopAmb()}
function wireMatchButtons(){
 const pb=$('pauseb');if(pb)pb.onclick=()=>setPaused(!paused);
 const rs=$('presb');if(rs)rs.onclick=()=>setPaused(false);
 const rt=$('prest');if(rt)rt.onclick=restartMatch;
 const ex=$('pexit');if(ex)ex.onclick=exitMatch;
}
$('go').onclick=()=>{ if(online)return;try{if(!document.fullscreenElement&&document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(function(){})}catch(e){}setMode($('md').value);nm=[$('i0').value||(mode==1?L('You','إنت'):L('Player 1','لاعب ١')),mode==1?L('Computer','الكمبيوتر'):($('i1').value||L('Player 2','لاعب ٢'))];topic=$('tp').value;try{statPing('/q/play',{v:statVid(),bank:topic,mode:'local'})}catch(e){}deckB={};qNo=0;goalsTo=+$('gl').value;timeLeft=+$('tl').value;talk=$('cm').checked;firstQ=true;botT=0;botAns=false;try{if(R2&&R2.setTier&&$('qt'))R2.setTier($('qt').value)}catch(e){}statsInit();startAmb();$('snd').textContent='\u266A';$('snd').style.textDecoration=talk?'none':'line-through';score=[0,0];fstreak=[0,0];poss=-1;bx=bF=bTo=.5;bT=1;kickoff();st='play';initTeams();
 for(let p=0;p<2;p++)$('nm'+p).textContent=nm[p];$('n0').textContent=nm[0];$('n1').textContent=(mode==1?'AI \u00b7 ':'')+nm[1];updScore();backUI();$('menu').style.display='none';half=1;halfDone=false;halfLen=Math.max(15,Math.round(timeLeft/2));startKickoff(0);speak(L('Welcome to the stadium! Kick off! First to answer wins the ball.','أهلاً بيكم في الملعب! ضربة البداية! أول واحد يجاوب ياخد الكورة.'))};
addEventListener('keydown',e=>{ if(online)return;if(e.repeat)return;for(let p=0;p<2;p++){if(mode==1&&p==1)continue;const i=KEYS[p].indexOf(e.code);if(i<0||(st!='play'&&st!='shoot'))continue;e.preventDefault();
 if(st=='play')answer(p,i);else if(S.att==p){const s=SH[i];shotAt(s[0],s[1],s[2],.55)}else{if(i==0)hold[p]=-1;if(i==2)hold[p]=1}}});
addEventListener('keyup',e=>{for(let p=0;p<2;p++){const i=KEYS[p].indexOf(e.code);if((i==0&&hold[p]==-1)||(i==2&&hold[p]==1))hold[p]=0}});
function startKickoff(team){st='kickoff';koT=0;koTeam=team;offPitch=0;poss=-1;bx=bF=bTo=.5;bT=1;kickoff();initTeams();
 koPass=0;koA=2;koB=3;
 try{const d=dirOf(team),A=T[team][koA],B=T[team][koB];
  if(A&&B){koFrom=[[A.u,A.v],[B.u,B.v]];
   A.u=.5-d*.030;A.v=.5;A.ph=0;A.sp=0;A.f=d;
   B.u=.5-d*.075;B.v=.5+.055;B.ph=1.7;B.sp=0;B.f=d}}catch(e){}
 msg=team?L('KICK OFF - '+nm[1],'ضربة البداية - '+nm[1]):L('KICK OFF - '+nm[0],'ضربة البداية - '+nm[0]);msgT=1.5;msgY=-118;
 try{speak(L('Kick off!','ضربة البداية!'),.6)}catch(e){}}
function startHalfTime(){st='halftime';halfT=0;halfSwapped=false;msg=L('HALF TIME','راحة بين الشوطين');msgT=2.6;
 for(let p=0;p<2;p++)try{$('h'+p).classList.add('closed')}catch(e){}
 try{speak(L('Half time. '+nm[0]+' '+score[0]+', '+nm[1]+' '+score[1]+'.','راحة بين الشوطين. '+nm[0]+' '+score[0]+'، '+nm[1]+' '+score[1]+'.'),.7)}catch(e){}}
function update(dt){ if(paused)return;if(online)return updateOnline(dt);if(st=='menu'||st=='end')return;
 if(st==='kickoff'){koT+=dt;msgT=Math.max(0,msgT-dt);
  const kA=T[koTeam]&&T[koTeam][koA],kB=T[koTeam]&&T[koTeam][koB];
  if(kA&&kB){const kd=dirOf(koTeam),e=Math.min(1,koT/.55),k=1-(1-e)*(1-e);
   kA.u=koFrom[0][0]+((.5-kd*.030)-koFrom[0][0])*k;kA.v=koFrom[0][1]+(.5-koFrom[0][1])*k;
   kB.u=koFrom[1][0]+((.5-kd*.075)-koFrom[1][0])*k;kB.v=koFrom[1][1]+((.5+.055)-koFrom[1][1])*k;
   if(!koPass&&koT>=1.0){koPass=1;try{bp(300,.1,'triangle')}catch(e){}}
   if(koPass){const p=Math.min(1,(koT-1.0)/.32);
    bu=.5+(kB.u-.5)*p;bv=.5+(kB.v-.5)*p;
    if(p>=1)H={t:koTeam,i:koB}}}
  /* وقت السنترة: كل فريق واقف في أرضه، محدش بيعدّي خط النص */
  for(let t=0;t<2;t++){const dd=dirOf(t);
   for(let i=0;i<TEAM_N;i++){const p=T[t][i];if(!p)continue;
    if(dd>0){if(p.u>.5-.02){p.u=1-p.u;if(p.u>.5-.02)p.u=.5-.02;if(p.u<.03)p.u=.03}}
    else{if(p.u<.5+.02){p.u=1-p.u;if(p.u<.5+.02)p.u=.5+.02;if(p.u>.97)p.u=.97}}}}
  if(koT>=1.5){st='play';msgY=0;backUI();newQ()}return}
 if(st==='halftime'){halfT+=dt;
  offPitch=halfT<0.8?halfT/0.8:(halfT<1.9?1:(halfT<2.7?1-(halfT-1.9)/0.8:0));
  if(halfT>2.1&&!halfSwapped){halfSwapped=true;half=2;initTeams()}
  if(halfT>=3.3)startKickoff(1);
  return}
 /* clock pause: no time runs off while a shot is in the air, being judged, celebrated or reset for kickoff */
 const clkPaused=st=='shoot'&&(S.fly||S.res!=null);
 statsTick(dt);
 if(!clkPaused)timeLeft=Math.max(0,timeLeft-dt);msgT-=dt;capT-=dt;
 if(half===1&&!halfDone&&timeLeft<=halfLen){halfDone=true;startHalfTime();return}
 $('tm').textContent=Math.floor(timeLeft/60)+':'+String(Math.floor(timeLeft%60)).padStart(2,'0');
 if(st=='play'){for(let p=0;p<2;p++)if(tk[p]>0){tk[p]-=dt;if(tk[p]<=0)unlock(p)}
  /* نافذة الصاروخ: الكورة عدّت نص ملعب الخصم والسؤال لسه في أول ٥ ثواني */
  {const el2=(performance.now()-(ST&&ST.q0||0))/1000;let shown=false;
   for(let p=0;p<2;p++){if(poss===p&&!done&&el2<5&&(p===0?bx>.52:bx<.48)){rockWindowBar(p,1-el2/5);shown=true}}
   if(!shown)hideRockBar()}
  if(mode==1&&!done&&botT>0){botT-=dt;const pr=botD>0?cl(1-botT/botD,0,1):1;$('bb1').firstChild.style.width=(pr*100).toFixed(0)+'%';if(botT<=0){$('bb1').firstChild.style.width='100%';botAnswer()}}
  bT=Math.min(1,bT+dt*3);bx=bF+(bTo-bF)*(1-Math.pow(1-bT,2));sim(dt);
  if(done){nextQ-=dt;if(nextQ<=0)newQ()}else{qT-=dt;if(qT<3.2&&!tenseUp){tenseUp=1;crowd(ambBase*1.55,.7)}if(qT<=0){timeUp();}}
  if(timeLeft<=0)finish()}
 else if(st=='shoot'){const k=1-S.att;
  if(SV&&!SV.res){SV.t-=dt;saveBar(S.svSeat,cl(SV.t/5,0,1));if(SV.t<=0){SV.res='goal';if(S.u>=1)finishShot('goal')}}
  if(!S.botK)S.kx=cl(S.kx+hold[k]*dt*KEEP_SPEED,-.42,.42);
  if(S.botK&&S.fly&&S.res==null&&S.u*S.dur>S.kre){const d=S.ktx-S.kx,stp=Math.min(Math.abs(d),1.15*dt);S.kx=cl(S.kx+Math.sign(d)*stp,-.42,.42);S.kdir=Math.sign(d)}
  if(!S.fly){S.wait-=dt;
   /* الكورة بتستنى الطالب. لو استنى كتير في الفري كيك بنقوله اسحب */
   if(!S.hintSaid&&S.free&&S.wait<5&&mode!==1&&(S.att===0||S.att===1)&&!(mode==1&&S.att===1)){S.hintSaid=true;
    msg=L('Drag the ball to take the free kick','اسحب الكورة عشان تشوط الفري كيك');msgT=2.4;msgCol='#ffd84a'}}
  /* مفيش تسديدة أوتوماتيك خالص: الكورة بتستنى اللاعب في كل الأوضاع */
  else if(S.res==null){S.u+=dt/S.dur;if(S.u>=1){S.u=1;if(S.geo)finishShot(S.geo);else if(SV&&SV.res)finishShot(SV.res)}}
  else{S.rt+=dt;if(S.rt>2.7){if(score[0]>=goalsTo||score[1]>=goalsTo||timeLeft<=0)finish();else{st='play';backUI();newQ()}}}}}
function fig(x,y,s,c,tc,num,sw,f,hd,tm,lean,arms){if(R2&&R2.fig){R2.fig(x,y,s,{c,tc,num,sw,arms,tm});return}g.save();g.translate(x,y);g.scale(s,s);
 if(hd){g.strokeStyle='rgba(255,255,255,.8)';g.lineWidth=3;g.beginPath();g.ellipse(0,0,17+Math.sin(tm*8)*2,6,0,0,7);g.stroke()}
 g.fillStyle='rgba(0,0,0,.3)';g.beginPath();g.ellipse(0,0,12,4,0,0,7);g.fill();
 if(lean){g.translate(0,-22);g.rotate(lean);g.translate(0,22)}g.lineCap='round';
 g.strokeStyle='#e0ac84';g.lineWidth=4;g.beginPath();g.moveTo(-4,-14);g.lineTo(-4+sw*8,-1);g.moveTo(4,-14);g.lineTo(4-sw*8,-1);g.stroke();
 g.strokeStyle='#222';g.lineWidth=5;g.beginPath();g.moveTo(-4+sw*8,-1);g.lineTo(-4+sw*8+f*3,-1);g.moveTo(4-sw*8,-1);g.lineTo(4-sw*8+f*3,-1);g.stroke();
 g.strokeStyle='#e0ac84';g.lineWidth=3.5;g.beginPath();if(arms){g.moveTo(-9,-34);g.lineTo(-17,-54);g.moveTo(9,-34);g.lineTo(17,-54)}else{g.moveTo(-9,-34);g.lineTo(-11-sw*5,-23);g.moveTo(9,-34);g.lineTo(11+sw*5,-23)}g.stroke();
 if(arms){g.fillStyle='#fff';g.beginPath();g.arc(-17,-55,3.6,0,7);g.arc(17,-55,3.6,0,7);g.fill()}
 g.fillStyle='#fff';g.fillRect(-8,-21,16,8);g.fillStyle=c;g.beginPath();g.rect(-9,-40,18,20);g.fill();
 g.fillStyle=tc;g.font='bold 11px Tahoma';g.textAlign='center';g.fillText(num,0,-26);
 g.fillStyle='#e0ac84';g.beginPath();g.arc(0,-46,6.5,0,7);g.fill();g.fillStyle='#2a1a10';g.beginPath();g.arc(0,-47,6.5,Math.PI,0);g.fill();
 if(hd){g.fillStyle='#ffd84a';g.beginPath();g.moveTo(0,-58);g.lineTo(-5,-67);g.lineTo(5,-67);g.fill()}g.restore()}
function cornerFlags(tm){
 [[0,0],[0,1],[1,0],[1,1]].forEach(([u,v])=>{
  const q=Pr(u,v),s=Sc(v),h=27*s;
  g.strokeStyle='rgba(255,255,255,.95)';g.lineWidth=2;g.beginPath();g.moveTo(q[0],q[1]);g.lineTo(q[0],q[1]-h);g.stroke();
  const fw=(u?1:-1)*13*s,wav=Math.sin(tm*3+u*2+v)*1.5*s;
  g.fillStyle='#ffd84a';g.beginPath();g.moveTo(q[0],q[1]-h);g.lineTo(q[0]+fw,q[1]-h+5*s+wav);g.lineTo(q[0],q[1]-h+11*s);g.closePath();g.fill();
  g.strokeStyle='rgba(0,0,0,.35)';g.lineWidth=1;g.stroke();
 });
}
function sprite(t,i,tm){const p=T[t][i],q=Pr(p.u,p.v),s=Sc(p.v)*.85;if(offPitch)q[1]+=offPitch*320*s;
 /* احتفال الهدف: صاحب الهدف إيديه فوق ويجري، والزمايل بيقربوا منه، وبعد ٥.٦ ثانية الكل بيرجع مكانه */
 let arms=0,fac=p.f,ox=0,oy=0;
 if(CEL&&CEL.t===t){const age=Math.max(0,(performance.now()-CEL.at)/1000);
  if(age<4.2){const sc=T[CEL.t][CEL.i],sq=Pr(sc.u,sc.v);
   if(i===CEL.i){arms=1;fac=Math.sin(age*7)>=0?1:-1;ox=Math.sin(age*8)*7*s;oy=-Math.abs(Math.sin(age*8))*7*s}
   else{const k=Math.min(.6,age*.45);ox=(sq[0]-q[0])*k;oy=(sq[1]-q[1])*k*.65}}}
 fig(q[0]+ox,q[1]+oy,s,i==0?'#f2c230':TC[t],i==0?'#222':'#fff',i+1,Math.sin(p.ph)*Math.min(1,p.sp/.12),fac,H&&H.t==t&&H.i==i,tm,0,arms);
 if(poss==t&&i>0&&!(H&&H.t==t&&H.i==i)){g.fillStyle=t?'#ff5a5a':'#5a96ff';g.strokeStyle='#fff';g.lineWidth=1.5;g.beginPath();g.moveTo(q[0],q[1]-52*s);g.lineTo(q[0]-5*s,q[1]-61*s);g.lineTo(q[0]+5*s,q[1]-61*s);g.closePath();g.fill();g.stroke()}}

function drawShooter(){
 if(!ballScr)return;
 const t=(online?me:S.att);
 fig(ballScr.x-22,ballScr.y+13,1.6,TC[t]||'#2f6df0','#fff',t+1,0,dirOf(t),true,0,0,0);
}
function drawAim(){
 if(!dragAim)return;
 const b=ballScr; if(!b)return;
 const dx=dragAim.dx, dy=dragAim.dy, len=Math.hypot(dx,dy);
 if(len<6)return;
 const ux=dx/len, uy=dy/len, L2=Math.min(150,len);
 const ex=b.x+ux*L2, ey=b.y+uy*L2;
 g.save();
 g.setLineDash([9,7]); g.lineWidth=4; g.strokeStyle='rgba(255,216,74,.95)';
 /* المعاينة بتتقوّس مع الإصبع: نفس اتجاه انحناءة الكورة */
 const bp=cl(dragCb||0,-1,1)*BEND_MAX*CW*(L2/300);
 g.beginPath(); g.moveTo(b.x,b.y);
 if(Math.abs(bp)>1.5)g.quadraticCurveTo((b.x+ex)/2+bp*2,(b.y+ey)/2,ex,ey); else g.lineTo(ex,ey);
 g.stroke();
 g.setLineDash([]);
 const a=Math.atan2(uy,ux);
 g.fillStyle='rgba(255,216,74,.95)';
 g.beginPath(); g.moveTo(ex+Math.cos(a)*13,ey+Math.sin(a)*13);
 g.lineTo(ex+Math.cos(a+2.5)*11,ey+Math.sin(a+2.5)*11);
 g.lineTo(ex+Math.cos(a-2.5)*11,ey+Math.sin(a-2.5)*11);
 g.closePath(); g.fill();
 const pw=cl(len/160,0,1);
 const by=b.y-46;
 g.fillStyle='rgba(0,0,0,.55)'; g.fillRect(b.x-52,by,104,12);
 g.fillStyle=pw>.8?'#ff6b4a':pw>.45?'#ffd84a':'#7fd6a0'; g.fillRect(b.x-52,by,104*pw,12);
 g.strokeStyle='rgba(255,255,255,.8)'; g.lineWidth=2; g.strokeRect(b.x-52,by,104,12);
 g.restore();
}
let ballSpin=0;
function pentPath(cc,cx,cy,rad,a0){cc.beginPath();for(let i=0;i<5;i++){const a=a0+i*Math.PI*2/5,qx=cx+Math.cos(a)*rad,qy=cy+Math.sin(a)*rad;i?cc.lineTo(qx,qy):cc.moveTo(qx,qy)}cc.closePath()}
/* كورة كلاسيكية: أبيض + خماسيات سودا، بتلف مع الحركة */
function panelBall(x,y,r,rot){if(r<2.2)return;g.save();g.translate(x,y);g.rotate(rot||0);
 const gr=g.createRadialGradient(-r*.32,-r*.38,r*.12,0,0,r*1.02);gr.addColorStop(0,'#ffffff');gr.addColorStop(.72,'#f4f5f6');gr.addColorStop(1,'#c6cad0');
 g.fillStyle=gr;g.beginPath();g.arc(0,0,r,0,7);g.fill();
 g.fillStyle='#161a1f';pentPath(g,0,0,r*.44,-Math.PI/2);g.fill();
 for(let i=0;i<5;i++){const a=-Math.PI/2+i*Math.PI*2/5;pentPath(g,Math.cos(a)*r*.78,Math.sin(a)*r*.78,r*.34,a+Math.PI/2);g.fill()}
 g.strokeStyle='rgba(22,26,31,.5)';g.lineWidth=Math.max(.55,r*.055);g.beginPath();g.arc(0,0,r*.94,0,7);g.stroke();
 g.globalAlpha=.55;g.fillStyle='#fff';g.beginPath();g.ellipse(-r*.34,-r*.42,r*.33,r*.2,-.6,0,7);g.fill();g.globalAlpha=1;
 g.restore()}
function ballAt(x,y,r){g.save();g.fillStyle='rgba(0,0,0,.35)';g.beginPath();g.arc(x,y,r*1.02,0,7);g.fill();g.restore();panelBall(x,y,r,ballSpin)}
function mkBG2(){if(R2){const rc=R2.shootBG();if(rc)return rc}const c=document.createElement('canvas');c.width=CW;c.height=CH;const x=c.getContext('2d');x.fillStyle='#0a1124';x.fillRect(0,0,CW,CH);
 const pal=['#d33','#eee','#2b6cd9','#f2c230','#3aa05a','#f84','#555'];
 for(let r=0;r<13;r++)for(let k=0;k<130;k++){x.globalAlpha=.55+r*.04;const px=k*7+(r%2)*3,py=4+r*8;x.fillStyle=pal[R(0,6)];x.fillRect(px,py+3,5,5);x.fillStyle='#e0ac84';x.beginPath();x.arc(px+2.5,py+1.5,2.2,0,7);x.fill()}
 x.globalAlpha=1;
 let y=109,h=10,k=0;while(y<CH){x.fillStyle=k%2?'#2a8c42':'#237a37';x.fillRect(0,y,CW,h);y+=h;h*=1.35;k++}
 x.strokeStyle='rgba(255,255,255,.85)';x.lineWidth=3;const L=a=>{x.beginPath();a.forEach((q,j)=>j?x.lineTo(q[0],q[1]):x.moveTo(q[0],q[1]));x.stroke()};
 L([[40,220],[860,220]]);L([[270,220],[220,262],[680,262],[630,220]]);L([[150,220],[60,360]]);L([[750,220],[840,360]]);x.fillStyle='#fff';x.beginPath();x.ellipse(450,330,5,2.5,0,0,7);x.fill();
 x.fillStyle='rgba(255,255,255,.12)';[[[300,120],[322,130],[334,214],[300,220]],[[600,120],[578,130],[566,214],[600,220]],[[322,130],[578,130],[566,214],[334,214]]].forEach(q=>{x.beginPath();q.forEach((z,j)=>j?x.lineTo(z[0],z[1]):x.moveTo(z[0],z[1]));x.closePath();x.fill()});
 x.strokeStyle='rgba(255,255,255,.35)';x.lineWidth=1;for(let i=0;i<=16;i++){const t=i/16;L([[322+256*t,130],[334+232*t,214]])}for(let j=0;j<=6;j++){const t=j/6,yy=130+84*t,dx=12*t;L([[322+dx,yy],[578-dx,yy]])}return c}
let SPK=[],lastDT=0;
function sparkBurst(x,y,n,hot){if(RM)return;for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,v=70+Math.random()*230;SPK.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-90,l:1,hot:hot||0})}}
function sparkStep(dt){for(let i=SPK.length-1;i>=0;i--){const p=SPK[i];p.l-=dt*1.9;if(p.l<=0){SPK.splice(i,1);continue}p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=520*dt}}
function sparkDraw(){for(const p of SPK){const a=Math.max(0,p.l);g.fillStyle=p.hot>0?'rgba(255,'+Math.round(150+90*a)+',60,'+a+')':'rgba(255,232,150,'+a+')';g.beginPath();g.arc(p.x,p.y,1.6+2.6*a,0,7);g.fill()}}
function drawShoot(tm){if(!BG2)BG2=mkBG2();if(R2&&R2.beginShoot){R2.beginShoot(S,nm);g.drawImage(BG2,0,0,CW,CH)}else g.drawImage(BG2,0,0);const gx=450,gw=300,gy=220,gh=100,k=1-S.att;let kx=S.kx,lean=0,arms=0;
 const dt=Math.min(.05,Math.max(0,(tm-(lastDT||tm))));lastDT=tm;sparkStep(dt);let kyOff=0,roll=0;
 if(S.fly){const lk=Math.max(0,(S.u-.45)/.55);if(Math.abs(S.tx-S.kx)<.45&&S.res==null){lean=cl((S.tx-S.kx)*2,-.9,.9)*lk;arms=lk>0?1:0}
  if(S.res=='save'){const sp2=Math.min(1,S.rt*5.5);kx=S.sx+(S.tx-S.sx)*sp2;lean=cl((S.tx-S.sx)*2.2,-1.35,1.35);arms=1;
   if(S.rocket&&S.rt<.9){/* الحارس طار على الكورة في المقص */
    const fly=Math.sin(Math.min(1,S.rt/.55)*Math.PI);kyOff=-34*fly;roll=(S.tx-S.sx)*1.1*fly}}}
 fig(gx+kx*gw,(gy+4)+(typeof kyOff==='number'?kyOff:0),1.75,'#f2c230','#222','1',Math.sin(tm*6)*(hold[k]?1:0),1,false,tm,lean+(typeof roll==='number'?roll:0),arms);
 /* المهاجم اللي بيشوط: بيتحرك ورا الكورة وبيشوط برجله */
 if(S.fly){const kp=Math.min(1,S.u/.34),swing=RM?.75:Math.sin(kp*Math.PI)*1.15,fade=1-Math.max(0,Math.min(1,(S.u-.5)/.5));
  g.save();g.globalAlpha=Math.max(0,fade);g.translate(gx-6,(S.y0||330)+24);
  g.strokeStyle='#9fb0c8';g.lineWidth=7;g.lineCap='round';g.beginPath();g.moveTo(0,0);g.lineTo(-9,26);g.stroke();
  g.strokeStyle='#e9eef7';g.beginPath();g.moveTo(0,0);g.lineTo(Math.sin(swing)*30,Math.cos(swing)*30);g.stroke();
  g.fillStyle='#2b6cff';g.beginPath();g.arc(0,-20,11,0,7);g.fill();
  g.fillStyle='#ffd9a8';g.beginPath();g.arc(0,-34,7,0,7);g.fill();
  g.restore();g.globalAlpha=1}
 g.strokeStyle='#fff';g.lineWidth=6;g.lineJoin='round';g.beginPath();g.moveTo(gx-gw/2,gy+2);g.lineTo(gx-gw/2,gy-gh);g.lineTo(gx+gw/2,gy-gh);g.lineTo(gx+gw/2,gy+2);g.stroke();
 /* الكورة هزّت الشبكة: الشبكة بتموج، وفيه وميض عند نقطة الدخول */
 if(S.res==='goal'&&S.rt<1.05&&!RM){const a=Math.max(0,1-S.rt/1.05),amp=19*a*Math.sin(S.rt*30),fx2=gx+S.tx*gw,fy2=gy-S.ty*gh;
  g.save();g.beginPath();g.rect(gx-gw/2,gy-gh,gw,gh+2);g.clip();
  g.strokeStyle='rgba(255,255,255,'+(.72*a+.2)+')';g.lineWidth=2;
  for(let i=0;i<=12;i++){const x=gx-gw/2+i*gw/12,d2=Math.abs(x-fx2)/gw;const off=amp*(1-Math.min(1,d2*1.6));
   g.beginPath();g.moveTo(x,gy-gh);g.lineTo(x+off,gy+2);g.stroke()}
  for(let j=0;j<=6;j++){const y=gy-gh+j*gh/6;g.beginPath();g.moveTo(gx-gw/2,y+amp*.55);g.lineTo(gx+gw/2,y+amp*.55);g.stroke()}
  g.restore();
  const fl=Math.max(0,1-S.rt*2.4);
  g.fillStyle='rgba(255,255,255,'+(.55*fl)+')';g.beginPath();g.arc(fx2,fy2,16+34*(1-fl),0,7);g.fill();
  /* فلاش الجمهور: وميض خفيف على المدرجات + فلاشات كاميرا */
  g.fillStyle='rgba(255,255,255,'+(.20*a)+')';g.fillRect(0,0,CW,108);
  g.fillStyle='rgba(255,255,255,'+(.55*a)+')';
  for(let i=0;i<26;i++){const fx3=(i*137+Math.floor(S.rt*600)*53)%CW,fy3=(i*61)%104;g.fillRect(fx3,fy3,4,3)}}
 if(S.free){const wx=gx+(S.wallX||0)*gw;for(let i=0;i<4;i++)fig(wx+(i-1.5)*27,306,1.35,'#e0492f','#1b1b1b','',0,1,false,tm,0,0)}
 const tX=gx+S.tx*gw,tY=gy-S.ty*gh;/* قبل التسديد الكورة عند رجل اللي بيشوط، مش في نص المرمى */
 let X=S.fly?gx:gx+26,Y=(S.y0||330)+(S.fly?0:2),r=10.5;
 if(S.fly&&S.res==null&&(S.pw||0)>=.65&&!S.spk){S.spk=true;sparkBurst(gx,330,16,1)}
 ballScr={x:X,y:Y};window.__qball={x:X,y:Y};
 if(st=='shoot'&&!S.fly){drawShooter();drawAim();}
 if(S.rocket&&S.fly){for(let i=1;i<=7;i++){const b=Math.max(0,S.u-i*.028);if(b<=0)continue;const bb=(S.bend||0)*Math.sin(b*Math.PI);
  g.fillStyle='rgba(255,'+Math.round(120+i*14)+',40,'+(.42*(1-i/8))+')';g.beginPath();g.arc(gx+(tX-gx)*b+bb,(S.y0||330)+((tY-(S.y0||330))*b)-Math.sin(b*Math.PI)*(S.arc||28),13-1.1*i,0,7);g.fill()}}
 if(S.fly&&S.res==null){const e=S.u;
  const bend=(S.bend||0)*Math.sin(e*Math.PI);
  window.__qpath={e:e,gx:gx,tX:tX,bend:(S.bend||0),y0:(S.y0||330),tY:tY,arc:(S.arc||28),type:S.type};
  X=gx+(tX-gx)*e+bend;Y=(S.y0||330)+((tY-(S.y0||330))*e)-Math.sin(e*Math.PI)*(S.arc||28);r=12.25-5.25*e;
  window.__qball={x:X,y:Y,r:r};   /* hook تشخيصي: مكان الكورة المرسوم في كل فريم */
  /* ذيل قصير بيفضل ورا الكورة: بيمشي على نفس المسار المقوّس، فالانحناءة بتتقرأ في لقطة واحدة */
  for(let i=9;i>=1;i--){const b=Math.max(0,e-i*.030);if(b<=0)continue;const bb=(S.bend||0)*Math.sin(b*Math.PI);
   g.fillStyle='rgba(255,255,255,'+(.34*(1-i/10))+')';g.beginPath();g.arc(gx+(tX-gx)*b+bb,(S.y0||330)+((tY-(S.y0||330))*b)-Math.sin(b*Math.PI)*(S.arc||28),r*(.42+.055*(10-i)),0,7);g.fill()}
  if((S.pw||0)>=.65){for(let i=1;i<=3;i++){const b=Math.max(0,e-i*.045);g.fillStyle='rgba(255,214,120,'+(.26/i)+')';g.beginPath();g.arc(gx+(tX-gx)*b,330+(tY-330)*b-Math.sin(b*Math.PI)*28,r*.85,0,7);g.fill()}}}
 else if(S.res){const kk=Math.min(1,S.rt*1.6),q=S.res;r=6.1;X=tX;Y=tY;
  if(q=='goal'){X=tX+(gx-tX)*.1*kk;Y=tY+14*kk;r=5.25;g.strokeStyle='rgba(255,255,255,'+Math.max(0,.7-S.rt)+')';g.lineWidth=2;g.beginPath();g.ellipse(X,Y,12+S.rt*40,9+S.rt*26,0,0,7);g.stroke()}
  else if(q=='save'){X=tX+(Math.sign(S.tx-S.sx)||1)*90*kk;Y=tY+80*kk*kk}
  else if(q=='wide'){X=tX+Math.sign(S.tx)*150*kk;Y=tY-20*kk;r=6.1-1.575*kk}
  else if(q=='over'){Y=tY-130*kk;r=6.1-2.275*kk}
  else{X=tX-Math.sign(S.tx||1)*80*kk;Y=tY+70*kk*kk}}
 else{g.fillStyle='rgba(0,0,0,.35)';g.beginPath();g.ellipse(450,345,14,5,0,0,7);g.fill()}
 ballAt(X,Y,r);if(SPK.length)sparkDraw();if(S.res==='goal'&&!RM&&S.rt<.5&&Math.random()<.7)sparkBurst(tX,tY,4,0);if(R2&&R2.overlay)R2.overlay();g.font='bold 18px Tahoma';g.fillStyle='#fff';g.textAlign='left';drawBadge(26,22,12,BADGE[S.att],TC[S.att]);drawBadge(196,22,12,BADGE[k],TC[k]);g.fillText(''+nm[S.att],44,28);g.fillText(''+nm[k],214,28)}
function r2snap(tm){return{tm,H,FL,poss,bx,bu,bv,T,done,nm,msg,msgT,cap,capT,drawPlayer:(t,i)=>sprite(t,i,tm)}}
function draw(){const tm=performance.now()/1000;if(R2&&st!='shoot'){R2.play(r2snap(tm));return}
 const cdt=Math.min(.05,Math.max(0,tm-(window.__camT||tm)));window.__camT=tm;
 if(st=='shoot'){const bs=ballScr;if(S&&S.rocket)camAim(1.02,450,196);else if(S.fly&&bs)camAim(1.18,bs.x,200);else camAim(1.14,450,196)}
 else{const bp=Pr(bu,bv);camAim(1.08,bp[0],188)}
 camStep(cdt);
 g.clearRect(0,0,CW,CH);g.save();camOn();if(st=='shoot')drawShoot(tm);else drawPlay();camOff();
 if(msgT>0){let big=msg.length>11?40:54;
  if(msgPop){const ag=performance.now()-msgPop;if(ag<420)big*=.55+.62*Math.min(1,ag/360);else msgPop=0}
  g.textAlign='center';g.direction=dirOfText(msg);g.font='900 '+big+'px '+FONT;
  const mw=g.measureText(msg).width+44,rx=CW/2-mw/2,ry=CH/2-big/2-10+msgY,rh=big+26,rr=14;
  g.fillStyle='rgba(4,8,18,.78)';g.beginPath();g.moveTo(rx+rr,ry);g.arcTo(rx+mw,ry,rx+mw,ry+rh,rr);g.arcTo(rx+mw,ry+rh,rx,ry+rh,rr);g.arcTo(rx,ry+rh,rx,ry,rr);g.arcTo(rx,ry,rx+mw,ry,rr);g.fill();
  g.strokeStyle=msgCol||'#ffd84a';g.lineWidth=3;g.stroke();
  g.fillStyle=msgCol||'#ffd84a';g.fillText(msg,CW/2,CH/2+big/2-2+msgY)}
 if(capT>0&&cap){g.fillStyle='rgba(0,0,0,.6)';g.fillRect(0,CH-30,CW,30);g.fillStyle='#fff';g.font='italic 17px '+FONT;g.textAlign='center';g.direction=dirOfText(cap);g.fillText(''+cap,CW/2,CH-9)}g.direction='ltr'}
let last=0;(function loop(ms){const t=ms/1000,dt=Math.min(.05,t-last||0);last=t;update(dt);draw();requestAnimationFrame(loop)})(0);

/* ===================== وضع الأونلاين (جهازين) =====================
   الشاشة هنا بتعرض بس: السؤال والنتيجة والكورة كلها جاية من الخادم.
   كل لاعب بيشوف لوحته هو كبيرة (المقعد بتاعه)، ولوحة الخصم صغيرة بالحالة. */

function lstat(t){const e=$('lstat');if(e)e.textContent=t||''}
function connBanner(t){const e=$('conn');if(!e)return;e.textContent=t||'';e.style.display=t?'block':'none'}

function initNet(){
  if(net)return net;
  net=new Net({
    onSeat:(seat)=>{me=seat;host=(seat===0);document.body.classList.toggle('me1',me===1);
      if($('lroom'))$('lroom').style.display='flex';
      markPanels();
      if($('lcode'))$('lcode').textContent=roomCode;
      renderShare();renderRoomSettings();myReady=false;peerReady=false;paintReady();
      lstat('');updStatusOnline();},
    onState:(s,ev)=>{try{applyState(s,ev)}catch(e){console.error('state',e)}},
    onStatus:(t)=>{onlineStatus=t;
      if(t==='open')connBanner('');
      else if(t==='retry')connBanner(L('Connection dropped — trying to reconnect…','الاتصال اتقطع — بنحاول نرجع…'));
      else if(t==='lost')connBanner(L('Connection lost. Close the page and reopen it with the same code.','الاتصال ضاع. اقفل الصفحة وافتحها تاني بنفس الكود.'));
      else if(t==='connect')connBanner('');},
    onError:(e)=>{
      const msg=({toomany:L('Too many questions for an online room (300 max). Nothing was sent; the match was not started.','الأسئلة أكتر من المسموح في غرفة أونلاين (٣٠٠ كحد أقصى). مفيش حاجة اتبعتت والماتش مابدأش.'),toobig:L('That question file is too large for an online room (64 KB max). Nothing was sent; the match was not started.','ملف الأسئلة أكبر من المسموح في غرفة أونلاين (٦٤ كيلوبايت كحد أقصى). مفيش حاجة اتبعتت والماتش مابدأش.'),badq:L('Some questions in that file are incomplete, so the room refused them. Fix them in Review and try again.','فيه أسئلة ناقصة في الملف، فالغرفة رفضتها. صلّحها من المراجعة وجرّب تاني.'),notready:L('Both players have to be ready first.','اللاعبين الاتنين لازم يكونوا جاهزين الأول.'),full:L('The room is full.','الغرفة مليانة بلاعبين.'),started:L('This match already started — create a new room.','الماتش بدأ خلاص — اعمل غرفة جديدة.'),host:L('Only the room host can start.','صاحب الغرفة بس اللي يبدأ.'),noroom:L('Wrong code, or the room closed.','الكود غلط أو الغرفة اتقفلت.'),playing:L('The match is already running.','الماتش شغال.')})[e]||L('Error: '+e,'خطأ: '+e);
      lstat(msg);connBanner(msg);try{ if($('lwait'))$('lwait').textContent=msg }catch(err){}
      if(e==='full'||e==='started'||e==='noroom'){net.quit();leaveOnlineUI();}
    }
  });
  return net;
}

/* ---- room link + QR: get students in without dictating a code ---- */
function shareURL(){
  if(!roomCode) return '';
  const u=new URL(location.href); u.search=''; u.hash='';
  u.searchParams.set('r',roomCode);
  return u.toString();
}
function drawQR(text){
  const cv=$('lqr'); if(!cv) return;
  const g2=cv.getContext('2d'); g2.clearRect(0,0,cv.width,cv.height);
  const q=qrMatrix(text);
  if(!q){ cv.style.display='none'; return; }
  cv.style.display='';
  const n=q.size, quiet=4, scale=Math.max(1,Math.floor(cv.width/(n+quiet*2))), off=Math.floor((cv.width-n*scale)/2);
  g2.fillStyle='#fff'; g2.fillRect(0,0,cv.width,cv.height);
  g2.fillStyle='#000';
  for(let r=0;r<n;r++)for(let c=0;c<n;c++) if(q.modules[r][c]) g2.fillRect(off+c*scale,off+r*scale,scale,scale);
}
function renderShare(){
  if(!roomCode) return;
  const url=shareURL();
  if($('llink')) $('llink').value=url;
  drawQR(url);
}
/* the joining side sees the host's settings as a locked summary, never as dead controls */
function renderRoomSettings(cfg){
  if(cfg) lastCfg=cfg;
  const sum=$('lsum'); if(!sum) return;
  const guest=!!(online&&!host&&roomCode&&cfg);
  if(guest){
    sum.style.display='';
    sum.innerHTML=L('Set by the host','محددة من صاحب الغرفة')+' · <b>'+TOPIC_LABEL(cfg.topic)+'</b> · '+
      L('first to '+cfg.goalsTo+' goals','أول '+cfg.goalsTo+' أهداف')+' · '+Math.round((+cfg.timeLeft||0)/60)+' '+L('min','دقيقة');
  } else sum.style.display='none';
  ['tp','gl','tl'].forEach(function(id){ const el=$(id); if(el){ el.disabled=!!guest; el.classList.toggle('locked',!!guest) } });
}

function paintReady(){
  const rb=$('readyb'); if(rb){ rb.textContent=myReady?L('Ready ','جاهز '):L('Ready','جاهز'); rb.style.background=myReady?'#1aa35a':'#2f6df0' }
  const sb=$('startb'); if(sb&&host){ sb.disabled=!(myReady&&peerReady) }
}
function markPanels(){
  for(let p=0;p<2;p++){const el=$('h'+p);if(el)el.classList.toggle('opp',p!==me)}
}
function setOnlineUI(on){
  lobbyMode=!!on;
  const lb=$('lobby');if(!lb)return;
  lb.style.display=on?'flex':'none';
  $('go').style.display=on?'none':'';
  /* في الأونلاين الإعادة من شاشة النهاية، فالزرار جوه شاشة الإيقاف مالوش لازمة */
  if($('prest'))$('prest').style.display=on?'none':'';
  const pdfRow=$('pdfrow');if(pdfRow)pdfRow.style.display=(on&&!host)?'none':'';
  /* صاحب الغرفة اللي حمّل ملف أسئلة يقدر يختار أسئلته في الأونلاين كمان */
  try{
    const o=$('opdf');
    if(o){ o.disabled=!(bank.length); if(bank.length){ o.textContent=L('My questions ('+bank.length+')','أسئلتي ('+bank.length+')'); if(on&&host)tpSet('pdf'); } }
  }catch(e){}
  if($('l0'))$('l0').style.display=on?'none':'';
  if($('l1'))$('l1').style.display=on?'none':(mode===1?'none':'');
  if(!on){$('lroom').style.display='none';lstat('');connBanner('');}
  else {$('lroom').style.display=net&&me>=0&&roomCode?'flex':'none';}
}

async function createRoom(){
  const name=($('onm').value||'').trim().slice(0,16)||L('Player 1','لاعب ١');
  initNet();host=true;
  let topic=$('tp').value;if(onlineTopics().indexOf(topic)<0)topic='prep1';
  lstat(L('Creating the room…','بنعمل الغرفة…'));
  try{
    const code=await net.create({topic,goalsTo:+$('gl').value,timeLeft:+$('tl').value});
    roomCode=code;$('lcode').textContent=code;$('lroom').style.display='flex';$('lby').style.display='none';if($('lnm'))$('lnm').style.display='none';
    renderShare();renderRoomSettings();
    $('startb').textContent=L('Start match','ابدأ الماتش');$('startb').disabled=true;
    $('lwait').textContent=L('Send this code to your classmate — the match starts as soon as they join.','ابعت الكود ده لزميلك، والماتش هيبدأ أول ما يدخل.');
    net.open(code,name);
  }catch(e){lstat(L('Could not create the room. Try again.','تعذّر إنشاء الغرفة. جرّب تاني.'));}
}

async function joinRoom(){
  const code=($('jcode').value||'').trim().toUpperCase();
  if(!/^[A-HJ-NP-Z2-9]{5}$/.test(code)){lstat(L('The code is 5 letters or digits.','الكود ٥ حروف/أرقام.'));return}
  const name=($('onm').value||'').trim().slice(0,16)||L('Player 2','لاعب ٢');
  try{ localStorage.setItem('itqan_qz_lastname',name); }catch(e){}
  initNet();host=false;
  /* الغرفة بتتفتح بكود الخادم بس: صفحة معدّلة مش بتقدر تفتح غرفة مش موجودة على الخادم */
  lstat(L('Checking the code…','بنتأكد من الكود…'));
  let ok=null; try{ ok=await net.check(code) }catch(e){ ok=null }
  if(ok===null){ lstat(L('Could not reach the game server. Check the connection.','مش قادر أوصل لخادم اللعبة. اتأكد من النت.')); return }
  if(!ok){ roomCode=''; if($('lroom'))$('lroom').style.display='none'; if($('lby'))$('lby').style.display='flex'; if($('lnm'))$('lnm').style.display='flex';
    lstat(L('Wrong code, or the room closed.','الكود غلط أو الغرفة اتقفلت.')); return }
  roomCode=code;
  $('lcode').textContent=code;$('lroom').style.display='flex';$('lby').style.display='none';if($('lnm'))$('lnm').style.display='none';
  renderShare();renderRoomSettings();
  $('startb').disabled=true;$('lwait').textContent=L('Joining the room…','بندخل الغرفة…');lstat('');
  net.open(code,name);
}

function leaveOnlineUI(){
  const lb=$('lobby');if(lb)lb.style.display='flex';
  if($('lroom'))$('lroom').style.display='none';
  if($('lby'))$('lby').style.display='flex';
  if($('lnm'))$('lnm').style.display='flex';
  document.body.classList.remove('onend');
  $('lwait').textContent='';
  renderRoomSettings(null);
  document.body.classList.remove('me1');
  if($('go'))$('go').style.display='none';
  st='menu';$('menu').style.display='flex';mtMode='brand';renderMt();
  me=-1;roomCode='';S=null;backUI();stopAmb();
}

function leaveRoom(){
  if(net)net.quit();
  leaveOnlineUI();
}

function startOnlineMatch(){
  if(!net)return;
  net.send({t:host?'start':'start'});   /* الخادم بيرفضها لو مش صاحب الغرفة */
}

/* ---------- استقبال الحالة من الخادم ---------- */
function applyState(s,ev){
  if(!s)return;
  matchStatus=s.status;
  if(s.status==='playing'){const pz=!!s.pause;if(pz!==paused){paused=pz;paintPause()}}
  if(s.me!==undefined&&s.me>=0&&s.me!==me){me=s.me;document.body.classList.toggle('me1',me===1)}
  markPanels();
  nm=[(s.players[0]&&s.players[0].name)||L('Player 1','لاعب ١'),(s.players[1]&&s.players[1].name)||L('Player 2','لاعب ٢')];
  $('n0').textContent=nm[0];$('n1').textContent=nm[1];
  $('nm0').textContent=nm[0];$('nm1').textContent=nm[1];
  peerOn=!!(s.players[1-me]&&s.players[1-me].connected);
  onlineLeft=s.timeLeft||0;
  if(s.status==='lobby'){
    $('lwait').textContent=(s.players[0]?L(''+s.players[0].name+' is here',''+s.players[0].name+' موجود'):L('Waiting for the first player','في انتظار اللاعب الأول'))+' · '+
      (s.players[1]?L(''+s.players[1].name+' is here',''+s.players[1].name+' موجود'):L('Waiting for the second player','في انتظار اللاعب التاني'))+' · '+
      (TOPIC_LABEL(s.cfg.topic))+' · '+L('first to '+s.cfg.goalsTo+' goals','أول '+s.cfg.goalsTo+' أهداف');
    if($('startb')){$('startb').disabled=!(s.players[0]&&s.players[1]&&host);$('startb').textContent=L('Start match','ابدأ الماتش')}
    renderRoomSettings(s.cfg);
    if(s.players){ myReady=!!(s.players[me]&&s.players[me].ready); peerReady=!!(s.players[1-me]&&s.players[1-me].ready); }
    paintReady();
    return;
  }
  if(s.status==='ended'){
    if(st!=='end')onlineEnd(s);
    return;
  }
  /* الماتش شغال */
  if($('menu').style.display!=='none'){$('menu').style.display='none';startAmb();}
  if(st==='end'||st==='menu'){st='play';initTeams()}
  const prevPoss=poss;
  score=s.score.slice();poss=s.poss;
  updScore();
  if(!s.shot){
    if(st==='shoot'){st='play';S=null;backUI()}
  }
  if(ev&&ev.length){ev.forEach(handleEv);ev=null}
  if(s.round){
    if(!cur||cur.n!==s.round.n){
      renderRound(s.round);statsQStart();
    } else {
      curOrder=s.round.order.slice();
      cur.tries=(s.round.tries&&s.round.tries[me])||0;
      cur.done=!!(s.round.done&&s.round.done[me]);
      curAnswered=cur.done;
      /* القفل بعد الغلطة بيقفل الزرار ١.٨ ثانية. لو استنينا رسالة حالة من الخادم
         عشان يتفتح، الزرار بيفضل مقفول لحد آخر السؤال لو محدش بعت حاجة —
         فبنفتحه بمؤقت محلي بنفس مدة قفل الخادم. */
      const _lk=s.round.n;
      if(s.round.locked[me]>0&&!cur.locked){cur.locked=1;$('h'+me).classList.add('lock');
        clearTimeout(cur.lockT);cur.lockT=setTimeout(function(){if(cur&&cur.n===_lk){cur.locked=0;try{$('h'+me).classList.remove('lock');updStatusOnline()}catch(e){}}},Math.round(s.round.locked[me]*1000)+120)}
      if(!(s.round.locked[me]>0)&&cur.locked){cur.locked=0;clearTimeout(cur.lockT);$('h'+me).classList.remove('lock')}
      if(s.round.correct!=null&&cur.ans==null){
        cur.done=true;
        const di=s.round.order.indexOf(s.round.correct);
        cur.ans=s.round.o[di];
        for(let i=0;i<4;i++)if(opts[me][i]===cur.ans)$('b'+me+i).classList.add('ok');
      }
    }
  }
  if(s.shot&&st!=='shoot')startShootOnline(s.shot.att,s.shot.free,s.shot.wallX,s.shot.rocket);
  if(s.save&&st==='shoot'&&S)renderSave(s.save);
  if(s.shot&&S&&S.fly&&S.res==null&&s.shot.res){S.pendingRes=s.shot.res}
  if(s.shot&&s.shot.launched&&S&&!S.fly)beginShotFlight(s.shot);
  if(s.shot&&!s.shot.launched&&S&&me!==s.shot.att){S.kx=s.shot.kx}
  if(poss!==prevPoss){
    if(poss<0)kickoff();else holdNear(poss);
  }
  if(Math.abs(s.bx-bTo)>0.0005)move(s.bx);
  updStatusOnline();
}

function handleEv(e){
  if(!e)return;
  if(e.e==='start'){statsInit();document.body.classList.remove('onend');$('menu').style.display='none';st='play';initTeams();backUI();msg=L('KICK OFF!','ضربة البداية!');msgT=1.6;
    speak(L('Welcome to the stadium! Kick off! First to answer wins the ball.','أهلاً بيكم في الملعب! ضربة البداية! أول واحد يجاوب ياخد الكورة.'));}
  else if(e.e==='q'){msg='';statsQStart();missPend=[null,null];crowd(ambBase*.5,.4);setTimeout(function(){if(ambG)crowd(ambBase,.9)},1200);}
  else if(e.e==='win'){statsAnswer(e.seat,true);statsPossession(e.seat);const oo=1-e.seat;const mq=missPend[oo],ma=okAnswerText(e.seat);if(mq){missPend[oo]=null;/* الإجابة الصح بتيجي مع حالة الجولة اللي بعد الأحداث، فبنسجّلها بعد ما الحالة تتظبط */setTimeout(function(){statsMiss(mq,ma||(cur&&cur.ans)||'',oo)},0)}else{missPend[oo]=null}missPend[e.seat]=null;
    if(e.seat===me)speak(L('You win the ball!','إنت خدت الكورة!'));else speak(L(nm[e.seat]+' wins the ball!',nm[e.seat]+' خد الكورة!'));
  }
  else if(e.e==='got'||e.e==='steal'){
    if(e.seat===me)speak(pickL([['You intercept it!','إنت قطعت الكورة!'],['Great tackle!','تدخل حلو!']]));else speak(L(nm[e.seat]+' has the ball!',nm[e.seat]+' معاه الكورة!'));
  }
  else if(e.e==='advance'){speak(pickL([['Lovely pass!','باص جميل!'],['Good ball forward!','كورة حلوة لقدّام!'],['Neat passing!','تمرير مضبوط!']]));bp(500,.12)}
  else if(e.e==='wrong'){statsAnswer(e.seat,false);try{missPend[e.seat]=$('q'+e.seat).innerHTML.trim()}catch(err){}if(e.seat===me){$('h'+me).classList.add('lock');if(lastPick>=0)$('b'+me+lastPick).classList.add('no');bp(150,.25,'sawtooth')}}
  else if(e.e==='free'){msg=L('FREE KICK!','ضربة حرة!');msgT=2;speak(e.att===me?L('Free kick for you! Two wrong answers by '+nm[1-me]+'!','ضربة حرة ليك! إجابتين غلط من '+nm[1-me]+'!'):L('Free kick for '+nm[e.att]+'!','ضربة حرة لـ'+nm[e.att]+'!'),1.7);bp(420,.3,'square');if(S){S.free=true;S.wallX=e.wallX||0}}
  else if(e.e==='shoot'){
    if(S&&S.rocket){msg=L('ROCKET!','صاروخ!');msgT=2;msgCol='#ff9a3c'}
    if(e.att===me)speak(L('You\'re one on one with the keeper! Drag the ball to shoot!','إنت واحد قدام الحارس! اسحب الكورة عشان تسدد!'));
    else speak(L(nm[e.att]+' is one on one with the keeper!',nm[e.att]+' واحد قدام الحارس!'));
    bp(500,.25);
  }
  else if(e.e==='noshot'){/* الوقت خلص من غير تسديدة: الكورة اتشالت والخصم خدها */
    msg=L('No shot — ball cleared','مفيش تسديدة — الكورة اتشالت');msgT=2;
    if(e.att===me)speak(L('You took too long — the ball is cleared!','اتأخرت — الكورة اتشالت!'));else speak(L(nm[e.att]+' took too long — ball cleared','اتأخر — الكورة اتشالت'),1.2);}
  else if(e.e==='halftime'){half=2;htT=3.3;msg=L('HALF TIME','راحة بين الشوطين');msgT=2.6;
   for(let p=0;p<2;p++)try{$('h'+p).classList.add('closed')}catch(err){}
   onlineBreakPanel(true);
   speak(L('Half time.','راحة بين الشوطين.'),.7);}
  else if(e.e==='kickoff'){htT=0;offPitch=0;const kt=(e.team|0)===1?1:0;msg=L('KICK OFF - '+nm[kt],'ضربة البداية - '+nm[kt]);msgT=1.8;
   for(let p=0;p<2;p++)try{$('h'+p).classList.remove('closed')}catch(err){}
   onlineBreakPanel(false,kt)}
  else if(e.e==='goal'){
    pendingScore=e.score;
    startCeleb(e.seat);
    msg=L('GOAL!','جووول!');msgT=2.4;
    if(e.seat===me)speak(pickL([['What a strike!','تسديدة جامدة!'],['You score!','إنت سجلت!'],['Unbelievable!','حاجة مش معقولة!']]),2,L('Goaaal! Goal! Goal!','جوووول! جول! جول!'));
    else speak(pickL([[L('What a strike by '+nm[e.seat]+'!','تسديدة جامدة من '+nm[e.seat]+'!'),'تسديدة جامدة من '+nm[e.seat]+'!'],[L('It\'s in! '+cap1(nm[e.seat])+' finds the net!','جووول! '+cap1(nm[e.seat])+' في الشبكة!'),'جووول! '+cap1(nm[e.seat])+' في الشبكة!']]),2,L('Goaaal! Goal! Goal!','جوووول! جول! جول!'));
    roar(3);swell(.5,3.4);bp(660,.5,'triangle');
  }
  else if(e.e==='miss'){if(e.res==='save')statsSave(e.keeper);
    msg=e.res==='save'?L('SAVED!','تصدي!'):e.res==='post'?L('OFF THE POST!','في القائم!'):e.res==='wide'?L('WIDE!','برّه!'):L('OVER THE BAR!','فوق العارضة!');msgT=2;
    /* التسديدة برّه أو في القائم: مفيش سؤال للحارس خالص،
       فالبانل بتاعه مايفضلش واقف على وعد بسؤال مش جاي */
    if(e.res!=='save'&&S&&me!==S.att){try{hideSaveBar();$('q'+me).textContent=msg}catch(err){}}
    speak(e.res==='save'?(e.keeper===me?L('What a save!','تصدي جامد!'):L('What a save by '+nm[e.keeper]+'!','تصدي جامد من '+nm[e.keeper]+'!')):e.res==='post'?L('It hits the post!','خبطت في القائم!'):e.res==='wide'?L('Oh, just wide!','برّه بشويش!'):L('Over the bar!','فوق العارضة!'));
    bp(220,.3);swell(.28,1.4);
  }
  else if(e.e==='presence'){
    if(e.seat!==me){peerOn=e.connected;if(!e.connected){msg=L('Opponent left','الخصم خرج');msgT=2;updStatusOnline()}else{msg=L('They are back','رجع تاني');msgT=1.6;updStatusOnline()}}
  }
}

function onlineBreakPanel(on,koTeam){
 try{
  if(on){$('q'+me).innerHTML=L('HALF TIME','راحة بين الشوطين');
   for(let i=0;i<4;i++)$('b'+me+i).style.display='none';
   $('st'+me).textContent=L('Break - the second half starts in a moment','راحة - الشوط التاني بيبدأ حالاً')}
  else{$('q'+me).innerHTML=L('KICK OFF - '+nm[koTeam|0],'ضربة البداية - '+nm[koTeam|0]);
   for(let i=0;i<4;i++)$('b'+me+i).style.display='none';
   $('st'+me).textContent=L('Waiting for the question','مستنيين السؤال')}
 }catch(e){}
}
function renderRound(r){
  cur={q:r.q,o:r.o.slice(),ans:null,n:r.n};
  curOrder=r.order.slice();curAnswered=false;cur.locked=0;
  opts[me]=r.o.slice();
  tk[me]=0;unlock(me);
  $('ob'+me).style.display='';$('sw'+me).style.display='none';$('kb'+me).style.display='none';
  $('q'+me).innerHTML=fmt(cur.q);
  for(let i=0;i<4;i++){
    const b=$('b'+me+i),v=opts[me][i];
    b.classList.remove('ok','no');b.style.display=v===undefined?'none':'';
    b.lastChild.style.fontSize='';
    b.lastChild.innerHTML='<bdi dir=auto>'+(v===undefined?'':fmt(esc(v)))+'</bdi>';b.lastChild.dataset.raw=v===undefined?'':String(v);
  }
  qT=r.left||15;
  fitAll();fitQ();updStatusOnline();
}

function updStatusOnline(){
  if(!online)return;
  const r=net&&onlineStatus;
  for(let p=0;p<2;p++){
    let t='';
    if(st==='shoot')t=(S&&S.att===p)?L('Shooting…','بيسدد…'):
      (curSave&&!curSave.done?L('Save it! '+Math.ceil(curSave.left)+'s','امنعها! '+Math.ceil(curSave.left)+'ث'):L('In goal','في المرمى'));
    else if(p!==me&&!peerOn)t=L('Connection lost','الاتصال ضاع');
    else if(cur&&cur.done&&p===me)t=L('Out for this question','خلصت محاولاتك في السؤال ده');
    else if(cur&&cur.locked&&p===me)t=L('Not this one — try again','مش دي — جرّب تاني');
    else if(cur&&cur.tries===1&&p===me)t=L('One attempt left','فاضل لك محاولة واحدة');
    else if(curAnswered&&p===me)t=L('Answered','جاوبت');
    else if(poss<0)t=L('Answer first to win the ball!','جاوب الأول تاخد الكورة!');
    else if(poss===p)t=ready(p)?L('One more correct answer = SHOT!','إجابة صح كمان = تسديدة!'):L('You have the ball — answer to pass!','الكورة معاك — جاوب تعمل باص!');
    else t=L('Answer first to steal the ball!','جاوب الأول تسرق الكورة!');
    if(p===me&&window.innerWidth<=760){
      const o=1-me;let ot='';
      if(st==='shoot')ot=(S&&S.att===o)?L('shooting','بيسدد'):L('in goal','في المرمى');
      else if(!peerOn)ot=L('connection lost','الاتصال ضاع');
      else if(poss<0)ot=L('thinking','بيفكر');
      else if(poss===o)ot=L('has the ball','معاه الكورة');
      else ot=L('answering','بيجاوب');
      t+=' · '+nm[o]+': '+ot;
    }
    const el=$('st'+p);if(el.textContent!==t)el.textContent=t;
  }
  paintPoss();
}

function answerOnline(p,i){
  if(p!==me||st!=='play'||!cur||(cur.locked)||cur.done)return;
  if((cur.tries||0)>=2)return;
  if(!curOrder)return;
  const canon=curOrder[i];if(canon===undefined)return;
  cur.tries=(cur.tries||0)+1;lastPick=i;
  net.send({t:'ans',i:canon,n:cur.n});
  $('st'+me).textContent='…';
}

function swipeOnline(p,nx,ny,sp,pwFixed,cb){
  if(p!==me||!S||S.att!==me||S.sent)return;
  S.sent=true;
  S.pw=pwFixed!=null?cl(pwFixed,0,1):pwOf(sp);
  /* الانحناءة بتروح للخادم عشان الحارس يشوف نفس المسار المقوّس */
  net.send({t:'shot',tx:cl(nx*2.2,-1,1),ty:cl(ny*1.4,.06,1.15),dur:cl(1.25-sp*.5,.55,1.25),pw:S.pw,cb:cb==null?null:cl(cb,-1,1)});
}

/* سؤال الحارس: الحارس بيشوف سؤاله هو، وصاحب التسديدة بيستنى.
   السؤال بيتكتب مرة واحدة لكل تسديدة، وبعد كده التحديثات بتظبط العدّاد بس —
   عشان رسالة حالة جديدة ما تمسحش السؤال من قدام الطالب ولا تفتح له إجابة تانية. */
function renderSave(sv){
  const k=1-S.att;
  const same=!!(curSave&&curSave.n===sv.n);
  const now=performance.now();
  const srvLeft=cl(+sv.left||0,0,9);
  if(!same){
    curSave={n:sv.n,order:sv.order.slice(),left:srvLeft,done:!!sv.done,sent:false,correct:sv.correct,until:now+srvLeft*1000,sec:-1};
  }else{
    curSave.done=curSave.done||!!sv.done;
    curSave.correct=sv.correct;
    /* الخادم بس هو اللي بيقدر يمدّد الوقت (لما السؤال يظهر على الشاشة) —
       التحديثات العادية ما بترجّعش العدّاد لورا */
    const loc=Math.max(0,(curSave.until-now)/1000);
    if(srvLeft-loc>0.6)curSave.until=now+srvLeft*1000;
  }
  if(k!==me)return;
  if(!same){
    opts[me]=sv.o.slice();
    $('q'+me).innerHTML=fmt(sv.q);
    for(let i=0;i<4;i++){const b=$('b'+me+i),v=opts[me][i];
      b.classList.remove('ok','no');b.style.display=v===undefined?'none':'';
      b.lastChild.style.fontSize='';b.lastChild.innerHTML='<bdi dir=auto>'+(v===undefined?'':fmt(esc(v)))+'</bdi>';b.lastChild.dataset.raw=v===undefined?'':String(v)}
    $('ob'+me).style.display='grid';$('kb'+me).style.display='none';$('sw'+me).style.display='none';
    /* الخمس ثواني بتبدأ من هنا: من لحظة ما السؤال بان على شاشة الحارس */
    if(!sv.done&&net)net.send({t:'saveack',n:sv.n});
  }
  if(curSave.done&&sv.correct!=null){
    const di=sv.order.indexOf(sv.correct);
    if(di>=0&&di<4)$('b'+me+di).classList.add('ok');
  }
  if(!saveTick())hideSaveBar();
}
/* عدّاد الخمس ثواني بيتحرك محليًا كل فريم: الشريط والرقم اللي الطالب شايفهما
   هما نفس اللي الخادم بيحكم بيه، مش صورة قديمة مستنية رسالة حالة */
function saveTick(){
  if(!curSave||curSave.done||!S)return false;
  const left=Math.max(0,(curSave.until-performance.now())/1000);
  curSave.left=left;
  saveBar(me,cl(left/5,0,1));
  const sec=Math.ceil(left);
  if(sec!==curSave.sec){curSave.sec=sec;try{updStatusOnline()}catch(e){}}
  return true;
}
function answerSave(p,i){
  if(p!==me||!curSave||curSave.done||curSave.sent||st!=='shoot')return;
  const canon=curSave.order[i];if(canon===undefined)return;
  curSave.done=true;curSave.sent=true;lastPick=i;
  net.send({t:'save',i:canon,n:curSave.n});
  $('st'+me).textContent='…';
}
function startShootOnline(att,free,wallX,rocket){statsShot(att);
  if(st==='shoot')return;
  st='shoot';msg='';msgT=0;curSave=null;
  if(rocket){msg=L('ROCKET!','صاروخ!');msgT=2;msgCol='#ff9a3c'}   /* البانر بيظهر عند الاتنين */
  S={att,tx:0,ty:0,fly:false,u:0,dur:1,kx:0,res:null,rt:0,wait:9,sx:0,botK:false,kdir:0,kre:0,ktx:0,sent:false,free:!!free,wallX:wallX||0,rocket:!!rocket};
  hold=[0,0];
  for(let p=0;p<2;p++){
    const mine=(p===me);
    $('ob'+p).style.display='none';
    $('sw'+p).style.display=(mine&&att===me)?'flex':'none';
    $('kb'+p).style.display='none';   /* مفيش أسهم للحارس: بيجاوب سؤاله */
    $('q'+p).textContent=mine?(att===me?L('Scoring chance!','فرصة تسجيل!'):L('Get ready to save!','استعد للصد!')):'';
    unlock(p);
  }
  updStatusOnline();
}

function beginShotFlight(sh){
  if(!S||S.att!==sh.att)S={att:sh.att,kx:sh.kx||0,kdir:0};
  S.tx=sh.tx;S.ty=sh.ty;S.dur=sh.dur;S.kx=sh.kx;S.sx=sh.kx;S.rocket=!!sh.rocket;S.pw=cl(sh.pw||0,0,1);S.spk=false;S.free=!!sh.free;S.wallX=sh.wallX||0;
  S.bend=bendOf(sh.cb,sh.tx,S.pw);   /* نفس الانحناءة اللي حسبها اللي سدد */
  S.fly=true;S.u=0;S.res=null;S.rt=0;S.pendingRes=sh.res;
  for(let p=0;p<2;p++){$('sw'+p).style.display='none';$('kb'+p).style.display='none'}
  updStatusOnline();
}

function keeperSend(x,dir){
  const t=performance.now();
  if(t-lastKeeper<55)return;
  lastKeeper=t;
  net.send({t:'keeper',x:Math.round(x*1000)/1000,dir:dir|0});
}

function updateOnline(dt){
 if(htT>0){htT-=dt;const t=3.3-htT;offPitch=t<0.8?t/0.8:(t<1.9?1:(t<2.7?1-(t-1.9)/0.8:0))}else if(offPitch)offPitch=0;
  if(st==='menu'||st==='end')return;
  msgT-=dt;capT-=dt;
  timeLeft=onlineLeft;
  $('tm').textContent=Math.floor(timeLeft/60)+':'+String(Math.floor(timeLeft%60)).padStart(2,'0');
  bT=Math.min(1,bT+dt*3);bx=bF+(bTo-bF)*(1-Math.pow(1-bT,2));sim(dt);statsTick(dt);
  if(st==='play'){const el2=60-(qT||0);let sh2=false;
    for(let p=0;p<2;p++){if(poss===p&&!done&&el2<5&&(p===0?bx>.52:bx<.48)){rockWindowBar(p,1-el2/5);sh2=true}}
    if(!sh2)hideRockBar()}
  if(st!=='shoot'||!S){hideSaveBar();hideRockBar();return;}
 /* عدّاد التسديدة: صاحب الكورة بيشوف فاضل كام ثانية قبل ما الكورة تتشال */
 if(!S.fly&&S.att===me){S.wait=Math.max(0,(S.wait==null?9:S.wait)-dt);const left=Math.ceil(S.wait);
  if(left!==S.swLeft){S.swLeft=left;const el=$('sw'+me);if(el)el.innerHTML=L('Drag the ball to aim!','اسحب الكورة عشان تصوّب!')+'<b style="display:block;margin-top:8px;font-size:1.6em">'+left+'s</b>'}}
  if(curSave&&!curSave.done)saveTick();else hideSaveBar();
  if(!S.fly){
    if(me!==S.att){
      const nx=cl(S.kx+hold[me]*dt*KEEP_SPEED,-.42,.42);
      if(Math.abs(nx-S.kx)>1e-4){S.kx=nx;keeperSend(nx,hold[me])}
    }
  } else if(S.res==null){
    S.u+=dt/S.dur;
    if(S.u>=1){
      S.u=1;
      /* الكورة بتستنى على خط المرمى لحد ما الحارس يجاوب أو الخمس ثواني تخلص */
      if(S.pendingRes){S.res=S.pendingRes;S.rt=0;if(pendingScore){score=pendingScore.slice();pendingScore=null;updScore()}}
    }
  } else {
    S.rt+=dt;
    if(S.rt>2.6&&pendingScore){score=pendingScore.slice();pendingScore=null;updScore()}
  }
}

function onlineEnd(s){
  st='end';S=null;if(paused){paused=false;paintPause()}backUI();document.body.classList.add('onend');hideQuestionPanels();
  const mine=s.score[me],theirs=s.score[1-me];
  const r=mine>theirs?L('You win!','إنت كسبت!'):theirs>mine?L(nm[1-me]+' wins this one!',nm[1-me]+' كسب المرة دي!'):L('It\'s a draw!','تعادل!');
  const why=s.reason==='drop'?L(' (opponent left the match)',' (الخصم ساب الماتش)'):'';
  endHead=r+why;endScore=[s.score[0],s.score[1]];mtMode='end';renderMt();
  if($('lroom'))$('lroom').style.display='flex';
  if($('lcode'))$('lcode').textContent=roomCode;
  if($('lwait'))$('lwait').textContent=host?L('You can start a new match','تقدر تبدأ ماتش جديد'):L('Waiting for the host to start a new match','في انتظار صاحب الغرفة يبدأ ماتش جديد');
  showEnd();
  if($('startb')){$('startb').textContent=L('Play again','العب تاني');$('startb').disabled=!host}
  $('menu').style.display='flex';
  speak(L('Full time! ','نهاية الماتش! ')+r.replace(/[^\w\s!\']/g,''));bp(880,.5,'triangle');roar(2);stopAmb();
}

/* أزرار شاشة النهاية */
(function(){
  const ov=$('endov'); if(!ov) return;
  if($('endclose'))$('endclose').onclick=function(){ ov.style.display='none' };
  if($('endrev'))$('endrev').onclick=function(){ const m=$('endmiss'); if(!m)return; const on=(m.style.display==='none'||!m.style.display); m.style.display=on?'flex':'none'; $('endrev').textContent=on?L('Hide mistakes','اقفل الأخطاء'):L('Review mistakes','راجع الأخطاء') };
  if($('endagain'))$('endagain').onclick=function(){
    ov.style.display='none';
    if(online){ if(net)net.send({t:'again'}) } else { const g=$('go'); if(g)g.click() }
  };
})();

/* لينك الغرفة: نسخ بضغطة */
(function(){ const c=$('lcopy'); if(!c) return; c.onclick=async()=>{ const f=$('llink'); if(!f||!f.value) return; try{ await navigator.clipboard.writeText(f.value) }catch(e){ try{ f.select(); document.execCommand('copy') }catch(_){} } c.textContent=L('Copied','اتنسخ'); setTimeout(()=>{ c.textContent=L('Copy','انسخ') },1400) } })();

/* أزرار اللوبي */
(function(){
  const c=$('creat'),j=$('joinb'),sb=$('startb'),lb=$('leaveb'),rb=$('readyb');
  if(c)c.onclick=createRoom;
  if(j)j.onclick=joinRoom;
  if(sb)sb.onclick=()=>{
    if(!net)return;
    if(st==='end'){ net.send({t:'again'}); return }
    /* أسئلة الملف بتروح مع رسالة البداية نفسها: لو الغرفة رفضتها الماتش مايبدأش */
    let withQ=null;
    try{ if(host && bank.length && $('tp') && $('tp').value==='pdf') withQ=bank.map(function(z){ return {q:unesc(z.q), o:z.o.slice(), ans:z.ans} }); }catch(e){}
    net.send(withQ?{t:'startq', list:withQ}:{t:'start'});
  };
  if(lb)lb.onclick=leaveRoom;
  if(rb)rb.onclick=function(){ if(!net)return; myReady=!myReady; if(net.send)net.send({t:'ready',on:myReady}); paintReady() };
  const jc=$('jcode');
  if(jc)jc.oninput=()=>{jc.value=jc.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);
    clearTimeout(window.__qjoin);
    if(/^[A-HJ-NP-Z2-9]{5}$/.test(jc.value)) window.__qjoin=setTimeout(function(){ try{ joinRoom() }catch(e){} },700)};
})();

/* كيبورد الأونلاين: A S D F للإجابة، و A/D لتحريك الحارس */
addEventListener('keydown',e=>{
  if(!online||e.repeat)return;
  const i=KEYS[0].indexOf(e.code);
  if(i<0)return;
  if(st==='play'){e.preventDefault();answerOnline(me,i)}
  else if(st==='shoot'&&S){
    if(S.att===me&&!S.fly){e.preventDefault();const s=SH[i];swipeOnline(me,s[0],s[1],s[2],.55)}
    else if(S.att!==me){if(i===0){hold[me]=-1;e.preventDefault()}if(i===2){hold[me]=1;e.preventDefault()}}
  }
});
addEventListener('keyup',e=>{
  if(!online)return;
  const i=KEYS[0].indexOf(e.code);
  if((i===0&&hold[me]===-1)||(i===2&&hold[me]===1))hold[me]=0;
});

/* hook تشخيصي للاختبار الآلي — ما بيكشفش إجابة قبل حسم الجولة */
/* hook تشخيصي للاختبار الآلي: بيعرض نص في شريط التعليق، ومش بيلمس أي إجابة */
window.__qsay = (line, pre) => { try{ speak(String(line), 1.2, pre?String(pre):'') }catch(e){} };
/* hook تشخيصي: بينهي الماتش فوراً عشان يتصوّر شكل شاشة النهاية */
window.__qend = () => { try{ if(online)onlineEnd({score:score,reason:'test'}); else finish() }catch(e){} };
window.__qteam = () => T.map(a=>a.map(p=>[+p.u.toFixed(3),+p.v.toFixed(3)]));
window.__qhalf=()=>{if(half===1){timeLeft=halfLen+0.02}};
window.__qz = () => ({st,half,offPitch:+offPitch.toFixed(2), online, me, poss, paused, foul: foulQueue.slice(), streak: fstreak.slice(), qLeft: Math.round(qT||0), tries: attempts.slice(), ldone: ldone.slice(), score: score.slice(), n: cur && cur.n, q: cur && cur.q,
  ball: { bu: Math.round(bu*100)/100, bv: Math.round(bv*100)/100, bx: Math.round(bx*100)/100 },
  ans: cur ? cur.ans : null, o: (opts[me] || []).slice(), order: curOrder ? curOrder.slice() : null,
  shot: (S&&S.att!==undefined) ? { att: S.att, res: S.res, fly: !!S.fly, rocket: !!S.rocket, pw: S.pw, type: S.type, bend: S.bend } : null,
  sv: SV ? { q: SV.q, o: SV.o.slice(), correct: SV.correct, res: SV.res, t: Math.round(SV.t*10)/10, seat: S.svSeat } : null, status: onlineStatus, mstat: matchStatus, timeLeft, peer: peerOn});
try{wireMatchButtons()}catch(e){}

/* ===== language switch ===== */
function refreshLangTexts(){
  try{
    const sw0=$('sw0'),sw1=$('sw1'),hint=L('Drag the ball to aim!','اسحب الكورة عشان تصوّب!')+'<br>'+L('direction = where · distance = power','الاتجاه = فين · المسافة = القوة');
    if(sw0)sw0.innerHTML=hint; if(sw1)sw1.innerHTML=hint;
    updStatus(); if(online)updStatusOnline();
    try{ if(cur){fitAll();fitQ();} }catch(e){}
    renderMt();
    try{ if($('endov')&&getComputedStyle($('endov')).display!=='none')showEnd() }catch(e){}
    /* labels only: switching language must never disturb the question on screen */
    try{
      const solo=$('md').value==='1', lb=$('lb0');
      if(lb)lb.textContent=solo?L('You','إنت'):L('Blue','الأزرق');
      const i0=$('i0'),defs=['You','إنت','Player 1','لاعب ١'];
      if(i0&&defs.indexOf(i0.value)>=0)i0.value=solo?L('You','إنت'):L('Player 1','لاعب ١');
      const i1=$('i1');if(i1&&['Player 2','لاعب ٢'].indexOf(i1.value)>=0)i1.value=L('Player 2','لاعب ٢');
      const o=$('opdf');if(o&&bank.length)o.textContent=L('My questions ('+bank.length+')','أسئلتي ('+bank.length+')');
      const qi=$('qinfo');if(qi&&bank.length)qi.textContent=L(''+bank.length+' questions loaded',''+bank.length+' أسئلة اتحمّلت');
    if(roomCode){renderShare();renderRoomSettings(lastCfg)}
      const l1=$('l1');if(l1)l1.style.display=solo?'none':'';
      const r=$('cdrow');if(r)r.style.display=solo?'flex':'none';
    }catch(e){}
  }catch(e){}
}
try{
  const ls=$('lang');
  if(ls){ ls.value=getLang(); ls.onchange=()=>setLang(ls.value); }
  document.documentElement.lang=getLang();
  applyStatic();
  try{buildBadgePickers()}catch(e){}
  try{ setMode($('md').value) }catch(e){}
  try{
    const r=(new URLSearchParams(location.search).get('r')||'').toUpperCase();
    if(/^[A-HJ-NP-Z2-9]{5}$/.test(r)){
      $('md').value='online'; setMode('online'); $('jcode').value=r;
      /* الطالب بيدخل الماتش لوحده: مفيش زرار زيادة */
      try{
        if(!$('onm').value){ let last=''; try{ last=localStorage.getItem('itqan_qz_lastname')||''; }catch(e){}
          $('onm').value=last||L('Student','طالب'); }
      }catch(e){}
      /* a student who was already in this room goes straight back into it, seat and all */
      let tk='',nm='';
      try{ tk=localStorage.getItem('itqan_qz_'+r)||''; nm=localStorage.getItem('itqan_qz_name_'+r)||''; }catch(e){}
      if(tk){
        if(nm)$('onm').value=nm;
        $('lstat').textContent=L('Rejoining the room…','بندخل الغرفة تاني…');
        joinRoom();
      } else {
        /* أول مرة: بيدخل لوحده بالاسم المخزّن أو "طالب" — ويقدر يغيّر الاسم قبل ما الماتش يبدأ */
        $('lstat').textContent=L('Joining the room…','بندخل الغرفة…');
        setTimeout(function(){ try{ joinRoom() }catch(e){} },900);
      }
    }
  }catch(e){}
  if(mtMode==='desc')renderMt();
  addEventListener('qf-lang',refreshLangTexts);
  try{ statPing('/q/hit',{v:statVid(),p:'game'}) }catch(e){}
}catch(e){}
