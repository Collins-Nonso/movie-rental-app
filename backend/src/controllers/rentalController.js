const Rental = require("../models/Rental");

const {
  checkoutMovie,
  expireRentals,
} = require("../services/rentalService");

const {
  rentalQuerySchema,
} = require("../validators/rentalValidator");

const formatRental = (rental) => {
  const data = rental.toObject
    ? rental.toObject()
    : rental;

  const remainingSeconds =
    data.status === "active" && data.endDate
      ? Math.max(
          0,
          Math.floor(
            (new Date(data.endDate).getTime() -
              Date.now()) / 1000
          )
        )
      : 0;

  const { __v, ...safeData } = data;

  return {
    ...safeData,
    rentalPriceNaira:
      data.rentalPriceKobo / 100,
    remainingSeconds,
  };
};

const checkout = async (req, res, next) => {
  try {
    const result = await checkoutMovie({
      userId: req.user._id,
      movieId: req.body.movieId,
      checkoutReference:
        req.body.checkoutReference,
    });

    res.set("Cache-Control", "no-store");

    return res
      .status(result.replayed ? 200 : 201)
      .json({
        success: true,
        message: result.replayed
          ? "Existing checkout retrieved"
          : "Movie rented successfully",

        data: {
          rental: formatRental(result.rental),

          invoice: {
            id: result.invoice._id,
            invoiceNumber:
              result.invoice.invoiceNumber,
            amountKobo:
              result.invoice.amountKobo,
            amountNaira:
              result.invoice.amountKobo / 100,
            status: result.invoice.status,
          },

          transaction: result.transaction
            ? {
                id: result.transaction._id,
                reference:
                  result.transaction.reference,
                amountKobo:
                  result.transaction.amountKobo,
                status:
                  result.transaction.status,
              }
            : null,

          replayed: result.replayed,
        },
      });
  } catch (error) {
    if (
      [400, 403, 404, 409].includes(
        error.statusCode
      )
    ) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    next(error);
  }
};

const getRentals = async (req, res, next) => {
  try {
    const { error, value } =
      rentalQuerySchema.validate(req.query, {
        abortEarly: false,
        allowUnknown: false,
      });

    if (error) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: error.details.map((detail) => ({
          field: detail.path.join("."),
          message: detail.message,
        })),
      });
    }

    await expireRentals(req.user._id);

    const { page, limit, status } = value;

    const filter = {
      user: req.user._id,
    };

    if (status) {
      filter.status = status;
    }

    const [rentals, total] = await Promise.all([
      Rental.find(filter)
        .select("-__v")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Rental.countDocuments(filter),
    ]);

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: rentals.map(formatRental),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
      },
    });
  } catch (error) {
    next(error);
  }
};

const getRentalById = async (
  req,
  res,
  next
) => {
  try {
    const { id } = req.params;

    if (!/^[a-fA-F0-9]{24}$/.test(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid rental ID",
      });
    }

    await expireRentals(req.user._id);

    const rental = await Rental.findOne({
      _id: id,
      user: req.user._id,
    }).select("-__v");

    if (!rental) {
      return res.status(404).json({
        success: false,
        message: "Rental not found",
      });
    }

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: formatRental(rental),
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  checkout,
  getRentals,
  getRentalById,
};