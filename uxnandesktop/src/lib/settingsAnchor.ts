// Open Settings on a section and scroll to one of its anchors — the status
// bar's relay popover opening Remote access, a Share popover opening it to set
// the relay up. The section mounts a frame or two after Settings opens, so the
// anchor is looked for over the next frames.
import { app } from "$lib/state/app.svelte";
import type { SettingsSection } from "$lib/state/app.svelte";

export async function openSettingsAt(section: SettingsSection, anchor: string): Promise<void> {
  app.openSettings(section);
  for (let frame = 0; frame < 30; frame += 1) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const target = document.getElementById(anchor);
    if (target) {
      target.scrollIntoView?.({ block: "start", behavior: "smooth" });
      return;
    }
  }
}
