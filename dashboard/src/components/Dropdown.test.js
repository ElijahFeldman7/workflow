import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import Dropdown from "./Dropdown";

const options = [{ value: "a", label: "Apple" }, { value: "b", label: "Banana" }];
const setup = () => {
  const onChange = jest.fn();
  render(<Dropdown label="Fruit" value="a" options={options} onChange={onChange} />);
  return { onChange, button: screen.getByRole("button", { name: "Fruit" }) };
};

test("opens a list, picks from it and closes", () => {
  const { onChange, button } = setup();
  expect(button).toHaveTextContent("Apple");
  fireEvent.click(button);
  fireEvent.click(screen.getByRole("option", { name: "Banana" }));
  expect(onChange).toHaveBeenCalledWith("b");
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});

test("works from the keyboard", () => {
  const { onChange, button } = setup();
  fireEvent.keyDown(button, { key: "ArrowDown" });
  fireEvent.keyDown(button, { key: "ArrowDown" });
  fireEvent.keyDown(button, { key: "Enter" });
  expect(onChange).toHaveBeenCalledWith("b");

  fireEvent.click(button);
  fireEvent.keyDown(button, { key: "Escape" });
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});

test("a press anywhere else closes it", () => {
  const { button } = setup();
  fireEvent.click(button);
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
});
