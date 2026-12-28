"use strict";
const trials = [
  {
    start: "2H AC 3H 2C 3S TH 9S 3C KC 4C AD 6H 7H 2D 3D 4D 5D TS 8H JS JH 5C 7S QS 6D 6C 7D 7C KS 6S 8C 8D 9C 9H QH 9D KH TD TC JD JC 8S QD 4H 2S 4S QC KD 5S AS 5H AH".split(" ").reverse(),
    blind: "5C JH 4H JS 8H 7D TS 6H 5D 4D 2D QD 3D 8S 7H JD JC 2S TC 5S KD QC 4S 8C 5H 9C 9H KS 8D 2H 6S 7C AH QH AC 2C 9S AS 3H KH 9D KC 3C 3S TD 4C TH AD 6C 6D QS 7S".split(" "),
    actual: "6C 6D 3H AC QS 2H 9D 8H TS 9H 9C 5D 4D 3D 8D 2D QH 8C 6S KS 7C AS 5S KD 9S TH QC 4S 2S 4H 3S 2C QD 8S JC 5C JD TC JH JS TD 7H 6H AH 5H AD 4C KC 3C KH 7D 7S".split(" ")
  },
  {
    start: "6C 6D 3H AC QS 2H 9D 8H TS 9H 9C 5D 4D 3D 8D 2D QH 8C 6S KS 7C AS 5S KD 9S TH QC 4S 2S 4H 3S 2C QD 8S JC 5C JD TC JH JS TD 7H 6H AH 5H AD 4C KC 3C KH 7D 7S".split(" ").reverse(),
    blind: "7D KH 3C QH KC 2D 2C 8D 4C AD QD 5H 3D 4D AH 5C 5D 6H 8S 9C 9H 7H JS TD TS JH TC 8H 9D 3S 2H JD AC QS 4H KD 2S 5S AS JC 3H 6D 7C KS 6C 7S 6S 8C 4S QC TH 9S".split(" "),
    actual: "7S 7C KS AD 5H AH 6S 8C 6H 7H TD QH 2D JS JH TC JD 8D 3D 5C 2H 4D 5D QS 9C JC 9H 8S QD TS 2C AC 3H 6D 6C 7D KH 3C KC 4C 8H 3S 4H 2S 9D 4S QC TH KD 5S AS 9S".split(" ")
  }
];

function replay({start, blind, actual}) {
  for (const cards of [start,blind,actual]) {
    if (new Set(cards).size!==52 || cards.length!==52 ||
        cards.some(c=>!/^[A23456789TJQK][SHDC]$/.test(c))) throw Error("Invalid deck");
  }
  const ring=start.slice(), packets=[start.slice(0,26),start.slice(26)];
  let expected=0, mass=[1];
  return actual.map((card,i)=>{
    const pick=i ? ring[0] : blind[0];
    const packet=packets[Number(packets[1].length>packets[0].length)][0];
    // Independent uniform guesses among the cards still available.
    const p=1/ring.length;
    expected+=p;
    mass=[...mass,0].map((x,k)=>x*(1-p)+(mass[k-1]||0)*p);
    function quantile(q) {
      let s=0;
      return mass.findIndex(x=>(s+=x)>=q);
    }
    // Only now consume the reveal and advance both circular pointers.
    for (const queue of [ring,...packets]) {
      const k=queue.indexOf(card);
      if(k<0) continue;
      const before=queue.splice(0,k);
      queue.shift();
      queue.push(...before);
    }
    return {card,pick,packet,blind:blind[i],expected,lo:quantile(.025),hi:quantile(.975)};
  });
}
if(typeof module!=="undefined") module.exports={trials,replay};

