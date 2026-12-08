type ReactNativeFormDataFile = {
  readonly uri: string;
  readonly name?: string;
  readonly type?: string;
};

declare global {
  interface FormData {
    append(name: string, value: ReactNativeFormDataFile): void;
  }
}

export {};
