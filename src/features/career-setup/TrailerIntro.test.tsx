import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/i18n";
import { TrailerIntro } from "./TrailerIntro";
import { trailerSeen } from "./trailer";

function show(onDone = vi.fn()) {
  render(
    <I18nProvider>
      <TrailerIntro onDone={onDone} />
    </I18nProvider>,
  );
  return onDone;
}

describe("TrailerIntro", () => {
  beforeEach(() => localStorage.removeItem("trailgame.trailerSeen"));

  it("plays the trailer and remembers it once it ends", () => {
    const onDone = show();
    expect(trailerSeen()).toBe(false);
    const video = screen.getByLabelText("Trail Manager trailer");
    expect(video).toHaveAttribute("src", "/trailer.mp4");
    fireEvent.ended(video);
    expect(onDone).toHaveBeenCalled();
    expect(trailerSeen()).toBe(true);
  });

  it("can be skipped, and is not shown again", () => {
    const onDone = show();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(onDone).toHaveBeenCalled();
    expect(trailerSeen()).toBe(true);
  });

  it("steps aside without the video, and shows next time", () => {
    const onDone = show();
    fireEvent.error(screen.getByLabelText("Trail Manager trailer"));
    expect(onDone).toHaveBeenCalled();
    expect(trailerSeen()).toBe(false);
  });

  it("offers the sound when only a muted start is allowed", async () => {
    const play = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockRejectedValueOnce(new Error("NotAllowedError"))
      .mockResolvedValue(undefined);
    show();
    fireEvent.click(
      await screen.findByRole("button", { name: "Tap for sound" }),
    );
    expect(
      screen.queryByRole("button", { name: "Tap for sound" }),
    ).not.toBeInTheDocument();
    expect(
      (screen.getByLabelText("Trail Manager trailer") as HTMLVideoElement)
        .muted,
    ).toBe(false);
    play.mockRestore();
  });
});
