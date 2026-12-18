const service = require(
  "../services/admin/adminDashboardService"
);

const {
  customerGrowthSchema,
} = require("../validators/adminValidator");

const getDashboard = async (req, res, next) => {
  try {
    const dashboard = await service.getDashboard();

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: dashboard,
    });
  } catch (error) {
    return next(error);
  }
};

const getCustomerGrowth = async (req, res, next) => {
  try {
    const { error, value } =
      customerGrowthSchema.validate(req.query, {
        abortEarly: false,
        allowUnknown: false,
      });

    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    const growth = await service.getCustomerGrowth(
      value.months
    );

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: growth,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getDashboard,
  getCustomerGrowth,
};