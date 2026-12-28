"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {analyze,deck}=require("./engine");

// Independent reference calculation: deal individual physical cards.
// A hard 20 vs 10 needs at most one player draw. A dealer starting
// with 10 counts the first ace as 11 only on a natural or a total of 11.
function reference(pool,player,weights,faceUp=10){
  if(faceUp>=17){
    weights[faceUp>21||player>faceUp?0:player===faceUp?1:2]+=1;
    return;
  }
  for(const [i,c] of pool.entries()){
    const value=c[0]==="A"?(faceUp===10?11:1):Number(c[0])||10;
    const branch=[0,0,0];
    reference(pool.slice(0,i).concat(pool.slice(i+1)),player,branch,faceUp+value);
    for(let j=0;j<3;j++)weights[j]+=branch[j]/pool.length;
  }
}
test("mixed peek oracle enumerates a physical deck, including dealer draw sequences",()=>{
  const shown=["TS","TD","QC"],a="8S",b="AD";
  const rest=deck.filter(c=>!shown.includes(c)&&c!==a&&c!==b);
  const order=[...shown,a,...rest.slice(0,22),b,...rest.slice(22)];
  const pool=deck.filter(c=>!shown.includes(c));
  const prior=1/(1+52*51*50);
  const cfg={mode:"track",player:["TS","QC"],up:["TD"],prior:[],
    split:26,cut:0,order,pattern:"LLL??"+"L".repeat(22)+"R".repeat(25),fallback:1-prior};
  for(const peek of [false,true]){
    const g=analyze({...cfg,peek});
    // Condition on the three fixed cards, then on P(no natural).
    const track=(1-cfg.fallback)*(peek?.5:1);
    const rand=cfg.fallback/(52*51*50)*(peek?45/49:1);
    const w=track/(track+rand);
    assert.ok(Math.abs(g.track-w)<1e-11);
    const allowed=pool.filter(c=>!peek||c[0]!=="A");
    const stand=[0,0,0],hit=[0,0,0];
    for(const hole of allowed){
      const after=pool.filter(c=>c!==hole);
      const v=hole[0]==="A"?11:Number(hole[0])||10;
      const outcome=[0,0,0];
      reference(after,20,outcome,10+v);
      for(let i=0;i<3;i++)stand[i]+=outcome[i]/allowed.length;
      for(const next of after){
        const outcome=[0,0,0];
        if(next[0]!=="A"||hole[0]==="A")outcome[2]=1;
        else reference(after.filter(c=>c!==next),21,outcome,10+v);
        for(let i=0;i<3;i++)hit[i]+=outcome[i]/(48*allowed.length);
      }
    }
    for(const [name,random] of Object.entries({stand,hit})){
      // Tracked branch is equally likely to face 18 or a natural,
      // unless the dealer has ruled out the latter.
      const tracked=peek?[1,0,0]:[.5,0,.5];
      for(let j=0;j<3;j++)assert.ok(Math.abs(g[name][j]-(w*tracked[j]+(1-w)*random[j]))<1e-10,name+" "+j);
    }
  }
});
