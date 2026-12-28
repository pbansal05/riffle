"use strict";
const {alignment}=require("./alignment");
const {deck,forecast,projection,exposure,inventory,analyze,score,packetConfig}=require("./engine");
const test=require("node:test"),assert=require("node:assert/strict");
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+" vs "+b);
const mass=row=>row.reduce((s,[,p])=>s+p,0);
const base={order:deck,split:26,cut:0,pattern:"lr".repeat(26),reliability:.9};
test("four cards with soft labels and cut test evidence and all first-card masses",()=>{
 const m=alignment([..."ABCD"],"llrr",{split:2,cut:2});
 close(m.evidence,.6886/6);
 const result={};
 for(const s of m.start)m.step(s,(c,t)=>result[c]=(result[c]||0)+t.w);
 for(const [c,w] of Object.entries({A:.0001,B:.0162,C:.6561,D:.0162}))close(result[c],w/.6886);
});
test("enumerate all interleavings, dropped and doubled events, splits, and wrapped cuts",()=>{
 const order=[..."ABCD"],slip=.04,reliability=.8;
 for(const tags of ["llr","lrrl","l?lrr","rllllr"]){
   const model=alignment(order,tags,{split:2,cut:0,cutRadius:1,splitRadius:1,slip,reliability});
   const truth=new Map(),actual=new Map();
   function add(m,k,p){m.set(k,(m.get(k)||0)+p)}
   function emit(i,e,sides){
     if(Math.abs(e-i)>2||e>tags.length)return 0;
     if(i===4)return Number(e===tags.length);
     const q=j=>tags[j]==="?"?.5:tags[j]===sides[i]?reliability:1-reliability;
     return slip*emit(i+1,e,sides)+(1-2*slip)*q(e)*emit(i+1,e+1,sides)+slip*q(e)*q(e+1)*emit(i+1,e+2,sides);
   }
   let z=0;
   for(let bits=1;bits<15;bits++){
     const s=bits.toString(2).padStart(4,"0").replaceAll("0","l").replaceAll("1","r");
     const split=s.split("l").length-1;
     let l=0,r=split;
     const deal=[...s].map(c=>order[c==="l"?l++:r++]).join("");
     for(const cut of [3,0,1]){
       const p=emit(0,0,s)/(split===2?6:4)/9;
       z+=p;add(truth,deal.slice(cut)+deal.slice(0,cut),p);
     }
   }
   function enumerate(state,history){
     if(history.length===4)return add(actual,history,state.w);
     model.step(state,(c,t)=>enumerate(t,history+c));
   }
   for(const s of model.start)enumerate(s,"");
   close(model.evidence,z);
   for(const [seq,p] of truth)close(actual.get(seq)||0,p/z);
 }
});
test("unseen rank-only identities, running count and negative peek",()=>{
 close(exposure("KS",["K"]),1/68);
 const hidden=deck.filter(c=>!["5S","6D","TS"].includes(c));
 close(exposure("TS",hidden,10),.5);
 close(exposure("6D",hidden,10),.25);
 close(exposure(null,hidden,10),2/3);
 const counts=inventory(["2S","3D","Q","8S"]);
 close(counts.running,1);close(counts.trueCount,52/48);close(counts.counts.Q,3);
 close(inventory(deck).running,0);
});
test("fallback updates on evidence exactly once and cannot resurrect exposed cards",()=>{
 const g={...base,fallback:.2};
 const prior=forecast(base)[0][1];
 const x=projection(g,["AS"]);
 close(x.track,.8*prior/(.8*prior+.2/52));
 const y=projection(g,["KS"]);
 close(y.track,0);close(y.row.length,51);close(y.row[0][1],1/51);
 for(const r of y.rows()){close(mass(r),1);assert.ok(!r.some(([c])=>c==="KS"))}
});
test("noisy scans, including odd lengths, normalize with uncertain cut",()=>{
 for(const length of [50,51,52,53,54]){
   const g={...base,pattern:"lr".repeat(27).slice(0,length),slip:.02,cut:3,cutRadius:1,splitRadius:1,fallback:.1};
   const f=projection(g,["2D","3S","3D"]);
   close(mass(f.row),1);assert.ok(f.track>0);
   assert.ok(f.row.every(([c])=>!["2D","3S","3D"].includes(c)));
 }
});
test("100% fallback matches exact random blackjack including a reserved hole",()=>{
 const g={...base,mode:"track",prior:["K"],player:["TS","6D"],up:["A"],peek:true,fallback:1};
 const a=analyze(g),b=analyze({...g,mode:"random"});
 for(const key of ["stand","hit"])a[key].forEach((v,i)=>close(v,b[key][i]));
 for(const [c,p] of a.next)close(new Map(b.next).get(c),p);
 close(mass(a.next),1);
});
test("mixed decisions account for a negative peek in both components",()=>{
 const order=["TS","AD","6D","7D",...deck.filter(c=>!["TS","AD","6D","7D"].includes(c))];
 const g={order,split:26,cut:0,pattern:"L".repeat(26)+"R".repeat(26),fallback:.5,mode:"track",prior:[],player:["TS","6D"],up:["AD"],peek:true};
 const a=analyze(g),b=analyze({...g,mode:"random"}),tracked=analyze({...g,fallback:0});
 close(a.track,1/(1+34/(52*51*50*49)));
 for(const key of ["stand","hit"]){
   close(a[key].reduce((s,v)=>s+v,0),1);
   if(key==="stand")a[key].forEach((v,i)=>close(v,a.track*tracked[key][i]+a.random*b[key][i]));
 }
 close(mass(a.next),1);
});
test("trial replay reproduces version 3 alignment and inventory probabilities",()=>{
 const {evaluate}=require("./evaluate");
 const g={...base,slip:.02,fallback:.1,pattern:base.pattern.slice(1)};
 const seen=[],entries=[];
 for(const c of ["AD","AS","KD"]){
   entries.push({lockedAt:new Date(2*seen.length).toISOString(),revealedAt:new Date(2*seen.length+1).toISOString(),position:seen.length+1,prediction:forecast(g,seen),baseline:forecast(packetConfig(g),seen),actual:c});
   seen.push(c);
 }
 const log={version:3,startedAt:entries[0].lockedAt,config:g,initialSeen:[],entries};
 const rows=evaluate(log);
 assert.throws(()=>evaluate({...log,startedAt:"later"}),/start mismatch/);
 const legacy={...entries[0],baseline:forecast({...packetConfig(g),fallback:0})};
 assert.equal(evaluate({...log,version:2,entries:[legacy]}).length,1);
 assert.equal(rows.length,3);
 assert.ok(rows[2].model.logLoss>0);
 close(score([["AS",1]],"AS").logLoss,0);
});
test("both sides of the blind trial continue after a surprise reveal",()=>{
 const g={...base,pattern:base.pattern.slice(1),slip:.02,fallback:.1};
 for(const cfg of [g,packetConfig(g)]){
   const result=projection(cfg,["5S"]);
   assert.equal(result.track,0);assert.equal(result.row.length,51);
   close(result.row[0][1],1/51);
 }
});
test("a tiny fallback survives rounding and recovers from a late impossible reveal",()=>{
 const g={...base,pattern:"LR".repeat(26),fallback:.1};
 const seen=["AS","AD","2S","2D","3S","3D","4S","4D","5S","5D","6S","6D"];
 const state=projection(g,seen);
 assert.ok(state.random>0 && state.random<1e-16);
 assert.ok(new Map(state.row).get("QC")>0);
 assert.equal(projection(g,seen.concat("QC")).track,0);
});
