// Public server API of the client-updates feature.
export { clientUpdateHeader, clientUpdatesDeviceRoutes, clientUpdatesPublicRoutes } from "./device.routes";
export { clientUpdatesAdminRoutes, type ClientUpdatesAdminRoutes } from "./admin.routes";
export { advanceAutomatic } from "./rollouts";
export { releaseJob } from "./jobs";
