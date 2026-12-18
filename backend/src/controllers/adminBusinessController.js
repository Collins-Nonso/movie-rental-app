const service = require(
    "../services/admin/adminBusinessService"
);

const validators = require(
    "../validators/adminBusinessValidator"
);

function validate(schema, input) {
    const { error, value } = schema.validate(input, {
        abortEarly: false,
        allowUnknown: false
    });

    if (error) {
        const validationError = new Error(
            "Validation failed"
        );

        validationError.statusCode = 400;

        validationError.errors = error.details.map(
            detail => ({
                field: detail.path.join("."),
                message: detail.message
            })
        );

        throw validationError;
    }

    return value;
}

function getAdminId(req) {
    return req.user?._id || req.user?.id;
}

function handler(callback) {
    return async (req, res) => {
        try {
            await callback(req, res);

        } catch (error) {
            const status =
                error.statusCode >= 400 &&
                error.statusCode <= 599
                    ? error.statusCode
                    : 500;

            if (status >= 500) {
                console.error(
                    "Admin business operation failed:",
                    error.name
                );
            }

            const response = {
                success: false,
                message: error.errors
                    ? "Validation failed"
                    : status >= 500
                        ? "Administrative operation failed"
                        : error.message
            };

            if (error.errors) {
                response.errors = error.errors;
            }

            return res.status(status).json(response);
        }
    };
}

function list(resourceName) {
    return handler(async (req, res) => {
        const options = validate(
            validators.querySchemas[resourceName],
            req.query
        );

        const data = await service.listRecords(
            getAdminId(req),
            resourceName,
            options
        );

        res.status(200).json({
            success: true,
            data
        });
    });
}

function detail(resourceName, byReference = false) {
    return handler(async (req, res) => {
        const identifier = validate(
            byReference
                ? validators.reference.required()
                : validators.objectId.required(),
            byReference
                ? req.params.reference
                : req.params.id
        );

        const data = await service.getRecord(
            getAdminId(req),
            resourceName,
            identifier
        );

        res.status(200).json({
            success: true,
            data
        });
    });
}

const updateWalletStatus = handler(
    async (req, res) => {
        const walletId = validate(
            validators.objectId.required(),
            req.params.id
        );

        const body = validate(
            validators.walletStatusSchema,
            req.body
        );

        const data = await service.updateWalletStatus({
            adminId: getAdminId(req),
            walletId,
            status: body.status,
            reason: body.reason
        });

        res.status(200).json({
            success: true,
            message: "Wallet status updated successfully",
            data
        });
    }
);

function verify(resourceName) {
    return handler(async (req, res) => {
        const reference = validate(
            validators.reference.required(),
            req.params.reference
        );

        const body = validate(
            validators.verificationSchema,
            req.body
        );

        const data = await service.verifyRecord({
            adminId: getAdminId(req),
            resourceName,
            reference,
            reason: body.reason
        });

        res.status(200).json({
            success: true,
            message: "Payment reconciliation completed",
            data
        });
    });
}

module.exports = {
    list,
    detail,
    updateWalletStatus,
    verify
};