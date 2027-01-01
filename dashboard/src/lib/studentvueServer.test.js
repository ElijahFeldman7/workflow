/** @jest-environment node */
const { parseDetails } = require("../../api/_studentvue");

const page = (rows) => `<div id="AssignmentsGrid"></div><script>x({"dataSource":${JSON.stringify(rows)}})</script>`;
const dateOf = (row) => parseDetails(page([{ GBAssignment: "Quiz", GBPoints: "8/10", ...row }])).assignments[0].date;

test("assignment dates come through whichever way StudentVUE writes them", () => {
  expect(dateOf({ Date: "12/15/2026" })).toBe("2026-12-15");
  expect(dateOf({ GBDueDate: "12/15/26" })).toBe("2026-12-15");
  expect(dateOf({ DueDate: "2026-12-15T00:00:00" })).toBe("2026-12-15");
  expect(dateOf({ Date: `/Date(${Date.UTC(2026, 11, 15)})/` })).toBe("2026-12-15");
  expect(dateOf({ SomethingDate: "1/2/2027" })).toBe("2027-01-02");
  expect(dateOf({ Other: "x" })).toBe("");
});
