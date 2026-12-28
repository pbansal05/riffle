"use strict";
const ranks="A23456789TJQK", suits="SHDC", marks="♠♥♦♣";
const deck=[...suits].flatMap(s=>[...ranks].map(r=>r+s));
const val=c=>Math.min(10,1+ranks.indexOf(c[0]));
const face=c=>c.replace("T","10").replace(/[SHDC]$/,s=>marks[suits.indexOf(s)]);
const pretty=list=>list.map(face).join(" ");
function check(ok,msg){if(!ok)throw new Error(msg)}
function parse(str,exact=false){
 const a=str.trim().toUpperCase().replace(/10/g,"T").replace(/[♠♥♦♣]/g,s=>suits[marks.indexOf(s)]).split(/[\s,]+/).filter(Boolean);
 check(a.every(c=>/^[A2-9TJQK][SHDC]?$/.test(c)&&(!exact||c.length===2)),exact?"Use a suit on every card in the starting order. Example 10S AH 4D.":"Separate cards with spaces. Use ranks or full cards like 10S AH 4D.");
 return a;
}
function hand(cs){return cs.reduce((h,c)=>plus(h,val(c)),[0,false])}
function plus([n,a],v){return [n+v,a||v===1]}
function soft([n,a]){return a&&n<=11}
function total(h){return h[0]+(soft(h)?10:0)}
const sum=a=>a.reduce((x,y)=>x+y,0), zeros=()=>[0,0,0];
function add(a,b,w){for(let i=0;i<3;i++)a[i]+=b[i]*w;return a}
function result(p,d){return p>21?[0,0,1]:d>21||p>d?[1,0,0]:p===d?[0,1,0]:[0,0,1]}
function decide(s,h){
 const go=h&&(h[0]>s[0]+1e-11||(Math.abs(h[0]-s[0])<=1e-11&&h[1]>s[1]+1e-11));
 return {stand:s,hit:h,best:go?h:s,action:go?"Hit":"Stand"};
}
function validate(g){
 const {prior,player,up}=g;
 check(player.length>=2&&up.length===1,"Enter at least two player cards and one dealer upcard.");
 const seen=prior.concat(player,up);
 check(seen.length<=34,"For a full decision tree, use at most 34 exposed cards including the hand.");
 const full=seen.filter(c=>c.length===2);
 check(new Set(full).size===full.length,"An exact card is listed twice. This model uses one deck.");
 for(let r of ranks)check(seen.filter(c=>c[0]===r).length<=4,"More than four cards of one rank are listed.");
 check(total(hand(player))<=21,"This hand has busted. Remove the last card or start a new hand.");
}
// Rows use top-first packet labels before the cut. An exact label has
// weight 1 on one side. Soft labels assign a likelihood to both sides.
function topFirst(marks, direction="top") {
  const p = marks.replace(/[\s,]/g,"");
  check(/^[LRlr?]{0,52}$/.test(p),"Use at most 52 marks from L R l r ?.");
  check(["top","bottom"].includes(direction),"Choose a release direction.");
  const full = p.padEnd(52,"?");
  return direction==="bottom" ? [...full].reverse().join("") : full;
}

const alignModel=typeof module!=="undefined"?require("./alignment").alignment:alignment;
function readPattern(raw,direction="top",slip=0,band=2){
 const s=raw.replace(/[\s,]/g,"");
 check([2,4].includes(band),"Invalid alignment range.");
 if(!slip||s.length<52-band)return topFirst(s,direction);
 check(/^[LRlr?]+$/.test(s)&&s.length<=52+band,"Check the scan length and use only L R l r ?.");
 return direction==="bottom"?[...s].reverse().join(""):s;
}
function riffle(g){
 const {order,split,cut,pattern="",reliability=.9,slip=0,splitRadius=0,cutRadius=0,fallback=0}=g;
 check(order.length===52&&new Set(order).size===52&&order.every(c=>deck.includes(c)),"The starting order must contain all 52 different cards.");
 check(Number.isInteger(split)&&split>=1&&split<=51&&Number.isInteger(cut)&&cut>=0&&cut<=51,"Use 1–51 cards in the left packet and a cut of 0–51.");
 check(Number.isFinite(reliability)&&reliability>=.5&&reliability<=.999,"Soft mark reliability must be 50–99.9%.");
 check(Number.isInteger(splitRadius)&&splitRadius>=0&&splitRadius<=2&&Number.isInteger(cutRadius)&&cutRadius>=0&&cutRadius<=3,"Split tolerance must be 0–2 and cut tolerance 0–3.");
 check(Number.isFinite(slip)&&slip>=0&&slip<=(g.band===4?.05:.1)&&Number.isFinite(fallback)&&fallback>=0&&fallback<=1,"Check the error and fallback rates.");
 const labels=readPattern(pattern,"top",slip,g.band);
 const {start,step,marginals,key:stateKey,evidence}=alignModel(order,labels,g);
 function suspect(){
   return /[lrLR]/.test(labels)&&evidence<.01*alignModel(order,"?".repeat(labels.length),g).evidence;
 }
 check(start.length>0||fallback>0,"A packet has too many confirmed marks. Check the split or use lowercase for estimates.");
 function compact(states){
  let map=new Map;
  for(let s of states){
   const key=stateKey(s)*11+s.hole;
   if(map.has(key))map.get(key).w+=s.w;else map.set(key,s);
  }
  return [...map.values()];
 }
 function filter(states,c,peek,up){
  let a=[];
  for(let s of states)step(s,(card,t)=>{
   if(c===null){
    t.hole=val(card);
    if(peek&&up+t.hole===11&&(up===10||up===1))return;
   }else if(!card.startsWith(c))return;
   a.push(t);
  });
  let mass=sum(a.map(s=>s.w));
  return {mass,states:mass?compact(a.map(s=>({...s,w:s.w/mass}))):[]};
 }
 function observe(states,c,peek,up){
  const result=filter(states,c,peek,up);
  check(result.mass>0,"The shuffle conflicts with "+(c===null?"the dealer check":face(c))+". Check the release direction, cut and deal, or use more ? marks.");
  return result.states;
 }
 function advance(states){
  let groups=new Map;
  for(let s of states)step(s,(c,t)=>{if(!groups.has(c))groups.set(c,[]);groups.get(c).push(t)});
  return [...groups].map(([c,a])=>{
   let p=sum(a.map(s=>s.w));for(let s of a)s.w/=p;
   return [c,p,compact(a)];
  });
 }
 function positions(states,n){
  let rows=[];
  for(let i=0;i<n;i++){
   let tab={},next=[];
   for(let s of states)step(s,(c,t)=>{tab[c]=(tab[c]||0)+t.w;next.push({...t,hole:0})});
   rows.push(Object.entries(tab).sort((a,b)=>b[1]-a[1]));states=compact(next);
  }
  return rows;
 }
 return {start,step,observe,advance,positions,filter,stateKey,marginals,suspect};
}
// Unseen cards are exchangeable. Reserve a permitted hole card before every draw.
function randomDeck(g,access=false){
 const {prior,player,up,peek}=g,u=val(up[0]),seen=prior.concat(player,up);
 const count=Array(11).fill(0),left={};
 for(let r of ranks){
  const available=deck.filter(c=>c[0]===r&&!seen.includes(c));
  let n=4-seen.filter(c=>c[0]===r).length;
  count[val(r)]+=n;
  if(n)for(let c of available)left[c]=n/available.length;
 }
 const banned=peek&&(u===1||u===10)?11-u:0;
 function draw(v,n){let allowed=n-count[banned];return (allowed-(v===banned?0:1))/(allowed*(n-1))}
 const N=sum(count),next=Object.entries(left).map(([c,w])=>[c,w*draw(val(c),N)]).filter(a=>a[1]>0).sort((a,b)=>b[1]-a[1]);
 const memo=new Map;
 function dealer(h,n,p){
  if(total(h)>=17)return result(p,total(h));
  let key=p+"."+h[0]+"."+Number(h[1])+"."+count.join(",");
  if(memo.has(key))return memo.get(key);
  let res=zeros();
  for(let v=1;v<=10;v++)if(count[v]){
   let prob=count[v]--/n;
   add(res,dealer(plus(h,v),n-1,p),prob);count[v]++;
  }
  memo.set(key,res);return res;
 }
 const pm=new Map;
 function solve(h,n,first){
  const p=total(h),stand=zeros(),hit=p<21?zeros():null;
  const key=count.join(".");
  if(pm.has(key))return pm.get(key);
  const allowed=n-count[banned];
  for(let v=1;v<=10;v++)if(count[v]){
   const ps=v===banned?0:count[v]/allowed,ph=count[v]*draw(v,n);
   count[v]--;
   if(ps){
    const dh=plus([u,u===1],v),bj=total(dh)===21;
    add(stand,first&&p===21?(bj?[0,1,0]:[1,0,0]):bj?[0,0,1]:dealer(dh,n-1,p),ps);
   }
   if(hit&&ph){
    let h2=plus(h,v);
    add(hit,total(h2)>21?[0,0,1]:solve(h2,n-1,false).best,ph);
   }
   count[v]++;
  }
  let res=decide(stand,hit);pm.set(key,res);return res;
 }
 if(access)return {count,solve,draw,N,next};
 return {...solve(hand(player),N,player.length===2),next};
}
// Count exposed cards only. Rank-only observations reduce inventory but
// do not remove any particular suit. Never feed Hi-Lo back as evidence.
function inventory(seen){
 const counts=Object.fromEntries([...ranks].map(r=>[r,4]));
 let running=0;
 for(const c of seen){
   counts[c[0]]--;
   const v=val(c);
   running+=v>=2&&v<=6?1:v===1||v===10?-1:0;
 }
 const n=52-seen.length;
 return {counts,running,n,trueCount:n?running*52/n:null};
}
function exactMass(c,seen){
 const remaining=4-seen.filter(t=>t[0]===c[0]).length;
 if(c.length===1)return remaining;
 if(seen.includes(c))return 0;
 return remaining/(4-seen.filter(t=>t[0]===c[0]&&t.length===2).length);
}
// Conditional probabilities under an exchangeable deck, including a
// still-reserved hole. A negative peek forbids one value in that slot.
function exposure(c,seen,banned=0){
 const n=52-seen.length;
 const allowed=banned?n-((banned===1?4:16)-seen.filter(t=>val(t)===banned).length):n;
 if(c===null)return allowed/n;
 return exactMass(c,seen)*(banned?(allowed-Number(val(c)!==banned))/(allowed*(n-1)):1/n);
}
function combine(track,other,weight,otherWeight=1-weight){
 const p=new Map();
 for(const [row,w] of [[track,weight],[other,otherWeight]])
   if(w)for(const [c,x] of row)p.set(c,(p.get(c)||0)+w*x);
 return [...p].filter(([,x])=>x>0).sort((a,b)=>b[1]-a[1]||deck.indexOf(a[0])-deck.indexOf(b[0]));
}
function updateWeights(tw,rw,t,r,card){
 const a=tw*t,b=rw*r,z=a+b;
 check(z>0,"The shuffle conflicts with "+(card===null?"the dealer check":face(card))+". Review the record or enable inventory fallback.");
 return [a/z,b/z];
}
function posterior(g,sequence,u=0,peek=false){
 const m=riffle(g);
 let st=m.start,tw=st.length?1-(g.fallback??0):0,rw=1-tw,banned=0;
 const seen=[];
 for(const c of sequence){
   if(c===null&&peek&&(u===1||u===10))banned=11-u;
   const t=m.filter(st,c,peek,u);
   [tw,rw]=updateWeights(tw,rw,t.mass,exposure(c,seen,banned),c);
   st=tw?t.states:[];
   if(c!==null)seen.push(c);
 }
 return {m,st,tw,rw};
}
function packetConfig(g){return {...g,pattern:"",slip:0}}
function projection(g,seen=[]){
 check(seen.length<52&&new Set(seen).size===seen.length&&seen.every(c=>deck.includes(c)),
   "Enter fewer than 52 distinct full cards.");
 const {m,st,tw,rw}=posterior(g,seen);
 const uniform=deck.filter(c=>!seen.includes(c)).map(c=>[c,1/(52-seen.length)]);
 const row=combine(m.advance(st).map(([c,p])=>[c,p]),uniform,tw,rw);
 return {row,track:tw,random:rw,suspect:m.suspect,rows:()=>m.marginals(seen).map(r=>combine(r,uniform,tw,rw))};
}
function forecast(g,seen=[]){return projection(g,seen).row}
function tracked(g){
 const {prior,player,up,peek}=g,u=val(up[0]);
 const ordered=[...prior,player[0],up[0],player[1],null,...player.slice(2)];
 const {m,st,tw,rw}=posterior(g,ordered,u,peek);
 const visible=ordered.filter(c=>c!==null);
 const random=rw?randomDeck(g,true):null;
 const cache=new Map;
 function dealer(s,h,p){
  if(total(h)>=17)return result(p,total(h));
  const key=[m.stateKey(s),...h,p].join(".");
  if(cache.has(key))return cache.get(key);
  const out=zeros();
  m.step({...s,w:1},(c,t)=>add(out,dealer(t,plus(h,val(c)),p),t.w));
  cache.set(key,out);return out;
 }
 // Evaluate a single action for the entire information set. Start with
 // random-only continuations, then replace each overlapping branch once.
 function solve(states,h,first,a,b,n){
  const p=total(h),stand=zeros(),hit=p<21?zeros():null;
  if(b){
    const base=random.solve(h,n,first);
    add(stand,base.stand,b);
    if(hit)add(hit,base.hit,b);
  }
  for(const s of states){
   const dh=plus([u,u===1],s.hole),bj=total(dh)===21;
   const o=first&&p===21?(bj?[0,1,0]:[1,0,0]):bj?[0,0,1]:dealer(s,dh,p);
   add(stand,o,a*s.w);
  }
  if(hit)for(const [c,w,group] of m.advance(states)){
   const v=val(c),h2=plus(h,v),t=a*w;
   if(total(h2)>21){add(hit,[0,0,1],t);continue}
   const r=b?b*random.draw(v,n)*exactMass(c,visible):0;
   if(b)random.count[v]--;
   if(r)add(hit,random.solve(h2,n-1,false).best,-r);
   visible.push(c);
   if(t+r>0)add(hit,solve(group,h2,false,t/(t+r),r/(t+r),n-1).best,t+r);
   visible.pop();
   if(b)random.count[v]++;
  }
  return decide(stand,hit);
 }
 const uniform=random?.next||[];
 const next=combine(m.advance(st).map(([c,p])=>[c,p]),uniform,tw,rw);
 return {...solve(st,hand(player),player.length===2,tw,rw,52-visible.length),next,track:tw,random:rw,suspect:m.suspect,
   rows:()=>m.marginals(ordered,peek&&(u===1||u===10)?11-u:0).map(r=>combine(r,uniform,tw,rw))};
}
function analyze(g){validate(g);return g.mode==="track"?tracked(g):randomDeck(g)}
function grouped(row,by){
  const totals=new Map();
  for(const [c,p] of row){
    const key=by(c);
    totals.set(key,(totals.get(key)||0)+p);
  }
  return [...totals].sort((a,b)=>b[1]-a[1]);
}
function score(row,actual){
  const p=row.find(([c])=>c===actual)?.[1]||0;
  return {
    exact:Number(row[0][0]===actual),
    top3:Number(row.slice(0,3).some(([c])=>c===actual)),
    rank:Number(grouped(row,c=>c[0])[0][0]===actual[0]),
    value:Number(grouped(row,val)[0][0]===val(actual)),
    confidence:row[0][1], actualProbability:p,
    logLoss:-Math.log(Math.max(1e-15,p)),brier:1-2*p+sum(row.map(([,x])=>x*x))
  };
}
if(typeof module!=="undefined")module.exports={
  deck,parse,pretty,topFirst,riffle,forecast,score,analyze,hand,total,val,grouped,projection,readPattern,inventory,exposure,packetConfig,combine,exactMass,updateWeights
};
