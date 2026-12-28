"use strict";
const trackingFields=["splitRadius","cutRadius","slip","fallback"];
function settings(){
  const value=id=>document.getElementById(id).valueAsNumber;
  return {band:4,splitRadius:value("splitRadius"),cutRadius:value("cutRadius"),slip:value("slip")/100,fallback:value("fallback")/100};
}
function setSettings(g){
  for(const key of trackingFields){
    const scale=(key==="slip"||key==="fallback")?100:1;
    document.getElementById(key).value=Number(((g[key]||0)*scale).toFixed(3));
  }
}
function inventoryPanel(visible,estimate,format,hasHole=false){
  const {counts,n,running,trueCount}=inventory(visible);
  const signed=n=>(n>0?"+":"")+n;
  const tracked=estimate.track??0;
  const tips=estimate.suspect?.()?"Unusually inconsistent marks. Recheck the split, clear the marks or lower reliability.":tracked===0?"Inventory only. No tracking weight remains.":
    "Weights update on reveals. They are not measured accuracy.";
  const nextRank=new Map(grouped(estimate.row||estimate.next,c=>c[0]));
  const rows=[...ranks].map(r=>'<tr><td>'+face(r)+'</td><td>'+counts[r]+'</td><td>'+format(counts[r]/n)+'</td><td>'+format(nextRank.get(r)||0)+'</td></tr>').join("");
  return '<div class="counts mt"><div class="between"><h3>Unseen cards</h3><b>'+n+(hasHole?" incl. hole":"")+'</b></div>'+
    '<div class="weightbar"><span style="width:'+100*tracked+'%"></span></div>'+
    '<div class="between"><b>'+format(tracked)+' tracked</b><b>'+format(estimate.random??(1-tracked))+' inventory</b></div>'+
    '<small>'+tips+'</small><div class="between mt"><span>Hi-Lo running count <b>'+signed(running)+'</b></span><span>True count <b>'+signed(+trueCount.toFixed(2))+'</b></span></div>'+
    '<details class="mt"><summary>Rank counts and draw odds</summary><table><thead><tr><th>Rank</th><th>Left</th><th>Share</th><th>Next</th></tr></thead><tbody>'+rows+
    '</tbody></table><small class="mt">Share is the fraction of all unseen cards. Next includes any tracking and dealer check. Hi-Lo summarizes visible cards with +1 for 2–6 and −1 for aces and ten-value cards. True count divides by unseen decks including any hole card. Both counts are descriptive.</small></details></div>';
}
