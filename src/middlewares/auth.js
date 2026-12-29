const jwt = require("jsonwebtoken");
const User = require("../models/user");

async function getTokenUser(token) {
  const { _id } = jwt.verify(token, process.env.JWT_SECRET);
  return User.findById(_id);
}

const userAuth = async (req, res, next) => {
  try {
    const { token } = req.cookies;

    if (!token) {
      return res.status(401).json({ message: "Please login to continue" });
    }

    const user = await getTokenUser(token);

    if (!user) {
      return res.status(401).json({ message: "User not found, please login again" });
    }

    req.user = user;
    next();
  } catch (err) {

    if (err.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Session expired, please login again" });
    }
    if (err.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token, please login again" });
    }
    res.status(401).json({ message: "Authentication failed" });
  }
};

module.exports = { userAuth, getTokenUser };
