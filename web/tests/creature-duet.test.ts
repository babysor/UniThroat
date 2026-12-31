import { describe, expect, test } from "bun:test";
import {
  DUET_PARTNERS,
  DUET_PRESETS,
  buildDuetShareUrl,
  parseDuetDeepLink,
  resolveDialogueCallId,
  totalBeatsDurationMs,
} from "../src/ui/creatureDuet.ts";

describe("creatureDuet presets & URL deep-link codec", () => {
  test("parses ?duet= deep-links with defaults and custom partners", () => {
    expect(parseDuetDeepLink("?mode=bestiary")).toBeNull();
    expect(parseDuetDeepLink("?duet=jingle")).toEqual({
      presetId: "jingle",
      p1: "cat_tabby",
      p2: "dog_corgi",
    });
    expect(parseDuetDeepLink("?duet=chat&p1=cat_ragdoll&p2=dog_husky")).toEqual({
      presetId: "chat",
      p1: "cat_ragdoll",
      p2: "dog_husky",
    });
  });

  test("round-trips share URL cleanly with lang parameter", () => {
    const url = buildDuetShareUrl("https://babysor.github.io/UniversalThroat/?foo=1", "ode", "cat_british", "dog_golden", "ja");
    expect(url).toContain("mode=bestiary");
    expect(url).toContain("duet=ode");
    expect(url).toContain("p1=cat_british");
    expect(url).toContain("p2=dog_golden");
    expect(url).toContain("lang=ja");
    const parsed = parseDuetDeepLink(new URL(url).search);
    expect(parsed).toEqual({ presetId: "ode", p1: "cat_british", p2: "dog_golden" });
  });

  test("maps dialogue calls safely across all partner species", () => {
    expect(resolveDialogueCallId("cat", "chirp")).toBe("chirp");
    expect(resolveDialogueCallId("wolf", "whine")).toBe("whine");
    expect(resolveDialogueCallId("songbird", "chirp")).toBe("trill");
    expect(resolveDialogueCallId("frog", "bark")).toBe("croak");
    expect(resolveDialogueCallId("seal", "howl")).toBe("zap");
  });

  test("song presets have valid matching beat counts", () => {
    for (const p of DUET_PRESETS) {
      if (p.kind === "song") {
        expect(p.leadNotes?.length).toBeGreaterThan(4);
        expect(p.partnerNotes?.length).toBeGreaterThan(4);
        expect(totalBeatsDurationMs(p.leadNotes!, p.bpm)).toBeGreaterThan(3000);
      } else {
        expect(p.turns?.length).toBeGreaterThanOrEqual(4);
      }
    }
    expect(DUET_PARTNERS.length).toBeGreaterThanOrEqual(8);
  });
});
