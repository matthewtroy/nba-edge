import type { OfficialCardFile } from "./official-card-time.js";

export const DRAFT_CARD_FILE = "draft-card.json";
export const DRAFT_PLAYBOOK_FILE = "draft-playbook.json";

export type DraftCardFile = OfficialCardFile & {
  scoutedAt: string;
  draft: true;
};

export type DraftPlaybookFile = {
  version: 1;
  scoutedAt: string;
  situations: import("./playbook/types.js").PlaybookSituation[];
};

export function formatDraftAsOfLabel(scoutedAt: string, timeZone = "Australia/Sydney"): string {
  const d = new Date(scoutedAt);
  const hm = d.toLocaleTimeString("en-AU", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `Draft · not published · as of ${hm}`;
}