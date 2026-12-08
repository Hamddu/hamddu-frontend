import {
  AuthorizationStatus,
  getToken,
  onMessage,
  onTokenRefresh,
  requestPermission,
} from "@react-native-firebase/messaging";
import { Platform } from "react-native";

import { notificationsApi } from "./api";
import { registerForPushNotifications } from "./notifications";

jest.mock("@react-native-firebase/messaging", () => ({
  AuthorizationStatus: {
    AUTHORIZED: 1,
    DENIED: 0,
    NOT_DETERMINED: -1,
    PROVISIONAL: 2,
  },
  getMessaging: jest.fn(() => ({ app: "messaging-test-double" })),
  getToken: jest.fn(),
  onMessage: jest.fn(),
  onTokenRefresh: jest.fn(),
  requestPermission: jest.fn(),
}));

jest.mock("./api", () => ({
  notificationsApi: {
    registerDeviceToken: jest.fn(),
    unregisterDeviceToken: jest.fn(),
  },
}));

describe("registerForPushNotifications", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(notificationsApi.registerDeviceToken).mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("does not request or register a token when notification permission is denied", async () => {
    // Given a native device whose notification permission request is denied
    jest.mocked(requestPermission).mockResolvedValue(AuthorizationStatus.DENIED);

    // When push registration runs
    const cleanup = await registerForPushNotifications();
    cleanup();

    // Then no Firebase token or backend registration is requested
    expect(getToken).not.toHaveBeenCalled();
    expect(notificationsApi.registerDeviceToken).not.toHaveBeenCalled();
    expect(onTokenRefresh).not.toHaveBeenCalled();
    expect(onMessage).not.toHaveBeenCalled();
  });

  test("registers the approved token once and removes both listeners on cleanup", async () => {
    // Given approved notification permission and two installed Firebase listeners
    const stopTokenRefresh = jest.fn();
    const stopForegroundMessages = jest.fn();
    jest.mocked(requestPermission).mockResolvedValue(AuthorizationStatus.AUTHORIZED);
    jest.mocked(getToken).mockResolvedValue("initial-token");
    jest.mocked(onTokenRefresh).mockReturnValue(stopTokenRefresh);
    jest.mocked(onMessage).mockReturnValue(stopForegroundMessages);

    // When push registration completes and its cleanup runs
    const cleanup = await registerForPushNotifications();
    cleanup();

    // Then the current token is registered once and both listeners are removed
    expect(notificationsApi.registerDeviceToken).toHaveBeenCalledTimes(1);
    expect(notificationsApi.registerDeviceToken).toHaveBeenCalledWith({
      platform: Platform.OS === "android" ? "android" : "ios",
      token: "initial-token",
    });
    expect(stopTokenRefresh).toHaveBeenCalledTimes(1);
    expect(stopForegroundMessages).toHaveBeenCalledTimes(1);
  });

  test("registers a refreshed Firebase token with the backend", async () => {
    // Given approved permission and a captured Firebase token-refresh listener
    let tokenRefreshListener: ((token: string) => void | Promise<void>) | undefined;
    jest.mocked(requestPermission).mockResolvedValue(AuthorizationStatus.PROVISIONAL);
    jest.mocked(getToken).mockResolvedValue("initial-token");
    jest.mocked(onTokenRefresh).mockImplementation((_messaging, listener) => {
      tokenRefreshListener = listener;
      return jest.fn();
    });
    jest.mocked(onMessage).mockReturnValue(jest.fn());

    // When Firebase emits a refreshed token
    await registerForPushNotifications();
    await tokenRefreshListener?.("refreshed-token");

    // Then the refreshed token is registered after the initial token
    expect(tokenRefreshListener).toBeDefined();
    expect(notificationsApi.registerDeviceToken).toHaveBeenCalledTimes(2);
    expect(notificationsApi.registerDeviceToken).toHaveBeenNthCalledWith(2, {
      platform: Platform.OS === "android" ? "android" : "ios",
      token: "refreshed-token",
    });
  });

  test("handles refreshed-token registration failures inside the Firebase callback", async () => {
    // Given a token-refresh listener whose backend registration will reject
    let tokenRefreshListener: ((token: string) => unknown) | undefined;
    const registrationError = new Error("backend unavailable");
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.mocked(requestPermission).mockResolvedValue(AuthorizationStatus.AUTHORIZED);
    jest.mocked(getToken).mockResolvedValue("initial-token");
    jest.mocked(notificationsApi.registerDeviceToken)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(registrationError);
    jest.mocked(onTokenRefresh).mockImplementation((_messaging, listener) => {
      tokenRefreshListener = listener;
      return jest.fn();
    });
    jest.mocked(onMessage).mockReturnValue(jest.fn());

    // When Firebase emits the refreshed token through its non-awaiting event boundary
    await registerForPushNotifications();
    expect(tokenRefreshListener).toBeDefined();
    const callbackResult = tokenRefreshListener?.("refreshed-token");
    if (callbackResult instanceof Promise) {
      // The pre-fix callback exposes this rejected Promise; keep the red assertion deterministic.
      void callbackResult.catch(() => undefined);
    }
    await new Promise<void>((resolve) => setImmediate(resolve));

    // Then the callback returns synchronously and reports the handled failure once
    expect(callbackResult).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.any(String), registrationError);
  });
});
