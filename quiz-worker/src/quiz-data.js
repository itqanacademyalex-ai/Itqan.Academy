/* ===== أكواد بنوك الأسئلة — نسخة الخادم (من غير البنوك نفسها) =====
   بنوك الأسئلة مبقتش في المستودع ولا في الصفحة. الخادم بيقراها من مخزن Durable Object
   واحد (BankStore) وبيبعتها للصفحة اللي عليها كود معلّم صحيح. عشان تضيف بنك صف جديد:
   ارفع الملف من صفحة banks-admin.html بكود الرفع، وبس. */

const R=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const shf=a=>{for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const gcd=(a,b)=>b?gcd(b,a%b):a;
const pick=a=>a[Math.random()*a.length|0];
const nO=(a,ex)=>{const s=new Set([a]);for(const v of shf([a+1,a-1,a+2,a-2,a+10,a-10].concat(ex||[]))){if(s.size>=4)break;if(v>=0&&v!=a)s.add(v)}let d=3;while(s.size<4)s.add(a+d++);return[...s].map(String)};
const N=(q,a,ex)=>({q,ans:String(a),o:nO(a,ex)});
const F=(n,d)=>`<bdi dir=ltr>${n}/${d}</bdi>`;
/* ===== إعدادات مشتركة بين الصفحة والخادم ===== */
/* مدة السؤال: دقيقة واحدة بالظبط، في اللعب المحلي والأونلاين. الرقم ده هو المصدر الوحيد. */
export const ROUND_SECONDS = 60;

export const BANKS={};

let bankVer=0, bankAt=0, bankFetch=null;
export function banksLoaded(){ return Object.keys(BANKS).length>0 }
export function banksVersion(){ return bankVer }
export function setBanks(o){
  if(!o||typeof o!=='object') return false;
  for(const k in BANKS) delete BANKS[k];
  for(const k in o) BANKS[k]=o[k];
  return true}

/* البنوك بتتقرا مرة واحدة لكل isolate من مخزن واحد. أي غرفة أونلاين بتتنادى هنا قبل ما تبدأ،
   فالسيرفر بيبقى معاه نفس الأسئلة اللي في الصفحة من غير ما يبعت حاجة جوه اللعب نفسه. */
export async function ensureBanks(env){
  if(banksLoaded() && Date.now()-bankAt < 300000) return true;
  if(bankFetch) return bankFetch;
  if(!env || !env.BANKS) return banksLoaded();
  bankFetch=(async()=>{
    try{
      const r=await env.BANKS.get(env.BANKS.idFromName('v1')).fetch('https://banks/get');
      const j=await r.json();
      if(j && j.ok && j.banks){ setBanks(j.banks); bankVer=j.v||0; bankAt=Date.now(); return true }
    }catch(e){}
    return banksLoaded();
  })();
  const ok=await bankFetch; bankFetch=null; return ok;
}


/* ===== توليد أسئلة المواضيع الحسابية (زي ما كانت في اللعبة الأصلية) ===== */
export function genTopic(t){
 if(t=='mix')t=pick(['mul','add','div','frac','gcf','lcm','pct']);
 if(t=='mul'){const a=R(2,12),b=R(2,12);return N(`${a} × ${b} = ?`,a*b,[a*(b+1),a*(b-1),(a+1)*b])}
 if(t=='add'){const a=R(61,99),b=R(11,60);return Math.random()<.5?N(`${a} + ${b} = ?`,a+b):N(`${a} − ${b} = ?`,a-b)}
 if(t=='div'){const b=R(2,12),c=R(2,12);return N(`${b*c} ÷ ${b} = ?`,c,[c+1,c-1,b])}
 if(t=='frac'){const d=R(5,12),a=R(1,d-3),b=R(1,d-a-1),s=a+b,ans=s+'/'+d;let u=[...new Set([ans,s+'/'+(2*d),(s+1)+'/'+d,(a*b)+'/'+d])],k=2;while(u.length<4)u.push((s+k++)+'/'+d);return{q:`${F(a,d)} + ${F(b,d)} = ?`,ans,o:u}}
 if(t=='gcf'){const gg=R(2,9),m=R(2,6);let n=R(2,7);while(gcd(m,n)!=1)n=R(2,7);const a=gg*m,b=gg*n;return N(`GCF of ${a} and ${b} = ?`,gg,[m,n,a*b/gg,gg*2])}
 if(t=='pct'){const base=pick([40,60,80,120,200]),pc=pick([10,20,25,50]),a=base*pc/100;return N(`${pc}% of ${base} = ?`,a,[a*2,base/10,a+5])}
 let a=R(2,12),b=R(2,12);while(a==b)b=R(2,12);const l=a*b/gcd(a,b);return N(`LCM of ${a} and ${b} = ?`,l,[gcd(a,b),a*b,a+b,l+a])}

/* توزيع البنك على مستوى صعوبة: 1 سهل / 2 خطوة / 3 خطوتين (نفس ترتيب اللعبة) */
/* أسئلة أقصر وأسهل: المسائل الكلامية الطويلة والخطوتين مش بتلعب خلاص */
const STEM_MAX=58;
const stemMaxOf=id=>{const b=BANKS[id],n=+(b&&b.stemMax);return n>0?n:0};
const isWordy=(z,max)=>{const q=String(z.q||'').replace(/<[^>]*>/g,'').trim();return max?q.length>max:(q.length>STEM_MAX||(q.indexOf('. ')>0&&q.length>44))};
export function playable(id){
 const out=[];const mx=stemMaxOf(id);
 const items=(BANKS[id]&&BANKS[id].items)||[];
 for(let i=0;i<items.length;i++){const z=items[i];if((z.d||1)<=2&&!isWordy(z,mx))out.push({z:z,i:i})}
 return out}
export function bankDeck(id){
 const by={1:[],2:[],3:[]};for(const r of playable(id))(by[r.z.d||1]||by[1]).push(r.z);
 for(const k in by)by[k]=shf(by[k]);
 const out=[],ramp=[1,1,1,1,1,1,1,2,1,1,1,2,1,1,2,1,1,2,1,2];
 for(const t of ramp)if(by[t]&&by[t].length)out.push(by[t].pop());
 while(by[1].length||by[2].length||by[3].length){
  const tot=by[1].length+by[2].length+by[3].length;let t;
  if(by[2].length&&Math.random()<by[2].length/tot)t=2;
  else if(by[3].length&&Math.random()<by[3].length/((by[3].length+by[1].length)||1))t=3;
  else if(by[1].length)t=1;else t=by[2].length?2:3;
  if(!by[t].length)t=[1,2,3].find(k=>by[k].length);
  out.push(by[t].pop())}
 return out.reverse()}

/* مواضيع الأونلاين: بنوك الصفوف + المواضيع الحسابية (بدون ملف الطالب PDF) */
export const ONLINE_TOPICS=Object.keys(BANKS).concat(['mul','add','div','frac','gcf','lcm','pct']);
export const onlineTopics=()=>Object.keys(BANKS).concat(['mul','add','div','frac','gcf','lcm','pct']);
export const TOPIC_LABEL=t=>BANKS[t]?BANKS[t].label:({mix:'Mixed',mul:'Multiplication',add:'Add & Subtract',div:'Division',frac:'Fractions',gcf:'GCF',lcm:'LCM',pct:'Percentages'}[t]||t);

/* اختيار سؤال للغرفة الأونلاين: صعوبة متزايدة، ومفيش تكرار داخل نفس المباراة */
export function pickQuestion(topic, used){
 if(!BANKS[topic])return genTopic(topic);
 const free=playable(topic).filter(r=>used.indexOf(r.i)<0);
 if(!free.length)return null;
 const n=used.length;
 const want=n<5?1:(Math.random()<.7?1:2);
 let pool=free.filter(r=>(r.z.d||1)===want);
 if(!pool.length)pool=free;
 const ch=pool[Math.random()*pool.length|0], it=ch.z;
 return {q:it.q, ans:String(it.ans), o:it.o.slice(), d:it.d||1, idx:ch.i};
}
