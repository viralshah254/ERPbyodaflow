import * as React from "react";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { DocumentLineProductDescription } from "./DocumentLineProductDescription";

it("shows Joy numeric product codes instead of barcodes for FMCG lines", () => {
  render(
    <DocumentLineProductDescription
      fmcgOrg
      line={{
        productName: "JOY VANILLA COOKIES (180 GMS)",
        productSku: "20",
        productBarcode: "7174000530041",
      }}
    />,
  );
  expect(screen.getByText("20")).toBeInTheDocument();
  expect(screen.getByText("JOY VANILLA COOKIES (180 GMS)")).toBeInTheDocument();
  expect(screen.queryByText("7174000530041")).not.toBeInTheDocument();
});
