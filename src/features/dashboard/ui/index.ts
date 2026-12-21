"use client";

// Public UI API of the dashboard (composes the other features' UI hooks; owns no data).
export { DashboardContent } from "./components/dashboard-content";
export { PinProvider, PinnedComputers } from "./components/pinned-computers";
export { ComputerInspector, useInspectorTab } from "./components/computer-inspector";
