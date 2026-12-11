const mongoose = require("mongoose");
const User = require("../models/User");
const Wallet = require("../models/Wallet");

const ensureCustomerWallet = async (
  userId,
  dbSession = null
) => {
  // Allow standalone usage or an existing database transaction.
  if (!dbSession) {
    return mongoose.connection.transaction(
      (session) => ensureCustomerWallet(userId, session)
    );
  }

  const user = await User.findOne({
    _id: userId,
    role: "customer",
  }).session(dbSession);

  if (!user) {
    throw new Error("Customer account not found");
  }

  const wallet = await Wallet.findOneAndUpdate(
    {
      user: user._id,
    },
    {
      $setOnInsert: {
        user: user._id,
        balanceKobo: 0,
        currency: "NGN",
        status: "active",
      },
    },
    {
      upsert: true,
      returnDocument: "after",
      runValidators: true,
      setDefaultsOnInsert: true,
      session: dbSession,
    }
  );

  if (
    !user.wallet ||
    user.wallet.toString() !== wallet._id.toString()
  ) {
    user.wallet = wallet._id;

    await user.save({
      session: dbSession,
    });
  }

  return wallet;
};

const getCustomerWallet = async (userId) => {
  return Wallet.findOne({
    user: userId,
  });
};

const formatWallet = (wallet) => ({
  id: wallet._id,
  user: wallet.user,
  balanceKobo: wallet.balanceKobo,
  balanceNaira: wallet.balanceKobo / 100,
  currency: wallet.currency,
  status: wallet.status,
  createdAt: wallet.createdAt,
  updatedAt: wallet.updatedAt,
});

module.exports = {
  ensureCustomerWallet,
  getCustomerWallet,
  formatWallet,
};