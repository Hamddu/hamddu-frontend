import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { useAuthStore } from "../store/authStore";

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? "https://api.hamddu.online";

const MAX_DIMENSION = 1200;
const COMPRESS_QUALITY = 0.75;

export type ImageSource = "gallery" | "camera";

export type ImageUploadFailureReason =
  | "cancelled"
  | "permission_denied"
  | "unauthenticated"
  | "http_error"
  | "invalid_response"
  | "request_failed";

export type PickAndUploadResult =
  | { readonly ok: true; readonly url: string; readonly mediaId: string }
  | {
      readonly ok: false;
      readonly reason: ImageUploadFailureReason;
      readonly error: string;
      readonly status?: number;
    };

class ImagePermissionDeniedError extends Error {
  readonly name = "ImagePermissionDeniedError";

  constructor(readonly source: ImageSource) {
    super(source === "camera" ? "카메라 접근 권한이 필요해요." : "사진 접근 권한이 필요해요.");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJsonObject(rawBody: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(rawBody);
    return isRecord(parsed) ? parsed : undefined;
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

async function compressImage(
  uri: string,
  originalWidth: number,
  originalHeight: number,
): Promise<string> {
  const actions: ImageManipulator.Action[] = [];

  if (originalWidth > MAX_DIMENSION || originalHeight > MAX_DIMENSION) {
    if (originalWidth >= originalHeight) {
      actions.push({ resize: { width: MAX_DIMENSION } });
    } else {
      actions.push({ resize: { height: MAX_DIMENSION } });
    }
  }

  const result = await ImageManipulator.manipulateAsync(
    uri,
    actions,
    { compress: COMPRESS_QUALITY, format: ImageManipulator.SaveFormat.JPEG },
  );
  return result.uri;
}

export async function pickImage(
  source: ImageSource = "gallery",
): Promise<ImagePicker.ImagePickerResult> {
  if (source === "camera") {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      throw new ImagePermissionDeniedError("camera");
    }
    return ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 1,
    });
  }

  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new ImagePermissionDeniedError("gallery");
  }
  return ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    quality: 1,
  });
}

export async function pickAndUploadImage(
  source: ImageSource = "gallery",
): Promise<PickAndUploadResult> {
  try {
    const result = await pickImage(source);

    if (result.canceled || !result.assets?.[0]) {
      return { ok: false, reason: "cancelled", error: "cancelled" };
    }

    const asset = result.assets[0];
    const compressedUri = await compressImage(
      asset.uri,
      asset.width ?? 0,
      asset.height ?? 0,
    );

    const token = useAuthStore.getState().accessToken;
    if (!token) {
      return { ok: false, reason: "unauthenticated", error: "로그인이 필요해요." };
    }

    const form = new FormData();
    form.append("file", {
      uri: compressedUri,
      name: `photo_${Date.now()}.jpg`,
      type: "image/jpeg",
    });

    const res = await fetch(`${API_BASE_URL}/api/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });

    const rawBody = await res.text();
    const parsed = parseJsonObject(rawBody);

    if (!res.ok) {
      const jsonMessage =
        typeof parsed?.error === "string"
          ? parsed.error
          : typeof parsed?.message === "string"
            ? parsed.message
            : undefined;
      const serverMessage = jsonMessage && jsonMessage.length > 0
        ? jsonMessage
        : rawBody.length > 0
          ? rawBody
          : "요청에 실패했어요.";
      return {
        ok: false,
        reason: "http_error",
        status: res.status,
        error: `HTTP ${res.status}: ${serverMessage}`,
      };
    }

    if (
      typeof parsed?.url !== "string" ||
      parsed.url.length === 0 ||
      typeof parsed.id !== "string" ||
      parsed.id.length === 0
    ) {
      return {
        ok: false,
        reason: "invalid_response",
        error: "이미지 업로드 응답이 올바르지 않아요.",
      };
    }
    return { ok: true, url: parsed.url, mediaId: parsed.id };
  } catch (error: unknown) {
    if (error instanceof ImagePermissionDeniedError) {
      return { ok: false, reason: "permission_denied", error: error.message };
    }
    return {
      ok: false,
      reason: "request_failed",
      error: error instanceof Error ? error.message : "네트워크 오류",
    };
  }
}

export async function pickAndUploadImageWithSource(
  onSourceSelect: () => Promise<ImageSource>,
): Promise<PickAndUploadResult> {
  try {
    const source = await onSourceSelect();
    return pickAndUploadImage(source);
  } catch {
    return { ok: false, reason: "cancelled", error: "취소됨" };
  }
}
