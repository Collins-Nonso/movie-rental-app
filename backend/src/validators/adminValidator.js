const Joi = require("joi");

const customerGrowthSchema = Joi.object({
  months: Joi.number()
    .integer()
    .min(1)
    .max(24)
    .default(12),
});

const customerQuerySchema = Joi.object({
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

  search: Joi.string()
    .trim()
    .max(100)
    .allow(""),

  status: Joi.string()
    .valid("all", "active", "suspended")
    .default("all"),

  sort: Joi.string()
    .valid("newest", "oldest", "name")
    .default("newest"),
});

const reasonSchema = Joi.string()
  .trim()
  .min(5)
  .max(250)
  .required();

const customerStatusSchema = Joi.object({
  isActive: Joi.boolean()
    .strict()
    .required(),

  reason: reasonSchema,
});

const revokeSessionsSchema = Joi.object({
  reason: reasonSchema,
});

module.exports = {
  customerGrowthSchema,
  customerQuerySchema,
  customerStatusSchema,
  revokeSessionsSchema,
};