const opayProvider = require("./opayProvider");

const providers = {
  OPay: opayProvider,
};

const getPaymentProvider = (provider) => {
  if (!Object.hasOwn(providers, provider)) {
    const error = new Error(
      "Payment provider is not supported"
    );

    error.statusCode = 400;

    throw error;
  }

  return providers[provider];
};

module.exports = {
  getPaymentProvider,
};