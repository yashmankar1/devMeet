const express = require("express");
const { Chat, validTarget } = require("../models/chat");
const { userAuth } = require("../middlewares/auth");

const chatRouter = express.Router();

chatRouter.get("/chat/:targetUserId", userAuth, async (req, res) => {
  try {
    const { targetUserId } = req.params;
    const userId = req.user._id;

    if (!validTarget(userId, targetUserId)) {
      return res.status(400).json({ message: "Invalid chat target" });
    }

    let chat = await Chat.findOne({
      participants: { $all: [userId, targetUserId] },
    })
      .populate({
        path: "messages.senderId",
        select: "firstName lastName",
      })
      .populate({
        path: "participants",
        select: "firstName lastName photoUrl",
      });

    if (!chat) {
      chat = new Chat({
        participants: [userId, targetUserId],
        messages: [],
      });

      await chat.populate({
        path: "participants",
        select: "firstName lastName photoUrl",
      });
    }

    res.json(chat);
  } catch (error) {
    console.error("Failed to load chat:", error);
    res.status(500).json({
      message: "Failed to load chat, please try again",
    });
  }
});

module.exports = chatRouter;
