import { render } from "@testing-library/react";
import { Dialog } from "radix-ui";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { shutOutside } from "@/app/(search)/results/question-stage-outside";

// Accessibility contract: while the question stage is up the app behind it is out of reach, and once it has gone nothing
// it touched stays out of reach. A modal dialog opened behind it hides the page too (Radix, with aria-hidden): whichever
// leaves first, the other's marks must not be left behind.

function Page({ open }: { open: boolean }) {
  return (
    <>
      <header>
        <button>Expand panel</button>
      </header>
      <section>
        <div id="question-stage" />
        <p>results</p>
      </section>
      <Dialog.Root open={open}>
        <Dialog.Portal>
          <Dialog.Content aria-describedby={undefined}>
            <Dialog.Title>Navigation</Dialog.Title>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

const outOfReach = () => [...document.querySelectorAll("[inert], [aria-hidden]")].map((element) => element.tagName.toLowerCase());

describe("the question stage's hold on the app behind it", () => {
  let cookies: HTMLElement;
  beforeEach(() => {
    cookies = document.createElement("aside");
    cookies.textContent = "cookies";
    document.body.append(cookies);
  });
  afterEach(() => cookies.remove());

  it("reaches what arrives behind it later, and leaves nothing behind when it goes before a dialog closes", async () => {
    const page = render(<Page open={false} />);
    const release = shutOutside(document.getElementById("question-stage")!);
    expect(cookies.hasAttribute("inert")).toBe(true);
    expect(page.getByRole("button", { name: "Expand panel" }).closest("[inert]")).not.toBeNull();

    page.rerender(<Page open />);
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.querySelector("[role=dialog]")!.closest("[inert]")).not.toBeNull();

    release();
    expect(document.querySelectorAll("[inert]")).toHaveLength(0);
    page.rerender(<Page open={false} />);
    expect(outOfReach()).toEqual([]);
  });

  it("leaves nothing behind when a dialog behind it closes first", async () => {
    const page = render(<Page open={false} />);
    const release = shutOutside(document.getElementById("question-stage")!);
    page.rerender(<Page open />);
    await new Promise((resolve) => setTimeout(resolve));

    page.rerender(<Page open={false} />);
    expect(document.querySelectorAll("[aria-hidden]")).toHaveLength(0);
    release();
    expect(outOfReach()).toEqual([]);
  });

  it("gives back nothing another part of the page made inert", () => {
    cookies.setAttribute("inert", "");
    render(<Page open={false} />);
    shutOutside(document.getElementById("question-stage")!)();
    expect(cookies.hasAttribute("inert")).toBe(true);
  });
});
