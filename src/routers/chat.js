const express = require("express");
const { Chat } = require("../models/chat");
const { userAuth } = require("../middlewares/auth");

const chatRouter = express.Router();

chatRouter.get("/chat/:targetUserId", userAuth, async (req, res) => {
  try {
    const { targetUserId } = req.params;
    const userId = req.user._id;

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

      await chat.save();

      chat = await Chat.findById(chat._id).populate({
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
