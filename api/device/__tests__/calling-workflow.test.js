import { MongoClient, ObjectId } from "mongodb";
import { createServer } from "http";
import { once } from "events";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import claimLead from "../claim-lead.js";
import callState from "../call-state.js";
import callLog from "../call-log.js";
import releaseLead from "../release-lead.js";

const mongoUri = process.env.TEST_MONGODB_URI;
const databaseName = process.env.TEST_MONGODB_DB_NAME || "prime_crm_test";

let client;
let db;
let server;
let baseUrl;

const companyId = new ObjectId();
const deviceId = new ObjectId();
const leadId = new ObjectId();

const deviceToken = "prime-crm-integration-test-token";

function createMockResponse(res) {
  res.status = function (statusCode) {
    res.statusCode = statusCode;
    return res;
  };

  res.json = function (payload) {
    if (!res.headersSent) {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(payload));
    }
    return res;
  };

  return res;
}

function createHandler(handler) {
  return async (req, res) => {
    try {
      const chunks = [];

      for await (const chunk of req) {
        chunks.push(chunk);
      }

      const rawBody = Buffer.concat(chunks).toString("utf8");

      req.body = rawBody ? JSON.parse(rawBody) : {};
      req.headers = req.headers || {};

      createMockResponse(res);

      await handler(req, res);

      if (!res.writableEnded) {
        res.end();
      }
    } catch (error) {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end(JSON.stringify({
          success: false,
          message: error.message
        }));
      }
    }
  };
}

async function request(path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${deviceToken}`
    },
    body: JSON.stringify(body)
  });

  return {
    status: response.status,
    data: await response.json()
  };
}

beforeAll(async () => {
  if (!mongoUri) {
    throw new Error(
      "TEST_MONGODB_URI environment variable is required"
    );
  }

  client = new MongoClient(mongoUri);
  await client.connect();

  db = client.db(databaseName);

  await db.command({ ping: 1 });

  // IMPORTANT:
  // These existing APIs use connectDB() internally.
  // Configure lib/mongodb.js to use TEST_MONGODB_DB_NAME
  // when running tests, never your production database.

  server = createServer((req, res) => {
    const routes = {
      "/api/device/claim-lead": claimLead,
      "/api/device/call-state": callState,
      "/api/device/call-log": callLog,
      "/api/device/release-lead": releaseLead
    };

    const handler = routes[req.url];

    if (!handler) {
      res.statusCode = 404;
      res.end(JSON.stringify({
        success: false,
        message: "Route not found"
      }));
      return;
    }

    createHandler(handler)(req, res);
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

beforeEach(async () => {
  await Promise.all([
    db.collection("calling_devices").deleteMany({}),
    db.collection("companies").deleteMany({}),
    db.collection("leads").deleteMany({}),
    db.collection("call_logs").deleteMany({})
  ]);

  await db.collection("companies").insertOne({
    _id: companyId,
    name: "PRIME CRM Test Company",
    status: "active",
    createdAt: new Date()
  });

  await db.collection("calling_devices").insertOne({
    _id: deviceId,
    companyId,
    deviceIdentifier: "integration-test-device",
    status: "active",
    pairingStatus: "paired",
    deviceTokenHash: await hashTestToken(deviceToken),
    createdAt: new Date()
  });

  await db.collection("leads").insertOne({
    _id: leadId,
    companyId,
    name: "Integration Test Lead",
    phone: "9999999999",
    contactConsent: true,
    status: "new",
    callingStatus: "pending",
    createdAt: new Date()
  });
});

afterAll(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  if (client) {
    await client.close();
  }
});

async function hashTestToken(token) {
  const crypto = await import("node:crypto");

  return crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");
}

describe("PRIME CRM Android Calling Workflow", () => {

  it("claims a lead for the authenticated device", async () => {
    const result = await request(
      "/api/device/claim-lead",
      {
        deviceId: deviceId.toString(),
        leadId: leadId.toString()
      }
    );

    expect(result.status).toBe(200);
    expect(result.data.success).toBe(true);

    const lead = await db.collection("leads").findOne({
      _id: leadId
    });

    expect(lead.callingStatus).toBe("in_progress");
    expect(lead.claimedByDeviceId.toString()).toBe(
      deviceId.toString()
    );
    expect(lead.claimExpiresAt).toBeInstanceOf(Date);
  });

  it("updates call states for an owned lead claim", async () => {
    await db.collection("leads").updateOne(
      { _id: leadId },
      {
        $set: {
          callingStatus: "in_progress",
          claimedByDeviceId: deviceId,
          claimStartedAt: new Date(),
          claimExpiresAt: new Date(Date.now() + 300000)
        }
      }
    );

    for (const state of ["dialing", "connected", "ended"]) {
      const result = await request(
        "/api/device/call-state",
        {
          deviceId: deviceId.toString(),
          leadId: leadId.toString(),
          state
        }
      );

      expect(result.status).toBe(200);
      expect(result.data.success).toBe(true);
    }

    const lead = await db.collection("leads").findOne({
      _id: leadId
    });

    expect(lead.currentCallState).toBe("idle");
  });

  it("submits a call result for a consented lead", async () => {
    await db.collection("leads").updateOne(
      { _id: leadId },
      {
        $set: {
          callingStatus: "in_progress",
          claimedByDeviceId: deviceId,
          claimStartedAt: new Date(),
          claimExpiresAt: new Date(Date.now() + 300000)
        }
      }
    );

    const result = await request(
      "/api/device/call-log",
      {
        deviceId: deviceId.toString(),
        leadId: leadId.toString(),
        outcome: "connected",
        durationSeconds: 120,
        notes: "Integration test call"
      }
    );

    expect(result.status).toBe(200);
    expect(result.data.success).toBe(true);

    const log = await db.collection("call_logs").findOne({
      leadId
    });

    expect(log).not.toBeNull();
    expect(log.outcome).toBe("connected");
    expect(log.durationSeconds).toBe(120);
    expect(log.deviceId.toString()).toBe(deviceId.toString());
  });

  it("releases a claim owned by the authenticated device", async () => {
    await db.collection("leads").updateOne(
      { _id: leadId },
      {
        $set: {
          callingStatus: "in_progress",
          claimedByDeviceId: deviceId,
          claimStartedAt: new Date(),
          claimExpiresAt: new Date(Date.now() + 300000)
        }
      }
    );

    const result = await request(
      "/api/device/release-lead",
      {
        deviceId: deviceId.toString(),
        leadId: leadId.toString(),
        reason: "call_completed"
      }
    );

    expect(result.status).toBe(200);
    expect(result.data.success).toBe(true);

    const lead = await db.collection("leads").findOne({
      _id: leadId
    });

    expect(lead.callingStatus).toBe("pending");
    expect(lead.claimedByDeviceId).toBeUndefined();
    expect(lead.claimExpiresAt).toBeUndefined();
  });

  it("does not allow a device to release another device's claim", async () => {
    const anotherDeviceId = new ObjectId();

    await db.collection("calling_devices").insertOne({
      _id: anotherDeviceId,
      companyId,
      status: "active",
      pairingStatus: "paired",
      createdAt: new Date()
    });

    await db.collection("leads").updateOne(
      { _id: leadId },
      {
        $set: {
          callingStatus: "in_progress",
          claimedByDeviceId: anotherDeviceId,
          claimStartedAt: new Date(),
          claimExpiresAt: new Date(Date.now() + 300000)
        }
      }
    );

    const result = await request(
      "/api/device/release-lead",
      {
        deviceId: deviceId.toString(),
        leadId: leadId.toString(),
        reason: "call_completed"
      }
    );

    expect(result.status).not.toBe(200);

    const lead = await db.collection("leads").findOne({
      _id: leadId
    });

    expect(lead.claimedByDeviceId.toString()).toBe(
      anotherDeviceId.toString()
    );
  });

});
