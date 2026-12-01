export type PlaybookPlayId = "R1" | "R2" | "R3" | "R4" | "R6" | "R7";

export type PlaybookSituation = {
  play: PlaybookPlayId;
  team: string;
  gameId?: string;
  headline: string;
  causePlayerIds: string[];
  beneficiaryPlayerIds: string[];
  evidence: string[];
};

export type PlaybookLegMeta = {
  play: PlaybookPlayId;
  situationHeadline: string;
  reasonChain: string[];
};