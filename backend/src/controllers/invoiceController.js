const Invoice = require("../models/Invoice");

const {
  invoiceQuerySchema,
} = require("../validators/rentalValidator");

const formatInvoice = (invoice) => {
  const data = invoice.toObject
    ? invoice.toObject()
    : invoice;

  const { __v, ...safeData } = data;

  return {
    ...safeData,
    amountNaira: data.amountKobo / 100,
  };
};

const getInvoices = async (
  req,
  res,
  next
) => {
  try {
    const { error, value } =
      invoiceQuerySchema.validate(req.query, {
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

    const { page, limit, status } = value;

    const filter = {
      user: req.user._id,
    };

    if (status) {
      filter.status = status;
    }

    const [invoices, total] = await Promise.all([
      Invoice.find(filter)
        .select("-__v")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),

      Invoice.countDocuments(filter),
    ]);

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: invoices.map(formatInvoice),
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

const getInvoiceById = async (
  req,
  res,
  next
) => {
  try {
    const { id } = req.params;

    if (!/^[a-fA-F0-9]{24}$/.test(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid invoice ID",
      });
    }

    const invoice = await Invoice.findOne({
      _id: id,
      user: req.user._id,
    }).select("-__v");

    if (!invoice) {
      return res.status(404).json({
        success: false,
        message: "Invoice not found",
      });
    }

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: formatInvoice(invoice),
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getInvoices,
  getInvoiceById,
};