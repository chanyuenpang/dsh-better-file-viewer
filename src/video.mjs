import {unwrap} from './core.mjs';

export const VIDEO_LIMIT_MIB = 256;
const VIDEO_LIMIT_BYTES = VIDEO_LIMIT_MIB * 1024 * 1024;
const videoTypes = new Map(Object.entries({
  mp4:'video/mp4', m4v:'video/mp4', webm:'video/webm', mov:'video/quicktime',
  ogv:'video/ogg', mkv:'video/x-matroska', avi:'video/x-msvideo',
  mpg:'video/mpeg', mpeg:'video/mpeg', '3gp':'video/3gpp',
}));

export function videoMimeType(path) {
  const extension = /\.([a-z0-9]+)$/i.exec(path)?.[1];
  return videoTypes.get(extension?.toLowerCase());
}

export class VideoReadError extends Error {}

// The workspace service exposes byte windows, not a URL that <video> can seek.
// Let the host choose its window size and keep completed parts off the JS heap.
export async function readVideo(files, sessionId, path, signal, onProgress) {
  const parts = [];
  let offset = 0, version, total;
  for (;;) {
    signal.throwIfAborted();
    const result = await files.readBytes(sessionId, path, {range:{offset}}, signal);
    signal.throwIfAborted();
    const page = unwrap(result);
    const end = offset + page.data.byteLength;
    if (page.bytes > VIDEO_LIMIT_BYTES || end > VIDEO_LIMIT_BYTES) throw new VideoReadError('videoTooLarge');
    if (!offset) version = page.version;
    total ??= page.bytes;
    if (page.offset !== offset || page.version !== version ||
        (page.bytes !== undefined && page.bytes !== total) ||
        (total !== undefined && (end > total || (page.eof && end !== total))) ||
        (!page.eof && end === offset)) {
      throw new VideoReadError('videoChanged');
    }
    if (end > offset) parts.push(new Blob([page.data]));
    if (page.eof) break;
    offset = end;
    if (total) onProgress(Math.floor(offset * 100 / total));
  }
  if (!parts.length) throw new VideoReadError('videoEmpty');
  return new Blob(parts, {type:videoMimeType(path)});
}
