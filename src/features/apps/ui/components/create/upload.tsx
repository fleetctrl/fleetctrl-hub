"use client";

import { useEffect, useRef, useState } from "react";
import { Archive, Package, Terminal, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { uploadWithProgress, type StoredFile } from "@/features/files/ui";

export function appIconUrl(id: string, fileId?: string | null) {
  return fileId
    ? `/api/admin/apps/${encodeURIComponent(id)}/icon/${encodeURIComponent(fileId)}`
    : undefined;
}

export function AppIcon({
  src,
  className,
}: {
  src?: string;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const size = "size-9 shrink-0";
  if (src && src !== failedSrc) {
    return (
      <img
        src={src}
        alt=""
        className={cn(size, "object-contain", className)}
        onError={() => setFailedSrc(src)}
      />
    );
  }

  return (
    <span
      className={cn(
        size,
        "inline-grid place-items-center rounded-lg bg-accent text-accent-foreground",
        className,
      )}
    >
      <Package className="size-1/2" />
    </span>
  );
}

// Persist a small raster thumbnail, never the source image or its metadata.
async function thumbnail(file: File) {
  const src = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Cannot process this image.");
    const scale = 96 / Math.max(image.naturalWidth, image.naturalHeight);
    const w = image.naturalWidth * scale,
      h = image.naturalHeight * scale;
    ctx.drawImage(image, (96 - w) / 2, (96 - h) / 2, w, h);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Cannot create icon."))),
        "image/png",
      ),
    );
    return {
      file: new File([blob], "icon.png", { type: "image/png" }),
      preview: canvas.toDataURL(),
    };
  } finally {
    URL.revokeObjectURL(src);
  }
}

type UploadProps = {
  kind: "icon" | "zip" | "script";
  label: string;
  file?: StoredFile;
  src?: string;
  onChange: (file?: StoredFile, preview?: string) => void;
  onBusy: (busy: boolean) => void;
};
export function FileSlot({
  kind,
  label,
  file,
  src,
  onChange,
  onBusy,
}: UploadProps) {
  const picker = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<{ name: string; percent: number }>();
  const archive = kind === "zip",
    image = kind === "icon";
  const accept = image
    ? ".png,.jpg,.jpeg,.webp,.ico"
    : archive
      ? ".zip"
      : ".ps1";
  const limit = image ? 10 : archive ? 5000 : 20;
  const hasFile = !!(file || src);
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );
  async function upload(files: FileList | null) {
    if (!files?.length || active.current) return;
    const input = files[0];
    if (
      files.length !== 1 ||
      !accept.split(",").some((ext) => input.name.toLowerCase().endsWith(ext))
    ) {
      setError("Choose one file (" + accept + ").");
      return;
    }
    if (input.size < (archive ? 1024 : 1) || input.size > limit * 1048576) {
      setError(
        `Choose a file between ${archive ? "1 KiB" : "1 B"} and ${limit} MiB.`,
      );
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setError("");
    onBusy(true);
    setPending({ name: input.name, percent: 0 });
    try {
      const data = image
        ? await thumbnail(input)
        : { file: input, preview: undefined };
      const uploaded = await uploadWithProgress(
        data.file,
        controller.signal,
        (percent) => setPending({ name: input.name, percent }),
      );
      if (!controller.signal.aborted) onChange(uploaded, data.preview);
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPending(undefined);
        onBusy(false);
      }
    }
  }
  const browse = () => picker.current?.click();
  const hint = image
    ? "PNG, JPG, WebP or ICO · up to 10 MiB"
    : archive
      ? "ZIP · 1 KiB to 5,000 MiB"
      : "Drop a .ps1 here · up to 20 MiB";
  return (
    <div
      className={cn(
        "min-w-0 rounded-lg border",
        drag && "border-primary bg-accent",
        !hasFile && kind !== "script" && "border-dashed",
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        void upload(e.dataTransfer.files);
      }}
    >
      <input
        hidden
        ref={picker}
        type="file"
        accept={accept}
        aria-label={label}
        onChange={(e) => {
          void upload(e.target.files);
          e.target.value = "";
        }}
      />
      {archive && !hasFile && !pending ? (
        <button
          type="button"
          onClick={browse}
          className="flex min-h-32 w-full items-center justify-center gap-4 rounded-lg bg-primary/5 p-4 text-left text-sm hover:bg-accent"
          style={{
            backgroundImage:
              "radial-gradient(color-mix(in srgb,var(--primary) 18%,transparent) 1px,transparent 1px)",
            backgroundSize: "14px 14px",
          }}
        >
          <span className="rounded-lg border bg-card p-3 text-primary">
            <Upload size={20} />
          </span>
          <span>
            Drop your ZIP here or{" "}
            <span className="font-medium text-primary">browse files</span>
            <small className="mt-1 block font-mono text-xs text-muted-foreground">
              {hint}
            </small>
          </span>
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-3 p-3">
          {image ? (
            <AppIcon src={src} />
          ) : (
            <span className="rounded-md bg-muted p-2 text-primary">
              {archive ? <Archive size={18} /> : <Terminal size={18} />}
            </span>
          )}
          <div className="min-w-32 flex-1 text-sm">
            <div className="font-medium">{label}</div>
            <div
              className="wrap-anywhere font-mono text-xs text-muted-foreground"
              aria-live="polite"
            >
              {pending
                ? `${pending.name} · ${pending.percent === 100 ? "Saving…" : pending.percent + "%"}`
                : file
                  ? `${file.name} · ${file.size < 1024 ? file.size + " B" : file.size < 1048576 ? (file.size / 1024).toFixed(1) + " KiB" : (file.size / 1048576).toFixed(1) + " MiB"}`
                  : src
                    ? "Current icon"
                    : hint}
            </div>
            {pending && (
              <progress
                className="mt-1 h-1.5 w-full accent-primary"
                max={100}
                value={pending.percent}
                aria-label="Upload progress"
              />
            )}
          </div>
          <div className="ml-auto flex items-center gap-1">
            {pending ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => active.current?.abort()}
              >
                Cancel
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant={hasFile ? "ghost" : "outline"}
                  onClick={browse}
                >
                  {hasFile ? "Replace" : image ? "Choose icon" : "Choose file"}
                </Button>
                {hasFile && (
                  <Button
                    type="button"
                    aria-label={"Remove " + label}
                    size="icon"
                    variant="ghost"
                    onClick={() => {
                      setError("");
                      onChange();
                    }}
                  >
                    <X />
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="px-3 pb-3 text-xs text-destructive">
          {error}
          {hasFile ? " Original file kept." : ""}
        </p>
      )}
    </div>
  );
}
