import { connectDB } from "../../lib/mongodb.js";
import { authenticateDeviceRequest } from "../../lib/device-auth.js";
import { sendResponse } from "../../lib/response.js";

function getString(value, maxLength = 100) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function getDayStart(date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function getNextDay(date) {
  const result = new Date(date);
  result.setDate(result.getDate() + 1);
  return result;
}

function getPreviousDay(date) {
  const result = new Date(date);
  result.setDate(result.getDate() - 1);
  return result;
}

function createStats(rows) {
  const stats = {
    totalCalls: 0,
    connectedCalls: 0,
    noAnswerCalls: 0,
    busyCalls: 0,
    switchedOffCalls: 0,
    callbackRequests: 0,
    notInterestedCalls: 0,
    invalidNumbers: 0,
    totalTalkTimeSeconds: 0
  };

  for (const row of rows) {
    const count = Number(row.count || 0);
    const duration = Number(row.totalDuration || 0);

    stats.totalCalls += count;
    stats.totalTalkTimeSeconds += duration;

    switch (row._id) {
      case "connected":
        stats.connectedCalls += count;
        break;
      case "no_answer":
        stats.noAnswerCalls += count;
        break;
      case "busy":
        stats.busyCalls += count;
        break;
      case "switched_off":
        stats.switchedOffCalls += count;
        break;
      case "callback_requested":
        stats.callbackRequests += count;
        break;
      case "not_interested":
        stats.notInterestedCalls += count;
        break;
      case "invalid_number":
        stats.invalidNumbers += count;
        break;
    }
  }

  stats.missedCalls =
    stats.noAnswerCalls +
    stats.busyCalls +
    stats.switchedOffCalls;

  stats.averageTalkTimeSeconds = stats.connectedCalls
    ? Math.round(
        stats.totalTalkTimeSeconds / stats.connectedCalls
      )
    : 0;

  stats.connectionRate = stats.totalCalls
    ? Number(
        (
          (stats.connectedCalls / stats.totalCalls) *
          100
        ).toFixed(2)
      )
    : 0;

  return stats;
}

async function aggregatePeriod(collection, filter) {
  return collection.aggregate([
    { $match: filter },
    {
      $group: {
        _id: "$outcome",
        count: { $sum: 1 },
        totalDuration: {
          $sum: {
            $cond: [
              { $eq: ["$outcome", "connected"] },
              { $ifNull: ["$durationSeconds", 0] },
              0
            ]
          }
        }
      }
    }
  ]).toArray();
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendResponse(res, 405, false, "Method not allowed.");
  }

  try {
    const device = await authenticateDeviceRequest(req);

    if (!device) {
      return sendResponse(
        res,
        401,
        false,
        "Invalid or inactive device token."
      );
    }

    const requestedDeviceId = getString(
      req.query?.deviceId,
      100
    );

    if (requestedDeviceId !== String(device._id)) {
      return sendResponse(
        res,
        403,
        false,
        "Device ID does not match the paired device."
      );
    }

    const db = await connectDB();

    const company = await db.collection("companies").findOne(
      {
        _id: device.companyId,
        status: "active"
      },
      {
        projection: { _id: 1 }
      }
    );

    if (!company) {
      return sendResponse(
        res,
        403,
        false,
        "Company account is inactive."
      );
    }

    const now = new Date();
    const todayStart = getDayStart(now);
    const tomorrowStart = getNextDay(todayStart);
    const yesterdayStart = getPreviousDay(todayStart);

    const baseFilter = {
      companyId: device.companyId,
      deviceId: device._id
    };

    const todayFilter = {
      ...baseFilter,
      createdAt: {
        $gte: todayStart,
        $lt: tomorrowStart
      }
    };

    const yesterdayFilter = {
      ...baseFilter,
      createdAt: {
        $gte: yesterdayStart,
        $lt: todayStart
      }
    };

    const callCollection = db.collection("call_logs");

    const [
      todayRows,
      yesterdayRows,
      allTimeRows
    ] = await Promise.all([
      aggregatePeriod(callCollection, todayFilter),
      aggregatePeriod(callCollection, yesterdayFilter),
      aggregatePeriod(callCollection, baseFilter)
    ]);

    const today = createStats(todayRows);
    const yesterday = createStats(yesterdayRows);
    const allTime = createStats(allTimeRows);

    const changePercent = yesterday.totalCalls
      ? Number(
          (
            ((today.totalCalls - yesterday.totalCalls) /
              yesterday.totalCalls) *
            100
          ).toFixed(2)
        )
      : null;

    return sendResponse(
      res,
      200,
      true,
      "Device calling statistics retrieved.",
      {
        deviceId: String(device._id),
        today,
        yesterday,
        allTime,
        comparison: {
          callsChangePercent: changePercent
        },
        period: {
          todayStart: todayStart.toISOString(),
          tomorrowStart: tomorrowStart.toISOString(),
          timezone: "Server timezone"
        },
        serverTime: now.toISOString()
      }
    );
  } catch (error) {
    if (error?.statusCode === 401) {
      return sendResponse(
        res,
        401,
        false,
        "Device authentication failed."
      );
    }

    console.error("Device call stats error:", error);

    return sendResponse(
      res,
      500,
      false,
      "Unable to retrieve calling statistics."
    );
  }
}
