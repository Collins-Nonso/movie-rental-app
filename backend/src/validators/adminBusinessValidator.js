const Joi = require("joi");

const objectId = Joi.string()
    .hex()
    .length(24);

const reference = Joi.string()
    .trim()
    .min(1)
    .max(150)
    .pattern(/^[a-zA-Z0-9_-]+$/);

const reason = Joi.string()
    .trim()
    .min(5)
    .max(500)
    .required();

const common = {
    page: Joi.number().integer().min(1).max(10000).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
    userId: objectId,
    from: Joi.date().iso(),
    to: Joi.date().iso()
};

const search = Joi.string()
    .trim()
    .min(1)
    .max(100);

const provider = Joi.string()
    .valid("internal", "OPay", "Paystack", "Monnify");

const querySchemas = {
    wallets: Joi.object({
        ...common,
        status: Joi.string().valid(
            "active", "suspended", "closed"
        )
    }),

    transactions: Joi.object({
        ...common,
        search,
        walletId: objectId,
        provider,
        type: Joi.string().valid(
            "deposit",
            "withdrawal",
            "rental_payment",
            "refund"
        ),
        status: Joi.string().valid(
            "pending", "successful", "failed", "reversed"
        )
    }),

    payments: Joi.object({
        ...common,
        search,
        provider,
        status: Joi.string().valid(
            "initializing",
            "pending",
            "successful",
            "failed",
            "cancelled",
            "unknown",
            "reversed"
        )
    }),

    withdrawals: Joi.object({
        ...common,
        search,
        provider,
        status: Joi.string().valid(
            "reserved",
            "processing",
            "pending",
            "successful",
            "failed",
            "unknown",
            "reversed"
        )
    }),

    rentals: Joi.object({
        ...common,
        search,
        movieId: objectId,
        status: Joi.string().valid(
            "pending", "active", "expired", "cancelled"
        )
    }),

    invoices: Joi.object({
        ...common,
        search,
        status: Joi.string().valid(
            "unpaid", "paid", "cancelled", "refunded"
        )
    })
};

const walletStatusSchema = Joi.object({
    status: Joi.string()
        .valid("active", "suspended")
        .required(),
    reason
}).required();

const verificationSchema = Joi.object({
    reason
}).required();

module.exports = {
    objectId,
    reference,
    querySchemas,
    walletStatusSchema,
    verificationSchema
};