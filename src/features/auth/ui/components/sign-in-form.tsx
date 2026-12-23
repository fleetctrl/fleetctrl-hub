"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { ApiError } from "@/lib/api/call";
import { setupSchema } from "../../contract";
import { setupAdministrator, useSetupStatus } from "../api";
import { authClient, passkeyErrorMessage, supportsPasskeys } from "../auth-client";
import { TwoFactorForm } from "./two-factor-form";
import { ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, Mail, UserRound } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";

const setupFormSchema = setupSchema.extend({ confirm: z.string() }).refine(
    ({ password, confirm }) => password === confirm,
    { message: "Passwords do not match.", path: ["confirm"] },
);

const signInSchema = z.object({
    email: z.email("Please enter a valid email address"),
    password: z.string().min(1, "Enter your password"),
    name: z.string(),
    confirm: z.string(),
});

type AuthFormValues = z.infer<typeof setupFormSchema>;

export function SignInForm() {
    const router = useRouter();
    const { data: session, isPending } = authClient.useSession();
    const setup = useSetupStatus();
    const [error, setError] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [step, setStep] = useState<"credentials" | "passkey" | "two-factor">("credentials");
    const settingUp = setup.data?.available;

    const form = useForm<AuthFormValues>({
        resolver: zodResolver(settingUp ? setupFormSchema : signInSchema),
        defaultValues: { email: "", password: "", name: "", confirm: "" },
        mode: "onBlur",
    });
    const { isSubmitting } = form.formState;

    useEffect(() => {
        if (session?.user) router.replace("/");
    }, [session, router]);

    // Before the session check: refreshing the session must not discard a half-typed code.
    if (step === "two-factor") {
        return (
            <TwoFactorForm
                onVerified={() => router.replace("/")}
                onCancel={(message = "") => {
                    form.resetField("password");
                    setError(message);
                    setStep("credentials");
                }}
            />
        );
    }
    if (isPending || session || setup.isPending) {
        return <Spinner aria-label="Checking access" className="mx-auto text-primary" />;
    }
    if (setup.isError) {
        return (
            <div className="grid gap-4">
                <p role="alert">Unable to check whether this Hub is set up.</p>
                <Button onClick={() => setup.refetch()}>Try again</Button>
            </div>
        );
    }

    const onSubmit = async ({ name, email, password }: AuthFormValues) => {
        setError("");
        if (settingUp) {
            try {
                await setupAdministrator({ name, email, password });
            } catch (e) {
                setError(e instanceof ApiError ? e.message : "Unable to set up this Hub. Please try again.");
                if (e instanceof ApiError && e.status === 409) {
                    form.reset();
                    setShowPassword(false);
                    await setup.refetch();
                }
                return;
            }
        }

        try {
            const result = await authClient.signIn.email({ email, password });
            if (!result.error) {
                if ("twoFactorRedirect" in result.data) setStep("two-factor");
                else router.replace("/");
                return;
            }
            setError(result.error.message || "Invalid email or password");
        } catch {
            setError("Unable to sign in. Please try again.");
        }
        if (settingUp) {
            form.reset({ email, password: "", name: "", confirm: "" });
            setShowPassword(false);
            setError("Administrator created. Sign in to continue.");
            await setup.refetch();
        }
    };

    const signInWithPasskey = async () => {
        setError("");
        setStep("passkey");
        try {
            const result = await authClient.signIn.passkey();
            if (!result.error) {
                router.replace("/");
                return;
            }
            const code = "code" in result.error ? result.error.code : undefined;
            setError(
                code === "AUTH_CANCELLED"
                    ? "Passkey sign-in was canceled. Try again or use your password."
                    : code === "PASSKEY_NOT_FOUND"
                      ? "This passkey is not registered with this Hub. Use your password instead."
                      : passkeyErrorMessage(result.error) || "Unable to sign in with this passkey.",
            );
        } catch {
            setError("Unable to sign in. Please try again.");
        }
        setStep("credentials");
    };

    const busy = isSubmitting || step === "passkey";
    const fields = [
        {
            name: "name",
            label: "Name",
            icon: UserRound,
            placeholder: "Your name",
            autoComplete: "name",
        },
        {
            name: "email",
            label: "Email address",
            icon: Mail,
            placeholder: "you@company.com",
            autoComplete: "email",
        },
        {
            name: "password",
            label: "Password",
            icon: LockKeyhole,
            placeholder: settingUp ? "At least 8 characters" : "Enter your password",
            autoComplete: settingUp ? "new-password" : "current-password",
        },
        {
            name: "confirm",
            label: "Confirm password",
            icon: LockKeyhole,
            placeholder: "Repeat your password",
            autoComplete: "new-password",
        },
    ] as const;

    return (
        <div className="w-full">
            <div className="mb-6 grid gap-2">
                <h1 className="text-[22px] font-semibold tracking-tight">
                    {settingUp ? "Set up FleetCtrl Hub" : "Sign in to FleetCtrl"}
                </h1>
                {settingUp && (
                    <p className="text-sm text-muted-foreground">
                        Create the first administrator account. You can add or invite other users later.
                    </p>
                )}
            </div>
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-5">
                    {fields.map(({ name, label, icon: Icon, placeholder, autoComplete }) => {
                        if (!settingUp && (name === "name" || name === "confirm")) return null;
                        const password = name === "password" || name === "confirm";
                        return (
                            <FormField
                                key={name}
                                control={form.control}
                                name={name}
                                render={({ field }) => (
                                    <FormItem>
                                        <FormLabel>{label}</FormLabel>
                                        <div className="relative">
                                            <Icon
                                                aria-hidden
                                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                            />
                                            <FormControl>
                                                <Input
                                                    className="h-10 rounded-md bg-transparent pr-10 pl-10 shadow-xs placeholder:text-muted-foreground/85"
                                                    type={
                                                        password && !showPassword
                                                            ? "password"
                                                            : name === "email"
                                                              ? "email"
                                                              : "text"
                                                    }
                                                    autoComplete={autoComplete}
                                                    placeholder={placeholder}
                                                    disabled={busy}
                                                    {...field}
                                                />
                                            </FormControl>
                                            {name === "password" && (
                                                <button
                                                    type="button"
                                                    className="absolute inset-y-0 right-0 grid w-12 cursor-pointer place-items-center rounded-md text-muted-foreground hover:text-foreground"
                                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                                    onClick={() => setShowPassword(!showPassword)}
                                                >
                                                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                                </button>
                                            )}
                                        </div>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />
                        );
                    })}
                    {error && (
                        <div role="alert" className="text-sm font-medium text-destructive">
                            {error}
                        </div>
                    )}
                    <Button
                        type="submit"
                        className="mt-1 h-10 w-full rounded-md font-semibold"
                        disabled={busy}
                    >
                        {isSubmitting ? (
                            <>
                                <Spinner />
                                {settingUp ? "Creating administrator…" : "Signing in…"}
                            </>
                        ) : (
                            <>
                                {settingUp ? "Create administrator" : "Sign in"}
                                <ArrowRight className="size-[18px]" />
                            </>
                        )}
                    </Button>
                    {!settingUp && supportsPasskeys() && (
                        <Button
                            type="button"
                            variant="outline"
                            className="h-10 w-full rounded-md font-semibold"
                            disabled={busy}
                            onClick={() => void signInWithPasskey()}
                        >
                            {step === "passkey" ? <Spinner /> : <KeyRound />}
                            Sign in with a passkey
                        </Button>
                    )}
                </form>
            </Form>
        </div>
    );
}
