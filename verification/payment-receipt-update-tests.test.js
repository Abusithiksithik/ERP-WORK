const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const file = path.join(__dirname, '../frontend/src/pages/payments/PaymentReceipt.tsx');
const source = fs.readFileSync(file, 'utf8');

test('receipt uses saved payment ID to generate deterministic unique bill number', () => {
  assert.match(source, /NH-\$\{prefix\}-\$\{form\.paymentDate\.replace\(\/-\/g, ''\)\}-\$\{String\(paymentId\)\.padStart\(6, '0'\)\}/);
  assert.match(source, /if \(!paymentId\) throw new Error/);
});

test('thermal receipt is formatted for 80mm roll and prints the sample identity fields', () => {
  assert.match(source, /@page\s*\{\s*size:\s*80mm auto;\s*margin:\s*3mm;\s*\}/);
  for (const label of ['Bill No.', 'Bill Date', 'Reg. No.', 'Student Name', 'Bill Amt.', 'Total Paid', 'Balance Due']) {
    assert.ok(source.includes(label), `missing receipt field ${label}`);
  }
  assert.doesNotMatch(source, /NALAM HEALTH CARE/i);
});

test('QR payload contains bill, student and paid/pending payment details', () => {
  for (const key of ['billNo:', 'billDate:', 'registrationNo:', 'studentName:', 'feeCategory:', 'amountPaidThisBill:', 'totalPaidAfterThisBill:', 'pendingAfterThisBill:', 'paymentMethod:', 'transactionReference:']) {
    assert.ok(source.includes(key), `missing QR payload key ${key}`);
  }
  assert.match(source, /qrcodejs\/1\.0\.0\/qrcode\.min\.js/);
});

test('Adjustment and Add Student both navigate to New Candidates starting page', () => {
  assert.equal((source.match(/navigate\('\/new-admissions'\)/g) || []).length, 2);
  assert.doesNotMatch(source, />Adjustment<\/button>/);
  assert.match(source, />Add Student<\/button>/);
});


test('receipt calculates bill amount from the selected fee category and uses local calendar date', () => {
  assert.match(source, /selectedEnrollment\?\.total_fee \|\| tuitionTotal/);
  assert.match(source, /category === 'hostel'[\s\S]*?category === 'tuition'[\s\S]*?examTotal/);
  assert.match(source, /const today = \(\) => \{ const d = new Date\(\)/);
});
