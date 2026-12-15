/**
 * @vitest-environment jsdom
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import {
  card,
  draftResult,
  fillField,
  headerButton,
  mutationMock,
  queryMock,
  renderWorkspace,
  resetWorkspace,
  savedIdentity,
  savedRows,
} from "./harness";

const rowsWith = (sectionKey: string, payload: unknown) =>
  savedRows.map((row) => (row.sectionKey === sectionKey ? { sectionKey, payload } : row));

describe("<ConfigurationWorkspace> when the draft is saved somewhere else", () => {
  beforeEach(() => {
    resetWorkspace();
  });

  it("can undo an edit to an institution saved before it had an id", async () => {
    const user = userEvent.setup();
    queryMock.mockReturnValue(draftResult({
      sections: rowsWith("institutions", [{ name: "Saved institute", logoUrl: "" }]),
    }));
    await renderWorkspace();
    const institutions = card("institutions");
    const remove = { name: "institutions.remove" };
    const reset = { name: "fields.reset" };

    expect(headerButton("saveDraft")).toBeDisabled();
    await user.click(institutions.getByRole("button", remove));
    expect(headerButton("saveDraft")).toBeEnabled();
    await user.click(institutions.getByRole("button", reset));

    expect(institutions.getByRole("button", remove)).toBeEnabled();
    expect(institutions.queryByRole("button", reset)).not.toBeInTheDocument();
    expect(headerButton("saveDraft")).toBeDisabled();
  });

  it("keeps the section being edited and takes the saved values for the others", async () => {
    const user = userEvent.setup();
    const { reread } = await renderWorkspace();
    const name = card("identity").getByLabelText("identity.nameLabel");
    await user.clear(name);
    await fillField(user, name, "My name");

    // Another tab saves the footer.
    queryMock.mockReturnValue(draftResult({ editVersion: 5, sections: rowsWith("footer", { disclaimer: "Saved in the other tab" }) }));
    await reread();

    expect(card("identity").getByLabelText("identity.nameLabel")).toHaveValue("My name");
    expect(screen.getByText("unsaved")).toBeInTheDocument();
    expect(card("footer").getByDisplayValue("Saved in the other tab")).toBeInTheDocument();
    expect(card("identity").queryByRole("status")).not.toBeInTheDocument();
  });

  it("says so in a section that was changed here and saved there, until it is reset", async () => {
    const user = userEvent.setup();
    const { reread } = await renderWorkspace();
    const name = card("identity").getByLabelText("identity.nameLabel");
    await user.clear(name);
    await fillField(user, name, "My name");

    queryMock.mockReturnValue(draftResult({ editVersion: 5, sections: rowsWith("identity", { ...savedIdentity, name: "Their name" }) }));
    await reread();

    expect(card("identity").getByLabelText("identity.nameLabel")).toHaveValue("My name");
    expect(card("identity").getByRole("status")).toHaveTextContent("savedElsewhere");

    await user.click(card("identity").getByRole("button", { name: "fields.reset" }));
    expect(card("identity").getByLabelText("identity.nameLabel")).toHaveValue("Their name");
    expect(card("identity").queryByRole("status")).not.toBeInTheDocument();
  });

  it("keeps what is typed between a save's answer and the rows that follow it", async () => {
    const user = userEvent.setup();
    const { reread } = await renderWorkspace();
    const name = card("identity").getByLabelText("identity.nameLabel");
    await user.clear(name);
    await fillField(user, name, "My name");
    // The save is answered, and the page still holds the rows from before it.
    await user.click(headerButton("saveDraft"));
    await waitFor(() => expect(headerButton("saveDraft")).toBeEnabled());
    const disclaimer = card("footer").getByRole("textbox", { name: /disclaimer/ });
    await fillField(user, disclaimer, "Typed since");

    queryMock.mockReturnValue(draftResult({ editVersion: 5, sections: rowsWith("identity", { ...savedIdentity, name: "My name" }) }));
    await reread();

    expect(card("footer").getByDisplayValue("Typed since")).toBeInTheDocument();
    expect(card("identity").getByLabelText("identity.nameLabel")).toHaveValue("My name");
    expect(document.getElementById("sec-identity")).toHaveAttribute("data-section-state", "complete");
    expect(document.querySelector("[data-saved-elsewhere]")).not.toBeInTheDocument();
  });

  it("takes this page's own save without a word, whatever the platform made of it", async () => {
    const user = userEvent.setup();
    mutationMock.mockImplementation((reference: unknown) => {
      if (reference === "saveDraftSections") {
        return async () => {
          // The platform stores the name its own way.
          queryMock.mockReturnValue(draftResult({ editVersion: 5, sections: rowsWith("identity", { ...savedIdentity, name: "My Name" }) }));
          return { editVersion: 5 };
        };
      }
      return async () => null;
    });
    const { reread } = await renderWorkspace();
    const name = card("identity").getByLabelText("identity.nameLabel");
    await user.clear(name);
    await fillField(user, name, "my name");
    await user.click(headerButton("saveDraft"));
    await reread();

    await waitFor(() => expect(card("identity").getByLabelText("identity.nameLabel")).toHaveValue("My Name"));
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
    expect(card("identity").queryByRole("status")).not.toBeInTheDocument();
  });
});
