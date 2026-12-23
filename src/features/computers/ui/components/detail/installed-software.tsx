"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import type { ComputerDetails } from "../../api";
import { formatDay } from "./computer-inventory";
import { DetailsState } from "./details-state";

type Application = NonNullable<ComputerDetails["applications"]>[number];

export function InstalledSoftware({ computerId }: { computerId: string }) {
  return (
    <DetailsState computerId={computerId}>
      {({ applications }) =>
        applications ? (
          <SoftwareList applications={applications} />
        ) : (
          <p className="text-[13px] text-muted-foreground">This computer hasn’t reported its software yet.</p>
        )
      }
    </DetailsState>
  );
}

function SoftwareList({ applications }: { applications: Application[] }) {
  const [filter, setFilter] = useState("");
  const term = filter.trim().toLowerCase();
  const matches = applications.filter(({ name, publisher }) =>
    [name, publisher].some((value) => value?.toLowerCase().includes(term)),
  );
  return (
    <section aria-label="Installed software">
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
        <Input
          type="search"
          className="pl-8"
          aria-label="Search installed software"
          placeholder="Search by name or publisher…"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      </div>
      {matches.length === 0 && (
        <p className="py-2 text-[13px] text-muted-foreground">
          {applications.length === 0 ? "No installed software found." : "No software matches the search."}
        </p>
      )}
      <ul className="divide-y divide-border/70">
        {matches.map((app, index) => (
          <li key={index} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-2 text-[13px]">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <span className="font-medium">{app.name}</span>
              <span className="block text-xs text-muted-foreground">
                {[app.publisher, app.architecture, app.scope === "user" && "one user only"].filter(Boolean).join(" · ")}
              </span>
            </div>
            <div className="text-right text-xs">
              <span className="tabular-nums">{app.version ?? "—"}</span>
              {app.installed_on && (
                <span className="block text-muted-foreground">Installed {formatDay(app.installed_on)}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
