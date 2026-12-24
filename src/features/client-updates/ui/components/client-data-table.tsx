"use client";

import { Overview, DeviceList } from "./rollout";
import { Settings, ImportRelease } from "./settings";
import { Releases } from "./releases";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { versionSortKey } from "@/lib/version-sort-key";
import { versionSchema } from "../../contract";
import { PageHeading } from "@/components/page-heading";

import { useState } from "react";
import { Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import { toast } from "sonner";
import { uploadFile as uploadStoredFile } from "@/features/files/ui";
import { useActiveClientUpdate, useClientUpdates, useRollout, useCreateClientUpdate } from "../api";

export function ClientUpdatesTable() {
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [version, setVersion] = useState("");
  const [notes, setNotes] = useState("");

  const api = useRollout();
  const [tab, changeTab] = useState("releases"),
    [filter, setFilter] = useState("all"),
    [pilot, setPilot] = useState<string | null>(null);
  const { progress, policy } = api;
  const data = progress.data;
  const versions = useClientUpdates();
  const activeUpdate = useActiveClientUpdate();

  const createUpdate = useCreateClientUpdate();

  const resetForm = () => {
    setUploadFile(null);
    setVersion("");
    setNotes("");
  };

  const handleUpload = async () => {
    if (!uploadFile || !version.trim()) {
      toast.error("Please provide a file and version");
      return;
    }

    if (!versionSchema.safeParse(version).success)
      return toast.error("Enter a version such as 2.5.3 or 2.5.3-rc.1");
    if (!uploadFile.name.toLowerCase().endsWith(".msi") || uploadFile.size > 256 * 1048576)
      return toast.error("Select an MSI up to 256 MB");
    setIsUploading(true);

    try {
      const uploadedFile = await uploadStoredFile(uploadFile);

      await createUpdate({
        version: version.trim(),
        storageId: uploadedFile.storageId,
        hash: uploadedFile.hash,
        byte_size: uploadedFile.size,
        file_name: uploadedFile.name,
        mime_type: uploadedFile.type,
        notes: notes.trim() || undefined,
      });

      toast.success("Client version uploaded successfully");
      setUploadDialogOpen(false);
      resetForm();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setIsUploading(false);
    }
  };

  const choices = (versions ?? [])
    .filter(
      (v) =>
        !v.is_active &&
        v.file_name?.toLowerCase().endsWith(".msi") &&
        (!activeUpdate || v.version_sort_key > versionSortKey(activeUpdate.version)),
    )
    .sort((a, b) => (a.version_sort_key < b.version_sort_key ? 1 : -1))
    .map((v) => ({ id: v._id, name: v.version }));
  return (
    <div className="flex w-full min-w-0 flex-col gap-5 pb-10">
      <PageHeading
        title="Client versions"
        description="Manage Windows releases and monitor installations."
      >
        <div className="flex flex-wrap gap-2">
          <ImportRelease api={api} />
          <Dialog
            open={uploadDialogOpen}
            onOpenChange={(open) => {
              if (!isUploading) {
                setUploadDialogOpen(open);
                if (!open) resetForm();
              }
            }}
          >
            <DialogTrigger asChild>
              <Button variant="outline">
                <Upload />
                Upload MSI
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Upload Client Version</DialogTitle>
                <DialogDescription>
                  Upload a new FleetCtrl client MSI. The hash will be calculated automatically for
                  integrity verification.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid gap-2">
                  <Label htmlFor="version">Version</Label>
                  <Input
                    id="version"
                    placeholder="2.5.3"
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="file">MSI package</Label>
                  <Input
                    id="file"
                    type="file"
                    accept=".msi"
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  />
                  {uploadFile && (
                    <p className="text-sm text-muted-foreground">
                      Selected: {uploadFile.name} ({(uploadFile.size / 1024 / 1024).toFixed(2)} MB)
                    </p>
                  )}
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="notes">Release Notes (optional)</Label>
                  <Textarea
                    id="notes"
                    placeholder="What's new in this version..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  disabled={isUploading}
                  onClick={() => {
                    setUploadDialogOpen(false);
                    resetForm();
                  }}
                >
                  Cancel
                </Button>
                <Button onClick={handleUpload} disabled={isUploading || !uploadFile || !version.trim()}>
                  {isUploading ? "Uploading..." : "Upload"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </PageHeading>

      {progress.error && (
        <p role="alert" className="text-sm text-destructive">
          {progress.error.message}
        </p>
      )}
      {data && (
        <Overview
          data={data}
          stable={activeUpdate?.version}
          control={api.control}
          show={(key) => {
            setFilter(key);
            changeTab("devices");
          }}
        />
      )}
      <Settings api={api} versions={choices} pilot={pilot} setPilot={setPilot} />
      <Tabs
        value={data ? tab : "releases"}
        onValueChange={(v) => {
          changeTab(v);
          setFilter("all");
        }}
      >
        <TabsList>
          <TabsTrigger value="releases">Releases {versions?.length ?? ""}</TabsTrigger>
          <TabsTrigger value="devices" disabled={!data}>
            Computers {data?.devices.length ?? ""}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="releases" className="mt-4">
          <Releases
            locked={!!policy}
            candidate={data?.run?.updateId}
            eligible={new Set(policy ? [] : choices.map((v) => v.id))}
            start={setPilot}
          />
        </TabsContent>
        {data && (
          <TabsContent value="devices" className="mt-4">
            <DeviceList key={data.version + filter} data={data} filter={filter} setFilter={setFilter} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
