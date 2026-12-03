import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { test } from "node:test";
import {
  buildReportWorkbook,
  resolveReportPeriod,
  summarizeFollowUpRecords,
} from "../src/controllers/followUpReportController.js";
import FollowUp from "../src/models/FollowUp.js";
import FollowUpReport from "../src/models/FollowUpReport.js";

test("resolves daily, Monday-starting weekly, and monthly report periods", () => {
  const daily = resolveReportPeriod("daily", "2026-12-03");
  assert.equal(daily.startDate.toISOString(), "2026-12-03T00:00:00.000Z");
  assert.equal(daily.endDate.toISOString(), "2026-12-03T23:59:59.999Z");

  const weekly = resolveReportPeriod("weekly", "2026-12-03");
  assert.equal(weekly.startDate.toISOString(), "2026-11-30T00:00:00.000Z");
  assert.equal(weekly.endDate.toISOString(), "2026-12-06T23:59:59.999Z");

  const monthly = resolveReportPeriod("monthly", "2026-02");
  assert.equal(monthly.startDate.toISOString(), "2026-02-01T00:00:00.000Z");
  assert.equal(monthly.endDate.toISOString(), "2026-02-28T23:59:59.999Z");
  assert.throws(() => resolveReportPeriod("daily", "2026-02-30"), /valid YYYY-MM-DD/);
});

test("summarizes database records by lead source and UTC date", () => {
  const period = resolveReportPeriod("weekly", "2026-12-03");
  const records = [
    { leadSource: "WhatsApp", followUpDate: new Date("2026-11-30T08:00:00.000Z") },
    { leadSource: "WhatsApp", followUpDate: new Date("2026-12-02T08:00:00.000Z") },
    { leadSource: "Instagram", followUpDate: new Date("2026-12-02T12:00:00.000Z") },
    { leadSource: "Mobile", followUpDate: new Date("2026-12-06T23:30:00.000Z") },
  ];
  const summary = summarizeFollowUpRecords(records, period.startDate, period.endExclusive);

  assert.equal(summary.totalFollowUps, 4);
  assert.deepEqual(summary.sourceTotals, {
    WhatsApp: 2,
    Instagram: 1,
    Mobile: 1,
    Referrals: 0,
  });
  assert.equal(summary.dailyBreakdown.length, 7);
  assert.deepEqual(summary.dailyBreakdown[2], { date: "2026-12-02", total: 2 });
});

test("creates a valid workbook with database-backed details and breakdowns", async () => {
  const period = resolveReportPeriod("weekly", "2026-12-03");
  const records = [{
    serialNumber: 8,
    customerName: "Alex Example",
    leadSource: "WhatsApp",
    mobileNumber: "",
    customerReply: "Asked about a vehicle.",
    followUpDate: new Date("2026-12-02T00:00:00.000Z"),
    notes: "",
    createdAt: new Date("2026-12-02T00:00:00.000Z"),
    updatedAt: new Date("2026-12-02T00:00:00.000Z"),
  }];
  const summary = summarizeFollowUpRecords(records, period.startDate, period.endExclusive);
  const workbook = buildReportWorkbook("weekly", period, summary, records);
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const loaded = new ExcelJS.Workbook();
  await loaded.xlsx.load(buffer);

  assert.ok(buffer.length > 0);
  assert.equal(loaded.worksheets[0].columnCount, 9);
  assert.equal(loaded.worksheets[0].getCell("A2").value, 8);
  assert.equal(loaded.worksheets[1].getCell("B4").value, 1);
  assert.equal(loaded.worksheets[1].getCell("A12").value, "Daily Breakdown");
});

test("uses the requested MongoDB collections and permits optional follow-up values", async () => {
  const followUp = new FollowUp({
    serialNumber: 1,
    customerName: "Alex Example",
    leadSource: "WhatsApp",
    customerReply: "Asked about a vehicle.",
    followUpDate: "2026-12-03",
    mobileNumber: "",
    notes: "",
  });
  const report = new FollowUpReport({
    reportName: "Daily Report - 2026-12-03",
    reportType: "daily",
    startDate: "2026-12-03",
    endDate: "2026-12-03",
    totalFollowUps: 0,
    whatsappCount: 0,
    instagramCount: 0,
    mobileCount: 0,
    referralCount: 0,
    reportData: { sourceTotals: {}, dailyBreakdown: [] },
    fileName: "daily-follow-ups-2026-12-03.xlsx",
    fileStoragePath: "507f1f77bcf86cd799439011",
  });

  assert.equal(FollowUp.collection.collectionName, "follow_ups");
  assert.equal(FollowUpReport.collection.collectionName, "follow_up_reports");
  await assert.doesNotReject(followUp.validate());
  await assert.doesNotReject(report.validate());
});
