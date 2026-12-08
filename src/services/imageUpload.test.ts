import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { pickAndUploadImage } from "./imageUpload";

const mockAuthState: { accessToken: string | null } = { accessToken: "access-token" };

jest.mock("../store/authStore", () => ({
  useAuthStore: {
    getState: () => mockAuthState,
  },
}));

jest.mock("expo-image-picker", () => ({
  PermissionStatus: {
    DENIED: "denied",
    GRANTED: "granted",
    UNDETERMINED: "undetermined",
  },
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
}));

jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  manipulateAsync: jest.fn(),
}));

const grantedPermission = {
  canAskAgain: true,
  expires: "never",
  granted: true,
  status: ImagePicker.PermissionStatus.GRANTED,
} satisfies ImagePicker.MediaLibraryPermissionResponse;

const deniedPermission = {
  canAskAgain: false,
  expires: "never",
  granted: false,
  status: ImagePicker.PermissionStatus.DENIED,
} satisfies ImagePicker.MediaLibraryPermissionResponse;

describe("pickAndUploadImage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.accessToken = "access-token";
    jest.mocked(ImagePicker.requestMediaLibraryPermissionsAsync).mockResolvedValue(grantedPermission);
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
      assets: [{ height: 900, type: "image", uri: "file:///picked.jpg", width: 1200 }],
      canceled: false,
    });
    jest.mocked(ImageManipulator.manipulateAsync).mockResolvedValue({
      height: 900,
      uri: "file:///compressed.jpg",
      width: 1200,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    mockAuthState.accessToken = null;
  });

  test("returns the uploaded media when the picker and server succeed", async () => {
    // Given a selected image, an authenticated session, and a successful media response
    const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: "media-1", url: "https://cdn.example/photo.jpg" }), {
        status: 201,
      }),
    );

    // When the gallery image is uploaded
    const result = await pickAndUploadImage("gallery");

    // Then the returned media identifies the uploaded image and one request was sent
    expect(result).toEqual({
      mediaId: "media-1",
      ok: true,
      url: "https://cdn.example/photo.jpg",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("returns a typed cancellation when the image picker is dismissed", async () => {
    // Given an authenticated user who dismisses the system image picker
    const fetchMock = jest.spyOn(globalThis, "fetch");
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
      assets: null,
      canceled: true,
    });

    // When the gallery upload flow resumes
    const result = await pickAndUploadImage("gallery");

    // Then cancellation is returned without starting image processing or HTTP upload
    expect(result).toEqual({ error: "cancelled", ok: false, reason: "cancelled" });
    expect(ImageManipulator.manipulateAsync).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("returns a typed permission failure when media access is denied", async () => {
    // Given the user denies media-library permission
    const fetchMock = jest.spyOn(globalThis, "fetch");
    jest.mocked(ImagePicker.requestMediaLibraryPermissionsAsync).mockResolvedValue(deniedPermission);

    // When a gallery upload is requested
    const result = await pickAndUploadImage("gallery");

    // Then a permission failure is returned and no upload starts
    expect(result).toEqual({
      error: "사진 접근 권한이 필요해요.",
      ok: false,
      reason: "permission_denied",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("returns a typed authentication failure when no access token exists", async () => {
    // Given a picked image but no authenticated access token
    mockAuthState.accessToken = null;
    const fetchMock = jest.spyOn(globalThis, "fetch");

    // When the image upload flow runs
    const result = await pickAndUploadImage("gallery");

    // Then the missing session is explicit and no HTTP upload starts
    expect(result).toEqual({
      error: "로그인이 필요해요.",
      ok: false,
      reason: "unauthenticated",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("returns the JSON server error as a typed HTTP failure", async () => {
    // Given an authenticated upload rejected with a JSON error body
    jest.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "지원하지 않는 이미지예요." }), { status: 422 }),
    );

    // When the selected image is uploaded
    const result = await pickAndUploadImage("gallery");

    // Then the server message and status are preserved in a typed failure
    expect(result).toEqual({
      error: "HTTP 422: 지원하지 않는 이미지예요.",
      ok: false,
      reason: "http_error",
      status: 422,
    });
  });

  test("returns the text server error as a typed HTTP failure", async () => {
    // Given an authenticated upload rejected with a plain-text error body
    jest.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("upstream unavailable", { status: 503 }),
    );

    // When the selected image is uploaded
    const result = await pickAndUploadImage("gallery");

    // Then the text body and status are preserved in a typed failure
    expect(result).toEqual({
      error: "HTTP 503: upstream unavailable",
      ok: false,
      reason: "http_error",
      status: 503,
    });
  });

  test("returns a typed request failure when the network rejects", async () => {
    // Given an authenticated upload whose HTTP request cannot reach the server
    jest.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Network request failed"));

    // When the selected image is uploaded
    const result = await pickAndUploadImage("gallery");

    // Then the rejection becomes a typed result instead of escaping the screen handler
    expect(result).toEqual({
      error: "Network request failed",
      ok: false,
      reason: "request_failed",
    });
  });

  test("rejects a malformed successful response as a typed failure", async () => {
    // Given a 2xx upload response without the required media identifier
    jest.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ url: "https://cdn.example/photo.jpg" }), { status: 200 }),
    );

    // When the selected image is uploaded
    const result = await pickAndUploadImage("gallery");

    // Then untrusted response data never escapes as a false success
    expect(result).toEqual({
      error: "이미지 업로드 응답이 올바르지 않아요.",
      ok: false,
      reason: "invalid_response",
    });
  });
});
