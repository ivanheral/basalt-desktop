import { afterEach, describe, expect, it } from "vitest";
import { isMacPlatform, isWindowsPlatform, pathKey, pathsEqual } from "./utils";

describe("platform path helpers", () => {
  const originalUA = navigator.userAgent;

  afterEach(() => {
    Object.defineProperty(navigator, "userAgent", {
      value: originalUA,
      configurable: true,
    });
  });

  const setUA = (ua: string) => {
    Object.defineProperty(navigator, "userAgent", {
      value: ua,
      configurable: true,
    });
  };

  it("does not misclassify Darwin/macOS user agents as Windows", () => {
    setUA("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) Darwin/23.5.0");
    expect(isWindowsPlatform()).toBe(false);
    expect(isMacPlatform()).toBe(true);
    expect(pathKey("/Users/Alice/Model.basalt")).toBe("/Users/Alice/Model.basalt");
    expect(pathsEqual("/opt/Model.basalt", "/opt/model.basalt")).toBe(false);
  });

  it("matches Windows user agents case-insensitively", () => {
    setUA("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36");
    expect(isWindowsPlatform()).toBe(true);
    expect(isMacPlatform()).toBe(false);
    expect(pathKey("C:\\Models\\M.basalt")).toBe("c:\\models\\m.basalt");
    expect(pathsEqual("C:\\Models\\M.basalt", "c:\\models\\m.basalt")).toBe(true);
  });
});
