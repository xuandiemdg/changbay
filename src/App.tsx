import { useState } from "react";
import { Menu, ScanLine, TextQuote, Ticket, X } from "lucide-react";
import type { PassengerRow } from "./types/passenger";
import type { NormalizedPassenger } from "./utils/passengerNormalizer";
import { ScannerWorkspace } from "./components/ScannerWorkspace";
import { NormalizerWorkspace } from "./components/NormalizerWorkspace";
import { TicketGeneratorWorkspace } from "./components/ticket/TicketGeneratorWorkspace";

type ActiveTab = "scanner" | "normalizer" | "ticket";

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("scanner");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [rows, setRows] = useState<PassengerRow[]>([]);

  const handleMergeToMainList = (items: NormalizedPassenger[]) => {
    const mapped: PassengerRow[] = items.map((item, idx) => ({
      id: `merged-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      docType: item.docType,
      fullName: item.fullName,
      dob: item.dob,
      gender: item.gender,
      docNumber: item.docNumber,
      expiryDate: item.expiryDate,
      nationality: item.nationality,
      status: "done",
      needsReview: !item.fullName || !item.dob,
    }));

    setRows((prev) => [...prev, ...mapped]);
    setActiveTab("scanner");
  };

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof ScanLine;
  }> = [
    {
      id: "scanner",
      label: "Quét CCCD & Hộ chiếu",
      icon: ScanLine,
    },
    {
      id: "normalizer",
      label: "Chuẩn hóa tên & ngày sinh",
      icon: TextQuote,
    },
    {
      id: "ticket",
      label: "Tool tạo mặt vé máy bay",
      icon: Ticket,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Mobile Top Header */}
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5 lg:hidden">
        <a
          href="https://changbay.vn"
          target="_blank"
          rel="noopener noreferrer"
          className="block shrink-0"
        >
          <img
            src="/assets/aistudio/logo_165c45dd.png"
            alt="CHANGBAY.VN"
            referrerPolicy="no-referrer"
            className="h-10 w-auto object-contain"
          />
        </a>

        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-label="Mở menu điều hướng"
          className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
        >
          {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? "bg-sky-50 text-sky-800"
                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      )}

      {/* Desktop Left Navigation Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white">
        {/* Large Brand Logo without adjacent text */}
        <div className="border-b border-slate-200 px-5 py-6 flex items-center justify-center">
          <a
            href="https://changbay.vn"
            target="_blank"
            rel="noopener noreferrer"
            title="CHANGBAY.VN"
            className="block w-full"
          >
            <img
              src="/assets/aistudio/logo_165c45dd.png"
              alt="CHANGBAY.VN"
              referrerPolicy="no-referrer"
              className="mx-auto w-full max-w-[208px] h-auto object-contain"
            />
          </a>
        </div>

        {/* Clean Sidebar Links */}
        <nav className="flex-1 space-y-1 px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? "bg-sky-50 text-sky-800"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? "text-sky-600" : "text-slate-400"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 px-4 py-4 text-xs text-slate-500">
          <p className="font-medium text-slate-700">Nghiệp vụ đặt vé máy bay</p>
          <p className="mt-1 leading-relaxed">
            Danh sách hiện có{" "}
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {rows.length}
            </span>{" "}
            hành khách.
          </p>
        </div>
      </aside>

      {/* Right Main Workspace */}
      <div className="flex flex-1 min-w-0 flex-col">
        {/* Top Workspace Header */}
        {activeTab !== "ticket" && (
          <div className="border-b border-slate-200 bg-white px-5 py-4 lg:px-7">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                {activeTab === "scanner"
                  ? "Quét ảnh CCCD & Hộ chiếu hàng loạt"
                  : "Chuẩn hóa tên có dấu & ngày tháng năm sinh"}
              </h1>

              <div className="flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap shrink-0">
                <span>{activeTab === "scanner" ? "Bảng hành khách" : "Công cụ chuyển đổi"}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-700">
                  {rows.length} hành khách trong danh sách
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7">
          {activeTab === "scanner" ? (
            <ScannerWorkspace rows={rows} setRows={setRows} />
          ) : activeTab === "normalizer" ? (
            <NormalizerWorkspace onMergeToMainList={handleMergeToMainList} />
          ) : (
            <TicketGeneratorWorkspace />
          )}
        </main>

        {/* Footer */}
        <footer className="border-t border-slate-200 bg-white px-5 py-4 text-center text-xs text-slate-600 lg:px-7">
          <p className="leading-relaxed">
            Copyright © 2026 by Mr. Đình Diệm -{" "}
            <a
              href="https://changbay.vn"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-bold text-sky-700 hover:text-sky-800 hover:underline"
            >
              CHANGBAY.VN
            </a>{" "}
            - Hotline:{" "}
            <a
              href="tel:0966666341"
              className="font-mono font-semibold text-slate-900 hover:text-sky-700 hover:underline tabular-nums"
            >
              0966.666.341
            </a>
          </p>
        </footer>
      </div>
    </div>
  );
}
