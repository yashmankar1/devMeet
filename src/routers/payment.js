const { randomUUID } = require("node:crypto");
const express = require("express");
const { userAuth } = require("../middlewares/auth");
const paymentRouter = express.Router();
const razorpayInstance = require("../utils/razorpay");
const Payment = require("../models/payment");
const { membershipAmount } = require("../utils/constants");

const {
  validateWebhookSignature,
} = require("razorpay/dist/utils/razorpay-utils");
const User = require("../models/user");

paymentRouter.post("/payment/create", userAuth, async (req, res) => {
  try {
    const { membershipType } = req.body;
    const { firstName, lastName, emailId } = req.user;

    if (typeof membershipType !== "string" || !Object.hasOwn(membershipAmount, membershipType)) {
      return res.status(400).json({ msg: "Invalid membership type" });
    }

    const order = await razorpayInstance.orders.create({
      amount: membershipAmount[membershipType] * 100,
      currency: "INR",
      receipt: randomUUID(),
      notes: {
        firstName,
        lastName,
        emailId,
        membershipType,
      },
    });


    const payment = new Payment({
      userId: req.user._id,
      orderId: order.id,
      status: order.status,
      amount: order.amount,
      currency: order.currency,
      receipt: order.receipt,
      notes: order.notes,
    });

    const savedPayment = await payment.save();

    res.json({ ...savedPayment.toJSON(), keyId: process.env.RAZORPAY_KEY_ID });
  } catch (error) {
    return res.status(500).json({ msg: error.message });
  }
});

paymentRouter.post("/payment/webhook", async (req, res) => {
  try {
    const webhookSignature = req.get("X-Razorpay-Signature");

    if (!webhookSignature || !req.rawBody) {
      return res.status(400).json({ msg: "Missing signature or payload" });
    }

    const isWebhookValid = validateWebhookSignature(
      req.rawBody.toString("utf8"),
      webhookSignature,
      process.env.RAZORPAY_WEBHOOK_SECRET
    );

    if (!isWebhookValid) {
      return res.status(400).json({ msg: "Webhook Signature is invalid" });
    }

    const details = req.body.payload?.payment?.entity;
    if (details?.status !== "captured" || !details.order_id) {
      return res.sendStatus(200);
    }

    const payment = await Payment.findOne({ orderId: details.order_id });
    if (!payment) return res.sendStatus(404);
    if (payment.amount !== details.amount || payment.currency !== details.currency) {
      return res.status(400).json({ msg: "Payment amount or currency mismatch" });
    }
    if (payment.status === "captured") return res.sendStatus(200);

    const result = await User.updateOne(
      { _id: payment.userId },
      { $set: { isPremium: true, membershipType: payment.notes.membershipType } },
    );
    if (!result.matchedCount) return res.sendStatus(404);

    payment.status = details.status;
    payment.paymentId = details.id;
    await payment.save();
    return res.sendStatus(200);
  } catch (error) {
    return res.status(500).json({ msg: error.message });
  }
});

paymentRouter.get("/premium/verify", userAuth, (req, res) => {
  res.json({ isPremium: Boolean(req.user.isPremium) });
});

module.exports = paymentRouter;
