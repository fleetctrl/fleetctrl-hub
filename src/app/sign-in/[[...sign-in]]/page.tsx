import { AcceptInvitation } from "@/features/auth/ui";
import { EnrollmentApproval } from "@/features/device-auth/ui";
import SignInForm from "./sign-in-form";

export const dynamic = "force-dynamic";

export default async function SignInPage({ params }: { params: Promise<{ "sign-in"?: string[] }> }) {
    const path = (await params)["sign-in"];
    if (path?.length === 1 && path[0] === "invite") return <AcceptInvitation />;
    if (path?.length === 2 && path[0] === "enroll") return <EnrollmentApproval key={path[1]} id={path[1]} />;
    return <SignInForm />;
}
