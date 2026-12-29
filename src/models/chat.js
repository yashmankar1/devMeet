const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    text: {
      type: String,
      required: true,
    },
  },
  { timestamps: true },
);

const chatSchema = new mongoose.Schema({
  roomId: { type: String, unique: true, sparse: true },
  participants: [
    { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  ],
  messages: [messageSchema],
});

function validTarget(userId, target) {
  return typeof target === "string" && mongoose.isObjectIdOrHexString(target)
    && !userId.equals(target);
}

const Chat = mongoose.model("Chat", chatSchema);

module.exports = { Chat, validTarget };
