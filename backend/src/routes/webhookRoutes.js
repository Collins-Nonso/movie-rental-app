const express = require("express");

const {
  opayWebhook,
} = require("../controllers/webhookController");

const router = express.Router();

router.post("/opay", opayWebhook);

module.exports = router;