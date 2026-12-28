const test=require('node:test'), assert=require('node:assert/strict');
const {trials,replay}=require('./replay');
for(const [i,t] of trials.entries()){
 test('Trial '+(3+i)+' exact results and controls',()=>{
  const rows=replay(t);
  const score=(key,n=52)=>rows.slice(0,n).filter(r=>r[key]===r.card).length;
  assert.deepEqual([score('pick'),score('pick',26),score('pick',51),score('packet'),score('blind')],[29,13-i,28,24-i,1]);
  assert.equal(rows[51].expected.toFixed(2),'4.54');
  assert.equal(rows[25].expected.toFixed(2),'0.68');
  assert.equal(rows[51].blind,rows[51].card);
  const value=c=>'TJQK'.includes(c[0])?'T':c[0];
  assert.equal(rows.filter(r=>value(r.pick)===value(r.card)).length,32+i);
 });
 test('Future reveals cannot change a prediction '+i,()=>{
  const ref=replay(t);
  for(let n=0;n<52;n++){
   const actual=t.actual.slice(0,n).concat(t.actual.slice(n).reverse());
   const row=replay({...t,actual})[n];
   for(const k of ['pick','packet']){
    assert.equal(row[k],ref[n][k]);
    assert.ok(!actual.slice(0,n).includes(row[k]));
   }
  }
  assert.throws(()=>replay({...t,actual:Array(52).fill('AS')}));
 });
}
