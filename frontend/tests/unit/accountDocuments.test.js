import test from 'node:test';
import assert from 'node:assert/strict';
import {profileFields,profilePatch,sameAccount} from '../../src/utils/account.js';
import {documentModel} from '../../src/utils/documents.js';
const user={id:'customer-1',role:'customer',isActive:true,firstName:'Test',lastName:'Customer',phone:'+2348000000001'};
const invoice={_id:'invoice-1',invoiceNumber:'INV-001',amountKobo:150000,currency:'NGN',status:'paid',user:{...user,email:'test@example.test',password:'secret'},transaction:'transaction-1',rental:'rental-1',description:'Rental charge',issuedAt:'2026-12-20T12:00:00Z'};
const transaction={_id:'transaction-1',reference:'WDR-TEST',type:'withdrawal',amountKobo:10000,currency:'NGN',status:'successful',user,provider:'OPay',beneficiary:{accountNumber:'secret-bank-number'}};

test('profile sends changed allowlisted fields only',()=>{
  assert.deepEqual(profilePatch({...user,firstName:' Updated ',role:'admin',email:'bad@example.test',wallet:'bad'},user),{firstName:'Updated'});
  assert.deepEqual(Object.keys(profileFields({...user,password:'secret'})),['firstName','lastName','phone']);
});
test('profile allows optional previously-empty phone and rejects invalid changes',()=>{
  assert.deepEqual(profilePatch({...user,phone:'+2348000000002'},{...user,phone:null}),{phone:'+2348000000002'});
  assert.throws(()=>profilePatch({...user,phone:'abc'},user),/valid phone/);
  assert.throws(()=>profilePatch({...user,phone:''},user),/valid phone/);
  assert.throws(()=>profilePatch({...user,firstName:' '},user),/first and last/);
  assert.throws(()=>profilePatch({...user,lastName:'a'.repeat(51)},user),/first and last/);
  assert.throws(()=>profilePatch(user,user),/No profile changes/);
});
test('profile cannot accept changed identity or role',()=>{
  assert.ok(sameAccount(user,{...user,id:undefined,_id:user.id}));
  assert.equal(sameAccount(user,{...user,id:'another'}),false);
  assert.equal(sameAccount(user,{...user,role:'admin'}),false);
  assert.equal(sameAccount(user,{...user,isActive:false}),false);
});
test('paid invoice prints exact reference and recorded amount without sensitive fields',()=>{
  const d=documentModel('invoices',invoice,'invoice-1');
  assert.equal(d.reference,'INV-001');
  assert.equal(d.amount,'₦1,500.00');
  assert.equal(d.complete,true);
  assert.equal(d.warning,'');
  assert.ok(d.rows.some(([k,v])=>k==='Transaction ID'&&v==='transaction-1'));
  assert.ok(!JSON.stringify(d).includes('secret'));
});
test('ledger receipt is not independent bank settlement confirmation',()=>{
  const d=documentModel('transactions',transaction,'transaction-1');
  assert.equal(d.title,'Wallet transaction receipt');
  assert.match(d.disclaimer,/does not independently confirm a bank payout/);
  assert.ok(!JSON.stringify(d).includes('secret-bank-number'));
});
test('pending and failed ledger records cannot be labelled receipts',()=>{
  for(const status of ['pending','failed','reversed','unknown']){
    const d=documentModel('transactions',{...transaction,status},'transaction-1');
    assert.equal(d.title,'Wallet transaction record');
    assert.match(d.warning,/not proof of payment/);
    assert.equal(d.complete,false);
  }
  assert.match(documentModel('invoices',{...invoice,status:'pending'},'invoice-1').warning,/not proof/);
});
test('print requires exact record ID, reference, currency and nonnegative integer kobo',()=>{
  for(const patch of [{_id:'another'},{currency:'USD'},{amountKobo:-1},{amountKobo:0.1},{amountKobo:null},{invoiceNumber:''},{status:''}]){
    assert.throws(()=>documentModel('invoices',{...invoice,...patch},'invoice-1'),/Cannot print/);
  }
  assert.equal(documentModel('invoices',{...invoice,amountKobo:0},'invoice-1').amount,'₦0.00');
  assert.throws(()=>documentModel('wallets',invoice,'invoice-1'),/Cannot print/);
});
