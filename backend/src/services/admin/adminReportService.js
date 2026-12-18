const mongoose = require("mongoose");

const User = require("../../models/User");
const Wallet = require("../../models/Wallet");
const Transaction = require("../../models/Transaction");
const Payment = require("../../models/Payment");
const Withdrawal = require("../../models/Withdrawal");
const Rental = require("../../models/Rental");
const Movie = require("../../models/Movie");
const Invoice = require("../../models/Invoice");
const AdminAuditLog = require("../../models/AdminAuditLog");

const paymentConfig = require("../../config/payment");
const withdrawalConfig = require("../../config/withdrawal");

const {
    parseQuery,
    badRequest
} = require("../../validators/adminReportValidator");

function serviceError(message, statusCode) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

async function assertAdmin(adminId) {
    if (!adminId || !mongoose.isValidObjectId(adminId)) {
        throw serviceError("Authentication required", 401);
    }

    const admin = await User.exists({
        _id: adminId,
        role: "admin",
        isActive: true
    });

    if (!admin) {
        throw serviceError("Administrator access required", 403);
    }
}

function environmentFilter(config) {
    const environment = config.environment;

    if (!["sandbox", "production"].includes(environment)) {
        throw serviceError("Invalid payment environment", 503);
    }

    return { environment };
}

function buildFilter(query) {
    const filter = {
        createdAt: {
            $gte: query.start,
            $lt: query.end
        }
    };

    if (query.userId) {
        filter.user = query.userId;
    }

    return filter;
}

function money(value = 0) {
    const amount = Number(value.toString());

    if (!Number.isSafeInteger(amount)) {
        throw new Error("Report amount exceeds safe integer range");
    }

    const integer = BigInt(amount);
    const absolute = integer < 0n ? -integer : integer;

    const formatted =
        `${integer < 0n ? "-" : ""}${absolute / 100n}.` +
        `${absolute % 100n}`.padStart(2, "0");

    return {
        amountKobo: amount,
        amountNaira: formatted,
        currency: "NGN"
    };
}

async function aggregate(model, filter, group, amountField) {
    const grouping = {
        _id: group,
        count: { $sum: 1 }
    };

    if (amountField) {
        grouping.amountKobo = {
            $sum: {
                $toDecimal: {
                    $toLong: `$${amountField}`
                }
            }
        };
    }

    const rows = await model.aggregate([
        { $match: filter },
        { $group: grouping }
    ]).option({
        maxTimeMS: 10000
    });

    return rows.map(row => ({
        group: row._id,
        count: row.count,
        ...(amountField ? money(row.amountKobo) : {})
    }));
}

// Lesson 38: Financial summary

async function getSummary(adminId, input = {}) {
    await assertAdmin(adminId);

    const query = parseQuery(input);
    const filter = buildFilter(query);

    const walletFilter = query.userId
        ? { user: query.userId, currency: "NGN" }
        : { currency: "NGN" };

    const [
        transactions,
        payments,
        withdrawals,
        rentals,
        invoices,
        walletBalances
    ] = await Promise.all([
        aggregate(
            Transaction,
            { ...filter, currency: "NGN" },
            {
                type: "$type",
                status: "$status"
            },
            "amountKobo"
        ),

        aggregate(
            Payment,
            {
                ...filter,
                ...environmentFilter(paymentConfig),
                currency: "NGN",
                type: "deposit"
            },
            "$status",
            "amountKobo"
        ),

        aggregate(
            Withdrawal,
            {
                ...filter,
                ...environmentFilter(withdrawalConfig),
                currency: "NGN"
            },
            "$status",
            "amountKobo"
        ),

        aggregate(
            Rental,
            filter,
            "$status"
        ),

        aggregate(
            Invoice,
            { ...filter, currency: "NGN" },
            "$status",
            "amountKobo"
        ),

        aggregate(
            Wallet,
            walletFilter,
            "$status",
            "balanceKobo"
        )
    ]);

    function successfulTransaction(type) {
        return transactions.find(
            row =>
                row.group.type === type &&
                row.group.status === "successful"
        )?.amountKobo || 0;
    }

    return {
        period: query.period,
        generatedAt: new Date(),
        paymentEnvironment: paymentConfig.environment,
        withdrawalEnvironment: withdrawalConfig.environment,

        successfulTransactions: {
            walletDeposits: money(
                successfulTransaction("deposit")
            ),
            walletWithdrawals: money(
                successfulTransaction("withdrawal")
            ),
            grossRentalCharges: money(
                successfulTransaction("rental_payment")
            ),
            refundCredits: money(
                successfulTransaction("refund")
            )
        },

        transactions,
        payments,
        withdrawals,
        rentals,
        invoices,
        walletBalances,

        notes: {
            dateBasis: "Record creation date in UTC",
            statuses: "Current recorded statuses",
            walletBalances: "Current snapshot, not historical balance",
            rentalCharges: "Gross charges, not net profit"
        }
    };
}

// Lesson 38: Daily transaction report

async function getDailyReport(adminId, input = {}) {
    await assertAdmin(adminId);

    const query = parseQuery(input);

    const rows = await Transaction.aggregate([
        {
            $match: {
                ...buildFilter(query),
                status: "successful",
                currency: "NGN"
            }
        },
        {
            $group: {
                _id: {
                    date: {
                        $dateToString: {
                            format: "%Y-%m-%d",
                            date: "$createdAt",
                            timezone: "UTC"
                        }
                    },
                    type: "$type"
                },
                count: { $sum: 1 },
                amountKobo: {
                    $sum: {
                        $toDecimal: {
                            $toLong: "$amountKobo"
                        }
                    }
                }
            }
        },
        {
            $sort: {
                "_id.date": 1,
                "_id.type": 1
            }
        }
    ]).option({
        maxTimeMS: 10000
    });

    return {
        period: query.period,
        items: rows.map(row => ({
            date: row._id.date,
            type: row._id.type,
            count: row.count,
            ...money(row.amountKobo)
        }))
    };
}

// Lesson 38: Top rented movies

async function getTopMovies(adminId, input = {}) {
    await assertAdmin(adminId);

    const query = parseQuery(input);

    const rows = await Rental.aggregate([
        {
            $match: {
                ...buildFilter(query),
                status: {
                    $in: ["active", "expired"]
                },
                currency: "NGN"
            }
        },
        {
            $group: {
                _id: "$movie",
                rentalCount: { $sum: 1 },
                grossChargesKobo: {
                    $sum: {
                        $toDecimal: {
                            $toLong: "$rentalPriceKobo"
                        }
                    }
                }
            }
        },
        {
            $sort: {
                rentalCount: -1,
                _id: 1
            }
        },
        { $limit: 10 }
    ]).option({
        maxTimeMS: 10000
    });

    const movies = await Movie.find({
        _id: {
            $in: rows.map(row => row._id)
        }
    }).select("_id title").lean();

    const titles = new Map(
        movies.map(movie => [
            movie._id.toString(),
            movie.title
        ])
    );

    return {
        period: query.period,
        items: rows.map(row => ({
            movieId: row._id,
            title: titles.get(String(row._id)) || "Archived movie",
            rentalCount: row.rentalCount,
            grossCharges: money(row.grossChargesKobo)
        }))
    };
}

// Lesson 39: CSV exports

const exportResources = {
    transactions: {
        model: Transaction,
        fields: [
            "reference",
            "user",
            "wallet",
            "type",
            "provider",
            "status",
            "amountKobo",
            "currency",
            "createdAt"
        ]
    },

    payments: {
        model: Payment,
        config: paymentConfig,
        fields: [
            "reference",
            "providerReference",
            "user",
            "environment",
            "provider",
            "status",
            "amountKobo",
            "currency",
            "createdAt",
            "settledAt"
        ]
    },

    withdrawals: {
        model: Withdrawal,
        config: withdrawalConfig,
        fields: [
            "reference",
            "providerReference",
            "user",
            "environment",
            "provider",
            "status",
            "amountKobo",
            "currency",
            "createdAt",
            "completedAt"
        ]
    },

    rentals: {
        model: Rental,
        fields: [
            "_id",
            "user",
            "movie",
            "rentalPriceKobo",
            "currency",
            "status",
            "startDate",
            "endDate",
            "createdAt"
        ]
    },

    invoices: {
        model: Invoice,
        fields: [
            "invoiceNumber",
            "user",
            "rental",
            "amountKobo",
            "currency",
            "status",
            "issuedAt",
            "paidAt"
        ]
    }
};

function escapeCsvCell(value) {
    let text = value == null
        ? ""
        : value instanceof Date
            ? value.toISOString()
            : String(value);

    text = text.replace(
        /[\u0000-\u001F\u007F]/g,
        " "
    );

    // Prefix potentially executable spreadsheet text.
    const normalized = text.normalize("NFKC").trimStart();

    if (/^[=+\-@]/.test(normalized)) {
        text = `TEXT: ${text}`;
    }

    return `"${text.replace(/"/g, '""')}"`;
}

function auditActorField() {
    const field = [
        "admin",
        "adminId",
        "actor",
        "actorId",
        "performedBy"
    ].find(name => AdminAuditLog.schema.path(name));

    if (!field) {
        throw new Error(
            "Administrator audit field not configured"
        );
    }

    return field;
}

async function exportReport(adminId, resourceName, input = {}) {
    await assertAdmin(adminId);

    if (!Object.hasOwn(exportResources, resourceName)) {
        throw badRequest("Unsupported export resource");
    }

    const query = parseQuery(input);
    const resource = exportResources[resourceName];

    const filter = {
        ...buildFilter(query),
        ...(resource.config
            ? environmentFilter(resource.config)
            : {})
    };

    if (resourceName === "payments") {
        filter.type = "deposit";
    }

    const records = await resource.model.find(filter)
        .select(resource.fields.join(" "))
        .sort({ createdAt: -1, _id: -1 })
        .limit(5001)
        .maxTimeMS(10000)
        .lean();

    if (records.length > 5000) {
        throw serviceError(
            "Export exceeds 5000 rows. Reduce date range.",
            413
        );
    }

    const lines = [
        resource.fields.map(escapeCsvCell).join(","),
        ...records.map(record =>
            resource.fields.map(
                field => escapeCsvCell(record[field])
            ).join(",")
        )
    ];

    const reportId = new mongoose.Types.ObjectId();

    await AdminAuditLog.create({
        [auditActorField()]: adminId,
        action: "REPORT_EXPORTED",
        targetType: "Report",
        targetId: reportId,
        reason:
            `CSV export: ${resourceName}; ` +
            `${query.period.from} to ${query.period.to}; ` +
            `${records.length} rows`
    });

    return {
        reportId,
        count: records.length,
        filename:
            `${resourceName}-${query.period.from}` +
            `-to-${query.period.to}.csv`,
        content: "\uFEFF" + lines.join("\r\n") + "\r\n"
    };
}

// Lesson 39: Audit log management

async function getAuditLogs(adminId, input = {}) {
    await assertAdmin(adminId);

    const query = parseQuery(input, true);
    const actorField = auditActorField();

    const filter = {
        createdAt: {
            $gte: query.start,
            $lt: query.end
        }
    };

    if (query.action) {
        filter.action = query.action;
    }

    if (query.targetType) {
        filter.targetType = query.targetType;
    }

    if (query.adminId) {
        filter[actorField] = query.adminId;
    }

    const [records, total] = await Promise.all([
        AdminAuditLog.find(filter)
            .select(
                `_id ${actorField} action targetType ` +
                "targetId reason createdAt"
            )
            .sort({ createdAt: -1, _id: -1 })
            .skip((query.page - 1) * query.limit)
            .limit(query.limit)
            .maxTimeMS(10000)
            .lean(),

        AdminAuditLog.countDocuments(filter)
            .maxTimeMS(10000)
    ]);

    return {
        period: query.period,
        items: records.map(record => ({
            id: record._id,
            adminId: record[actorField],
            action: record.action,
            targetType: record.targetType,
            targetId: record.targetId,
            reason: record.reason,
            createdAt: record.createdAt
        })),
        pagination: {
            page: query.page,
            limit: query.limit,
            total,
            totalPages: Math.ceil(total / query.limit)
        }
    };
}

module.exports = {
    getSummary,
    getDailyReport,
    getTopMovies,
    exportReport,
    getAuditLogs,
    escapeCsvCell,
    money
};