const Joi = require("joi");

const updateProfileSchema = Joi.object({
  firstName: Joi.string().trim().min(2).max(50),

  lastName: Joi.string().trim().min(2).max(50),

  phone: Joi.string()
    .trim()
    .pattern(/^\+?[0-9]{10,15}$/)
    .allow(null),
})
  .min(1)
  .required();

module.exports = {
  updateProfileSchema,
};