"use strict";
// Work in top-first order, with a physical card count i, left count j,
// and drift d = observed events consumed minus cards released.
function alignment(order, labels, params){
  const n=order.length;
  const {split,cut,splitRadius=0,cutRadius=0,reliability=.90,slip=0}=params;
  const span=slip?(params.band??2):0, width=span*2+1, stride=(n+1)*width;
  const ix=(i,j,d)=>i*stride+j*width+d+span;
  const p={L:1,R:0,l:reliability,r:1-reliability,"?":.5};
  const q=(a,left)=>left?p[a]:1-p[a];
  const transitions=Array.from({length:n*width},(_,index)=>{
    const i=Math.floor(index/width),d=index%width-span,e=i+d;
    const list=[];
    if(e<0||e>labels.length)return list;
    for(const left of [1,0]){
      if(d>-span)list.push([left,d-1,slip]);
      if(e<labels.length){
        const a=q(labels[e],left);
        if(a)list.push([left,d,(1-2*slip)*a]);
        const both=e+1<labels.length&&a*q(labels[e+1],left);
        if(d<span&&both)list.push([left,d+1,slip*both]);
      }
    }
    return list;
  });
  const edges=(i,d)=>transitions[i*width+d+span];
  const first=new Float64Array((n+1)*stride);
  first[ix(0,0,0)]=1;
  for(let i=0;i<n;i++)for(let j=0;j<=i;j++)for(let d=-span;d<=span;d++){
    const f=first[ix(i,j,d)];
    if(f)for(const [left,nd,w] of edges(i,d))first[ix(i+1,j+left,nd)]+=f*w;
  }
  // Memoized suffix weight up to a *specified* endpoint, including the
  // event boundary. After wrapping we need a bridge to the original pivot.
  const cache=new Map();
  function bridge(end,k,drift){
    const key=ix(end,k,drift);
    if(cache.has(key))return cache.get(key);
    const table=new Float64Array((end+1)*stride);
    table[key]=1;
    for(let i=end-1;i>=0;i--)for(let j=Math.max(0,k-end+i);j<=Math.min(i,k);j++)
      for(let d=-span;d<=span;d++){
        let w=0;
        for(const [left,nd,a] of edges(i,d))w+=a*table[ix(i+1,j+left,nd)];
        table[ix(i,j,d)]=w;
      }
    cache.set(key,table);
    return table;
  }
  const start=[];
  const endDrift=labels.length-n;
  let evidence=0, hypotheses=0;
  for(let a=Math.max(1,split-splitRadius);a<=Math.min(n-1,split+splitRadius);a++){
    let choose=1;
    for(let k=1;k<=a;k++)choose=choose*(n-k+1)/k;
    const end=bridge(n,a,endDrift);
    for(let offset=-cutRadius;offset<=cutRadius;offset++){
      const c=(cut+offset+n)%n;
      hypotheses++;
      for(let j=Math.max(0,a-n+c);j<=Math.min(a,c);j++)for(let d=-span;d<=span;d++){
        const id=ix(c,j,d);
        const w=first[id]*end[id]/choose;
        if(!w)continue;
        evidence+=w;
        const pivot={a,c,j,d,end,id:start.length};
        start.push({pivot,i:c,j,d,w,hole:0});
      }
    }
  }
  for(const s of start)s.w/=evidence;
  function step(s,emit){
    let {i,j,d,pivot}=s;
    if(i===n){i=0;j=0;d=0}
    const W=i<pivot.c?bridge(pivot.c,pivot.j,pivot.d):pivot.end;
    const base=W[ix(i,j,d)];
    for(const [left,nd,a] of edges(i,d)){
      const w=a*W[ix(i+1,j+left,nd)];
      if(w)emit(order[left?j:pivot.a+i-j],{i:i+1,j:j+left,d:nd,pivot,w:s.w*(w/base),hole:s.hole});
    }
  }
  const key=s=>s.pivot.id*(n+1)*stride+ix(s.i,s.j,s.d);
  // Apply reveal masks before summing position marginals in riffle order.
  function marginals(sequence=[],banned=0){
    const rows=Array.from({length:n-sequence.length},()=>new Map());
    const f=new Float64Array(first.length),b=new Float64Array(first.length);
    const pairs=new Map();
    for(const {pivot} of start)pairs.set(pivot.c*n+pivot.a,pivot);
    for(const {a,c} of pairs.values()){
      let choose=1;
      for(let k=1;k<=a;k++)choose=choose*(n-k+1)/k;
      f.fill(0);b.fill(0);
      f[ix(0,0,0)]=1/choose;b[ix(n,a,endDrift)]=1;
      function pass(i,forward){
        const pos=(i+n-c)%n,observed=sequence[pos],row=rows[pos-sequence.length];
        for(let j=Math.max(0,a-n+i);j<=Math.min(a,i);j++)for(let d=-span;d<=span;d++){
          const from=ix(i,j,d);
          if(!f[from])continue;
          for(const [left,nd,w] of edges(i,d)){
            if(left?j>=a:i-j>=n-a)continue;
            const card=order[left?j:a+i-j];
            if(observed&&!card.startsWith(observed))continue;
            if(observed===null&&banned&&(banned===1?card[0]==="A":"TJQK".includes(card[0])))continue;
            const to=ix(i+1,j+left,nd);
            if(forward)f[to]+=w*f[from];
            else if(b[to]){
              const m=w*b[to];
              b[from]+=m;
              if(row)row.set(card,(row.get(card)||0)+m*f[from]);
            }
          }
        }
      }
      for(let i=0;i<n;i++)pass(i,true);
      for(let i=n-1;i>=0;i--)pass(i,false);
    }
    return rows.map(row=>{
      const z=[...row.values()].reduce((a,b)=>a+b,0);
      return [...row].map(([c,w])=>[c,w/z]).sort((a,b)=>b[1]-a[1]);
    });
  }
  return {start,step,key,marginals,evidence:evidence/hypotheses};
}
if(typeof module!=="undefined")module.exports={alignment};
