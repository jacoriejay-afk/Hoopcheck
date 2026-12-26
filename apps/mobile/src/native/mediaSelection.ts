import { guardNativeDeviceAction, guardNativeFileAccess } from "./reviewRawEffects.ts";
import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";
import { requireNativeCapability } from "../lib/reviewCapabilityBoundary";
import { Platform } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { File } from "expo-file-system";
import { fetch as expoFetch } from "expo/fetch";
import { readWithDeadline } from "./readDeadline";

import type { Photo, Video } from "./mediaTypes";
export type { Photo, Video } from "./mediaTypes";
export class MediaPermissionError extends Error {}
function localUri(uri: string) {
  if (!/^(file:|content:|blob:|data:image\/)/.test(uri)) throw new Error("Choose media from your device library.");
  return uri;
}
export type PhotoCrop = "square" | "portrait" | "landscape" | "cover";
export type CropAnchor={x:number;y:number};
export type CoverPhotoSource={uri:string;width:number;height:number};
function boundedAnchor(value:number|undefined) {
  return typeof value==="number"&&Number.isFinite(value)?Math.max(0,Math.min(1,value)):.5;
}
export function centerCrop(width: number, height: number, preset: PhotoCrop, anchor?:CropAnchor) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) throw new Error("Invalid photo dimensions.");
  if(preset==="cover"){
    const cropHeight=Math.min(height,Math.floor(width/3));
    if(cropHeight<1)throw new Error("Choose a larger cover photo.");
    const cropWidth=cropHeight*3;
    return {originX:Math.floor((width-cropWidth)*boundedAnchor(anchor?.x)),originY:Math.floor((height-cropHeight)*boundedAnchor(anchor?.y)),width:cropWidth,height:cropHeight};
  }
  const [w, h] = preset === "square" ? [1, 1] : preset === "portrait" ? [4, 5] : [4, 3];
  const cropWidth = Math.min(width, Math.max(1, Math.floor(height * w / h)));
  const cropHeight = Math.min(height, Math.max(1, Math.floor(width * h / w)));
  return { originX: Math.floor((width - cropWidth) / 2), originY: Math.floor((height - cropHeight) / 2), width: cropWidth, height: cropHeight };
}
export function movePhoto<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const next = index + direction;
  if (!Number.isInteger(index) || index < 0 || index >= items.length || next < 0 || next >= items.length) return items;
  const copy = [...items];
  [copy[index], copy[next]] = [copy[next], copy[index]];
  return copy;
}
// Delete only a rejected output produced by our own image manipulator. Never
// delete the user's source URI, including content-provider and library files.
function discardRejectedPhotoOutput(uri: string, source: string) {
  if (uri === source) return;
  try {
    if (Platform.OS === "web" && uri.startsWith("blob:")) URL.revokeObjectURL(uri);
    else if (Platform.OS !== "web" && uri.startsWith("file:")) {
      const file = guardNativeFileAccess(()=>new File(uri));
      if (file.exists) file.delete();
    }
  } catch { /* Best effort: never let temporary cleanup mask the original error. */ }
}
export async function preparePhoto(input: { uri: string; width: number; height: number }, avatar = false, rotate = false, crop?: PhotoCrop, anchor?:CropAnchor): Promise<Photo> {
  guardNativeFileAccess(()=>undefined);
  localUri(input.uri);
  if (!Number.isFinite(input.width) || !Number.isFinite(input.height) || input.width < 1 || input.height < 1 || input.width * input.height > 80_000_000) throw new Error("Choose a smaller photo (up to 80 megapixels).");
  const context = ImageManipulator.manipulate(input.uri);
  try {
    if (rotate) context.rotate(90);
    let width = rotate ? input.height : input.width, height = rotate ? input.width : input.height;
    if (avatar || crop) {
      const region = centerCrop(width, height, avatar ? "square" : crop!, !avatar&&crop==="cover"?anchor:undefined);
      context.crop(region);
      width = region.width; height = region.height;
    }
    const maximum = avatar ? 720 : 1920;
    if (Math.max(width, height) > maximum) context.resize(width >= height ? { width: maximum } : { height: maximum });
    const rendered = await readWithDeadline(() => context.renderAsync(), 20000);
    try {
      for (const compress of avatar ? [0.8, 0.55, 0.3] : [0.92, 0.72, 0.48]) {
        // A native save can finish after its deadline. Discard that late output
        // instead of leaving a private compressed copy in the application cache.
        let abandoned = false;
        const saving = rendered.saveAsync({ format: SaveFormat.JPEG, compress, base64: false });
        void saving.then(output => { if (abandoned) discardRejectedPhotoOutput(output.uri, input.uri); }, () => {});
        let result;
        try { result = await readWithDeadline(() => saving, 20000); }
        catch (error) { abandoned = true; throw error; }
        let keep = false;
        try {
          const size = Platform.OS === "web" ? (await readWithDeadline(async () => (await (await fetch(result.uri)).blob()).size, 20000)) : guardNativeFileAccess(()=>new File(result.uri)).size;
          if (Number.isSafeInteger(size) && size > 0 && size <= 750000) {
            keep = true;
            return { ...result, name: "photo.jpg", type: "image/jpeg", size };
          }
        } finally { if (!keep) discardRejectedPhotoOutput(result.uri, input.uri); }
      }
      throw new Error("This photo is still too large. Choose a smaller image.");
    } finally { rendered.release(); }
  } finally { context.release(); }
}
export async function choosePhoto(avatar = false) {
  // PHPicker grants only the selected asset; no camera, microphone or blanket
  // photo-library permission is needed for the image-only flow.
  const result = await guardNativeDeviceAction(()=>ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: avatar, ...(avatar ? { aspect: [1, 1] as [number, number] } : {}), quality: 1, exif: false, base64: false }));
  return result.canceled ? null : preparePhoto(result.assets[0], avatar);
}
export async function chooseCoverPhotoSource():Promise<CoverPhotoSource|null> {
  // iOS uses a square native editor even with aspect set. Keep the original
  // on iOS so HoopCheck's preview and final banner share the same 3:1 crop.
  const result=await guardNativeDeviceAction(()=>ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:Platform.OS==="android",aspect:[3,1],quality:1,exif:false,base64:false}));
  if(result.canceled)return null;
  const {uri,width,height}=result.assets[0];
  localUri(uri);
  centerCrop(width,height,"cover");
  if(width*height>80_000_000)throw new Error("Choose a smaller photo (up to 80 megapixels).");
  return {uri,width,height};
}
export async function chooseVideo(): Promise<Video | null> {
  // Android's system visual-media picker grants access to the selected URI.
  // A separate library request is unnecessary and can require legacy storage
  // access on older Android versions. Keep the existing iOS permission path.
  if (Platform.OS !== "android") {
    const permission = await guardNativeDeviceAction(()=>ImagePicker.requestMediaLibraryPermissionsAsync());
    if (!permission.granted && permission.accessPrivileges !== "limited") throw new MediaPermissionError("Allow photo-library access in Settings to choose a video, then try again.");
  }
  const result = await guardNativeDeviceAction(()=>ImagePicker.launchImageLibraryAsync({ mediaTypes: ["videos"], allowsEditing: true, videoMaxDuration: 180, videoExportPreset: ImagePicker.VideoExportPreset.HighestQuality, exif: false, base64: false }));
  if (result.canceled) return null;
  const asset = result.assets[0];
  // Some library providers omit duration. Reject known invalid/over-limit clips
  // before upload, without assuming unknown metadata proves compatibility.
  if (asset.duration != null && (!Number.isFinite(asset.duration) || asset.duration <= 0 || asset.duration > 180000)) throw new Error("Choose a video of up to 3 minutes.");
  return prepareVideo(asset);
}
// One library picker for HoopCam, with native asset type determining the editor.
export async function chooseHoopCamAsset(): Promise<{kind:"photo";photo:Photo}|{kind:"video";video:Video}|null> {
  const result = await guardNativeDeviceAction(()=>ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images","videos"], allowsEditing: false, quality: 1,
    videoExportPreset: ImagePicker.VideoExportPreset.Passthrough, exif: false, base64: false,
  }));
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (asset.type === "video" || asset.mimeType?.startsWith("video/")) {
    if (typeof asset.duration !== "number" || !Number.isFinite(asset.duration) || asset.duration <= 0 || asset.duration > 60000) throw new Error("Choose a video up to 60 seconds.");
    return {kind:"video",video:prepareVideo(asset)};
  }
  if (asset.type && asset.type !== "image") throw new Error("Choose a photo or video.");
  return {kind:"photo",photo:await preparePhoto(asset)};
}
function prepareVideo(asset: ImagePicker.ImagePickerAsset): Video {
  localUri(asset.uri);
  const type = asset.mimeType === "video/mp4" || asset.mimeType === "video/quicktime" || asset.mimeType === "video/webm" ? asset.mimeType : /\.mov$/i.test(asset.fileName ?? asset.uri) ? "video/quicktime" : /\.mp4$/i.test(asset.fileName ?? asset.uri) ? "video/mp4" : null;
  const size = Platform.OS === "web" ? asset.file?.size ?? asset.fileSize : guardNativeFileAccess(()=>new File(asset.uri)).size;
  if (!type || !Number.isSafeInteger(size) || !size || size < 0 || size > 50 * 1024 * 1024) throw new Error("Choose an MP4, MOV or WebM video up to 50 MB.");
  return { uri: asset.uri, type, size, ...(typeof asset.duration==="number"&&Number.isFinite(asset.duration)?{durationMs:Math.ceil(asset.duration)}:{}), name: "video." + (type === "video/quicktime" ? "mov" : type === "video/webm" ? "webm" : "mp4") };
}
// Capture is explicitly user-triggered and native-only; it never publishes.
async function requireCamera() {
  if (Platform.OS === "web") throw new Error("Use the HoopCheck app to capture media, or choose a library file.");
  const permission = await guardNativeDeviceAction(()=>ImagePicker.requestCameraPermissionsAsync());
  if (!permission.granted) throw new MediaPermissionError("Allow camera access in device Settings, then try again.");
}
export type CameraFacing = "front" | "back";
function cameraOptions(facing?: CameraFacing) {
  return facing ? { cameraType: facing === "front" ? ImagePicker.CameraType.front : ImagePicker.CameraType.back } : {};
}
export async function capturePhoto(facing?: CameraFacing): Promise<Photo | null> {
  await requireCamera();
  const result = await guardNativeDeviceAction(()=>ImagePicker.launchCameraAsync({ ...cameraOptions(facing), mediaTypes: ["images"], allowsEditing: false, quality: 1, exif: false, base64: false }));
  return result.canceled ? null : preparePhoto(result.assets[0]);
}
export async function captureVideo(facing?: CameraFacing): Promise<Video | null> {
  await requireCamera();
  const result = await guardNativeDeviceAction(()=>ImagePicker.launchCameraAsync({ ...cameraOptions(facing), mediaTypes: ["videos"], allowsEditing: false, videoMaxDuration: 60, videoQuality: ImagePicker.UIImagePickerControllerQualityType.High, exif: false, base64: false }));
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (typeof asset.duration !== "number" || !Number.isFinite(asset.duration) || asset.duration <= 0 || asset.duration > 60000) throw new Error("Record a video of up to 60 seconds.");
  return prepareVideo(asset);
}
export async function photoBody(photo: Photo): Promise<Blob> {
  guardNativeFileAccess(()=>undefined);
  localUri(photo.uri);
  if (Platform.OS === "web") {
    const blob = await (await fetch(photo.uri)).blob();
    if (blob.size !== photo.size || blob.type !== photo.type) throw new Error("Photo changed. Please choose it again.");
    return blob;
  }
  const file = guardNativeFileAccess(()=>new File(photo.uri));
  if (!file.exists || file.size !== photo.size) throw new Error("Photo is no longer available. Please choose it again.");
  // React Native fetch/FormData supports a local file descriptor, not a web Blob.
  return { uri: photo.uri, name: photo.name, type: photo.type } as unknown as Blob;
}
/** Expo multipart requires a real file-backed Blob, not an RN URI descriptor.
 * Prepared JPEG filenames may differ; the server uses MIME/bytes, not names.
 * Never create another private copy or read an unbounded file into JS memory.
 */
export async function expoPhotoBody(photo: Photo): Promise<Blob> {
  guardNativeFileAccess(()=>undefined);
  if (photo.type !== "image/jpeg" || !Number.isSafeInteger(photo.size) || photo.size < 1 || photo.size > 750000) throw new Error("Choose a valid JPEG photo.");
  if (Platform.OS === "web") return photoBody(photo);
  if (!/^(file:|content:)/.test(photo.uri)) throw new Error("Choose a local photo.");
  const file = guardNativeFileAccess(()=>new File(photo.uri));
  if (!file.exists || file.size !== photo.size || file.type !== photo.type) throw new Error("Photo changed. Please choose it again.");
  return file;
}
export async function uploadVideoFile(url: string, headers: Record<string, string>, video: Video, signal: AbortSignal, onProgress?: (fraction: number) => void): Promise<{ status: number }> {
  requireNativeCapability(nativeEnvironment(),"direct-storage");
  localUri(video.uri);
  const cancelled = "Media upload was cancelled. Your draft is unchanged.";
  if (signal.aborted) throw new Error(cancelled);
  const target = new URL(url);
  if (target.protocol !== "https:" || target.username || target.password || target.hash ||
      !["video/mp4", "video/webm", "video/quicktime"].includes(video.type) ||
      !Number.isSafeInteger(video.size) || video.size < 1 || video.size > 50 * 1024 * 1024) {
    throw new Error("Choose a supported video up to 50 MB.");
  }
  // Expo File binary PUT passed the bounded 50 MiB iOS simulator fixture.
  // Do not use legacy createUploadTask: it follows redirects. Expo SDK 54
  // can buffer the file internally; the existing size cap remains mandatory.
  // No invented intermediate byte counts or automatic upload retries.
  let body: Blob;
  if (Platform.OS === "web") {
    body = await (await fetch(video.uri)).blob();
  } else {
    const file = guardNativeFileAccess(()=>new File(video.uri));
    if (!file.exists || file.size !== video.size) throw new Error("Video is no longer available. Choose it again.");
    body = file;
  }
  if (body.size !== video.size) throw new Error("Video is no longer available. Choose it again.");
  if (signal.aborted) throw new Error(cancelled);
  onProgress?.(0);
  let response: Pick<Response, "status" | "url" | "redirected">;
  try {
    const options = { method: "PUT", headers, body, signal, redirect: "error" as const, credentials: "omit" as const };
    response = Platform.OS === "web" ? await fetch(url, options) : await expoFetch(url, options);
  } catch (error) {
    if (signal.aborted) throw new Error(cancelled);
    throw error;
  }
  if (signal.aborted) throw new Error(cancelled);
  if (response.redirected || response.url !== url) throw new Error("Video upload could not be confirmed. Your draft is unchanged.");
  if (response.status >= 200 && response.status < 300) onProgress?.(1);
  return { status: response.status };
}
