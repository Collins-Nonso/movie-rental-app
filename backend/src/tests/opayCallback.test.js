const assert = require("node:assert/strict");

const {
  buildCallbackSignatureContent,
  generateCallbackSignature,
  verifyCallbackSignature,
} = require("../utils/opayCallbackUtils");

const {
  validateVerifiedPayment,
} = require("../services/payments/settlementService");

const secret = "development-callback-test-key";

const payload = {
  amount: "100000",
  currency: "NGN",
  reference: "DEP-test-reference",
  refunded: false,
  status: "SUCCESS",
  timestamp: "2026-12-15T10:00:00Z",
  token: "test-token",
  transactionId: "test-order-001",
};

let passed = 0;

const pass = (message) => {
  passed++;
  console.log(`PASS: ${message}`);
};

try {
  const content = buildCallbackSignatureContent(
    payload
  );

  assert.equal(
    content,
    '{Amount:"100000",Currency:"NGN",' +
    'Reference:"DEP-test-reference",Refunded:f,' +
    'Status:"SUCCESS",' +
    'Timestamp:"2026-12-15T10:00:00Z",' +
    'Token:"test-token",' +
    'TransactionID:"test-order-001"}'
  );

  pass("Canonical callback signature content");

  const signature = generateCallbackSignature(
    payload,
    secret
  );

  assert.equal(signature.length, 128);

  pass("SHA3-512 signature length");

  const body = {
    type: "transaction-status",
    payload,
    sha512: signature,
  };

  assert.equal(
    verifyCallbackSignature(body, secret),
    true
  );

  pass("Valid callback signature");

  assert.equal(
    verifyCallbackSignature(body, "wrong-key"),
    false
  );

  pass("Incorrect secret rejected");

  assert.equal(
    verifyCallbackSignature(
      {
        ...body,
        payload: {
          ...payload,
          amount: "999999",
        },
      },
      secret
    ),
    false
  );

  pass("Tampered amount rejected");

  assert.equal(
    verifyCallbackSignature(
      {
        ...body,
        payload: {
          ...payload,
          status: "FAIL",
        },
      },
      secret
    ),
    false
  );

  pass("Tampered status rejected");

  assert.equal(
    verifyCallbackSignature(
      { ...body, sha512: "invalid" },
      secret
    ),
    false
  );

  pass("Malformed signature rejected");

  assert.equal(
    verifyCallbackSignature({}, secret),
    false
  );

  pass("Missing payload rejected");

  assert.equal(
    verifyCallbackSignature(
      {
        ...body,
        payload: {
          ...payload,
          refunded: true,
        },
      },
      secret
    ),
    false
  );

  pass("Tampered refund flag rejected");

  assert.ok(
    buildCallbackSignatureContent({
      ...payload,
      refunded: true,
    }).includes("Refunded:t")
  );

  pass("Refund flag canonical formatting");

  const payment = {
    reference: payload.reference,
    amountKobo: 100000,
    currency: "NGN",
    providerReference: "test-order-001",
  };

  const verified = {
    ...payment,
    providerStatus: "SUCCESS",
    isVoided: false,
  };

  assert.doesNotThrow(() =>
    validateVerifiedPayment(payment, verified)
  );

  pass("Matching verified payment accepted");

  for (const change of [
    { amountKobo: 1 },
    { currency: "USD" },
    { reference: "another-reference" },
    { providerReference: "another-order" },
    { isVoided: true },
  ]) {
    assert.throws(
      () =>
        validateVerifiedPayment(payment, {
          ...verified,
          ...change,
        }),
      (error) => error.statusCode === 409
    );

    pass(
      `Verification mismatch rejected: ${
        Object.keys(change)[0]
      }`
    );
  }

  console.log(
    `\nALL ${passed} CALLBACK AND VERIFICATION TESTS PASSED!`
  );
} catch (error) {
  console.error("TEST FAILED:", error.message);
  process.exitCode = 1;
}