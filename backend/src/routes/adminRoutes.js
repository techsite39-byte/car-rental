import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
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
  createDeal,
  updateDeal,
  deleteDeal,
  listFollowUps,
  createFollowUp,
  updateFollowUp,
  deleteFollowUp,
  listEnquiries,
  updateEnquiryStatus,
  deleteEnquiry,
  listTestimonials,
  createTestimonial,
  updateTestimonial,
  deleteTestimonial,
  listGallery,
  createGalleryItem,
  updateGalleryItem,
  deleteGalleryItem,
  getSettings,
  updateSettings,
} from "../controllers/adminController.js";
import {
  listFollowUpReports,
  createFollowUpReport,
  getFollowUpReport,
  downloadFollowUpReport,
  deleteFollowUpReport,
} from "../controllers/followUpReportController.js";
import { requireAdminApiToken } from "../middleware/requireAdminApiToken.js";

const adminRoutes = Router();
const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler(_req, res) {
    res.status(429).json({
      error: "Too many login attempts. Please try again later.",
    });
  },
});

// Admin Auth
adminRoutes.post("/login", adminLoginLimiter, loginAdmin);

// Overview Dashboard
adminRoutes.get("/overview", requireAdminApiToken, getOverviewStats);

// Bookings
adminRoutes.get("/bookings", requireAdminApiToken, listBookings);
adminRoutes.get("/bookings/:id", requireAdminApiToken, getBookingDetails);
adminRoutes.patch("/bookings/:id/status", requireAdminApiToken, updateBookingStatus);

// Customers
adminRoutes.get("/customers", requireAdminApiToken, listCustomers);
adminRoutes.get("/customers/:id", requireAdminApiToken, getCustomerDetails);
adminRoutes.patch("/customers/:id", requireAdminApiToken, updateCustomer);
adminRoutes.delete("/customers/:id", requireAdminApiToken, deleteCustomer);

// Deals
adminRoutes.get("/deals", requireAdminApiToken, listDeals);
adminRoutes.post("/deals", requireAdminApiToken, createDeal);
adminRoutes.patch("/deals/:id", requireAdminApiToken, updateDeal);
adminRoutes.delete("/deals/:id", requireAdminApiToken, deleteDeal);

// Follow-ups
adminRoutes.get("/follow-ups", requireAdminApiToken, listFollowUps);
adminRoutes.post("/follow-ups", requireAdminApiToken, createFollowUp);
adminRoutes.patch("/follow-ups/:id", requireAdminApiToken, updateFollowUp);
adminRoutes.put("/follow-ups/:id", requireAdminApiToken, updateFollowUp);
adminRoutes.delete("/follow-ups/:id", requireAdminApiToken, deleteFollowUp);

// Follow-up reports
adminRoutes.get("/follow-up-reports", requireAdminApiToken, listFollowUpReports);
adminRoutes.post("/follow-up-reports", requireAdminApiToken, createFollowUpReport);
adminRoutes.get("/follow-up-reports/:id/download", requireAdminApiToken, downloadFollowUpReport);
adminRoutes.get("/follow-up-reports/:id", requireAdminApiToken, getFollowUpReport);
adminRoutes.delete("/follow-up-reports/:id", requireAdminApiToken, deleteFollowUpReport);

// Enquiries
adminRoutes.get("/enquiries", requireAdminApiToken, listEnquiries);
adminRoutes.patch("/enquiries/:id", requireAdminApiToken, updateEnquiryStatus);
adminRoutes.delete("/enquiries/:id", requireAdminApiToken, deleteEnquiry);

// Testimonials
adminRoutes.get("/testimonials", requireAdminApiToken, listTestimonials);
adminRoutes.post("/testimonials", requireAdminApiToken, createTestimonial);
adminRoutes.patch("/testimonials/:id", requireAdminApiToken, updateTestimonial);
adminRoutes.delete("/testimonials/:id", requireAdminApiToken, deleteTestimonial);

// Gallery
adminRoutes.get("/gallery", requireAdminApiToken, listGallery);
adminRoutes.post("/gallery", requireAdminApiToken, createGalleryItem);
adminRoutes.patch("/gallery/:id", requireAdminApiToken, updateGalleryItem);
adminRoutes.delete("/gallery/:id", requireAdminApiToken, deleteGalleryItem);

// Settings
adminRoutes.get("/settings", requireAdminApiToken, getSettings);
adminRoutes.put("/settings", requireAdminApiToken, updateSettings);

export default adminRoutes;
