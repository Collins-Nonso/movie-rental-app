require("dotenv").config();

const assert = require("node:assert/strict");

process.env.OPAY_PAYOUT_ENABLED = "false";

process.env.OPAY_PAYOUT_FINAL_FAILURE_STATUSES =
  "MOCK_FINAL_FAILURE";

const {
  normalizeBanks,
  normalizeBeneficiary,
  normalizePayout,
} = require("../services/payments/opayPayoutResponse");

let passed = 0;

const test = (name, callback) => {
  callback();
  passed++;
  console.log(`PASS: ${name}`);
};

const withdrawal = {
  reference: "WDR-TEST-001",
  amountKobo: 5000,
  currency: "NGN",
  providerReference: null,
};

const response = {
  code: "00000",
  message: "SUCCESSFUL",

  data: {
    reference: withdrawal.reference,
    orderNo: "MOCK-ORDER-001",
    orderStatus: "SUCCESS",

    amount: {
      currency: "NGN",
      centValue: 5000,
      unit: "cent",
    },

    feeAmount: {
      currency: "NGN",
      centValue: 0,
      unit: "cent",
    },
  },
};

test("Successful payout normalized", () => {
  const result = normalizePayout(response, withdrawal);

  assert.equal(result.status, "successful");
  assert.equal(result.amountKobo, 5000);
});

test("Provider order number retained", () => {
  assert.equal(
    normalizePayout(response, withdrawal)
      .providerReference,
    "MOCK-ORDER-001"
  );
});

test("Provider business error rejected", () => {
  assert.throws(() =>
    normalizePayout(
      { code: "02812" },
      withdrawal
    )
  );
});

test("Amount mismatch rejected", () => {
  const copy = structuredClone(response);
  copy.data.amount.centValue = 100;

  assert.throws(() =>
    normalizePayout(copy, withdrawal)
  );
});

test("Currency mismatch rejected", () => {
  const copy = structuredClone(response);
  copy.data.amount.currency = "USD";

  assert.throws(() =>
    normalizePayout(copy, withdrawal)
  );
});

test("Amount unit mismatch rejected", () => {
  const copy = structuredClone(response);
  copy.data.amount.unit = "naira";

  assert.throws(() =>
    normalizePayout(copy, withdrawal)
  );
});

test("Reference mismatch rejected", () => {
  const copy = structuredClone(response);
  copy.data.reference = "ANOTHER-REFERENCE";

  assert.throws(() =>
    normalizePayout(copy, withdrawal)
  );
});

test("Provider reference mismatch rejected", () => {
  assert.throws(() =>
    normalizePayout(response, {
      ...withdrawal,
      providerReference: "OTHER-ORDER",
    })
  );
});

test("Unexpected payout fee rejected", () => {
  const copy = structuredClone(response);
  copy.data.feeAmount.centValue = 100;

  assert.throws(() =>
    normalizePayout(copy, withdrawal)
  );
});

test("Unknown status does not trigger refund", () => {
  const copy = structuredClone(response);
  copy.data.orderStatus = "UNRECOGNIZED_STATUS";

  const result = normalizePayout(copy, withdrawal);

  assert.equal(result.status, "pending");
  assert.equal(result.finalFailure, false);
});

test("Configured final failure normalized", () => {
  const copy = structuredClone(response);
  copy.data.orderStatus = "MOCK_FINAL_FAILURE";

  const result = normalizePayout(copy, withdrawal);

  assert.equal(result.status, "failed");
  assert.equal(result.finalFailure, true);
});

test("Supported banks normalized", () => {
  const banks = normalizeBanks({
    code: "00000",
    data: [
      { bankCode: "058", bankName: "Test Bank" },
      { bankCode: "058", bankName: "Test Bank" },
    ],
  });

  assert.equal(banks.length, 1);
  assert.equal(banks[0].bankCode, "058");
});

const account = {
  bankCode: "058",
  accountNumber: "0000000000",
};

const beneficiaryResponse = {
  code: "00000",
  data: {
    accountBankCode: "058",
    accountNo: "0000000000",
    accountName: "TEST BENEFICIARY",
  },
};

test("Verified beneficiary normalized", () => {
  const beneficiary = normalizeBeneficiary(
    beneficiaryResponse,
    account
  );

  assert.equal(
    beneficiary.accountName,
    "TEST BENEFICIARY"
  );
});

test("Beneficiary account mismatch rejected", () => {
  assert.throws(() =>
    normalizeBeneficiary(beneficiaryResponse, {
      ...account,
      accountNumber: "1111111111",
    })
  );
});

test("Beneficiary bank mismatch rejected", () => {
  assert.throws(() =>
    normalizeBeneficiary(beneficiaryResponse, {
      ...account,
      bankCode: "044",
    })
  );
});

console.log(
  `\nALL ${passed} PAYOUT RESPONSE TESTS PASSED!`
);