
const mongoose = require("mongoose");

const connectDB = async () => {
    try {
        if (!process.env.MONGODB_URI) {
            throw new Error("MONGODB_URI is not configured");
        }

        const connection = await mongoose.connect(
            process.env.MONGODB_URI,
            process.env.NODE_ENV === "production" ? {maxPoolSize:20,minPoolSize:0,serverSelectionTimeoutMS:10000,connectTimeoutMS:10000,waitQueueTimeoutMS:10000,socketTimeoutMS:120000} : {}
        );

        console.log("MongoDB connected successfully");

    } catch (error) {
        console.error("MongoDB connection failed");
        throw error;
    }
};

module.exports = connectDB;
