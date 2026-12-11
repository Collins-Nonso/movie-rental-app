const Joi = require("joi");

const config = require("../config/payment");

const depositSchema = Joi.object({
  provider: Joi.string()
    .valid("OPay")
    .required(),

  amountKobo: Joi.number()
    .integer()
    .min(config.minDepositKobo)
    .max(config.maxDepositKobo)
    .strict()
    .required(),
}).required();

module.exports = {
  depositSchema,
};