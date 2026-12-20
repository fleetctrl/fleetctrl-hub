"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { authClient } from "@/features/auth/ui";

import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";

const authFormSchema = z.object({
    email: z.email("Please enter a valid email address"),
    password: z.string().min(8, "Password must be at least 8 characters"),
    name: z.string().optional(),
});

type AuthFormValues = z.infer<typeof authFormSchema>;

export default function SignInForm({ allowRegistration }: { allowRegistration: boolean }) {
    const [showPassword, setShowPassword] = useState(false);
    const router = useRouter();
    const [step, setStep] = useState<"signIn" | "signUp">("signIn");
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isCheckingSession, setIsCheckingSession] = useState(true);

    const { data: session, isPending, refetch } = authClient.useSession();

    const form = useForm<AuthFormValues>({
        resolver: zodResolver(authFormSchema),
        defaultValues: {
            email: "",
            password: "",
            name: "",
        },
        mode: "onBlur",
    });

    useEffect(() => {
        let isActive = true;

        refetch().finally(() => {
            if (isActive) {
                setIsCheckingSession(false);
            }
        });

        return () => {
            isActive = false;
        };
    }, [refetch]);

    // Redirect when authenticated
    useEffect(() => {
        if (!isCheckingSession && session?.user) {
            router.replace("/");
        }
    }, [isCheckingSession, session, router]);

    const onSubmit = async (data: AuthFormValues) => {
        setIsSubmitting(true);
        setError(null);

        try {
            if (step === "signUp") {
                if (!allowRegistration) {
                    setError("Registration is disabled");
                    setIsSubmitting(false);
                    return;
                }

                const result = await authClient.signUp.email({
                    email: data.email,
                    password: data.password,
                    name: data.name || data.email.split("@")[0],
                });

                if (result.error) {
                    setError(result.error.message || "Failed to create account");
                    setIsSubmitting(false);
                    return;
                }

                // Redirect after successful sign up
                router.replace("/");
                return;
            } else {
                const result = await authClient.signIn.email({
                    email: data.email,
                    password: data.password,
                });

                if (result.error) {
                    setError(result.error.message || "Invalid email or password");
                    setIsSubmitting(false);
                    return;
                }

                // Redirect after successful sign in
                router.replace("/");
                return;
            }
        } catch {
            setError(step === "signIn" ? "Invalid email or password" : "Failed to create account");
            setIsSubmitting(false);
        }
    };

    if (isPending || isCheckingSession) {
        return <Spinner aria-label="Checking session" className="mx-auto text-primary" />;
    }

    const signingIn = step === "signIn";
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
            placeholder: signingIn ? "Enter your password" : "At least 8 characters",
            autoComplete: signingIn ? "current-password" : "new-password",
        },
    ] as const;

    return (
        <div className="w-full">
            <h1 className="text-4xl font-semibold tracking-[-0.045em]">
                {signingIn ? "Welcome back" : "Create account"}
            </h1>
            <p className="mt-2 mb-9 text-muted-foreground">
                {signingIn ? "Sign in to your FleetCtrl account." : "Get started with FleetCtrl."}
            </p>
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-5">
                    {fields.map(({ name, label, icon: Icon, placeholder, autoComplete }) => {
                        if (name === "name" && signingIn) return null;
                        const password = name === "password";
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
                                                className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-muted-foreground"
                                            />
                                            <FormControl>
                                                <Input
                                                    className="h-12 rounded-md bg-transparent pr-11 pl-11 shadow-xs placeholder:text-muted-foreground/85"
                                                    type={
                                                        password && !showPassword
                                                            ? "password"
                                                            : name === "email"
                                                              ? "email"
                                                              : "text"
                                                    }
                                                    autoComplete={autoComplete}
                                                    placeholder={placeholder}
                                                    disabled={isSubmitting}
                                                    {...field}
                                                />
                                            </FormControl>
                                            {password && (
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
                        className="mt-2 h-12 w-full rounded-md bg-[#d9450f] text-[15px] font-semibold text-white hover:bg-[#bd3909]"
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? (
                            <>
                                <Spinner />
                                {signingIn ? "Signing in…" : "Creating account…"}
                            </>
                        ) : (
                            <>
                                {signingIn ? "Sign in" : "Create account"}
                                <ArrowRight className="size-[18px]" />
                            </>
                        )}
                    </Button>
                </form>
            </Form>
            {allowRegistration && (
                <p className="mt-7 text-center text-sm text-muted-foreground">
                    {signingIn ? "Don’t have an account?" : "Already have an account?"}{" "}
                    <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => {
                            setStep(signingIn ? "signUp" : "signIn");
                            setShowPassword(false);
                            setError(null);
                            form.clearErrors();
                        }}
                        className="cursor-pointer font-semibold text-primary hover:underline"
                    >
                        {signingIn ? "Sign up" : "Sign in"}
                    </button>
                </p>
            )}
        </div>
    );
}
