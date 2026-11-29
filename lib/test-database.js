import { MongoClient } from "mongodb";

let testClient;
let testDatabase;
let testDatabaseName;

function isTestMode() {
  return (
    process.env.NODE_ENV === "test" ||
    process.env.PRIME_CRM_TEST_MODE === "true"
  );
}

/**
 * Connect to an isolated test database.
 * This helper must never be used in production.
 */
export async function connectTestDB() {
  if (!isTestMode()) {
    throw new Error(
      "Test database access is only allowed in test mode"
    );
  }

  if (process.env.ALLOW_TEST_DATABASE !== "true") {
    throw new Error(
      "ALLOW_TEST_DATABASE=true is required"
    );
  }

  const uri = process.env.TEST_MONGODB_URI;
  const databaseName = process.env.TEST_MONGODB_DB_NAME;
  const productionDatabaseName = process.env.MONGODB_DB_NAME;

  if (!uri) {
    throw new Error("TEST_MONGODB_URI is required");
  }

  if (!databaseName) {
    throw new Error("TEST_MONGODB_DB_NAME is required");
  }

  if (
    productionDatabaseName &&
    databaseName === productionDatabaseName
  ) {
    throw new Error(
      "Test and production database names must be different"
    );
  }

  if (testDatabase && testDatabaseName === databaseName) {
    return testDatabase;
  }

  await closeTestDB();

  testClient = new MongoClient(uri, {
    maxPoolSize: 5,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 10000
  });

  await testClient.connect();

  testDatabase = testClient.db(databaseName);
  testDatabaseName = databaseName;

  await testDatabase.command({ ping: 1 });

  return testDatabase;
}

/**
 * Close the isolated test connection.
 */
export async function closeTestDB() {
  if (testClient) {
    await testClient.close();
  }

  testClient = undefined;
  testDatabase = undefined;
  testDatabaseName = undefined;
}

/**
 * Return the active test database.
 */
export function getTestDB() {
  if (!isTestMode() || !testDatabase) {
    throw new Error(
      "Test database is not connected"
    );
  }

  return testDatabase;
}
