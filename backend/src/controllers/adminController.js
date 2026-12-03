import bcrypt from "bcryptjs";
import { randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import Admin from "../models/Admin.js";
import Booking from "../models/Booking.js";
import Customer from "../models/Customer.js";
import Deal from "../models/Deal.js";
import Enquiry from "../models/Enquiry.js";
import FollowUp from "../models/FollowUp.js";
import FollowUpCounter from "../models/FollowUpCounter.js";
import FleetVehicle from "../models/FleetVehicle.js";
import Gallery from "../models/Gallery.js";
import Payment from "../models/Payment.js";
import Setting from "../models/Setting.js";
import Testimonial from "../models/Testimonial.js";
import { ensureFleetSeededIfNeeded } from "./fleetController.js";

const dummyAdminPasswordHash = bcrypt.hash(
  randomBytes(32).toString("hex"),
  12,
);

function isDatabaseReady() {
  return mongoose.connection.readyState === 1;
}

function logAdminAuthFailure(stage, error) {
  console.error("Admin authentication operation failed.", {
    stage,
    error: typeof error?.name === "string" ? error.name : "UnknownError",
    ...(typeof error?.code === "string" || typeof error?.code === "number"
      ? { code: error.code }
      : {}),
  });
}

function authorizedAdminRequest(req) {
  const configuredToken = process.env.ADMIN_API_TOKEN?.trim();
  const token = (req.get("x-admin-api-token") || req.get("x-admin-api-key") || "").trim();
  return Boolean(configuredToken && token === configuredToken);
}

// -------------------------------------------------------------
// AUTH
// -------------------------------------------------------------
async function loginAdmin(req, res) {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }
  if (!isDatabaseReady()) {
    console.error("Admin authentication is unavailable.", {
      stage: "database_connection",
      readyState: mongoose.connection.readyState,
    });
    return res.status(503).json({ error: "Admin database is unavailable." });
  }

  let admin;
  try {
    admin = await Admin.findOne({ email }).select("+password name email role isActive googleId");
  } catch (error) {
    logAdminAuthFailure("admin_lookup", error);
    throw error;
  }

  let passwordMatches;
  try {
    passwordMatches = await bcrypt.compare(
      password,
      admin?.password ?? (await dummyAdminPasswordHash),
    );
  } catch (error) {
    logAdminAuthFailure("password_verification", error);
    throw error;
  }
  const valid = Boolean(admin && admin.isActive && admin.role === "admin") && passwordMatches;
  if (!valid) {
    console.warn("Admin authentication rejected.", {
      accountFound: Boolean(admin),
      accountActive: admin?.isActive === true,
      adminRole: admin?.role === "admin",
      passwordHashPresent: typeof admin?.password === "string",
    });
    return res.status(401).json({ error: "Invalid email or password. Please try again." });
  }

  return res.json({
    authenticated: true,
    admin: {
      id: admin._id.toString(),
      name: admin.name,
      email: admin.email,
      role: admin.role,
      googleId: admin.googleId || null,
    },
  });
}

// -------------------------------------------------------------
// OVERVIEW DASHBOARD STATS
// -------------------------------------------------------------
async function getOverviewStats(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  await ensureFleetSeededIfNeeded();

  const [
    totalVehicles,
    availableVehicles,
    totalBookings,
    pendingBookings,
    confirmedBookings,
    completedBookings,
    cancelledBookings,
    totalCustomers,
    newEnquiries,
    recentBookings,
    recentCustomers,
  ] = await Promise.all([
    FleetVehicle.countDocuments({ archived: { $ne: true } }),
    FleetVehicle.countDocuments({ archived: { $ne: true }, available: true }),
    Booking.countDocuments(),
    Booking.countDocuments({ status: "pending" }),
    Booking.countDocuments({ status: "confirmed" }),
    Booking.countDocuments({ status: "completed" }),
    Booking.countDocuments({ status: "cancelled" }),
    Customer.countDocuments(),
    Enquiry.countDocuments({ status: "new" }),
    Booking.find().sort({ createdAt: -1 }).limit(6).lean(),
    Customer.find().sort({ createdAt: -1 }).limit(6).lean(),
  ]);

  // Total revenue from verified payments: sum payments or bookings marked paid
  const revenueAgg = await Booking.aggregate([
    {
      $match: {
        paymentStatus: { $in: ["paid", "partial"] },
      },
    },
    {
      $group: {
        _id: null,
        totalAdvance: { $sum: "$advanceAmount" },
        totalAmount: {
          $sum: {
            $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$totalAmount", "$advanceAmount"],
          },
        },
      },
    },
  ]);
  const verifiedRevenue = revenueAgg[0]?.totalAmount ?? 0;

  // Monthly trends for the last 6 months
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5);
  sixMonthsAgo.setDate(1);
  sixMonthsAgo.setHours(0, 0, 0, 0);

  const monthlyTrendsAgg = await Booking.aggregate([
    { $match: { createdAt: { $gte: sixMonthsAgo } } },
    {
      $group: {
        _id: {
          year: { $year: "$createdAt" },
          month: { $month: "$createdAt" },
        },
        bookingsCount: { $sum: 1 },
        revenue: {
          $sum: {
            $cond: [
              { $in: ["$paymentStatus", ["paid", "partial"]] },
              "$advanceAmount",
              0,
            ],
          },
        },
      },
    },
    { $sort: { "_id.year": 1, "_id.month": 1 } },
  ]);

  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const trends = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    const yr = d.getFullYear();
    const mo = d.getMonth() + 1;
    const match = monthlyTrendsAgg.find(
      (m) => m._id.year === yr && m._id.month === mo,
    );
    trends.push({
      label: `${monthNames[mo - 1]} ${yr}`,
      bookings: match?.bookingsCount ?? 0,
      revenue: match?.revenue ?? 0,
    });
  }

  return res.json({
    metrics: {
      totalVehicles,
      availableVehicles,
      unpublishedVehicles: Math.max(0, totalVehicles - availableVehicles),
      totalBookings,
      pendingBookings,
      confirmedBookings,
      completedBookings,
      cancelledBookings,
      totalCustomers,
      verifiedRevenue,
      newEnquiries,
    },
    recentBookings,
    recentCustomers,
    monthlyTrends: trends,
  });
}

// -------------------------------------------------------------
// BOOKINGS MANAGEMENT
// -------------------------------------------------------------
async function listBookings(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Admin database is unavailable." });

  const query = {};
  const status = typeof req.query.status === "string" ? req.query.status.trim() : "";
  if (status && status !== "all") {
    query.status = status;
  }
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [
      { bookingReference: rx },
      { customerName: rx },
      { customerEmail: rx },
      { customerPhone: rx },
      { vehicleName: rx },
      { pickupLocation: rx },
    ];
  }

  const bookings = await Booking.find(query).sort({ createdAt: -1 }).lean();
  return res.json({ bookings });
}

async function getBookingDetails(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Admin database is unavailable." });

  const id = req.params.id;
  const booking = await Booking.findOne({
    $or: [{ bookingReference: id }, { bookingId: id }, ...(mongoose.isValidObjectId(id) ? [{ _id: id }] : [])],
  }).lean();
  if (!booking) return res.status(404).json({ error: "Booking not found." });

  const payments = await Payment.find({ bookingReference: booking.bookingReference }).lean();
  return res.json({ booking, payments });
}

async function updateBookingStatus(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Admin database is unavailable." });

  const id = req.params.id;
  const newStatus = typeof req.body?.status === "string" ? req.body.status.trim().toLowerCase() : "";
  const allowed = ["pending", "confirmed", "cancelled", "completed"];
  if (!allowed.includes(newStatus)) {
    return res.status(400).json({ error: `Invalid status. Must be one of: ${allowed.join(", ")}` });
  }

  const booking = await Booking.findOne({
    $or: [{ bookingReference: id }, { bookingId: id }, ...(mongoose.isValidObjectId(id) ? [{ _id: id }] : [])],
  });
  if (!booking) return res.status(404).json({ error: "Booking not found." });

  // Conflict prevention rule: Prevent conflicting vehicle reservations
  if (newStatus === "confirmed") {
    const conflicting = await Booking.findOne({
      _id: { $ne: booking._id },
      vehicleId: booking.vehicleId,
      status: "confirmed",
      pickupDateTime: { $lt: booking.returnDateTime },
      returnDateTime: { $gt: booking.pickupDateTime },
    }).lean();

    if (conflicting) {
      return res.status(409).json({
        error: `Conflicting reservation exists for ${booking.vehicleName}. Booking #${conflicting.bookingReference} is already confirmed for overlapping dates (${new Date(conflicting.pickupDateTime).toLocaleDateString()} to ${new Date(conflicting.returnDateTime).toLocaleDateString()}).`,
        conflictingBooking: conflicting.bookingReference,
      });
    }
  }

  // Payment safety rule: "Never mark unpaid bookings as paid without verified payment confirmation."
  if (req.body?.paymentStatus && req.body.paymentStatus !== booking.paymentStatus) {
    if (req.body.paymentStatus === "paid") {
      const verifiedPayment = await Payment.findOne({
        bookingReference: booking.bookingReference,
        status: { $in: ["captured", "paid"] },
      }).lean();
      if (!verifiedPayment && booking.paymentStatus !== "paid") {
        return res.status(400).json({
          error: "Cannot mark booking as paid without a verified payment confirmation from gateway.",
        });
      }
    }
    booking.paymentStatus = req.body.paymentStatus;
  }

  booking.status = newStatus;
  await booking.save();

  return res.json({ message: "Booking updated successfully.", booking: booking.toObject() });
}

// -------------------------------------------------------------
// CUSTOMERS MANAGEMENT
// -------------------------------------------------------------
async function listCustomers(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Admin database is unavailable." });

  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const query = {};
  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ name: rx }, { email: rx }, { phone: rx }];
  }

  // Sync customers from bookings if Customer collection has fewer items
  const bookingCustomers = await Booking.aggregate([
    {
      $group: {
        _id: "$customerEmail",
        name: { $first: "$customerName" },
        phone: { $first: "$customerPhone" },
        latestBooking: { $max: "$createdAt" },
        bookingCount: { $sum: 1 },
        totalSpent: { $sum: "$totalAmount" },
      },
    },
  ]);

  for (const bc of bookingCustomers) {
    if (bc._id && typeof bc._id === "string") {
      await Customer.updateOne(
        { email: bc._id.toLowerCase() },
        {
          $setOnInsert: {
            name: bc.name || "Customer",
            email: bc._id.toLowerCase(),
            phone: bc.phone || "",
            status: "active",
          },
        },
        { upsert: true },
      );
    }
  }

  const customers = await Customer.find(query).sort({ updatedAt: -1 }).lean();

  // Combine with live booking stats
  const enriched = customers.map((cust) => {
    const stats = bookingCustomers.find((b) => b._id?.toLowerCase() === cust.email.toLowerCase());
    return {
      ...cust,
      id: cust._id.toString(),
      bookingsCount: stats?.bookingCount ?? 0,
      totalSpent: stats?.totalSpent ?? 0,
      latestBooking: stats?.latestBooking ?? cust.createdAt,
    };
  });

  return res.json({ customers: enriched });
}

async function getCustomerDetails(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Admin database is unavailable." });

  const id = req.params.id;
  const customer = await Customer.findOne({
    $or: [{ email: id.toLowerCase() }, ...(mongoose.isValidObjectId(id) ? [{ _id: id }] : [])],
  }).lean();
  if (!customer) return res.status(404).json({ error: "Customer not found." });

  const [bookings, enquiries, payments] = await Promise.all([
    Booking.find({ customerEmail: customer.email }).sort({ createdAt: -1 }).lean(),
    Enquiry.find({ email: customer.email }).sort({ createdAt: -1 }).lean(),
    Payment.find({ customerEmail: customer.email }).sort({ createdAt: -1 }).lean(),
  ]);

  return res.json({ customer: { ...customer, id: customer._id.toString() }, bookings, enquiries, payments });
}

async function updateCustomer(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Admin database is unavailable." });

  const id = req.params.id;
  const updates = {};
  if (typeof req.body?.name === "string") updates.name = req.body.name.trim();
  if (typeof req.body?.phone === "string") updates.phone = req.body.phone.trim();
  if (typeof req.body?.address === "string") updates.address = req.body.address.trim();
  if (["active", "deactivated"].includes(req.body?.status)) updates.status = req.body.status;
  if (typeof req.body?.notes === "string") updates.notes = req.body.notes.trim();

  const customer = await Customer.findOneAndUpdate(
    { $or: [{ email: id.toLowerCase() }, ...(mongoose.isValidObjectId(id) ? [{ _id: id }] : [])] },
    { $set: updates },
    { new: true },
  ).lean();

  if (!customer) return res.status(404).json({ error: "Customer not found." });
  return res.json({ customer: { ...customer, id: customer._id.toString() } });
}

async function deleteCustomer(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Admin database is unavailable." });

  const id = req.params.id;
  const customer = await Customer.findOne({
    $or: [{ email: id.toLowerCase() }, ...(mongoose.isValidObjectId(id) ? [{ _id: id }] : [])],
  });
  if (!customer) return res.status(404).json({ error: "Customer not found." });

  // Safe check: deactivate rather than dropping records if bookings exist
  const hasBookings = await Booking.exists({ customerEmail: customer.email });
  if (hasBookings) {
    customer.status = "deactivated";
    await customer.save();
    return res.json({ message: "Customer account deactivated safely (preserved historical booking records).", deactivated: true });
  }

  await Customer.deleteOne({ _id: customer._id });
  return res.json({ message: "Customer deleted successfully.", deleted: true });
}

// -------------------------------------------------------------
// DEALS MANAGEMENT
// -------------------------------------------------------------
const DEFAULT_DEALS = [
  {
    id: "early-bird-deal",
    slug: "early-bird-deal",
    title: "Early Bird Advantage",
    description: "Book 14 days in advance and save 20% across our entire self-drive and luxury fleet.",
    discount: 20,
    discountType: "percentage",
    code: "EARLYBIRD20",
    badge: "Get offer",
    validity: "Valid on all 2026 bookings",
    terms: "Requires minimum 2-day booking. Subject to fleet availability.",
    image: "/images/vehicles/kia-carens-clavis.jpg",
    active: true,
  },
  {
    id: "extended-journey-deal",
    slug: "extended-journey-deal",
    title: "Extended Journey Privilege",
    description: "Rent for 7 days or more and receive 25% off daily rates with complimentary doorstep delivery.",
    discount: 25,
    discountType: "percentage",
    code: "JOURNEY25",
    badge: "Get offer",
    validity: "Year-round privilege",
    terms: "Minimum 7 consecutive rental days. Doorstep delivery within Madurai limits.",
    image: "/images/vehicles/maruti-ertiga.jpg",
    active: true,
  },
  {
    id: "first-drive-deal",
    slug: "first-drive-deal",
    title: "First-Time Drive",
    description: "Experience EPICDRIVE for the first time with an exclusive 15% welcome discount.",
    discount: 15,
    discountType: "percentage",
    code: "WELCOME15",
    badge: "Get offer",
    validity: "First-time customers",
    terms: "Valid on first completed booking. Cannot be combined with other offers.",
    image: "/images/vehicles/renault-kiger.webp",
    active: true,
  },
  {
    id: "corporate-access-deal",
    slug: "corporate-access-deal",
    title: "Corporate Fleet Access",
    description: "Tailored multi-day and monthly packages for business executives and corporate events.",
    discount: 30,
    discountType: "percentage",
    code: "CORP30",
    badge: "Get offer",
    validity: "Business accounts",
    terms: "GST invoice provided. Advance booking and corporate ID required.",
    image: "/images/vehicles/maruti-brezza.jpg",
    active: true,
  },
];

async function ensureDealsSeededIfNeeded() {
  const count = await Deal.countDocuments();
  if (count === 0) {
    await Deal.insertMany(DEFAULT_DEALS);
  }
}

async function listDeals(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  await ensureDealsSeededIfNeeded();
  const deals = await Deal.find().sort({ createdAt: -1 }).lean();
  return res.json({ deals: deals.map((d) => ({ ...d, id: d.id || d.slug })) });
}

async function listPublicDeals(_req, res) {
  if (!isDatabaseReady()) {
    return res.json({ deals: DEFAULT_DEALS });
  }
  await ensureDealsSeededIfNeeded();
  const deals = await Deal.find({ active: true }).sort({ createdAt: -1 }).lean();
  return res.json({ deals: deals.map((d) => ({ ...d, id: d.id || d.slug })) });
}

async function createDeal(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  const { title, slug, description, discount, discountType, code, badge, validity, terms, image, active, startDate, expiryDate } = req.body ?? {};
  if (!title || !slug || !description || !discount) {
    return res.status(400).json({ error: "Title, slug, description, and discount are required." });
  }

  const existing = await Deal.findOne({ slug: slug.trim().toLowerCase() });
  if (existing) {
    return res.status(409).json({ error: "A deal with this slug already exists." });
  }

  const deal = await Deal.create({
    id: slug.trim().toLowerCase(),
    slug: slug.trim().toLowerCase(),
    title: title.trim(),
    description: description.trim(),
    discount: Number(discount),
    discountType: discountType === "fixed" ? "fixed" : "percentage",
    code: (code ?? "").trim().toUpperCase(),
    badge: (badge ?? "Get offer").trim(),
    validity: (validity ?? "").trim(),
    terms: (terms ?? "").trim(),
    image: (image ?? "").trim(),
    active: active !== false,
    ...(startDate ? { startDate: new Date(startDate) } : {}),
    ...(expiryDate ? { expiryDate: new Date(expiryDate) } : {}),
  });

  return res.status(201).json({ deal: { ...deal.toObject(), id: deal.id } });
}

async function updateDeal(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  const id = req.params.id;
  const deal = await Deal.findOne({ $or: [{ id }, { slug: id }, ...(mongoose.isValidObjectId(id) ? [{ _id: id }] : [])] });
  if (!deal) return res.status(404).json({ error: "Deal not found." });

  const fields = ["title", "description", "discount", "discountType", "code", "badge", "validity", "terms", "image", "active", "startDate", "expiryDate"];
  for (const f of fields) {
    if (req.body?.[f] !== undefined) deal[f] = req.body[f];
  }
  await deal.save();
  return res.json({ deal: { ...deal.toObject(), id: deal.id } });
}

async function deleteDeal(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  const id = req.params.id;
  await Deal.deleteOne({ $or: [{ id }, { slug: id }, ...(mongoose.isValidObjectId(id) ? [{ _id: id }] : [])] });
  return res.json({ deleted: true });
}

// -------------------------------------------------------------
// FOLLOW-UPS MANAGEMENT
// -------------------------------------------------------------
const FOLLOW_UP_SOURCES = ["WhatsApp", "Instagram", "Mobile", "Referrals"];

function parseFollowUpDate(value, label) {
  if (value === undefined || value === null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`${label} must be a valid date.`);
  return date;
}

function validateFollowUpInput(input) {
  const customerName = typeof input?.customerName === "string" ? input.customerName.trim() : "";
  const leadSource = typeof input?.leadSource === "string" ? input.leadSource.trim() : "";
  const mobileNumber = typeof input?.mobileNumber === "string"
    ? input.mobileNumber.trim()
    : input?.mobileNumber == null
      ? ""
      : null;
  const customerReply = typeof input?.customerReply === "string" ? input.customerReply.trim() : "";
  const followUpDate = parseFollowUpDate(input?.followUpDate, "Follow-up date");
  const notes = typeof input?.notes === "string" ? input.notes.trim() : "";
  const digits = typeof mobileNumber === "string" ? mobileNumber.replace(/\D/g, "") : "";

  if (!customerName || customerName.length > 120) throw new Error("Customer name is required and must be 120 characters or fewer.");
  if (!FOLLOW_UP_SOURCES.includes(leadSource)) throw new Error("Choose a valid lead source.");
  if (mobileNumber === null || (mobileNumber && (!/^\+?[\d\s()-]{7,24}$/.test(mobileNumber) || digits.length < 7 || digits.length > 15))) {
    throw new Error("Enter a valid mobile number with 7 to 15 digits.");
  }
  if (!customerReply || customerReply.length > 3000) throw new Error("Customer reply is required and must be 3000 characters or fewer.");
  if (!followUpDate) throw new Error("Follow-up date is required.");
  if (notes.length > 3000) throw new Error("Notes must be 3000 characters or fewer.");

  return { customerName, leadSource, mobileNumber, customerReply, followUpDate, notes };
}

function escapedRegex(value) {
  return new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}

function serializeFollowUp(followUp) {
  const record = typeof followUp.toObject === "function" ? followUp.toObject() : followUp;
  return {
    id: String(record._id),
    serialNumber: record.serialNumber,
    customerName: record.customerName,
    leadSource: record.leadSource,
    mobileNumber: record.mobileNumber ?? "",
    customerReply: record.customerReply,
    followUpDate: record.followUpDate,
    notes: record.notes ?? "",
    createdBy: record.createdBy ? String(record.createdBy) : null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

async function nextFollowUpSerialNumber() {
  const latest = await FollowUp.findOne()
    .sort({ serialNumber: -1 })
    .select("serialNumber")
    .lean();
  const sequenceFloor = latest?.serialNumber ?? 0;
  try {
    await FollowUpCounter.updateOne(
      { _id: "followups" },
      { $max: { sequence: sequenceFloor } },
      { upsert: true },
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
    await FollowUpCounter.updateOne(
      { _id: "followups" },
      { $max: { sequence: sequenceFloor } },
    );
  }
  const counter = await FollowUpCounter.findOneAndUpdate(
    { _id: "followups" },
    { $inc: { sequence: 1 } },
    { new: true },
  );
  if (!counter) throw new Error("Unable to allocate a follow-up serial number.");
  return counter.sequence;
}

async function listFollowUps(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  const query = {};
  if (FOLLOW_UP_SOURCES.includes(req.query.source)) query.leadSource = req.query.source;
  if (req.query.from || req.query.to) {
    query.followUpDate = {};
    if (req.query.from) query.followUpDate.$gte = new Date(req.query.from);
    if (req.query.to) query.followUpDate.$lt = new Date(req.query.to);
    if (Object.values(query.followUpDate).some((date) => Number.isNaN(date.getTime()))) {
      return res.status(400).json({ error: "Date filters must be valid dates." });
    }
  }
  const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 120) : "";
  if (search) {
    const regex = escapedRegex(search);
    query.$or = [
      { customerName: regex },
      { mobileNumber: regex },
      { customerReply: regex },
      { notes: regex },
    ];
  }

  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const sortBy = req.query.sortBy === "createdAt" ? "createdAt" : "followUpDate";
  const sortDirection = req.query.sortDirection === "asc" ? 1 : -1;
  const [records, total, sourceCounts] = await Promise.all([
    FollowUp.find(query).sort({ [sortBy]: sortDirection, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    FollowUp.countDocuments(query),
    FollowUp.aggregate([{ $group: { _id: "$leadSource", count: { $sum: 1 } } }]),
  ]);
  const counts = Object.fromEntries(sourceCounts.map(({ _id, count }) => [_id, count]));
  return res.json({
    followUps: records.map(serializeFollowUp),
    total,
    page,
    pages: Math.ceil(total / limit),
    stats: {
      total: Object.values(counts).reduce((sum, count) => sum + count, 0),
      bySource: Object.fromEntries(FOLLOW_UP_SOURCES.map((source) => [source, counts[source] ?? 0])),
    },
  });
}

async function createFollowUp(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });
  let input;
  try {
    input = validateFollowUpInput(req.body);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const submissionId = typeof req.body?.submissionId === "string"
    ? req.body.submissionId.trim()
    : "";
  if (submissionId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submissionId)) {
    return res.status(400).json({ error: "Follow-up submission identifier is invalid." });
  }
  if (submissionId) {
    const existing = await FollowUp.findOne({ submissionId });
    if (existing) return res.json({ followUp: serializeFollowUp(existing) });
  }

  const serialNumber = await nextFollowUpSerialNumber();
  try {
    const followUp = await FollowUp.create({
      ...input,
      serialNumber,
      ...(submissionId ? { submissionId } : {}),
    });
    return res.status(201).json({ followUp: serializeFollowUp(followUp) });
  } catch (error) {
    if (error?.code === 11000 && submissionId) {
      const existing = await FollowUp.findOne({ submissionId });
      if (existing) return res.json({ followUp: serializeFollowUp(existing) });
    }
    if (error?.code === 11000) {
      return res.status(409).json({ error: "Unable to allocate a unique follow-up serial number. Please retry." });
    }
    throw error;
  }
}

async function updateFollowUp(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });
  const followUp = await FollowUp.findById(req.params.id);
  if (!followUp) return res.status(404).json({ error: "Follow-up not found." });
  let input;
  try {
    input = validateFollowUpInput({ ...followUp.toObject(), ...req.body });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  Object.assign(followUp, input);
  await followUp.save();
  return res.json({ followUp: serializeFollowUp(followUp) });
}

async function deleteFollowUp(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });
  const followUp = await FollowUp.findByIdAndDelete(req.params.id);
  if (!followUp) return res.status(404).json({ error: "Follow-up not found." });
  return res.json({ deleted: true });
}

// ENQUIRIES MANAGEMENT
// -------------------------------------------------------------
async function listEnquiries(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  const query = {};
  if (req.query.status && req.query.status !== "all") query.status = req.query.status;
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ name: rx }, { email: rx }, { phone: rx }, { subject: rx }, { message: rx }];
  }

  const enquiries = await Enquiry.find(query).sort({ createdAt: -1 }).lean();
  return res.json({ enquiries: enquiries.map((e) => ({ ...e, id: e._id.toString() })) });
}

async function createPublicEnquiry(req, res) {
  const { name, email, phone, subject, message } = req.body ?? {};
  if (!name?.trim() || !email?.trim() || !subject?.trim() || !message?.trim()) {
    return res.status(400).json({ error: "Name, email, subject, and message are required." });
  }

  if (!isDatabaseReady()) return res.status(503).json({ error: "Service unavailable." });

  // Duplicate submission prevention: check for identical email and message within the last 60 seconds
  const oneMinuteAgo = new Date(Date.now() - 60_000);
  const existingRecent = await Enquiry.findOne({
    email: email.trim().toLowerCase(),
    message: message.trim(),
    createdAt: { $gte: oneMinuteAgo },
  }).lean();

  if (existingRecent) {
    return res.status(200).json({
      message: "Enquiry received previously. Our team will contact you shortly.",
      id: existingRecent._id.toString(),
      duplicate: true,
    });
  }

  const enquiry = await Enquiry.create({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    phone: (phone ?? "").trim(),
    subject: subject.trim(),
    message: message.trim(),
    status: "new",
  });

  // Also ensure customer record exists
  await Customer.updateOne(
    { email: email.trim().toLowerCase() },
    {
      $setOnInsert: {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: (phone ?? "").trim(),
        status: "active",
      },
    },
    { upsert: true },
  );

  return res.status(201).json({
    message: "Thank you for reaching out. We have received your enquiry.",
    id: enquiry._id.toString(),
  });
}

async function updateEnquiryStatus(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  const id = req.params.id;
  const enquiry = await Enquiry.findById(id);
  if (!enquiry) return res.status(404).json({ error: "Enquiry not found." });

  if (req.body?.status && ["new", "contacted", "in-progress", "resolved"].includes(req.body.status)) {
    enquiry.status = req.body.status;
  }
  if (typeof req.body?.adminNotes === "string") {
    enquiry.adminNotes = req.body.adminNotes.trim();
  }
  await enquiry.save();
  return res.json({ enquiry: { ...enquiry.toObject(), id: enquiry._id.toString() } });
}

async function deleteEnquiry(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  await Enquiry.findByIdAndDelete(req.params.id);
  return res.json({ deleted: true });
}

// -------------------------------------------------------------
// TESTIMONIALS MANAGEMENT
// -------------------------------------------------------------
const DEFAULT_TESTIMONIALS = [
  {
    customerName: "Senthil Kumar",
    role: "Business Traveler",
    vehicle: "Kia Carens Clavis",
    content: "Flawless experience! The car was delivered right on time at Madurai airport in pristine condition. Highly recommended.",
    rating: 5,
    isApproved: true,
    isFeatured: true,
  },
  {
    customerName: "Priya Sundaram",
    role: "Family Vacationer",
    vehicle: "Maruti Suzuki Ertiga",
    content: "We rented the Ertiga for a 4-day temple tour around Madurai and Rameswaram. Transparent billing and smooth ride throughout.",
    rating: 5,
    isApproved: true,
    isFeatured: true,
  },
  {
    customerName: "Karthik Raja",
    role: "Weekend Explorer",
    vehicle: "Renault Kiger",
    content: "The booking process took less than 2 minutes. Car was extremely fuel-efficient and well maintained. Will book again!",
    rating: 5,
    isApproved: true,
    isFeatured: true,
  },
];

async function ensureTestimonialsSeededIfNeeded() {
  const count = await Testimonial.countDocuments();
  if (count === 0) {
    await Testimonial.insertMany(DEFAULT_TESTIMONIALS);
  }
}

async function listTestimonials(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  await ensureTestimonialsSeededIfNeeded();
  const testimonials = await Testimonial.find().sort({ createdAt: -1 }).lean();
  return res.json({ testimonials: testimonials.map((t) => ({ ...t, id: t._id.toString() })) });
}

async function listPublicTestimonials(_req, res) {
  if (!isDatabaseReady()) return res.json({ testimonials: DEFAULT_TESTIMONIALS });
  await ensureTestimonialsSeededIfNeeded();
  const testimonials = await Testimonial.find({ isApproved: true }).sort({ createdAt: -1 }).lean();
  return res.json({ testimonials: testimonials.map((t) => ({ ...t, id: t._id.toString() })) });
}

async function createTestimonial(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  const { customerName, role, vehicle, content, rating, isApproved, isFeatured } = req.body ?? {};
  if (!customerName?.trim() || !content?.trim()) {
    return res.status(400).json({ error: "Customer name and review content are required." });
  }

  const testimonial = await Testimonial.create({
    customerName: customerName.trim(),
    role: (role ?? "Customer").trim(),
    vehicle: (vehicle ?? "").trim(),
    content: content.trim(),
    rating: Number(rating) || 5,
    isApproved: isApproved !== false,
    isFeatured: Boolean(isFeatured),
  });

  return res.status(201).json({ testimonial: { ...testimonial.toObject(), id: testimonial._id.toString() } });
}

async function updateTestimonial(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  const testimonial = await Testimonial.findById(req.params.id);
  if (!testimonial) return res.status(404).json({ error: "Testimonial not found." });

  const fields = ["customerName", "role", "vehicle", "content", "rating", "isApproved", "isFeatured", "avatar"];
  for (const f of fields) {
    if (req.body?.[f] !== undefined) testimonial[f] = req.body[f];
  }
  await testimonial.save();
  return res.json({ testimonial: { ...testimonial.toObject(), id: testimonial._id.toString() } });
}

async function deleteTestimonial(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  await Testimonial.findByIdAndDelete(req.params.id);
  return res.json({ deleted: true });
}

// -------------------------------------------------------------
// GALLERY MANAGEMENT
// -------------------------------------------------------------
const DEFAULT_GALLERY = [
  { title: "EPICDRIVE Brand Logo", caption: "Official logo", category: "Branding", mediaUrl: "/images/brand/epicdrive-logo.svg", mediaType: "image", isFeatured: true, isPublished: true },
  { title: "Kia Carens Clavis", caption: "Luxury 7-seater MPV", category: "Fleet", mediaUrl: "/images/vehicles/kia-carens-clavis.jpg", mediaType: "image", isFeatured: true, isPublished: true },
  { title: "Maruti Suzuki Ertiga", caption: "Comfortable family tourer", category: "Fleet", mediaUrl: "/images/vehicles/maruti-ertiga.jpg", mediaType: "image", isFeatured: true, isPublished: true },
  { title: "Maruti Suzuki Brezza", caption: "Compact Urban SUV", category: "Fleet", mediaUrl: "/images/vehicles/maruti-brezza.jpg", mediaType: "image", isFeatured: true, isPublished: true },
  { title: "Renault Kiger", caption: "Sporty and agile crossover", category: "Fleet", mediaUrl: "/images/vehicles/renault-kiger.webp", mediaType: "image", isFeatured: false, isPublished: true },
  { title: "Maruti Suzuki Dzire", caption: "Efficient executive sedan", category: "Fleet", mediaUrl: "/images/vehicles/maruti-dzire.jpg", mediaType: "image", isFeatured: false, isPublished: true },
  { title: "Maruti Suzuki Celerio", caption: "City hatchback", category: "Fleet", mediaUrl: "/images/vehicles/maruti-celerio.webp", mediaType: "image", isFeatured: false, isPublished: true },
];

async function ensureGallerySeededIfNeeded() {
  const count = await Gallery.countDocuments();
  if (count === 0) {
    await Gallery.insertMany(DEFAULT_GALLERY);
  }
}

async function listGallery(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  await ensureGallerySeededIfNeeded();
  const items = await Gallery.find().sort({ createdAt: -1 }).lean();
  return res.json({ items: items.map((g) => ({ ...g, id: g._id.toString() })) });
}

async function listPublicGallery(_req, res) {
  if (!isDatabaseReady()) return res.json({ items: DEFAULT_GALLERY });
  await ensureGallerySeededIfNeeded();
  const items = await Gallery.find({ isPublished: true }).sort({ createdAt: -1 }).lean();
  return res.json({ items: items.map((g) => ({ ...g, id: g._id.toString() })) });
}

async function createGalleryItem(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  const { title, caption, category, mediaUrl, mediaType, isFeatured, isPublished } = req.body ?? {};
  if (!title?.trim() || !mediaUrl?.trim()) {
    return res.status(400).json({ error: "Title and media URL are required." });
  }

  const item = await Gallery.create({
    title: title.trim(),
    caption: (caption ?? "").trim(),
    category: (category ?? "Fleet").trim(),
    mediaUrl: mediaUrl.trim(),
    mediaType: mediaType === "video" ? "video" : "image",
    isFeatured: Boolean(isFeatured),
    isPublished: isPublished !== false,
  });

  return res.status(201).json({ item: { ...item.toObject(), id: item._id.toString() } });
}

async function updateGalleryItem(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  const item = await Gallery.findById(req.params.id);
  if (!item) return res.status(404).json({ error: "Gallery item not found." });

  const fields = ["title", "caption", "category", "mediaUrl", "mediaType", "isFeatured", "isPublished"];
  for (const f of fields) {
    if (req.body?.[f] !== undefined) item[f] = req.body[f];
  }
  await item.save();
  return res.json({ item: { ...item.toObject(), id: item._id.toString() } });
}

async function deleteGalleryItem(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  await Gallery.findByIdAndDelete(req.params.id);
  return res.json({ deleted: true });
}

// -------------------------------------------------------------
// SETTINGS MANAGEMENT
// -------------------------------------------------------------
async function getSettingsDoc() {
  let doc = await Setting.findOne({ key: "site_settings" });
  if (!doc) {
    doc = await Setting.create({ key: "site_settings" });
  }
  return doc;
}

async function getSettings(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  const settings = await getSettingsDoc();
  return res.json({ settings: settings.toObject() });
}

async function getPublicSettings(_req, res) {
  if (!isDatabaseReady()) {
    return res.json({
      settings: {
        brand: "EPICDRIVE",
        tagline: "Luxury & Self-Drive Car Rentals in Madurai",
        phone: "+91 90253 35720",
        email: "bookings@epicdrive.in",
        address: "Madurai, Tamil Nadu, India",
        logo: "/images/brand/epicdrive-logo.svg",
        socials: {
          x: { url: "https://x.com", hidden: false },
          facebook: { url: "https://facebook.com", hidden: false },
          instagram: { url: "https://instagram.com", hidden: false },
          youtube: { url: "https://youtube.com", hidden: false },
          whatsapp: { url: "https://whatsapp.com", hidden: false },
          pinterest: { url: "https://pinterest.com", hidden: false },
        },
      },
    });
  }
  const settings = await getSettingsDoc();
  return res.json({ settings: settings.toObject() });
}

async function updateSettings(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (!isDatabaseReady()) return res.status(503).json({ error: "Database unavailable." });

  const doc = await getSettingsDoc();
  const fields = ["brand", "tagline", "description", "phone", "email", "address", "logo", "seoTitle", "seoDescription", "socials"];
  for (const f of fields) {
    if (req.body?.[f] !== undefined) doc[f] = req.body[f];
  }
  await doc.save();
  return res.json({ message: "Settings saved successfully.", settings: doc.toObject() });
}

export {
  loginAdmin,
  getOverviewStats,
  listBookings,
  getBookingDetails,
  updateBookingStatus,
  listCustomers,
  getCustomerDetails,
  updateCustomer,
  deleteCustomer,
  listDeals,
  listPublicDeals,
  createDeal,
  updateDeal,
  deleteDeal,
  listFollowUps,
  createFollowUp,
  updateFollowUp,
  deleteFollowUp,
  validateFollowUpInput,
  listEnquiries,
  createPublicEnquiry,
  updateEnquiryStatus,
  deleteEnquiry,
  listTestimonials,
  listPublicTestimonials,
  createTestimonial,
  updateTestimonial,
  deleteTestimonial,
  listGallery,
  listPublicGallery,
  createGalleryItem,
  updateGalleryItem,
  deleteGalleryItem,
  getSettings,
  getPublicSettings,
  updateSettings,
};
