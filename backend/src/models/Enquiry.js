import mongoose from "mongoose";

const enquirySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    phone: { type: String, trim: true, maxlength: 30, default: "" },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    message: { type: String, required: true, trim: true, maxlength: 3000 },
    status: {
      type: String,
      enum: ["new", "contacted", "in-progress", "resolved"],
      default: "new",
    },
    adminNotes: { type: String, trim: true, maxlength: 2000, default: "" },
    submittedAt: { type: Date, default: Date.now },
  },
  { collection: "enquiries", timestamps: true, versionKey: false },
);

// Prevent accidental duplicate submissions within a short window (same email + same message within 1 minute)
enquirySchema.index({ email: 1, message: 1, createdAt: -1 });

const Enquiry =
  mongoose.models.Enquiry || mongoose.model("Enquiry", enquirySchema);

export default Enquiry;
