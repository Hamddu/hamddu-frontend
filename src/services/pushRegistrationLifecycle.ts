export type PushRegistrationCleanup = () => void;

export function beginPushRegistrationLifecycle(
  registration: Promise<PushRegistrationCleanup>,
  onFailure: (error: unknown) => void,
): PushRegistrationCleanup {
  let active = true;
  let cleanup: PushRegistrationCleanup | undefined;

  registration
    .then((unsubscribe) => {
      if (active) {
        cleanup = unsubscribe;
      } else {
        unsubscribe();
      }
    })
    .catch(onFailure);

  return () => {
    active = false;
    cleanup?.();
    cleanup = undefined;
  };
}
