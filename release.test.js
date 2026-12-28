"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {alignment}=require("./alignment");
const {riffle,deck,projection,combine,updateWeights}=require("./engine");
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,a+" vs "+b);
const cards=["KS","AS","3H","KH","2D","QC"];

// Direct enumeration, independent of the production dynamic program.
// Enumerate 64 side strings, 729 event multiplicities, and three cuts.
function reference(tags){
 const rows=Array.from({length:4},()=>Array(6).fill(0));
 let evidence=0,masked=0;
 for(let bits=0;bits<64;bits++){
   const sides=bits.toString(2).padStart(6,"0");
   const split=sides.split("0").length-1;
   if(split<2||split>4)continue;
   let left=0,right=split,weight=0;
   const order=[...sides].map(s=>s==="0"?left++:right++);
   for(let code=0;code<729;code++){
     let e=0,p=1;
     for(let i=0;i<6;i++){
       const events=Math.floor(code/(3**i))%3;
       p*=events===1?.9:.05;
       for(let k=0;k<events;k++){
         const label=tags[e++];
         p*=label==="?"?.5:label==="lr"[Number(sides[i])]?.8:.2;
       }
       if(Math.abs(e-i-1)>4)p=0;
     }
     if(e===tags.length)weight+=p;
   }
   for(const cut of [5,0,1]){
     const deal=order.slice(cut).concat(order.slice(0,cut));
     const p=weight/(9*(split===3?20:15));
     evidence+=p;
     if(![0,3].includes(deal[0])||deal[1]===1)continue;
     masked+=p;
     rows.forEach((r,i)=>r[deal[i+2]]+=p);
   }
 }
 // Enumerate all 720 exchangeable deals too.
 let count=0;
 function permutations(deal,remaining){
   if(!remaining.length){
     if([0,3].includes(deal[0])&&deal[1]!==1){
       count++;
       rows.forEach((r,i)=>r[deal[i+2]]+=evidence/3/720);
     }
     return;
   }
   for(const c of remaining)permutations(deal.concat(c),remaining.filter(x=>x!==c));
 }
 permutations([],[0,1,2,3,4,5]);
 const total=masked+count*evidence/3/720;
 return {evidence,masked,tw:masked/total,rows:rows.map(r=>r.map(x=>x/total))};
}
test("six-card independent oracle for split and cut uncertainty, slips, rank masks, peek and all blended rows",()=>{
 for(const tags of ["rl?lr","lrl?rll"]){
   const expected=reference(tags);
   const m=alignment(cards,tags,{split:3,splitRadius:1,cut:0,cutRadius:1,slip:.05,band:4,reliability:.8});
   close(m.evidence,expected.evidence);
   let st=m.start,tw=.75,rw=.25,z=m.evidence;
   for(const [keep,p] of [[c=>c[0]==="K",2/6],[c=>c[0]!=="A",4/5]]){
     const next=[];
     for(const s of st)m.step(s,(c,t)=>{if(keep(c))next.push(t)});
     const mass=next.reduce((a,s)=>a+s.w,0);
     [tw,rw]=updateWeights(tw,rw,mass,p,null);
     z*=mass;
     for(const s of next)s.w/=mass;
     st=next;
   }
   close(z,expected.masked);close(tw,expected.tw);
   const inventory=cards.map(c=>[c,c[0]==="A"?1/4:c[0]==="K"?3/32:3/16]);
   const rows=m.marginals(["K",null],1);
   assert.equal(rows.length,4);
   rows.forEach((row,i)=>{
     const actual=new Map(combine(row,inventory,tw,rw));
     cards.forEach((c,j)=>close(actual.get(c),expected.rows[i][j]));
   });
 }
});
test("forward and backward position maps match sequential inference across a cut",()=>{
 const g={order:deck,split:26,cut:50,cutRadius:1,splitRadius:1,pattern:"lr".repeat(25),band:4,slip:.02};
 const m=riffle(g);
 let states=m.start;
 const sequence=["K",null];
 for(const card of sequence)states=m.observe(states,card,true,10);
 const rows=m.marginals(sequence,1);
 m.positions(states,50).forEach((row,i)=>{
   const actual=new Map(rows[i]),expected=new Map(row);
   for(const c of deck)close(actual.get(c)||0,expected.get(c)||0);
 });
});
test("recovery accepts the full drift band and flags implausible soft marks",()=>{
 const g={order:deck,split:26,cut:0,band:4,slip:.02};
 for(const length of [48,49,55,56])close(projection({...g,pattern:"?".repeat(length)}).row[0][1],.5);
 assert.throws(()=>projection({...g,pattern:"?".repeat(57)}));
 assert.ok(projection({...g,pattern:"l".repeat(52)}).suspect());
 assert.ok(!projection({...g,pattern:"lr".repeat(26)}).suspect());
});
