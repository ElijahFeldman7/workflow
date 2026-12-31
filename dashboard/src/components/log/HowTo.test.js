import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import HowTo from "./HowTo";
import BottomSheet from "../BottomSheet";
import { resetExercises } from "../../lib/exerciseDb";

test("how to opens over a sheet, and Escape closes only the how to", async () => {
  resetExercises();
  global.fetch = jest.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve([{ id: "p", name: "Plank", instructions: ["Hold still."], images: [] }]) })
  );
  const closeUnder = jest.fn();
  render(
    <BottomSheet onClose={closeUnder} label="Under">
      <HowTo id="p" />
    </BottomSheet>
  );
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "how to" }));
  });
  expect(screen.getByRole("dialog", { name: "Plank" })).toHaveTextContent("Hold still.");
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "Plank" })).toBeNull();
  expect(closeUnder).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog", { name: "Under" })).toBeInTheDocument();
  delete global.fetch;
});
