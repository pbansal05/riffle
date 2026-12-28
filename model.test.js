"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {deck,parse,topFirst,forecast,riffle,analyze,score,hand,total}=require("./engine");
const {simulate}=require("./benchmark");
const {evaluate}=require("./evaluate");
const base={order:deck,split:26,cut:0,pattern:""};
function close(a,b){assert.ok(Math.abs(a-b)<1e-10,a+" vs "+b)}
const mass=row=>row.reduce((a,[,p])=>a+p,0);
function deal(pattern,cut){
  let l=0,r=26;
  const cards=Array.from(pattern,s=>deck[s==="L"?l++:r++]);
  return cards.slice(cut).concat(cards.slice(0,cut));
}
test("accepts suit symbols, ASCII, face cards and tens",()=>{
  assert.deepEqual(parse("A♠ 10H, JD 3♣"),["AS","TH","JD","3C"]);
  assert.throws(()=>parse("A",true));
  assert.equal(total(hand(["AS","AC","9D"])),21);
  assert.equal(total(hand(["AS","AC","9D","KD"])),21);
});
test("first drop goes at bottom even with an incomplete video",()=>{
  assert.equal(topFirst("L l ? R","bottom"),"?".repeat(48)+"R?lL");
  assert.equal(topFirst("L r","top"),"Lr"+"?".repeat(50));
});
test("known packets without marks put mass only on their top cards",()=>{
  assert.deepEqual(forecast(base),[["AS",.5],["AD",.5]]);
  const p=forecast({...base,split:30});
  close(p[0][1],30/52);
  close(forecast(base,["AS"])[0][1],26/51);
});
test("unknown positions and 50% estimates agree",()=>{
  for(const cut of [0,1,9,26,51]){
    const a=forecast({...base,cut});
    const b=forecast({...base,cut,pattern:"l".repeat(52),reliability:.5});
    assert.deepEqual(a,b);close(mass(a),1);
  }
});
test("all 52 cut positions preserve the full deterministic order",()=>{
  const pattern="LRRLLRRL"+"RL".repeat(22);
  for(let cut=0;cut<52;cut++){
    const m=riffle({...base,cut,pattern});
    assert.deepEqual(m.positions(m.start,52),deal(pattern,cut).map(c=>[[c,1]]));
  }
});
test("weighted forecasts agree with exhaustive enumeration before and after a cut",()=>{
  const labels="l?Rrl?l?"+"LR".repeat(22);
  const paths=[];
  for(let bits=0;bits<256;bits++){
    const prefix=bits.toString(2).padStart(8,"0").replaceAll("0","L").replaceAll("1","R");
    if(prefix.split("L").length!==5||prefix[2]!=="R")continue;
    let weight=1;
    for(let j=0;j<8;j++)if(/[lr]/.test(labels[j]))weight*=labels[j].toUpperCase()===prefix[j] ? .82 : .18;
    paths.push([prefix+"LR".repeat(22),weight]);
  }
  for(const cut of [0,1,4,7,20,49,51]){
    const cfg={...base,pattern:labels,cut,reliability:.82};
    const decks=paths.map(([p,w])=>[deal(p,cut),w]);
    for(const k of [0,1,2,4,12,46,50,51]){
      const seen=decks[0][0].slice(0,k);
      const expected=new Map();let z=0;
      for(const [cards,w] of decks){
        if(seen.some((c,i)=>c!==cards[i]))continue;
        expected.set(cards[k],(expected.get(cards[k])||0)+w);z+=w;
      }
      const row=forecast(cfg,seen);
      assert.equal(row.length,expected.size);close(mass(row),1);
      for(const [c,p] of row)close(p,expected.get(c)/z);
    }
  }
});
test("a soft error can recover and a hard contradiction stops",()=>{
  assert.throws(()=>forecast({...base,pattern:"L"},["AD"]),/conflicts/);
  const soft=forecast({...base,pattern:"l"},["AD"]);
  close(mass(soft),1);close(soft[0][1],26/51);
  assert.throws(()=>forecast({...base,pattern:"R".repeat(27)}));
  assert.throws(()=>forecast({...base,cut:52}));
  assert.throws(()=>forecast({...base,order:deck.map(()=>"AS")}));
  assert.throws(()=>forecast(base,["AS","AS"]));
  assert.throws(()=>forecast({...base,pattern:"z"}));
});
test("next-card forecasts reserve a hidden dealer card",()=>{
  const g={...base,mode:"track",player:["AS","2S"],up:["AD"],prior:[],peek:false,pattern:"LR".repeat(26)};
  assert.deepEqual(analyze(g).next,[["3S",1]]);
  const random=analyze({...g,mode:"random",player:["TS","6H"],up:["TD"]});
  close(random.next[0][1],1/49);
  close(random.next.reduce((a,[,p])=>a+p,0),1);
});
test("natural blackjack, negative peek and pushes",()=>{
  const g={mode:"random",prior:[],player:["AS","TS"],up:["AD"],peek:false};
  close(analyze(g).best[1],15/49);
  close(analyze({...g,peek:true}).best[0],1);
  assert.equal(analyze(g).hit,null);
});
test("constructed blackjack example reproduces the original result",()=>{
  const a=parse("TS 6H 5D KC 3C"), b=parse("TD 7C QH 9C 2H");
  const rest=deck.filter(c=>![...a,...b].includes(c));
  const order=a.concat(rest.slice(0,21),b,rest.slice(21));
  const g={...base,order,mode:"track",pattern:"LRLR????"+"LR".repeat(21)+"RR",player:["TS","6H"],up:["TD"],prior:[],peek:true};
  const r=analyze(g);close(r.hit[0],.75);close(r.stand[0],0);
  assert.equal(r.action,"Hit");
  assert.equal(analyze({...g,mode:"random"}).action,"Stand");
});
test("a first guess cannot use later revealed cards and tampering fails replay",()=>{
  const config={...base,pattern:"lrrl"};
  const log={version:1,config,initialSeen:[],entries:[{actual:"AD",position:1,
    prediction:forecast(config),baseline:forecast(base)}]};
  assert.equal(evaluate(log)[0].model.exact,0);
  log.entries[0].prediction[0][1]=1;
  assert.throws(()=>evaluate(log));
  assert.equal(score([["AS",1]],"AD").brier,2);
});
test("synthetic benchmark is stable and all fully observed decks match",()=>{
  const results=simulate(30);
  assert.deepEqual(results,simulate(30));
  assert.ok(results.filter(r=>r.input==="Perfect sides").every(r=>r.accuracy===1));
});
