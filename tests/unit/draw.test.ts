import { expect, it } from "vitest";
import { expandTickets } from "../../functions/src/draw";

it("gives one ticket for each person who picked an eligible restaurant", () => {
  expect(expandTickets([["a", "b"], ["a"], []], ["a", "b"])).toEqual(["a", "b", "a"]);
  expect(expandTickets([["a", "b"], ["a"]], ["b"])).toEqual(["b"]);
});
