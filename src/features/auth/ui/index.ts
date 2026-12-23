"use client";

// Public UI API of the auth feature.
export { authClient, useIsAdministrator } from "./auth-client";
export { AccountPasskeys } from "./components/account-passkeys";
export { AccountPasswordForm } from "./components/account-password-form";
export { AccountProfileForm } from "./components/account-profile-form";
export { AccountTwoFactor } from "./components/account-two-factor";
export { DashboardAccess } from "./components/dashboard-access";
export { SignInForm } from "./components/sign-in-form";
export { verifyEnrollment } from "./api";
export { UsersPage } from "./components/users-page";
export { AcceptInvitation } from "./components/accept-invitation";
