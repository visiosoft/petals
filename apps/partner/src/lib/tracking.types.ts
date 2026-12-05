export interface Position {
  lat: number;
  lng: number;
  accuracyM?: number;
  speed?: number;
  heading?: number;
}

export interface TrackingTexts {
  /** Explains background location before the phone asks for it. */
  askTitle: string;
  askBody: string;
  allow: string;
  later: string;
  /** Android's ongoing notification while location is shared. */
  noticeTitle: string;
  noticeBody: string;
}

/** "background": keeps sending with the phone locked. "foreground": only while the app is open. "off": no permission. */
export type TrackingMode = "background" | "foreground" | "off";

export interface Tracking {
  mode: TrackingMode;
  stop: () => Promise<void>;
}
