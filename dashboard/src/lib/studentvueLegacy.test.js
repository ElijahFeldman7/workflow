import { readLegacyGradebook } from "./studentvueLegacy";

const credentials = { username: "student", password: "synthetic" };
const fetch = global.fetch;
afterEach(() => { global.fetch = fetch; });

const reply = (body, ok = true) => jest.fn().mockResolvedValue({ ok, json: async () => body });

test("posts the sign-in to the Workflow server and keeps assignments", async () => {
  const course = {
    name: "Algebra 2", period: "1", mark: "A-", percent: 92.5,
    assignments: [{ id: "assignment:3" }], categories: [{ name: "Summative", weight: 70 }],
  };
  global.fetch = reply({ status: "ok", term: "Quarter 2", courses: [course] });

  expect(await readLegacyGradebook(credentials)).toEqual({ status: "ok", term: "Quarter 2", courses: [course] });
  const [url, options] = global.fetch.mock.calls[0];
  expect(url).toBe("/api/grades");
  expect(JSON.parse(options.body)).toEqual(credentials);
});

test.each([
  [{ status: "legacy-sign-in-failed" }, true, "legacy-sign-in-failed"],
  [{ status: "gradebook-off" }, true, "gradebook-off"],
  [{ status: "anything else" }, true, "legacy-unavailable"],
  [{}, false, "legacy-unavailable"],
])("returns a fixed status for %j", async (body, ok, status) => {
  global.fetch = reply(body, ok);
  expect(await readLegacyGradebook(credentials)).toEqual({ status });
});

test("reports course grades before assignments arrive", async () => {
  const course = { name: "Algebra 2", period: "1", mark: "A", percent: 95 };
  const lines = [
    { status: "ok", term: "Q2", partial: true, courses: [course] },
    { status: "ok", term: "Q2", courses: [{ ...course, assignments: [{ id: "a" }], categories: [] }] },
  ].map((line) => Buffer.from(`${JSON.stringify(line)}\n`));
  const read = jest.fn(async () => (lines.length ? { value: lines.shift() } : { done: true }));
  global.fetch = jest.fn().mockResolvedValue({ ok: true, body: { getReader: () => ({ read }) } });
  global.TextDecoder = require("util").TextDecoder;
  const onPartial = jest.fn();

  const result = await readLegacyGradebook(credentials, undefined, onPartial);
  expect(onPartial).toHaveBeenCalledWith({ status: "ok", term: "Q2", partial: true, courses: [course] });
  expect(result.courses[0].assignments).toEqual([{ id: "a" }]);
});
