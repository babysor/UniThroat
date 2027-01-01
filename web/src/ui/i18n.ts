/** Minimal English HUD labels for the 3D biomechanical overlay. */

export type UiLang = "en";

export interface StudioStrings {
  hudMuscle: string;
  hudEmg: string;
  hudNerves: string;
  hudLive: string;
  hudPhone: string;
  hudF0: string;
  hudFormants: string;
  hudLungs: string;
  hudJaw: string;
  hudVelum: string;
  hudOpen: string;
  hudShut: string;
}

const EN_STRINGS: StudioStrings = {
  hudMuscle: "MUSCLE LOAD",
  hudEmg: "EMG EST.",
  hudNerves: "CRANIAL NERVES",
  hudLive: "LIVE",
  hudPhone: "PHONE",
  hudF0: "F0",
  hudFormants: "F1 / F2",
  hudLungs: "LUNGS",
  hudJaw: "JAW",
  hudVelum: "VELUM",
  hudOpen: "OPEN",
  hudShut: "SHUT",
};

export function uiText(_lang: UiLang = "en"): StudioStrings {
  return EN_STRINGS;
}
