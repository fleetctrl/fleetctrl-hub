import { toast } from "sonner";

export async function copyConnection(id: number) {
  try {
    await navigator.clipboard.writeText(`"C:\\Program Files\\RustDesk\\RustDesk.exe" --connect ${id}`);
    toast.success("RustDesk command copied");
  } catch {
    toast.error("Clipboard unavailable");
  }
}
