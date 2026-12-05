// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SavedInput } from "@/components/reports/saved-input";

afterEach(cleanup);

it("shows what was kept after a save, where the tidied value is the one already saved", async () => {
  // The server keeps a namespace in lower case: "ACME" typed over "acme" saves, and changes nothing.
  const onSave = vi.fn(async () => true);
  render(createElement(SavedInput, { value: "acme", onSave, ariaLabel: "DOI namespace" }));
  const box = screen.getByRole("textbox", { name: "DOI namespace" }) as HTMLInputElement;
  fireEvent.change(box, { target: { value: "ACME" } });
  await act(async () => void fireEvent.blur(box));
  expect(onSave).toHaveBeenCalledWith("ACME");
  expect(box.value).toBe("acme");
});

it("puts the saved value back when a save is refused", async () => {
  render(createElement(SavedInput, { value: "acme", onSave: async () => false, ariaLabel: "DOI namespace" }));
  const box = screen.getByRole("textbox", { name: "DOI namespace" }) as HTMLInputElement;
  fireEvent.change(box, { target: { value: "a b" } });
  await act(async () => void fireEvent.blur(box));
  expect(box.value).toBe("acme");
});
