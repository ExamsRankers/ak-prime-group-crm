import crypto from "node:crypto";
import { MongoClient, ObjectId } from "mongodb";
import { beforeAll, afterAll, beforeEach } from "vitest";

const mongoUri = process.env.TEST_MONGODB_URI;
const databaseName = process.env.TEST_MONGODB_DB_NAME;

if (!mongoUri) {
  throw new Error("TEST_MONGODB_URI is required");
}

if (!databaseName || databaseName === process.env.MONGODB_DB_NAME) {
  throw new Error(
    "A separate TEST_MONGODB_DB_NAME is required"
  );
}

let client;
let db;

export const testIds = {
  companyId: new ObjectId(),
  deviceId: new ObjectId(),
  leadId: new ObjectId()
};

export const testDeviceToken =
  crypto.randomBytes(32).toString("hex");

export function hashToken(token) {
  return crypto
    .createHash("sha256")
    .update(token, "utf8")
    .digest("hex");
}

export function getTestDatabase() {
  if (!db) {
    throw new Error("Test database has not been initialized");
  }

  return db;
}

export function getTestMongoClient() {
  if (!client) {
    throw new Error("Test MongoDB client is not initialized");
  }

  return client;
}

beforeAll(async () => {
  client = new MongoClient(mongoUri, {
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 10000
  });

  await client.connect();

  db = client.db(databaseName);

  await db.command({ ping: 1 });
});

beforeEach(async () => {
  const collections = [
    "calling_devices",
    "companies",
    "leads",
    "call_logs"
  ];

  await Promise.all(
    collections.map(async (name) => {
      await db.collection(name).deleteMany({});
    })
  );

  await db.collection("companies").insertOne({
    _id: testIds.companyId,
    name: "PRIME CRM Integration Test",
    status: "active",
    createdAt: new Date()
  });

  await db.collection("calling_devices").insertOne({
    _id: testIds.deviceId,
    companyId: testIds.companyId,
    deviceIdentifier: "prime-test-device",
    deviceName: "Integration Test Android",
    status: "active",
    pairingStatus: "paired",
    deviceTokenHash: hashToken(testDeviceToken),
    createdAt: new Date(),
    updatedAt: new Date()
  });

  await db.collection("leads").insertOne({
    _id: testIds.leadId,
    companyId: testIds.companyId,
    name: "PRIME Test Lead",
    phone: "9999999999",
    contactConsent: true,
    status: "new",
    callingStatus: "pending",
    createdAt: new Date(),
    updatedAt: new Date()
  });
});

afterAll(async () => {
  if (client) {
    await client.close();
  }

  client = undefined;
  db = undefined;
});
