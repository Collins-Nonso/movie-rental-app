const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const mongoose=require("mongoose");
const {runtimeConfig}=require("./services/runtime/config");
const {createMonitor,createReadiness,publicError}=require("./services/runtime/monitoring");
const {generalLimiter}=require("./services/runtime/rateLimits");
const movieRoutes = require("./routes/movieRoutes");
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const walletRoutes = require("./routes/walletRoutes");
const rentalRoutes = require("./routes/rentalRoutes");
const invoiceRoutes = require("./routes/invoiceRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const webhookRoutes = require("./routes/webhookRoutes");
const withdrawalRoutes = require(
  "./routes/withdrawalRoutes"
);
const adminRoutes = require("./routes/adminRoutes");

const streamingRoutes = require("./routes/streamingRoutes");

const app = express();

const config=runtimeConfig();
const monitor=createMonitor({write:entry=>{if(!config.test)console.log(JSON.stringify(entry));}});
const readiness=createReadiness({
  state:()=>mongoose.connection.readyState,
  ping:()=>mongoose.connection.db.command({ping:1,maxTimeMS:1500})
});
app.locals.readiness=readiness;
app.disable("x-powered-by");
app.set("trust proxy",config.trustProxy);

app.use(monitor.middleware);
app.use(helmet());
app.use((req,res,next)=>{
  if(req.path.startsWith('/api/'))res.set('Cache-Control','no-store');
  const supplied=req.get('Origin');
  if(supplied&&!config.origins.has(supplied))return res.status(403).json({success:false,message:'Origin not allowed'});
  next();
});
app.use(cors({origin:(value,callback)=>callback(null,Boolean(value&&config.origins.has(value))),credentials:false}));
app.use(generalLimiter({test:config.test}));

// Parse incoming JSON requests
app.use(express.json({ limit: "10kb" }));

// Welcome route
app.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Welcome to the Movie Shop API",
        version: "1.0.0"
    });
});

// API health-check route
app.get("/api/v1/health", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Movie Shop API is running successfully",
        environment: process.env.NODE_ENV || "development",
        timestamp: new Date().toISOString()
    });
});

// Liveness stays independent of MongoDB; readiness checks the actual dependency.
app.get("/api/v1/ready",async(req,res)=>{
  const ready=await readiness.ready();
  res.status(ready?200:503).json({success:ready,data:{ready}});
});
app.use("/api/v1/monitoring",require("./routes/monitoringRoutes")({monitor,readiness}));

// Movie API routes
app.use("/api/v1/movies", movieRoutes);

// Authentication routes
app.use("/api/v1/auth", authRoutes);

app.use("/api/v1/users", userRoutes);

app.use("/api/v1/wallet", walletRoutes);

app.use("/api/v1/rentals", rentalRoutes);

app.use("/api/v1/invoices", invoiceRoutes);

app.use("/api/v1/payments", paymentRoutes);

app.use("/api/v1/webhooks", webhookRoutes);

app.use("/api/v1/withdrawals", withdrawalRoutes);

if (process.env.NODE_ENV === "development") {
  app.get("/payment/return", (req, res) => {
    res.send(
      "Checkout completed. Verify payment status."
    );
  });

  app.get("/payment/cancel", (req, res) => {
    res.send(
      "Checkout cancelled. Check payment status."
    );
  });
}

app.use("/api/v1/admin", adminRoutes);

app.use("/api/v1/streaming", streamingRoutes);
app.use("/api/v1/images", require("./routes/imageRoutes"));
app.use("/api/v1/account/email", require("./routes/emailChangeRoutes"));

app.use("/api/v1/engagement", require("./routes/engagementRoutes"));

app.use("/api/v1/operations", require("./routes/operationsRoutes"));

// Handle unknown routes
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "Route not found"
    });
});

// Central error handler: do not log or serialize raw errors.
app.use((err, req, res, next) => {
    if(res.headersSent){res.destroy();return;}
    const {status,message}=publicError(err);
    if(status>=500)console.error(JSON.stringify({event:"request_error",requestId:req.requestId,status}));
    res.status(status).json({success:false,message});
});

module.exports = app;
