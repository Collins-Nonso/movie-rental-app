require("dotenv").config();

const readline = require("node:readline/promises");

const {
  stdin: input,
  stdout: output,
} = require("node:process");

const provider = require(
  "../services/payments/opayPayoutProvider"
);

const rl = readline.createInterface({
  input,
  output,
});

const sensitiveFields = new Set([
  "accountno",
  "accountnumber",
  "accountname",
  "customername",
  "name",
  "fullname",
  "beneficiaryname",
  "phone",
  "phonenumber",
  "mobile",
  "usermobile",
  "username",
  "email",
  "useremail",
  "userid",
  "merchantid",
  "authorization",
  "privatekey",
  "publickey",
  "secretkey",
  "token",
  "signature",
  "bvn",
  "nin",
  "balance",
  "availablebalance",
  "totalbalance",
  "reference",
  "merchantorderno",
  "orderno",
  "providerreference",
]);

const sanitize = (value) => {
  if (Array.isArray(value)) {
    return value.map(sanitize);
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,

        sensitiveFields.has(key.toLowerCase())
          ? "[REDACTED]"
          : sanitize(item),
      ])
    );
  }

  return value;
};

const show = (label, response) => {
  console.log(`\n===== ${label} =====`);

  console.log(
    JSON.stringify(sanitize(response), null, 2)
  );
};

const run = async () => {
  if (
    process.env.PAYMENT_ENV !== "sandbox" ||
    process.env.NODE_ENV !== "development"
  ) {
    throw new Error(
      "This script requires development sandbox mode"
    );
  }

  const action = process.argv[2];

  switch (action) {
    case "banks": {
      const result = await provider.getSupportedBanks();

      if (Array.isArray(result.data)) {
        show("SUPPORTED BANKS", {
          ...result,
          totalBanks: result.data.length,
          data: result.data.slice(0, 5),
        });
      } else {
        show("SUPPORTED BANKS", result);
      }

      break;
    }

    case "balance": {
      const result =
        await provider.getMerchantBalance();

      show("MERCHANT BALANCE", result);

      break;
    }

    case "validate-bank": {
      const bankCode = await rl.question(
        "Sandbox bank code: "
      );

      const accountNumber = await rl.question(
        "Authorized sandbox account number: "
      );

      const result =
        await provider.validateBankAccount({
          bankCode: bankCode.trim(),
          accountNumber: accountNumber.trim(),
        });

      show("BANK ACCOUNT VALIDATION", result);

      break;
    }

    case "validate-wallet": {
      const phone = await rl.question(
        "Authorized sandbox phone number (+234...): "
      );

      const result =
        await provider.validateOpayWallet(phone.trim());

      show("OPAY WALLET VALIDATION", result);

      break;
    }

    case "query": {
      const reference = await rl.question(
        "Existing sandbox payout reference: "
      );

      const result =
        await provider.queryPayout(reference.trim());

      show("PAYOUT STATUS QUERY", result);

      break;
    }

    default:
      console.log(
        "Available actions: banks, balance, " +
        "validate-bank, validate-wallet, query"
      );
  }
};

run()
  .catch((error) => {
    console.error("TEST FAILED:", error.message);
    process.exitCode = 1;
  })
  .finally(() => rl.close());