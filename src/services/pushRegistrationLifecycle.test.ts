import {
  beginPushRegistrationLifecycle,
  type PushRegistrationCleanup,
} from "./pushRegistrationLifecycle";

describe("beginPushRegistrationLifecycle", () => {
  test("removes listeners when registration completes after the owner unmounts", async () => {
    // Given a push registration promise that is still pending during mount
    const pending: { resolve?: (cleanup: PushRegistrationCleanup) => void } = {};
    const registration = new Promise<PushRegistrationCleanup>((resolve) => {
      pending.resolve = resolve;
    });
    const lateCleanup = jest.fn();
    const onFailure = jest.fn();
    const cleanup = beginPushRegistrationLifecycle(registration, onFailure);
    expect(pending.resolve).toBeDefined();

    // When the owner unmounts before registration installs its listeners
    cleanup();
    pending.resolve?.(lateCleanup);
    await Promise.resolve();

    // Then the late listeners are removed instead of being retained
    expect(lateCleanup).toHaveBeenCalledTimes(1);
    expect(onFailure).not.toHaveBeenCalled();
  });
});
