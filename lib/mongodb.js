import { MongoClient } from "mongodb";

const MONGODB_URI = process.env.MONGODB_URI;
const MONGODB_DB_NAME =
  process.env.MONGODB_DB_NAME || "prime_crm";

if (!MONGODB_URI) {
  throw new Error(
    "Please configure MONGODB_URI in Vercel Environment Variables"
  );
}

const options = {
  maxPoolSize: 10,
  minPoolSize: 0,
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 10000
};

// Reuse connection during warm serverless invocations
let cached = globalThis.__primeCrmMongo;

if (!cached) {
  cached = globalThis.__primeCrmMongo = {
    client: null,
    promise: null
  };
}

export async function connectDB() {
  if (cached.client) {
    return cached.client.db(MONGODB_DB_NAME);
  }

  if (!cached.promise) {
    const client = new MongoClient(MONGODB_URI, options);

    cached.promise = client
      .connect()
      .then((connectedClient) => {
        cached.client = connectedClient;
        return connectedClient;
      })
      .catch((error) => {
        cached.promise = null;
        throw error;
      });
  }

  const client = await cached.promise;

  return client.db(MONGODB_DB_NAME);
}

export default connectDB;
