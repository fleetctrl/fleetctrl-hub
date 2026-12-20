import { describe, expect, it } from "vitest";
import { matchesComputer } from "./search";

const pc = {
  id: "device-1",
  deviceId: "device-1",
  createdAt: 1,
  osVersion: undefined,
  intuneId: undefined,
  lastConnection: undefined,
  name: "Prague-Desk",
  loginUser: "Milan",
  rustdeskId: 123456,
  ip: "10.5.0.8",
  os: "Windows 11",
  clientVersion: "3.1.0",
};

describe("computer lookup in Fleet and Quick switch", () => {
  it.each(["", "  PRAGUE ", "mILAN", "123456", "10.5.", "windows", "3.1.0"])("finds %j", (term) => {
    expect(matchesComputer(pc, term)).toBe(true);
  });

  it("does not match missing fields as text", () => {
    expect(matchesComputer({ ...pc, loginUser: undefined }, "undefined")).toBe(false);
  });
});
