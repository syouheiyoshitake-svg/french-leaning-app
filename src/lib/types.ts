export type Exercise = "read" | "listen" | "sentence";

export type LogEntry = {
  id: string;
  word_id: string;
  session_id: string;
  exercise: Exercise;
  attempt: number;
  selected: string;
  is_correct: boolean;
  rating: 1 | 2 | 3 | null;
  response_ms: number;
  device: "phone" | "laptop";
  reviewed_at: string;
};

export type GrammarMode = "diagnostic" | "learn" | "practise" | "mix" | "review";
export type GrammarResult = "right" | "almost" | "wrong";
export type GrammarLog = {
  id: string;
  item_id: string;
  topic_id: string;
  pattern_id: string;
  focus_id: string | null;
  session_id: string;
  mode: GrammarMode;
  attempt: number;
  response: string;
  result: GrammarResult;
  response_ms: number;
  device: "phone" | "laptop";
  reviewed_at: string;
};

export type FlagStatus = "active" | "known" | "removed";
export type Flag = { word_id: string; status: FlagStatus; updated_at: string };

export type Placement = {
  takenAt: string;
  /** Share of words known in each band of 1,000, corrected for guessing */
  bands: number[];
  falseAlarms: number;
  estimate: number;
};

export type Settings = {
  session_size: number;
  new_per_day: number;
  placement: Placement | null;
  updated_at: string;
};

export const DEFAULT_SETTINGS: Settings = {
  session_size: 10,
  new_per_day: 6,
  placement: null,
  updated_at: new Date(0).toISOString(),
};
