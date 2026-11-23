import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import Admin from "../models/Admin.js";

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI not found.");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  console.log("Connected to MongoDB.");

  const email = (process.env.ADMIN_EMAIL || "yourssanjay63@gmail.com").trim().toLowerCase();
  const password = (process.env.ADMIN_INITIAL_PASSWORD || "admin123456#").trim();
  const name = process.env.ADMIN_INITIAL_NAME || "Super Admin";

  const passwordHash = await bcrypt.hash(password, 12);
  await Admin.findOneAndUpdate(
    { email },
    {
      $set: {
        name,
        email,
        password: passwordHash,
        role: "admin",
        isActive: true,
      },
    },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  );

  const adminInDb = await Admin.findOne({ email }).select("+password");
  const match = await bcrypt.compare(password, adminInDb.password);

  console.log("Admin account successfully configured:", {
    id: adminInDb._id.toString(),
    email: adminInDb.email,
    name: adminInDb.name,
    role: adminInDb.role,
    isActive: adminInDb.isActive,
    passwordVerified: match,
  });

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("Seed error:", err);
  process.exit(1);
});
