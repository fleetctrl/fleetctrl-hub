import { and, asc, desc, eq, gt, inArray, notInArray, or, sql } from "drizzle-orm";
import { findNetworkPeers, getComputer, isComputerOnline } from "@/features/computers/server";
import type { Database } from "@/server/db/client";
import { DomainError, NotFoundError } from "@/server/http/errors";
import { isActiveTask, POWER_TASKS, TASK_STATUSES, type PowerTask, type TaskStatus } from "../contract";
import { tasks, wakeRequests, type TaskRow } from "./schema";

const isTaskStatus = (value: string): value is TaskStatus => TASK_STATUSES.some((status) => status === value);

const REQUEST_TIMEOUT = 5 * 60 * 1000;
/** A synchronization also installs applications. */
const SYNC_TIMEOUT = 60 * 60 * 1000;
const freshRequest = () => gt(tasks.createdAt, new Date(Date.now() - REQUEST_TIMEOUT));

type TaskType = TaskRow["taskType"];

/** Tasks that expire and that a device must claim before running them. */
const CLAIMED_TASKS = [...POWER_TASKS, "WAKE", "SYNC"] as const;
const isClaimedTask = (type: string) => CLAIMED_TASKS.some((value) => value === type);

/** Carries the ID of a computer that has new tasks to its open event stream. */
export const TASK_CHANNEL = "device_tasks";

/** The only way to create tasks: the devices learn about them when the transaction commits. */
async function insertTasks(tx: Database, values: (typeof tasks.$inferInsert)[]) {
    const rows = await tx.insert(tasks).values(values).returning();
    for (const row of rows) await tx.execute(sql`select pg_notify(${TASK_CHANNEL}, ${row.computerId})`);
    return rows;
}

async function getLatestTask(db: Database, computerId: string, types: readonly TaskType[]) {
    const [task] = await db.select().from(tasks)
        .where(and(eq(tasks.computerId, computerId), inArray(tasks.taskType, [...types])))
        .orderBy(desc(tasks.createdAt), desc(tasks.id)).limit(1);
    return task ? toTaskItem(task) : null;
}

/** Locks one kind of request for a computer, even when it has none yet, and returns the computer. */
async function lockComputer(tx: Database, kind: string, computerId: string) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${kind + ":" + computerId}))`);
    const computer = await getComputer(tx, computerId);
    if (!computer) throw new NotFoundError("Computer not found");
    return computer;
}

export const getLatestPowerTask = (db: Database, computerId: string) => getLatestTask(db, computerId, POWER_TASKS);
export const getLatestSyncTask = (db: Database, computerId: string) => getLatestTask(db, computerId, ["SYNC"]);

export async function queuePowerTask(db: Database, computerId: string, taskType: PowerTask) {
    return db.transaction(async (tx) => {
        const computer = await lockComputer(tx, "power", computerId);
        if (!isComputerOnline(computer)) throw new DomainError("This computer is offline.", 409);
        if (isActiveTask((await getLatestPowerTask(tx, computerId))?.status)) {
            throw new DomainError("A power request is already in progress.", 409);
        }
        const [task] = await insertTasks(tx, [{ computerId, taskType, createdAt: new Date(), status: "PENDING" }]);
        return toTaskItem(task);
    });
}

export async function queueSyncTask(db: Database, computerId: string) {
    return db.transaction(async (tx) => {
        const computer = await lockComputer(tx, "sync", computerId);
        if (!isComputerOnline(computer)) throw new DomainError("This computer is offline.", 409);
        // Clients that open an event stream are also the ones that know SYNC tasks.
        if (!computer.connectionId) {
            throw new DomainError("The client on this computer is too old. Update it to synchronize from the Hub.", 409);
        }
        // A running one doesn't block: the PC may have been turned off in the middle, and the client joins them.
        if ((await getLatestSyncTask(tx, computerId))?.status === "PENDING") {
            throw new DomainError("A synchronization is already waiting for this computer.", 409);
        }
        const [task] = await insertTasks(tx, [{ computerId, taskType: "SYNC", createdAt: new Date(), status: "PENDING" }]);
        return toTaskItem(task);
    });
}

export async function cancelPowerTask(db: Database, taskId: string) {
    const [task] = await db.update(tasks).set({ status: "CANCELLED", finishAt: new Date() })
        .where(and(
            eq(tasks.id, taskId),
            inArray(tasks.taskType, POWER_TASKS),
            eq(tasks.status, "PENDING"),
            freshRequest(),
        )).returning();
    if (!task) throw new DomainError("The request is no longer waiting and can’t be cancelled.", 409);
    return toTaskItem(task);
}

/** How many PCs send the packet, in case some of them are asleep or have moved to another network. */
const WAKE_SENDERS = 3;

export async function queueWakeRequest(db: Database, computerId: string) {
    return db.transaction(async (tx) => {
        const computer = await lockComputer(tx, "wake", computerId);
        if (isComputerOnline(computer)) throw new DomainError("This computer is already online.", 409);
        if (!computer.mac) {
            throw new DomainError("This computer hasn’t reported its MAC address. Update its client and start it once.", 409);
        }
        if ((await getLatestWakeRequest(tx, computerId))?.status === "PENDING") {
            throw new DomainError("A wake request is already in progress.", 409);
        }
        const senders = await findNetworkPeers(tx, computer, WAKE_SENDERS);
        if (senders.length === 0) {
            throw new DomainError("No online PC on the same network can wake this computer.", 409);
        }
        const createdAt = new Date();
        const [request] = await tx.insert(wakeRequests).values({ computerId, createdAt }).returning();
        await insertTasks(tx, senders.map((sender) => ({
            computerId: sender.id,
            taskType: "WAKE",
            taskData: { mac: computer.mac },
            wakeRequestId: request.id,
            createdAt,
            status: "PENDING",
        })));
        return getLatestWakeRequest(tx, computerId);
    });
}

/**
 * State of the newest wake request. Wake-on-LAN has no reply, so a request succeeds only when the
 * computer checks in after it was made.
 */
export async function getLatestWakeRequest(db: Database, computerId: string) {
    const [request] = await db.select().from(wakeRequests).where(eq(wakeRequests.computerId, computerId))
        .orderBy(desc(wakeRequests.createdAt), desc(wakeRequests.id)).limit(1);
    if (!request) return null;
    const computer = await getComputer(db, computerId);
    const rows = await db.select().from(tasks).where(eq(tasks.wakeRequestId, request.id));
    const createdAt = request.createdAt.getTime();
    const senders = rows.map(toTaskItem);
    const packetSent = senders.some((task) => task.status === "SUCCESS");
    const result = (status: "PENDING" | "SUCCESS" | "ERROR", error?: string) =>
        ({ id: request.id, createdAt, status, packetSent, error });

    if ((computer?.lastConnection?.getTime() ?? 0) > createdAt) return result("SUCCESS");
    if (!packetSent && !senders.some((task) => isActiveTask(task.status))) {
        const reason = senders.find((task) => task.error)?.error;
        return result("ERROR", reason ? `The wake-up packet wasn’t sent: ${reason}` : "The wake-up packet wasn’t sent.");
    }
    if (Date.now() >= createdAt + REQUEST_TIMEOUT) {
        return result("ERROR", packetSent
            ? "The packet was sent, but the PC didn’t come online. Check that Wake-on-LAN is enabled on it."
            : "No PC confirmed sending the wake-up packet.");
    }
    return result("PENDING");
}

/** Pending tasks in the device API shape (`created_at` in epoch ms). */
export async function getPendingTasks(db: Database, computerId: string) {
    const rows = await db
        .select()
        .from(tasks)
        .where(and(
            eq(tasks.computerId, computerId),
            eq(tasks.status, "PENDING"),
            or(notInArray(tasks.taskType, [...CLAIMED_TASKS]), freshRequest()),
        ))
        .orderBy(asc(tasks.createdAt), asc(tasks.id));
    return rows.map((task) => ({
        id: task.id,
        created_at: task.createdAt.getTime(),
        status: task.status,
        task: task.taskType,
        task_data: task.taskData ?? undefined,
    }));
}

/** Status report from the device that owns the task. A rejected transition of a claimed task returns false. */
export async function updateTaskStatus(
    db: Database,
    args: { taskId: string; computerId: string; status: string; error: string | null },
) {
    if (!isTaskStatus(args.status)) {
        throw new Error("Invalid task status");
    }

    const [task] = await db.select().from(tasks).where(eq(tasks.id, args.taskId));
    if (!task || task.computerId !== args.computerId) {
        throw new Error("Task not found or access denied");
    }

    const now = new Date();
    const updates: Partial<typeof tasks.$inferInsert> = { status: args.status };
    if (args.error != null) {
        updates.error = args.error;
    }
    if (args.status === "SUCCESS" || args.status === "ERROR") {
        updates.finishAt = now;
    } else if (args.status === "IN_PROGRESS") {
        updates.startedAt = now;
    }

    // Only the first successful claim authorizes execution. A lost response must
    // never allow the same command to run again after a reboot.
    if (isClaimedTask(task.taskType)) {
        if (args.status === "PENDING") return false;
        const expected = args.status === "IN_PROGRESS"
            ? and(eq(tasks.status, "PENDING"), freshRequest())
            : eq(tasks.status, "IN_PROGRESS");
        const [updated] = await db.update(tasks).set(updates)
            .where(and(eq(tasks.id, task.id), expected)).returning({ id: tasks.id });
        return !!updated;
    }

    await db.update(tasks).set(updates).where(eq(tasks.id, task.id));
    return true;
}

function toTaskItem(task: TaskRow) {
    // A PC can lose connectivity before reporting the result. Timed-out
    // requests stop blocking new actions without being retried automatically.
    const timeout = task.startedAt && task.taskType === "SYNC" ? SYNC_TIMEOUT : REQUEST_TIMEOUT;
    const deadline = (task.startedAt ?? task.createdAt).getTime() + timeout;
    const timedOut = isClaimedTask(task.taskType) && isActiveTask(task.status) && Date.now() >= deadline;
    const status: TaskRow["status"] = timedOut ? "ERROR" : task.status;
    const timeoutMessage = task.startedAt ? "The PC did not report a result." : "Request expired before the PC picked it up.";
    return {
        id: task.id,
        createdAt: task.createdAt.getTime(),
        status,
        taskType: task.taskType,
        error: timedOut ? timeoutMessage : task.error ?? undefined,
        startedAt: task.startedAt?.getTime(),
        finishAt: timedOut ? deadline : task.finishAt?.getTime(),
    };
}

export async function getTasksByComputer(db: Database, computerId: string) {
    const rows = await db
        .select()
        .from(tasks)
        .where(eq(tasks.computerId, computerId))
        .orderBy(asc(tasks.createdAt), asc(tasks.id));
    return rows.map(toTaskItem);
}
