import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { RouteDeliveryKindDialog } from "./RouteDeliveryKindDialog";

afterEach(cleanup);

it("asks on save whether a Naivas edit is a normal edit or the goods received note", async () => {
  const onChoose = vi.fn();
  const onCancel = vi.fn();
  render(<RouteDeliveryKindDialog open deliveryNoteNumber="DN1451" onChoose={onChoose} onCancel={onCancel} />);
  expect(screen.getByText("What is this change to DN1451?")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Goods received note back" }));
  expect(onChoose).toHaveBeenCalledWith("GOODS_RECEIVED");
  await userEvent.click(screen.getByRole("button", { name: "Normal edit" }));
  expect(onChoose).toHaveBeenLastCalledWith("CORRECTION");
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancel).toHaveBeenCalled();
});
