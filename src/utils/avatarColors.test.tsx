import { render, screen } from "@testing-library/react-native";
import { View } from "react-native";
import { getAvatarColors } from "./avatarColors";

describe("getAvatarColors", () => {
  test("returns the anonymous palette for an omitted seed", () => {
    // Given an avatar without an identifying seed
    // When its colors are requested
    const colors = getAvatarColors();

    // Then the stable anonymous palette is returned
    expect(colors).toEqual({
      backgroundColor: "#FFE8D8",
      color: "#C7521A",
    });
  });

  test("returns a stable palette for a named seed", () => {
    // Given the same named seed used by an avatar
    // When its colors are requested
    const colors = getAvatarColors("alice");

    // Then the palette is selected deterministically from the seed
    expect(colors).toEqual({
      backgroundColor: "#DFF4F5",
      color: "#27757A",
    });
  });

  test("renders a native host element through the Expo test environment", () => {
    // Given a native host element with a machine-readable test identifier
    render(<View testID="jest-expo-harness-root" accessible />);

    // Then the Expo Jest environment exposes the native element and its prop
    expect(screen.getByTestId("jest-expo-harness-root")).toHaveProp("accessible", true);
  });
});
