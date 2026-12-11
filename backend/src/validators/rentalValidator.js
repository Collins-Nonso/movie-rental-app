const Joi = require("joi");

const checkoutSchema = Joi.object({
  movieId: Joi.string()
    .hex()
    .length(24)
    .required(),

  checkoutReference: Joi.string()
    .trim()
    .pattern(/^[a-zA-Z0-9_-]+$/)
    .min(16)
    .max(100)
    .required(),
}).required();

const rentalQuerySchema = Joi.object({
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
    "pending",
    "active",
    "expired",
    "cancelled"
  ),
});

const invoiceQuerySchema = Joi.object({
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
    "unpaid",
    "paid",
    "cancelled",
    "refunded"
  ),
});

module.exports = {
  checkoutSchema,
  rentalQuerySchema,
  invoiceQuerySchema,
};