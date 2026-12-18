const Joi = require("joi");
const mongoose = require("mongoose");

const DAY = 86400000;

const date = Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/);

const objectId = Joi.string().hex().length(24);

const reportSchema = Joi.object({
    from: date,
    to: date,
    userId: objectId
});

const auditSchema = Joi.object({
    from: date,
    to: date,
    page: Joi.number().integer().min(1).max(10000).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
    action: Joi.string().pattern(/^[A-Z_]+$/).max(100),
    targetType: Joi.string().valid(
        "User",
        "Wallet",
        "Payment",
        "Withdrawal",
        "Report"
    ),
    adminId: objectId
});

function badRequest(message) {
    const error = new Error(message);
    error.statusCode = 400;
    return error;
}

function parseDate(value) {
    const result = new Date(`${value}T00:00:00.000Z`);

    if (
        Number.isNaN(result.getTime()) ||
        result.toISOString().slice(0, 10) !== value
    ) {
        throw badRequest("Invalid calendar date");
    }

    return result;
}

function parseQuery(input = {}, audit = false) {
    const schema = audit ? auditSchema : reportSchema;

    const { error, value } = schema.validate(input, {
        abortEarly: false,
        allowUnknown: false
    });

    if (error) {
        throw badRequest(error.details[0].message);
    }

    const today = new Date().toISOString().slice(0, 10);

    const lastDay = parseDate(value.to || today);

    const defaultFrom = new Date(
        lastDay.getTime() - 29 * DAY
    ).toISOString().slice(0, 10);

    const start = parseDate(value.from || defaultFrom);
    const end = new Date(lastDay.getTime() + DAY);

    if (
        start >= end ||
        end.getTime() - start.getTime() > 366 * DAY
    ) {
        throw badRequest(
            "Date range must be between 1 and 366 days"
        );
    }

    return {
        ...value,
        userId: value.userId
            ? new mongoose.Types.ObjectId(value.userId)
            : undefined,
        start,
        end,
        period: {
            from: start.toISOString().slice(0, 10),
            to: lastDay.toISOString().slice(0, 10),
            timezone: "UTC"
        }
    };
}

module.exports = {
    parseQuery,
    badRequest
};