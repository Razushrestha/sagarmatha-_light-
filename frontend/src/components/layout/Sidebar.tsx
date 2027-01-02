"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, ShoppingCart, Package, Truck, Users,
  Calculator, BarChart3, TrendingUp, Shield, UserCog, FolderKanban,
  Bell, Settings, FileSearch, FileText, Receipt, ChevronLeft, ChevronRight, Zap, Palette, Coffee, Clock, LayoutGrid, Percent, Layers, BedDouble, Sparkles, Moon, Download, Barcode, Wrench, CalendarRange,
} from "lucide-react";
import { usePwa } from "@/components/pwa/PwaProvider";
import { PRODUCT, shopMonogram } from "@/lib/company";
import { useCalendar } from "@/context/CalendarContext";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useEffect, useState } from "react";
import { NAV_SHORTCUT_HINT } from "@/lib/navShortcuts";
import type { ShopModules } from "@/lib/industry";

const navigation = [
  { name: "POS / Sales", href: "/pos", icon: ShoppingCart, permission: "pos:access" },
  { name: "Sales List", href: "/sales", icon: FileSearch, permission: "invoice:read" },
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard, permission: "reports:view" },
  { name: "Quotations", href: "/quotations", icon: FileText, permission: "invoice:read", module: "quotations" },
  {
    name: "Inventory", icon: Package, permission: "product:read",
    children: [
      { name: "Products", href: "/inventory/products" },
      { name: "Categories", href: "/inventory/categories" },
      { name: "Stock Movements", href: "/inventory/movements" },
      { name: "Warehouses", href: "/inventory/warehouses" },
    ],
  },
  {
    name: "Purchases", icon: Truck, permission: "purchase:read",
    children: [
      { name: "Suppliers", href: "/suppliers" },
    ],
  },
  {
    name: "Customers", icon: Users, permission: "customer:read",
    children: [
      { name: "Customer List", href: "/customers" },
      { name: "Debtors", href: "/customers/debtors" },
      { name: "Customer Credit", href: "/customers/credit" },
    ],
  },
  { name: "Accounting", href: "/accounting", icon: Calculator, permission: "accounting:read" },
  { name: "Expenses", href: "/expenses", icon: Receipt, permission: "accounting:read" },
  { name: "Reports", href: "/reports", icon: BarChart3, permission: "reports:view" },
  { name: "Analytics", href: "/analytics", icon: TrendingUp, permission: "reports:view" },
  { name: "Paint shades", href: "/paint/shades", icon: Palette, permission: "product:read", module: "tinting" },
  { name: "Batches", href: "/paint/lots", icon: Layers, permission: "product:read", module: "tinting" },
  { name: "Challans", href: "/paint/challans", icon: Truck, permission: "invoice:read", module: "tinting" },
  { name: "Recipes", href: "/cafe/recipes", icon: Coffee, permission: "product:read", module: "recipes" },
  { name: "Tables", href: "/cafe/tables", icon: LayoutGrid, permission: "pos:access", module: "tables" },
  { name: "Happy hour", href: "/cafe/hours", icon: Percent, permission: "settings:manage", module: "recipes" },
  { name: "Cash shift", href: "/shifts", icon: Clock, permission: "pos:access", module: "shifts" },
  { name: "Hotel", href: "/hotel", icon: BedDouble, permission: "hotel:desk", module: "rooms" },
  { name: "Housekeeping", href: "/hotel/housekeeping", icon: Sparkles, permissions: ["hotel:desk", "hotel:housekeeping"], module: "housekeeping" },
  { name: "Hotel report", href: "/hotel/report", icon: BarChart3, permissions: ["reports:view", "hotel:desk"], module: "rooms" },
  { name: "Night audit", href: "/hotel/audit", icon: Moon, permission: "hotel:desk", module: "rooms" },
  { name: "Warranty", href: "/warranty", icon: Shield, permission: "product:read", module: "warranty" },
  { name: "Serial Units", href: "/music/serials", icon: Barcode, permissions: ["product:read", "serial:manage", "pos:access"], module: "serials" },
  { name: "Repair Jobs", href: "/music/repairs", icon: Wrench, permissions: ["repair:read", "repair:create", "repair:update"], module: "repairs" },
  { name: "Rentals", href: "/music/rentals", icon: CalendarRange, permissions: ["pos:access", "invoice:read", "serial:manage"], module: "rentals" },
  { name: "Partners", href: "/electricians", icon: Zap, permission: "customer:read", module: "partners", partnerItem: true },
  { name: "Employees", href: "/employees", icon: UserCog, permission: "users:manage" },
  { name: "Projects", href: "/projects", icon: FolderKanban, permission: "reports:view", module: "projects" },
  { name: "Notifications", href: "/notifications", icon: Bell },
  { name: "Settings", href: "/settings", icon: Settings, permission: "settings:manage" },
  { name: "Audit Logs", href: "/audit", icon: FileSearch, permission: "audit:view" },
];

const iconClass = "w-5 h-5 flex-shrink-0 text-gray-400";

function ShortcutHint({ href }: { href?: string }) {
  if (!href) return null;
  const hint = NAV_SHORTCUT_HINT[href];
  if (!hint) return null;
  return (
    <span className="ml-auto text-[10px] leading-none text-gray-500 whitespace-nowrap pl-1" title={hint}>
      {hint}
    </span>
  );
}

function isActiveHref(pathname: string, href: string, siblings: Array<{ href: string }> = []) {
  if (pathname === href) return true;
  if (!pathname.startsWith(`${href}/`)) return false;
  return !siblings.some(
    (sibling) =>
      sibling.href !== href &&
      sibling.href.startsWith(`${href}/`) &&
      (pathname === sibling.href || pathname.startsWith(`${sibling.href}/`))
  );
}

function groupForPath(pathname: string) {
  return navigation.find((item) =>
    item.children?.some((child) => isActiveHref(pathname, child.href, item.children))
  );
}

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export default function Sidebar({ collapsed, onToggleCollapse, mobileOpen = false, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const { user, hasPermission, hasModule } = useAuth();
  const { companyName } = useCalendar();
  const { standalone, install } = usePwa();
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const shopName = companyName || user?.companyName || user?.tenantName || PRODUCT.shortName;
  const monogram = shopMonogram(shopName);

  useEffect(() => {
    const match = groupForPath(pathname);
    setExpandedGroups(match ? [match.name] : []);
  }, [pathname]);

  const toggleGroup = (name: string) => {
    setExpandedGroups((prev) => (prev.includes(name) ? [] : [name]));
  };

  const partnerLabel = user?.partnerLabel?.plural || "Partners";
  const filteredNav = navigation
    .filter((item) => {
      const perms = item.permissions || (item.permission ? [item.permission] : []);
      if (!perms.length) return true;
      return hasPermission(...perms);
    })
    .filter((item) => !item.module || hasModule(item.module as keyof ShopModules))
    .map((item) => (item.partnerItem ? { ...item, name: partnerLabel } : item));

  const hideLabels = collapsed && !mobileOpen;

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 h-[100dvh] bg-sidebar text-white flex flex-col transition-transform duration-300 z-50 border-r border-brand-800 w-[min(260px,86vw)]",
        mobileOpen ? "translate-x-0" : "-translate-x-full",
        "lg:translate-x-0 lg:z-40",
        collapsed ? "lg:w-[72px]" : "lg:w-[260px]"
      )}
    >
      <div className="flex items-center gap-3 px-4 py-5 border-b border-white/10">
        <div className="w-10 h-10 rounded-lg bg-white flex items-center justify-center flex-shrink-0">
          <span className="text-brand-900 font-bold text-sm">{monogram}</span>
        </div>
        {!hideLabels && (
          <div className="overflow-hidden min-w-0">
            <h1 className="font-semibold text-sm leading-tight truncate">{shopName}</h1>
            <p className="text-[10px] text-gray-400 truncate">{PRODUCT.name}</p>
          </div>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
        {filteredNav.map((item) => {
          if (item.children) {
            const isExpanded = expandedGroups.includes(item.name);
            const isChildActive = item.children.some((c) => isActiveHref(pathname, c.href, item.children));

            return (
              <div key={item.name}>
                <button
                  onClick={() => !hideLabels && toggleGroup(item.name)}
                  className={cn(
                    "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors",
                    isChildActive
                      ? "text-white"
                      : "text-gray-400 hover:bg-sidebar-hover hover:text-white"
                  )}
                >
                  <item.icon className={iconClass} />
                  {!hideLabels && (
                    <>
                      <span className="flex-1 text-left">{item.name}</span>
                      <ShortcutHint href={item.children[0]?.href} />
                      <ChevronRight className={cn("w-4 h-4 text-gray-500 transition-transform shrink-0", isExpanded && "rotate-90")} />
                    </>
                  )}
                </button>
                {!hideLabels && isExpanded && (
                  <div className="ml-4 mt-1 space-y-0.5 border-l border-gray-700 pl-3">
                    {item.children.map((child) => (
                      <Link
                        key={child.href}
                        href={child.href}
                        onClick={onMobileClose}
                        className={cn(
                          "flex items-center px-3 py-2 rounded-lg text-sm transition-colors",
                          isActiveHref(pathname, child.href, item.children)
                            ? "bg-sidebar-active text-white font-medium"
                            : "text-gray-400 hover:text-white hover:bg-sidebar-hover"
                        )}
                      >
                        <span className="flex-1">{child.name}</span>
                        <ShortcutHint href={child.href} />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          const isActive = isActiveHref(pathname, item.href!);
          return (
            <Link
              key={item.href}
              href={item.href!}
              onClick={onMobileClose}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors",
                isActive
                  ? "bg-sidebar-active text-white font-medium"
                  : "text-gray-400 hover:bg-sidebar-hover hover:text-white"
              )}
            >
              <item.icon className={cn(iconClass, isActive && "text-white")} />
              {!hideLabels && (
                <>
                  <span className="flex-1">{item.name}</span>
                  <ShortcutHint href={item.href} />
                </>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10">
        {!standalone && (
          <button
            type="button"
            onClick={install}
            className="w-full mb-2 flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors text-sm font-medium"
          >
            <Download className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            {!hideLabels && <span>Download App</span>}
          </button>
        )}
        {!hideLabels && user && (
          <div className="px-3 py-2 mb-2">
            <p className="text-sm font-medium truncate">{user.name}</p>
            <p className="text-xs text-gray-400 capitalize">{user.role.replace("_", " ")}</p>
          </div>
        )}
        <button
          onClick={onToggleCollapse}
          className="hidden lg:flex w-full items-center justify-center gap-2 px-3 py-2 rounded-lg text-gray-400 hover:bg-sidebar-hover hover:text-white transition-colors text-sm"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" strokeWidth={1.75} /> : <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />}
          {!collapsed && <span>Collapse</span>}
        </button>
        <button
          onClick={onMobileClose}
          className="lg:hidden w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-gray-400 hover:bg-sidebar-hover hover:text-white transition-colors text-sm"
        >
          Close menu
        </button>
      </div>
    </aside>
  );
}
