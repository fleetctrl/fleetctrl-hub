import type { Job } from "@/server/cron";
import { cleanupEnrollmentRequests } from "./enrollment-requests";
import { cleanupRefreshTokens } from "./service";

export const deviceAuthJobs: Job[] = [
    { name: "enrollment-request-cleanup", schedule: "*/10 * * * *", run: (tx) => cleanupEnrollmentRequests(tx) },
    // Daily at 03:00 UTC.
    { name: "refresh-token-cleanup", schedule: "0 3 * * *", run: (tx) => cleanupRefreshTokens(tx) },
];
