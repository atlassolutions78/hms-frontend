/**
 * The faint outline a white surface gets only where it needs one. On the grey
 * page a white card already stands out, so it has none; inside another card,
 * a dialog, a sheet or a popover — white on white — it does, to show where
 * it ends. Dark mode keeps it everywhere: a dark card on a dark page is hard
 * to tell apart without it. One rule, so a card that moves between the two
 * places looks right in both.
 */
export const NESTED_SURFACE_RING =
  "ring-foreground/10 dark:ring-1 in-data-[slot=alert-dialog-content]:ring-1 in-data-[slot=card]:ring-1 in-data-[slot=dialog-content]:ring-1 in-data-[slot=popover-content]:ring-1 in-data-[slot=sheet-content]:ring-1"
