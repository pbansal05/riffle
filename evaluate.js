"use strict";
const {readFileSync}=require("node:fs");
const {deepStrictEqual,ok}=require("node:assert");
const {forecast,deck,score,packetConfig}=require("./engine");
// Recalculate every distribution from the observations strictly before that draw.
function evaluate(log){
  ok([1,2,3].includes(log.version) && log.entries.length>0,"Expected a nonempty Riffle trial");
  const prefix=log.initialSeen.slice();
  const comparison=packetConfig(log.config);
  if(log.version===2)comparison.fallback=0;
  let last=-Infinity;
  return log.entries.map(entry=>{
    ok(deck.includes(entry.actual)&&!prefix.includes(entry.actual),"Invalid revealed card");
    ok(entry.position===prefix.length+1,"Unexpected draw position");
    if(log.version===3){
      const lock=Date.parse(entry.lockedAt), reveal=Date.parse(entry.revealedAt);
      ok(lock>=last && reveal>=lock,"Invalid lock/reveal times");
      if(prefix.length===log.initialSeen.length)ok(log.startedAt===entry.lockedAt,"Trial start mismatch");
      last=reveal;
    }
    const full=forecast(log.config,prefix);
    const baseline=forecast(comparison,prefix);
    for(const [saved,recomputed] of [[entry.prediction,full],[entry.baseline,baseline]]){
      deepStrictEqual(saved.map(x=>x[0]),recomputed.map(x=>x[0]),"Forecast card order mismatch");
      saved.forEach((x,i)=>ok(Math.abs(x[1]-recomputed[i][1])<1e-10,"Probability mismatch"));
    }
    prefix.push(entry.actual);
    return {position:prefix.length,model:score(full,entry.actual),blind:score(baseline,entry.actual)};
  });
}
function interval(p,n){
  const z=1.959964,d=1+z*z/n,mid=(p+z*z/(2*n))/d;
  const margin=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;
  return [Math.max(0,mid-margin),Math.min(1,mid+margin)].map(x=>(100*x).toFixed(1)+"%").join(" – ");
}
function report(logs){
  const rows=logs.map(evaluate);
  const result=[];
  for(const [sample,items] of [["first forecast per trial",rows.map(t=>t[0])],["all rolling forecasts",rows.flat()]]){
    for(const key of ["model","blind"]){
      const avg=k=>Number((items.reduce((a,x)=>a+x[key][k],0)/items.length).toFixed(4));
      result.push({sample,model:key==="model"?"marks":"no labels",n:items.length,
        exact:avg("exact"),exact95:sample.startsWith("first")?interval(items.reduce((s,x)=>s+x[key].exact,0)/items.length,items.length):"dependent",rank:avg("rank"),value:avg("value"),confidence:avg("confidence"),brier:avg("brier"),logLoss:avg("logLoss")});
    }
  }
  return result;
}
if(require.main===module){
  const files=process.argv.slice(2);
  ok(files.length,"Pass one or more exported trial JSON files.");
  const logs=files.map(path=>JSON.parse(readFileSync(path,"utf8")));
  ok(new Set(logs.map(l=>l.startedAt||l.entries[0]?.lockedAt)).size===logs.length,"Duplicate trial start detected");
  console.log("Trials:",logs.length,"Examples:",logs.filter(l=>l.example).length,"Conflicts:",logs.filter(l=>l.conflict).length);
  ok(logs.every(l=>l.example===logs[0].example),"Analyze examples separately.");
  const groups=new Map();
  for(const log of logs){
    if(!log.entries.length)continue;
    const {split,cut,slip=0,reliability,cutRadius=0,splitRadius=0,fallback=0}=log.config;
    const k=JSON.stringify({v:log.version,depth:log.initialSeen.length,split,cut:cut?"cut":"uncut",slip,reliability,cutRadius,splitRadius,fallback});
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(log);
  }
  console.log("Without reveals:",logs.filter(l=>!l.entries.length).length);
  for(const [key,subset] of groups){console.log(key);console.table(report(subset))}
  ok(groups.size,"No scored forecasts.");
}
module.exports={evaluate,report};
