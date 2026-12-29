const socket = require("socket.io");
const cookieParser = require("cookie-parser");
const { getTokenUser } = require("../middlewares/auth");
const crypto = require("crypto");
const { Chat, validTarget } = require("../models/chat");
const corsOrigin = require("./corsOrigin");

const getSecretRoomId = (userId, targetUserId) => {
  return crypto
    .createHash("sha256")
    .update([userId, targetUserId].sort().join("_"))
    .digest("hex");
};

const initializeSocket = (server) => {
  const io = socket(server, {
    cors: {
      origin: corsOrigin,
      credentials: true,
      methods: ["GET", "POST"],
    },
  });

  io.engine.use(cookieParser());
  io.use(async (socket, next) => {
    try {
      const user = await getTokenUser(socket.request.cookies.token);
      if (!user) return next(new Error("Unauthorized"));
      socket.data.user = user;
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const { _id: userId, firstName, lastName } = socket.data.user;

    socket.on("joinChat", (payload) => {
      const target = payload?.targetUserId;
      if (validTarget(userId, target)) {
        socket.join(getSecretRoomId(userId, target.toLowerCase()));
      }
    });

    socket.on("sendMessage", async (payload) => {
      const { targetUserId, text } = payload ?? {};
      if (!validTarget(userId, targetUserId) || typeof text !== "string" || !text.trim()) {
        return;
      }
      try {
        const roomId = getSecretRoomId(userId, targetUserId.toLowerCase());
        const participants = [userId, targetUserId];
        const push = { $push: { messages: { senderId: userId, text } } };
        try {
          await Chat.updateOne(
            { $or: [{ participants }, { participants: [...participants].reverse() }] },
            { $setOnInsert: { roomId, participants }, ...push },
            { upsert: true, runValidators: true },
          );
        } catch (error) {
          if (error.code !== 11000 || error.keyValue?.roomId !== roomId) throw error;
          const result = await Chat.updateOne({ roomId }, push, { runValidators: true });
          if (!result.matchedCount) throw error;
        }
        io.to(roomId).emit("messageReceived", {
          senderId: String(userId),
          firstName,
          lastName,
          text,
        });
      } catch (error) {
        console.error("Socket sendMessage error:", error);
      }
    });
  });
};

module.exports = initializeSocket;
