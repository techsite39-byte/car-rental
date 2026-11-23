import mongoose from "mongoose";

const settingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: "site_settings",
    },
    brand: { type: String, trim: true, default: "EPICDRIVE" },
    tagline: {
      type: String,
      trim: true,
      default: "Luxury & Self-Drive Car Rentals in Madurai",
    },
    description: {
      type: String,
      trim: true,
      default:
        "Premium self-drive and chauffeur-driven car rentals in Madurai with transparent pricing and doorstep delivery.",
    },
    phone: { type: String, trim: true, default: "+91 90253 35720" },
    email: { type: String, trim: true, default: "bookings@epicdrive.in" },
    address: { type: String, trim: true, default: "Madurai, Tamil Nadu, India" },
    logo: {
      type: String,
      trim: true,
      default: "/images/brand/epicdrive-logo.svg",
    },
    seoTitle: {
      type: String,
      trim: true,
      default: "EPICDRIVE - Car Rentals Madurai",
    },
    seoDescription: {
      type: String,
      trim: true,
      default: "Book self-drive and luxury cars in Madurai with EPICDRIVE.",
    },
    socials: {
      type: mongoose.Schema.Types.Mixed,
      default: {
        x: { url: "https://x.com", hidden: false },
        facebook: { url: "https://facebook.com", hidden: false },
        instagram: { url: "https://instagram.com", hidden: false },
        youtube: { url: "https://youtube.com", hidden: false },
        whatsapp: { url: "https://whatsapp.com", hidden: false },
        pinterest: { url: "https://pinterest.com", hidden: false },
      },
    },
  },
  { collection: "settings", timestamps: true, versionKey: false },
);

const Setting =
  mongoose.models.Setting || mongoose.model("Setting", settingSchema);

export default Setting;
