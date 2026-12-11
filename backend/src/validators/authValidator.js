
const Joi = require("joi");

const registerSchema = Joi.object({
  firstName: Joi.string()
    .trim()
    .min(2)
    .max(50)
    .required(),

  lastName: Joi.string()
    .trim()
    .min(2)
    .max(50)
    .required(),

  email: Joi.string()
    .trim()
    .lowercase()
    .email({ tlds: { allow: false } })
    .max(254)
    .required(),

  phone: Joi.string()
    .trim()
    .pattern(/^\+?[0-9]{10,15}$/)
    .allow(null)
    .optional(),

  password: Joi.string()
    .min(12)
    .max(72, "utf8")
    .required(),

  confirmPassword: Joi.string()
    .valid(Joi.ref("password"))
    .required()
    .messages({
      "any.only": "Passwords do not match",
      "any.required": "Password confirmation is required",
    }),
}).required();


// Validation schema for user login.
const loginSchema = Joi.object({
  email: Joi.string()
    .trim()
    .lowercase()
    .email({ tlds: { allow: false } })
    .max(254)
    .required(),

  password: Joi.string()
    .max(72, "utf8")
    .required(),
}).required();


// Validation schema for refresh token requests.
const refreshSchema = Joi.object({
  refreshToken: Joi.string()
    .length(64)
    .pattern(/^[0-9a-f]{64}$/)
    .required()
    .messages({
      "string.length": "Invalid refresh token format",
      "string.pattern.base": "Invalid refresh token format",
      "any.required": "Refresh token is required",
    }),
}).required();


module.exports = {
  registerSchema,
  loginSchema,
  refreshSchema,
};
