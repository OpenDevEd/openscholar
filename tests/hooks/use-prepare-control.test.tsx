import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePrepareControl } from "@/lib/hooks/use-prepare-control";

afterEach(cleanup);

function control() {
  const start = vi.fn();
  const stop = vi.fn();
  function Trigger() {
    const prepare = usePrepareControl(start, stop);
    return <button {...prepare}>History</button>;
  }
  render(<Trigger />);
  return { start, stop, button: screen.getByRole("button") };
}

it("prepares once across movement, press and focus, and can prepare again after leaving", () => {
  const { start, stop, button } = control();
  fireEvent.pointerEnter(button);
  fireEvent.pointerLeave(button);
  expect(start).not.toHaveBeenCalled();
  expect(stop).not.toHaveBeenCalled();
  fireEvent.pointerMove(button);
  fireEvent.pointerMove(button);
  fireEvent.pointerDown(button, { button: 0 });
  fireEvent.focus(button);
  expect(start).toHaveBeenCalledTimes(1);
  fireEvent.pointerLeave(button);
  fireEvent.blur(button);
  expect(stop).toHaveBeenCalledTimes(1);
  fireEvent.focus(button);
  expect(start).toHaveBeenCalledTimes(2);
  fireEvent.blur(button);
  expect(stop).toHaveBeenCalledTimes(2);
});

it("ignores a secondary press and releases a cancelled touch before the next one", () => {
  const { start, stop, button } = control();
  fireEvent.pointerDown(button, { button: 2 });
  expect(start).not.toHaveBeenCalled();
  fireEvent.pointerDown(button, { pointerType: "touch" });
  fireEvent.pointerCancel(button);
  expect(stop).toHaveBeenCalledTimes(1);
  fireEvent.pointerDown(button, { pointerType: "touch" });
  expect(start).toHaveBeenCalledTimes(2);
});

it.each(["touch", "pen"])("keeps the history subscription from %s down through leave until activation", (pointerType) => {
  const { start, stop, button } = control();
  fireEvent.pointerDown(button, { pointerType, button: 0 });
  fireEvent.pointerUp(button, { pointerType });
  fireEvent.pointerLeave(button, { pointerType });
  expect(start).toHaveBeenCalledTimes(1);
  expect(stop).not.toHaveBeenCalled();
  // On WebKit the tap doesn't focus the button. Releasing in capture can
  // commit a render with no subscription before the click that opens it.
  const activeOnClick = vi.fn(() => stop.mock.calls.length === 0);
  button.addEventListener("click", activeOnClick);
  fireEvent.click(button);
  expect(activeOnClick).toHaveReturnedWith(true);
  expect(stop).toHaveBeenCalledTimes(1);
});

it("retains the subscription while a keyboard user is focused, even if the mouse leaves", () => {
  const { start, stop, button } = control();
  button.focus();
  fireEvent.pointerMove(button, { pointerType: "mouse" });
  fireEvent.pointerLeave(button, { pointerType: "mouse" });
  expect(start).toHaveBeenCalledTimes(1);
  expect(stop).not.toHaveBeenCalled();
  button.blur();
  expect(stop).toHaveBeenCalledTimes(1);
});

it("releases a hovering pen that never pressed", () => {
  const { start, stop, button } = control();
  fireEvent.pointerMove(button, { pointerType: "pen" });
  fireEvent.pointerLeave(button, { pointerType: "pen" });
  expect(start).toHaveBeenCalledTimes(1);
  expect(stop).toHaveBeenCalledTimes(1);
});
