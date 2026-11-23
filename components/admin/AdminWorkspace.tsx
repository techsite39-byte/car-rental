"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Calendar,
  CarFront,
  Check,
  CheckCheck,
  CircleDollarSign,
  Clock,
  Edit,
  Eye,
  Mail,
  MessageSquare,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import { siteConfig } from "@/data/site";
import {
  vehicles as seedVehicles,
  vehicleCategoryLabels,
  type Vehicle,
  type VehicleCategory,
} from "@/data/vehicles";
import {
  DEFAULT_SOCIAL_PLATFORMS,
  SETTINGS_STORAGE_KEY,
  SETTINGS_CHANGE_EVENT,
  type SocialPlatformConfig,
} from "@/lib/admin-data";
import { notifyFleetChange, useFleetCollection } from "@/lib/use-fleet-collection";
import { formatINR } from "@/lib/currency";

type WorkspacePage =
  | "overview"
  | "fleet"
  | "vehicle-form"
  | "bookings"
  | "customers"
  | "deals"
  | "enquiries"
  | "testimonials"
  | "gallery"
  | "settings";

const categoryLabels = vehicleCategoryLabels;

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
});

function displayDate(iso?: string) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : dateFormatter.format(d);
  } catch {
    return iso;
  }
}

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/--+/g, "-")
    .trim();
}

interface VehicleFormValue {
  brand: string;
  model: string;
  name: string;
  slug: string;
  category: VehicleCategory;
  pricePerDay: string;
  seats: string;
  horsepower: string;
  acceleration: string;
  transmission: string;
  fuelType: string;
  registrationNumber: string;
  description: string;
  image: string;
  available: boolean;
  featured: boolean;
  showInFleet: boolean;
}

const emptyVehicle: VehicleFormValue = {
  brand: "",
  model: "",
  name: "",
  slug: "",
  category: "sedan",
  pricePerDay: "",
  seats: "5",
  horsepower: "",
  acceleration: "",
  transmission: "",
  fuelType: "Petrol",
  registrationNumber: "",
  description: "",
  image: "",
  available: true,
  featured: false,
  showInFleet: true,
};

function vehicleToForm(vehicle: Vehicle): VehicleFormValue {
  return {
    brand: vehicle.brand,
    model: vehicle.model,
    name: vehicle.name,
    slug: vehicle.slug,
    category: vehicle.category,
    pricePerDay: String(vehicle.pricePerDay),
    seats: String(vehicle.seats),
    horsepower: vehicle.horsepower ? String(vehicle.horsepower) : "",
    acceleration: vehicle.acceleration ? String(vehicle.acceleration) : "",
    transmission: vehicle.transmission ?? "",
    fuelType: vehicle.fuelType,
    registrationNumber: (vehicle as { registrationNumber?: string }).registrationNumber ?? "",
    description: vehicle.description,
    image: vehicle.image,
    available: vehicle.available,
    featured: Boolean(vehicle.featured),
    showInFleet: vehicle.showInFleet !== false,
  };
}

function PageIntro({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="admin-page-intro">
      <div>
        <p className="admin-eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}

function DataNotice({ children }: { children: ReactNode }) {
  return <p className="admin-data-notice">{children}</p>;
}

function ErrorNotice({ children }: { children: ReactNode }) {
  return (
    <p className="admin-error" role="alert">
      {children}
    </p>
  );
}

function VehicleImage({
  vehicle,
  className = "",
}: {
  vehicle: Vehicle;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src =
    failed || !vehicle.image
      ? "/images/vehicles/vehicle-photo-unavailable.svg"
      : vehicle.image;
  return (
    <div className={`admin-vehicle-image ${className}`}>
      <Image
        alt={`${vehicle.brand} ${vehicle.name}`}
        height={72}
        onError={() => {
          if (!failed) setFailed(true);
        }}
        src={src}
        unoptimized
        width={112}
      />
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  detail,
}: {
  label: string;
  value: number | string;
  icon: typeof CarFront;
  detail: string;
}) {
  return (
    <article className="admin-stat-card">
      <div className="admin-stat-card__top">
        <span>{label}</span>
        <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function StatusBadge({ status }: { status: string }) {
  return <span className={`admin-status admin-status--${status}`}>{status.replace("-", " ")}</span>;
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="admin-empty-state">
      <span>
        <Search size={19} />
      </span>
      <strong>{title}</strong>
      <p>{detail}</p>
    </div>
  );
}

function Field({
  label,
  required,
  children,
  className = "",
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`admin-field ${className}`}>
      <span>
        {label}
        {required ? <em> *</em> : null}
      </span>
      {children}
    </label>
  );
}

export function AdminWorkspace({ page }: { page: WorkspacePage }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    items: vehicles,
    error: vehiclesError,
    loading: vehiclesLoading,
  } = useFleetCollection([], { includeHidden: true });

  const content = (() => {
    switch (page) {
      case "overview":
        return <Overview vehicles={vehicles} vehiclesError={vehiclesError} vehiclesLoading={vehiclesLoading} />;
      case "fleet":
        return (
          <FleetManagement
            error={vehiclesError}
            loading={vehiclesLoading}
            onDelete={(vehicle) => {
              if (window.confirm(`Delete ${vehicle.brand} ${vehicle.name} from the fleet?`)) {
                void fetch(`/api/fleet/${encodeURIComponent(vehicle.id)}`, {
                  method: "DELETE",
                })
                  .then(async (response) => {
                    const result = await response.json().catch(() => null);
                    if (!response.ok) {
                      throw new Error(result?.error ?? "Unable to delete the vehicle.");
                    }
                    notifyFleetChange();
                  })
                  .catch((cause: unknown) => {
                    window.alert(cause instanceof Error ? cause.message : "Unable to delete the vehicle.");
                  });
              }
            }}
            vehicles={vehicles}
          />
        );
      case "vehicle-form": {
        const id = pathname.endsWith("/new")
          ? ""
          : decodeURIComponent(pathname.split("/").at(-2) ?? "");
        const editVehicle = vehicles.find((vehicle) => vehicle.id === id);
        return (
          <VehicleForm
            error={vehiclesError}
            key={`${pathname}:${editVehicle?.slug ?? "pending"}:${vehiclesLoading ? "loading" : "ready"}`}
            pathname={pathname}
            router={router}
            vehicles={vehicles}
            vehiclesLoading={vehiclesLoading}
          />
        );
      }
      case "bookings":
        return <BookingsManagement />;
      case "customers":
        return <CustomersManagement />;
      case "deals":
        return <DealsManagement />;
      case "enquiries":
        return <EnquiriesManagement />;
      case "testimonials":
        return <TestimonialsManagement />;
      case "gallery":
        return <GalleryManagement />;
      case "settings":
        return <SettingsManagement />;
    }
  })();

  return <div className="admin-workspace">{content}</div>;
}

// =============================================================================
// SECTION 1: OVERVIEW DASHBOARD
// =============================================================================
interface OverviewData {
  metrics: {
    totalVehicles: number;
    availableVehicles: number;
    unpublishedVehicles: number;
    totalBookings: number;
    pendingBookings: number;
    confirmedBookings: number;
    completedBookings: number;
    cancelledBookings: number;
    totalCustomers: number;
    verifiedRevenue: number;
    newEnquiries: number;
  };
  recentBookings: Array<{
    _id: string;
    bookingReference: string;
    customerName: string;
    customerPhone?: string;
    vehicleName: string;
    pickupDateTime: string;
    totalAmount: number;
    status: string;
    paymentStatus: string;
    createdAt: string;
  }>;
  recentCustomers: Array<{
    _id: string;
    name: string;
    email: string;
    phone?: string;
    status: string;
    createdAt: string;
  }>;
  monthlyTrends: Array<{
    label: string;
    bookings: number;
    revenue: number;
  }>;
}

function Overview({
  vehicles,
  vehiclesError,
  vehiclesLoading,
}: {
  vehicles: Vehicle[];
  vehiclesError: string;
  vehiclesLoading: boolean;
}) {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/admin/overview", { cache: "no-store" })
      .then(async (res) => {
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Unable to load overview data.");
        if (active) {
          setData(payload);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load overview data.");
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const publicVehicles = vehicles.filter(({ showInFleet }) => showInFleet !== false);
  const availableVehicles = publicVehicles.filter(({ available }) => available);

  const m = data?.metrics;

  return (
    <>
      <PageIntro
        action={
          <span className="admin-date-chip">
            <Check aria-hidden="true" size={15} />
            Live MongoDB Data
          </span>
        }
        description="A live, real-time snapshot of your fleet, verified revenue, bookings, customers, and enquiries."
        eyebrow="YOUR BUSINESS AT A GLANCE"
        title="Admin Overview"
      />

      {error ? <ErrorNotice>{error}</ErrorNotice> : null}

      <div className="admin-stats-grid">
        <StatCard
          detail="Total vehicles registered"
          icon={CarFront}
          label="Total Vehicles"
          value={loading ? "…" : m?.totalVehicles ?? vehicles.length}
        />
        <StatCard
          detail="Ready for rental"
          icon={Check}
          label="Available Fleet"
          value={loading ? "…" : m?.availableVehicles ?? availableVehicles.length}
        />
        <StatCard
          detail="All time bookings"
          icon={Calendar}
          label="Total Bookings"
          value={loading ? "…" : m?.totalBookings ?? 0}
        />
        <StatCard
          detail="Awaiting review"
          icon={Clock}
          label="Pending Bookings"
          value={loading ? "…" : m?.pendingBookings ?? 0}
        />
        <StatCard
          detail="Active confirmed trips"
          icon={CheckCheck}
          label="Confirmed"
          value={loading ? "…" : m?.confirmedBookings ?? 0}
        />
        <StatCard
          detail="Completed journeys"
          icon={ShieldCheck}
          label="Completed"
          value={loading ? "…" : m?.completedBookings ?? 0}
        />
        <StatCard
          detail="Registered clients"
          icon={UsersRound}
          label="Total Customers"
          value={loading ? "…" : m?.totalCustomers ?? 0}
        />
        <StatCard
          detail="Verified gateway payments"
          icon={CircleDollarSign}
          label="Verified Revenue"
          value={loading ? "…" : formatINR(m?.verifiedRevenue ?? 0)}
        />
        <StatCard
          detail="Awaiting response"
          icon={MessageSquare}
          label="New Enquiries"
          value={loading ? "…" : m?.newEnquiries ?? 0}
        />
      </div>

      <div className="admin-quick-actions">
        <Link href="/admin/fleet/new">
          <span className="admin-quick-actions__icon">
            <Plus size={17} />
          </span>
          <span>
            <strong>Add a vehicle</strong>
            <small>Grow your fleet</small>
          </span>
          <ArrowUpRight aria-hidden="true" size={17} />
        </Link>
        <Link href="/admin/bookings">
          <span className="admin-quick-actions__icon">
            <Calendar size={17} />
          </span>
          <span>
            <strong>Manage bookings</strong>
            <small>Review customer journeys</small>
          </span>
          <ArrowUpRight aria-hidden="true" size={17} />
        </Link>
        <Link href="/admin/customers">
          <span className="admin-quick-actions__icon">
            <UsersRound size={17} />
          </span>
          <span>
            <strong>View customers</strong>
            <small>Client profiles &amp; history</small>
          </span>
          <ArrowUpRight aria-hidden="true" size={17} />
        </Link>
        <Link href="/admin/enquiries">
          <span className="admin-quick-actions__icon">
            <Mail size={17} />
          </span>
          <span>
            <strong>Contact enquiries</strong>
            <small>New customer inquiries</small>
          </span>
          <ArrowUpRight aria-hidden="true" size={17} />
        </Link>
      </div>

      {/* Monthly Booking and Revenue Chart */}
      {data?.monthlyTrends && data.monthlyTrends.length > 0 ? (
        <section className="admin-panel">
          <div className="admin-panel__heading">
            <div>
              <p className="admin-eyebrow">ANALYTICS</p>
              <h3>Booking &amp; Revenue Trends</h3>
            </div>
            <span className="admin-date-chip">Last 6 Months</span>
          </div>

          <div className="admin-analytics-chart">
            <div className="admin-chart-bars">
              {data.monthlyTrends.map((trend) => {
                const maxBookings = Math.max(
                  1,
                  ...data.monthlyTrends.map((t) => t.bookings),
                );
                const heightPct = Math.max(
                  8,
                  Math.round((trend.bookings / maxBookings) * 100),
                );
                return (
                  <div className="admin-chart-col" key={trend.label}>
                    <span style={{ fontSize: "0.62rem", fontWeight: 600 }}>
                      {trend.bookings}
                    </span>
                    <div
                      className="admin-chart-bar-visual"
                      style={{ height: `${heightPct}%` }}
                      title={`${trend.bookings} bookings (${formatINR(trend.revenue)})`}
                    />
                    <span className="admin-chart-bar-label">{trend.label}</span>
                  </div>
                );
              })}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.68rem", color: "var(--admin-muted)" }}>
              <span>Red bars indicate monthly booking frequency</span>
              <span>Numbers come from live database records</span>
            </div>
          </div>
        </section>
      ) : null}

      {/* Recent Bookings Section */}
      <section className="admin-panel">
        <div className="admin-panel__heading">
          <div>
            <p className="admin-eyebrow">BOOKING REQUESTS</p>
            <h3>Recent Bookings</h3>
          </div>
          <Link href="/admin/bookings">
            View all bookings <ArrowUpRight size={14} />
          </Link>
        </div>
        {loading ? (
          <p className="admin-muted">Loading bookings from MongoDB…</p>
        ) : data?.recentBookings && data.recentBookings.length > 0 ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Booking ID</th>
                  <th>Customer</th>
                  <th>Vehicle</th>
                  <th>Pickup</th>
                  <th>Amount</th>
                  <th>Payment</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.recentBookings.map((b) => (
                  <tr key={b._id}>
                    <td>
                      <strong>{b.bookingReference}</strong>
                    </td>
                    <td>
                      <strong>{b.customerName}</strong>
                      {b.customerPhone ? <small className="admin-table__sub">{b.customerPhone}</small> : null}
                    </td>
                    <td>{b.vehicleName}</td>
                    <td>{displayDate(b.pickupDateTime)}</td>
                    <td>
                      <strong>{formatINR(b.totalAmount)}</strong>
                    </td>
                    <td>
                      <span className={`admin-pill admin-pill--${b.paymentStatus === "paid" ? "verified" : b.paymentStatus === "partial" ? "pending" : "unpaid"}`}>
                        {b.paymentStatus}
                      </span>
                    </td>
                    <td>
                      <StatusBadge status={b.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState detail="When visitors request a car, reservations will show here." title="No bookings yet" />
        )}
      </section>

      {/* Recent Customer Registrations */}
      <section className="admin-panel">
        <div className="admin-panel__heading">
          <div>
            <p className="admin-eyebrow">CLIENTELE</p>
            <h3>Recent Customer Registrations</h3>
          </div>
          <Link href="/admin/customers">
            View all customers <ArrowUpRight size={14} />
          </Link>
        </div>
        {loading ? (
          <p className="admin-muted">Loading customer records…</p>
        ) : data?.recentCustomers && data.recentCustomers.length > 0 ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Phone</th>
                  <th>Status</th>
                  <th>Registered</th>
                </tr>
              </thead>
              <tbody>
                {data.recentCustomers.map((cust) => (
                  <tr key={cust._id}>
                    <td>
                      <strong>{cust.name}</strong>
                    </td>
                    <td>{cust.email}</td>
                    <td>{cust.phone || "—"}</td>
                    <td>
                      <StatusBadge status={cust.status} />
                    </td>
                    <td>{displayDate(cust.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState detail="Customer profiles are created upon booking or enquiry." title="No customers registered yet" />
        )}
      </section>
    </>
  );
}

// =============================================================================
// SECTION 2: FLEET MANAGEMENT
// =============================================================================
function FleetManagement({
  vehicles,
  error,
  loading,
  onDelete,
}: {
  vehicles: Vehicle[];
  error: string;
  loading: boolean;
  onDelete: (vehicle: Vehicle) => void;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [availability, setAvailability] = useState("all");
  const [visibility, setVisibility] = useState("all");

  const filtered = vehicles.filter((vehicle) => {
    const matchesSearch = `${vehicle.brand} ${vehicle.name} ${vehicle.slug} ${(vehicle as { registrationNumber?: string }).registrationNumber ?? ""}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return (
      matchesSearch &&
      (category === "all" || vehicle.category === category) &&
      (availability === "all" || String(vehicle.available) === availability) &&
      (visibility === "all" || String(vehicle.showInFleet !== false) === visibility)
    );
  });

  return (
    <>
      <PageIntro
        action={
          <Link className="admin-button admin-button--primary" href="/admin/fleet/new">
            <Plus size={16} /> Add vehicle
          </Link>
        }
        description="Add, edit, upload photos, and manage availability of your fleet stored in MongoDB."
        eyebrow="FLEET"
        title="Vehicle Management"
      />
      {error ? <ErrorNotice>{error}</ErrorNotice> : null}
      <section className="admin-panel admin-fleet-panel">
        <div className="admin-filters">
          <label className="admin-search">
            <Search aria-hidden="true" size={16} />
            <span className="visually-hidden">Search fleet</span>
            <input
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search brand, name, or registration..."
              value={search}
            />
          </label>
          <label className="admin-select-label">
            <span className="visually-hidden">Filter by category</span>
            <select onChange={(event) => setCategory(event.target.value)} value={category}>
              <option value="all">All categories</option>
              {Object.entries(categoryLabels).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-select-label">
            <span className="visually-hidden">Filter by availability</span>
            <select onChange={(event) => setAvailability(event.target.value)} value={availability}>
              <option value="all">All availability</option>
              <option value="true">Available</option>
              <option value="false">Unavailable</option>
            </select>
          </label>
          <label className="admin-select-label">
            <span className="visually-hidden">Filter by website visibility</span>
            <select onChange={(event) => setVisibility(event.target.value)} value={visibility}>
              <option value="all">All website visibility</option>
              <option value="true">Shown on website</option>
              <option value="false">Hidden from website</option>
            </select>
          </label>
        </div>

        {loading ? (
          <p className="admin-muted" role="status">Loading fleet catalogue from MongoDB…</p>
        ) : filtered.length ? (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Vehicle</th>
                    <th>Category</th>
                    <th>Price / day</th>
                    <th>Registration</th>
                    <th>Availability</th>
                    <th>Website</th>
                    <th>
                      <span className="visually-hidden">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((vehicle) => (
                    <tr key={vehicle.id}>
                      <td>
                        <div className="admin-vehicle-cell">
                          <VehicleImage vehicle={vehicle} />
                          <span>
                            <strong>{vehicle.name}</strong>
                            <small>{vehicle.slug}</small>
                          </span>
                        </div>
                      </td>
                      <td>{categoryLabels[vehicle.category]}</td>
                      <td>{formatINR(vehicle.pricePerDay)}</td>
                      <td>
                        <code>{(vehicle as { registrationNumber?: string }).registrationNumber || "TN-59-TEMP"}</code>
                      </td>
                      <td>
                        <StatusBadge status={vehicle.available ? "available" : "unavailable"} />
                      </td>
                      <td>
                        <StatusBadge status={vehicle.showInFleet === false ? "unpublished" : "published"} />
                      </td>
                      <td>
                        <div className="admin-row-actions">
                          <Link
                            aria-label={`Edit ${vehicle.name}`}
                            className="admin-button admin-button--quiet"
                            href={`/admin/fleet/${encodeURIComponent(vehicle.id)}/edit`}
                          >
                            Edit
                          </Link>
                          <button
                            aria-label={`Delete ${vehicle.name}`}
                            className="admin-icon-button admin-delete-button"
                            onClick={() => onDelete(vehicle)}
                            type="button"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <EmptyState detail="Try changing your search or filters." title="No vehicles match" />
        )}
      </section>
    </>
  );
}

function VehicleForm({
  vehicles,
  pathname,
  router,
  error: collectionError,
  vehiclesLoading,
}: {
  vehicles: Vehicle[];
  pathname: string;
  router: ReturnType<typeof useRouter>;
  error: string;
  vehiclesLoading: boolean;
}) {
  const isNew = pathname.endsWith("/new");
  const id = isNew ? "" : decodeURIComponent(pathname.split("/").at(-2) ?? "");
  const existing = vehicles.find((vehicle) => vehicle.id === id);
  const initialForm = existing ? vehicleToForm(existing) : emptyVehicle;
  const [form, setForm] = useState<VehicleFormValue>(initialForm);
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [manualSlug, setManualSlug] = useState(!isNew);

  function change<K extends keyof VehicleFormValue>(key: K, value: VehicleFormValue[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setFormError("");
    setSaved(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError("");
    setSaved(false);

    const slug = slugify(form.slug || form.name);
    const price = Number(form.pricePerDay);
    const seats = Number(form.seats);
    const horsepower = form.horsepower.trim() ? Number(form.horsepower) : undefined;
    const acceleration = form.acceleration.trim() ? Number(form.acceleration) : undefined;

    if (!form.brand.trim() || !form.model.trim() || !form.name.trim() || !slug || !form.fuelType.trim() || !form.description.trim()) {
      setFormError("Complete all required vehicle details, including brand, model, display name, fuel type, and description.");
      return;
    }

    setSaving(true);
    try {
      let image = form.image.trim();
      if (imageFile) {
        const upload = new FormData();
        upload.append("file", imageFile);
        const uploadResponse = await fetch("/api/admin/fleet/upload", {
          method: "POST",
          body: upload,
        });
        const uploadResult = await uploadResponse.json().catch(() => null);
        if (uploadResponse.ok && typeof uploadResult?.image === "string") {
          image = uploadResult.image;
        }
      }

      const payload = {
        ...existing,
        slug,
        name: form.name.trim(),
        brand: form.brand.trim(),
        model: form.model.trim(),
        category: form.category,
        type: categoryLabels[form.category],
        pricePerDay: price,
        seats,
        ...(horsepower !== undefined ? { horsepower } : {}),
        ...(acceleration !== undefined ? { acceleration } : {}),
        transmission: form.transmission.trim(),
        fuelType: form.fuelType.trim(),
        registrationNumber: form.registrationNumber.trim(),
        image,
        heroImage: image,
        imagePlaceholder: image,
        description: form.description.trim(),
        available: form.available,
        featured: form.featured,
        showInFleet: form.showInFleet,
      };

      const res = await fetch(isNew ? "/api/fleet" : `/api/fleet/${encodeURIComponent(id)}`, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(result?.error ?? "Unable to save vehicle details.");
      }

      setSaved(true);
      notifyFleetChange();
      if (isNew && result?.vehicle?.id) {
        router.replace(`/admin/fleet/${encodeURIComponent(result.vehicle.id)}/edit`);
      }
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : "Unable to save vehicle.");
    } finally {
      setSaving(false);
    }
  }

  if (vehiclesLoading) {
    return (
      <section aria-busy="true" className="admin-panel">
        <p className="admin-eyebrow">FLEET / EDIT</p>
        <p>Loading vehicle details…</p>
      </section>
    );
  }

  return (
    <>
      <PageIntro
        description="Manage vehicle specifications, photos, and availability stored in MongoDB."
        eyebrow={isNew ? "NEW VEHICLE" : "FLEET / EDIT"}
        title={isNew ? "Add a vehicle" : `Edit ${existing?.name ?? "vehicle"}`}
      />
      {collectionError ? <ErrorNotice>{collectionError}</ErrorNotice> : null}
      <form className="admin-form-layout" onSubmit={submit}>
        <div className="admin-form-main">
          <section className="admin-panel admin-form-section">
            <div className="admin-form-section__title">
              <h3>Vehicle details</h3>
              <p>Required details appear on the public website fleet listings.</p>
            </div>
            <div className="admin-form-grid">
              <Field label="Brand" required>
                <input onChange={(e) => change("brand", e.target.value)} required value={form.brand} />
              </Field>
              <Field label="Model" required>
                <input onChange={(e) => change("model", e.target.value)} required value={form.model} />
              </Field>
              <Field label="Display name" required>
                <input
                  onChange={(e) => {
                    change("name", e.target.value);
                    if (!manualSlug) change("slug", slugify(e.target.value));
                  }}
                  required
                  value={form.name}
                />
              </Field>
              <Field label="Slug" required>
                <input
                  onBlur={() => change("slug", slugify(form.slug || form.name))}
                  onChange={(e) => {
                    setManualSlug(true);
                    change("slug", e.target.value);
                  }}
                  required
                  value={form.slug}
                />
              </Field>
              <Field label="Category" required>
                <select onChange={(e) => change("category", e.target.value as VehicleCategory)} value={form.category}>
                  {Object.entries(categoryLabels).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Daily rental price (INR)" required>
                <input
                  min="1"
                  onChange={(e) => change("pricePerDay", e.target.value)}
                  required
                  type="number"
                  value={form.pricePerDay}
                />
              </Field>
              <Field label="Seating capacity" required>
                <input
                  max="20"
                  min="1"
                  onChange={(e) => change("seats", e.target.value)}
                  required
                  type="number"
                  value={form.seats}
                />
              </Field>
              <Field label="Registration Number">
                <input
                  onChange={(e) => change("registrationNumber", e.target.value)}
                  placeholder="e.g. TN-59-AX-1234"
                  value={form.registrationNumber}
                />
              </Field>
              <Field label="Fuel type" required>
                <select onChange={(e) => change("fuelType", e.target.value)} required value={form.fuelType}>
                  {["Petrol", "Diesel", "CNG", "Electric", "Hybrid"].map((val) => (
                    <option key={val} value={val}>
                      {val}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Transmission">
                <select onChange={(e) => change("transmission", e.target.value)} value={form.transmission}>
                  <option value="">Select transmission</option>
                  {["Manual", "Automatic", "CVT", "Dual-clutch"].map((val) => (
                    <option key={val} value={val}>
                      {val}
                    </option>
                  ))}
                </select>
              </Field>
              <Field className="admin-form-grid__wide" label="Description" required>
                <textarea
                  onChange={(e) => change("description", e.target.value)}
                  required
                  rows={4}
                  value={form.description}
                />
              </Field>
              <Field className="admin-form-grid__wide" label="Image URL or Asset Path">
                <input
                  onChange={(e) => change("image", e.target.value)}
                  placeholder="e.g. /images/vehicles/kia-carens-clavis.jpg"
                  value={form.image}
                />
              </Field>
            </div>
          </section>

          <section className="admin-panel admin-form-section">
            <div className="admin-form-section__title">
              <h3>Visibility and status</h3>
              <p>Configure how this car is displayed and rented.</p>
            </div>
            <label className="admin-toggle-row">
              <span>
                <strong>Available for Booking</strong>
                <small>Allow customers to book this vehicle on the public site.</small>
              </span>
              <input checked={form.available} onChange={(e) => change("available", e.target.checked)} type="checkbox" />
            </label>
            <label className="admin-toggle-row">
              <span>
                <strong>Show on Public Website</strong>
                <small>Include this vehicle in public fleet catalog listings.</small>
              </span>
              <input checked={form.showInFleet} onChange={(e) => change("showInFleet", e.target.checked)} type="checkbox" />
            </label>
            <label className="admin-toggle-row">
              <span>
                <strong>Featured Vehicle</strong>
                <small>Highlight in home showcase and priority car spots.</small>
              </span>
              <input checked={form.featured} onChange={(e) => change("featured", e.target.checked)} type="checkbox" />
            </label>
          </section>

          {formError ? <ErrorNotice>{formError}</ErrorNotice> : null}
          {saved ? <p className="admin-success"><Check size={16} /> Vehicle saved successfully to MongoDB.</p> : null}

          <div className="admin-form-actions">
            <Link className="admin-button admin-button--secondary" href="/admin/fleet">
              Cancel
            </Link>
            <button className="admin-button admin-button--primary" disabled={saving} type="submit">
              {saving ? "Saving…" : isNew ? "Add vehicle" : "Save changes"}
            </button>
          </div>
        </div>
      </form>
    </>
  );
}

// =============================================================================
// SECTION 3: BOOKINGS MANAGEMENT
// =============================================================================
interface BookingDoc {
  _id: string;
  bookingReference: string;
  bookingId?: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  vehicleId: string;
  vehicleName: string;
  pickupLocation: string;
  returnLocation: string;
  pickupDateTime: string;
  returnDateTime: string;
  rentalDurationDays: number;
  rentalType: string;
  roundTrip: boolean;
  baseTariff: number;
  totalAmount: number;
  advanceAmount: number;
  remainingAmount: number;
  paymentStatus: string;
  status: "pending" | "confirmed" | "cancelled" | "completed";
  documents?: {
    idProof?: string;
    originalProof?: string;
    professionalProof?: string;
  };
  createdAt: string;
}

function BookingsManagement() {
  const [bookings, setBookings] = useState<BookingDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedBooking, setSelectedBooking] = useState<BookingDoc | null>(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [statusError, setStatusError] = useState("");

  const loadBookings = () => {
    setLoading(true);
    fetch("/api/admin/bookings", { cache: "no-store" })
      .then(async (res) => {
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Unable to load bookings.");
        setBookings(Array.isArray(payload?.bookings) ? payload.bookings : []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load bookings.");
        setLoading(false);
      });
  };

  useEffect(() => {
    loadBookings();
  }, []);

  const updateStatus = async (id: string, newStatus: string) => {
    setStatusUpdating(true);
    setStatusError("");
    try {
      const res = await fetch(`/api/admin/bookings/${encodeURIComponent(id)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error ?? "Unable to update booking status.");
      }
      setBookings((prev) =>
        prev.map((b) => (b.bookingReference === id || b._id === id ? { ...b, status: newStatus as BookingDoc["status"] } : b)),
      );
      if (selectedBooking && (selectedBooking.bookingReference === id || selectedBooking._id === id)) {
        setSelectedBooking((prev) => (prev ? { ...prev, status: newStatus as BookingDoc["status"] } : null));
      }
    } catch (err: unknown) {
      setStatusError(err instanceof Error ? err.message : "Failed to update booking status.");
    } finally {
      setStatusUpdating(false);
    }
  };

  const filtered = bookings.filter((b) => {
    const matchSearch = `${b.bookingReference} ${b.customerName} ${b.customerEmail} ${b.customerPhone ?? ""} ${b.vehicleName}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return matchSearch && (statusFilter === "all" || b.status === statusFilter);
  });

  return (
    <>
      <PageIntro
        description="Track all customer reservations, update trip statuses, verify payments, and prevent reservation conflicts."
        eyebrow="RESERVATIONS"
        title="Booking Management"
      />

      {error ? <ErrorNotice>{error}</ErrorNotice> : null}

      <section className="admin-panel">
        <div className="admin-filters">
          <label className="admin-search">
            <Search size={16} />
            <span className="visually-hidden">Search bookings</span>
            <input
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search reference, customer, vehicle..."
              value={search}
            />
          </label>
          <label className="admin-select-label">
            <span className="visually-hidden">Filter by status</span>
            <select onChange={(e) => setStatusFilter(e.target.value)} value={statusFilter}>
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
        </div>

        {loading ? (
          <p className="admin-muted">Loading reservations from MongoDB…</p>
        ) : filtered.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Booking</th>
                  <th>Customer</th>
                  <th>Vehicle</th>
                  <th>Dates &amp; Hub</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => (
                  <tr key={b._id}>
                    <td>
                      <strong>{b.bookingReference}</strong>
                      <small className="admin-table__sub">{displayDate(b.createdAt)}</small>
                    </td>
                    <td>
                      <strong>{b.customerName}</strong>
                      <span className="admin-table__sub">{b.customerEmail}</span>
                      {b.customerPhone ? <small className="admin-table__sub">{b.customerPhone}</small> : null}
                    </td>
                    <td>
                      <strong>{b.vehicleName}</strong>
                      <small className="admin-table__sub">{b.rentalType === "chauffeur" ? "Chauffeur" : "Self-Drive"}</small>
                    </td>
                    <td>
                      <span>{new Date(b.pickupDateTime).toLocaleDateString()}</span>
                      <small className="admin-table__sub">to {new Date(b.returnDateTime).toLocaleDateString()}</small>
                      <small className="admin-table__sub">{b.pickupLocation}</small>
                    </td>
                    <td>
                      <strong>{formatINR(b.totalAmount)}</strong>
                      <div style={{ marginTop: "0.2rem" }}>
                        <span className={`admin-pill admin-pill--${b.paymentStatus === "paid" ? "verified" : b.paymentStatus === "partial" ? "pending" : "unpaid"}`}>
                          {b.paymentStatus}
                        </span>
                      </div>
                    </td>
                    <td>
                      <select
                        className="admin-status-select"
                        disabled={statusUpdating}
                        onChange={(e) => updateStatus(b.bookingReference, e.target.value)}
                        value={b.status}
                      >
                        <option value="pending">Pending</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </td>
                    <td>
                      <button
                        className="admin-button admin-button--quiet"
                        onClick={() => setSelectedBooking(b)}
                        type="button"
                      >
                        <Eye size={15} /> Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState detail="No customer reservations matched your filter criteria." title="No bookings found" />
        )}
      </section>

      {/* Booking Details Modal */}
      {selectedBooking ? (
        <div className="admin-modal-backdrop" onClick={() => setSelectedBooking(null)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <p className="admin-eyebrow">RESERVATION DETAILS</p>
                <h3>Booking #{selectedBooking.bookingReference}</h3>
              </div>
              <button
                className="admin-icon-button"
                onClick={() => setSelectedBooking(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>

            {statusError ? <ErrorNotice>{statusError}</ErrorNotice> : null}

            <div className="admin-detail-grid">
              <div className="admin-detail-item">
                <span>Customer Name</span>
                <strong>{selectedBooking.customerName}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Contact Email</span>
                <strong>{selectedBooking.customerEmail}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Contact Phone</span>
                <strong>{selectedBooking.customerPhone || "—"}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Rented Vehicle</span>
                <strong>{selectedBooking.vehicleName}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Pickup Time</span>
                <strong>{displayDate(selectedBooking.pickupDateTime)}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Return Time</span>
                <strong>{displayDate(selectedBooking.returnDateTime)}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Rental Duration</span>
                <strong>{selectedBooking.rentalDurationDays} Days</strong>
              </div>
              <div className="admin-detail-item">
                <span>Pickup Location</span>
                <strong>{selectedBooking.pickupLocation}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Total Amount</span>
                <strong>{formatINR(selectedBooking.totalAmount)}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Advance Paid</span>
                <strong>{formatINR(selectedBooking.advanceAmount)}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Remaining Balance</span>
                <strong>{formatINR(selectedBooking.remainingAmount)}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Payment Verification</span>
                <strong>
                  <span className={`admin-pill admin-pill--${selectedBooking.paymentStatus === "paid" ? "verified" : selectedBooking.paymentStatus === "partial" ? "pending" : "unpaid"}`}>
                    {selectedBooking.paymentStatus}
                  </span>
                </strong>
              </div>
            </div>

            {selectedBooking.documents ? (
              <div style={{ marginTop: "0.5rem" }}>
                <p className="admin-eyebrow">SUBMITTED DOCUMENTS</p>
                <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", fontSize: "0.8rem" }}>
                  <span>ID Proof: {selectedBooking.documents.idProof || "Not provided"}</span>
                  <span>Driver License: {selectedBooking.documents.originalProof || "Not provided"}</span>
                </div>
              </div>
            ) : null}

            <div style={{ borderTop: "1px solid var(--admin-border)", paddingTop: "1rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <span style={{ fontSize: "0.75rem", color: "var(--admin-muted)" }}>Update Booking Status:</span>
                <select
                  className="admin-status-select"
                  disabled={statusUpdating}
                  onChange={(e) => updateStatus(selectedBooking.bookingReference, e.target.value)}
                  style={{ marginLeft: "0.5rem" }}
                  value={selectedBooking.status}
                >
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <button
                className="admin-button admin-button--secondary"
                onClick={() => setSelectedBooking(null)}
                type="button"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

// =============================================================================
// SECTION 4: CUSTOMERS MANAGEMENT
// =============================================================================
interface CustomerDoc {
  id: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  status: "active" | "deactivated";
  notes?: string;
  bookingsCount: number;
  totalSpent: number;
  createdAt: string;
}

interface CustomerDetailsPayload {
  customer: CustomerDoc;
  bookings: BookingDoc[];
  enquiries: Array<{ _id: string; subject: string; message: string; createdAt: string }>;
}

function CustomersManagement() {
  const [customers, setCustomers] = useState<CustomerDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [activeProfile, setActiveProfile] = useState<CustomerDetailsPayload | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [editNotes, setEditNotes] = useState("");
  const [saveStatus, setSaveStatus] = useState("");

  const loadCustomers = () => {
    setLoading(true);
    fetch("/api/admin/customers", { cache: "no-store" })
      .then(async (res) => {
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Unable to load customer list.");
        setCustomers(Array.isArray(payload?.customers) ? payload.customers : []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load customers.");
        setLoading(false);
      });
  };

  useEffect(() => {
    loadCustomers();
  }, []);

  const openProfile = async (id: string) => {
    setProfileLoading(true);
    setSaveStatus("");
    try {
      const res = await fetch(`/api/admin/customers/${encodeURIComponent(id)}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "Unable to load customer profile.");
      setActiveProfile(data);
      setEditNotes(data.customer?.notes ?? "");
    } catch (err: unknown) {
      window.alert(err instanceof Error ? err.message : "Could not open profile.");
    } finally {
      setProfileLoading(false);
    }
  };

  const saveCustomerNotes = async () => {
    if (!activeProfile) return;
    setSaveStatus("Saving notes…");
    try {
      const res = await fetch(`/api/admin/customers/${encodeURIComponent(activeProfile.customer.email)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: editNotes }),
      });
      if (!res.ok) throw new Error("Unable to save notes.");
      setSaveStatus("Notes saved successfully.");
      loadCustomers();
    } catch {
      setSaveStatus("Failed to save notes.");
    }
  };

  const toggleDeactivate = async () => {
    if (!activeProfile) return;
    const nextStatus = activeProfile.customer.status === "active" ? "deactivated" : "active";
    if (!window.confirm(`Are you sure you want to mark this account as ${nextStatus}?`)) return;

    try {
      const res = await fetch(`/api/admin/customers/${encodeURIComponent(activeProfile.customer.email)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error("Could not update customer status.");
      setActiveProfile((prev) => (prev ? { ...prev, customer: { ...prev.customer, status: nextStatus } } : null));
      loadCustomers();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error changing status.");
    }
  };

  const filtered = customers.filter((c) =>
    `${c.name} ${c.email} ${c.phone ?? ""}`.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <>
      <PageIntro
        description="View registered client profiles, booking frequency, total expenditure, and internal account notes."
        eyebrow="CLIENTS"
        title="Customer Management"
      />
      {error ? <ErrorNotice>{error}</ErrorNotice> : null}

      <section className="admin-panel">
        <div className="admin-filters">
          <label className="admin-search">
            <Search size={16} />
            <span className="visually-hidden">Search customers</span>
            <input
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, or phone..."
              value={search}
            />
          </label>
        </div>

        {loading ? (
          <p className="admin-muted">Loading customer records from MongoDB…</p>
        ) : filtered.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Customer Name</th>
                  <th>Contact</th>
                  <th>Bookings</th>
                  <th>Total Spent</th>
                  <th>Status</th>
                  <th>Registered</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.email}>
                    <td>
                      <strong>{c.name}</strong>
                    </td>
                    <td>
                      <div>{c.email}</div>
                      {c.phone ? <small className="admin-table__sub">{c.phone}</small> : null}
                    </td>
                    <td>
                      <strong>{c.bookingsCount}</strong> trips
                    </td>
                    <td>
                      <strong>{formatINR(c.totalSpent)}</strong>
                    </td>
                    <td>
                      <StatusBadge status={c.status} />
                    </td>
                    <td>{displayDate(c.createdAt)}</td>
                    <td>
                      <button
                        className="admin-button admin-button--quiet"
                        disabled={profileLoading}
                        onClick={() => openProfile(c.email)}
                        type="button"
                      >
                        Profile
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState detail="Clients appear automatically as bookings or enquiries are created." title="No customer records found" />
        )}
      </section>

      {/* Customer Profile Modal */}
      {activeProfile ? (
        <div className="admin-modal-backdrop" onClick={() => setActiveProfile(null)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <p className="admin-eyebrow">CUSTOMER PROFILE</p>
                <h3>{activeProfile.customer.name}</h3>
              </div>
              <button
                className="admin-icon-button"
                onClick={() => setActiveProfile(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>

            <div className="admin-detail-grid">
              <div className="admin-detail-item">
                <span>Email</span>
                <strong>{activeProfile.customer.email}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Phone</span>
                <strong>{activeProfile.customer.phone || "—"}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Total Bookings</span>
                <strong>{activeProfile.customer.bookingsCount} Completed Trips</strong>
              </div>
              <div className="admin-detail-item">
                <span>Account Status</span>
                <strong>
                  <StatusBadge status={activeProfile.customer.status} />
                </strong>
              </div>
            </div>

            {/* Internal Admin Notes */}
            <div style={{ borderTop: "1px solid var(--admin-border)", paddingTop: "1rem" }}>
              <label className="admin-field">
                <span>Internal Account Notes (Visible to Admin only)</span>
                <textarea
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Add notes about customer preferences, document verifications, etc."
                  rows={3}
                  value={editNotes}
                />
              </label>
              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginTop: "0.5rem" }}>
                <button
                  className="admin-button admin-button--primary"
                  onClick={saveCustomerNotes}
                  type="button"
                >
                  Save Notes
                </button>
                {saveStatus ? <span style={{ fontSize: "0.75rem", color: "var(--admin-lime)" }}>{saveStatus}</span> : null}
              </div>
            </div>

            {/* Booking History */}
            <div style={{ borderTop: "1px solid var(--admin-border)", paddingTop: "1rem" }}>
              <p className="admin-eyebrow">BOOKING HISTORY</p>
              {activeProfile.bookings && activeProfile.bookings.length > 0 ? (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Reference</th>
                        <th>Vehicle</th>
                        <th>Date</th>
                        <th>Amount</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeProfile.bookings.map((bk) => (
                        <tr key={bk._id}>
                          <td><strong>{bk.bookingReference}</strong></td>
                          <td>{bk.vehicleName}</td>
                          <td>{new Date(bk.pickupDateTime).toLocaleDateString()}</td>
                          <td>{formatINR(bk.totalAmount)}</td>
                          <td><StatusBadge status={bk.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="admin-muted">No past bookings found for this customer.</p>
              )}
            </div>

            <div style={{ borderTop: "1px solid var(--admin-border)", paddingTop: "1rem", display: "flex", justifyContent: "space-between" }}>
              <button
                className="admin-button admin-button--quiet"
                onClick={toggleDeactivate}
                style={{ color: activeProfile.customer.status === "active" ? "#ef4444" : "#22c55e" }}
                type="button"
              >
                {activeProfile.customer.status === "active" ? "Deactivate Account" : "Reactivate Account"}
              </button>
              <button
                className="admin-button admin-button--secondary"
                onClick={() => setActiveProfile(null)}
                type="button"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

// =============================================================================
// SECTION 5: DEALS MANAGEMENT
// =============================================================================
interface DealDoc {
  id: string;
  slug: string;
  title: string;
  description: string;
  discount: number;
  discountType?: "percentage" | "fixed";
  code?: string;
  badge?: string;
  validity?: string;
  terms?: string;
  image?: string;
  active: boolean;
}

function DealsManagement() {
  const [deals, setDeals] = useState<DealDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<DealDoc | "new" | null>(null);
  const [saving, setSaving] = useState(false);

  const loadDeals = () => {
    setLoading(true);
    fetch("/api/admin/deals", { cache: "no-store" })
      .then(async (res) => {
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Unable to load deals.");
        setDeals(Array.isArray(payload?.deals) ? payload.deals : []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load deals.");
        setLoading(false);
      });
  };

  useEffect(() => {
    loadDeals();
  }, []);

  const toggleDeal = async (deal: DealDoc) => {
    try {
      const res = await fetch(`/api/admin/deals/${encodeURIComponent(deal.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !deal.active }),
      });
      if (!res.ok) throw new Error("Could not toggle deal.");
      loadDeals();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error updating deal.");
    }
  };

  const deleteDeal = async (deal: DealDoc) => {
    if (!window.confirm(`Delete deal "${deal.title}"?`)) return;
    try {
      const res = await fetch(`/api/admin/deals/${encodeURIComponent(deal.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Could not delete deal.");
      loadDeals();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error deleting deal.");
    }
  };

  const saveDeal = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    const isNew = editing === "new";
    const dealPayload = {
      title: String(fd.get("title") ?? "").trim(),
      slug: slugify(String(fd.get("slug") ?? "")),
      discount: Number(fd.get("discount")),
      discountType: fd.get("discountType") === "fixed" ? "fixed" : "percentage",
      code: String(fd.get("code") ?? "").trim().toUpperCase(),
      validity: String(fd.get("validity") ?? "").trim(),
      description: String(fd.get("description") ?? "").trim(),
      terms: String(fd.get("terms") ?? "").trim(),
      image: String(fd.get("image") ?? "").trim(),
      active: fd.get("active") === "on",
    };

    try {
      const url = isNew ? "/api/admin/deals" : `/api/admin/deals/${encodeURIComponent((editing as DealDoc).id)}`;
      const res = await fetch(url, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dealPayload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "Unable to save deal.");
      setEditing(null);
      loadDeals();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error saving deal.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageIntro
        action={
          <button className="admin-button admin-button--primary" onClick={() => setEditing("new")} type="button">
            <Plus size={16} /> Add Offer
          </button>
        }
        description="Configure promo codes, percentage or fixed discounts, and active public offers synced to MongoDB."
        eyebrow="MARKETING"
        title="Deals &amp; Offers"
      />
      {error ? <ErrorNotice>{error}</ErrorNotice> : null}

      <section className="admin-panel">
        {loading ? (
          <p className="admin-muted">Loading deals from MongoDB…</p>
        ) : deals.length ? (
          <div className="admin-deal-list">
            {deals.map((deal) => (
              <article className="admin-deal-row" key={deal.id}>
                <div className="admin-deal-row__discount">
                  {deal.discount}
                  <span>{deal.discountType === "fixed" ? "₹" : "%"}</span>
                </div>
                <div className="admin-deal-row__content">
                  <div className="admin-deal-row__title">
                    <h3>{deal.title}</h3>
                    <StatusBadge status={deal.active ? "active" : "inactive"} />
                    {deal.code ? <code style={{ fontSize: "0.75rem", background: "rgba(255,255,255,0.08)", padding: "0.2rem 0.5rem", borderRadius: "4px" }}>{deal.code}</code> : null}
                  </div>
                  <p>{deal.description}</p>
                  <small>{deal.validity} · /deals#{deal.slug}</small>
                </div>
                <div className="admin-row-actions">
                  <button className="admin-button admin-button--quiet" onClick={() => setEditing(deal)} type="button">
                    Edit
                  </button>
                  <button
                    className="admin-button admin-button--quiet"
                    onClick={() => toggleDeal(deal)}
                    type="button"
                  >
                    {deal.active ? "Deactivate" : "Activate"}
                  </button>
                  <button
                    className="admin-icon-button admin-delete-button"
                    onClick={() => deleteDeal(deal)}
                    type="button"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState detail="Create an offer to showcase it on the public site." title="No offers created yet" />
        )}
      </section>

      {/* Deal Editor Modal */}
      {editing ? (
        <div className="admin-modal-backdrop" onClick={() => setEditing(null)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={saveDeal}>
              <div className="admin-modal-header">
                <div>
                  <p className="admin-eyebrow">{editing === "new" ? "NEW OFFER" : "EDIT OFFER"}</p>
                  <h3>{editing === "new" ? "Create Discount Deal" : editing.title}</h3>
                </div>
                <button className="admin-icon-button" onClick={() => setEditing(null)} type="button">
                  <X size={18} />
                </button>
              </div>

              <div className="admin-form-grid" style={{ marginTop: "1rem" }}>
                <Field label="Offer Title" required>
                  <input defaultValue={editing === "new" ? "" : editing.title} name="title" required />
                </Field>
                <Field label="URL Slug" required>
                  <input defaultValue={editing === "new" ? "" : editing.slug} name="slug" required />
                </Field>
                <Field label="Promo Code">
                  <input defaultValue={editing === "new" ? "" : editing.code ?? ""} name="code" placeholder="e.g. EARLYBIRD20" />
                </Field>
                <Field label="Discount Amount" required>
                  <input defaultValue={editing === "new" ? 15 : editing.discount} min="1" name="discount" required type="number" />
                </Field>
                <Field label="Discount Type" required>
                  <select defaultValue={editing === "new" ? "percentage" : editing.discountType ?? "percentage"} name="discountType">
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed Amount (₹)</option>
                  </select>
                </Field>
                <Field label="Validity Label" required>
                  <input defaultValue={editing === "new" ? "Valid for all bookings" : editing.validity ?? ""} name="validity" required />
                </Field>
                <Field className="admin-form-grid__wide" label="Short Description" required>
                  <textarea defaultValue={editing === "new" ? "" : editing.description} name="description" required rows={2} />
                </Field>
                <Field className="admin-form-grid__wide" label="Terms &amp; Conditions">
                  <textarea defaultValue={editing === "new" ? "" : editing.terms ?? ""} name="terms" rows={2} />
                </Field>
                <Field className="admin-form-grid__wide" label="Image URL or Asset Reference">
                  <input defaultValue={editing === "new" ? "/images/vehicles/kia-carens-clavis.jpg" : editing.image ?? ""} name="image" />
                </Field>
              </div>

              <label className="admin-toggle-row" style={{ marginTop: "1rem" }}>
                <span>
                  <strong>Active Offer</strong>
                  <small>Active offers appear immediately in the public deals carousel.</small>
                </span>
                <input defaultChecked={editing === "new" ? true : editing.active} name="active" type="checkbox" />
              </label>

              <div className="admin-form-actions" style={{ marginTop: "1.25rem" }}>
                <button className="admin-button admin-button--secondary" onClick={() => setEditing(null)} type="button">
                  Cancel
                </button>
                <button className="admin-button admin-button--primary" disabled={saving} type="submit">
                  {saving ? "Saving…" : "Save Offer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}

// =============================================================================
// SECTION 6: ENQUIRIES MANAGEMENT
// =============================================================================
interface EnquiryDoc {
  id: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: "new" | "contacted" | "in-progress" | "resolved";
  adminNotes?: string;
  createdAt: string;
}

function EnquiriesManagement() {
  const [enquiries, setEnquiries] = useState<EnquiryDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [activeEnquiry, setActiveEnquiry] = useState<EnquiryDoc | null>(null);
  const [adminNotes, setAdminNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);

  const loadEnquiries = () => {
    setLoading(true);
    fetch("/api/admin/enquiries", { cache: "no-store" })
      .then(async (res) => {
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Unable to load enquiries.");
        setEnquiries(Array.isArray(payload?.enquiries) ? payload.enquiries : []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load enquiries.");
        setLoading(false);
      });
  };

  useEffect(() => {
    loadEnquiries();
  }, []);

  const changeStatus = async (id: string, newStatus: string) => {
    try {
      const res = await fetch(`/api/admin/enquiries/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error("Could not update status.");
      setEnquiries((prev) =>
        prev.map((e) => (e.id === id ? { ...e, status: newStatus as EnquiryDoc["status"] } : e)),
      );
      if (activeEnquiry && activeEnquiry.id === id) {
        setActiveEnquiry((prev) => (prev ? { ...prev, status: newStatus as EnquiryDoc["status"] } : null));
      }
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error updating status.");
    }
  };

  const saveNotes = async () => {
    if (!activeEnquiry) return;
    setSavingNotes(true);
    try {
      const res = await fetch(`/api/admin/enquiries/${encodeURIComponent(activeEnquiry.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminNotes }),
      });
      if (!res.ok) throw new Error("Could not save notes.");
      setActiveEnquiry((prev) => (prev ? { ...prev, adminNotes } : null));
      loadEnquiries();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error saving notes.");
    } finally {
      setSavingNotes(false);
    }
  };

  const deleteEnquiry = async (id: string) => {
    if (!window.confirm("Delete this customer enquiry record?")) return;
    try {
      const res = await fetch(`/api/admin/enquiries/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Could not delete enquiry.");
      if (activeEnquiry?.id === id) setActiveEnquiry(null);
      loadEnquiries();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error deleting enquiry.");
    }
  };

  const filtered = enquiries.filter((item) => {
    const matchesSearch = `${item.name} ${item.email} ${item.phone ?? ""} ${item.subject} ${item.message}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return matchesSearch && (statusFilter === "all" || item.status === statusFilter);
  });

  return (
    <>
      <PageIntro
        description="Review inbound messages submitted through the website contact form, assign follow-up statuses, and record notes."
        eyebrow="COMMUNICATION"
        title="Contact Enquiries"
      />
      {error ? <ErrorNotice>{error}</ErrorNotice> : null}

      <section className="admin-panel">
        <div className="admin-filters">
          <label className="admin-search">
            <Search size={16} />
            <span className="visually-hidden">Search enquiries</span>
            <input
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, subject, or message..."
              value={search}
            />
          </label>
          <label className="admin-select-label">
            <span className="visually-hidden">Filter by status</span>
            <select onChange={(e) => setStatusFilter(e.target.value)} value={statusFilter}>
              <option value="all">All statuses</option>
              <option value="new">New</option>
              <option value="contacted">Contacted</option>
              <option value="in-progress">In progress</option>
              <option value="resolved">Resolved</option>
            </select>
          </label>
        </div>

        {loading ? (
          <p className="admin-muted">Loading contact submissions from MongoDB…</p>
        ) : filtered.length ? (
          <div className="admin-enquiry-list">
            {filtered.map((item) => (
              <article className="admin-enquiry-card" key={item.id}>
                <div className="admin-enquiry-card__header">
                  <div>
                    <h3>{item.subject}</h3>
                    <p>
                      {item.name} · <a href={`mailto:${item.email}`}>{item.email}</a>
                      {item.phone ? ` · ${item.phone}` : ""}
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                    <select
                      className="admin-status-select"
                      onChange={(e) => changeStatus(item.id, e.target.value)}
                      value={item.status}
                    >
                      <option value="new">New</option>
                      <option value="contacted">Contacted</option>
                      <option value="in-progress">In progress</option>
                      <option value="resolved">Resolved</option>
                    </select>
                    <button
                      className="admin-button admin-button--quiet"
                      onClick={() => {
                        setActiveEnquiry(item);
                        setAdminNotes(item.adminNotes ?? "");
                      }}
                      type="button"
                    >
                      View &amp; Notes
                    </button>
                    <button
                      className="admin-icon-button admin-delete-button"
                      onClick={() => deleteEnquiry(item.id)}
                      type="button"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                <p className="admin-enquiry-card__message">{item.message}</p>
                <small>Received {displayDate(item.createdAt)}</small>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState detail="When users fill out the contact form, submissions appear here." title="No enquiries found" />
        )}
      </section>

      {/* Enquiry Detail & Internal Notes Drawer/Modal */}
      {activeEnquiry ? (
        <div className="admin-modal-backdrop" onClick={() => setActiveEnquiry(null)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <div>
                <p className="admin-eyebrow">ENQUIRY DETAILS</p>
                <h3>{activeEnquiry.subject}</h3>
              </div>
              <button className="admin-icon-button" onClick={() => setActiveEnquiry(null)} type="button">
                <X size={18} />
              </button>
            </div>

            <div className="admin-detail-grid">
              <div className="admin-detail-item">
                <span>Sender Name</span>
                <strong>{activeEnquiry.name}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Email Address</span>
                <strong>{activeEnquiry.email}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Phone</span>
                <strong>{activeEnquiry.phone || "—"}</strong>
              </div>
              <div className="admin-detail-item">
                <span>Date Received</span>
                <strong>{displayDate(activeEnquiry.createdAt)}</strong>
              </div>
            </div>

            <div style={{ background: "var(--admin-card)", padding: "1rem", borderRadius: "0.5rem", border: "1px solid var(--admin-border)" }}>
              <span style={{ fontSize: "0.65rem", color: "var(--admin-muted)", textTransform: "uppercase" }}>Full Message</span>
              <p style={{ marginTop: "0.5rem", fontSize: "0.85rem", whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{activeEnquiry.message}</p>
            </div>

            <div style={{ borderTop: "1px solid var(--admin-border)", paddingTop: "1rem" }}>
              <label className="admin-field">
                <span>Internal Admin Notes</span>
                <textarea
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder="Record follow-up calls, customer quotes, or team resolutions..."
                  rows={3}
                  value={adminNotes}
                />
              </label>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.75rem" }}>
                <button className="admin-button admin-button--primary" disabled={savingNotes} onClick={saveNotes} type="button">
                  {savingNotes ? "Saving…" : "Save Notes"}
                </button>
                <button className="admin-button admin-button--secondary" onClick={() => setActiveEnquiry(null)} type="button">
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

// =============================================================================
// SECTION 7: TESTIMONIALS MANAGEMENT
// =============================================================================
interface TestimonialDoc {
  id: string;
  customerName: string;
  role?: string;
  vehicle?: string;
  content: string;
  rating: number;
  isApproved: boolean;
  isFeatured: boolean;
  reviewDate?: string;
}

function TestimonialsManagement() {
  const [testimonials, setTestimonials] = useState<TestimonialDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<TestimonialDoc | "new" | null>(null);
  const [saving, setSaving] = useState(false);

  const loadTestimonials = () => {
    setLoading(true);
    fetch("/api/admin/testimonials", { cache: "no-store" })
      .then(async (res) => {
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Unable to load reviews.");
        setTestimonials(Array.isArray(payload?.testimonials) ? payload.testimonials : []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load reviews.");
        setLoading(false);
      });
  };

  useEffect(() => {
    loadTestimonials();
  }, []);

  const toggleApproval = async (test: TestimonialDoc) => {
    try {
      const res = await fetch(`/api/admin/testimonials/${encodeURIComponent(test.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isApproved: !test.isApproved }),
      });
      if (!res.ok) throw new Error("Could not update approval status.");
      loadTestimonials();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error updating approval.");
    }
  };

  const deleteTestimonial = async (id: string) => {
    if (!window.confirm("Delete this customer testimonial?")) return;
    try {
      const res = await fetch(`/api/admin/testimonials/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Could not delete testimonial.");
      loadTestimonials();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error deleting testimonial.");
    }
  };

  const saveTestimonial = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    const isNew = editing === "new";
    const payload = {
      customerName: String(fd.get("customerName") ?? "").trim(),
      role: String(fd.get("role") ?? "Customer").trim(),
      vehicle: String(fd.get("vehicle") ?? "").trim(),
      rating: Number(fd.get("rating") || 5),
      content: String(fd.get("content") ?? "").trim(),
      isApproved: fd.get("isApproved") === "on",
      isFeatured: fd.get("isFeatured") === "on",
    };

    try {
      const url = isNew
        ? "/api/admin/testimonials"
        : `/api/admin/testimonials/${encodeURIComponent((editing as TestimonialDoc).id)}`;
      const res = await fetch(url, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Unable to save testimonial.");
      setEditing(null);
      loadTestimonials();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error saving review.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageIntro
        action={
          <button className="admin-button admin-button--primary" onClick={() => setEditing("new")} type="button">
            <Plus size={16} /> Add Testimonial
          </button>
        }
        description="Approve, edit, or reject customer feedback. Only approved reviews appear on the live website."
        eyebrow="SOCIAL PROOF"
        title="Testimonials &amp; Reviews"
      />
      {error ? <ErrorNotice>{error}</ErrorNotice> : null}

      <section className="admin-panel">
        {loading ? (
          <p className="admin-muted">Loading reviews from MongoDB…</p>
        ) : testimonials.length ? (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Vehicle Rented</th>
                  <th>Rating</th>
                  <th>Review Excerpt</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {testimonials.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.customerName}</strong>
                      <small className="admin-table__sub">{t.role || "Customer"}</small>
                    </td>
                    <td>{t.vehicle || "General Feedback"}</td>
                    <td>
                      <div className="admin-rating-stars">
                        {Array.from({ length: 5 }, (_, i) => (
                          <Star fill={i < t.rating ? "currentColor" : "none"} key={i} size={14} />
                        ))}
                      </div>
                    </td>
                    <td style={{ maxWidth: "20rem" }}>
                      <p style={{ margin: 0, fontSize: "0.75rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        &ldquo;{t.content}&rdquo;
                      </p>
                    </td>
                    <td>
                      <span className={`admin-pill admin-pill--${t.isApproved ? "verified" : "unpaid"}`}>
                        {t.isApproved ? "Approved" : "Pending"}
                      </span>
                    </td>
                    <td>
                      <div className="admin-row-actions">
                        <button
                          className="admin-button admin-button--quiet"
                          onClick={() => toggleApproval(t)}
                          type="button"
                        >
                          {t.isApproved ? "Reject" : "Approve"}
                        </button>
                        <button
                          className="admin-button admin-button--quiet"
                          onClick={() => setEditing(t)}
                          type="button"
                        >
                          Edit
                        </button>
                        <button
                          className="admin-icon-button admin-delete-button"
                          onClick={() => deleteTestimonial(t.id)}
                          type="button"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState detail="Create or approve reviews to display on the public website." title="No testimonials yet" />
        )}
      </section>

      {/* Testimonial Editor Modal */}
      {editing ? (
        <div className="admin-modal-backdrop" onClick={() => setEditing(null)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={saveTestimonial}>
              <div className="admin-modal-header">
                <div>
                  <p className="admin-eyebrow">{editing === "new" ? "NEW TESTIMONIAL" : "EDIT TESTIMONIAL"}</p>
                  <h3>{editing === "new" ? "Add Customer Review" : `Edit review from ${editing.customerName}`}</h3>
                </div>
                <button className="admin-icon-button" onClick={() => setEditing(null)} type="button">
                  <X size={18} />
                </button>
              </div>

              <div className="admin-form-grid" style={{ marginTop: "1rem" }}>
                <Field label="Customer Name" required>
                  <input defaultValue={editing === "new" ? "" : editing.customerName} name="customerName" required />
                </Field>
                <Field label="Customer Role / Title">
                  <input defaultValue={editing === "new" ? "Verified Customer" : editing.role ?? ""} name="role" />
                </Field>
                <Field label="Vehicle Rented">
                  <input defaultValue={editing === "new" ? "" : editing.vehicle ?? ""} name="vehicle" placeholder="e.g. Kia Carens Clavis" />
                </Field>
                <Field label="Rating (1 to 5 Stars)" required>
                  <select defaultValue={editing === "new" ? 5 : editing.rating} name="rating">
                    <option value={5}>5 Stars - Outstanding</option>
                    <option value={4}>4 Stars - Great</option>
                    <option value={3}>3 Stars - Good</option>
                    <option value={2}>2 Stars - Fair</option>
                    <option value={1}>1 Star - Poor</option>
                  </select>
                </Field>
                <Field className="admin-form-grid__wide" label="Customer Feedback" required>
                  <textarea defaultValue={editing === "new" ? "" : editing.content} name="content" required rows={4} />
                </Field>
              </div>

              <label className="admin-toggle-row" style={{ marginTop: "1rem" }}>
                <span>
                  <strong>Approve Testimonial</strong>
                  <small>Approved testimonials immediately show up on the public homepage.</small>
                </span>
                <input defaultChecked={editing === "new" ? true : editing.isApproved} name="isApproved" type="checkbox" />
              </label>

              <label className="admin-toggle-row">
                <span>
                  <strong>Featured Review</strong>
                  <small>Prioritize this quote in main testimonial highlights.</small>
                </span>
                <input defaultChecked={editing === "new" ? false : editing.isFeatured} name="isFeatured" type="checkbox" />
              </label>

              <div className="admin-form-actions" style={{ marginTop: "1.25rem" }}>
                <button className="admin-button admin-button--secondary" onClick={() => setEditing(null)} type="button">
                  Cancel
                </button>
                <button className="admin-button admin-button--primary" disabled={saving} type="submit">
                  {saving ? "Saving…" : "Save Testimonial"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}

// =============================================================================
// SECTION 8: GALLERY MANAGEMENT
// =============================================================================
interface GalleryDoc {
  id: string;
  title: string;
  caption?: string;
  category: string;
  mediaUrl: string;
  mediaType: "image" | "video";
  isFeatured: boolean;
  isPublished: boolean;
}

function GalleryManagement() {
  const [items, setItems] = useState<GalleryDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<GalleryDoc | "new" | null>(null);
  const [saving, setSaving] = useState(false);

  const loadGallery = () => {
    setLoading(true);
    fetch("/api/admin/gallery", { cache: "no-store" })
      .then(async (res) => {
        const payload = await res.json().catch(() => null);
        if (!res.ok) throw new Error(payload?.error ?? "Unable to load gallery.");
        setItems(Array.isArray(payload?.items) ? payload.items : []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load gallery.");
        setLoading(false);
      });
  };

  useEffect(() => {
    loadGallery();
  }, []);

  const togglePublished = async (item: GalleryDoc) => {
    try {
      const res = await fetch(`/api/admin/gallery/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublished: !item.isPublished }),
      });
      if (!res.ok) throw new Error("Could not toggle visibility.");
      loadGallery();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error updating gallery.");
    }
  };

  const deleteMedia = async (id: string) => {
    if (!window.confirm("Remove this item from the media gallery?")) return;
    try {
      const res = await fetch(`/api/admin/gallery/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Could not delete gallery item.");
      loadGallery();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error deleting media.");
    }
  };

  const saveMedia = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.currentTarget);
    const isNew = editing === "new";
    const payload = {
      title: String(fd.get("title") ?? "").trim(),
      caption: String(fd.get("caption") ?? "").trim(),
      category: String(fd.get("category") ?? "Fleet").trim(),
      mediaUrl: String(fd.get("mediaUrl") ?? "").trim(),
      mediaType: fd.get("mediaType") === "video" ? "video" : "image",
      isFeatured: fd.get("isFeatured") === "on",
      isPublished: fd.get("isPublished") === "on",
    };

    try {
      const url = isNew
        ? "/api/admin/gallery"
        : `/api/admin/gallery/${encodeURIComponent((editing as GalleryDoc).id)}`;
      const res = await fetch(url, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Unable to save media item.");
      setEditing(null);
      loadGallery();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Error saving media item.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageIntro
        action={
          <button className="admin-button admin-button--primary" onClick={() => setEditing("new")} type="button">
            <Plus size={16} /> Add Media
          </button>
        }
        description="Organize vehicle photographs and promotional video assets stored permanently in MongoDB."
        eyebrow="MEDIA"
        title="Website Gallery"
      />
      {error ? <ErrorNotice>{error}</ErrorNotice> : null}

      <section className="admin-panel">
        {loading ? (
          <p className="admin-muted">Loading gallery media from MongoDB…</p>
        ) : items.length ? (
          <div className="admin-gallery-grid">
            {items.map((item) => (
              <article className="admin-panel admin-gallery-card" key={item.id}>
                <div className="admin-gallery-card__preview">
                  {item.mediaType === "video" ? (
                    <video controls muted preload="none" src={item.mediaUrl} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : (
                    <Image alt={item.title} height={170} src={item.mediaUrl} unoptimized width={300} />
                  )}
                </div>
                <div>
                  <strong>{item.title}</strong>
                  <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.25rem", flexWrap: "wrap" }}>
                    <StatusBadge status={item.isPublished ? "published" : "unpublished"} />
                    <span style={{ fontSize: "0.65rem", color: "var(--admin-muted)" }}>{item.category}</span>
                  </div>
                  {item.caption ? <p style={{ fontSize: "0.72rem", color: "var(--admin-muted)", margin: "0.3rem 0" }}>{item.caption}</p> : null}
                  <code>{item.mediaUrl}</code>
                </div>
                <div className="admin-gallery-card__actions">
                  <button className="admin-button admin-button--quiet" onClick={() => togglePublished(item)} type="button">
                    {item.isPublished ? "Unpublish" : "Publish"}
                  </button>
                  <button className="admin-button admin-button--quiet" onClick={() => setEditing(item)} type="button">
                    Edit
                  </button>
                  <button className="admin-button admin-button--quiet" onClick={() => deleteMedia(item.id)} type="button">
                    Remove
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState detail="Upload photos or videos to populate your website showcase." title="Gallery is empty" />
        )}
      </section>

      {/* Gallery Editor Modal */}
      {editing ? (
        <div className="admin-modal-backdrop" onClick={() => setEditing(null)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={saveMedia}>
              <div className="admin-modal-header">
                <div>
                  <p className="admin-eyebrow">{editing === "new" ? "NEW MEDIA" : "EDIT MEDIA"}</p>
                  <h3>{editing === "new" ? "Add Gallery Media" : editing.title}</h3>
                </div>
                <button className="admin-icon-button" onClick={() => setEditing(null)} type="button">
                  <X size={18} />
                </button>
              </div>

              <div className="admin-form-grid" style={{ marginTop: "1rem" }}>
                <Field label="Media Title" required>
                  <input defaultValue={editing === "new" ? "" : editing.title} name="title" required />
                </Field>
                <Field label="Category" required>
                  <select defaultValue={editing === "new" ? "Fleet" : editing.category} name="category">
                    <option value="Fleet">Fleet</option>
                    <option value="Branding">Branding</option>
                    <option value="Showcase">Showcase</option>
                    <option value="Deliveries">Doorstep Deliveries</option>
                  </select>
                </Field>
                <Field label="Media Type" required>
                  <select defaultValue={editing === "new" ? "image" : editing.mediaType} name="mediaType">
                    <option value="image">Image</option>
                    <option value="video">Video</option>
                  </select>
                </Field>
                <Field className="admin-form-grid__wide" label="Media URL or Asset Path" required>
                  <input defaultValue={editing === "new" ? "" : editing.mediaUrl} name="mediaUrl" placeholder="https://… or /images/vehicles/example.jpg" required />
                </Field>
                <Field className="admin-form-grid__wide" label="Caption / Description">
                  <textarea defaultValue={editing === "new" ? "" : editing.caption ?? ""} name="caption" rows={2} />
                </Field>
              </div>

              <label className="admin-toggle-row" style={{ marginTop: "1rem" }}>
                <span>
                  <strong>Publish to Website</strong>
                  <small>Make visible in public gallery.</small>
                </span>
                <input defaultChecked={editing === "new" ? true : editing.isPublished} name="isPublished" type="checkbox" />
              </label>

              <label className="admin-toggle-row">
                <span>
                  <strong>Featured Asset</strong>
                  <small>Highlight in premier showcase spots.</small>
                </span>
                <input defaultChecked={editing === "new" ? false : editing.isFeatured} name="isFeatured" type="checkbox" />
              </label>

              <div className="admin-form-actions" style={{ marginTop: "1.25rem" }}>
                <button className="admin-button admin-button--secondary" onClick={() => setEditing(null)} type="button">
                  Cancel
                </button>
                <button className="admin-button admin-button--primary" disabled={saving} type="submit">
                  {saving ? "Saving…" : "Save Media"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}

// =============================================================================
// SECTION 9: WEBSITE SETTINGS
// =============================================================================
interface SiteSettings {
  brand: string;
  tagline: string;
  description: string;
  phone: string;
  email: string;
  address: string;
  logo: string;
  seoTitle?: string;
  seoDescription?: string;
  socials?: Record<string, { url: string; hidden: boolean }>;
}

function SettingsManagement() {
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  const defaultSocials: Record<string, { url: string; hidden: boolean }> = {};
  DEFAULT_SOCIAL_PLATFORMS.forEach((platform) => {
    defaultSocials[platform.id] = { url: platform.url, hidden: platform.hidden };
  });

  useEffect(() => {
    let active = true;
    fetch("/api/admin/settings", { cache: "no-store" })
      .then(async (res) => {
        const payload = await res.json().catch(() => null);
        if (active && payload?.settings) {
          setSettings({
            brand: payload.settings.brand || siteConfig.brand.name,
            tagline: payload.settings.tagline || siteConfig.brand.tagline,
            description: payload.settings.description || "Premium self-drive and luxury car rentals in Madurai with transparent pricing.",
            phone: payload.settings.phone || siteConfig.contact.phone,
            email: payload.settings.email || "bookings@epicdrive.in",
            address: payload.settings.address || siteConfig.contact.address,
            logo: payload.settings.logo || "/images/brand/epicdrive-logo.svg",
            seoTitle: payload.settings.seoTitle || "EPICDRIVE - Car Rentals Madurai",
            seoDescription: payload.settings.seoDescription || "Book self-drive and luxury cars in Madurai.",
            socials: { ...defaultSocials, ...(payload.settings.socials ?? {}) },
          });
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const updateSocial = (id: string, updates: Partial<{ url: string; hidden: boolean }>) => {
    setSettings((current) => {
      if (!current) return current;
      const currentSocials = current.socials ?? {};
      const currentItem = currentSocials[id] ?? {
        url: DEFAULT_SOCIAL_PLATFORMS.find((p) => p.id === id)?.url ?? "",
        hidden: false,
      };
      return {
        ...current,
        socials: {
          ...currentSocials,
          [id]: { ...currentItem, ...updates },
        },
      };
    });
  };

  const saveSettings = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setStatusMessage("");

    try {
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "Unable to save settings.");

      // Sync with localStorage for instant live reactivity across public tabs
      try {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
        window.dispatchEvent(new Event(SETTINGS_CHANGE_EVENT));
      } catch {}

      setStatusMessage("Settings and footer configuration saved to MongoDB and synced live successfully!");
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Error saving settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return (
      <section className="admin-panel">
        <p className="admin-muted">Loading website settings from MongoDB…</p>
      </section>
    );
  }

  return (
    <>
      <PageIntro
        description="Configure your business identity, contact channels, SEO metadata, and footer social links stored in MongoDB."
        eyebrow="CONFIGURATION"
        title="Website Settings"
      />

      <form className="admin-panel admin-settings-form" onSubmit={saveSettings}>
        <div className="admin-form-section__title">
          <h3>Brand and contact information</h3>
          <p>These values power the website navigation, contact details, and footer.</p>
        </div>
        <div className="admin-form-grid">
          <Field label="Brand Name" required>
            <input
              onChange={(e) => setSettings({ ...settings, brand: e.target.value })}
              required
              value={settings.brand}
            />
          </Field>
          <Field label="Tagline" required>
            <input
              onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
              required
              value={settings.tagline}
            />
          </Field>
          <Field label="Contact Phone" required>
            <input
              onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
              required
              value={settings.phone}
            />
          </Field>
          <Field label="Contact Email" required>
            <input
              onChange={(e) => setSettings({ ...settings, email: e.target.value })}
              required
              type="email"
              value={settings.email}
            />
          </Field>
          <Field className="admin-form-grid__wide" label="Physical Address" required>
            <input
              onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              required
              value={settings.address}
            />
          </Field>
          <Field className="admin-form-grid__wide" label="Company Logo URL or Path">
            <input
              onChange={(e) => setSettings({ ...settings, logo: e.target.value })}
              value={settings.logo}
            />
          </Field>
        </div>

        <div className="admin-form-section__title" style={{ marginTop: "1.5rem" }}>
          <h3>SEO &amp; Metadata</h3>
          <p>Optimize search engine appearance and sharing previews.</p>
        </div>
        <div className="admin-form-grid">
          <Field className="admin-form-grid__wide" label="SEO Title">
            <input
              onChange={(e) => setSettings({ ...settings, seoTitle: e.target.value })}
              value={settings.seoTitle ?? ""}
            />
          </Field>
          <Field className="admin-form-grid__wide" label="SEO Meta Description">
            <textarea
              onChange={(e) => setSettings({ ...settings, seoDescription: e.target.value })}
              rows={2}
              value={settings.seoDescription ?? ""}
            />
          </Field>
        </div>

        <div className="admin-form-section__title" style={{ marginTop: "1.5rem" }}>
          <h3>Footer Social Media Links &amp; Visibility</h3>
          <p>Customize profile URLs and select which social media icons to show or hide in the website footer.</p>
        </div>

        <div className="admin-social-grid">
          {DEFAULT_SOCIAL_PLATFORMS.map((platform) => {
            const item = settings.socials?.[platform.id] ?? {
              url: platform.url,
              hidden: platform.hidden,
            };
            return (
              <div className="admin-social-card" key={platform.id}>
                <div className="admin-social-card__top">
                  <span className="admin-social-card__badge-title">
                    <strong>{platform.name}</strong>
                  </span>
                  <span
                    className={`admin-social-status ${item.hidden ? "admin-social-status--hidden" : "admin-social-status--visible"}`}
                  >
                    {item.hidden ? "Hidden in footer" : "Visible in footer"}
                  </span>
                </div>

                <div className="admin-social-card__fields">
                  <label className="admin-social-field">
                    <span>Profile URL:</span>
                    <input
                      onChange={(e) => updateSocial(platform.id, { url: e.target.value })}
                      placeholder={`https://${platform.id}.com/...`}
                      type="url"
                      value={item.url}
                    />
                  </label>

                  <label className="admin-social-checkbox-label">
                    <input
                      checked={item.hidden}
                      onChange={(e) => updateSocial(platform.id, { hidden: e.target.checked })}
                      type="checkbox"
                    />
                    <span>Hide {platform.name} icon from footer</span>
                  </label>
                </div>
              </div>
            );
          })}
        </div>

        {statusMessage ? (
          <p aria-live="polite" className="admin-settings-message" style={{ marginTop: "1rem" }}>
            {statusMessage}
          </p>
        ) : null}

        <div className="admin-form-actions" style={{ marginTop: "1.25rem" }}>
          <button className="admin-button admin-button--primary" disabled={saving} type="submit">
            {saving ? "Saving…" : "Save settings & update website"}
          </button>
        </div>
      </form>
    </>
  );
}
