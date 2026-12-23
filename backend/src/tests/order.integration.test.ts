import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, before } from "node:test";
import bcrypt from "bcryptjs";
import request from "supertest";
import { AppError } from "../lib/app-error.js";

process.env.DATABASE_URL ??= "file:./test.db";
process.env.JWT_SECRET ??= "local-test-secret";

const [
  { default: app },
  { prisma },
  { getUserById, loginUser },
  { createPickupSlot, deactivatePickupSlot },
] = await Promise.all([
  import("../app.js"),
  import("../lib/prisma.js"),
  import("../services/auth.service.js"),
  import("../services/pickup-slot.service.js"),
]);

const fixtureId = randomUUID();
const adminEmail = `test-admin-${fixtureId}@example.test`;
const adminPassword = "Test-Only-Password-123!";
const testSlotIds: number[] = [];
const createdOrderIds: number[] = [];
let categoryId: number;
let productId: number;
let firstOrderSlotId: number;

async function createTestSlot(maxOrders = 4) {
  const startsAt = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const endsAt = new Date(startsAt.getTime() + 15 * 60 * 1000);
  const slot = await prisma.pickupSlot.create({
    data: { startsAt, endsAt, maxOrders, isActive: true },
  });

  testSlotIds.push(slot.id);
  return slot;
}

function orderPayload(pickupSlotId: number) {
  return {
    customerName: "Test Customer",
    customerPhone: "+10000000000",
    customerComment: "Automated test order",
    pickupSlotId,
    items: [{ productId, quantity: 1 }],
  };
}

before(async () => {
  await prisma.$connect();

  const category = await prisma.category.create({
    data: { name: `__automated_test_category_${fixtureId}__` },
  });
  categoryId = category.id;

  const product = await prisma.product.create({
    data: {
      name: `__automated_test_product_${fixtureId}__`,
      description: "Test fixture only",
      price: 5,
      imageUrl: null,
      isAvailable: true,
      categoryId,
    },
  });
  productId = product.id;

  const passwordHash = await bcrypt.hash(adminPassword, 10);
  await prisma.user.create({
    data: {
      email: adminEmail,
      passwordHash,
      role: "ADMIN",
    },
  });
});

after(async () => {
  try {
    if (testSlotIds.length > 0) {
      await prisma.order.deleteMany({
        where: { pickupSlotId: { in: testSlotIds } },
      });
      await prisma.pickupSlot.deleteMany({
        where: { id: { in: testSlotIds } },
      });
    }

    if (productId) {
      await prisma.product.delete({ where: { id: productId } });
    }
    if (categoryId) {
      await prisma.category.delete({ where: { id: categoryId } });
    }
    await prisma.user.deleteMany({ where: { email: adminEmail } });
  } finally {
    await prisma.$disconnect();
  }
});

test("creates pickup slots and rejects invalid or overlapping slots", async () => {
  const startsAt = new Date(Date.now() + 10 * 60 * 60 * 1000);
  const endsAt = new Date(startsAt.getTime() + 15 * 60 * 1000);
  const validInput = {
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    maxOrders: 2,
  };

  await assert.rejects(
    createPickupSlot({ ...validInput, startsAt: "invalid" }),
    (error: unknown) => error instanceof AppError && error.statusCode === 400,
  );
  await assert.rejects(
    createPickupSlot({
      ...validInput,
      startsAt: new Date(Date.now() - 60_000).toISOString(),
    }),
    (error: unknown) => error instanceof AppError && error.statusCode === 400,
  );
  await assert.rejects(
    createPickupSlot({ ...validInput, endsAt: startsAt.toISOString() }),
    (error: unknown) => error instanceof AppError && error.statusCode === 400,
  );
  await assert.rejects(
    createPickupSlot({ ...validInput, maxOrders: 0 }),
    (error: unknown) => error instanceof AppError && error.statusCode === 400,
  );

  const slot = await createPickupSlot(validInput);
  testSlotIds.push(slot.id);
  await assert.rejects(
    createPickupSlot(validInput),
    (error: unknown) => error instanceof AppError && error.statusCode === 409,
  );
});

test("creates orders with a 128-bit order number", async () => {
  const slot = await createTestSlot();
  firstOrderSlotId = slot.id;
  const response = await request(app)
    .post("/api/orders")
    .send(orderPayload(slot.id));

  assert.equal(response.status, 201);
  assert.match(response.body.orderNumber, /^ORD-[A-F0-9]{32}$/);
  assert.equal(response.body.pickupCode.length, 6);
  createdOrderIds.push(response.body.id);
});

test("rejects an empty order", async () => {
  const response = await request(app)
    .post("/api/orders")
    .send({
      customerName: "Test Customer",
      customerPhone: "+10000000000",
      pickupSlotId: 1,
      items: [],
    });

  assert.equal(response.status, 400);
});

test("rejects invalid and unavailable products", async () => {
  const slot = await createTestSlot();
  const invalidProductResponse = await request(app)
    .post("/api/orders")
    .send({
      ...orderPayload(slot.id),
      items: [{ productId: 0, quantity: 1 }],
    });
  assert.equal(invalidProductResponse.status, 400);

  await prisma.product.update({
    where: { id: productId },
    data: { isAvailable: false },
  });
  try {
    const unavailableProductResponse = await request(app)
      .post("/api/orders")
      .send(orderPayload(slot.id));
    assert.equal(unavailableProductResponse.status, 409);
  } finally {
    await prisma.product.update({
      where: { id: productId },
      data: { isAvailable: true },
    });
  }
});

test("rejects orders for a missing pickup slot", async () => {
  const response = await request(app)
    .post("/api/orders")
    .send(orderPayload(999999));

  assert.equal(response.status, 404);
});

test("prevents deactivation of missing or occupied slots and allows empty slots", async () => {
  await assert.rejects(
    deactivatePickupSlot(999999),
    (error: unknown) => error instanceof AppError && error.statusCode === 404,
  );
  await assert.rejects(
    deactivatePickupSlot(firstOrderSlotId),
    (error: unknown) => error instanceof AppError && error.statusCode === 409,
  );

  const emptySlot = await createTestSlot();
  const deactivated = await deactivatePickupSlot(emptySlot.id);
  assert.equal(deactivated.isActive, false);
});

test("rejects orders after a pickup slot reaches capacity", async () => {
  const slot = await createTestSlot(1);
  const accepted = await request(app)
    .post("/api/orders")
    .send(orderPayload(slot.id));
  assert.equal(accepted.status, 201);
  createdOrderIds.push(accepted.body.id);

  const rejected = await request(app)
    .post("/api/orders")
    .send(orderPayload(slot.id));
  assert.equal(rejected.status, 409);
});

test("does not exceed slot capacity under 25 parallel requests", async () => {
  const slot = await createTestSlot(4);
  const responses = await Promise.all(
    Array.from({ length: 25 }, () =>
      request(app).post("/api/orders").send(orderPayload(slot.id)),
    ),
  );

  const accepted = responses.filter((response) => response.status === 201);
  const rejected = responses.filter((response) => response.status === 409);
  const storedCount = await prisma.order.count({
    where: {
      pickupSlotId: slot.id,
      status: { not: "CANCELLED" },
    },
  });

  createdOrderIds.push(
    ...accepted.map((response) => response.body.id),
  );
  assert.equal(accepted.length, 4, "exactly four orders should be accepted");
  assert.equal(storedCount, 4, "the database should contain four active orders");
  assert.equal(rejected.length, 21, "the remaining requests should be rejected");
  assert.equal(responses.length, accepted.length + rejected.length, "no request should fail unexpectedly");
});

test("reports grouped pickup-slot order counts", async () => {
  const slot = await createTestSlot(2);
  const accepted = await request(app)
    .post("/api/orders")
    .send(orderPayload(slot.id));
  assert.equal(accepted.status, 201);
  createdOrderIds.push(accepted.body.id);

  const response = await request(app).get("/api/pickup-slots");
  assert.equal(response.status, 200);
  const result = response.body.find(
    (pickupSlot: { id: number }) => pickupSlot.id === slot.id,
  );
  assert.equal(result.currentOrders, 1);
  assert.equal(result.remainingOrders, 1);
  assert.equal(result.available, true);
});

test("allows valid administrator login and protects admin routes", async () => {
  const loginResponse = await request(app)
    .post("/api/auth/login")
    .send({ email: adminEmail, password: adminPassword });
  assert.equal(loginResponse.status, 200);

  const unauthorized = await request(app).get("/api/orders/admin");
  assert.equal(unauthorized.status, 401);

  const authorized = await request(app)
    .get("/api/orders/admin")
    .set("Authorization", `Bearer ${loginResponse.body.token}`);
  assert.equal(authorized.status, 200);

  const currentUser = await request(app)
    .get("/api/auth/me")
    .set("Authorization", `Bearer ${loginResponse.body.token}`);
  assert.equal(currentUser.status, 200);
  assert.equal(currentUser.body.email, adminEmail);
  assert.ok(await getUserById(currentUser.body.id));
});

test("rejects prohibited order status transitions", async () => {
  const loginResponse = await request(app)
    .post("/api/auth/login")
    .send({ email: adminEmail, password: adminPassword });
  assert.equal(loginResponse.status, 200);
  assert.ok(createdOrderIds.length > 0);

  const response = await request(app)
    .patch(`/api/orders/${createdOrderIds[0]}/status`)
    .set("Authorization", `Bearer ${loginResponse.body.token}`)
    .send({ status: "COMPLETED" });
  assert.equal(response.status, 409);
});

test("allows valid status transitions and treats repeated status as idempotent", async () => {
  const loginResponse = await request(app)
    .post("/api/auth/login")
    .send({ email: adminEmail, password: adminPassword });
  assert.equal(loginResponse.status, 200);
  assert.ok(createdOrderIds.length > 0);

  const url = `/api/orders/${createdOrderIds[0]}/status`;
  const authorization = `Bearer ${loginResponse.body.token}`;
  const changed = await request(app)
    .patch(url)
    .set("Authorization", authorization)
    .send({ status: "CONFIRMED" });
  assert.equal(changed.status, 200);

  const unchanged = await request(app)
    .patch(url)
    .set("Authorization", authorization)
    .send({ status: "CONFIRMED" });
  assert.equal(unchanged.status, 200);
});

test("excludes cancelled orders from pickup-slot counts", async () => {
  const slot = await createTestSlot(1);
  const accepted = await request(app)
    .post("/api/orders")
    .send(orderPayload(slot.id));
  assert.equal(accepted.status, 201);

  await prisma.order.update({
    where: { id: accepted.body.id },
    data: { status: "CANCELLED" },
  });
  const response = await request(app).get("/api/pickup-slots");
  const result = response.body.find(
    (pickupSlot: { id: number }) => pickupSlot.id === slot.id,
  );
  assert.equal(result.currentOrders, 0);
  assert.equal(result.remainingOrders, 1);
  assert.equal(result.available, true);
});

test("rejects login for an unknown administrator", async () => {
  await assert.rejects(
    loginUser(`missing-${fixtureId}@example.test`, adminPassword),
    (error: unknown) => error instanceof AppError && error.statusCode === 401,
  );
});

test("limits repeated failed administrator logins", async () => {
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 6; attempt++) {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email: adminEmail, password: "wrong-password" });
    statuses.push(response.status);
  }

  assert.deepEqual(statuses.slice(0, 5), [401, 401, 401, 401, 401]);
  assert.equal(statuses[5], 429);
});

test("limits public order lookups after 30 requests per minute", async () => {
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 31; attempt++) {
    const response = await request(app).get("/api/orders/ORD-DOES-NOT-EXIST");
    statuses.push(response.status);
  }

  assert.deepEqual(statuses.slice(0, 30), Array(30).fill(404));
  assert.equal(statuses[30], 429);
});
