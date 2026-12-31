import { cleanName, duplicateGroups, mergeWrites, spaceKey } from "./spaceNames";

test("course codes and periods don't make a different class", () => {
  expect(spaceKey("3: AP Biology (307012)")).toBe(spaceKey("ap biology"));
  expect(cleanName("English & Composition (1140H1)")).toBe("English & Composition");
  expect(spaceKey("AP Biology")).not.toBe(spaceKey("Biology"));
  expect(spaceKey("Band (Jazz)")).not.toBe(spaceKey("Band"));
});

test("merging keeps the StudentVUE class and moves the work to it", () => {
  const spaces = [
    { id: "manual", name: "AP Biology", createdAt: 1, teacher: "Ng", room: "" },
    { id: "synced", name: "AP Biology (307012)", createdAt: 2, teacher: "", room: "", studentVue: {} },
    { id: "old", name: "AP Biology", createdAt: 0, archived: true },
  ];
  const groups = duplicateGroups(spaces);
  expect(groups.map((group) => group.map((space) => space.id))).toEqual([["synced", "manual"]]);
  expect(mergeWrites(groups, [{ id: "w1", spaceId: "manual" }, { id: "w2", spaceId: "old" }])).toEqual({
    "work/w1/spaceId": "synced",
    "spaces/synced/teacher": "Ng",
    "spaces/manual": null,
  });
});
