const Joi = require("joi");

const transactionQuerySchema = Joi.object({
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

  type: Joi.string().valid(
    "deposit",
    "withdrawal",
    "rental_payment",
    "refund"
  ),

  status: Joi.string().valid(
    "pending",
    "successful",
    "failed",
    "reversed"
  ),
});

module.exports = {
  transactionQuerySchema,
};