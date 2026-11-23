import mongoose from "mongoose";

const testimonialSchema = new mongoose.Schema(
  {
    customerName: { type: String, required: true, trim: true, maxlength: 120 },
    role: { type: String, trim: true, maxlength: 80, default: "Customer" },
    vehicle: { type: String, trim: true, maxlength: 100, default: "" },
    content: { type: String, required: true, trim: true, maxlength: 2000 },
    rating: { type: Number, required: true, min: 1, max: 5, default: 5 },
    avatar: { type: String, trim: true, maxlength: 2048, default: "" },
    isApproved: { type: Boolean, default: false },
    isFeatured: { type: Boolean, default: false },
    reviewDate: { type: Date, default: Date.now },
  },
  { collection: "testimonials", timestamps: true, versionKey: false },
);

testimonialSchema.index({ isApproved: 1, isFeatured: 1, reviewDate: -1 });

const Testimonial =
  mongoose.models.Testimonial ||
  mongoose.model("Testimonial", testimonialSchema);

export default Testimonial;
