"use client";

import {
  CalendarDays,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

type LeadSource = "WhatsApp" | "Instagram" | "Mobile" | "Referrals";
type ReportType = "daily" | "weekly" | "monthly";

interface FollowUpRecord {
  id: string;
  serialNumber: number;
  customerName: string;
  leadSource: LeadSource;
  mobileNumber: string;
  customerReply: string;
  followUpDate: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

interface FollowUpReport {
  id: string;
  serialNumber: number;
  reportName: string;
  reportType: ReportType;
  startDate: string;
  endDate: string;
  totalFollowUps: number;
  whatsappCount: number;
  instagramCount: number;
  mobileCount: number;
  referralCount: number;
  reportData: {
    sourceTotals: Record<LeadSource, number>;
    dailyBreakdown: Array<{ date: string; total: number }>;
  };
  fileName: string;
  generatedBy: string | null;
  generatedAt: string;
}

interface FollowUpFilters {
  source: string;
  datePreset: string;
  search: string;
  fromDate: string;
  toDate: string;
}

interface FollowUpFormValue {
  customerName: string;
  leadSource: LeadSource;
  mobileNumber: string;
  customerReply: string;
  followUpDate: string;
  notes: string;
}

const sources: LeadSource[] = ["WhatsApp", "Instagram", "Mobile", "Referrals"];
const blankFilters: FollowUpFilters = {
  source: "all",
  datePreset: "all",
  search: "",
  fromDate: "",
  toDate: "",
};
function localDateInput(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getFilterBounds(filters: FollowUpFilters) {
  const today = new Date();
  let start: Date | null = null;
  let end: Date | null = null;
  if (filters.datePreset === "today") {
    start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  } else if (filters.datePreset === "yesterday") {
    start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  } else if (filters.datePreset === "week") {
    const weekdayOffset = (today.getDay() + 6) % 7;
    start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - weekdayOffset);
  } else if (filters.datePreset === "month") {
    start = new Date(today.getFullYear(), today.getMonth(), 1);
  } else if (filters.datePreset === "custom") {
    start = filters.fromDate ? new Date(`${filters.fromDate}T00:00:00`) : null;
    end = filters.toDate ? new Date(`${filters.toDate}T00:00:00`) : null;
    if (end) end.setDate(end.getDate() + 1);
  }
  if (start && !end && filters.datePreset !== "custom") {
    end = new Date(start);
    if (filters.datePreset === "month") end.setMonth(end.getMonth() + 1);
    else if (filters.datePreset === "week") end.setDate(end.getDate() + 7);
    else end.setDate(end.getDate() + 1);
  }
  return {
    from: start && !Number.isNaN(start.getTime()) ? start.toISOString() : "",
    to: end && !Number.isNaN(end.getTime()) ? end.toISOString() : "",
  };
}

function dateOnly(value?: string | null) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

function formatDate(value?: string | Date | null) {
  if (!value) return "-";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function newFormValue(): FollowUpFormValue {
  return {
    customerName: "",
    leadSource: "WhatsApp",
    mobileNumber: "",
    customerReply: "",
    followUpDate: localDateInput(),
    notes: "",
  };
}

export function FollowUpsManagement() {
  const [records, setRecords] = useState<FollowUpRecord[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({ total: 0 });
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState(blankFilters);
  const [appliedFilters, setAppliedFilters] = useState(blankFilters);
  const [sortBy, setSortBy] = useState<"createdAt" | "followUpDate">("createdAt");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FollowUpRecord | null>(null);
  const [formValue, setFormValue] = useState<FollowUpFormValue>(newFormValue);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const [expandedReply, setExpandedReply] = useState("");
  const [reportType, setReportType] = useState<ReportType>("daily");
  const [reportDate, setReportDate] = useState(localDateInput());
  const [reportMonth, setReportMonth] = useState(localDateInput().slice(0, 7));
  const [exporting, setExporting] = useState(false);
  const [reports, setReports] = useState<FollowUpReport[]>([]);
  const [reportTotal, setReportTotal] = useState(0);
  const [reportPages, setReportPages] = useState(0);
  const [reportPage, setReportPage] = useState(1);
  const [reportFilterType, setReportFilterType] = useState<"all" | ReportType>("all");
  const [reportFromDate, setReportFromDate] = useState("");
  const [reportToDate, setReportToDate] = useState("");
  const [reportRefresh, setReportRefresh] = useState(0);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState("");
  const [selectedReport, setSelectedReport] = useState<FollowUpReport | null>(null);
  const savingRef = useRef(false);
  const submissionIdRef = useRef<{ body: string; id: string } | null>(null);

  function markReportHistoryLoading() {
    setReportsLoading(true);
    setReportsError("");
  }

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(page),
      limit: "10",
      sortBy,
      sortDirection,
    });
    if (appliedFilters.source !== "all") params.set("source", appliedFilters.source);
    if (appliedFilters.search.trim()) params.set("search", appliedFilters.search.trim());
    const bounds = getFilterBounds(appliedFilters);
    if (bounds.from) params.set("from", bounds.from);
    if (bounds.to) params.set("to", bounds.to);

    setLoading(true);
    setError("");
    fetch(`/api/admin/follow-ups?${params}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error ?? "Unable to load follow-ups.");
        setRecords(Array.isArray(payload?.followUps) ? payload.followUps : []);
        setTotal(Number(payload?.total) || 0);
        setPages(Number(payload?.pages) || 0);
        if (payload?.stats) setStats({ total: payload.stats.total ?? 0, ...payload.stats.bySource });
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Unable to load follow-ups.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [appliedFilters, page, sortBy, sortDirection]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(reportPage),
      limit: "10",
    });
    if (reportFilterType !== "all") params.set("reportType", reportFilterType);
    if (reportFromDate) params.set("from", reportFromDate);
    if (reportToDate) params.set("to", reportToDate);

    fetch(`/api/admin/follow-up-reports?${params}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok) throw new Error(payload?.error ?? "Unable to load report history.");
        setReports(Array.isArray(payload?.reports) ? payload.reports : []);
        setReportTotal(Number(payload?.total) || 0);
        setReportPages(Number(payload?.pages) || 0);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setReportsError(cause instanceof Error ? cause.message : "Unable to load report history.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setReportsLoading(false);
      });
    return () => controller.abort();
  }, [reportPage, reportFilterType, reportFromDate, reportToDate, reportRefresh]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !savingRef.current) setModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  function openCreate() {
    setEditing(null);
    submissionIdRef.current = null;
    setFormValue(newFormValue());
    setModalOpen(true);
  }

  function openEdit(record: FollowUpRecord) {
    setEditing(record);
    setFormValue({
      customerName: record.customerName,
      leadSource: record.leadSource,
      mobileNumber: record.mobileNumber ?? "",
      customerReply: record.customerReply,
      followUpDate: dateOnly(record.followUpDate),
      notes: record.notes ?? "",
    });
    setModalOpen(true);
  }

  async function saveFollowUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const formBody = JSON.stringify(formValue);
      if (!editing && (!submissionIdRef.current || submissionIdRef.current.body !== formBody)) {
        submissionIdRef.current = { body: formBody, id: window.crypto.randomUUID() };
      }
      const requestBody = editing
        ? formBody
        : JSON.stringify({ ...formValue, submissionId: submissionIdRef.current?.id });
      const response = await fetch(
        editing ? `/api/admin/follow-ups/${encodeURIComponent(editing.id)}` : "/api/admin/follow-ups",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: requestBody,
        },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error ?? "Unable to save follow-up.");
      submissionIdRef.current = null;
      setModalOpen(false);
      setToast(editing ? "Follow-up updated." : "Follow-up saved.");
      setPage(1);
      setAppliedFilters((current) => ({ ...current }));
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : "Unable to save follow-up.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function deleteFollowUp(record: FollowUpRecord) {
    if (!window.confirm(`Delete the follow-up for ${record.customerName}? This cannot be undone.`)) return;
    try {
      const response = await fetch(`/api/admin/follow-ups/${encodeURIComponent(record.id)}`, { method: "DELETE" });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error ?? "Unable to delete follow-up.");
      setToast("Follow-up deleted.");
      setPage((current) => Math.min(current, Math.max(1, pages - (records.length === 1 ? 1 : 0))));
      setAppliedFilters((current) => ({ ...current }));
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : "Unable to delete follow-up.");
    }
  }

  async function downloadReport() {
    if (exporting) return;
    setExporting(true);
    try {
      const selectedDate = reportType === "monthly" ? reportMonth : reportDate;
      const response = await fetch("/api/admin/follow-up-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportType, selectedDate }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.report) {
        throw new Error(payload?.error ?? "Unable to create the Excel report.");
      }
      const report = payload.report as FollowUpReport;
      markReportHistoryLoading();
      setReportPage(1);
      setReportRefresh((current) => current + 1);
      await downloadStoredReport(report);
      setToast(`Saved and downloaded ${report.reportType} report.`);
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : "Unable to create the Excel report.");
    } finally {
      setExporting(false);
    }
  }

  async function downloadStoredReport(report: FollowUpReport) {
    const response = await fetch(
      `/api/admin/follow-up-reports/${encodeURIComponent(report.id)}/download`,
      { cache: "no-store" },
    );
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new Error(payload?.error ?? "Unable to download the stored Excel report.");
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = report.fileName;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function viewReport(report: FollowUpReport) {
    try {
      const response = await fetch(`/api/admin/follow-up-reports/${encodeURIComponent(report.id)}`, {
        cache: "no-store",
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.report) {
        throw new Error(payload?.error ?? "Unable to load report details.");
      }
      setSelectedReport(payload.report as FollowUpReport);
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : "Unable to load report details.");
    }
  }

  async function deleteReport(report: FollowUpReport) {
    if (!window.confirm(`Delete "${report.reportName}" and its stored Excel file? This cannot be undone.`)) return;
    try {
      const response = await fetch(`/api/admin/follow-up-reports/${encodeURIComponent(report.id)}`, {
        method: "DELETE",
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error ?? "Unable to delete report.");
      setToast("Report and stored Excel file deleted.");
      markReportHistoryLoading();
      if (reports.length === 1 && reportPage > 1) setReportPage((current) => current - 1);
      setReportRefresh((current) => current + 1);
    } catch (cause) {
      setToast(cause instanceof Error ? cause.message : "Unable to delete report.");
    }
  }

  const sourceTotal = (source: LeadSource) => stats[source] ?? 0;

  return (
    <div className="admin-workspace admin-followups">
      <div className="admin-followups__top">
        <div className="admin-page-intro">
          <div>
            <p className="admin-eyebrow">CUSTOMER RELATIONS</p>
            <h2>Follow-ups Management</h2>
            <p>Manage customer enquiries, communication channels, and follow-up history.</p>
          </div>
          <button className="admin-button admin-button--primary" onClick={openCreate} type="button">
            <Plus aria-hidden="true" size={17} /> Add New Follow-up
          </button>
        </div>
        <div className="admin-followups__export">
          <label className="admin-followups__export-type">
            <span className="visually-hidden">Report type</span>
            <select onChange={(event) => setReportType(event.target.value as ReportType)} value={reportType}>
              <option value="daily">Daily Report</option>
              <option value="weekly">Weekly Report</option>
              <option value="monthly">Monthly Report</option>
            </select>
            <ChevronDown aria-hidden="true" size={14} />
          </label>
          {reportType === "monthly" ? (
            <label className="admin-followups__period">
              <span className="visually-hidden">Report month</span>
              <input onChange={(event) => setReportMonth(event.target.value)} type="month" value={reportMonth} />
            </label>
          ) : (
            <label className="admin-followups__period">
              <span className="visually-hidden">{reportType === "daily" ? "Report date" : "Date in report week"}</span>
              <input onChange={(event) => setReportDate(event.target.value)} type="date" value={reportDate} />
            </label>
          )}
          <button className="admin-button admin-button--secondary" disabled={exporting} onClick={() => void downloadReport()} type="button">
            <Download aria-hidden="true" size={16} /> {exporting ? "Preparing..." : "Download Excel Report"}
          </button>
        </div>
      </div>

      <section aria-label="Follow-up totals" className="admin-stats-grid admin-followups__stats">
        <StatCard label="Total Follow-ups" value={loading ? "..." : stats.total ?? 0} icon={CalendarDays} />
        <StatCard label="WhatsApp Leads" value={loading ? "..." : sourceTotal("WhatsApp")} icon={MessageCircle} />
        <StatCard label="Instagram Leads" value={loading ? "..." : sourceTotal("Instagram")} icon={Camera} />
        <StatCard label="Mobile Leads" value={loading ? "..." : sourceTotal("Mobile")} icon={Phone} />
        <StatCard label="Referral Leads" value={loading ? "..." : sourceTotal("Referrals")} icon={UsersRound} />
      </section>

      <section className="admin-panel admin-followups__records">
        <div className="admin-panel__heading">
          <div>
            <p className="admin-eyebrow">FOLLOW-UP LOG</p>
            <h3>Customer records <span>{total}</span></h3>
          </div>
          <button
            aria-label={`Sort by ${sortBy === "createdAt" ? "follow-up date" : "record creation date"}`}
            className="admin-button admin-button--quiet"
            onClick={() => {
              if (sortBy === "createdAt") {
                setSortBy("followUpDate");
                setSortDirection("desc");
              } else {
                setSortDirection((direction) => direction === "desc" ? "asc" : "desc");
              }
            }}
            type="button"
          >
            <CalendarDays aria-hidden="true" size={15} />
            {sortBy === "createdAt" ? "Follow-up date" : `Follow-up date (${sortDirection === "desc" ? "newest" : "oldest"})`}
          </button>
        </div>
        <div className="admin-followups__filters">
          <label className="admin-search">
            <Search aria-hidden="true" size={16} />
            <span className="visually-hidden">Search customer, number, reply, or notes</span>
            <input
              onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  setPage(1);
                  setAppliedFilters({ ...filters });
                }
              }}
              placeholder="Search name, mobile, reply, or notes"
              value={filters.search}
            />
          </label>
          <label className="admin-select-label">
            <span className="visually-hidden">Lead source</span>
            <select onChange={(event) => setFilters((current) => ({ ...current, source: event.target.value }))} value={filters.source}>
              <option value="all">All Sources</option>
              {sources.map((source) => <option key={source} value={source}>{source}</option>)}
            </select>
          </label>
          <label className="admin-select-label">
            <span className="visually-hidden">Date filter</span>
            <select
              onChange={(event) => setFilters((current) => ({ ...current, datePreset: event.target.value }))}
              value={filters.datePreset}
            >
              <option value="all">All Dates</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
              <option value="custom">Custom Date Range</option>
            </select>
          </label>
          {filters.datePreset === "custom" ? (
            <div className="admin-followups__custom-dates">
              <label><span className="visually-hidden">From date</span><input aria-label="From date" onChange={(event) => setFilters((current) => ({ ...current, fromDate: event.target.value }))} type="date" value={filters.fromDate} /></label>
              <span>to</span>
              <label><span className="visually-hidden">To date</span><input aria-label="To date" min={filters.fromDate} onChange={(event) => setFilters((current) => ({ ...current, toDate: event.target.value }))} type="date" value={filters.toDate} /></label>
            </div>
          ) : null}
          <div className="admin-followups__filter-actions">
            <button className="admin-button admin-button--primary" onClick={() => { setPage(1); setAppliedFilters({ ...filters }); }} type="button">Apply Filters</button>
            <button className="admin-button admin-button--quiet" onClick={() => { setFilters({ ...blankFilters }); setAppliedFilters({ ...blankFilters }); setPage(1); }} type="button">Reset</button>
          </div>
        </div>

        {error ? <p className="admin-error" role="alert">{error}</p> : null}
        {loading ? (
          <div aria-label="Loading follow-ups" className="admin-followups__skeletons" role="status">
            {Array.from({ length: 5 }, (_, index) => <div className="admin-followups__skeleton" key={index} />)}
          </div>
        ) : records.length ? (
          <>
            <div className="admin-table-wrap admin-followups__table-wrap">
              <table className="admin-table admin-followups__table">
                <thead><tr>
                  <th>S.No</th><th>Customer</th><th>Lead Source</th><th>Mobile Number</th><th>Customer Reply</th><th>Follow-up Date</th><th>Created At</th><th>Actions</th>
                </tr></thead>
                <tbody>{records.map((record) => (
                  <tr key={record.id}>
                    <td>{record.serialNumber}</td>
                    <td><strong>{record.customerName}</strong></td>
                    <td><SourceBadge source={record.leadSource} /></td>
                    <td>{record.mobileNumber ? <a className="admin-followups__phone" href={`tel:${record.mobileNumber}`}>{record.mobileNumber}</a> : <span className="admin-followups__phone">-</span>}</td>
                    <td className="admin-followups__reply">
                      <span className={expandedReply === record.id ? "is-expanded" : ""}>{record.customerReply}</span>
                      {record.customerReply.length > 92 ? <button onClick={() => setExpandedReply((value) => value === record.id ? "" : record.id)} type="button">{expandedReply === record.id ? "View less" : "View more"}</button> : null}
                    </td>
                    <td>{formatDate(record.followUpDate)}</td>
                    <td>{formatDateTime(record.createdAt)}</td>
                    <td><RecordActions onDelete={() => void deleteFollowUp(record)} onEdit={() => openEdit(record)} /></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="admin-followups__mobile-list">
              {records.map((record) => (
                <article className="admin-followups__mobile-record" key={record.id}>
                  <div className="admin-followups__mobile-heading"><div><strong>{record.customerName}</strong><span>#{record.serialNumber} | {formatDate(record.followUpDate)}</span></div><SourceBadge source={record.leadSource} /></div>
                  {record.mobileNumber ? <a className="admin-followups__phone" href={`tel:${record.mobileNumber}`}>{record.mobileNumber}</a> : <span className="admin-followups__phone">-</span>}
                  <p className={expandedReply === record.id ? "is-expanded" : ""}>{record.customerReply}</p>
                  {record.customerReply.length > 92 ? <button className="admin-followups__view-more" onClick={() => setExpandedReply((value) => value === record.id ? "" : record.id)} type="button">{expandedReply === record.id ? "View less" : "View more"}</button> : null}
                  <div className="admin-followups__mobile-meta"><RecordActions onDelete={() => void deleteFollowUp(record)} onEdit={() => openEdit(record)} /></div>
                </article>
              ))}
            </div>
            <div className="admin-followups__pagination">
              <span>Showing {(page - 1) * 10 + 1} to {Math.min(page * 10, total)} of {total}</span>
              <div>
                <button aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} type="button"><ChevronLeft size={17} /></button>
                <span>Page {page} of {Math.max(pages, 1)}</span>
                <button aria-label="Next page" disabled={page >= pages} onClick={() => setPage((current) => current + 1)} type="button"><ChevronRight size={17} /></button>
              </div>
            </div>
          </>
        ) : (
          <div className="admin-followups__empty"><span><CalendarDays aria-hidden="true" size={21} /></span><strong>No follow-ups found</strong><p>{total ? "Try adjusting your filters." : "Add a customer follow-up to start building your log."}</p>{!total ? <button className="admin-button admin-button--secondary" onClick={openCreate} type="button"><Plus size={16} /> Add New Follow-up</button> : null}</div>
        )}
      </section>

      <section className="admin-panel admin-followups__records">
        <div className="admin-panel__heading">
          <div>
            <p className="admin-eyebrow">STORED REPORTS</p>
            <h3>Report history <span>{reportTotal}</span></h3>
          </div>
        </div>
        <div className="admin-followups__filters">
          <label className="admin-select-label">
            <span className="visually-hidden">Report type filter</span>
            <select
              onChange={(event) => {
                markReportHistoryLoading();
                setReportPage(1);
                setReportFilterType(event.target.value as "all" | ReportType);
              }}
              value={reportFilterType}
            >
              <option value="all">All Report Types</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </label>
          <label className="admin-followups__period">
            <span className="visually-hidden">Reports from date</span>
            <input
              aria-label="Reports from date"
              onChange={(event) => {
                markReportHistoryLoading();
                setReportPage(1);
                setReportFromDate(event.target.value);
              }}
              type="date"
              value={reportFromDate}
            />
          </label>
          <label className="admin-followups__period">
            <span className="visually-hidden">Reports to date</span>
            <input
              aria-label="Reports to date"
              min={reportFromDate}
              onChange={(event) => {
                markReportHistoryLoading();
                setReportPage(1);
                setReportToDate(event.target.value);
              }}
              type="date"
              value={reportToDate}
            />
          </label>
        </div>
        {reportsError ? <p className="admin-error" role="alert">{reportsError}</p> : null}
        {reportsLoading ? (
          <div aria-label="Loading report history" className="admin-followups__skeletons" role="status">
            {Array.from({ length: 3 }, (_, index) => <div className="admin-followups__skeleton" key={index} />)}
          </div>
        ) : reports.length ? (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>S.No</th>
                    <th>Report Name</th>
                    <th>Report Type</th>
                    <th>Period</th>
                    <th>Total Follow-ups</th>
                    <th>Generated By</th>
                    <th>Generated At</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((report) => (
                    <tr key={report.id}>
                      <td>{report.serialNumber}</td>
                      <td><strong>{report.reportName}</strong></td>
                      <td>{report.reportType[0].toUpperCase() + report.reportType.slice(1)}</td>
                      <td>{formatDate(report.startDate)} – {formatDate(report.endDate)}</td>
                      <td>{report.totalFollowUps}</td>
                      <td>{report.generatedBy ?? "Admin"}</td>
                      <td>{formatDateTime(report.generatedAt)}</td>
                      <td>
                        <span className="admin-followups__actions">
                          <button
                            aria-label={`View ${report.reportName}`}
                            className="admin-icon-button"
                            onClick={() => void viewReport(report)}
                            title="View report details"
                            type="button"
                          ><Eye aria-hidden="true" size={15} /></button>
                          <button
                            aria-label={`Download ${report.reportName}`}
                            className="admin-icon-button"
                            onClick={() => void downloadStoredReport(report).catch((cause: unknown) => {
                              setToast(cause instanceof Error ? cause.message : "Unable to download stored report.");
                            })}
                            title="Download stored Excel report"
                            type="button"
                          ><Download aria-hidden="true" size={15} /></button>
                          <button
                            aria-label={`Delete ${report.reportName}`}
                            className="admin-icon-button admin-delete-button"
                            onClick={() => void deleteReport(report)}
                            title="Delete report"
                            type="button"
                          ><Trash2 aria-hidden="true" size={15} /></button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="admin-followups__pagination">
              <span>Showing {(reportPage - 1) * 10 + 1} to {Math.min(reportPage * 10, reportTotal)} of {reportTotal}</span>
              <div>
                <button aria-label="Previous report page" disabled={reportPage <= 1} onClick={() => { markReportHistoryLoading(); setReportPage((current) => current - 1); }} type="button"><ChevronLeft size={17} /></button>
                <span>Page {reportPage} of {Math.max(reportPages, 1)}</span>
                <button aria-label="Next report page" disabled={reportPage >= reportPages} onClick={() => { markReportHistoryLoading(); setReportPage((current) => current + 1); }} type="button"><ChevronRight size={17} /></button>
              </div>
            </div>
          </>
        ) : (
          <div className="admin-followups__empty">
            <span><CalendarDays aria-hidden="true" size={21} /></span>
            <strong>No stored reports found</strong>
            <p>Generated daily, weekly, and monthly reports will appear here.</p>
          </div>
        )}
      </section>

      {modalOpen ? (
        <div className="admin-modal-backdrop admin-followups__backdrop" onClick={() => { if (!saving) setModalOpen(false); }} role="presentation">
          <section aria-labelledby="followup-form-title" aria-modal="true" className="admin-modal-card admin-followups__modal" onClick={(event) => event.stopPropagation()} role="dialog">
            <div className="admin-modal-header">
              <div><p className="admin-eyebrow">{editing ? `RECORD #${editing.serialNumber}` : "CUSTOMER RELATIONS"}</p><h3 id="followup-form-title">{editing ? "Edit Follow-up" : "Add New Follow-up"}</h3></div>
              <button aria-label="Close form" className="admin-icon-button" disabled={saving} onClick={() => setModalOpen(false)} type="button"><X size={18} /></button>
            </div>
            <form className="admin-followups__form" onSubmit={saveFollowUp}>
              <label className="admin-field"><span>Serial Number</span><input disabled value={editing ? String(editing.serialNumber) : "Assigned when saved"} /></label>
              <label className="admin-field"><span>Lead Source <em>*</em></span><select onChange={(event) => setFormValue((current) => ({ ...current, leadSource: event.target.value as LeadSource }))} required value={formValue.leadSource}>{sources.map((source) => <option key={source}>{source}</option>)}</select></label>
              <label className="admin-field"><span>Customer Name <em>*</em></span><input autoComplete="name" maxLength={120} onChange={(event) => setFormValue((current) => ({ ...current, customerName: event.target.value }))} required value={formValue.customerName} /></label>
              <label className="admin-field"><span>Mobile Number</span><input autoComplete="tel" maxLength={24} onChange={(event) => setFormValue((current) => ({ ...current, mobileNumber: event.target.value }))} pattern="(?=(?:[^0-9]*[0-9]){7,15}[^0-9]*$)[+]?[0-9 ()-]{7,24}" title="Enter a valid phone number with 7 to 15 digits." type="tel" value={formValue.mobileNumber} /></label>
              <label className="admin-field admin-followups__field--wide"><span>Customer Reply <em>*</em></span><textarea maxLength={3000} onChange={(event) => setFormValue((current) => ({ ...current, customerReply: event.target.value }))} required rows={3} value={formValue.customerReply} /></label>
              <label className="admin-field"><span>Follow-up Date <em>*</em></span><input onChange={(event) => setFormValue((current) => ({ ...current, followUpDate: event.target.value }))} required type="date" value={formValue.followUpDate} /></label>
              <label className="admin-field admin-followups__field--wide"><span>Notes</span><textarea maxLength={3000} onChange={(event) => setFormValue((current) => ({ ...current, notes: event.target.value }))} rows={2} value={formValue.notes} /></label>
              <div className="admin-form-actions admin-followups__form-actions">
                <button className="admin-button admin-button--secondary" disabled={saving} onClick={() => setModalOpen(false)} type="button">Cancel</button>
                <button className="admin-button admin-button--primary" disabled={saving} type="submit">{saving ? "Saving..." : "Save Follow-up"}</button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
      {selectedReport ? (
        <div className="admin-modal-backdrop admin-followups__backdrop" onClick={() => setSelectedReport(null)} role="presentation">
          <section
            aria-labelledby="followup-report-title"
            aria-modal="true"
            className="admin-modal-card admin-followups__modal"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="admin-modal-header">
              <div>
                <p className="admin-eyebrow">STORED REPORT</p>
                <h3 id="followup-report-title">{selectedReport.reportName}</h3>
              </div>
              <button aria-label="Close report details" className="admin-icon-button" onClick={() => setSelectedReport(null)} type="button"><X size={18} /></button>
            </div>
            <div className="admin-followups__report-details">
              <p><strong>Type:</strong> {selectedReport.reportType[0].toUpperCase() + selectedReport.reportType.slice(1)}</p>
              <p><strong>Period:</strong> {formatDate(selectedReport.startDate)} – {formatDate(selectedReport.endDate)}</p>
              <p><strong>Total follow-ups:</strong> {selectedReport.totalFollowUps}</p>
              <p><strong>Generated:</strong> {formatDateTime(selectedReport.generatedAt)}</p>
              <h4>Lead source totals</h4>
              <ul>
                {sources.map((source) => <li key={source}>{source}: {selectedReport.reportData.sourceTotals[source]}</li>)}
              </ul>
              {selectedReport.reportType !== "daily" ? (
                <>
                  <h4>Date-wise breakdown</h4>
                  <ul>
                    {selectedReport.reportData.dailyBreakdown.map((item) => (
                      <li key={item.date}>{formatDate(item.date)}: {item.total}</li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
            <div className="admin-form-actions admin-followups__form-actions">
              <button className="admin-button admin-button--secondary" onClick={() => setSelectedReport(null)} type="button">Close</button>
              <button className="admin-button admin-button--primary" onClick={() => void downloadStoredReport(selectedReport).catch((cause: unknown) => setToast(cause instanceof Error ? cause.message : "Unable to download stored report."))} type="button"><Download size={16} /> Download Excel</button>
            </div>
          </section>
        </div>
      ) : null}
      {toast ? <div className="admin-followups__toast" role="status">{toast}</div> : null}
    </div>
  );
}

function StatCard({ label, value, icon: Icon }: { label: string; value: number | string; icon: typeof CalendarDays }) {
  return <article className="admin-stat-card"><div className="admin-stat-card__top"><span>{label}</span><Icon aria-hidden="true" size={18} /></div><strong>{value}</strong><small>All recorded follow-ups</small></article>;
}

function SourceBadge({ source }: { source: LeadSource }) {
  return <span className={`admin-followups__source admin-followups__source--${source.toLowerCase()}`}>{source}</span>;
}

function RecordActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return <span className="admin-followups__actions"><button aria-label="Edit follow-up" className="admin-icon-button" onClick={onEdit} title="Edit follow-up" type="button"><Pencil aria-hidden="true" size={15} /></button><button aria-label="Delete follow-up" className="admin-icon-button admin-delete-button" onClick={onDelete} title="Delete follow-up" type="button"><Trash2 aria-hidden="true" size={15} /></button></span>;
}