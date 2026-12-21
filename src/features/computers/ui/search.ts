import type { ComputerListItem } from "./api";

export function matchesComputer(computer: ComputerListItem, query: string) {
  const term = query.trim().toLowerCase();
  return (
    !term ||
    [computer.name, computer.loginUser, computer.ip, computer.clientVersion, computer.os].some(
      (value) => value != null && value.toLowerCase().includes(term),
    )
  );
}
