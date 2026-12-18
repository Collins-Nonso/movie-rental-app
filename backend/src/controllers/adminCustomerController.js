const service = require(
  "../services/admin/adminCustomerService"
);

const {
  customerQuerySchema,
} = require("../validators/adminValidator");

const handleError = (error, res, next) => {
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

  return next(error);
};

const getCustomers = async (req, res, next) => {
  try {
    const { error, value } =
      customerQuerySchema.validate(req.query, {
        abortEarly: false,
        allowUnknown: false,
      });

    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    const result = await service.getCustomers(value);

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: result.customers,
      pagination: result.pagination,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

const getCustomer = async (req, res, next) => {
  try {
    const customer = await service.getCustomer(
      req.params.id
    );

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: customer,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

const updateCustomerStatus = async (
  req,
  res,
  next
) => {
  try {
    const result =
      await service.updateCustomerStatus({
        adminId: req.user._id,
        customerId: req.params.id,
        isActive: req.body.isActive,
        reason: req.body.reason,
      });

    const message = !result.changed
      ? "Customer status unchanged"
      : req.body.isActive
        ? "Customer reactivated successfully"
        : "Customer suspended successfully";

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message,
      data: result,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

const revokeCustomerSessions = async (
  req,
  res,
  next
) => {
  try {
    const result =
      await service.revokeCustomerSessions({
        adminId: req.user._id,
        customerId: req.params.id,
        reason: req.body.reason,
      });

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Customer sessions revoked",
      data: result,
    });
  } catch (error) {
    return handleError(error, res, next);
  }
};

module.exports = {
  getCustomers,
  getCustomer,
  updateCustomerStatus,
  revokeCustomerSessions,
};