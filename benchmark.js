"use strict";
const {deck,forecast,score}=require("./engine");
function simulate(count=1000,seed=77123){
  // Deterministic fixtures. One card per independent synthetic shuffle.
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const results=[];
  for(const [useCut,exposed] of [[false,0],[true,0],[true,5]]){
    const scenarios=["Packets only","90% noisy sides","Perfect sides"];
    const buckets=scenarios.map(()=>({hits:0,confidence:0,brier:0}));
    for(let i=0;i<count;i++){
      const marks=[..."L".repeat(26)+"R".repeat(26)];
      for(let j=51;j>0;j--){
        const k=Math.floor(random()*(j+1));
        [marks[j],marks[k]]=[marks[k],marks[j]];
      }
      const cut=useCut?1+Math.floor(random()*51):0;
      let left=0,right=26;
      const raw=marks.map(side=>deck[side==="L"?left++:right++]);
      const deal=raw.slice(cut).concat(raw.slice(0,cut));
      const truth=deal[exposed];
      const noisy=marks.map(m=>random()<.9?m.toLowerCase():(m==="L"?"r":"l")).join("");
      ["",noisy,marks.join("")].forEach((pattern,j)=>{
        const row=forecast({order:deck,split:26,cut,pattern,reliability:.9},deal.slice(0,exposed));
        const s=score(row,truth);
        buckets[j].hits+=s.exact;
        buckets[j].confidence+=s.confidence;
        buckets[j].brier+=s.brier;
      });
    }
    buckets.forEach((b,i)=>results.push({cut:useCut?"known 1–51":"none",exposed,input:scenarios[i],
      trials:count,correct:b.hits,accuracy:b.hits/count,confidence:b.confidence/count,brier:b.brier/count}));
  }
  return results;
}
if(require.main===module){
  const results=simulate();
  if(process.argv.includes("--json"))console.log(JSON.stringify(results,null,2));
  else console.table(results.map(row=>({...row,confidence:+row.confidence.toFixed(4),brier:+row.brier.toFixed(4)})));
}
module.exports={simulate};
