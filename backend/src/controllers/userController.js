const User = require("../models/User");

const updateProfile = async (req, res, next) => {
  try {
    const user = await User.findOneAndUpdate(
      {
        _id: req.user._id,
        isActive: true,
      },
      {
        $set: req.body,
      },
      {
        returnDocument: "after",
        runValidators: true,
      }
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      data: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        avatarRevision: user.avatarRevision || null,
        role: user.role,
        isActive: user.isActive,
        wallet: user.wallet,
        updatedAt: user.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  updateProfile,
};