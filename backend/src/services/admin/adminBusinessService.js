const mongoose = require("mongoose");

const User = require("../../models/User");
const Wallet = require("../../models/Wallet");
const Transaction = require("../../models/Transaction");
const Payment = require("../../models/Payment");
const Withdrawal = require("../../models/Withdrawal");
const Rental = require("../../models/Rental");
const Invoice = require("../../models/Invoice");
const AdminAuditLog = require("../../models/AdminAuditLog");

const paymentConfig = require("../../config/payment");
const withdrawalConfig = require("../../config/withdrawal");

const paymentService = require("../payments/paymentService");

const payoutService = require(
    "../payments/payoutOrchestrationService"
);

function businessError(message, statusCode) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

const resources = {
    wallets: {
        model: Wallet,
        fields: `
            _id user balanceKobo currency status
            createdAt updatedAt
        `
    },

    transactions: {
        model: Transaction,
        fields: `
            _id user wallet type amountKobo currency
            status provider reference providerReference
            description createdAt updatedAt
        `,
        searchFields: [
            "reference",
            "providerReference"
        ]
    },

    payments: {
        model: Payment,
        reference: true,
        environment: () => paymentConfig.environment,
        fields: `
            _id user wallet provider environment type
            reference providerReference amountKobo currency
            status providerStatus transaction verifiedAt
            settledAt createdAt updatedAt
        `,
        searchFields: [
            "reference",
            "providerReference"
        ]
    },

    withdrawals: {
        model: Withdrawal,
        reference: true,
        environment: () => withdrawalConfig.environment,
        fields: `
            _id user wallet provider environment
            reference providerReference amountKobo currency
            status providerStatus beneficiary.bankCode
            debitTransaction reversalTransaction
            submittedAt verifiedAt completedAt
            createdAt updatedAt
        `,
        searchFields: [
            "reference",
            "providerReference"
        ]
    },

    rentals: {
        model: Rental,
        fields: `
            _id user movie movieTitle transaction
            rentalPriceKobo currency rentalDurationHours
            startDate endDate status createdAt updatedAt
        `,
        searchFields: [
            "movieTitle",
            "checkoutReference"
        ]
    },

    invoices: {
        model: Invoice,
        fields: `
            _id invoiceNumber user rental transaction
            description amountKobo currency status
            paidAt issuedAt createdAt updatedAt
        `,
        searchFields: ["invoiceNumber"]
    }
};

function getResource(name) {
    if (!Object.hasOwn(resources, name)) {
        throw businessError("Invalid resource", 400);
    }

    return resources[name];
}

function escapeRegex(value) {
    return value.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );
}

function environmentFilter(resourceName) {
    const resource = getResource(resourceName);

    if (!resource.environment) {
        return {};
    }

    const environment = resource.environment();

    if (!["sandbox", "production"].includes(environment)) {
        throw businessError(
            "Payment environment is not configured",
            503
        );
    }

    return { environment };
}

async function assertAdministrator(adminId, session) {
    if (!adminId || !mongoose.isValidObjectId(adminId)) {
        throw businessError("Authentication required", 401);
    }

    const query = User.findOne({
        _id: adminId,
        role: "admin",
        isActive: true
    }).select("_id");

    if (session) {
        query.session(session);
    }

    const admin = await query;

    if (!admin) {
        throw businessError(
            "Administrator access required",
            403
        );
    }

    return admin;
}

function buildFilter(resourceName, options) {
    const resource = getResource(resourceName);

    const filter = {
        ...environmentFilter(resourceName)
    };

    if (options.userId) {
        filter.user = options.userId;
    }

    if (options.walletId) {
        filter.wallet = options.walletId;
    }

    if (options.movieId) {
        filter.movie = options.movieId;
    }

    if (options.type) {
        filter.type = options.type;
    }

    if (options.provider) {
        filter.provider = options.provider;
    }

    if (options.status) {
        if (
            resourceName === "rentals" &&
            options.status === "active"
        ) {
            filter.status = "active";
            filter.endDate = { $gt: new Date() };

        } else if (
            resourceName === "rentals" &&
            options.status === "expired"
        ) {
            filter.$or = [
                { status: "expired" },
                {
                    status: "active",
                    endDate: { $lte: new Date() }
                }
            ];

        } else {
            filter.status = options.status;
        }
    }

    if (options.from || options.to) {
        filter.createdAt = {};

        if (options.from) {
            filter.createdAt.$gte = options.from;
        }

        if (options.to) {
            filter.createdAt.$lte = options.to;
        }

        if (
            options.from &&
            options.to &&
            options.from > options.to
        ) {
            throw businessError(
                "Invalid date range",
                400
            );
        }
    }

    if (
        options.search &&
        resource.searchFields
    ) {
        const expression = new RegExp(
            escapeRegex(options.search),
            "i"
        );

        const searchFilter = {
            $or: resource.searchFields.map(
                field => ({
                    [field]: expression
                })
            )
        };

        filter.$and = [
            ...(filter.$and || []),
            searchFilter
        ];
    }

    return filter;
}

function serialize(resourceName, record) {
    if (resourceName === "wallets") {
        record.balanceNaira =
            record.balanceKobo / 100;
    }

    if (typeof record.amountKobo === "number") {
        record.amountNaira = record.amountKobo / 100;
    }

    if (resourceName === "rentals") {
        record.rentalPriceNaira =
            record.rentalPriceKobo / 100;

        if (
            record.status === "active" &&
            new Date(record.endDate).getTime() <= Date.now()
        ) {
            record.status = "expired";
        }
    }

    return record;
}

function populateCustomer(query) {
    return query.populate({
        path: "user",
        select: "_id firstName lastName email isActive"
    });
}

async function listRecords(
    adminId,
    resourceName,
    options = {}
) {
    await assertAdministrator(adminId);

    const resource = getResource(resourceName);

    const page = options.page || 1;
    const limit = options.limit || 20;

    const filter = buildFilter(
        resourceName,
        options
    );

    const query = populateCustomer(
        resource.model.find(filter)
            .select(resource.fields)
            .sort({
                createdAt: -1,
                _id: -1
            })
            .skip((page - 1) * limit)
            .limit(limit)
    ).lean();

    const [records, total] = await Promise.all([
        query,
        resource.model.countDocuments(filter)
    ]);

    return {
        items: records.map(
            record => serialize(resourceName, record)
        ),
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit)
        }
    };
}

async function getRecord(
    adminId,
    resourceName,
    identifier
) {
    await assertAdministrator(adminId);

    const resource = getResource(resourceName);

    const filter = {
        ...environmentFilter(resourceName),
        [resource.reference ? "reference" : "_id"]:
            identifier
    };

    const record = await populateCustomer(
        resource.model.findOne(filter)
            .select(resource.fields)
    ).lean();

    if (!record) {
        throw businessError("Record not found", 404);
    }

    return serialize(resourceName, record);
}

// Match the administrator field in the existing audit schema.
function auditActorField() {
    const supported = [
        "admin",
        "adminId",
        "actor",
        "actorId",
        "performedBy"
    ];

    const field = supported.find(
        name => AdminAuditLog.schema.path(name)
    );

    if (!field) {
        throw new Error(
            "Check the administrator field in AdminAuditLog"
        );
    }

    return field;
}

async function writeAudit(
    {
        adminId,
        action,
        targetType,
        targetId,
        reason,
        previousState,
        newState
    },
    session
) {
    const payload = {
        [auditActorField()]: adminId,
        action,
        targetType,
        targetId,
        reason,
        previousState,
        newState
    };

    if (session) {
        const [log] = await AdminAuditLog.create(
            [payload],
            { session }
        );

        return log;
    }

    return AdminAuditLog.create(payload);
}

async function updateWalletStatus({
    adminId,
    walletId,
    status,
    reason
}) {
    if (!["active", "suspended"].includes(status)) {
        throw businessError(
            "Invalid wallet status",
            400
        );
    }

    if (
        typeof reason !== "string" ||
        reason.trim().length < 5 ||
        reason.trim().length > 500
    ) {
        throw businessError(
            "A valid reason is required",
            400
        );
    }

    const session = await mongoose.startSession();

    let result;

    try {
        await session.withTransaction(async () => {
            await assertAdministrator(
                adminId,
                session
            );

            const wallet = await Wallet.findById(
                walletId
            ).session(session);

            if (!wallet) {
                throw businessError(
                    "Wallet not found",
                    404
                );
            }

            if (wallet.status === "closed") {
                throw businessError(
                    "Closed wallets cannot be modified",
                    409
                );
            }

            if (wallet.status === status) {
                throw businessError(
                    `Wallet is already ${status}`,
                    409
                );
            }

            const previousStatus = wallet.status;

            wallet.status = status;

            await wallet.save({ session });

            await writeAudit({
                adminId,
                action: status === "suspended"
                    ? "WALLET_SUSPENDED"
                    : "WALLET_REACTIVATED",
                targetType: "Wallet",
                targetId: wallet._id,
                reason: reason.trim(),
                previousState: {
                    status: previousStatus
                },
                newState: { status }
            }, session);

            result = {
                _id: wallet._id,
                user: wallet.user,
                balanceKobo: wallet.balanceKobo,
                balanceNaira: wallet.balanceKobo / 100,
                currency: wallet.currency,
                status: wallet.status
            };
        });

        return result;

    } finally {
        await session.endSession();
    }
}

async function verifyRecord({
    adminId,
    resourceName,
    reference,
    reason
}) {
    await assertAdministrator(adminId);

    if (!["payments", "withdrawals"].includes(resourceName)) {
        throw businessError(
            "Resource cannot be verified",
            400
        );
    }

    if (
        typeof reason !== "string" ||
        reason.trim().length < 5 ||
        reason.trim().length > 500
    ) {
        throw businessError(
            "A valid reason is required",
            400
        );
    }

    const resource = getResource(resourceName);

    const record = await resource.model.findOne({
        ...environmentFilter(resourceName),
        reference
    }).select(
        "_id user reference status provider type"
    );

    if (!record) {
        throw businessError("Record not found", 404);
    }

    if (record.provider !== "OPay") {
        throw businessError(
            "Payment provider verification is not supported",
            400
        );
    }

    const isDeposit = resourceName === "payments";

    if (isDeposit && record.type !== "deposit") {
        throw businessError(
            "Only deposit payments are supported",
            400
        );
    }

    // Audit the request before contacting the provider.
    await writeAudit({
        adminId,
        action: isDeposit
            ? "DEPOSIT_VERIFICATION_REQUESTED"
            : "WITHDRAWAL_VERIFICATION_REQUESTED",
        targetType: isDeposit
            ? "Payment"
            : "Withdrawal",
        targetId: record._id,
        reason: reason.trim(),
        previousState: {
            status: record.status
        }
    });

    // Settled records do not require another credit or debit.
    const completed = isDeposit
        ? record.status === "successful"
        : ["successful", "reversed"].includes(record.status);

    if (!completed) {
        if (isDeposit) {
            await paymentService.verifyDeposit({
                reference,
                userId: record.user
            });
        } else {
            await payoutService.verifyWithdrawal(
                record.user,
                reference
            );
        }
    }

    // Return only the approved administrative fields.
    const latest = await getRecord(
        adminId,
        resourceName,
        reference
    );

    return {
        previouslySettled: completed,
        previousStatus: record.status,
        currentStatus: latest.status,
        record: latest
    };
}

module.exports = {
    listRecords,
    getRecord,
    updateWalletStatus,
    verifyRecord
};