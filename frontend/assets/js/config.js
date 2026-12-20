const meta = document.querySelector('meta[name="scw-api-base"]');

export const API_BASE = (meta?.content || "/api/v1").replace(/\/+$/, "");

export const APP_NAME = "CampusCycle";
export const APP_SUBTITLE = "Waste Reporting & Management";

export const ROLES = {
  user: "User",
  facility_manager: "Facility Manager",
  super_admin: "Super Admin",
};

export const HOME_BY_ROLE = {
  user: "/pages/user-dashboard.html",
  facility_manager: "/pages/facility-manager-dashboard.html",
  super_admin: "/pages/super-admin-dashboard.html",
};

export const STATUS_LABELS = {
  submitted: "Submitted",
  under_review: "Under Review",
  in_progress: "In Progress",
  resolved: "Resolved",
  rejected: "Rejected",
};

export const STATUS_ORDER = ["submitted", "under_review", "in_progress", "resolved", "rejected"];

export const STATUS_COLORS = {
  submitted: "#dc8a14",
  under_review: "#6366f1",
  in_progress: "#2e90fa",
  resolved: "#12b76a",
  rejected: "#d92d20",
};

export const PRIORITY_LABELS = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

export const PRIORITY_ORDER = ["low", "medium", "high", "urgent"];

export const PRIORITY_COLORS = {
  low: "#98a2b3",
  medium: "#2e90fa",
  high: "#ef6820",
  urgent: "#d92d20",
};

export const CATEGORY_COLORS = [
  "#0d5c44",
  "#2f9e6f",
  "#4e9b8f",
  "#2e90fa",
  "#6366f1",
  "#dc8a14",
  "#ef6820",
  "#98a2b3",
];

export const NAVIGATION = {
  user: [
    {
      label: "Overview",
      items: [
        {
          key: "user-dashboard",
          label: "My dashboard",
          href: "/pages/user-dashboard.html",
          icon: "layout-dashboard",
        },
      ],
    },
    {
      label: "Reporting",
      items: [
        {
          key: "complaint-create",
          label: "Report waste",
          href: "/pages/complaint-create.html",
          icon: "plus-circle",
        },
      ],
    },
    {
      label: "Account",
      items: [
        { key: "profile", label: "Profile", href: "/pages/profile.html", icon: "user" },
      ],
    },
  ],
  facility_manager: [
    {
      label: "Overview",
      items: [
        {
          key: "facility-manager-dashboard",
          label: "My dashboard",
          href: "/pages/facility-manager-dashboard.html",
          icon: "layout-dashboard",
        },
        {
          key: "fm-complaints",
          label: "Complaints",
          href: "/pages/facility-manager-complaints.html",
          icon: "clipboard-list",
        },
      ],
    },
    {
      label: "Account",
      items: [
        { key: "profile", label: "Profile", href: "/pages/profile.html", icon: "user" },
      ],
    },
  ],
  super_admin: [
    {
      label: "Overview",
      items: [
        {
          key: "super-admin-dashboard",
          label: "Dashboard",
          href: "/pages/super-admin-dashboard.html",
          icon: "layout-dashboard",
        },
      ],
    },
    {
      label: "Operations",
      items: [
        {
          key: "admin-complaints",
          label: "Complaints",
          href: "/pages/admin-complaints.html",
          icon: "clipboard-list",
        },
      ],
    },
    {
      label: "User Management",
      items: [
        {
          key: "admin-users",
          label: "Users",
          href: "/pages/admin-users.html",
          icon: "user",
        },
        {
          key: "admin-facility-managers",
          label: "Facility Managers",
          href: "/pages/admin-facility-managers.html",
          icon: "users",
        },
      ],
    },
    {
      label: "Configuration",
      items: [
        {
          key: "admin-departments",
          label: "Departments",
          href: "/pages/admin-departments.html",
          icon: "building-2",
        },
        {
          key: "admin-categories",
          label: "Categories & routing",
          href: "/pages/admin-categories.html",
          icon: "tags",
        },
        {
          key: "admin-locations",
          label: "Campus locations",
          href: "/pages/admin-locations.html",
          icon: "map-pin",
        },
      ],
    },
    {
      label: "Insights",
      items: [
        {
          key: "admin-reports",
          label: "Reports",
          href: "/pages/admin-reports.html",
          icon: "bar-chart-3",
        },
      ],
    },
    {
      label: "Account",
      items: [
        { key: "profile", label: "Profile", href: "/pages/profile.html", icon: "user" },
      ],
    },
  ],
};

export const PAGE_TITLES = {
  "user-dashboard": ["My dashboard", "Track your reports and campus waste activity"],
  "complaint-create": ["Report waste", "Tell us what needs attention on campus"],
  "complaint-detail": ["Complaint details", "Follow the report from submission to resolution"],
  "facility-manager-dashboard": ["Facility Manager dashboard", "Manage complaint resolution workflow"],
  "facility-manager-complaints": ["My complaints", "Complaints the admin assigned to you"],
  "super-admin-dashboard": ["Super Admin dashboard", "Campus-wide oversight and analytics"],
  "admin-complaints": ["All complaints", "Review reports and assign them to Facility Managers"],
  "admin-users": ["Users", "Manage user accounts"],
  "admin-facility-managers": ["Facility Managers", "Manage facility manager accounts"],
  "admin-departments": ["Departments", "Responsible teams and their complaint load"],
  "admin-categories": ["Categories & routing", "Waste types, defaults, and routing rules"],
  "admin-locations": ["Campus locations", "Buildings, areas, and floors used in reports"],
  "admin-reports": ["Reports & analytics", "Trends, hotspots, and exportable records"],
  profile: ["Profile", "Manage your account details"],
};
