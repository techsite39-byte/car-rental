import mongoose from "mongoose";

const followUpCounterSchema = new mongoose.Schema(
  { _id: String, sequence: { type: Number, default: 0 } },
  { collection: "counters", versionKey: false },
);

const FollowUpCounter =
  mongoose.models.FollowUpCounter ||
  mongoose.model("FollowUpCounter", followUpCounterSchema);

export default FollowUpCounter;