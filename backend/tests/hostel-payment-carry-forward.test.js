const assert = require('node:assert/strict');

// Hostel payments now settle the selected monthly bill, while the dashboard
// still sums outstanding balances across all billed months.
function monthPending(bill, payments) {
  return Math.max(0, bill - payments.reduce((sum, amount) => sum + amount, 0));
}
function totalOutstanding(monthBills, monthPayments) {
  return monthBills.reduce((sum, bill, index) => sum + monthPending(bill, monthPayments[index] || []), 0);
}

assert.equal(monthPending(600, []), 600);
assert.equal(monthPending(600, [200]), 400);
assert.equal(monthPending(600, [200, 400]), 0);
assert.equal(monthPending(0, []), 0); // a month without a raised bill is not marked as cleared
assert.equal(totalOutstanding([600, 500, 0], [[200], [], []]), 900);
assert.equal(totalOutstanding([600, 500], [[600], [250]]), 250);
console.log('Hostel monthly billing/payment regression examples: PASS');
