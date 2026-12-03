import mongoose from "mongoose";

const followUpSchema = new mongoose.Schema(
  {
    serialNumber: { type: Number, required: true, unique: true, min: 1 },
    submissionId: { type: String, trim: true, maxlength: 64 },
    customerName: { type: String, required: true, trim: true, maxlength: 120 },
    leadSource: {
      type: String,
      required: true,
      enum: ["WhatsApp", "Instagram", "Mobile", "Referrals"],
    },
    mobileNumber: { type: String, trim: true, maxlength: 24, default: "" },
    customerReply: { type: String, required: true, trim: true, maxlength: 3000 },
    followUpDate: { type: Date, required: true },
    notes: { type: String, trim: true, maxlength: 3000, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
  },
  { collection: "follow_ups", timestamps: true, versionKey: false },
);

followUpSchema.index({ followUpDate: -1, createdAt: -1 });
followUpSchema.index({ leadSource: 1, followUpDate: -1 });
followUpSchema.index({ submissionId: 1 }, { unique: true, sparse: true });

const FollowUp =
  mongoose.models.FollowUp || mongoose.model("FollowUp", followUpSchema);

export default FollowUp;