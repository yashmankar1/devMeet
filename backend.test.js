const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const { createHmac } = require("node:crypto");
const User = require("./src/models/user");
const Payment = require("./src/models/payment");
const { Chat } = require("./src/models/chat");
const initializeSocket = require("./src/utils/socket");

process.env.JWT_SECRET = "test-session";
process.env.RAZORPAY_KEY_ID = "test";
process.env.RAZORPAY_KEY_SECRET = "test";
process.env.RAZORPAY_WEBHOOK_SECRET = "test-hook";

async function listen(t, server) {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  return "http://127.0.0.1:" + server.address().port;
}

test("chat requires a session and uses the authenticated sender", async t => {
  const user = new User({ firstName: "Sam", password: "hash" });
  assert.equal(user.toJSON().password, undefined);
  const recipient = new User({ firstName: "Pat" });
  t.mock.method(User, "findById", async id => [user, recipient].find(u => u._id.equals(id)));
  const update = t.mock.method(Chat.collection, "updateOne", async () => ({ acknowledged: true }));
  const server = http.createServer();
  initializeSocket(server);
  const url = await listen(t, server) + "/socket.io/?EIO=4&transport=polling";

  async function connect(cookie) {
    const open = await (await fetch(url, { headers: { cookie } })).text();
    const endpoint = url + "&sid=" + JSON.parse(open.slice(1)).sid;
    const send = body => fetch(endpoint, { method: "POST", body });
    const read = async () => (await fetch(endpoint, { signal: AbortSignal.timeout(2000) })).text();
    await send("40");
    return { send, read };
  }

  const guest = await connect("");
  assert.match(await guest.read(), /^44/);
  const client = await connect("token=" + user.getJWT());
  assert.match(await client.read(), /^40/);
  const peer = await connect("token=" + recipient.getJWT());
  assert.match(await peer.read(), /^40/);
  const targetUserId = recipient.id;
  await peer.send("42" + JSON.stringify(["joinChat", { targetUserId: user.id }]));
  const payload = { targetUserId, userId: targetUserId, firstName: "Other", text: "Hi" };
  for (const event of [["joinChat", null], ["joinChat", payload],
    ["sendMessage", { ...payload, text: " " }], ["sendMessage", payload]]) {
    await client.send("42" + JSON.stringify(event));
  }
  const [event, message] = JSON.parse((await client.read()).slice(2));
  assert.equal(event, "messageReceived");
  assert.equal(message.senderId, user.id);
  assert.equal(message.firstName, "Sam");
  assert.equal(update.mock.callCount(), 1);
  const [filter, write, options] = update.mock.calls[0].arguments;
  assert.equal(options.upsert, true);
  assert.deepEqual(write.$setOnInsert.participants.map(String), [user.id, recipient.id]);
  assert.equal(write.$push.messages.text, "Hi");
  assert.deepEqual(JSON.parse((await peer.read()).slice(2))[1], message);

  await peer.send("42" + JSON.stringify(["sendMessage", { targetUserId: user.id, text: "Hello" }]));
  const reply = JSON.parse((await client.read()).slice(2))[1];
  assert.equal(reply.senderId, recipient.id);
  assert.equal(reply.text, "Hello");
  const [reverseFilter, reverseWrite] = update.mock.calls[1].arguments;
  assert.deepEqual(reverseFilter.$or, [...filter.$or].reverse());
  assert.equal(reverseWrite.$setOnInsert.roomId, write.$setOnInsert.roomId);
  await peer.send("1");
  await client.send("1");
});

test("only matching captured payments activate premium once", async t => {
  const app = express();
  app.use(express.json({ verify(req, res, buffer) { req.rawBody = buffer; } }));
  app.use(require("./src/routers/payment"));
  const url = await listen(t, http.createServer(app)) + "/payment/webhook";
  const payment = new Payment({ amount: 30000, notes: { membershipType: "silver" } });
  t.mock.method(payment, "save", async () => payment);
  t.mock.method(Payment, "findOne", async () => payment);
  const activate = t.mock.method(User, "updateOne", async () => ({ matchedCount: 1 }));
  async function post(status, amount) {
    const entity = { status, amount, currency: "INR", order_id: "order", id: "payment" };
    const body = JSON.stringify({ payload: { payment: { entity } } }, null, 2);
    const signature = createHmac("sha256", "test-hook").update(body).digest("hex");
    const response = await fetch(url, {
      method: "POST", body,
      headers: { "Content-Type": "application/json", "X-Razorpay-Signature": signature },
    });
    return response.status;
  }
  assert.equal(await post("failed", 30000), 200);
  assert.equal(await post("captured", 100), 400);
  assert.equal(activate.mock.callCount(), 0);
  assert.equal(await post("captured", 30000), 200);
  assert.equal(await post("captured", 30000), 200);
  assert.equal(activate.mock.callCount(), 1);
});
