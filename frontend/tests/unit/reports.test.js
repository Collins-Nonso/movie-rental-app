import test from 'node:test';
import assert from 'node:assert/strict';
import {validDateOnly,reportRange,matchingPeriod,csvName,canReconcile,reconcilePayload,paymentReference,dailyChartRows,linkedId} from '../../src/utils/reports.js';

test('date-only validation accepts leap days and rejects impossible dates',()=>{
  assert.equal(validDateOnly('2024-02-29'),true);
  for(const v of ['2026-02-29','2026-02-31','2026-13-01','2026-1-1','2026-12-18T00:00:00Z',null])assert.equal(validDateOnly(v),false);
});
test('default date period is left to API and invalid/reversed ranges rejected',()=>{
  assert.deepEqual(reportRange(),{});
  assert.deepEqual(reportRange('2026-12-01','2026-12-18'),{from:'2026-12-01',to:'2026-12-18'});
  assert.throws(()=>reportRange('2026-12-01',''));
  assert.throws(()=>reportRange('2026-12-18','2026-12-01'));
});
test('report periods must agree across response endpoints',()=>{
  const period={from:'2026-12-01',to:'2026-12-18',timezone:'UTC'};
  assert.equal(matchingPeriod(period,{...period}),true);
  assert.equal(matchingPeriod(period,{...period,to:'2026-12-19'}),false);
  assert.equal(matchingPeriod(period,{...period,timezone:'Africa/Lagos'}),false);
  assert.equal(matchingPeriod(null,period),false);
});
test('CSV names use validated date-only period and allowlisted resources',()=>{
  const period={from:'2026-12-01',to:'2026-12-18'};
  assert.equal(csvName('payments',period),'movie-rental-payments-2026-12-01-2026-12-18.csv');
  assert.throws(()=>csvName('users',period));
  assert.throws(()=>csvName('../payments',period));
  assert.throws(()=>csvName('payments',{}));
});
test('reconciliation available only to sandbox OPay records with a reference',()=>{
  const payment={provider:'OPay',environment:'sandbox',reference:'PAY-TEST'};
  assert.equal(canReconcile(payment),true);
  for(const override of [{environment:'production'},{provider:'other'},{environment:null},{reference:''}])assert.equal(canReconcile({...payment,...override}),false);
});
test('payment reference rather than document ID is required',()=>{
  assert.equal(paymentReference({_id:'abc',reference:'DEP-123'}),'DEP-123');
  assert.throws(()=>paymentReference({_id:'abc'}));
});
test('reconciliation sends only a trimmed reason and rejects invalid length',()=>{
  assert.deepEqual(reconcilePayload('  review sandbox record  '),{reason:'review sandbox record'});
  assert.throws(()=>reconcilePayload('   '));
  assert.throws(()=>reconcilePayload('x'.repeat(251)));
});
test('daily analytics preserve integer kobo and missing series are not invented',()=>{
  const {rows,series}=dailyChartRows([{date:'2026-12-02',type:'deposit',amountKobo:101},{date:'2026-12-01',type:'rental_payment',amountKobo:150025},{date:'2026-12-02',type:'deposit',amountKobo:99}]);
  const dep=series.find(s=>s.type==='deposit').key;
  assert.equal(rows[0].date,'2026-12-01');
  assert.equal(rows[0][dep],undefined);
  assert.equal(rows[1][dep],200);
  assert.throws(()=>dailyChartRows([{date:'2026-12-02',type:'deposit',amountKobo:Number.MAX_SAFE_INTEGER},{date:'2026-12-02',type:'deposit',amountKobo:1}]));
});
test('linked ids support populated and unpopulated records without object dumps',()=>{
  assert.equal(linkedId({id:'abc'}),'abc');
  assert.equal(linkedId({_id:'abc'}),'abc');
  assert.equal(linkedId('abc'),'abc');
  assert.equal(linkedId(null),null);
});
