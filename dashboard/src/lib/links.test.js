import { firstLink, linkParts, shortLink } from "./links";

test("finds full, www and bare-domain links, and leaves rooms alone", () => {
  expect(firstLink("https://meet.google.com/abc-defg-hij")).toBe("https://meet.google.com/abc-defg-hij");
  expect(firstLink("zoom.us/j/12345")).toBe("https://zoom.us/j/12345");
  expect(firstLink("www.example.com/x")).toBe("https://www.example.com/x");
  expect(firstLink("Room 115")).toBeNull();
  expect(firstLink("TJHSST")).toBeNull();
});

test("splits text around links and drops trailing punctuation", () => {
  expect(linkParts("Call: https://zoom.us/j/1, or room 2")).toEqual([
    { text: "Call: " },
    { text: "https://zoom.us/j/1", href: "https://zoom.us/j/1" },
    { text: ", or room 2" },
  ]);
});

test("long links get a short label", () => {
  expect(shortLink("https://www.example.com/")).toBe("example.com");
  expect(shortLink("https://docs.google.com/document/d/1234567890abcdef/edit").length).toBeLessThanOrEqual(32);
});
