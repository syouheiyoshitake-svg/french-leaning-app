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

export type SoundData = { item: string; group: string; response: string; correct: boolean; attempt: number; ms: number; session: string };
export type WordScore = { w: string; s: number; p: number[]; e: string };
export type SpeechData = { text: string; variant: "practice" | "right" | "wrong"; accuracy: number; fluency: number; completeness: number; words: WordScore[]; seconds: number };
export type ClipData = { clip: string; first: number; questions: number; catches: number; replays: number; exam: boolean; ms: number };
export type CheckLevel = "A1" | "A2" | "B1" | "B2";
export type SkillResult = { level: CheckLevel; right: number; all: number };
export type AssessmentData = { grammar: SkillResult; listening: SkillResult; reading: SkillResult; words: number; falseAlarms: number; form: number; items: string[]; ms: number };
export type OfficialData = { test: string; date: string; listening: string; reading: string };
type Kinds = { sound: SoundData; speech: SpeechData; clip: ClipData; assessment: AssessmentData; official: OfficialData };
export type EventKind = keyof Kinds;
export type AppEvent = { [K in EventKind]: { id: string; kind: K; data: Kinds[K]; device: "phone" | "laptop"; reviewed_at: string } }[EventKind];
export type EventData<K extends EventKind> = Kinds[K];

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
