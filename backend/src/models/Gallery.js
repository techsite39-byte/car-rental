import mongoose from "mongoose";

const gallerySchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    caption: { type: String, trim: true, maxlength: 500, default: "" },
    category: { type: String, trim: true, maxlength: 80, default: "Fleet" },
    mediaUrl: { type: String, required: true, trim: true, maxlength: 2048 },
    mediaType: {
      type: String,
      enum: ["image", "video"],
      default: "image",
    },
    thumbnailUrl: { type: String, trim: true, maxlength: 2048, default: "" },
    isFeatured: { type: Boolean, default: false },
    isPublished: { type: Boolean, default: true },
  },
  { collection: "gallery", timestamps: true, versionKey: false },
);

gallerySchema.index({ isPublished: 1, isFeatured: 1, createdAt: -1 });

const Gallery =
  mongoose.models.Gallery || mongoose.model("Gallery", gallerySchema);

export default Gallery;
