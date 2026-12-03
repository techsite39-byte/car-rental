import { timingSafeEqual } from "node:crypto";
import ExcelJS from "exceljs";
import mongoose from "mongoose";
import FollowUp from "../models/FollowUp.js";
import FollowUpReport from "../models/FollowUpReport.js";

const REPORT_TYPES = ["daily", "weekly", "monthly"];
const LEAD_SOURCES = ["WhatsApp", "Instagram", "Mobile", "Referrals"];
const REPORT_FILE_BUCKET = "follow_up_report_files";
const EXCEL_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function authorizedAdminRequest(req) {
  const expected = process.env.ADMIN_API_TOKEN?.trim();
  const provided = (req.get("x-admin-api-token") || req.get("x-admin-api-key") || "").trim();
  if (!expected) return false;
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(provided);
  return expectedBuffer.length === providedBuffer.length &&
    timingSafeEqual(expectedBuffer, providedBuffer);
}

function parseCalendarDate(value, format) {
  if (typeof value !== "string" || !format.test(value)) return null;
  const date = new Date(`${value}${value.length === 7 ? "-01" : ""}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  const expected = value.length === 7
    ? date.toISOString().slice(0, 7)
    : date.toISOString().slice(0, 10);
  return expected === value ? date : null;
}

function resolveReportPeriod(reportType, selectedDate) {
  if (!REPORT_TYPES.includes(reportType)) {
    throw new Error("Choose a daily, weekly, or monthly report.");
  }

  const selected = parseCalendarDate(
    selectedDate,
    reportType === "monthly" ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/,
  );
  if (!selected) {
    throw new Error(reportType === "monthly"
      ? "Report month must be a valid YYYY-MM value."
      : "Report date must be a valid YYYY-MM-DD value.");
  }

  const startDate = new Date(selected);
  const endExclusive = new Date(selected);
  if (reportType === "weekly") {
    const weekdayOffset = (selected.getUTCDay() + 6) % 7;
    startDate.setUTCDate(startDate.getUTCDate() - weekdayOffset);
    endExclusive.setTime(startDate.getTime());
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 7);
  } else if (reportType === "monthly") {
    startDate.setUTCDate(1);
    endExclusive.setUTCMonth(endExclusive.getUTCMonth() + 1, 1);
  } else {
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  }

  return {
    startDate,
    endExclusive,
    endDate: new Date(endExclusive.getTime() - 1),
  };
}

function summarizeFollowUpRecords(records, startDate, endExclusive) {
  const sourceTotals = Object.fromEntries(LEAD_SOURCES.map((source) => [source, 0]));
  const dailyTotals = new Map();

  for (let day = new Date(startDate); day < endExclusive; day.setUTCDate(day.getUTCDate() + 1)) {
    dailyTotals.set(day.toISOString().slice(0, 10), 0);
  }

  for (const record of records) {
    if (Object.hasOwn(sourceTotals, record.leadSource)) {
      sourceTotals[record.leadSource] += 1;
    }
    const date = new Date(record.followUpDate).toISOString().slice(0, 10);
    if (dailyTotals.has(date)) dailyTotals.set(date, dailyTotals.get(date) + 1);
  }

  return {
    totalFollowUps: records.length,
    sourceTotals,
    dailyBreakdown: [...dailyTotals].map(([date, total]) => ({ date, total })),
  };
}

function excelDate(value) {
  const date = new Date(value);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function buildReportWorkbook(reportType, period, reportData, records) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "EPICDRIVE Admin";
  workbook.created = new Date();

  const details = workbook.addWorksheet("Follow-up Records", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  details.columns = [
    { header: "S.No", key: "serialNumber", width: 10 },
    { header: "Customer Name", key: "customerName", width: 24 },
    { header: "Lead Source", key: "leadSource", width: 16 },
    { header: "Mobile Number", key: "mobileNumber", width: 20 },
    { header: "Customer Reply", key: "customerReply", width: 48 },
    { header: "Follow-up Date", key: "followUpDate", width: 18 },
    { header: "Notes", key: "notes", width: 36 },
    { header: "Created At", key: "createdAt", width: 20 },
    { header: "Last Updated", key: "updatedAt", width: 20 },
  ];
  for (const record of records) {
    details.addRow({
      serialNumber: record.serialNumber,
      customerName: record.customerName,
      leadSource: record.leadSource,
      mobileNumber: record.mobileNumber ?? "",
      customerReply: record.customerReply,
      followUpDate: excelDate(record.followUpDate),
      notes: record.notes ?? "",
      createdAt: excelDate(record.createdAt),
      updatedAt: excelDate(record.updatedAt),
    });
  }
  details.autoFilter = { from: "A1", to: "I1" };
  details.getRow(1).height = 28;
  details.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF273C38" } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  details.eachRow((row, rowNumber) => {
    if (rowNumber > 1) {
      row.height = 34;
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.alignment = { vertical: "top", wrapText: true };
        cell.border = { bottom: { style: "thin", color: { argb: "FFE0E5E3" } } };
        if (rowNumber % 2 === 0) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F7F6" } };
        }
      });
    }
  });
  [6, 8, 9].forEach((column) => {
    details.getColumn(column).numFmt = "dd-mm-yyyy";
  });

  const summary = workbook.addWorksheet("Summary Report");
  const reportLabel = `${reportType[0].toUpperCase()}${reportType.slice(1)} Report`;
  summary.addRows([
    ["Report Type", reportLabel],
    ["Reporting Period", `${period.startDate.toISOString().slice(0, 10)} to ${period.endDate.toISOString().slice(0, 10)}`],
    ["Generated At", new Date()],
    ["Total Follow-ups", reportData.totalFollowUps],
    [],
    ["Lead Source", "Total"],
    ...LEAD_SOURCES.map((source) => [source, reportData.sourceTotals[source]]),
  ]);
  summary.getCell("B3").numFmt = "dd-mm-yyyy hh:mm";
  summary.getRow(6).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF273C38" } };
  });

  if (reportType !== "daily") {
    const breakdownStart = 12;
    summary.getCell(`A${breakdownStart}`).value =
      reportType === "weekly" ? "Daily Breakdown" : "Date-wise Breakdown";
    summary.getRow(breakdownStart + 1).values = ["Date", "Follow-ups"];
    summary.getRow(breakdownStart + 1).eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF273C38" } };
    });
    reportData.dailyBreakdown.forEach(({ date, total }, index) => {
      const row = breakdownStart + 2 + index;
      summary.getCell(`A${row}`).value = excelDate(`${date}T00:00:00.000Z`);
      summary.getCell(`A${row}`).numFmt = "dd-mm-yyyy";
      summary.getCell(`B${row}`).value = total;
    });
  }
  summary.columns = [{ width: 29 }, { width: 30 }];
  return workbook;
}

function reportFileBucket() {
  if (!mongoose.connection.db) throw new Error("Database unavailable.");
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: REPORT_FILE_BUCKET,
  });
}

function uploadReportFile(bucket, id, fileName, buffer, metadata) {
  return new Promise((resolve, reject) => {
    const upload = bucket.openUploadStreamWithId(id, fileName, {
      contentType: EXCEL_MIME,
      metadata,
    });
    upload.once("error", reject);
    upload.once("finish", () => resolve());
    upload.end(buffer);
  });
}

async function reportRecordById(id) {
  if (!mongoose.isValidObjectId(id)) return null;
  return FollowUpReport.findById(id).lean();
}

function serializeReport(report, index) {
  return {
    id: String(report._id),
    serialNumber: index,
    reportName: report.reportName,
    reportType: report.reportType,
    startDate: report.startDate,
    endDate: report.endDate,
    totalFollowUps: report.totalFollowUps,
    whatsappCount: report.whatsappCount,
    instagramCount: report.instagramCount,
    mobileCount: report.mobileCount,
    referralCount: report.referralCount,
    reportData: report.reportData,
    fileName: report.fileName,
    generatedBy: report.generatedBy ? String(report.generatedBy) : null,
    generatedAt: report.generatedAt,
  };
}

async function listFollowUpReports(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: "Database unavailable." });

  const query = {};
  if (req.query.reportType && req.query.reportType !== "all") {
    if (!REPORT_TYPES.includes(req.query.reportType)) {
      return res.status(400).json({ error: "Choose a valid report type." });
    }
    query.reportType = req.query.reportType;
  }
  if (req.query.from || req.query.to) {
    query.startDate = {};
    let fromDate = null;
    let toDate = null;
    for (const [key, operator] of [["from", "$gte"], ["to", "$lte"]]) {
      if (!req.query[key]) continue;
      const value = parseCalendarDate(req.query[key], /^\d{4}-\d{2}-\d{2}$/);
      if (!value) return res.status(400).json({ error: "Report date filters must be valid dates." });
      if (key === "from") fromDate = value;
      else toDate = value;
      query.startDate[operator] = value;
    }
    if (fromDate && toDate && fromDate > toDate) {
      return res.status(400).json({ error: "Report start date cannot be after its end date." });
    }
  }
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const [reports, total] = await Promise.all([
    FollowUpReport.find(query)
      .sort({ generatedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    FollowUpReport.countDocuments(query),
  ]);
  return res.json({
    reports: reports.map((report, index) =>
      serializeReport(report, (page - 1) * limit + index + 1)),
    total,
    page,
    pages: Math.ceil(total / limit),
  });
}

async function createFollowUpReport(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: "Database unavailable." });

  let period;
  try {
    period = resolveReportPeriod(req.body?.reportType, req.body?.selectedDate);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const reportType = req.body.reportType;
  const records = await FollowUp.find({
    followUpDate: { $gte: period.startDate, $lte: period.endDate },
  }).sort({ followUpDate: 1, serialNumber: 1 }).lean();
  const reportData = summarizeFollowUpRecords(records, period.startDate, period.endExclusive);
  const workbook = buildReportWorkbook(reportType, period, reportData, records);
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const dateLabel = reportType === "monthly"
    ? period.startDate.toISOString().slice(0, 7)
    : period.startDate.toISOString().slice(0, 10);
  const reportLabel = `${reportType[0].toUpperCase()}${reportType.slice(1)} Report`;
  const fileName = `${reportType}-follow-ups-${dateLabel}.xlsx`;
  const reportId = new mongoose.Types.ObjectId();
  const bucket = reportFileBucket();

  try {
    await uploadReportFile(bucket, reportId, fileName, buffer, {
      reportType,
      startDate: period.startDate,
      endDate: period.endDate,
    });
    const report = await FollowUpReport.create({
      _id: reportId,
      reportName: `${reportLabel} - ${dateLabel}`,
      reportType,
      startDate: period.startDate,
      endDate: period.endDate,
      totalFollowUps: reportData.totalFollowUps,
      whatsappCount: reportData.sourceTotals.WhatsApp,
      instagramCount: reportData.sourceTotals.Instagram,
      mobileCount: reportData.sourceTotals.Mobile,
      referralCount: reportData.sourceTotals.Referrals,
      reportData,
      fileName,
      fileStoragePath: reportId.toString(),
      generatedBy: req.admin?.id ?? null,
    });
    return res.status(201).json({ report: serializeReport(report.toObject(), 1) });
  } catch (error) {
    try {
      await bucket.delete(reportId);
    } catch (cleanupError) {
      console.error("Unable to clean up an incomplete follow-up report file.", {
        reportId: reportId.toString(),
        error: cleanupError instanceof Error ? cleanupError.message : "Unknown error",
      });
    }
    throw error;
  }
}

async function getFollowUpReport(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: "Database unavailable." });
  const report = await reportRecordById(req.params.id);
  if (!report) return res.status(404).json({ error: "Follow-up report not found." });
  return res.json({ report: serializeReport(report, 1) });
}

async function downloadFollowUpReport(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: "Database unavailable." });
  const report = await reportRecordById(req.params.id);
  if (!report) return res.status(404).json({ error: "Follow-up report not found." });
  if (!mongoose.isValidObjectId(report.fileStoragePath)) {
    return res.status(500).json({ error: "Stored report file reference is invalid." });
  }

  const chunks = [];
  const download = reportFileBucket().openDownloadStream(
    new mongoose.Types.ObjectId(report.fileStoragePath),
  );
  for await (const chunk of download) chunks.push(chunk);
  const file = Buffer.concat(chunks);
  res.set({
    "Content-Type": EXCEL_MIME,
    "Content-Length": String(file.length),
    "Content-Disposition": `attachment; filename="${report.fileName}"`,
    "Cache-Control": "no-store",
  });
  return res.send(file);
}

async function deleteFollowUpReport(req, res) {
  if (!authorizedAdminRequest(req)) return res.status(401).json({ error: "Admin authorization required." });
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: "Database unavailable." });
  const report = await reportRecordById(req.params.id);
  if (!report) return res.status(404).json({ error: "Follow-up report not found." });
  if (mongoose.isValidObjectId(report.fileStoragePath)) {
    await reportFileBucket().delete(new mongoose.Types.ObjectId(report.fileStoragePath));
  }
  await FollowUpReport.deleteOne({ _id: report._id });
  return res.json({ deleted: true });
}

export {
  createFollowUpReport,
  deleteFollowUpReport,
  downloadFollowUpReport,
  getFollowUpReport,
  listFollowUpReports,
  buildReportWorkbook,
  resolveReportPeriod,
  summarizeFollowUpRecords,
};
