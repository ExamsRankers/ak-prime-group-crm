import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI;

if (!uri) {
  throw new Error("MONGODB_URI environment variable is required");
}

const isTestEnvironment =
  process.env.NODE_ENV === "test" ||
  process.env.PRIME_CRM_TEST_MODE === "true";

if (
  isTestEnvironment &&
  process.env.ALLOW_TEST_DATABASE !== "true"
) {
  throw new Error(
    "Test database access is disabled. Set ALLOW_TEST_DATABASE=true explicitly."
  );
}

const configuredDatabaseName = isTestEnvironment
  ? process.env.TEST_MONGODB_DB_NAME
  : process.env.MONGODB_DB_NAME;

if (!configuredDatabaseName) {
  throw new Error(
    isTestEnvironment
      ? "TEST_MONGODB_DB_NAME is required in test mode"
      : "MONGODB_DB_NAME is required"
  );
}

if (
  isTestEnvironment &&
  configuredDatabaseName === process.env.MONGODB_DB_NAME
) {
  throw new Error(
    "Test database must not be the production database"
  );
}

let client;
let clientPromise;

function getClient() {
  if (clientPromise) {
    return clientPromise;
  }

  client = new MongoClient(uri, {
    maxPoolSize: isTestEnvironment ? 5 : 10,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 10000
  });

  clientPromise = client.connect().catch((error) => {
    client = undefined;
    clientPromise = undefined;
    throw error;
  });

  return clientPromise;
}

export async function connectDB() {
  const connectedClient = await getClient();

  return connectedClient.db(configuredDatabaseName);
}

export async function closeDBConnection() {
  if (client) {
    await client.close();
  }

  client = undefined;
  clientPromise = undefined;
}

export function getDatabaseName() {
  return configuredDatabaseName;
}

export function isTestDatabase() {
  return isTestEnvironment;
}
