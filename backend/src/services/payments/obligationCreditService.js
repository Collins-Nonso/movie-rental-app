const Wallet = require("../../models/Wallet");
const Transaction = require("../../models/Transaction");

async function creditExistingObligation(
    options,
    session
) {
    const {
        userId,
        walletId,
        amountKobo,
        type,
        reference,
        provider,
        providerReference = null,
        description
    } = options;

    if (!session || !session.inTransaction()) {
        throw new Error(
            "Obligation credit requires an active database transaction"
        );
    }

    if (!["deposit", "refund"].includes(type)) {
        throw new Error("Invalid obligation credit type");
    }

    if (
        !Number.isSafeInteger(amountKobo) ||
        amountKobo <= 0
    ) {
        throw new Error("Invalid obligation credit amount");
    }

    if (!userId || !walletId || !reference || !provider) {
        throw new Error("Missing obligation credit information");
    }

    const maximumOpeningBalance =
        Number.MAX_SAFE_INTEGER - amountKobo;

    const wallet = await Wallet.findOneAndUpdate(
        {
            _id: walletId,
            user: userId,
            currency: "NGN",
            status: {
                $in: ["active", "suspended"]
            },
            balanceKobo: {
                $gte: 0,
                $lte: maximumOpeningBalance
            }
        },
        {
            $inc: {
                balanceKobo: amountKobo
            }
        },
        {
            new: true,
            session
        }
    );

    if (!wallet) {
        throw new Error(
            "Obligation wallet is missing, closed or has an invalid balance"
        );
    }

    const [transaction] = await Transaction.create(
        [{
            user: userId,
            wallet: wallet._id,
            type,
            amountKobo,
            currency: "NGN",
            status: "successful",
            provider,
            reference,
            providerReference,
            description
        }],
        { session }
    );

    return {
        wallet,
        transaction
    };
}

module.exports = {
    creditExistingObligation
};