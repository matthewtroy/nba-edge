export type PlaybookPlayId = "P1" | "P2" | "P3" | "P4" | "P5" | "P6" | "P7";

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