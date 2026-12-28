import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { releases, releaseScripts, tasks as taskTable } from "@/server/db/schema";
import { TestDevice } from "@/server/testing/device";
import { adminRequest, createTestServer, setupAdmin, TEST_API_URL, TEST_SITE_URL, type TestServer } from "@/server/testing/server";

// In-process end to end: the admin API seeds data, the device API serves it in the expected client format.

let server: TestServer;
let cookie: string;
let device: TestDevice;
const admin = (method: string, path: string, body?: unknown) => adminRequest(server, cookie, method, path, body);

async function upload(name: string, content: string | Buffer<ArrayBuffer>, contentType = "application/octet-stream") {
    const response = await server.app.request("/admin/files", {
        method: "PUT",
        headers: { Cookie: cookie, Origin: TEST_SITE_URL, "Content-Type": contentType, "X-File-Name": encodeURIComponent(name) },
        body: content,
    });
    expect(response.status).toBe(201);
    const file = await response.json();
    return { storageId: file.fileId, name: file.name, size: file.size, hash: file.sha256, type: file.contentType };
}

const sha256 = (content: string | Buffer) => createHash("sha256").update(content).digest("hex");

beforeAll(async () => {
    server = await createTestServer();
    cookie = await setupAdmin(server);
    const token = (await admin("POST", "/enrollment-tokens", { name: "flow", remainingUses: 2 })).body.token;
    device = await TestDevice.create({ request: async (path, init) => server.app.request(path, init) }, TEST_API_URL);
    expect((await device.enroll(token, "flow-pc")).status).toBe(201);
});

afterAll(async () => {
    await server.close();
});

describe("admin API", () => {
    test("requires a session", async () => {
        const response = await server.app.request("/admin/computers/all");
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ error: "You must be logged in to perform this action" });
    });

    test("lists the enrolled computer", async () => {
        const { status, body } = await admin("GET", "/computers?numItems=10");
        expect(status).toBe(200);
        expect(body).toEqual({ page: [expect.objectContaining({ id: device.deviceId, deviceId: device.deviceId, name: "flow-pc" })], continueCursor: expect.any(String), isDone: true });
        expect((await admin("GET", `/computers/${device.deviceId}`)).body).toEqual(expect.objectContaining({ id: device.deviceId, createdAt: expect.any(Number) }));
        expect((await admin("GET", "/computers/nope")).body).toBeNull();
    });

    test("RustDesk ID appears only in the computer detail after inventory sync", async () => {
        const path = `/computers/${device.deviceId}`;
        expect((await admin("GET", path)).body).not.toHaveProperty("rustdeskId");
        const response = await device.call("PATCH", "/computer/rustdesk-sync", { body: { rustdesk_id: "123456789" } });
        expect(response.status).toBe(200);
        const list = (await admin("GET", "/computers/all")).body;
        const table = (await admin("GET", "/computers?numItems=10")).body;
        expect((await admin("GET", path)).body.rustdeskId).toBe(123456789);
        expect((await device.call("PATCH", "/computer/hardware-sync", { body: { rustdesk_id: "9876543210" } })).status).toBe(200);
        expect((await admin("GET", path)).body.rustdeskId).toBe(9876543210);
        for (const computer of [list[0], table.page[0]]) {
            expect(computer.id).toBe(device.deviceId);
            expect(computer).not.toHaveProperty("rustdeskId");
            expect(computer).not.toHaveProperty("rustdeskID");
        }
    });

    test("computer details keep omitted sections and replace reported ones", async () => {
        const path = `/computers/${device.deviceId}/details`;
        const report = async (details: unknown) =>
            (await device.call("PATCH", "/computer/hardware-sync", { body: { details } })).status;
        expect((await admin("GET", path)).body).toBeNull();
        const git = { name: "Git", version: "2.50", scope: "machine" };
        const zoom = { name: "Zoom", scope: "user" };
        const security = { secure_boot: true, tpm_version: "2.0" };
        expect(await report({ security, applications: [git, zoom] })).toBe(200);
        expect(await report({ applications: [git], future_section: [1] })).toBe(200);
        expect((await device.call("PATCH", "/computer/hardware-sync", { body: {} })).status).toBe(200);
        expect((await admin("GET", path)).body).toEqual({ updatedAt: expect.any(Number), security, applications: [git] });
        expect(await report({ applications: [] })).toBe(200);
        expect(await report({ applications: [{ version: "1" }] })).toBe(400);
        expect((await admin("GET", path)).body).toMatchObject({ security, applications: [] });
        expect((await admin("GET", `/computers/${device.deviceId}`)).body).not.toHaveProperty("applications");
    });

    test("fleet software groups versions and lists who has them", async () => {
        const report = (applications: unknown) =>
            device.call("PATCH", "/computer/hardware-sync", { body: { login_user: "jane", details: { applications } } });
        const machine = { scope: "machine" };
        await report([
            { ...machine, name: "7-Zip 24.09 (x64)", version: "24.09", publisher: "Igor Pavlov", installed_on: "2025-11-03" },
            { ...machine, name: "7-Zip 25.01 (x64)", version: "25.01" },
            { ...machine, name: "7-zip 25.01 (x64)", version: "25.01" },
            { ...machine, name: "Microsoft .NET Runtime - 8.0.11 (x64)", version: "64.44.23253" },
            { ...machine, name: "Microsoft Visual C++ 2015-2022 (x64) - 14.38.33135", version: "14.38.33135" },
            { ...machine, name: "Tool (1.2.3)" },
            { ...machine, name: "1.2.3" },
        ]);
        const { status, body } = await admin("GET", "/software");
        expect(status).toBe(200);
        expect(body.map((item: { name: string }) => item.name)).toEqual([
            "1.2.3", "7-Zip (x64)", "Microsoft .NET Runtime (x64)", "Microsoft Visual C++ 2015-2022 (x64)", "Tool",
        ]);
        // One computer with two versions counts once.
        expect(body[1]).toEqual({
            key: "7-zip (x64)", name: "7-Zip (x64)", publisher: "Igor Pavlov", computers: 1,
            versions: [{ version: "25.01", computers: 1 }, { version: "24.09", computers: 1 }],
        });
        expect(body[4]).toEqual({ key: "tool", name: "Tool", computers: 1, versions: [{ computers: 1 }] });
        const installations = await admin("GET", `/software/installations?key=${encodeURIComponent("7-zip (x64)")}`);
        expect(installations.body).toHaveLength(3);
        expect(installations.body[2]).toEqual({
            computerId: device.deviceId, computerName: "flow-pc", loginUser: "jane",
            version: "24.09", installedOn: "2025-11-03", scope: "machine",
        });
        expect((await admin("GET", "/software/installations?key=missing")).body).toEqual([]);
        expect((await admin("GET", "/software/installations")).status).toBe(400);
    });

    test("domain errors keep their message", async () => {
        await admin("POST", "/groups/static", { displayName: "dup" });
        expect(await admin("POST", "/groups/static", { displayName: "dup" })).toEqual(expect.objectContaining({
            status: 400,
            body: { error: "A group with this name already exists" },
        }));
        expect((await admin("POST", "/groups/static", { description: 1 })).status).toBe(400);
    });
});

describe("win32 app delivery", () => {
    const installer = "MZ fake installer bytes";
    const requirementScript = "exit 0";
    const preScript = "Write-Host pre";
    let appId: string;
    let releaseId: string;
    let installerFileId: string;

    test("an assigned win32 release appears in /apps/assigned", async () => {
        const group = await admin("POST", "/groups/static", { displayName: "Office", memberIds: [device.deviceId] });
        const binary = await upload("setup.msi", installer);
        installerFileId = binary.storageId;
        expect(binary.type).toBe("application/x-msi");
        expect(binary.hash).toBe(sha256(installer));

        const created = await admin("POST", "/apps", {
            appInfo: { name: "Editor", publisher: "ACME" },
            release: {
                type: "win32", installBinary: { ...binary, hash: "browser-hash-is-ignored" }, installScript: "msiexec /i setup.msi",
                uninstallScript: "msiexec /x setup.msi", autoUpdate: true, version: "1.2.3",
                uninstallPreviousVersion: false, allowMultipleVersions: false,
            },
            requirement: { requirementScriptBinary: await upload("req.ps1", requirementScript), timeout: 30, runAsSystem: true },
            detection: { detections: [{ type: "file", path: "C:\\Editor\\editor.exe", fileType: "exists" }] },
            preScript: { scriptBinary: await upload("pre.ps1", preScript), engine: "powershell" },
            postScript: null,
            assignment: { installGroups: [{ groupId: group.body.id, groupType: "static", mode: "include" }], uninstallGroups: [] },
        });
        expect(created.status).toBe(200);
        appId = created.body;

        const response = await device.call("GET", "/apps/assigned");
        const { apps } = await response.json();
        releaseId = apps[0].releases[0].id;
        expect(apps).toEqual([{
            id: appId,
            display_name: "Editor",
            publisher: "ACME",
            auto_update: true,
            releases: [{
                id: releaseId,
                version: "1.2.3",
                assign_type: "include",
                action: "install",
                installer_type: "win32",
                uninstall_previous: false,
                win32: {
                    install_binary_path: installerFileId,
                    installer_name: "setup.msi",
                    hash: sha256(installer),
                    install_script: "msiexec /i setup.msi",
                    uninstall_script: "msiexec /x setup.msi",
                    install_binary_size: installer.length,
                },
                winget: null,
                detection_rules: [{ type: "file", config: { version: "1", operator: "exists", path: "C:\\Editor\\editor.exe" } }],
                requirements: [{ id: expect.any(String), script_name: "req.ps1", timeout_seconds: 30, run_as_system: true, hash: sha256(requirementScript) }],
                scripts: [{
                    _id: expect.any(String), _creationTime: expect.any(Number), release_id: releaseId, phase: "pre",
                    engine: "powershell", timeout_seconds: 60, run_as_system: true, script_name: "pre.ps1",
                    storage_id: expect.any(String), hash: sha256(preScript), byte_size: preScript.length,
                }],
            }],
        }]);
    });

    test("the dashboard icon endpoint requires a session and respects removal", async () => {
        const path = `/apps/${appId}`;
        const png = await upload("app.png", "thumbnail", "image/png");
        expect((await admin("PATCH", path, { iconFileId: installerFileId })).status).toBe(400);
        expect((await admin("PATCH", path, { iconFileId: png.storageId })).status).toBe(200);
        expect((await admin("GET", path)).body.iconFileId).toBe(png.storageId);
        const iconPath = `/admin${path}/icon/${png.storageId}`;
        const read = () => server.app.request(iconPath, { headers: { Cookie: cookie } });
        expect((await server.app.request(iconPath)).status).toBe(401);
        const icon = await read();
        expect(icon.headers.get("content-type")).toBe("image/png");
        expect(await icon.text()).toBe("thumbnail");
        expect((await admin("PATCH", path, { iconFileId: null })).status).toBe(200);
        expect((await read()).status).toBe(404);
    });

    test("only assigned devices can opt into and download the current icon", async () => {
        const path = `/apps/${appId}`;
        const png = await upload("app.png", "thumbnail", "image/png");
        const assigned = async (headers = {}) => (await (await device.call("GET", "/apps/assigned", { headers })).json()).apps[0];
        const optIn = { "X-FleetCtrl-App-Icons": "1" };
        const before = await assigned();
        const download = `/apps/icon/${releaseId}/${png.storageId}`;
        expect((await admin("PATCH", path, { iconFileId: png.storageId })).status).toBe(200);
        try {
            expect(await assigned()).toEqual(before);
            expect(await assigned(optIn)).toEqual({ ...before, icon_file_id: png.storageId });
            const icon = await device.call("GET", download);
            expect(icon.headers.get("content-type")).toBe("image/png");
            expect(await icon.text()).toBe("thumbnail");
            expect((await device.call("GET", `/apps/icon/${releaseId}/${installerFileId}`)).status).toBe(404);
            expect((await server.app.request(download)).status).toBe(401);

            const token = (await admin("POST", "/enrollment-tokens", { remainingUses: 1 })).body.token;
            const outsider = await TestDevice.create({ request: async (url, init) => server.app.request(url, init) }, TEST_API_URL);
            expect((await outsider.enroll(token, "icon-outsider")).status).toBe(201);
            expect((await outsider.call("GET", download)).status).toBe(404);

            await server.db.update(releases).set({ disabledAt: new Date() }).where(eq(releases.id, releaseId));
            expect((await device.call("GET", download)).status).toBe(404);
            await server.db.update(releases).set({ disabledAt: null }).where(eq(releases.id, releaseId));
            const replacement = await upload("next.png", "new", "image/png");
            expect((await admin("PATCH", path, { iconFileId: replacement.storageId })).status).toBe(200);
            expect((await device.call("GET", download)).status).toBe(404);
            expect((await assigned(optIn)).icon_file_id).toBe(replacement.storageId);
        } finally {
            await server.db.update(releases).set({ disabledAt: null }).where(eq(releases.id, releaseId));
            await admin("PATCH", path, { iconFileId: null });
        }
        expect(await assigned(optIn)).toEqual(before);
    });

    test("Fleet lists the assigned app before the first status report", async () => {
        const { status, body } = await admin("GET", `/apps/computer/${device.deviceId}`);
        expect(status).toBe(200);
        expect(body.staticGroups).toEqual([{ id: expect.any(String), name: "Office" }]);
        expect(body.dynamicGroups).toEqual([]);
        expect(body.apps).toEqual([{
            id: appId, name: "Editor", action: "install", version: "1.2.3",
            status: null, reportedVersion: null, error: null, reinstallPending: false,
        }]);
    });

    test("binaries are streamed with Content-Type and Content-Length", async () => {
        const download = await device.call("GET", `/apps/download/${releaseId}`);
        expect(download.status).toBe(200);
        expect(download.headers.get("content-type")).toBe("application/x-msi");
        expect(download.headers.get("content-length")).toBe(String(installer.length));
        expect(await download.text()).toBe(installer);

        const { apps } = await (await device.call("GET", "/apps/assigned")).json();
        const [requirement] = apps[0].releases[0].requirements;
        const [script] = apps[0].releases[0].scripts;
        expect(await (await device.call("GET", `/apps/requirement/download/${requirement.id}`)).text()).toBe(requirementScript);
        expect(await (await device.call("GET", `/apps/script/download/${script._id}`)).text()).toBe(preScript);
    });

    test("other devices cannot download it", async () => {
        const token = (await admin("POST", "/enrollment-tokens", { remainingUses: 1 })).body.token;
        const outsider = await TestDevice.create({ request: async (path, init) => server.app.request(path, init) }, TEST_API_URL);
        await outsider.enroll(token, "outsider");
        expect((await outsider.call("GET", `/apps/download/${releaseId}`)).status).toBe(404);
    });

    test("install state reports show up in the admin install status", async () => {
        const installedAt = Date.now() - 5000;
        const report = await device.call("PATCH", `/apps/release/${releaseId}/state`, { body: { status: "INSTALLED", installed_at: installedAt } });
        expect(await report.json()).toEqual({ status: "ok" });

        const fleet = await admin("GET", `/apps/computer/${device.deviceId}`);
        expect(fleet.body.apps).toEqual([expect.objectContaining({
            id: appId, status: "INSTALLED", reportedVersion: "1.2.3", statusUpdatedAt: expect.any(Number),
        })]);
        const summary = await admin("GET", `/apps/${appId}/installs/summary`);
        expect(summary.body).toEqual({ total: 1, byStatus: { PENDING: 0, INSTALLING: 0, INSTALLED: 1, ERROR: 0, UNINSTALLED: 0 } });
        const page = await admin("GET", `/apps/${appId}/installs?numItems=10`);
        expect(page.body.page).toEqual([expect.objectContaining({
            computerId: device.deviceId, computerName: "flow-pc", releaseVersion: "1.2.3", status: "INSTALLED", installedAt,
        })]);
        const table = await admin("GET", "/apps/table?numItems=10");
        expect(table.body.page[0]).toEqual(expect.objectContaining({ id: appId, installedCount: 1, groupsCount: 1, groups: [{ id: expect.any(String), name: "Office" }] }));
    });

    test("legacy user scripts stay flagged and cannot be promoted by editing or copying", async () => {
        await server.db.update(releaseScripts).set({ runAsSystem: false }).where(eq(releaseScripts.releaseId, releaseId));
        const assigned = async () => (await (await device.call("GET", "/apps/assigned")).json()).apps[0].releases[0];
        const [legacy] = (await assigned()).scripts;
        expect(legacy.run_as_system).toBe(false);
        const input = {
            type: "win32", version: "1.2.3", uninstall_previous: false,
            installBinary: { storageId: installerFileId, name: "installer.zip", size: 0, hash: "x", type: "application/zip" },
            detections: [], assignments: { installGroups: [], uninstallGroups: [] },
            postScript: {
                engine: "powershell", runAsSystem: true,
                scriptBinary: { storageId: legacy.storage_id, name: "legacy.ps1", size: 0, hash: "x", type: "text/plain" },
            },
        };
        const edit = (body: unknown) => admin("PATCH", `/apps/releases/${releaseId}`, body);
        expect((await edit(input)).status).toBe(400);
        expect((await admin("POST", `/apps/${appId}/releases`, { ...input, version: "2.0.0" })).status).toBe(400);
        expect((await assigned()).scripts).toEqual([legacy]);

        const replacement = await upload("replacement.ps1", "Write-Host replacement");
        const updated = { ...input, postScript: { engine: "powershell", scriptBinary: replacement } };
        expect((await edit({ ...input, postScript: { ...updated.postScript, runAsSystem: false } })).status).toBe(400);
        expect((await edit({ ...input, requirements: { requirementScriptBinary: replacement, runAsSystem: false }, postScript: null })).status).toBe(400);
        const page = await admin("GET", `/apps/${appId}/releases?numItems=10`);
        const groupId = page.body.page[0].computer_group_releases[0].group_id;
        expect((await edit({
            ...updated,
            requirements: { requirementScriptBinary: replacement },
            assignments: { installGroups: [{ groupId, groupType: "static", mode: "include" }], uninstallGroups: [] },
        })).status).toBe(200);
        expect(await assigned()).toMatchObject({
            requirements: [{ run_as_system: true }],
            scripts: [{ phase: "post", storage_id: replacement.storageId, run_as_system: true }],
        });
    });

    test("editing a release keeps the stored installer metadata", async () => {
        const releasesPage = await admin("GET", `/apps/${appId}/releases?numItems=10`);
        const release = releasesPage.body.page[0];
        expect(release.win32_releases[0]).toEqual(expect.objectContaining({ install_binary_storage_id: installerFileId, installer_name: "setup.msi" }));
        expect(release.computer_group_releases[0].computer_groups).toEqual(expect.objectContaining({ _id: expect.any(String), display_name: "Office" }));

        // The release sheet re-sends unchanged files with placeholder names.
        const updated = await admin("PATCH", `/apps/releases/${releaseId}`, {
            type: "win32", version: "1.2.4", uninstall_previous: true,
            installBinary: { storageId: installerFileId, name: "installer.zip", size: 0, hash: "x", type: "application/zip" },
            detections: [], assignments: {
                installGroups: release.computer_group_releases.map((row: { group_id: string }) => ({ groupId: row.group_id, groupType: "static", mode: "include" })),
                uninstallGroups: [],
            },
        });
        expect(updated.body).toEqual({ success: true });
        const { apps } = await (await device.call("GET", "/apps/assigned")).json();
        expect(apps[0].releases[0]).toEqual(expect.objectContaining({ version: "1.2.4", uninstall_previous: true, requirements: [], scripts: [] }));
        expect(apps[0].releases[0].win32).toEqual(expect.objectContaining({ installer_name: "setup.msi", hash: sha256(installer) }));
    });

    test("deleting the app removes it from the device", async () => {
        expect((await admin("DELETE", `/apps/${appId}`)).body).toEqual({ success: true });
        expect(await (await device.call("GET", "/apps/assigned")).json()).toEqual({ apps: [] });
    });
});

describe("client self-update", () => {
    test("outdated clients get X-Client-Update and can download the MSI", async () => {
        const msi = Buffer.alloc(1024);
        msi.write("d0cf11e0a1b11ae1",0,"hex");
        msi.writeUInt16LE(9,30);
        msi.write("84100c0000000000c000000000000046",592,"hex");
        const invalid = await upload("fake.msi","MZ");
        expect((await admin("POST","/client-updates",{version:"9.9.9",storageId:invalid.storageId})).status).toBe(400);
        const file = await upload("FleetCtrl.msi", msi, "application/octet-stream");
        const id = (await admin("POST", "/client-updates", { version: "9.9.9", storageId: file.storageId, file_name: "FleetCtrl.msi" })).body;
        expect((await device.call("GET", "/tasks", { headers: { "X-Client-Version": "1.0.0" } })).headers.get("x-client-update")).toBeNull();
        const installerPath = "/admin/client-updates/installer";
        const getInstaller = () => server.app.request(installerPath, { headers: { Cookie: cookie } });
        expect((await getInstaller()).status).toBe(404);
        await admin("POST", `/client-updates/${id}/activate`);
        expect((await server.app.request(installerPath)).status).toBe(401);
        expect((await admin("GET", "/client-updates/active")).body.hasInstaller).toBe(true);
        const installer = await getInstaller();
        expect(installer.headers.get("Content-Disposition")).toBe('attachment; filename="FleetCtrl.msi"');
        expect(Buffer.from(await installer.arrayBuffer())).toEqual(msi);

        const response = await device.call("GET", "/tasks", { headers: { "X-Client-Version": "1.0.0" } });
        const header = JSON.parse(response.headers.get("x-client-update") ?? "null");
        expect(header).toEqual({ version: "9.9.9", id: `${id}.msi`, hash: sha256(msi) });
        expect((await device.call("GET", "/tasks", { headers: { "X-Client-Version": "9.9.9" } })).headers.get("x-client-update")).toBeNull();

        expect(await (await server.app.request("/client/version")).json()).toEqual(header);
        const download = await device.call("GET", `/client/download/${header.id}`);
        expect(download.status).toBe(200);
        expect(Buffer.from(await download.arrayBuffer())).toEqual(msi);
        expect((await device.call("GET", "/client/download/unknown")).status).toBe(404);

        const second = await upload("FleetCtrl2.msi", msi);
        const secondId = (await admin("POST", "/client-updates", { version: "v10.0.0", storageId: second.storageId })).body;
        const group = await admin("POST","/groups/static",{displayName:"Pilot",memberIds:[device.deviceId]});
        const pilot = await admin("POST","/client-updates/rollout",{updateId:secondId,groupId:group.body.id,dynamic:false,automatic:false});
        expect(pilot.status).toBe(200);
        const offered = async (version:string) => (await device.call("GET","/tasks",{headers:{"X-Client-Version":version}})).headers.get("x-client-update");
        expect(await offered("9.9.9")).toContain("10.0.0");
        expect(await offered("11.0.0")).toBeNull();
        expect(await (await server.app.request("/client/version")).json()).toEqual(header);
        const report = await device.call("POST","/client/status",{body:{id:secondId+".msi",status:"failed",message:"blocked"}});
        expect(report.status).toBe(200);
        expect(await offered("9.9.9")).toBeNull();
        const progress = await admin("GET","/client-updates/progress");
        expect(progress.body.run.paused).toBe(true);
        expect(progress.body.devices[0].message).toBe("blocked");
        for (const action of ["resume","advance","stop"]) {
            expect((await admin("POST","/client-updates/control",{id:pilot.body,wave:action==="stop"?1:0,action})).status).toBe(200);
        }
        await admin("POST", `/client-updates/${secondId}/activate`);
        const versions = await admin("GET", "/client-updates?numItems=10");
        expect(versions.body.page.map((row: { version: string; is_active: boolean }) => [row.version, row.is_active]))
            .toEqual([["10.0.0", true], ["9.9.9", false]]);
    });
});

describe("tasks", () => {
    test.each(["SET_PASSWD", "SET_NETWORK_STRING"])("admin cannot queue %s", async (taskType) => {
        const taskData = taskType === "SET_PASSWD" ? { password: "x" } : { networkString: "x" };
        const response = await admin("POST", "/tasks", { computerId: device.deviceId, taskType, taskData });
        expect(response.status).toBe(410);
        expect(await (await device.call("GET", "/tasks")).json()).toEqual({ tasks: [] });
    });

    test("previously queued tasks reach the device and report back", async () => {
        if (!device.deviceId) throw new Error("Missing enrolled device");
        const [body] = await server.db.insert(taskTable).values({
            computerId: device.deviceId,
            taskType: "SET_PASSWD",
            status: "PENDING",
            taskData: { password: "x" },
        }).returning({ id: taskTable.id });
        const { tasks } = await (await device.call("GET", "/tasks")).json();
        expect(tasks).toEqual([{ id: body.id, created_at: expect.any(Number), status: "PENDING", task: "SET_PASSWD", task_data: { password: "x" } }]);
        expect(await (await device.call("PATCH", `/task/${body.id}`, { body: { status: "SUCCESS" } })).json()).toEqual({ status: "ok" });
        const history = (await admin("GET", `/tasks/computer/${device.deviceId}`)).body;
        expect(history).toEqual([expect.objectContaining({ id: body.id, status: "SUCCESS", finishAt: expect.any(Number) })]);
        expect(history[0]).not.toHaveProperty("taskData");
        expect((await device.call("PATCH", "/task/unknown", { body: { status: "SUCCESS" } })).status).toBe(500);
    });
});

describe("dynamic groups", () => {
    test("inventory changes move the computer between dynamic groups", async () => {
        const created = await admin("POST", "/groups/dynamic", {
            displayName: "Windows 11",
            ruleExpression: { property: "os", operator: "contains", value: "Windows 11" },
        });
        const members = async () => (await admin("GET", `/groups/dynamic/${created.body.id}/members?numItems=10`)).body.page;
        expect(await members()).toEqual([]);

        await device.call("PATCH", "/computer/hardware-sync", { body: { os: "Microsoft Windows 11 Pro" } });
        expect(await members()).toEqual([expect.objectContaining({ computerId: device.deviceId, computer: expect.objectContaining({ name: "flow-pc" }) })]);
        expect((await admin("GET", "/groups/dynamic")).body[0]).toEqual(expect.objectContaining({ memberCount: 1, createdAt: expect.any(String) }));

        await device.call("PATCH", "/computer/hardware-sync", { body: { os: "Windows 10" } });
        expect(await members()).toEqual([]);
        expect((await admin("POST", "/groups/dynamic/refresh-all")).body).toEqual({ groups: 1, added: 0, removed: 0 });
    });
});

describe("computer deletion", () => {
    test("cascades and revokes the device", async () => {
        expect((await admin("DELETE", `/computers/${device.deviceId}`)).body).toEqual({ success: true });
        expect((await server.app.request(`/devices/${device.deviceId}/is-enrolled`)).status).toBe(404);
        expect((await device.refresh()).status).toBe(401);
    });
});
