export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2 text-[23px] font-bold tracking-[-0.055em] text-foreground">
      <span
        aria-hidden="true"
        className="h-8 w-9 bg-[url(/fleetctrl.svg)] bg-contain bg-center bg-no-repeat"
      />
      FleetCtrl
    </span>
  );
}
