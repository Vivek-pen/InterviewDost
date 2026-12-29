// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FormattedText } from "./FormattedText";

describe("FormattedText", () => {
  it("formats inline Markdown headings, numbered items, and emphasis from a single-line response", () => {
    render(<FormattedText content={"### Strengths: 1. **Technical Proficiency**: Strong backend experience. 2. **Project Experience**: Built scalable systems. ### Specific Improvements: 1. **Highlight Relevant Experience**: Add mobile work. ### Recommendation: Focus on algorithms and collaboration."} />);

    expect(screen.getByRole("heading", { name: "Strengths" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Specific Improvements" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Recommendation" })).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("Technical Proficiency").tagName).toBe("STRONG");
    expect(screen.getByText("Focus on algorithms and collaboration.")).toBeTruthy();
    expect(document.querySelector(".formatted-text")?.textContent).not.toContain("###");
    expect(document.querySelector(".formatted-text")?.textContent).not.toContain("**");
  });

  it("renders markup-like HTML as text rather than executing it", () => {
    render(<FormattedText content={"<img src=x onerror=alert(1)>"} />);

    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
  });
});
