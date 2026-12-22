// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WebsiteStudio } from "./website-studio";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("adds and publishes editable team members", async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
  vi.stubGlobal("fetch", fetchMock);
  render(<WebsiteStudio pages={[{
    key: "team", path: "/team", title: "Medic1905 Team", description: "Team",
    sections: [{ id: "new", key: "members", label: "Team members", type: "CARD_GRID", content: { heading: "Our team", description: "", members: "[]" }, imageId: null, imageUrl: null, visible: true, scheduledAt: null, isDraft: false }],
  }]} assets={[]} ads={[]} />);

  fireEvent.click(screen.getByRole("button", { name: "Add team member" }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ada" } });
  fireEvent.change(screen.getByLabelText("Role"), { target: { value: "Director" } });
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));

  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe("/api/admin/website/pages/team");
  const body = JSON.parse(options.body);
  expect(body.action).toBe("PUBLISH");
  expect(JSON.parse(body.sections[0].content.members)).toEqual([{ name: "Ada", role: "Director", biography: "", photoUrl: "" }]);
  expect(await screen.findByText("Published. The live site is updating now.")).toBeTruthy();
});
