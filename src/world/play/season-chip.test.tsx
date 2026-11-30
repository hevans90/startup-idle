import { afterEach, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { useCalendarStore } from "../../state/calendar.store";
import { setGroundMode } from "../render/ground-mode";
import { weatherAt } from "../weather";
import { SeasonChip } from "./season-chip";

afterEach(() => useCalendarStore.getState().look(null, null));

describe("the season chip", () => {
  test("says how warm it is with the season: whole degrees, a true minus below nought", () => {
    setGroundMode("smooth");
    // A day of deep winter, and one of high summer, looked at.
    let cold = 0;
    for (let k = 0; k < 400; k++) { const y = 3 + 0.75 + (k / 400) * 0.2; if (weatherAt(y).temp < weatherAt(cold || y).temp || !cold) cold = y; }
    expect(weatherAt(cold).temp).toBeLessThan(-1);
    useCalendarStore.getState().look(cold, null);
    const winter = renderToStaticMarkup(<SeasonChip />);
    expect(winter).toContain("Winter");
    expect(winter).toMatch(/−\d+°C/);
    expect(winter).toContain("Freezing");
    useCalendarStore.getState().look(3.3, null);
    const summer = renderToStaticMarkup(<SeasonChip />);
    expect(summer).toMatch(/>\d+°C</);
    expect(summer).not.toContain("−");
    expect(summer).toContain("Above freezing");
  });
});
