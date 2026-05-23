﻿import { FFmpeg, FFFSType } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

export const LARGE_FILE_THRESHOLD = 100 * 1024 * 1024;
export const MAX_SUPPORTED_SIZE = 2 * 1024 * 1024 * 1024;

let ffmpegInstance = null;

export const loadFFmpeg = async (onProgress) => {
  if (ffmpegInstance) {
    return ffmpegInstance;
  }

  const ffmpeg = new FFmpeg();

  ffmpeg.on('progress', ({ progress }) => {
    if (onProgress) {
      onProgress(progress);
    }
  });

  const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';

  await ffmpeg.load({
    coreURL: await toBlobURL(baseURL + '/ffmpeg-core.js', 'text/javascript'),
    wasmURL: await toBlobURL(baseURL + '/ffmpeg-core.wasm', 'application/wasm'),
  });

  ffmpegInstance = ffmpeg;
  return ffmpeg;
};

const extractFramesWithWriteFile = async (ffmpeg, videoFile, onProgress) => {
  await ffmpeg.writeFile('input.mp4', await fetchFile(videoFile));

  ffmpeg.on('progress', ({ progress }) => {
    if (onProgress) {
      onProgress(progress);
    }
  });

  await ffmpeg.exec(['-i', 'input.mp4', '-vf', 'fps=1', 'out%03d.png']);

  const frames = [];
  let index = 1;

  while (true) {
    const fileName = 'out' + String(index).padStart(3, '0') + '.png';
    try {
      const data = await ffmpeg.readFile(fileName);
      const blob = new Blob([data.buffer], { type: 'image/png' });
      frames.push({
        name: fileName,
        url: URL.createObjectURL(blob),
        index,
      });
      index++;
    } catch (e) {
      break;
    }
  }

  for (let i = 1; i < index; i++) {
    try {
      await ffmpeg.deleteFile('out' + String(i).padStart(3, '0') + '.png');
    } catch (e) {}
  }

  try {
    await ffmpeg.deleteFile('input.mp4');
  } catch (e) {}

  return frames;
};

const extractFramesWithWorkerFS = async (ffmpeg, videoFile, onProgress) => {
  const mountPoint = '/workerfs';

  try {
    await ffmpeg.createDir(mountPoint);
  } catch (e) {}

  await ffmpeg.mount(FFFSType.WORKERFS, {
    files: [videoFile]
  }, mountPoint);

  const inputPath = mountPoint + '/' + videoFile.name;

  ffmpeg.on('progress', ({ progress }) => {
    if (onProgress) {
      onProgress(progress);
    }
  });

  await ffmpeg.exec(['-i', inputPath, '-vf', 'fps=1', 'out%03d.png']);

  const frames = [];
  let index = 1;

  while (true) {
    const fileName = 'out' + String(index).padStart(3, '0') + '.png';
    try {
      const data = await ffmpeg.readFile(fileName);
      const blob = new Blob([data.buffer], { type: 'image/png' });
      frames.push({
        name: fileName,
        url: URL.createObjectURL(blob),
        index,
      });
      index++;
    } catch (e) {
      break;
    }
  }

  for (let i = 1; i < index; i++) {
    try {
      await ffmpeg.deleteFile('out' + String(i).padStart(3, '0') + '.png');
    } catch (e) {}
  }

  try {
    await ffmpeg.unmount(mountPoint);
    await ffmpeg.deleteDir(mountPoint);
  } catch (e) {}

  return frames;
};

export const extractFrames = async (ffmpeg, videoFile, onProgress, useWorkerFS) => {
  if (useWorkerFS === void 0) { useWorkerFS = false; }
  if (useWorkerFS) {
    return extractFramesWithWorkerFS(ffmpeg, videoFile, onProgress);
  }
  return extractFramesWithWriteFile(ffmpeg, videoFile, onProgress);
};

export const formatFileSize = (bytes) => {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
};

export const getFileSizeCategory = (bytes) => {
  if (bytes >= MAX_SUPPORTED_SIZE) return 'too_large';
  if (bytes >= LARGE_FILE_THRESHOLD) return 'large';
  return 'normal';
};
