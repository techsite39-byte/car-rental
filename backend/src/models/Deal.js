import mongoose from "mongoose";

const dealSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, trim: true },
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    discount: { type: Number, required: true, min: 1 },
    discountType: {
      type: String,
      enum: ["percentage", "fixed"],
      default: "percentage",
    },
    code: { type: String, trim: true, uppercase: true, maxlength: 50, default: "" },
    badge: { type: String, trim: true, maxlength: 50, default: "Get offer" },
    validity: { type: String, trim: true, maxlength: 100, default: "" },
    startDate: { type: Date },
    expiryDate: { type: Date },
    terms: { type: String, trim: true, maxlength: 2000, default: "" },
    image: { type: String, trim: true, maxlength: 2048, default: "" },
    active: { type: Boolean, default: true },
  },
  { collection: "deals", timestamps: true, versionKey: false },
);

const Deal = mongoose.models.Deal || mongoose.model("Deal", dealSchema);

export default Deal;
