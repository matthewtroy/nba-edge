let playbookOverride: boolean | null = null;
let playbookAdminPublishOverride: boolean | null = null;

export const PLAYBOOK_CARD_ADMIN_DEFAULT = false;

export function setPlaybookBacktestOverride(v: boolean | null): void {
  playbookOverride = v;
}

export function setPlaybookAdminPublishOverride(v: boolean | null): void {
  playbookAdminPublishOverride = v;
}

export function playbookEngineEnabled(): boolean {
  if (playbookOverride != null) return playbookOverride;
  return true;
}

export function playbookAdminCardEnabled(): boolean {
  return playbookAdminPublishOverride ?? PLAYBOOK_CARD_ADMIN_DEFAULT;
}