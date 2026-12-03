import mongoose from "mongoose";

const followUpReportSchema = new mongoose.Schema(
  {
    reportName: { type: String, required: true, trim: true, maxlength: 160 },
    reportType: {
      type: String,
      required: true,
      enum: ["daily", "weekly", "monthly"],
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    totalFollowUps: { type: Number, required: true, min: 0 },
    whatsappCount: { type: Number, required: true, min: 0 },
    instagramCount: { type: Number, required: true, min: 0 },
    mobileCount: { type: Number, required: true, min: 0 },
    referralCount: { type: Number, required: true, min: 0 },
    reportData: { type: mongoose.Schema.Types.Mixed, required: true },
    fileName: { type: String, required: true, trim: true, maxlength: 180 },
    fileStoragePath: { type: String, required: true },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", default: null },
    generatedAt: { type: Date, default: Date.now, required: true },
  },
  { collection: "follow_up_reports", versionKey: false },
);

followUpReportSchema.index({ generatedAt: -1, _id: -1 });
followUpReportSchema.index({ reportType: 1, startDate: -1 });

const FollowUpReport =
  mongoose.models.FollowUpReport ||
  mongoose.model("FollowUpReport", followUpReportSchema);

export default FollowUpReport;
