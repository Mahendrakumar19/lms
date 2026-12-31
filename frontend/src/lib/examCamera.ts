export async function openExamCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera access requires a supported browser and a secure exam connection.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
  if (!stream.getVideoTracks().some(track => track.readyState === 'live' && track.enabled)) {
    stream.getTracks().forEach(track => track.stop());
    throw new Error('No working camera was found.');
  }
  return stream;
}

export function examCameraError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return 'Allow camera access in your browser and try again.';
    if (error.name === 'NotFoundError') return 'No camera found. Connect a camera and try again.';
    if (error.name === 'NotReadableError') return 'Your camera is unavailable. Close other apps using it and try again.';
  }
  return error instanceof Error ? error.message : 'Camera access failed. Check your camera and try again.';
}
