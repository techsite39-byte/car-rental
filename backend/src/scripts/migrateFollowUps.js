import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { connectDatabase } from "../config/database.js";
import FollowUpCounter from "../models/FollowUpCounter.js";
import FollowUpReport from "../models/FollowUpReport.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(currentDirectory, "../../.env") });

const BATCH_SIZE = 500;

async function migrateFollowUps() {
  const connection = await connectDatabase();
  const source = connection.db.collection("followups");
  const target = connection.db.collection("follow_ups");
  let batch = [];
  let copied = 0;

  async function flushBatch() {
    if (!batch.length) return;
    await target.bulkWrite(
      batch.map((record) => ({
        updateOne: {
          filter: { _id: record._id },
          update: { $setOnInsert: record },
          upsert: true,
        },
      })),
      { ordered: true },
    );
    copied += batch.length;
    batch = [];
  }

  for await (const record of source.find({}, {
    projection: {
      serialNumber: 1,
      customerName: 1,
      leadSource: 1,
      mobileNumber: 1,
      customerReply: 1,
      followUpDate: 1,
      notes: 1,
      createdBy: 1,
      createdAt: 1,
      updatedAt: 1,
    },
  })) {
    batch.push({
      _id: record._id,
      serialNumber: record.serialNumber,
      customerName: record.customerName,
      leadSource: record.leadSource,
      mobileNumber: record.mobileNumber ?? "",
      customerReply: record.customerReply,
      followUpDate: record.followUpDate,
      notes: record.notes ?? "",
      createdBy: record.createdBy ?? null,
      createdAt: record.createdAt ?? new Date(),
      updatedAt: record.updatedAt ?? record.createdAt ?? new Date(),
    });
    if (batch.length >= BATCH_SIZE) await flushBatch();
  }
  await flushBatch();

  await target.createIndex({ serialNumber: 1 }, { unique: true });
  await target.createIndex({ followUpDate: -1, createdAt: -1 });
  await target.createIndex({ leadSource: 1, followUpDate: -1 });
  await target.createIndex({ submissionId: 1 }, { unique: true, sparse: true });
  await FollowUpReport.createIndexes();

  const latest = await target.find({}).sort({ serialNumber: -1 }).limit(1).next();
  await FollowUpCounter.updateOne(
    { _id: "followups" },
    { $max: { sequence: latest?.serialNumber ?? 0 } },
    { upsert: true },
  );
  return copied;
}

try {
  const copied = await migrateFollowUps();
  console.log(`Follow-up migration complete. ${copied} source records were checked.`);
} catch (error) {
  console.error("Follow-up migration failed.", error);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
