const Joi = require("joi");

const config = require("../config/withdrawal");

const bankCode = Joi.string()
  .pattern(/^\d{3,6}$/)
  .required();

const accountNumber = Joi.string()
  .pattern(/^\d{10}$/)
  .required();

const verifyBankSchema = Joi.object({
  bankCode,
  accountNumber,
});

const withdrawalSchema = Joi.object({
  bankCode,
  accountNumber,

  amountKobo: Joi.number()
    .integer()
    .min(config.minAmountKobo)
    .max(config.maxAmountKobo)
    .strict()
    .required(),

  idempotencyKey: Joi.string()
    .pattern(/^[a-zA-Z0-9_-]{16,100}$/)
    .required(),
});

const withdrawalQuerySchema = Joi.object({
  page: Joi.number()
    .integer()
    .min(1)
    .max(10000)
    .default(1),

  limit: Joi.number()
    .integer()
    .min(1)
    .max(100)
    .default(20),

  status: Joi.string().valid(
    "reserved",
    "processing",
    "pending",
    "successful",
    "failed",
    "unknown",
    "reversed"
  ),
});

module.exports = {
  verifyBankSchema,
  withdrawalSchema,
  withdrawalQuerySchema,
};