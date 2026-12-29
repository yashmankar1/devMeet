const cron = require("node-cron");
const { subDays, startOfDay, endOfDay } = require("date-fns");
const connectionRequestModel = require("../models/connectionRequest");
const sendEmail = require("./sendEmail");

cron.schedule("0 8 * * *", async () => {
  try {
    const yesterday = subDays(new Date(), 1);

    const yesterdayStart = startOfDay(yesterday);
    const yesterDayEnd = endOfDay(yesterday);

    const pendingRequests = await connectionRequestModel
      .find({
        status: "interested",
        createdAt: {
          $gte: yesterdayStart,
          $lte: yesterDayEnd,
        },
      })
      .populate("toUserId", "emailId");

    const listOfEmails = [
      ...new Set(pendingRequests.map((req) => req.toUserId?.emailId).filter(Boolean)),
    ];

    for (const email of listOfEmails) {
      try {
        await sendEmail.run(
          "Pending connection requests",
          "You have pending connection requests on DevMeet.",
          email
        );
      } catch (error) {
        console.log(error);
      }
    }
  } catch (error) {
    console.log(error);
  }
});
