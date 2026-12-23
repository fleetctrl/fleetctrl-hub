import type { ComputerDetailsRow, ComputerRow } from "./schema";

const ms = (value: Date | null) => value?.getTime();
const opt = <T>(value: T | null) => value ?? undefined;

// Response mappers: epoch-ms numbers, and absent fields for missing optional values.

export function toComputerListItem(c: ComputerRow) {
    return {
        id: c.id,
        deviceId: c.id,
        name: c.name,
        ip: opt(c.ip),
        os: opt(c.os),
        osVersion: opt(c.osVersion),
        loginUser: opt(c.loginUser),
        clientVersion: opt(c.clientVersion),
        lastConnection: ms(c.lastConnection),
        disconnectedAt: ms(c.disconnectedAt),
        intuneId: opt(c.intuneId),
        createdAt: c.createdAt.getTime(),
    };
}

export function toComputerTableRow(c: ComputerRow) {
    return {
        id: c.id,
        deviceId: c.id,
        name: c.name,
        ip: opt(c.ip),
        os: opt(c.os),
        osVersion: opt(c.osVersion),
        loginUser: opt(c.loginUser),
        lastConnection: ms(c.lastConnection),
        disconnectedAt: ms(c.disconnectedAt),
        clientVersion: opt(c.clientVersion),
        intuneId: opt(c.intuneId),
    };
}

export function toComputerDetail(c: ComputerRow, isAdministrator: boolean) {
    return {
        id: c.id,
        deviceId: c.id,
        name: c.name,
        ip: opt(c.ip),
        os: opt(c.os),
        osVersion: opt(c.osVersion),
        loginUser: opt(c.loginUser),
        clientVersion: opt(c.clientVersion),
        lastConnection: ms(c.lastConnection),
        disconnectedAt: ms(c.disconnectedAt),
        lastInventoryAt: ms(c.lastInventoryAt),
        hardware: opt(c.hardware),
        rustdeskId: isAdministrator && c.rustdeskId !== null && c.rustdeskId > 0 ? c.rustdeskId : undefined,
        mac: isAdministrator ? opt(c.mac) : undefined,
        intuneId: opt(c.intuneId),
        createdAt: c.createdAt.getTime(),
    };
}

export function toComputerDetails({ data, updatedAt }: ComputerDetailsRow) {
    return {
        updatedAt: updatedAt.getTime(),
        device: data.device,
        windows: data.windows,
        security: data.security,
        memoryModules: data.memory_modules,
        graphics: data.graphics,
        disks: data.disks,
        volumes: data.volumes,
        adapters: data.adapters,
        applications: data.applications,
    };
}

export type ComputerListItem = ReturnType<typeof toComputerListItem>;
export type ComputerTableRow = ReturnType<typeof toComputerTableRow>;
export type ComputerDetail = ReturnType<typeof toComputerDetail>;
